import Link from "next/link";
import { AppSidebar } from "@/components/app-sidebar";
import { AppHeader } from "@/components/app-header";
import { ThemeCustomizer } from "@/components/theme-customizer";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { TooltipProvider } from "@/components/ui/tooltip";

export default function AppLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <TooltipProvider delayDuration={0}>
      <SidebarProvider>
        <AppSidebar />
        <SidebarInset className="min-w-0">
          <AppHeader />
          <nav aria-label="Демо Dev-CRM" className="flex flex-wrap items-center gap-x-3 border-b bg-muted/40 px-4 text-xs sm:gap-x-5 sm:px-6">
            <span className="mr-auto font-medium text-muted-foreground" lang="ru">
              Демо<span className="hidden sm:inline"> без сохранения и подключения к ИИ</span>
            </span>
            <Link className="py-3 hover:underline" href="/projects/">Проекты</Link>
            <Link className="py-3 hover:underline" href="/apps/kanban/">Задачи</Link>
            <Link className="py-3 hover:underline" href="/apps/ai-chat/">ИИ-чат</Link>
          </nav>
          <main className="app-main min-w-0 flex-1 p-4 md:p-6">{children}</main>
        </SidebarInset>
        <ThemeCustomizer />
      </SidebarProvider>
    </TooltipProvider>
  );
}
