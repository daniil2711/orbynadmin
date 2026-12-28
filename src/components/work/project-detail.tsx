"use client";

import { useRef, useState } from "react";
import {
  Archive,
  ArchiveRestore,
  FolderOpen,
  MessagesSquare,
  ArrowRight,
  LoaderCircle,
  Pencil,
  X,
} from "lucide-react";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { money, stageLabel, type Project } from "@/lib/work";

type Props = {
  project: Project;
  onSection: (section: "chats" | "files") => void;
  onEdit: (p: Project) => void;
  onClose: () => void;
  onArchive: (p: Project) => Promise<void>;
  live: boolean;
};

const dates = new Intl.DateTimeFormat("ru-RU", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

function displayDate(value: string) {
  const iso = value.trim().match(/^(\d{4}-\d{2}-\d{2})(?:$|T| )/)?.[1];
  if (!iso) return value;
  const day = new Date(iso);
  return Number.isFinite(day.getTime()) && day.toISOString().startsWith(iso)
    ? dates.format(day)
    : value;
}

function Payment({ project: p }: { project: Project }) {
  const amount = p.amountText?.trim();
  const paid = p.paidText?.trim();
  const total = Math.round(p.amount * 100);
  const received = Math.round(p.paid * 100);
  const canCalculate =
    !amount &&
    !paid &&
    Number.isSafeInteger(total) &&
    total > 0 &&
    Number.isSafeInteger(received) &&
    received >= 0;
  const balance = total - received;

  return (
    <section className="space-y-3 border-y py-5 tabular-nums">
      <h3 className="font-semibold">Оплата</h3>
      <dl className="grid grid-cols-2 gap-4">
        <div>
          <dt className="mb-1 text-xs text-muted-foreground">Сумма проекта</dt>
          <dd className="text-base font-semibold">
            {amount ||
              (total > 0 && Number.isFinite(total)
                ? money(p.amount)
                : "Не указана")}
          </dd>
        </div>
        <div>
          <dt className="mb-1 text-xs text-muted-foreground">Оплачено</dt>
          <dd className="text-base font-semibold">
            {paid || (Number.isFinite(p.paid) ? money(p.paid) : "Не указано")}
          </dd>
        </div>
      </dl>
      {canCalculate ? (
        <>
          <Progress
            aria-label="Доля оплаты"
            value={Math.min(100, Math.round((received / total) * 100))}
          />
          <p className="text-sm">
            {balance === 0 ? (
              "Оплачено полностью"
            ) : (
              <>
                {balance < 0 ? "Переплата" : "Осталось оплатить"}{" "}
                <strong>{money(Math.abs(balance) / 100)}</strong>
              </>
            )}
          </p>
        </>
      ) : amount || paid ? (
        <p className="text-xs text-muted-foreground">
          Остаток не рассчитан. Сумма или оплата записана текстом.
        </p>
      ) : null}
    </section>
  );
}

export function ProjectDetail({
  project: p,
  onEdit,
  onClose,
  onArchive,
  onSection,
  live,
}: Props) {
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const pending = useRef(false);
  const name = p.project?.trim() || p.id || "Без названия";
  const priority =
    ["", "Высокий", "Обычный", "Низкий"][p.priority] || "Не указан";
  const archived = p.archived;
  const tags = [...new Set(p.tags?.map((tag) => tag.trim()).filter(Boolean))];
  const fields = [
    ["Клиент", p.client?.trim() || "Не указан"],
    ["Тип проекта", p.type?.trim()],
    ["Приоритет", priority],
    ["Срок", p.deadline && displayDate(p.deadline)],
    ["Обновлено", p.updated && displayDate(p.updated)],
  ];

  async function changeArchive() {
    if (pending.current) return;
    pending.current = true;
    setSaving(true);
    setError("");
    try {
      await onArchive(p);
    } catch (reason) {
      setError(
        reason instanceof Error && /[а-яё]/i.test(reason.message)
          ? reason.message
          : "Не удалось сохранить изменения. Проверьте соединение и повторите попытку.",
      );
    } finally {
      pending.current = false;
      setSaving(false);
    }
  }

  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open && !pending.current) onClose();
      }}
    >
      <SheetContent
        side="right"
        showCloseButton={false}
        className="gap-0 overflow-hidden data-[side=right]:h-dvh data-[side=right]:w-full data-[side=right]:sm:max-w-[460px]"
      >
        <SheetHeader className="shrink-0 flex-row items-center justify-between gap-3 border-b px-4 py-2 sm:px-5">
          <SheetTitle>Карточка проекта</SheetTitle>
          <SheetDescription className="sr-only">{name}</SheetDescription>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-11"
            aria-label="Закрыть"
            disabled={saving}
            onClick={onClose}
          >
            <X aria-hidden />
          </Button>
        </SheetHeader>

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain px-4 py-5 wrap-anywhere sm:px-5">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <Badge className="h-auto max-w-full py-1 whitespace-normal">
                {stageLabel(p.stage?.trim() || "")}
              </Badge>
              {archived && (
                <Badge variant="secondary">
                  <Archive aria-hidden />В архиве
                </Badge>
              )}
              {!live && <Badge variant="outline">Демо</Badge>}
            </div>
            <h2 className="text-xl leading-snug font-semibold tracking-tight">
              {name}
            </h2>
            <div className="grid grid-cols-2 gap-2">
              <Button
                variant="outline"
                disabled={saving}
                className="h-11"
                onClick={() => onSection("chats")}
              >
                <MessagesSquare />
                Чаты
              </Button>
              <Button
                variant="outline"
                disabled={saving}
                className="h-11"
                onClick={() => onSection("files")}
              >
                <FolderOpen />
                Файлы
              </Button>
            </div>
          </div>

          <section className="space-y-1.5 rounded-lg bg-primary/5 p-3.5 ring-1 ring-primary/10">
            <h3 className="flex items-center gap-2 font-semibold text-primary">
              <ArrowRight aria-hidden className="size-4" />
              Следующий шаг
            </h3>
            <p className="leading-relaxed whitespace-pre-wrap">
              {p.next?.trim() || "Не указан"}
            </p>
          </section>

          <section className="space-y-1.5">
            <h3 className="font-semibold">Ход работы</h3>
            <p className="leading-relaxed whitespace-pre-wrap">
              {p.progress?.trim() || "Нет описания"}
            </p>
          </section>

          <Payment project={p} />
          <dl className="space-y-3">
            {fields.map(
              ([label, value]) =>
                value && (
                  <div
                    key={label}
                    className="grid grid-cols-[6.5rem_minmax(0,1fr)] items-start gap-3"
                  >
                    <dt className="text-muted-foreground">{label}</dt>
                    <dd>{value}</dd>
                  </div>
                ),
            )}
          </dl>
          {tags.length > 0 && (
            <ul className="flex flex-wrap gap-1.5" aria-label="Теги">
              {tags.map((tag) => (
                <li key={tag} className="max-w-full">
                  <Badge
                    variant="secondary"
                    className="h-auto max-w-full py-1 whitespace-normal"
                  >
                    {tag}
                  </Badge>
                </li>
              ))}
            </ul>
          )}
        </div>

        <SheetFooter className="shrink-0 border-t bg-muted/25 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-5">
          {error && (
            <p
              role="alert"
              className="max-h-20 overflow-y-auto text-destructive wrap-anywhere"
            >
              {error}
            </p>
          )}
          <div className="flex items-center gap-2">
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button
                  type="button"
                  disabled={saving}
                  variant="outline"
                  className="h-11 flex-1"
                >
                  {saving ? (
                    <LoaderCircle className="animate-spin" aria-hidden />
                  ) : archived ? (
                    <ArchiveRestore aria-hidden />
                  ) : (
                    <Archive aria-hidden />
                  )}
                  {saving
                    ? "Сохранение…"
                    : archived
                      ? "Вернуть из архива"
                      : "В архив"}
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent className="max-h-[90dvh] w-[calc(100%-2rem)] overflow-y-auto">
                <AlertDialogHeader>
                  <AlertDialogTitle>
                    {archived
                      ? "Вернуть проект из архива?"
                      : "Перенести проект в архив?"}
                  </AlertDialogTitle>
                  <AlertDialogDescription className="wrap-anywhere">
                    «{name}»{" "}
                    {archived
                      ? "снова появится среди активных проектов."
                      : "исчезнет из списка активных проектов. Его можно будет вернуть из архива."}
                    {live && " Изменение будет видно и в действующей CRM."}
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel className="h-11">Отмена</AlertDialogCancel>
                  <AlertDialogAction
                    className="h-11"
                    disabled={saving}
                    onClick={changeArchive}
                  >
                    {archived ? "Вернуть" : "Перенести в архив"}
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
            {!archived && (
              <Button
                type="button"
                className="h-11 flex-1"
                disabled={saving}
                onClick={() => onEdit(p)}
              >
                <Pencil aria-hidden />
                Изменить
              </Button>
            )}
          </div>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
