"use client";

import { useState, useEffect } from "react";
import {
  CalendarDays,
  ChevronRight,
  ArrowUp,
  Clock3,
  CalendarCheck,
} from "lucide-react";
import {
  isDeadlineDate,
  localDate,
  stageLabel,
  type Project,
} from "@/lib/work";
import { cn } from "@/lib/utils";

function asDate(value?: string) {
  return value && isDeadlineDate(value) ? value : "";
}
const day = new Intl.DateTimeFormat("ru-RU", {
  weekday: "long",
  day: "numeric",
  month: "long",
});
const short = new Intl.DateTimeFormat("ru-RU", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

const buckets = [
  {
    name: "Срок прошёл",
    icon: Clock3,
    color: "text-red-700 dark:text-red-300",
  },
  {
    name: "Срок сегодня",
    icon: CalendarDays,
    color: "text-amber-800 dark:text-amber-300",
  },
  {
    name: "В ближайшие 7 дней",
    icon: CalendarCheck,
    color: "text-emerald-800 dark:text-emerald-300",
  },
  {
    name: "Высокий приоритет",
    icon: ArrowUp,
    color: "text-muted-foreground",
  },
];

export function Today({
  projects,
  onOpen,
}: {
  projects: Project[];
  onOpen: (p: Project) => void;
}) {
  const [today, setToday] = useState(() => localDate(new Date()));
  useEffect(() => {
    const update = () => setToday(localDate(new Date()));
    const timer = window.setInterval(update, 60000);
    document.addEventListener("visibilitychange", update);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", update);
    };
  }, []);
  const date = new Date(today + "T12:00:00");
  const end = new Date(date);
  end.setDate(end.getDate() + 7);
  const through = localDate(end);
  const groups: Project[][] = buckets.map(() => []);
  for (const p of projects) {
    if (p.archived || p.stage === "готово" || p.stage === "пауза") continue;
    const d = asDate(p.deadline);
    if (d && d <= through) groups[d < today ? 0 : d === today ? 1 : 2].push(p);
    else if (p.priority === 1) groups[3].push(p);
  }
  return (
    <section className="@container min-w-0">
      <div className="mb-5 flex flex-wrap items-baseline justify-between gap-2">
        <p className="font-semibold first-letter:uppercase">
          {day.format(date)}
        </p>
        <p className="text-sm text-muted-foreground">
          Завершённые проекты, архив и паузы скрыты.
        </p>
      </div>
      {!groups.some((g) => g.length) && (
        <div className="grid justify-items-center gap-3 rounded-xl border bg-card px-4 py-12 text-center">
          <CalendarCheck className="size-6 text-muted-foreground" />
          <p className="font-medium">Близких сроков и важных проектов нет</p>
          <p className="text-sm text-muted-foreground">
            Здесь появятся проекты со сроком на ближайшую неделю и проекты с
            высоким приоритетом.
          </p>
        </div>
      )}
      {buckets.map(({ name, icon: Icon, color }, i) => {
        const rows = groups[i];
        if (!rows.length) return null;
        rows.sort(
          (a, b) =>
            (asDate(a.deadline) || "z").localeCompare(
              asDate(b.deadline) || "z",
            ) || a.priority - b.priority,
        );
        return (
          <section key={name} className="mb-6">
            <h2 className="mb-2.5 flex items-center gap-2 text-sm font-semibold">
              <Icon className={cn("size-4", color)} />
              {name}
              <span className="text-muted-foreground tabular-nums">
                {rows.length}
              </span>
            </h2>
            <div className="divide-y overflow-hidden rounded-xl border bg-card">
              {rows.map((p) => (
                <button
                  key={p.id}
                  onClick={() => onOpen(p)}
                  className="grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 px-4 py-3 text-left text-sm hover:bg-muted/60 focus-visible:-outline-offset-3 @3xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)_auto_auto]"
                >
                  <span className="grid min-w-0 gap-1 wrap-anywhere">
                    <span className="font-semibold">{p.project || p.id}</span>
                    <span className="text-xs text-muted-foreground">
                      {p.client || stageLabel(p.stage)}
                    </span>
                  </span>
                  <span className="col-span-2 row-start-2 wrap-anywhere @3xl:col-span-1 @3xl:row-start-auto">
                    {p.next || (
                      <span className="text-muted-foreground">
                        Следующий шаг не указан
                      </span>
                    )}
                  </span>
                  <span
                    className={cn(
                      "max-w-32 text-right text-xs font-medium wrap-anywhere @3xl:text-sm",
                      color,
                    )}
                  >
                    {asDate(p.deadline)
                      ? short.format(new Date(p.deadline + "T00:00:00Z"))
                      : p.deadline || "Без срока"}
                  </span>
                  <ChevronRight className="hidden size-4 text-muted-foreground @3xl:block" />
                </button>
              ))}
            </div>
          </section>
        );
      })}
    </section>
  );
}
