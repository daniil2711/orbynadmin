"use client";

import { useMemo, useState } from "react";
import {
  ArrowDownToLine,
  ChevronDown,
  ChevronRight,
  Search,
  X,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { stageLabel, type Project } from "@/lib/work";

const labels = {
  all: "Все оплаты",
  remaining: "Ожидается оплата",
  unpaid: "Без оплаты",
  partial: "Частично",
  paid: "Оплачено",
  overpaid: "Переплата",
  missing: "Без суммы",
  manual: "Уточнить сумму",
};
type Filter = keyof typeof labels;
const zero = BigInt(0);
const hundred = BigInt(100);

function cents(value: number) {
  const result = Math.round(value * 100);
  return Number.isSafeInteger(result) && result >= 0 ? BigInt(result) : null;
}

function format(value: bigint, csv = false) {
  const rubles = value / hundred;
  const fraction = value % hundred;
  const main = csv ? String(rubles) : rubles.toLocaleString("ru-RU");
  const tail = fraction ? "," + String(fraction).padStart(2, "0") : "";
  return main + tail + (csv ? "" : " ₽");
}

function entry(project: Project) {
  const amount = project.amountText?.trim() ? null : cents(project.amount);
  const paid = project.paidText?.trim() ? null : cents(project.paid);
  const status =
    amount === null || paid === null
      ? ("manual" as const)
      : !amount
        ? ("missing" as const)
        : !paid
          ? ("unpaid" as const)
          : paid > amount
            ? ("overpaid" as const)
            : paid === amount
              ? ("paid" as const)
              : ("partial" as const);
  const remaining =
    amount && paid !== null ? (amount > paid ? amount - paid : zero) : null;
  const surplus = amount && paid && paid > amount ? paid - amount : zero;
  return { project, status, amount, paid, remaining, surplus };
}
type Entry = ReturnType<typeof entry>;

function totals(rows: Entry[]) {
  let amount = zero,
    paid = zero,
    remaining = zero,
    surplus = zero,
    excluded = 0;
  for (const row of rows) {
    if (row.amount === null || row.paid === null) {
      excluded++;
      continue;
    }
    amount += row.amount;
    paid += row.paid;
    remaining += row.remaining ?? zero;
    surplus += row.surplus;
  }
  return { amount, paid, remaining, surplus, excluded };
}

function csvCell(text: string) {
  // Prevent quoted names and free-form payment descriptions becoming formulas.
  const value = text.replace(/[\r\n\t]+/g, " ").replaceAll('"', '""');
  const guard = /^[\s\u200B-\u200D\u2060]*[=+@＝＋＠－-]/u.test(value)
    ? "'"
    : "";
  return '"' + guard + value + '"';
}

function exportRows(rows: Entry[]) {
  const table = [
    [
      "Проект",
      "Клиент",
      "Этап",
      "Архив",
      "Состояние оплаты",
      "Сумма, ₽",
      "Оплачено, ₽",
      "Остаток, ₽",
      "Переплата, ₽",
    ],
    ...rows.map(({ project: p, status, amount, paid, remaining, surplus }) => [
      p.project || p.id,
      p.client,
      stageLabel(p.stage),
      p.archived ? "Да" : "Нет",
      labels[status],
      amount === null ? p.amountText || "" : amount ? format(amount, true) : "",
      paid === null ? p.paidText || "" : format(paid, true),
      remaining === null ? "" : format(remaining, true),
      remaining === null ? "" : format(surplus, true),
    ]),
  ];
  const csv = table.map((row) => row.map(csvCell).join(";")).join("\r\n");
  const url = URL.createObjectURL(
    new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download =
    "Оплаты-по-проектам-" + new Date().toLocaleDateString("ru-RU") + ".csv";
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

const statusTone = {
  unpaid: "bg-amber-500/10 text-amber-900 dark:text-amber-200",
  partial: "bg-blue-500/10 text-blue-800 dark:text-blue-300",
  paid: "bg-emerald-500/10 text-emerald-800 dark:text-emerald-300",
  overpaid: "bg-violet-500/10 text-violet-800 dark:text-violet-300",
  missing: "bg-muted text-muted-foreground",
  manual: "bg-orange-500/10 text-orange-800 dark:text-orange-300",
};

function PaymentRow({
  row,
  onOpen,
}: {
  row: Entry;
  onOpen: (p: Project) => void;
}) {
  const { project: p, status, amount, paid, remaining, surplus } = row;
  return (
    <li>
      <button
        type="button"
        className="grid w-full min-w-0 grid-cols-[minmax(0,1fr)_auto_1rem] items-center gap-x-2 gap-y-3 px-3 py-3 text-left text-sm hover:bg-muted/40 focus-visible:outline-offset-[-3px] @3xl:grid-cols-[minmax(0,1fr)_9rem_minmax(0,2fr)_1rem] @3xl:px-4"
        onClick={() => onOpen(p)}
      >
        <span className="min-w-0 wrap-anywhere">
          <span className="block font-medium">{p.project || p.id}</span>
          {p.client && (
            <span className="block text-xs text-muted-foreground">
              {p.client}
            </span>
          )}
          {p.archived && (
            <span className="text-xs text-muted-foreground">Архив</span>
          )}
        </span>
        <span
          className={cn(
            "max-w-28 justify-self-start rounded-md px-2 py-1 text-xs font-medium @3xl:max-w-none",
            statusTone[status],
          )}
        >
          {labels[status]}
        </span>
        <span className="col-span-3 row-start-2 grid min-w-0 grid-cols-3 gap-2 text-right text-[13px] tabular-nums wrap-anywhere @3xl:col-span-1 @3xl:col-start-3 @3xl:row-start-1 @3xl:text-sm">
          <span className="text-left @3xl:text-right">
            <span className="mb-0.5 block text-xs text-muted-foreground @3xl:sr-only">
              Сумма
            </span>
            {amount ? format(amount) : p.amountText || "—"}
          </span>
          <span>
            <span className="mb-0.5 block text-xs text-muted-foreground @3xl:sr-only">
              Оплачено
            </span>
            {paid !== null ? format(paid) : p.paidText || "—"}
          </span>
          <span className="font-medium">
            <span className="mb-0.5 block text-xs font-normal text-muted-foreground @3xl:sr-only">
              Остаток
            </span>
            {remaining !== null ? format(remaining) : "—"}
            {surplus > zero && (
              <span className="block text-xs font-normal text-violet-700 dark:text-violet-300">
                +{format(surplus)}
              </span>
            )}
          </span>
        </span>
        <ChevronRight
          className="col-start-3 row-start-1 size-4 text-muted-foreground @3xl:col-start-4"
          aria-hidden
        />
      </button>
    </li>
  );
}

export function Finance({
  projects,
  onOpen,
}: {
  projects: Project[];
  onOpen: (p: Project) => void;
}) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [archive, setArchive] = useState(false);
  const rows = useMemo(() => {
    const search = query.trim().toLocaleLowerCase("ru");
    return projects
      .filter(
        (p) =>
          (archive || !p.archived) &&
          (!search ||
            [p.project, p.client].some((value) =>
              value.toLocaleLowerCase("ru").includes(search),
            )),
      )
      .map(entry)
      .filter(
        (row) =>
          filter === "all" ||
          row.status === filter ||
          (filter === "remaining" && !!row.remaining),
      );
  }, [projects, archive, query, filter]);
  const summary = totals(rows);
  const filtered = query.trim() || filter !== "all";

  return (
    <section
      className="@container min-w-0 space-y-4"
      aria-label="Оплата по проектам"
    >
      <div className="grid gap-2 @xl:grid-cols-[minmax(0,1fr)_auto] @4xl:grid-cols-[minmax(0,1fr)_auto_auto_auto] @4xl:items-center">
        <div className="relative min-w-0">
          <Search
            aria-hidden
            className="pointer-events-none absolute top-3 left-3 size-4 text-muted-foreground"
          />
          <Input
            className="h-10 pr-10 pl-9"
            aria-label="Поиск по проекту или клиенту"
            placeholder="Проект или клиент"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          {query && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Очистить поиск"
              className="absolute top-0 right-0 size-10"
              onClick={() => setQuery("")}
            >
              <X aria-hidden />
            </Button>
          )}
        </div>
        <div className="relative">
          <select
            aria-label="Состояние оплаты"
            className="h-10 w-full cursor-pointer appearance-none rounded-lg border border-input bg-card pr-9 pl-3 text-sm font-medium outline-primary"
            value={filter}
            onChange={(e) => setFilter(e.target.value as Filter)}
          >
            {Object.entries(labels).map(([choice, label]) => (
              <option value={choice} key={choice}>
                {label}
              </option>
            ))}
          </select>
          <ChevronDown
            className="pointer-events-none absolute top-3 right-3 size-4"
            aria-hidden
          />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-x-3 @xl:col-span-2 @4xl:contents">
          <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm @4xl:px-2">
            <input
              type="checkbox"
              className="size-4 cursor-pointer accent-primary"
              checked={archive}
              onChange={(e) => setArchive(e.target.checked)}
            />
            Включить архив
          </label>
          <Button
            type="button"
            variant="outline"
            className="h-10"
            disabled={!rows.length}
            onClick={() => exportRows(rows)}
          >
            <ArrowDownToLine aria-hidden /> Скачать CSV
          </Button>
        </div>
      </div>
      <div className="overflow-hidden rounded-xl border bg-card">
        <dl className="grid min-w-0 grid-cols-2 gap-px bg-border @xl:grid-cols-3">
          {(
            [
              ["Запланировано", summary.amount],
              ["Оплачено", summary.paid],
              ["Осталось получить", summary.remaining],
            ] as const
          ).map(([title, value], index) => (
            <div
              key={title}
              className={cn(
                "grid min-w-0 content-start gap-1 bg-card p-3 @xl:p-4",
                index === 2 && "col-span-2 @xl:col-span-1",
              )}
            >
              <dt className="text-xs text-muted-foreground @xl:text-sm">
                {title}
              </dt>
              <dd
                className={cn(
                  "text-base font-semibold tracking-tight tabular-nums wrap-anywhere @xl:text-xl",
                  index === 2 && "text-primary",
                )}
              >
                {rows.length > summary.excluded ? format(value) : "—"}
              </dd>
            </div>
          ))}
        </dl>
        <div className="space-y-1 border-t px-3 py-2.5 text-xs leading-relaxed text-muted-foreground @xl:px-4">
          <p>
            Суммы по выбранным карточкам. Остаток показывает ожидаемую оплату
            без учёта сроков.
          </p>
          {summary.surplus > zero && (
            <p>
              Переплаты на {format(summary.surplus)} не уменьшают остатки по
              другим проектам.
            </p>
          )}
          {summary.excluded > 0 && (
            <p>
              Вне расчёта {summary.excluded} из {rows.length}. Проверьте записи
              с пометкой «Уточнить сумму».
            </p>
          )}
        </div>
      </div>
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold">Оплаты по проектам</h2>
        <span
          role="status"
          className="text-sm text-muted-foreground tabular-nums"
        >
          Всего {rows.length}
        </span>
      </div>
      {rows.length ? (
        <div className="min-w-0 overflow-hidden rounded-xl border bg-card">
          <div
            aria-hidden
            className="hidden grid-cols-[minmax(0,1fr)_9rem_minmax(0,2fr)_1rem] items-center gap-2 border-b bg-muted/50 px-4 py-3 text-xs font-medium text-muted-foreground @3xl:grid"
          >
            <span>Проект и клиент</span>
            <span>Оплата</span>
            <div className="grid grid-cols-3 gap-2 text-right">
              <span>Сумма</span>
              <span>Оплачено</span>
              <span>Остаток</span>
            </div>
          </div>
          <ul className="divide-y">
            {rows.map((row) => (
              <PaymentRow key={row.project.id} row={row} onOpen={onOpen} />
            ))}
          </ul>
        </div>
      ) : (
        <div className="grid justify-items-center gap-3 rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">
          {filtered
            ? "Нет проектов с такими условиями"
            : "Нет проектов для расчёта"}
          {filtered && (
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setFilter("all");
                setQuery("");
              }}
            >
              Сбросить фильтры
            </Button>
          )}
        </div>
      )}
    </section>
  );
}
