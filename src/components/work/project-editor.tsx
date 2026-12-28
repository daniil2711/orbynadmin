"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { ChevronDown, LoaderCircle, X } from "lucide-react";
import {
  isDeadlineDate,
  money,
  stageLabel,
  stages,
  type Project,
  type ProjectFields,
} from "@/lib/work";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

type Props = {
  project: Project | null;
  live?: boolean;
  initialClient?: string;
  onClose: () => void;
  onSave: (value: ProjectFields) => Promise<void>;
};

const stageOptions = stages.map((key) => [key, stageLabel(key)]);
const priorities = [
  ["1", "Высокий"],
  ["2", "Обычный"],
  ["3", "Низкий"],
];

function initialDraft(p: Project | null) {
  return {
    project: p?.project ?? "",
    client: p?.client ?? "",
    type: p?.type ?? "",
    stage: p?.stage || "лид",
    priority: String(p?.priority || 2),
    progress: p?.progress ?? "",
    next: p?.next ?? "",
    deadline: p?.deadline ?? "",
    amount: p?.amount ? String(p.amount).replace(".", ",") : "",
    paid: p?.paid ? String(p.paid).replace(".", ",") : "",
    tags: p?.tags.join(", ") ?? "",
  };
}

function parseMoney(raw: string) {
  const s = raw.trim().replace(/[\u00a0\u202f]/g, " ");
  if (!s) return 0;
  if (!/^(?:\d+|\d{1,3}(?: \d{3})+)(?:[,.]\d{1,2})?(?: ?₽)?$/.test(s))
    return null;
  const value = Number(s.replace(/[ ₽]/g, "").replace(",", "."));
  return Number.isSafeInteger(Math.round(value * 100)) ? value : null;
}

function singleLine(text: string) {
  return text.trim().replace(/[\r\n]+/g, " ");
}

export function ProjectEditor({
  project,
  live = false,
  initialClient = "",
  onClose,
  onSave,
}: Props) {
  const [initial] = useState(() => ({
    ...initialDraft(project),
    client: project?.client ?? initialClient,
  }));
  const [draft, setDraft] = useState(initial);
  const legacyDeadline =
    Boolean(initial.deadline) && !isDeadlineDate(initial.deadline);
  const [savedText, setSavedText] = useState<string | null>(null);
  const textDeadline = legacyDeadline && savedText === null;
  const [saving, setSaving] = useState(false);
  const [confirmClose, setConfirmClose] = useState(false);
  const [error, setError] = useState("");
  const [attempted, setAttempted] = useState(false);
  const pending = useRef(false);
  const name = useRef<HTMLInputElement>(null);
  const dirty = (Object.keys(initial) as Array<keyof typeof initial>).some(
    (key) => draft[key] !== initial[key],
  );

  useEffect(() => {
    if (!dirty) return;
    function warn(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = true;
    }
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const amount = project?.amountText
    ? project.amount
    : parseMoney(draft.amount);
  const paid = project?.paidText ? project.paid : parseMoney(draft.paid);
  const balance =
    project?.amountText || project?.paidText || amount == null || paid == null
      ? null
      : Math.round((amount - paid) * 100) / 100;

  function field(key: keyof typeof draft) {
    return {
      id: "edit-" + key,
      name: key,
      value: draft[key],
      onChange: (
        event: React.ChangeEvent<
          HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement
        >,
      ) => {
        setDraft({ ...draft, [key]: event.target.value });
        setError("");
      },
    };
  }

  function close() {
    if (pending.current) return;
    if (dirty) setConfirmClose(true);
    else onClose();
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending.current || confirmClose) return;
    setAttempted(true);
    if (!draft.project.trim() || amount === null || paid === null) {
      const invalid = !draft.project.trim()
        ? "project"
        : amount === null
          ? "amount"
          : "paid";
      event.currentTarget
        .querySelector<HTMLInputElement>("#edit-" + invalid)
        ?.focus();
      return;
    }

    const deadlineInput =
      event.currentTarget.querySelector<HTMLInputElement>("#edit-deadline");
    if (!textDeadline && deadlineInput && !deadlineInput.validity.valid) {
      setError(
        savedText
          ? "Выберите дату или верните текстовый срок."
          : "Укажите дату полностью или очистите поле срока.",
      );
      deadlineInput.focus();
      return;
    }
    const text = (
      key: "project" | "client" | "type" | "progress" | "next" | "deadline",
    ) => (draft[key] === initial[key] ? initial[key] : singleLine(draft[key]));
    const tags =
      live || draft.tags === initial.tags
        ? (project?.tags ?? [])
        : [
            ...new Set(
              draft.tags
                .split(/[,;\n]/)
                .map((s) => s.trim())
                .filter(Boolean),
            ),
          ];
    pending.current = true;
    setSaving(true);
    setError("");
    try {
      await onSave({
        project: text("project"),
        client: text("client"),
        type: text("type"),
        stage: draft.stage,
        priority: Number(draft.priority),
        progress: text("progress"),
        next: text("next"),
        ...(draft.deadline !== initial.deadline && {
          deadline: text("deadline"),
        }),
        amount,
        paid,
        tags,
      });
      onClose();
    } catch (reason) {
      setError(
        reason instanceof Error && /[а-яё]/i.test(reason.message)
          ? reason.message
          : "Не удалось сохранить проект. Проверьте соединение и повторите попытку.",
      );
      pending.current = false;
      setSaving(false);
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <DialogContent
        showCloseButton={false}
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          if (!window.matchMedia("(pointer: coarse)").matches)
            name.current?.focus();
          else (event.target as HTMLElement).focus();
        }}
        className="flex max-h-[calc(100dvh-1rem)] max-w-[calc(100%-1rem)] flex-col gap-0 overflow-hidden p-0 sm:max-w-xl"
      >
        <DialogHeader className="relative shrink-0 border-b px-4 py-4 pr-14 sm:px-6">
          <DialogTitle className="text-lg">
            {project ? "Редактирование проекта" : "Новый проект"}
          </DialogTitle>
          <DialogDescription className="sr-only">
            Обязательно только название проекта.
          </DialogDescription>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Закрыть"
            disabled={saving}
            onClick={close}
            className="absolute top-2 right-2 size-11"
          >
            <X />
          </Button>
        </DialogHeader>
        <form
          className="flex min-h-0 flex-col"
          onSubmit={submit}
          noValidate
          aria-busy={saving}
          onKeyDown={(event) => {
            if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
              event.preventDefault();
              event.currentTarget.requestSubmit();
            }
          }}
        >
          <div className="min-h-0 overflow-y-auto overscroll-contain">
            <fieldset
              disabled={saving}
              className="grid min-w-0 grid-cols-2 gap-x-3 gap-y-4 px-4 py-5 sm:gap-x-4 sm:px-6"
            >
              <div className="col-span-2 grid gap-2">
                <Label htmlFor="edit-project">Название проекта</Label>
                <Input
                  {...field("project")}
                  ref={name}
                  required
                  maxLength={200}
                  placeholder="Например, интернет-магазин"
                  aria-invalid={attempted && !draft.project.trim()}
                  aria-describedby={
                    attempted && !draft.project.trim()
                      ? "name-error"
                      : undefined
                  }
                  className="h-11 md:h-10"
                />
                {attempted && !draft.project.trim() && (
                  <p
                    id="name-error"
                    className="text-destructive text-sm"
                    role="alert"
                  >
                    Укажите название проекта.
                  </p>
                )}
              </div>
              {(["stage", "priority"] as const).map((key) => (
                <div key={key} className="grid min-w-0 gap-2">
                  <Label htmlFor={"edit-" + key}>
                    {key === "stage" ? "Этап" : "Приоритет"}
                  </Label>
                  <div className="relative">
                    <select
                      {...field(key)}
                      className="border-input bg-background focus-visible:ring-ring/50 h-11 w-full min-w-0 appearance-none rounded-lg border px-2.5 pr-7 text-base outline-none focus-visible:ring-3 md:h-10 md:text-sm"
                    >
                      {(key === "stage" ? stageOptions : priorities).map(
                        ([value, title]) => (
                          <option key={value} value={value}>
                            {title}
                          </option>
                        ),
                      )}
                    </select>
                    <ChevronDown className="text-muted-foreground pointer-events-none absolute top-1/2 right-2 size-4 -translate-y-1/2" />
                  </div>
                </div>
              ))}
              {(["client", "type"] as const).map((key) => (
                <div
                  key={key}
                  className="col-span-2 grid min-w-0 gap-2 sm:col-span-1"
                >
                  <Label htmlFor={"edit-" + key}>
                    {key === "client" ? "Клиент" : "Тип проекта"}
                  </Label>
                  <Input
                    {...field(key)}
                    maxLength={200}
                    className="h-11 md:h-10"
                    placeholder={
                      key === "client"
                        ? "Имя или компания"
                        : "Сайт, 1С, аналитика"
                    }
                  />
                </div>
              ))}
              <div className="col-span-2 grid min-w-0 gap-2">
                <Label htmlFor="edit-deadline">Срок проекта</Label>
                <div className="flex min-w-0 flex-col gap-2 sm:flex-row">
                  <Input
                    {...field("deadline")}
                    required={Boolean(savedText)}
                    type={textDeadline ? "text" : "date"}
                    max={textDeadline ? undefined : "9999-12-31"}
                    className="h-11 min-w-0 sm:flex-1 md:h-10 dark:[color-scheme:dark]"
                  />
                  {legacyDeadline && (
                    <Button
                      type="button"
                      variant="outline"
                      className="h-11 px-3 md:h-10"
                      onClick={() => {
                        setSavedText(textDeadline ? draft.deadline : null);
                        setDraft({ ...draft, deadline: savedText ?? "" });
                        setError("");
                      }}
                    >
                      {textDeadline ? "Выбрать дату" : "Вернуть текст"}
                    </Button>
                  )}
                </div>
              </div>
              {(["progress", "next"] as const).map((key) => (
                <div key={key} className="col-span-2 grid min-w-0 gap-2">
                  <Label htmlFor={"edit-" + key}>
                    {key === "progress" ? "Ход работы" : "Следующий шаг"}
                  </Label>
                  <Textarea
                    {...field(key)}
                    maxLength={2000}
                    rows={2}
                    className="max-h-36 min-h-14"
                    placeholder={
                      key === "progress"
                        ? "Что сделано и на чём остановились"
                        : "Например, согласовать смету"
                    }
                  />
                </div>
              ))}
              <div className="col-span-2 grid grid-cols-2 gap-x-3 gap-y-2 border-t pt-4 sm:gap-x-4">
                {(["amount", "paid"] as const).map((key) => {
                  const original =
                    key === "amount" ? project?.amountText : project?.paidText;
                  const bad = (key === "amount" ? amount : paid) === null;
                  const title = key === "amount" ? "Сумма, ₽" : "Оплачено, ₽";
                  return (
                    <div key={key} className="grid min-w-0 content-start gap-2">
                      {original ? (
                        <>
                          <span className="text-sm font-medium">{title}</span>
                          <p className="bg-muted rounded-lg px-3 py-2 text-sm wrap-anywhere">
                            {original}
                          </p>
                          <span className="text-muted-foreground text-xs">
                            Текст из досье, только чтение
                          </span>
                        </>
                      ) : (
                        <>
                          <Label htmlFor={"edit-" + key}>{title}</Label>
                          <Input
                            {...field(key)}
                            inputMode="decimal"
                            className="h-11 tabular-nums md:h-10"
                            maxLength={200}
                            placeholder="0"
                            aria-invalid={attempted && bad}
                            aria-describedby={
                              bad && attempted ? key + "-error" : undefined
                            }
                          />
                          {bad && attempted && (
                            <p
                              id={key + "-error"}
                              className="text-destructive text-sm"
                              role="alert"
                            >
                              Введите сумму от нуля, например 12 500,50.
                            </p>
                          )}
                        </>
                      )}
                    </div>
                  );
                })}
                {balance !== null && (draft.amount || draft.paid) && (
                  <p
                    aria-live="polite"
                    className="text-muted-foreground col-span-2 text-sm"
                  >
                    {!amount && !paid
                      ? "Сумма проекта не указана"
                      : !draft.amount
                        ? "Укажите сумму проекта для расчёта остатка"
                        : balance === 0
                          ? "Оплачено полностью"
                          : (balance > 0
                              ? "Осталось оплатить "
                              : "Переплата ") + money(Math.abs(balance))}
                  </p>
                )}
              </div>
              {!live && (
                <div className="col-span-2 grid gap-2">
                  <Label htmlFor="edit-tags">Теги через запятую</Label>
                  <Input
                    {...field("tags")}
                    placeholder="Разработка, дизайн"
                    className="h-11 md:h-10"
                  />
                </div>
              )}
            </fieldset>
          </div>
          <div className="bg-muted/30 shrink-0 border-t px-4 py-3 sm:px-6">
            {error && (
              <p
                className="text-destructive mb-3 max-h-20 overflow-y-auto wrap-anywhere"
                role="alert"
              >
                {error}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={close}
                disabled={saving}
                className="h-11 px-4 md:h-10"
              >
                Отмена
              </Button>
              <Button
                type="submit"
                disabled={saving}
                className="h-11 flex-1 px-4 sm:flex-none md:h-10"
              >
                {saving && <LoaderCircle className="animate-spin" />}
                {saving
                  ? "Сохранение…"
                  : project
                    ? "Сохранить"
                    : "Создать проект"}
              </Button>
            </div>
          </div>
        </form>
        <AlertDialog open={confirmClose} onOpenChange={setConfirmClose}>
          <AlertDialogContent className="w-[calc(100%-2rem)]">
            <AlertDialogHeader>
              <AlertDialogTitle>Закрыть без сохранения?</AlertDialogTitle>
              <AlertDialogDescription>
                Введённые изменения будут потеряны.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel className="h-11">
                Продолжить работу
              </AlertDialogCancel>
              <AlertDialogAction
                className="h-11"
                variant="destructive"
                onClick={onClose}
              >
                Не сохранять
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </DialogContent>
    </Dialog>
  );
}
