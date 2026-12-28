import { RequestError } from "@/lib/projects";

export type StoredFile = {
  id: string;
  name: string;
  size: number;
  created: string;
};
export type Message = { id: string; text: string; created: string };
export type Thread = {
  id: string;
  title: string;
  created: string;
  updated: string;
  messages: Message[];
};

const fileLimit = 25 * 1024 * 1024;
const now = () => new Date().toISOString();
type LocalItem<T> = T & { projectId: string };
function db() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open("devcrm-demo-workspace-v1", 1);
    req.onupgradeneeded = () => {
      for (const table of ["files", "threads"]) {
        req.result
          .createObjectStore(table, { keyPath: "id" })
          .createIndex("projectId", "projectId");
      }
      req.result.createObjectStore("content");
    };
    req.onerror = () => reject(req.error);
    req.onsuccess = () => resolve(req.result);
  });
}

// Only synthetic projects use IndexedDB. Real files and threads never enter this store.
async function local<T>(
  table: "files" | "threads",
  write: boolean,
  operation: (
    s: IDBObjectStore,
    tx: IDBTransaction,
    finish: (v: T) => void,
  ) => void,
): Promise<T> {
  let conn;
  try {
    conn = await db();
    const tx = conn.transaction(
      table === "files" ? ["files", "content"] : ["threads"],
      write ? "readwrite" : "readonly",
    );
    return await new Promise<T>((resolve, reject) => {
      let value: T;
      tx.oncomplete = () => resolve(value);
      tx.onabort = () => reject(tx.error);
      operation(tx.objectStore(table), tx, (v) => {
        value = v;
      });
    });
  } catch (e) {
    if (e instanceof DOMException && e.name === "QuotaExceededError")
      throw new Error("В хранилище браузера не хватает места.");
    throw new Error(
      "Не удалось открыть данные на устройстве. Проверьте доступ к хранилищу браузера.",
    );
  } finally {
    conn?.close();
  }
}

async function request(
  projectId: string,
  path: string,
  init: RequestInit = {},
) {
  let response;
  try {
    response = await fetch(
      "/api/projects/" + encodeURIComponent(projectId) + "/" + path,
      {
        credentials: "same-origin",
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(120000),
        ...init,
      },
    );
  } catch {
    throw new Error("Нет связи с хранилищем. Проверьте подключение.");
  }
  if (!response.ok) {
    if (response.status === 401)
      window.dispatchEvent(new Event("workspace:expired"));
    const data = await response.json().catch(() => null);
    throw new RequestError(
      data?.error || "Не удалось выполнить операцию.",
      response.status,
    );
  }
  return response;
}
function jsonBody(body: object, method = "POST"): RequestInit {
  return {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  };
}
async function read<T>(
  id: string,
  path: string,
  init?: RequestInit,
): Promise<T> {
  const response = await request(id, path, init);
  return response.json().catch(() => {
    throw new Error("Не удалось прочитать ответ сервера.");
  });
}
export async function listFiles(
  live: boolean,
  projectId: string,
): Promise<StoredFile[]> {
  const rows = live
    ? await read<StoredFile[]>(projectId, "files")
    : await local<StoredFile[]>("files", false, (s, tx, done) => {
        const result = s.index("projectId").getAll(projectId);
        result.onsuccess = () => done(result.result);
      });
  return rows.sort((a, b) => b.created.localeCompare(a.created));
}

export async function uploadFile(
  live: boolean,
  projectId: string,
  file: File,
): Promise<StoredFile> {
  if (!file.name.trim() || file.name.length > 255 || /[\\/]/.test(file.name))
    throw new Error("Проверьте название файла.");
  if (file.size > fileLimit)
    throw new Error("Максимальный размер файла — 25 МиБ.");
  if (live)
    return read<StoredFile>(projectId, "files", {
      method: "POST",
      headers: {
        "Content-Type": "application/octet-stream",
        "X-File-Name": encodeURIComponent(file.name),
      },
      body: file,
    });
  // WebKit may fail to persist Blob objects in a private IndexedDB store.
  // Read before opening the transaction so both records commit together.
  const bytes = await file.arrayBuffer();
  if (bytes.byteLength !== file.size)
    throw new Error("Не удалось прочитать файл целиком.");
  const row = {
    id: crypto.randomUUID(),
    name: file.name,
    size: file.size,
    created: now(),
  };
  return local<StoredFile>("files", true, (s, tx, done) => {
    s.add({ ...row, projectId });
    tx.objectStore("content").add(bytes, row.id);
    done(row);
  });
}

async function localFile(projectId: string, fileId: string, drop: boolean) {
  return local<Blob | null>("files", drop, (s, tx, done) => {
    const lookup = s.get(fileId);
    lookup.onsuccess = () => {
      const row: LocalItem<StoredFile> | undefined = lookup.result;
      if (row?.projectId !== projectId) {
        tx.abort();
        return;
      }
      const content = tx.objectStore("content");
      if (drop) {
        s.delete(fileId);
        content.delete(fileId);
        done(null);
      } else {
        const data = content.get(fileId);
        // Previously saved demo files are stored as Blobs.
        data.onsuccess = () =>
          done(
            data.result instanceof ArrayBuffer
              ? new Blob([data.result], { type: "application/octet-stream" })
              : data.result,
          );
      }
    };
  });
}
export async function downloadFile(
  live: boolean,
  projectId: string,
  file: StoredFile,
) {
  const blob = live
    ? await (
        await request(projectId, "files/" + encodeURIComponent(file.id))
      ).blob()
    : await localFile(projectId, file.id, false);
  if (!blob || blob.size !== file.size)
    throw new Error("Не удалось получить файл целиком.");
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = file.name;
  link.rel = "noopener";
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 30000);
}
export async function removeFile(live: boolean, projectId: string, id: string) {
  if (live) {
    await read(projectId, "files/" + encodeURIComponent(id), {
      method: "DELETE",
    });
    return;
  }
  await localFile(projectId, id, true);
}

export async function listThreads(
  live: boolean,
  projectId: string,
): Promise<Thread[]> {
  const rows = live
    ? await read<Thread[]>(projectId, "threads")
    : await local<Thread[]>("threads", false, (s, tx, done) => {
        const result = s.index("projectId").getAll(projectId);
        result.onsuccess = () => done(result.result);
      });
  return rows.sort((a, b) => b.updated.localeCompare(a.updated));
}
function cleaned(input: string, limit: number) {
  const value = input.trim();
  if (!value || value.length > limit)
    throw new Error("Проверьте длину текста.");
  return value;
}
export async function createThread(
  live: boolean,
  projectId: string,
  value: string,
): Promise<Thread> {
  const title = cleaned(value, 100);
  if (live) return read<Thread>(projectId, "threads", jsonBody({ title }));
  const created = now();
  const row = {
    id: crypto.randomUUID(),
    title,
    messages: [],
    created,
    updated: created,
  };
  return local<Thread>("threads", true, (s, tx, done) => {
    s.add({ ...row, projectId });
    done(row);
  });
}
async function changeThread(
  projectId: string,
  id: string,
  update: (t: Thread) => Thread,
) {
  return local<Thread>("threads", true, (s, tx, done) => {
    const result = s.get(id);
    result.onsuccess = () => {
      const item: LocalItem<Thread> | undefined = result.result;
      if (!item || item.projectId !== projectId) {
        tx.abort();
        return;
      }
      const row = { ...update(item), updated: now(), projectId };
      s.put(row);
      done(row);
    };
  });
}
export async function renameThread(
  live: boolean,
  projectId: string,
  id: string,
  value: string,
) {
  const title = cleaned(value, 100);
  if (live)
    return read<Thread>(
      projectId,
      "threads/" + encodeURIComponent(id),
      jsonBody({ title }, "PATCH"),
    );
  return changeThread(projectId, id, (t) => ({ ...t, title }));
}
export async function sendMessage(
  live: boolean,
  projectId: string,
  id: string,
  value: string,
) {
  const text = cleaned(value, 10000);
  if (live)
    return read<Thread>(
      projectId,
      "threads/" + encodeURIComponent(id) + "/messages",
      jsonBody({ text }),
    );
  return changeThread(projectId, id, (t) => ({
    ...t,
    messages: [
      ...t.messages,
      { id: crypto.randomUUID(), text, created: now() },
    ],
  }));
}
