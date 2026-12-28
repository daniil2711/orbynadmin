"use client";

import { useState } from "react";
import {
  ArrowUpRight,
  Check,
  ChevronsUpDown,
  Folder,
  Search,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import type { Project } from "@/lib/work";
import { cn } from "@/lib/utils";

const normalized = (text: string) =>
  text.toLocaleLowerCase("ru").replaceAll("ё", "е");

export function ProjectPicker({
  projects,
  project,
  choose,
  openCard,
}: {
  projects: Project[];
  project?: Project;
  choose: (id: string) => void;
  openCard: (p: Project) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const terms = normalized(query.trim()).split(/\s+/);
  const found = projects
    .filter((p) => {
      const text = normalized([p.project, p.client, p.id].join(" "));
      return terms.every((term) => text.includes(term));
    })
    .sort((a, b) => Number(a.archived) - Number(b.archived));
  return (
    <div className="flex min-w-0 flex-1 items-center gap-2 sm:max-w-[31rem]">
      <Dialog
        open={open}
        onOpenChange={(v) => {
          setOpen(v);
          if (v) setQuery("");
        }}
      >
        <DialogTrigger asChild>
          <Button
            variant="outline"
            aria-label="Выбрать проект"
            className="h-11 min-w-0 flex-1 justify-start bg-card px-3"
          >
            <Folder className="shrink-0 text-muted-foreground" />
            <span className="min-w-0 truncate">
              {project?.project || project?.id || "Выбрать проект"}
            </span>
            {project?.archived && (
              <span className="text-xs text-muted-foreground">Архив</span>
            )}
            <ChevronsUpDown className="ml-auto shrink-0 text-muted-foreground" />
          </Button>
        </DialogTrigger>
        <DialogContent className="flex max-h-[85dvh] flex-col gap-3 p-4 sm:p-5">
          <DialogTitle>Выбрать проект</DialogTitle>
          <DialogDescription className="sr-only">
            Поиск по названию и клиенту
          </DialogDescription>
          <div className="relative">
            <Search className="absolute top-3 left-3 size-4 text-muted-foreground" />
            <Input
              aria-label="Поиск по названию и клиенту"
              placeholder="Название проекта или клиент"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="h-10 pl-9"
            />
          </div>
          <div className="grid min-h-0 gap-1 overflow-y-auto overscroll-contain p-1">
            {found.map((p) => (
              <button
                key={p.id}
                aria-pressed={p.id === project?.id}
                className={cn(
                  "flex min-w-0 items-center gap-2 rounded-lg px-3 py-2 text-left text-sm hover:bg-muted",
                  p.id === project?.id && "bg-muted",
                )}
                onClick={() => {
                  choose(p.id);
                  setOpen(false);
                }}
              >
                <span className="flex min-w-0 flex-1 flex-col gap-0.5 wrap-anywhere">
                  <span className="font-medium">{p.project || p.id}</span>
                  <span className="text-xs text-muted-foreground">
                    {p.client || "Без клиента"}
                  </span>
                </span>
                {p.archived && (
                  <span className="text-xs text-muted-foreground">Архив</span>
                )}
                {project?.id === p.id && <Check className="size-4 shrink-0" />}
              </button>
            ))}
            {!found.length && (
              <p className="py-5 text-center text-sm text-muted-foreground">
                Проекты не найдены
              </p>
            )}
          </div>
        </DialogContent>
      </Dialog>
      {project && (
        <Button
          variant="outline"
          className="size-11 bg-card"
          onClick={() => openCard(project)}
          title="Карточка проекта"
          aria-label="Карточка проекта"
        >
          <ArrowUpRight className="size-5" />
        </Button>
      )}
    </div>
  );
}
