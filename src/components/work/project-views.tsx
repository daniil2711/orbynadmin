"use client";

import {
  Archive,
  ArrowDown,
  ArrowUp,
  CalendarDays,
  CornerDownRight,
  Pencil,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn } from "@/lib/utils";
import {
  isDeadlineDate,
  money,
  stageLabel,
  stages,
  type Project,
} from "@/lib/work";

type Props = {
  projects: Project[];
  view: "list" | "board";
  onOpen: (project: Project) => void;
  onEdit: (project: Project) => void;
};

type RowProps = Pick<Props, "onOpen" | "onEdit"> & { project: Project };

const stageColors = new Map([
  ["лид", "bg-sky-500/10 text-sky-800 dark:text-sky-300"],
  ["задача", "bg-slate-500/10 text-slate-700 dark:text-slate-300"],
  ["кп", "bg-violet-500/10 text-violet-800 dark:text-violet-300"],
  ["договор", "bg-fuchsia-500/10 text-fuchsia-800 dark:text-fuchsia-300"],
  ["предоплата", "bg-amber-500/15 text-amber-900 dark:text-amber-300"],
  ["выполнение", "bg-blue-500/10 text-blue-800 dark:text-blue-300"],
  ["готово", "bg-emerald-500/10 text-emerald-800 dark:text-emerald-300"],
  ["пауза", "bg-orange-500/10 text-orange-800 dark:text-orange-300"],
]);

function nameOf(p: Project) {
  return p.project?.trim() || p.id || "Без названия";
}

function stageKey(p: Project) {
  return p.stage?.trim().toLowerCase() || "";
}

function Stage({ project }: { project: Project }) {
  const key = stageKey(project);
  return (
    <Badge
      variant="secondary"
      className={cn(
        "max-w-full rounded-md px-2 py-1 h-auto",
        stageColors.get(key),
      )}
    >
      <span className="truncate">{stageLabel(key)}</span>
    </Badge>
  );
}

function ProjectName({ project: p, onOpen }: Omit<RowProps, "onEdit">) {
  const client = p.client?.trim() || p.type?.trim();
  return (
    <div className="min-w-0">
      <button
        type="button"
        onClick={() => onOpen(p)}
        className="block max-w-full cursor-pointer text-left text-sm leading-5 font-semibold whitespace-normal outline-none after:absolute after:inset-0 after:rounded-[inherit] focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset"
      >
        <span className="line-clamp-2 [overflow-wrap:anywhere]">
          {nameOf(p)}
        </span>
      </button>
      {(client || p.archived || p.priority === 1 || p.priority === 3) && (
        <div className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
          {p.archived ? (
            <span className="inline-flex shrink-0 items-center gap-1">
              <Archive className="size-3" aria-hidden />
              Архив
            </span>
          ) : p.priority === 1 ? (
            <ArrowUp
              className="size-3.5 shrink-0 text-rose-600 dark:text-rose-400"
              role="img"
              aria-label="Высокий приоритет"
            />
          ) : p.priority === 3 ? (
            <ArrowDown
              className="size-3.5 shrink-0"
              role="img"
              aria-label="Низкий приоритет"
            />
          ) : null}
          {client && <span className="truncate">{client}</span>}
        </div>
      )}
    </div>
  );
}

function Edit({ project, onEdit }: Omit<RowProps, "onOpen">) {
  if (project.archived) return null;
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      className="relative z-10 size-11 cursor-pointer text-muted-foreground hover:text-foreground pointer-fine:size-9"
      title="Изменить проект и этап"
      aria-label={`Изменить проект «${nameOf(project)}»`}
      onClick={() => onEdit(project)}
    >
      <Pencil aria-hidden />
    </Button>
  );
}

const deadlineFormat = new Intl.DateTimeFormat("ru-RU", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

function Deadline({ value }: { value?: string }) {
  const deadline = value?.trim();
  if (!deadline || /^[-–—]+$/.test(deadline)) return null;
  return (
    <div className="mt-1 flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
      <CalendarDays className="size-3.5 shrink-0" aria-hidden />
      <span className="sr-only">Срок проекта</span>
      {isDeadlineDate(deadline) ? (
        <time dateTime={deadline}>
          {deadlineFormat.format(new Date(deadline))}
        </time>
      ) : (
        <span className="truncate" title={deadline}>
          {deadline}
        </span>
      )}
    </div>
  );
}

function NextStep({ project: p }: { project: Project }) {
  const step = p.next?.trim();
  return (
    <div className="min-w-0">
      <div className="flex min-w-0 items-start gap-1.5 text-sm leading-5 whitespace-normal">
        {step && (
          <CornerDownRight
            aria-hidden
            className="mt-0.5 size-4 shrink-0 text-muted-foreground"
          />
        )}
        <span
          className={cn(
            "line-clamp-2 [overflow-wrap:anywhere]",
            !step && "text-muted-foreground",
          )}
        >
          {step ||
            (p.stage === "готово" ? "Завершён" : "Следующий шаг не указан")}
        </span>
      </div>
      <Deadline value={p.deadline} />
    </div>
  );
}

function hasAmount(p: Project) {
  return !p.amountText?.trim() && Number.isFinite(p.amount);
}

function Price({ project: p }: { project: Project }) {
  const rawPaid = p.paidText?.trim();
  const known = hasAmount(p);
  const paid = Number.isFinite(p.paid) && p.paid > 0;
  return (
    <div className="min-w-0 text-right whitespace-normal tabular-nums [overflow-wrap:anywhere]">
      <div className="text-sm font-semibold">
        {known ? money(p.amount) : p.amountText?.trim() || "Не указано"}
      </div>
      {rawPaid || (!known && paid) ? (
        <div className="text-xs text-muted-foreground">
          Оплата {rawPaid || money(p.paid)}
        </div>
      ) : paid && known && p.paid < p.amount ? (
        <div className="text-xs text-muted-foreground">
          Осталось {money(p.amount - p.paid)}
        </div>
      ) : paid && known && p.paid === p.amount ? (
        <div className="text-xs text-emerald-700 dark:text-emerald-400">
          Оплачено
        </div>
      ) : paid && known ? (
        <div className="text-xs text-muted-foreground">
          Переплата {money(p.paid - p.amount)}
        </div>
      ) : null}
    </div>
  );
}

function ProjectList({ projects, onOpen, onEdit }: Props) {
  return (
    <div className="@container min-w-0 rounded-xl border bg-card text-card-foreground">
      <Table aria-label="Проекты" className="block @3xl:table @3xl:table-fixed">
        <TableHeader className="hidden bg-muted/50 @3xl:table-header-group">
          <TableRow>
            <TableHead className="w-[28%] pl-4">Проект и клиент</TableHead>
            <TableHead className="w-32">Этап</TableHead>
            <TableHead>Следующий шаг</TableHead>
            <TableHead className="w-40 text-right">Сумма</TableHead>
            <TableHead className="w-16">
              <span className="sr-only">Правка</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody className="block @3xl:table-row-group">
          {projects.map((p) => (
            <TableRow
              key={p.id}
              className="relative grid cursor-pointer grid-cols-[minmax(0,44%)_minmax(0,1fr)_2.75rem] items-center gap-y-2 px-3 py-3 @3xl:table-row"
            >
              <TableCell className="col-span-2 min-w-0 p-0 @3xl:p-3 @3xl:pl-4">
                <ProjectName project={p} onOpen={onOpen} />
              </TableCell>
              <TableCell className="row-start-3 min-w-0 p-0 @3xl:p-2">
                <Stage project={p} />
              </TableCell>
              <TableCell className="col-span-3 row-start-2 min-w-0 p-0 @3xl:p-2">
                <NextStep project={p} />
              </TableCell>
              <TableCell className="col-span-2 row-start-3 min-w-0 p-0 pl-2 @3xl:p-2">
                <Price project={p} />
              </TableCell>
              <TableCell className="col-start-3 row-start-1 p-0 text-right @3xl:pr-2">
                <Edit project={p} onEdit={onEdit} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

function ProjectBoard({ projects, onOpen, onEdit }: Props) {
  const groups = new Map<string, Project[]>(stages.map((key) => [key, []]));
  for (const project of projects) {
    const key = stageKey(project);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(project);
  }
  return (
    <div
      role="region"
      aria-label="Доска проектов по этапам"
      tabIndex={0}
      className="relative flex min-w-0 max-w-full snap-x snap-proximity items-start gap-3 overflow-x-auto overscroll-x-contain rounded-xl pb-3 focus-visible:outline-2 focus-visible:outline-ring"
    >
      {Array.from(groups, ([key, items]) => {
        if (!items.length) return null;
        const amounts = items.filter(hasAmount);
        const sum = amounts.reduce((acc, p) => acc + p.amount, 0);
        return (
          <section
            key={key}
            className="w-76 max-w-[94%] min-w-0 shrink-0 snap-start rounded-xl border bg-muted/40 p-2"
          >
            <header className="px-1.5 pt-1.5 pb-3">
              <div className="flex min-w-0 items-center justify-between gap-2">
                <h3 className="min-w-0">
                  <Stage project={items[0]} />
                </h3>
                <span className="text-sm font-medium text-muted-foreground tabular-nums">
                  {items.length}
                </span>
              </div>
              <div className="mt-1.5 text-sm font-semibold tabular-nums [overflow-wrap:anywhere]">
                {amounts.length ? money(sum) : "Сумма не указана"}
                {amounts.length > 0 && amounts.length < items.length && (
                  <span className="ml-1 text-xs font-normal text-muted-foreground">
                    учтено {amounts.length} из {items.length}
                  </span>
                )}
              </div>
            </header>
            <ul className="space-y-2">
              {items.map((p) => (
                <li
                  key={p.id}
                  className="relative cursor-pointer space-y-3 rounded-lg border bg-card p-3 text-card-foreground shadow-xs transition-colors hover:border-ring"
                >
                  <div className="flex min-w-0 items-start justify-between gap-2">
                    <ProjectName project={p} onOpen={onOpen} />
                    {!p.archived && (
                      <div className="-mt-1.5 -mr-1.5">
                        <Edit project={p} onEdit={onEdit} />
                      </div>
                    )}
                  </div>
                  <NextStep project={p} />
                  <Price project={p} />
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

export function ProjectViews(props: Props) {
  if (!props.projects.length) {
    return (
      <p
        role="status"
        className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground"
      >
        Нет проектов для показа
      </p>
    );
  }
  return props.view === "board" ? (
    <ProjectBoard {...props} />
  ) : (
    <ProjectList {...props} />
  );
}
