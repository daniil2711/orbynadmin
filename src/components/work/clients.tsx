"use client";

import { useId, useMemo, useState } from "react";
import {
  Archive,
  ChevronDown,
  ChevronRight,
  Plus,
  Search,
  UsersRound,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { stageLabel, type Project } from "@/lib/work";

type Props = {
  projects: Project[];
  onOpen: (project: Project) => void;
  onCreate: (client: string) => void;
};

type Client = {
  key: string;
  name: string;
  projects: Project[];
  active: number;
};

const clean = (text: string) =>
  text.normalize("NFC").trim().replace(/\s+/gu, " ");
const searchable = (text: string) =>
  clean(text).toLocaleLowerCase("ru").replaceAll("ё", "е");
const byArchive = (a: Project, b: Project) =>
  Number(a.archived) - Number(b.archived);
const forms = new Intl.PluralRules("ru");
function activeLabel(count: number) {
  const form = forms.select(count);
  return (
    count +
    " " +
    (form === "one"
      ? "текущий проект"
      : form === "few"
        ? "текущих проекта"
        : "текущих проектов")
  );
}

const collator = new Intl.Collator("ru", { numeric: true });

function directory(projects: Project[]) {
  const missing: Project[] = [];
  const groups = new Map<string, Client>();
  for (const p of [...projects].sort(byArchive)) {
    const name = clean(p.client ?? "");
    if (!name || /^[-‐‑‒–—―−\s]+$/u.test(name)) {
      missing.push(p);
      continue;
    }
    // Одинаковый регистр и пробелы допустимы. Не отбрасываем кавычки, ИП, ООО или букву ё.
    const key = name.toLocaleLowerCase("ru");
    let client = groups.get(key);
    if (!client) {
      client = { name, key, projects: [], active: 0 };
      groups.set(key, client);
    }
    client.projects.push(p);
    if (!p.archived) client.active++;
  }
  const clients = [...groups.values()].sort(
    (a, b) =>
      Number(!a.active) - Number(!b.active) || collator.compare(a.name, b.name),
  );
  return { clients, missing };
}

const palettes = [
  "bg-indigo-500/10 text-indigo-700 dark:text-indigo-300",
  "bg-teal-500/10 text-teal-800 dark:text-teal-300",
  "bg-sky-500/10 text-sky-800 dark:text-sky-300",
  "bg-fuchsia-500/10 text-fuchsia-800 dark:text-fuchsia-300",
  "bg-amber-500/15 text-amber-900 dark:text-amber-300",
];

function Initials({ client }: { client: Client }) {
  const letters = client.name.match(/[\p{L}\p{N}]+/gu) ?? [];
  const initials = letters
    .slice(0, 2)
    .map((s) => Array.from(s)[0])
    .join("")
    .toLocaleUpperCase("ru");
  const color = Array.from(client.key).reduce(
    (h, s) => (h * 31 + s.charCodeAt(0)) % palettes.length,
    0,
  );
  return (
    <span
      aria-hidden
      className={cn(
        "grid size-10 shrink-0 place-items-center rounded-xl text-sm font-semibold",
        palettes[color],
      )}
    >
      {initials || <UsersRound className="size-4" />}
    </span>
  );
}

function ProjectRows({ projects, onOpen }: Pick<Props, "projects" | "onOpen">) {
  return (
    <ul className="divide-y">
      {projects.map((p) => (
        <li key={p.id}>
          <button
            type="button"
            onClick={() => onOpen(p)}
            className="flex w-full items-center gap-3 rounded-lg px-3 py-3 text-left hover:bg-muted/60 focus-visible:-outline-offset-2 @lg:px-4"
          >
            <span className="min-w-0 flex-1">
              <span className="block text-sm leading-5 font-medium [overflow-wrap:anywhere]">
                {p.project || p.id}
              </span>
              <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground [overflow-wrap:anywhere]">
                <span>{stageLabel(p.stage)}</span>
                {p.archived && (
                  <span className="inline-flex items-center gap-1">
                    <Archive aria-hidden className="size-3.5" />В архиве
                  </span>
                )}
              </span>
            </span>
            {!p.archived && p.next && (
              <span className="hidden w-[45%] text-sm text-muted-foreground [overflow-wrap:anywhere] @2xl:line-clamp-2">
                {p.next}
              </span>
            )}
            <ChevronRight
              aria-hidden
              className="size-4 shrink-0 text-muted-foreground"
            />
          </button>
        </li>
      ))}
    </ul>
  );
}

export function Clients({ projects, onOpen, onCreate }: Props) {
  const [query, setQuery] = useState("");
  const [withoutClient, setWithoutClient] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const prefix = useId();
  const { clients, missing } = useMemo(() => directory(projects), [projects]);
  const needle = searchable(query);
  const matches = (p: Project) => searchable(p.project).includes(needle);
  const visible = clients.filter(
    (c) => searchable(c.name).includes(needle) || c.projects.some(matches),
  );
  const unassigned = missing.filter(matches);
  const empty = withoutClient ? !unassigned.length : !visible.length;
  return (
    <div className="@container min-w-0">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-1 rounded-lg bg-muted p-1 text-sm">
          {([false, true] as const).map((flag) => (
            <button
              key={String(flag)}
              type="button"
              aria-pressed={flag === withoutClient}
              className={cn(
                "flex min-h-10 items-center gap-2 rounded-md px-2.5 text-sm font-medium @lg:px-3",
                flag === withoutClient
                  ? "bg-card text-card-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground",
              )}
              onClick={() => setWithoutClient(flag)}
            >
              {flag ? "Без клиента" : "Клиенты"}
              <span className="text-xs text-muted-foreground tabular-nums">
                {flag ? missing.length : clients.length}
              </span>
            </button>
          ))}
        </div>
        <div className="relative w-full @2xl:max-w-xs">
          <Search
            aria-hidden
            className="pointer-events-none absolute top-3 left-3 size-4 text-muted-foreground"
          />
          <Input
            type="text"
            aria-label="Поиск по клиентам и проектам"
            placeholder={
              withoutClient ? "Название проекта" : "Клиент или проект"
            }
            className="h-10 bg-card px-9"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          {query && (
            <Button
              variant="ghost"
              size="icon"
              className="absolute top-0 right-0 size-10"
              aria-label="Очистить поиск"
              onClick={() => setQuery("")}
            >
              <X />
            </Button>
          )}
        </div>
      </div>
      {empty ? (
        <div
          role="status"
          className="grid min-h-56 place-content-center justify-items-center gap-3 rounded-xl border border-dashed bg-card p-5 text-center text-sm"
        >
          <UsersRound aria-hidden className="size-6 text-muted-foreground" />
          <p className="max-w-xs">
            {needle
              ? "Совпадений нет"
              : withoutClient
                ? "Нет проектов без клиента"
                : "Клиенты появятся здесь из карточек проектов."}
          </p>
          {needle ? (
            <Button variant="outline" onClick={() => setQuery("")}>
              Сбросить поиск
            </Button>
          ) : (
            !withoutClient &&
            (missing.length ? (
              <Button variant="outline" onClick={() => setWithoutClient(true)}>
                Проекты без клиента
              </Button>
            ) : (
              <Button onClick={() => onCreate("")}>
                <Plus />
                Новый проект
              </Button>
            ))
          )}
        </div>
      ) : withoutClient ? (
        <>
          <p className="mb-3 text-sm text-muted-foreground">
            Откройте карточку проекта и укажите клиента.
          </p>
          <div className="rounded-xl border bg-card">
            <ProjectRows projects={unassigned} onOpen={onOpen} />
          </div>
        </>
      ) : (
        <ul className="divide-y rounded-xl border bg-card">
          {visible.map((c, index) => {
            const open = selected === c.key;
            const archiveCount = c.projects.length - c.active;
            const preview = c.projects.find(matches) ?? c.projects[0];
            const panelId = prefix + "-" + index;
            return (
              <li key={c.key} className="min-w-0">
                <button
                  type="button"
                  aria-expanded={open}
                  aria-controls={open ? panelId : undefined}
                  className={cn(
                    "flex w-full min-w-0 items-center gap-3 rounded-xl px-3 py-3 text-left focus-visible:-outline-offset-2 @lg:px-4",
                    open ? "bg-primary/5" : "hover:bg-muted/50",
                  )}
                  onClick={() => setSelected(open ? null : c.key)}
                >
                  <Initials client={c} />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold [overflow-wrap:anywhere]">
                      {c.name}
                    </span>
                    <span className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground tabular-nums">
                      {c.active > 0 && <span>{activeLabel(c.active)}</span>}
                      {archiveCount > 0 && <span>{archiveCount} в архиве</span>}
                    </span>
                    {!open && (
                      <span className="mt-1.5 block truncate text-xs text-muted-foreground @2xl:hidden">
                        {preview.project}
                      </span>
                    )}
                  </span>
                  {!open && (
                    <span className="hidden w-[42%] truncate text-sm text-muted-foreground @2xl:block">
                      {preview.project}
                    </span>
                  )}
                  <ChevronDown
                    aria-hidden
                    className={cn(
                      "size-4 shrink-0 text-muted-foreground transition-transform",
                      open && "rotate-180",
                    )}
                  />
                </button>
                {open && (
                  <div
                    id={panelId}
                    className="mx-2 my-2 rounded-xl border bg-muted/15 @2xl:mr-4 @2xl:ml-16"
                  >
                    <ProjectRows projects={c.projects} onOpen={onOpen} />
                    <div className="border-t px-3 py-2">
                      <Button
                        className="h-10 w-full @lg:w-auto"
                        variant="outline"
                        onClick={() => onCreate(c.name)}
                      >
                        <Plus />
                        Новый проект
                      </Button>
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
