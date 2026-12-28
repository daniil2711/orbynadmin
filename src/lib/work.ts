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
  amount: number;
  paid: number;
  priority: number;
  tags: string[];
};
export type Project = ProjectFields & {
  id: string;
  archived: boolean;
  updated: string;
  deadline?: string;
  amountText?: string;
  paidText?: string;
};

export const stageLabel = (stage: string) =>
  stage === "кп"
    ? "КП"
    : stage
      ? stage[0].toUpperCase() + stage.slice(1)
      : "Без этапа";
export const money = (n: number) =>
  n.toLocaleString("ru-RU", { maximumFractionDigits: 2 }) + " ₽";
