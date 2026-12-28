"use client";

import { useEffect, useRef, useState, type DragEvent } from "react";
import {
  Download,
  File,
  FileArchive,
  FileAudio,
  FileCode,
  FileImage,
  FileSpreadsheet,
  FileText,
  FileVideo,
  FolderOpen,
  LoaderCircle,
  RefreshCw,
  Search,
  Trash2,
  UploadCloud,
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
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import type { Project } from "@/lib/work";
import {
  listFiles,
  uploadFile,
  downloadFile,
  removeFile,
  type StoredFile,
} from "@/lib/workspace";

const MAX_BYTES = 25 * 1024 * 1024;
const dateFormat = new Intl.DateTimeFormat("ru-RU", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});
const numberFormat = new Intl.NumberFormat("ru-RU", {
  maximumFractionDigits: 1,
});

function formatSize(bytes: number) {
  const unit =
    bytes < 1024 ? 0 : Math.min(3, Math.floor(Math.log2(bytes) / 10));
  return (
    numberFormat.format(bytes / 1024 ** unit) +
    " " +
    ["Б", "КиБ", "МиБ", "ГиБ"][unit]
  );
}

function formatDate(created: string) {
  const date = new Date(created);
  return Number.isNaN(date.getTime())
    ? "Дата неизвестна"
    : dateFormat.format(date);
}

function message(e: unknown, fallback: string) {
  return e instanceof Error && /[а-яё]/i.test(e.message) ? e.message : fallback;
}

function FileIcon({ name }: { name: string }) {
  const suffix = name.split(".").at(-1)?.toLowerCase() ?? "";
  const [Icon, color] =
    /^(jpe?g|heic|heif|webp|gif|svg|png|avif|bmp|tiff?)$/.test(suffix)
      ? [FileImage, "bg-fuchsia-500/10 text-fuchsia-700 dark:text-fuchsia-300"]
      : /^(csv|xlsx?|ods|xlsm)$/.test(suffix)
        ? [
            FileSpreadsheet,
            "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
          ]
        : /^(zip|7z|tar|rar|gz)$/.test(suffix)
          ? [FileArchive, "bg-amber-500/10 text-amber-800 dark:text-amber-300"]
          : /^(pdf|pptx?)$/.test(suffix)
            ? [FileText, "bg-rose-500/10 text-rose-700 dark:text-rose-300"]
            : /^(docx?|txt|rtf|odt|md)$/.test(suffix)
              ? [FileText, "bg-blue-500/10 text-blue-700 dark:text-blue-300"]
              : /^(mp4|mov|mkv|webm|avi)$/.test(suffix)
                ? [
                    FileVideo,
                    "bg-violet-500/10 text-violet-700 dark:text-violet-300",
                  ]
                : /^(mp3|ogg|m4a|wav|flac)$/.test(suffix)
                  ? [
                      FileAudio,
                      "bg-indigo-500/10 text-indigo-700 dark:text-indigo-300",
                    ]
                  : /^(json|css|xml|html|js|ts|py|bsl)$/.test(suffix)
                    ? [FileCode, "bg-sky-500/10 text-sky-700 dark:text-sky-300"]
                    : [File, "bg-muted text-muted-foreground"];
  return (
    <span
      className={cn(
        "flex size-9 shrink-0 items-center justify-center rounded-lg",
        color,
      )}
    >
      <Icon className="size-5" aria-hidden />
    </span>
  );
}

type Props = { project: Project; live: boolean };

export function ProjectFiles({ project, live }: Props) {
  const picker = useRef<HTMLInputElement>(null);
  const locked = useRef(false);
  const [files, setFiles] = useState<StoredFile[] | null>(null);
  const [loadError, setLoadError] = useState("");
  const [revision, setRevision] = useState(0);
  const [query, setQuery] = useState("");
  const [hover, setHover] = useState(false);
  const [upload, setUpload] = useState("");
  const [pending, setPending] = useState<{
    id: string;
    action: "download" | "remove";
  } | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [notice, setNotice] = useState("");
  const readOnly = project.archived;
  const busy = !!upload || !!pending;
  const canUpload = !readOnly && !!files && !busy;

  useEffect(() => {
    let active = true;
    listFiles(live, project.id)
      .then((rows) => {
        if (active)
          setFiles(
            [...rows].sort((a, b) => b.created.localeCompare(a.created)),
          );
      })
      .catch((e) => {
        if (active)
          setLoadError(message(e, "Не удалось загрузить список файлов."));
      });
    return () => {
      active = false;
    };
  }, [live, project.id, revision]);

  async function addFiles(batch: File[]) {
    if (!canUpload || locked.current || !batch.length) return;
    locked.current = true;
    setNotice("");
    setErrors([]);
    const failures: string[] = [];
    let saved = 0;
    try {
      for (const [i, file] of batch.entries()) {
        if (file.size > MAX_BYTES) {
          failures.push("«" + file.name + "» больше 25 МиБ.");
          continue;
        }
        setUpload(
          "Загрузка " + (i + 1) + " из " + batch.length + " — " + file.name,
        );
        try {
          const added = await uploadFile(live, project.id, file);
          setFiles((old) => [
            added,
            ...(old ?? []).filter((item) => item.id !== added.id),
          ]);
          saved++;
        } catch (e) {
          failures.push(
            "«" + file.name + "» — " + message(e, "не удалось загрузить файл."),
          );
        }
      }
      if (saved) {
        setQuery("");
        setNotice("Загружено " + saved + " из " + batch.length);
      }
      setErrors(failures);
    } finally {
      setUpload("");
      locked.current = false;
    }
  }

  function drop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setHover(false);
    void addFiles(Array.from(e.dataTransfer.files));
  }

  async function operate(file: StoredFile, action: "download" | "remove") {
    if (locked.current || (readOnly && action === "remove")) return;
    locked.current = true;
    setPending({ id: file.id, action });
    setErrors([]);
    setNotice("");
    try {
      if (action === "download") {
        await downloadFile(live, project.id, file);
      } else {
        await removeFile(live, project.id, file.id);
        setFiles((old) => (old ?? []).filter((item) => item.id !== file.id));
        setNotice(live ? "Файл перемещён в корзину" : "Файл удалён");
      }
    } catch (e) {
      setErrors([
        message(
          e,
          action === "download"
            ? "Не удалось скачать файл."
            : "Не удалось удалить файл.",
        ),
      ]);
    } finally {
      setPending(null);
      locked.current = false;
    }
  }

  const filter = query.trim().toLocaleLowerCase("ru");
  const visible = (files ?? []).filter((f) =>
    f.name.toLocaleLowerCase("ru").includes(filter),
  );
  const total = visible.reduce((sum, f) => sum + f.size, 0);
  const storageHint = live
    ? "Файлы хранятся на сервере отдельно от досье."
    : "В демо файлы доступны только в этом браузере на вашем устройстве.";

  if (loadError) {
    return (
      <div className="grid justify-items-center gap-4 rounded-xl border p-6 text-center">
        <p role="alert" className="text-sm text-destructive">
          {loadError}
        </p>
        <Button
          variant="outline"
          onClick={() => {
            setLoadError("");
            setRevision((v) => v + 1);
          }}
        >
          <RefreshCw aria-hidden /> Попробовать снова
        </Button>
      </div>
    );
  }
  if (!files) {
    return (
      <div
        role="status"
        className="flex items-center justify-center gap-2 py-14 text-sm text-muted-foreground"
      >
        <LoaderCircle className="size-4 animate-spin" aria-hidden /> Загружаем
        список файлов…
      </div>
    );
  }

  return (
    <section
      className="@container min-w-0 space-y-4"
      aria-label="Хранилище проекта"
    >
      {readOnly ? (
        <p className="rounded-lg bg-muted px-4 py-3 text-sm">
          Проект в архиве. Доступно только скачивание. {storageHint}
        </p>
      ) : (
        <div className="space-y-2">
          <div
            className={cn(
              "flex min-w-0 flex-col items-center justify-center gap-3 rounded-xl border border-dashed px-4 py-5 text-center transition-colors @xl:flex-row @xl:justify-start @xl:text-left",
              hover
                ? "border-primary bg-primary/10"
                : "border-primary/35 bg-primary/[0.025]",
            )}
            onDragOver={(e) => {
              e.preventDefault();
              const accepts =
                canUpload && e.dataTransfer.types.includes("Files");
              e.dataTransfer.dropEffect = accepts ? "copy" : "none";
              setHover(accepts);
            }}
            onDragLeave={(e) => {
              if (
                !(
                  e.relatedTarget instanceof Node &&
                  e.currentTarget.contains(e.relatedTarget)
                )
              )
                setHover(false);
            }}
            onDrop={drop}
          >
            <div className="hidden size-11 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary @xl:grid">
              <UploadCloud className="size-5" aria-hidden />
            </div>
            <div className="min-w-0 @xl:mr-auto">
              <p className="text-sm font-semibold">
                {hover ? (
                  "Отпустите файлы здесь"
                ) : (
                  <>
                    <span className="hidden @xl:inline">
                      Перетащите файлы сюда
                    </span>
                    <span className="@xl:hidden">Загрузка с устройства</span>
                  </>
                )}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                До 25 МиБ на файл
              </p>
            </div>
            <input
              ref={picker}
              type="file"
              hidden
              multiple
              disabled={!canUpload}
              aria-label="Выбор файлов"
              onChange={(e) => {
                const batch = Array.from(e.currentTarget.files ?? []);
                e.currentTarget.value = "";
                void addFiles(batch);
              }}
            />
            <Button
              type="button"
              className="h-11 w-full @xl:w-auto"
              disabled={!canUpload}
              onClick={() => picker.current?.click()}
            >
              {upload ? (
                <LoaderCircle className="animate-spin" aria-hidden />
              ) : (
                <UploadCloud aria-hidden />
              )}
              {upload ? "Загрузка…" : "Выбрать файлы"}
            </Button>
          </div>
          <p className="text-xs leading-relaxed text-muted-foreground">
            {storageHint}
          </p>
        </div>
      )}

      <div role="status" className="text-sm wrap-anywhere empty:hidden">
        {upload || notice}
      </div>
      {!!errors.length && (
        <div
          role="alert"
          className="flex min-w-0 items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 p-3"
        >
          <ul className="max-h-40 min-w-0 flex-1 space-y-1 overflow-auto text-sm text-destructive wrap-anywhere">
            {errors.map((text, i) => (
              <li key={i}>{text}</li>
            ))}
          </ul>
          <Button
            type="button"
            size="icon"
            variant="ghost"
            aria-label="Закрыть сообщение"
            onClick={() => setErrors([])}
          >
            <X aria-hidden />
          </Button>
        </div>
      )}

      {files.length === 0 ? (
        <div className="grid justify-items-center gap-2 rounded-xl border py-10 text-sm text-muted-foreground">
          <FolderOpen className="size-7" aria-hidden />
          <p>В проекте пока нет файлов</p>
        </div>
      ) : (
        <>
          <div className="flex flex-col gap-2 @xl:flex-row @xl:items-center @xl:justify-between">
            <div className="relative min-w-0 @xl:w-72">
              <Search
                className="pointer-events-none absolute top-3 left-3 size-4 text-muted-foreground"
                aria-hidden
              />
              <Input
                className="h-10 pr-10 pl-9"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Поиск по названию"
                aria-label="Поиск файлов"
              />
              {query && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="absolute top-0 right-0 size-10"
                  aria-label="Очистить поиск"
                  onClick={() => setQuery("")}
                >
                  <X aria-hidden />
                </Button>
              )}
            </div>
            <div
              role="status"
              className="flex gap-4 text-sm text-muted-foreground tabular-nums"
            >
              <span>
                {filter
                  ? "Найдено " + visible.length + " из " + files.length
                  : "Всего файлов " + files.length}
              </span>
              <span>{formatSize(total)}</span>
            </div>
          </div>
          {!visible.length ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              Файлы с таким названием не найдены
            </p>
          ) : (
            <ul
              className="divide-y overflow-hidden rounded-xl border bg-card text-card-foreground"
              aria-label="Файлы проекта"
            >
              {visible.map((file) => (
                <li
                  key={file.id}
                  className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-1 gap-y-1 px-2 py-3 hover:bg-muted/40 @lg:px-4 @3xl:grid-cols-[minmax(0,1fr)_7rem_12rem_auto] @3xl:gap-x-4"
                >
                  <div className="flex min-w-0 items-center gap-2 @lg:gap-3">
                    <FileIcon name={file.name} />
                    <bdi className="min-w-0 text-sm font-medium wrap-anywhere">
                      {file.name}
                    </bdi>
                  </div>
                  <div className="col-span-2 flex flex-wrap gap-x-3 gap-y-1 pl-11 text-xs text-muted-foreground tabular-nums @lg:pl-12 @3xl:contents @3xl:text-sm">
                    <span
                      title={file.size.toLocaleString("ru-RU") + " Б"}
                      className="@3xl:text-right"
                    >
                      {formatSize(file.size)}
                    </span>
                    <time dateTime={file.created} className="@3xl:text-right">
                      {formatDate(file.created)}
                    </time>
                  </div>
                  <div className="col-start-2 row-start-1 flex items-center @3xl:col-start-4">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="size-11"
                      disabled={busy}
                      title="Скачать"
                      aria-label={"Скачать «" + file.name + "»"}
                      onClick={() => void operate(file, "download")}
                    >
                      {pending?.id === file.id &&
                      pending.action === "download" ? (
                        <LoaderCircle className="animate-spin" aria-hidden />
                      ) : (
                        <Download aria-hidden />
                      )}
                    </Button>
                    {!readOnly && (
                      <AlertDialog>
                        <AlertDialogTrigger asChild>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="size-11 text-muted-foreground hover:text-destructive"
                            disabled={busy}
                            title="Удалить"
                            aria-label={"Удалить «" + file.name + "»"}
                          >
                            {pending?.id === file.id &&
                            pending.action === "remove" ? (
                              <LoaderCircle
                                className="animate-spin"
                                aria-hidden
                              />
                            ) : (
                              <Trash2 aria-hidden />
                            )}
                          </Button>
                        </AlertDialogTrigger>
                        <AlertDialogContent className="max-h-[90dvh] w-[calc(100%-2rem)] overflow-y-auto">
                          <AlertDialogHeader>
                            <AlertDialogTitle>Удалить файл?</AlertDialogTitle>
                            <AlertDialogDescription className="wrap-anywhere">
                              «{file.name}»{" "}
                              {live
                                ? "переместится в корзину."
                                : "будет удалён из браузера без возможности восстановления."}
                            </AlertDialogDescription>
                          </AlertDialogHeader>
                          <AlertDialogFooter>
                            <AlertDialogCancel className="h-11">
                              Отмена
                            </AlertDialogCancel>
                            <AlertDialogAction
                              className="h-11"
                              variant="destructive"
                              onClick={() => void operate(file, "remove")}
                            >
                              Удалить
                            </AlertDialogAction>
                          </AlertDialogFooter>
                        </AlertDialogContent>
                      </AlertDialog>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}
