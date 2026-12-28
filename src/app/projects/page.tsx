"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Archive,
  ArrowUp,
  ChevronDown,
  Columns3,
  FolderPlus,
  List,
  LoaderCircle,
  Plus,
  RefreshCw,
  Search,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Login } from "@/components/work/access";
import {
  Navigation,
  sections,
  hrefFor,
  locationSection,
} from "@/components/work/navigation";
import { ProjectPicker } from "@/components/work/project-picker";
import { ProjectChats } from "@/components/work/project-chats";
import { ProjectFiles } from "@/components/work/project-files";
import { Clients } from "@/components/work/clients";
import { Today } from "@/components/work/today";
import { Finance } from "@/components/work/finance";
import { ProjectEditor } from "@/components/work/project-editor";
import { ProjectViews } from "@/components/work/project-views";
import { ProjectDetail } from "@/components/work/project-detail";
import {
  localDate,
  stageLabel,
  stages,
  type Project,
  type ProjectFields,
} from "@/lib/work";
import {
  api,
  changed,
  demoProjects,
  RequestError,
  storeDemo,
  type Session,
} from "@/lib/projects";
import { cn } from "@/lib/utils";

function message(error: unknown) {
  return error instanceof RequestError
    ? error.message
    : "Не удалось загрузить данные. Повторите попытку.";
}
function Spinner() {
  return (
    <div
      role="status"
      className="flex items-center justify-center gap-2 py-20 text-sm text-muted-foreground"
    >
      <LoaderCircle className="animate-spin size-5" />
      Загрузка…
    </div>
  );
}
function Problem({ text, retry }: { text: string; retry: () => void }) {
  return (
    <div
      role="alert"
      className="mx-auto grid max-w-lg justify-items-center gap-4 px-5 py-20 text-center"
    >
      <p>{text}</p>
      <Button variant="outline" onClick={retry}>
        <RefreshCw />
        Попробовать снова
      </Button>
    </div>
  );
}

export default function Projects() {
  const [session, setSession] = useState<Session | null>(null);
  const [error, setError] = useState("");
  const check = useCallback(async () => {
    setError("");
    try {
      setSession(await api<Session>("session"));
    } catch (e) {
      setError(message(e));
    }
  }, []);
  useEffect(() => {
    const timer = window.setTimeout(check, 0);
    return () => window.clearTimeout(timer);
  }, [check]);
  function expired() {
    setSession({ live: true, authenticated: false });
    toast.error("Срок сеанса истёк. Войдите снова.");
  }
  async function exit() {
    try {
      await api("logout", {});
      setSession({ live: true, authenticated: false });
    } catch (e) {
      if (e instanceof RequestError && e.status === 401) expired();
      else
        toast.error(
          "Не удалось завершить сеанс. Проверьте связь и повторите выход.",
        );
    }
  }
  if (error) return <Problem text={error} retry={check} />;
  if (!session) return <Spinner />;
  if (session.live && !session.authenticated)
    return <Login onLogin={setSession} />;
  return <Workspace live={session.live} expired={expired} exit={exit} />;
}

const normalize = (text: string) =>
  text.toLocaleLowerCase("ru").replaceAll("ё", "е");
function Workspace({
  live,
  expired,
  exit,
}: {
  live: boolean;
  expired: () => void;
  exit: () => void;
}) {
  const [items, setItems] = useState<Project[] | null>(null);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [route, setRoute] = useState(locationSection);
  const { section } = route;
  const archived = section === "archive";
  const projects = archived || section === "projects";
  const scoped = section === "chats" || section === "files";
  const [lastProject, setLastProject] = useState(route.id);
  const [initialClient, setInitialClient] = useState("");
  const [view, setView] = useState<"list" | "board">(() => {
    try {
      return localStorage.getItem("work.view") === "board" ? "board" : "list";
    } catch {
      return "list";
    }
  });
  const [query, setQuery] = useState("");
  const [stage, setStage] = useState("");
  const [priority, setPriority] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [edit, setEdit] = useState<Project | null | undefined>(undefined);
  const search = useRef<HTMLInputElement>(null);
  const generation = useRef(0);
  const expire = useRef(expired);
  useEffect(() => {
    expire.current = expired;
  }, [expired]);
  useEffect(() => {
    const onExpired = () => expire.current();
    function navigate() {
      const next = locationSection();
      if (next.id) setLastProject(next.id);
      if ((next.section === "archive") !== archived) {
        setQuery("");
        setStage("");
        setPriority(false);
      }
      setRoute(next);
      setSelected(null);
      window.scrollTo(0, 0);
    }
    window.addEventListener("hashchange", navigate);
    window.addEventListener("workspace:expired", onExpired);
    return () => {
      window.removeEventListener("hashchange", navigate);
      window.removeEventListener("workspace:expired", onExpired);
    };
  }, [archived]);
  useEffect(() => {
    document.title = sections[section].label + " — Dev-CRM";
  }, [section]);
  const reload = useCallback(async () => {
    const id = ++generation.current;
    setError("");
    setPending(true);
    try {
      const projects = live ? await api<Project[]>("projects") : demoProjects();
      if (id === generation.current) setItems(projects);
    } catch (e) {
      if (id !== generation.current) return;
      if (e instanceof RequestError && e.status === 401) expire.current();
      else setError(message(e));
    } finally {
      if (id === generation.current) setPending(false);
    }
  }, [live]);
  useEffect(() => {
    const initial = window.setTimeout(reload, 0);
    function hotkey(e: KeyboardEvent) {
      if (
        (e.ctrlKey || e.metaKey) &&
        e.key.toLowerCase() === "k" &&
        search.current &&
        !document.querySelector('[role="dialog"]')
      ) {
        e.preventDefault();
        search.current?.focus();
      }
    }
    function sync(e: StorageEvent) {
      if (!live && e.key === "work.demo.ru.1") void reload();
    }
    function recheck() {
      if (live && document.visibilityState === "visible") {
        void api<Session>("session")
          .then((s) => {
            if (!s.authenticated) expire.current();
          })
          .catch((e) => {
            if (e.status === 401) expire.current();
          });
      }
    }
    const timer = live ? window.setInterval(recheck, 120000) : undefined;
    window.addEventListener("storage", sync);
    window.addEventListener("keydown", hotkey);
    document.addEventListener("visibilitychange", recheck);
    return () => {
      window.clearTimeout(initial);
      window.clearInterval(timer);
      window.removeEventListener("keydown", hotkey);
      window.removeEventListener("storage", sync);
      document.removeEventListener("visibilitychange", recheck);
    };
  }, [reload, live]);
  const group = useMemo(
    () => (items || []).filter((p) => p.archived === archived),
    [items, archived],
  );
  const filtered = useMemo(() => {
    const words = normalize(query).trim().split(/\s+/);
    return group.filter(
      (p) =>
        (!stage || p.stage === stage) &&
        (!priority || p.priority === 1) &&
        words.every((w) =>
          normalize(
            [p.project, p.client, p.next, p.progress, p.type, ...p.tags].join(
              " ",
            ),
          ).includes(w),
        ),
    );
  }, [group, query, stage, priority]);
  const detail = items?.find((p) => p.id === selected);
  const reset = () => {
    setStage("");
    setQuery("");
    setPriority(false);
  };
  const switchView = (v: "list" | "board") => {
    setView(v);
    try {
      localStorage.setItem("work.view", v);
    } catch {}
  };
  function updateItems(project: Project) {
    const current = items || [];
    const next = current.some((p) => p.id === project.id)
      ? current.map((p) => (p.id === project.id ? project : p))
      : [project, ...current];
    if (!live) storeDemo(next);
    generation.current++;
    setPending(false);
    setItems(next);
  }
  async function write(id: string | undefined, body: object) {
    try {
      return await api<Project>(
        id ? "projects/" + encodeURIComponent(id) : "projects",
        body,
        id ? "PATCH" : "POST",
      );
    } catch (e) {
      if (e instanceof RequestError && e.status === 401) expired();
      else if (e instanceof RequestError && (!e.status || e.status >= 500))
        void reload();
      throw e;
    }
  }
  async function save(value: ProjectFields) {
    const patch = changed(value, edit);
    if (live && edit && !Object.keys(patch).length) return;
    const project = live
      ? await write(edit?.id, patch)
      : {
          ...edit,
          ...value,
          id: edit?.id || crypto.randomUUID(),
          archived: false,
          updated: localDate(new Date()),
        };
    updateItems(project);
    if (!edit) {
      setLastProject(project.id);
      reset();
      setSelected(project.id);
    }
    if (edit && !selected) toast.success("Изменения сохранены");
  }
  async function archive(p: Project) {
    const archived = !p.archived;
    updateItems(live ? await write(p.id, { archived }) : { ...p, archived });
    setSelected(null);
    toast.success(archived ? "Проект в архиве" : "Проект восстановлен");
  }

  const results = !!(stage || query || priority);
  const target = route.id
    ? items?.find((p) => p.id === route.id)
    : (items?.find((p) => p.id === lastProject) ??
      items?.find((p) => !p.archived) ??
      items?.[0]);
  function openCard(p: Project) {
    setSelected(p.id);
    setLastProject(p.id);
  }
  function newProject(client = "") {
    setInitialClient(client);
    setEdit(null);
  }
  return (
    <div className="min-h-dvh lg:flex">
      <Navigation
        section={section}
        live={live}
        projectId={target?.id}
        pending={pending}
        reload={reload}
        exit={exit}
      />
      <main className="min-w-0 flex-1">
        <div className="workspace py-4 sm:py-6 lg:py-8">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex w-full min-w-0 flex-wrap items-center justify-between gap-3">
              <h1 className="flex items-center gap-2.5 text-[25px] font-semibold tracking-tight sm:text-[30px]">
                {sections[section].label}
                {projects && items && (
                  <span className="rounded-lg border bg-card px-2 py-0.5 text-sm text-muted-foreground tabular-nums">
                    {group.length}
                  </span>
                )}
              </h1>
              {(section === "projects" || section === "today") && (
                <Button
                  disabled={!items || pending || !!error}
                  className="h-10 gap-1.5 px-3 sm:px-4"
                  aria-label="Новый проект"
                  onClick={() => newProject()}
                >
                  <Plus />
                  <span className="sm:hidden">Создать</span>
                  <span className="hidden sm:inline">Новый проект</span>
                </Button>
              )}
              {scoped && !!items?.length && !error && (
                <div className="flex min-w-0 basis-full sm:max-w-[31rem] sm:flex-1">
                  <ProjectPicker
                    projects={items}
                    project={target}
                    choose={(id) => {
                      window.location.hash = hrefFor(section, id);
                    }}
                    openCard={openCard}
                  />
                </div>
              )}
            </div>
            {!live && (
              <p className="text-[13px] text-muted-foreground">
                В демо используйте только тестовые данные.
              </p>
            )}
          </div>
          {error ? (
            <Problem text={error} retry={reload} />
          ) : !items ? (
            <Spinner />
          ) : projects ? (
            <>
              <div className="mb-4 flex flex-wrap items-center gap-2">
                <div
                  role="group"
                  aria-label="Вид проектов"
                  className="order-last flex gap-0.5 rounded-lg bg-muted p-0.5"
                >
                  {(["list", "board"] as const).map((v) => {
                    const title = v === "list" ? "Список" : "Доска";
                    return (
                      <button
                        key={v}
                        aria-label={title}
                        title={title}
                        aria-pressed={view === v}
                        onClick={() => switchView(v)}
                        className={cn(
                          "flex h-9 min-w-9 items-center justify-center gap-2 rounded-md px-2 text-sm sm:px-3",
                          view === v
                            ? "bg-card text-foreground shadow-xs"
                            : "text-muted-foreground hover:text-foreground",
                        )}
                      >
                        {v === "list" ? (
                          <List size={17} />
                        ) : (
                          <Columns3 size={16} />
                        )}
                        <span className="hidden xl:inline">{title}</span>
                      </button>
                    );
                  })}
                </div>
                <div className="relative min-w-0 basis-full sm:basis-auto sm:flex-1">
                  <Search
                    size={17}
                    className="pointer-events-none absolute left-3 top-3 text-muted-foreground"
                  />
                  <Input
                    aria-label="Поиск проектов"
                    type="text"
                    placeholder="Проект, клиент или следующий шаг"
                    className="h-10 bg-card pl-9 pr-9 text-sm"
                    value={query}
                    ref={search}
                    onChange={(e) => setQuery(e.target.value)}
                  />
                  {query && (
                    <Button
                      variant="ghost"
                      size="icon"
                      className="absolute right-0 top-0 size-10"
                      aria-label="Очистить поиск"
                      onClick={() => {
                        setQuery("");
                        search.current?.focus();
                      }}
                    >
                      <X />
                    </Button>
                  )}
                </div>
                <label className="relative min-w-0 flex-1 sm:flex-none">
                  <select
                    value={stage}
                    className="h-10 w-full appearance-none rounded-lg border border-input bg-card pl-3 pr-8 text-sm font-medium outline-primary sm:w-44"
                    aria-label="Этап проекта"
                    onChange={(e) => setStage(e.target.value)}
                  >
                    <option value="">Все этапы</option>
                    {stages.map((s) => (
                      <option value={s} key={s}>
                        {stageLabel(s)}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="pointer-events-none absolute right-2.5 top-3 size-4 text-muted-foreground" />
                </label>
                <Button
                  aria-label="Важные"
                  title="Важные проекты"
                  className="h-10 max-[380px]:size-10 max-[380px]:px-0"
                  variant={priority ? "default" : "outline"}
                  onClick={() => setPriority((v) => !v)}
                  aria-pressed={priority}
                >
                  <ArrowUp />
                  <span className="max-[380px]:hidden">Важные</span>
                </Button>
              </div>
              {results && (
                <div
                  role="status"
                  className="mb-3 flex items-center justify-between gap-3 text-sm text-muted-foreground"
                >
                  <span>
                    Найдено {filtered.length} из {group.length}
                  </span>
                  <Button variant="ghost" onClick={reset}>
                    Сбросить фильтры
                  </Button>
                </div>
              )}
              {filtered.length ? (
                <ProjectViews
                  view={view}
                  projects={filtered}
                  onOpen={openCard}
                  onEdit={setEdit}
                />
              ) : (
                <div className="grid min-h-60 place-content-center justify-items-center gap-4 rounded-xl border border-dashed bg-card p-5 text-center">
                  {results ? (
                    <Search className="text-muted-foreground" />
                  ) : archived ? (
                    <Archive className="text-muted-foreground" />
                  ) : (
                    <FolderPlus className="text-muted-foreground" />
                  )}
                  <p className="font-medium">
                    {results
                      ? "Проекты не найдены"
                      : archived
                        ? "Архив пока пуст"
                        : "Пока нет проектов"}
                  </p>
                  {results ? (
                    <Button variant="outline" onClick={reset}>
                      Показать все
                    </Button>
                  ) : (
                    !archived && (
                      <Button onClick={() => setEdit(null)}>
                        Создать проект
                      </Button>
                    )
                  )}
                </div>
              )}
            </>
          ) : section === "today" ? (
            <Today projects={items} onOpen={openCard} />
          ) : section === "clients" ? (
            <Clients projects={items} onOpen={openCard} onCreate={newProject} />
          ) : section === "finance" ? (
            <Finance projects={items} onOpen={openCard} />
          ) : !target ? (
            <div className="grid min-h-60 place-content-center justify-items-center gap-4 rounded-xl border border-dashed bg-card p-5 text-center">
              {items.length ? (
                <p>Проект недоступен. Выберите другой проект.</p>
              ) : (
                <>
                  <FolderPlus />
                  <p>Сначала создайте проект.</p>
                  <Button onClick={() => newProject()}>Создать проект</Button>
                </>
              )}
            </div>
          ) : section === "chats" ? (
            <ProjectChats key={target.id} project={target} live={live} />
          ) : (
            <ProjectFiles key={target.id} project={target} live={live} />
          )}
        </div>
        {detail && edit === undefined && (
          <ProjectDetail
            project={detail}
            onClose={() => setSelected(null)}
            onEdit={setEdit}
            live={live}
            onArchive={archive}
            onSection={(next) => {
              setSelected(null);
              window.location.hash = hrefFor(next, detail.id);
            }}
          />
        )}
        {edit !== undefined && (
          <ProjectEditor
            project={edit}
            initialClient={initialClient}
            onClose={() => {
              setEdit(undefined);
              setInitialClient("");
            }}
            live={live}
            onSave={save}
          />
        )}
      </main>
    </div>
  );
}
