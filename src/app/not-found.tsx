import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto max-w-lg p-8 pt-32">
      <h1 className="mb-4 text-2xl font-semibold">Страница не найдена</h1>
      <Link href="/projects/" className="underline underline-offset-4">
        Перейти к проектам
      </Link>
    </main>
  );
}
