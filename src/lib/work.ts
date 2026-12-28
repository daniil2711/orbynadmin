export const stages = [
  "лид",
  "задача",
  "кп",
  "договор",
  "предоплата",
  "выполнение",
  "готово",
  "пауза",
] as const;

export type ProjectFields = {
  project: string;
  client: string;
  type: string;
  stage: string;
  progress: string;
  next: string;
  deadline?: string;
  amount: number;
  paid: number;
  priority: number;
  tags: string[];
};
export type Project = ProjectFields & {
  id: string;
  archived: boolean;
  updated: string;
  amountText?: string;
  paidText?: string;
};

export function isDeadlineDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith("0000"))
    return false;
  const date = new Date(value);
  return (
    Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
  );
}

export const stageLabel = (stage: string) =>
  stage === "кп"
    ? "КП"
    : stage
      ? stage[0].toUpperCase() + stage.slice(1)
      : "Без этапа";
export const money = (n: number) =>
  n.toLocaleString("ru-RU", { maximumFractionDigits: 2 }) + " ₽";

export function localDate(d: Date) {
  const two = (n: number) => String(n).padStart(2, "0");
  return [d.getFullYear(), two(d.getMonth() + 1), two(d.getDate())].join("-");
}
