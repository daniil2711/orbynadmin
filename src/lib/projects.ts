import { localDate, type Project, type ProjectFields } from "./work";

const storage = "work.demo.ru.1";
const demo: Project[] = [
  {
    id: "site",
    project: "Сайт студии",
    client: "Студия «Точка»",
    type: "Сайт",
    stage: "выполнение",
    progress: "Согласованы главная страница и каталог.",
    next: "Показать заказчику мобильную версию",
    amount: 125000,
    paid: 60000,
    priority: 1,
    archived: false,
    updated: "",
    tags: ["Дизайн"],
  },
  {
    id: "stock",
    project: "Обмен остатками с 1С",
    client: "Склад «Север»",
    type: "1С",
    stage: "кп",
    progress: "Получена схема обмена.",
    next: "Отправить оценку сроков",
    amount: 48000,
    paid: 0,
    priority: 2,
    archived: false,
    updated: "",
    tags: ["1С"],
  },
  {
    id: "catalog",
    project: "Каталог мебели",
    client: "Мастерская «Ясень»",
    type: "Сайт",
    stage: "договор",
    progress: "Утвердили смету.",
    next: "Согласовать условия договора",
    amount: 85000,
    paid: 0,
    priority: 2,
    archived: false,
    updated: "",
    tags: [],
  },
  {
    id: "seo",
    project: "Витрина магазина",
    client: "Магазин «Маяк»",
    type: "Сайт",
    stage: "предоплата",
    progress: "Счёт отправлен.",
    next: "Проверить оплату",
    amount: 30000,
    paid: 0,
    priority: 2,
    archived: false,
    updated: "",
    tags: [],
  },
  {
    id: "report",
    project: "Отчёт по продажам",
    client: "Склад «Север»",
    type: "Аналитика",
    stage: "готово",
    progress: "Заказчик принял работу.",
    next: "",
    amount: 25000,
    paid: 25000,
    priority: 3,
    archived: false,
    updated: "",
    tags: [],
  },
];

export function demoProjects(): Project[] {
  const data = localStorage.getItem(storage);
  if (!data) {
    const offsets: Record<string, number> = {
      site: 0,
      stock: 2,
      catalog: 5,
      seo: -1,
    };
    const today = new Date();
    return demo.map((p) => {
      if (!Object.hasOwn(offsets, p.id)) return p;
      const due = new Date(today);
      due.setDate(due.getDate() + offsets[p.id]);
      return { ...p, deadline: localDate(due) };
    });
  }
  const parsed = JSON.parse(data);
  if (!Array.isArray(parsed)) throw new Error("Не удалось загрузить примеры.");
  return parsed;
}

export function storeDemo(projects: Project[]) {
  try {
    localStorage.setItem(storage, JSON.stringify(projects));
  } catch {
    throw new Error(
      "Браузер не сохранил изменения. Проверьте доступ к хранилищу.",
    );
  }
}

export class RequestError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}
export type Session = { live: boolean; authenticated: boolean };
export async function api<T>(
  path: string,
  body?: object,
  method = body ? "POST" : "GET",
): Promise<T> {
  let response;
  try {
    response = await fetch("/api/" + path, {
      method,
      credentials: "same-origin",
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(55000),
      headers: {
        Accept: "application/json",
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new RequestError(
      "Не удалось связаться с сервером. Проверьте соединение.",
      0,
    );
  }
  const data = await response.json().catch(() => null);
  if (!response.ok || data === null) {
    throw new RequestError(
      data?.error || "Сервер недоступен. Повторите попытку позже.",
      response.status,
    );
  }
  return data as T;
}

export function changed(data: ProjectFields, old?: Project | null) {
  const entries = Object.entries(data).filter(([key, value]) => {
    const field = key as keyof ProjectFields;
    if (field === "tags" || old?.[field] === value) return false;
    if (field === "deadline" && (value == null || (!old?.deadline && !value)))
      return false;
    if (
      (field === "amount" && old?.amountText) ||
      (field === "paid" && old?.paidText)
    )
      return false;
    return true;
  });
  return Object.fromEntries(entries);
}
