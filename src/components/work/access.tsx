"use client";

import { useState, type FormEvent } from "react";
import {
  Eye,
  EyeOff,
  LockKeyhole,
  Moon,
  Sun,
  Monitor,
  LoaderCircle,
  LogOut,
} from "lucide-react";
import { useTheme } from "next-themes";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogTitle,
  DialogContent,
  DialogDescription,
  DialogHeader,
} from "@/components/ui/dialog";
import { api, type Session } from "@/lib/projects";

export function Brand() {
  return (
    <div className="flex items-center gap-2 font-semibold text-lg tracking-tight whitespace-nowrap">
      <svg width="32" height="32" viewBox="0 0 40 40" aria-hidden>
        <rect width="40" height="40" rx="12" fill="#5944d6" />
        <path
          d="M11 12h11a7 7 0 0 1 0 14h-3l3-5a2 2 0 1 0 0-4H8zM13 20h5l-5 9H8z"
          fill="white"
        />
      </svg>
      Dev-CRM
    </div>
  );
}

export function Appearance() {
  const [open, setOpen] = useState(false);
  const { theme, setTheme } = useTheme();
  return (
    <>
      <Button
        variant="ghost"
        size="icon"
        aria-label="Оформление"
        title="Оформление"
        className="size-10"
        onClick={() => setOpen(true)}
      >
        <Sun className="hidden dark:block" />
        <Moon className="dark:hidden" />
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Оформление</DialogTitle>
            <DialogDescription>
              Тема сохранится в этом браузере.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-2">
            {(
              [
                ["light", "Светлая", Sun],
                ["dark", "Тёмная", Moon],
                ["system", "Как на устройстве", Monitor],
              ] as const
            ).map(([key, title, Icon]) => (
              <Button
                key={key}
                variant={theme === key ? "default" : "outline"}
                aria-pressed={theme === key}
                className="h-11 justify-start px-4"
                onClick={() => setTheme(key)}
              >
                <Icon />
                {title}
              </Button>
            ))}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function Login({ onLogin }: { onLogin: (s: Session) => void }) {
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const data = new FormData(e.currentTarget);
    const user = String(data.get("user") || "").trim(),
      pass = String(data.get("pass") || "");
    if (!user || !pass) {
      setError("Укажите логин и пароль.");
      return;
    }
    setError("");
    setBusy(true);
    try {
      const s = await api<Session>("login", { user, pass });
      if (!s.authenticated || !s.live)
        throw new Error("Проверьте данные для входа.");
      onLogin(s);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Не удалось войти.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="grid min-h-dvh place-items-center bg-muted/50 px-4 py-8">
      <form
        onSubmit={submit}
        noValidate
        className="grid w-full max-w-[390px] gap-5 rounded-2xl border bg-card p-6 shadow-xs sm:p-8"
      >
        <div className="flex items-center justify-between">
          <Brand />
          <Appearance />
        </div>
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            Вход в проекты
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Используйте логин и пароль действующей CRM.
          </p>
        </div>
        <div className="grid gap-2">
          <Label htmlFor="user">Логин</Label>
          <Input
            id="user"
            name="user"
            autoCapitalize="none"
            autoComplete="username"
            className="h-11"
            required
          />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="pass">Пароль</Label>
          <div className="relative">
            <Input
              name="pass"
              id="pass"
              type={show ? "text" : "password"}
              autoComplete="current-password"
              className="h-11 pr-12"
              required
            />
            <Button
              variant="ghost"
              type="button"
              size="icon"
              className="absolute top-0 right-0 size-11"
              aria-label={show ? "Скрыть пароль" : "Показать пароль"}
              onClick={() => setShow((v) => !v)}
            >
              {show ? <EyeOff /> : <Eye />}
            </Button>
          </div>
        </div>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <Button disabled={busy} type="submit" className="h-11">
          {busy ? <LoaderCircle className="animate-spin" /> : <LockKeyhole />}
          {busy ? "Проверяем…" : "Войти"}
        </Button>
      </form>
    </main>
  );
}

export function Logout({ exit }: { exit: () => void }) {
  return (
    <Button
      variant="ghost"
      size="icon"
      className="size-10"
      onClick={exit}
      aria-label="Выйти"
      title="Выйти"
    >
      <LogOut />
    </Button>
  );
}
