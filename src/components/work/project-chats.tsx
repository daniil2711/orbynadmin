"use client";

import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import {
  ArrowLeft,
  ArrowUp,
  LoaderCircle,
  MessageSquareText,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import type { Project } from "@/lib/work";
import {
  createThread,
  listThreads,
  renameThread,
  sendMessage,
  type Thread,
} from "@/lib/workspace";

type Props = { project: Project; live: boolean };
type Drafts = Record<string, string>;
// Черновики доступны лишь в течение жизни объекта проекта в текущем сеансе.
const draftCache = new WeakMap<Project, Drafts>();
const day = new Intl.DateTimeFormat("ru-RU", {
  day: "numeric",
  month: "long",
  year: "numeric",
});
const clock = new Intl.DateTimeFormat("ru-RU", {
  hour: "2-digit",
  minute: "2-digit",
});
const brief = new Intl.DateTimeFormat("ru-RU", {
  day: "numeric",
  month: "short",
});
const fold = (s: string) => s.toLocaleLowerCase("ru").replaceAll("ё", "е");

function errorText(error: unknown) {
  return error instanceof Error && /[а-яё]/i.test(error.message)
    ? error.message
    : "Не удалось связаться с сервером. Повторите попытку.";
}

function TitleEditor({
  thread,
  close,
  save,
}: {
  thread: Thread | null;
  close: () => void;
  save: (title: string) => Promise<void>;
}) {
  const [value, setValue] = useState(thread?.title ?? "");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const title = value.trim();

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!title || lock.current) return;
    if (thread?.title === title) return close();
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      await save(title);
      close();
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
      lock.current = false;
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !lock.current) close();
      }}
    >
      <DialogContent
        showCloseButton={!busy}
        onPointerDownOutside={(e) => e.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle>
            {thread ? "Переименовать чат" : "Новый чат"}
          </DialogTitle>
          <DialogDescription>
            {thread
              ? "История сообщений сохранится."
              : "Укажите тему, чтобы быстро находить переписку."}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="grid gap-4">
          <div className="grid gap-2">
            <Label htmlFor="thread-title">Название чата</Label>
            <Input
              id="thread-title"
              value={value}
              autoFocus
              autoComplete="off"
              disabled={busy}
              onChange={(e) => setValue(e.target.value)}
              maxLength={100}
              className="h-11"
              placeholder="Например, согласование сметы"
            />
          </div>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={close}
              className="h-11"
            >
              Отмена
            </Button>
            <Button type="submit" disabled={busy || !title} className="h-11">
              {busy && <LoaderCircle className="animate-spin" />}
              {thread ? "Сохранить" : "Создать чат"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function History({ thread }: { thread: Thread }) {
  const log = useRef<HTMLDivElement>(null);
  const messages = thread.messages;
  useLayoutEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [thread.id, messages.length]);

  return (
    <div
      ref={log}
      role="log"
      aria-label="История сообщений"
      aria-live="polite"
      className="min-h-0 flex-1 overflow-y-auto overscroll-contain bg-muted/25 p-3 @3xl:p-5"
    >
      {messages.length === 0 && (
        <div className="flex h-full flex-col items-center justify-center gap-2 text-sm text-muted-foreground">
          <MessageSquareText className="size-6" aria-hidden />
          Сообщений пока нет
        </div>
      )}
      {messages.map((message, i) => {
        const date = new Date(message.created);
        const stamp = day.format(date);
        const first =
          i === 0 || stamp !== day.format(new Date(messages[i - 1].created));
        return (
          <div key={message.id} className="mb-2 last:mb-0">
            {first && (
              <div className="my-3 text-center text-xs text-muted-foreground">
                {stamp}
              </div>
            )}
            <div className="ml-auto w-fit max-w-[94%] rounded-2xl rounded-br-sm border border-primary/10 bg-primary/10 px-3 py-2 @3xl:max-w-[80%]">
              <p className="text-[15px] leading-relaxed whitespace-pre-wrap [overflow-wrap:anywhere]">
                {message.text}
              </p>
              <time
                className="mt-1 block text-right text-xs text-muted-foreground tabular-nums"
                dateTime={message.created}
              >
                {clock.format(date)}
              </time>
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function ProjectChats({ project, live }: Props) {
  const [threads, setThreads] = useState<Thread[] | null>(null);
  const [selected, setSelected] = useState("");
  const [listOnly, setListOnly] = useState(false);
  const [retry, setRetry] = useState(0);
  const [failure, setFailure] = useState("");
  const [query, setQuery] = useState("");
  const [editor, setEditor] = useState<Thread | null | undefined>();
  const [drafts, setDrafts] = useState<Drafts>(
    () => draftCache.get(project) ?? {},
  );
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState("");
  const pending = useRef(false);
  const composer = useRef<HTMLTextAreaElement>(null);
  const readonly = project.archived;
  const active = threads?.find((t) => t.id === selected) ?? threads?.[0];
  const text = active ? drafts[active.id] || "" : "";
  const dirty = Object.values(drafts).some((v) => v.trim());

  useEffect(() => {
    let ignore = false;
    listThreads(live, project.id)
      .then((data) => {
        if (!ignore)
          setThreads(
            [...data].sort(
              (a, b) => Date.parse(b.updated) - Date.parse(a.updated),
            ),
          );
      })
      .catch((e) => {
        if (!ignore) setFailure(errorText(e));
      });
    return () => {
      ignore = true;
    };
  }, [project.id, live, retry]);

  useEffect(() => {
    if (!dirty) return;
    function preventLoss(e: BeforeUnloadEvent) {
      e.preventDefault();
      e.returnValue = true;
    }
    window.addEventListener("beforeunload", preventLoss);
    return () => window.removeEventListener("beforeunload", preventLoss);
  }, [dirty]);

  function updateDraft(id: string, value: string) {
    const next = { ...(draftCache.get(project) ?? drafts), [id]: value };
    if (!value) delete next[id];
    draftCache.set(project, next);
    setDrafts(next);
  }

  function select(id: string) {
    setSelected(id);
    setListOnly(false);
    setSendError("");
  }

  function store(thread: Thread) {
    setThreads((prev) => [
      thread,
      ...(prev ?? []).filter((t) => t.id !== thread.id),
    ]);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!active || !text.trim() || pending.current || readonly) return;
    pending.current = true;
    setSending(true);
    setSendError("");
    try {
      const result = await sendMessage(
        live,
        project.id,
        active.id,
        text.trim(),
      );
      store(result);
      updateDraft(active.id, "");
    } catch (e) {
      setSendError(errorText(e));
    } finally {
      pending.current = false;
      setSending(false);
      composer.current?.focus({ preventScroll: true });
    }
  }

  if (failure)
    return (
      <div
        role="alert"
        className="grid justify-items-center gap-4 rounded-xl border bg-card px-4 py-12 text-center"
      >
        <p className="text-sm">{failure}</p>
        <Button
          variant="outline"
          onClick={() => {
            setFailure("");
            setRetry((r) => r + 1);
          }}
        >
          <RefreshCw />
          Повторить
        </Button>
      </div>
    );
  if (!threads)
    return (
      <div
        role="status"
        className="flex items-center justify-center gap-2 py-16 text-sm text-muted-foreground"
      >
        <LoaderCircle className="size-4 animate-spin" />
        Загружаем чаты…
      </div>
    );

  const visible = threads.filter((t) =>
    fold(t.title).includes(fold(query.trim())),
  );
  const add = !readonly && (
    <Button className="h-11" disabled={sending} onClick={() => setEditor(null)}>
      <Plus />
      Новый чат
    </Button>
  );

  return (
    <div className="@container min-w-0">
      {!active ? (
        <div className="grid min-h-72 place-content-center justify-items-center gap-3 rounded-xl border bg-card px-5 py-10 text-center">
          <span className="rounded-2xl bg-primary/10 p-3 text-primary">
            <MessageSquareText className="size-6" aria-hidden />
          </span>
          <h2 className="font-semibold">В проекте пока нет чатов</h2>
          <p className="mb-2 max-w-sm text-sm text-muted-foreground">
            {readonly
              ? "Проект в архиве. Создание чатов недоступно."
              : "Создайте тему и сохраняйте в ней вопросы и решения по проекту. ИИ пока не подключён."}
          </p>
          {add}
        </div>
      ) : (
        <div className="flex h-[clamp(23rem,calc(100dvh-16rem),52rem)] w-full overflow-hidden rounded-xl border bg-card">
          <section
            aria-label="Чаты проекта"
            className={cn(
              "w-full min-w-0 flex-col @3xl:flex @3xl:w-[31%] @3xl:min-w-60 @3xl:max-w-80 @3xl:border-r",
              listOnly ? "flex" : "hidden",
            )}
          >
            <div className="grid gap-2 border-b p-3">
              {add}
              <div className="relative">
                <Search
                  className="absolute top-3 left-3 size-4 text-muted-foreground"
                  aria-hidden
                />
                <Input
                  aria-label="Поиск по темам"
                  placeholder="Поиск по темам"
                  className="h-10 pr-9 pl-9"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
                {query && (
                  <Button
                    variant="ghost"
                    className="absolute top-0 right-0 size-10"
                    aria-label="Очистить поиск чатов"
                    onClick={() => setQuery("")}
                  >
                    <X />
                  </Button>
                )}
              </div>
            </div>
            <ul className="min-h-0 space-y-1 overflow-y-auto overscroll-contain p-2">
              {!visible.length && (
                <li className="px-2 py-4 text-center text-sm text-muted-foreground">
                  Темы не найдены
                </li>
              )}
              {visible.map((t) => {
                const draft = drafts[t.id]?.trim();
                return (
                  <li key={t.id}>
                    <button
                      type="button"
                      onClick={() => select(t.id)}
                      disabled={sending}
                      aria-current={active.id === t.id ? "true" : undefined}
                      className={cn(
                        "block w-full rounded-lg px-3 py-3 text-left transition-colors",
                        active.id === t.id ? "bg-primary/10" : "hover:bg-muted",
                      )}
                    >
                      <span className="flex items-baseline justify-between gap-2">
                        <span className="truncate text-sm font-semibold">
                          {t.title}
                        </span>
                        <time
                          dateTime={t.updated}
                          className="shrink-0 text-xs text-muted-foreground"
                        >
                          {brief.format(new Date(t.updated))}
                        </time>
                      </span>
                      <span className="mt-1 block truncate text-xs leading-5 text-muted-foreground">
                        {draft ? (
                          <>
                            <span className="font-medium text-primary">
                              Черновик
                            </span>{" "}
                            {draft}
                          </>
                        ) : (
                          t.messages.at(-1)?.text || "Нет сообщений"
                        )}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
          <section
            aria-label="Открытый чат"
            className={cn(
              "min-w-0 flex-1 flex-col @3xl:flex",
              listOnly ? "hidden" : "flex",
            )}
          >
            <div className="flex min-h-15 items-center gap-2 border-b px-2 @3xl:px-4">
              <Button
                variant="ghost"
                className="size-11 @3xl:hidden"
                title="Список чатов"
                aria-label="Список чатов"
                disabled={sending}
                onClick={() => setListOnly(true)}
              >
                <ArrowLeft />
              </Button>
              <h2
                title={active.title}
                className="line-clamp-2 min-w-0 flex-1 text-base leading-snug font-semibold [overflow-wrap:anywhere]"
              >
                {active.title}
              </h2>
              {!readonly && (
                <Button
                  variant="ghost"
                  className="size-11"
                  title="Переименовать чат"
                  aria-label="Переименовать чат"
                  disabled={sending}
                  onClick={() => setEditor(active)}
                >
                  <Pencil />
                </Button>
              )}
            </div>
            <History thread={active} />
            {readonly ? (
              <p className="border-t p-4 text-sm text-muted-foreground">
                Проект в архиве. Чаты доступны только для чтения.
              </p>
            ) : (
              <form
                onSubmit={submit}
                className="grid min-w-0 gap-2 border-t p-3 @3xl:p-4"
              >
                {sendError && (
                  <p role="alert" className="text-sm text-destructive">
                    {sendError}
                  </p>
                )}
                <div className="flex min-w-0 items-end gap-2">
                  <Textarea
                    ref={composer}
                    aria-label="Сообщение"
                    placeholder="Сообщение"
                    className="max-h-32 min-h-11 min-w-0 flex-1 resize-none py-2.5"
                    rows={1}
                    readOnly={sending}
                    maxLength={10000}
                    value={text}
                    onChange={(e) => updateDraft(active.id, e.target.value)}
                    onKeyDown={(e) => {
                      if (
                        e.key !== "Enter" ||
                        e.nativeEvent.isComposing ||
                        e.shiftKey
                      )
                        return;
                      if (
                        !e.ctrlKey &&
                        !e.metaKey &&
                        matchMedia("(pointer: coarse)").matches
                      )
                        return;
                      e.preventDefault();
                      e.currentTarget.form?.requestSubmit();
                    }}
                  />
                  <Button
                    type="submit"
                    title="Отправить сообщение"
                    aria-label="Отправить сообщение"
                    className="size-11"
                    disabled={sending || !text.trim()}
                  >
                    {sending ? (
                      <LoaderCircle className="animate-spin" />
                    ) : (
                      <ArrowUp className="size-5" />
                    )}
                  </Button>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-1 text-xs leading-4 text-muted-foreground">
                  <p>
                    {live
                      ? "Сообщения сохраняются в проекте."
                      : "Сообщения остаются в браузере."}{" "}
                    ИИ не подключён.
                  </p>
                  {text.length > 9000 && <span>{text.length} из 10 000</span>}
                </div>
              </form>
            )}
          </section>
        </div>
      )}
      {editor !== undefined && (
        <TitleEditor
          thread={editor}
          close={() => setEditor(undefined)}
          save={async (title) => {
            if (readonly) return;
            const saved = editor
              ? await renameThread(live, project.id, editor.id, title)
              : await createThread(live, project.id, title);
            store(saved);
            select(saved.id);
            setQuery("");
          }}
        />
      )}
    </div>
  );
}
