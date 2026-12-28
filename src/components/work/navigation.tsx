"use client";

import { useState } from "react";
import {
  Archive,
  BriefcaseBusiness,
  CalendarDays,
  FolderOpen,
  Menu,
  MessagesSquare,
  PanelLeftClose,
  PanelLeftOpen,
  RefreshCw,
  UsersRound,
  Wallet,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { Appearance, Brand, Logout } from "./access";
import { cn } from "@/lib/utils";

export const sections = {
  today: { label: "Сегодня", icon: CalendarDays },
  projects: { label: "Проекты", icon: BriefcaseBusiness },
  chats: { label: "Чаты", icon: MessagesSquare },
  files: { label: "Файлы", icon: FolderOpen },
  clients: { label: "Клиенты", icon: UsersRound },
  finance: { label: "Финансы", icon: Wallet },
  archive: { label: "Архив", icon: Archive },
};
export type Section = keyof typeof sections;
const links = Object.keys(sections) as Section[];
export function hrefFor(section: Section, projectId?: string) {
  return (
    "#/" +
    section +
    ((section === "files" || section === "chats") && projectId
      ? "/" + encodeURIComponent(projectId)
      : "")
  );
}

export function locationSection(): { section: Section; id?: string } {
  const [, key, encoded] = window.location.hash.split("/");
  const section = links.find((k) => k === key) ?? "projects";
  if ((section === "chats" || section === "files") && encoded) {
    try {
      return { section, id: decodeURIComponent(encoded) };
    } catch {
      return { section, id: encoded };
    }
  }
  return { section };
}

type Props = {
  section: Section;
  projectId?: string;
  live: boolean;
  pending: boolean;
  reload: () => void;
  exit: () => void;
};
export function Navigation({
  section,
  projectId,
  live,
  pending,
  reload,
  exit,
}: Props) {
  const [open, setOpen] = useState(false);
  const [compact, setCompact] = useState(() => {
    try {
      return localStorage.getItem("work.sidebar") === "small";
    } catch {
      return false;
    }
  });
  const toggle = compact ? "Развернуть меню" : "Свернуть меню";
  function flip() {
    setCompact(!compact);
    try {
      localStorage.setItem("work.sidebar", compact ? "full" : "small");
    } catch {}
  }
  function menu(small = false) {
    return (
      <nav aria-label="Разделы CRM" className="grid gap-1.5 px-3">
        {links.map((key) => {
          const { label, icon: Icon } = sections[key];
          const active = key === section;
          return (
            <a
              key={key}
              aria-label={label}
              title={small ? label : undefined}
              href={hrefFor(key, projectId)}
              aria-current={active ? "page" : undefined}
              onClick={() => setOpen(false)}
              className={cn(
                "flex h-11 items-center gap-3 rounded-[10px] text-[15px] font-medium transition-colors",
                small ? "justify-center" : "px-3.5",
                key === "archive" && "mt-4",
                active
                  ? "bg-[#202328] text-white dark:bg-[#c3f865] dark:text-[#161919]"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              <Icon
                size={19}
                strokeWidth={1.9}
                className={
                  active ? "text-[#c3f865] dark:text-current" : undefined
                }
              />
              {!small && label}
            </a>
          );
        })}
      </nav>
    );
  }
  const tools = (
    <>
      {live && (
        <Button
          aria-label="Обновить проекты"
          title="Обновить проекты"
          size="icon"
          variant="ghost"
          className="size-10"
          disabled={pending}
          onClick={reload}
        >
          <RefreshCw className={pending ? "animate-spin" : ""} />
        </Button>
      )}
      <Appearance />
      {live && <Logout exit={exit} />}
    </>
  );
  return (
    <>
      <aside
        className={cn(
          "sticky top-0 hidden h-dvh shrink-0 flex-col overflow-y-auto border-r bg-card lg:flex",
          compact ? "w-[72px]" : "w-[222px]",
        )}
      >
        <div
          className={cn(
            "flex min-h-21 items-center",
            compact ? "justify-center" : "justify-between pl-6 pr-3",
          )}
        >
          <Brand compact={compact} />
          {!compact && (
            <Button
              variant="ghost"
              size="icon"
              title={toggle}
              aria-label={toggle}
              onClick={flip}
            >
              <PanelLeftClose />
            </Button>
          )}
        </div>
        <div className="mt-2 grow">{menu(compact)}</div>
        <div
          className={cn(
            "mx-3 mt-6 flex items-center border-t py-3",
            compact ? "flex-col" : "justify-between px-1",
          )}
        >
          {compact && (
            <Button
              variant="ghost"
              size="icon"
              title={toggle}
              aria-label={toggle}
              onClick={flip}
            >
              <PanelLeftOpen />
            </Button>
          )}
          {!live && !compact && (
            <span className="px-2 text-sm font-medium text-muted-foreground">
              Демо
            </span>
          )}
          {tools}
        </div>
      </aside>
      <header className="flex h-15 items-center gap-2 border-b bg-card px-2 sm:px-5 lg:hidden">
        <Sheet open={open} onOpenChange={setOpen}>
          <SheetTrigger asChild>
            <Button
              size="icon"
              variant="ghost"
              className="size-10"
              aria-label="Открыть меню"
            >
              <Menu className="size-5" />
            </Button>
          </SheetTrigger>
          <SheetContent
            side="left"
            className="max-w-72 gap-5 overflow-y-auto pb-5"
          >
            <SheetTitle className="pl-6 pt-4">
              <Brand />
            </SheetTitle>
            <SheetDescription className="sr-only">Разделы CRM</SheetDescription>
            {menu()}
          </SheetContent>
        </Sheet>
        <Brand />
        <div className="ml-auto flex items-center">
          {!live && (
            <span className="mr-1 text-xs text-muted-foreground">Демо</span>
          )}
          {tools}
        </div>
      </header>
    </>
  );
}
