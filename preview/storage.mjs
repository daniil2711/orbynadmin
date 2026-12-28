import { createHash, randomUUID } from "node:crypto";
import {
  lstat,
  mkdir,
  mkdtemp,
  open,
  readFile,
  readdir,
  rename,
  rm,
  writeFile,
} from "node:fs/promises";
import { join, resolve } from "node:path";
import { pipeline } from "node:stream/promises";

const MAX_FILE = 25 * 1024 * 1024;
const MAX_BODY = 128 * 1024;
const MAX_HISTORY = 16 * 1024 * 1024;
const UUID =
  /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const jsonHeaders = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
};

class StorageError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function assert(ok, status, message) {
  if (!ok) throw new StorageError(status, message);
}

function send(res, data, status = 200) {
  res.writeHead(status, jsonHeaders);
  res.end(JSON.stringify(data));
}

// The parent directory is private to this service. Never follow junctions or
// symlinks inside the store, or use the original filename as a filesystem path.
async function inspect(path, directory = false) {
  let stat;
  try {
    stat = await lstat(path);
  } catch (error) {
    if (error.code === "ENOENT") return null;
    throw error;
  }
  assert(
    directory ? stat.isDirectory() : stat.isFile() && stat.nlink === 1,
    500,
    "Некорректный объект в хранилище.",
  );
  return stat;
}

async function ensureDirectory(path, recursive = false) {
  try {
    await mkdir(path, { recursive, mode: 0o700 });
  } catch (error) {
    if (error.code !== "EEXIST") throw error;
  }
  assert(await inspect(path, true), 500, "Хранилище недоступно.");
}

function filename(req) {
  let name = "";
  const header = req.headers["x-file-name"];
  try {
    if (
      typeof header === "string" &&
      req.headersDistinct["x-file-name"]?.length === 1
    ) {
      name = decodeURIComponent(header).normalize("NFC");
    }
  } catch {
    /* malformed escape */
  }
  const reserved =
    /^(?:con|prn|aux|nul|clock\$|conin\$|conout\$|com[0-9¹²³]|lpt[0-9¹²³])(?:\s*\.|$)/iu;
  assert(
    name &&
      name.length <= 255 &&
      name.trim() === name &&
      !name.endsWith(".") &&
      !reserved.test(name) &&
      !/[\\/:*?"<>|\p{Cc}\p{Bidi_Control}]/u.test(name),
    400,
    "Переименуйте файл. Проверьте символы и длину названия.",
  );
  return name;
}

async function readJson(req) {
  assert(
    /^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(
      req.headers["content-type"] || "",
    ),
    415,
    "Нужны данные в формате JSON.",
  );
  const chunks = [];
  let size = 0;
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    assert(size <= MAX_BODY, 413, "Слишком большой запрос.");
    chunks.push(chunk);
  }
  try {
    const body = JSON.parse(
      new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks)),
    );
    if (body && typeof body === "object" && !Array.isArray(body)) return body;
  } catch {
    /* invalid input */
  }
  throw new StorageError(400, "Некорректные данные запроса.");
}

async function upload(req, folder) {
  const name = filename(req);
  const checkSize = (size) =>
    assert(size <= MAX_FILE, 413, "Размер файла не должен превышать 25 МиБ.");
  checkSize(Number(req.headers["content-length"] || 0));
  const dir = join(folder, "files");
  await ensureDirectory(dir);
  const temp = await mkdtemp(join(folder, ".upload-"));
  try {
    const file = await open(join(temp, "data"), "wx", 0o600);
    let size = 0;
    try {
      for await (const chunk of req.iterator({ destroyOnReturn: false })) {
        size += chunk.length;
        checkSize(size);
        await file.writeFile(chunk);
      }
      await file.sync();
    } finally {
      await file.close();
    }
    const meta = {
      id: randomUUID(),
      name,
      size,
      created: new Date().toISOString(),
    };
    await writeFile(join(temp, "meta.json"), JSON.stringify(meta), {
      flag: "wx",
      mode: 0o600,
      flush: true,
    });
    // Commit the bytes and their metadata as a single directory rename.
    await rename(temp, join(dir, meta.id));
    return meta;
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
}

async function metadata(dir, id) {
  const item = join(dir, id);
  assert(await inspect(item, true), 404, "Файл не найден.");
  const path = join(item, "meta.json");
  const stat = await inspect(path);
  assert(
    stat && stat.size <= 4096,
    500,
    "Не удалось прочитать описание файла.",
  );
  const meta = JSON.parse(await readFile(path, "utf8"));
  assert(
    meta.id === id &&
      typeof meta.name === "string" &&
      typeof meta.created === "string" &&
      Number.isInteger(meta.size) &&
      meta.size >= 0 &&
      meta.size <= MAX_FILE,
    500,
    "Не удалось прочитать описание файла.",
  );
  return { id, name: meta.name, size: meta.size, created: meta.created };
}

async function files(req, res, folder, parts) {
  const dir = join(folder, "files");
  if (parts.length === 1) {
    if (req.method === "POST") return send(res, await upload(req, folder));
    assert(req.method === "GET", 405, "Действие недоступно.");
    if (!(await inspect(dir, true))) return send(res, []);
    const rows = [];
    // Bound concurrent file handles even in a large project.
    for (const id of await readdir(dir)) {
      if (UUID.test(id)) rows.push(await metadata(dir, id));
    }
    return send(
      res,
      rows.sort((a, b) => b.created.localeCompare(a.created)),
    );
  }
  const id = parts[1];
  assert(
    parts.length === 2 && UUID.test(id) && (await inspect(dir, true)),
    404,
    "Файл не найден.",
  );
  const meta = await metadata(dir, id);
  if (req.method === "DELETE") {
    const trash = join(folder, "trash");
    await ensureDirectory(trash);
    const target = join(trash, id);
    assert(
      !(await inspect(target, true)),
      409,
      "В корзине уже есть эта запись.",
    );
    await rename(join(dir, id), target);
    return send(res, { ok: true });
  }
  assert(req.method === "GET", 405, "Действие недоступно.");
  const path = join(dir, id, "data");
  const stat = await inspect(path);
  assert(stat && stat.size === meta.size, 500, "Файл повреждён.");
  const encoded = encodeURIComponent(meta.name).replace(
    /['()*]/g,
    (c) => "%" + c.charCodeAt(0).toString(16),
  );
  const file = await open(path, "r");
  try {
    res.writeHead(200, {
      "Content-Type": "application/octet-stream",
      "Content-Disposition":
        "attachment; filename=\"download\"; filename*=UTF-8''" + encoded,
      "Content-Length": meta.size,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
    });
    await pipeline(file.createReadStream(), res);
  } finally {
    await file.close();
  }
}

function title(raw) {
  const value = typeof raw === "string" ? raw.trim() : "";
  assert(
    value && value.length <= 160 && !/\p{Cc}/u.test(value),
    400,
    "Введите название темы длиной до 160 символов.",
  );
  return value;
}

async function threads(req, res, folder, parts) {
  const path = join(folder, "threads.json");
  const stat = await inspect(path);
  assert(
    !stat || stat.size <= MAX_HISTORY,
    500,
    "Проверьте размер архива чатов.",
  );
  const list = stat ? JSON.parse(await readFile(path, "utf8")) : [];
  assert(Array.isArray(list), 500, "Не удалось прочитать чаты.");
  if (req.method === "GET" && parts.length === 1) {
    return send(
      res,
      list.sort((a, b) => b.updated.localeCompare(a.updated)),
    );
  }
  const creating = parts.length === 1 && req.method === "POST";
  const renameThread = parts.length === 2 && req.method === "PATCH";
  const append =
    parts.length === 3 && req.method === "POST" && parts[2] === "messages";
  assert(creating || renameThread || append, 405, "Действие недоступно.");
  const body = await readJson(req);
  const now = new Date().toISOString();
  let thread;
  if (creating) {
    thread = {
      id: randomUUID(),
      title: title(body.title),
      created: now,
      updated: now,
      messages: [],
    };
    list.unshift(thread);
  } else {
    thread = list.find((row) => row.id === parts[1]);
    assert(thread, 404, "Тема не найдена.");
    if (renameThread) thread.title = title(body.title);
    else {
      const text = typeof body.text === "string" ? body.text.trim() : "";
      assert(
        text && text.length <= 16000 && !text.includes("\0"),
        400,
        "Введите сообщение длиной до 16 000 символов.",
      );
      thread.messages.push({ id: randomUUID(), text, created: now });
    }
    thread.updated = now;
  }

  const json = JSON.stringify(list);
  assert(
    Buffer.byteLength(json) <= MAX_HISTORY,
    413,
    "Чаты проекта достигли лимита в 16 МиБ.",
  );
  const temp = join(folder, ".threads-" + randomUUID());
  try {
    await writeFile(temp, json, { flag: "wx", mode: 0o600, flush: true });
    await rename(temp, path);
  } finally {
    await rm(temp, { force: true });
  }
  return send(res, thread);
}

// The caller authenticates the request and verifies the project before dispatch.
// One workspace process owns the root. Serialize read-modify-write per project.
export function createStorage(root) {
  const base = resolve(root);
  const queues = new Map();
  return async function handle(req, res, projectId, parts, archived) {
    try {
      assert(
        typeof projectId === "string" &&
          /^[a-z0-9а-яё_-]{1,255}$/iu.test(projectId),
        400,
        "Неизвестный проект.",
      );
      assert(
        Array.isArray(parts) &&
          (parts[0] === "files" || parts[0] === "threads"),
        404,
        "Раздел не найден.",
      );
      assert(
        req.method === "GET" || !archived,
        403,
        "Проект в архиве доступен только для чтения.",
      );
      const id = createHash("sha256").update(projectId).digest("hex");
      const folder = join(base, id);
      const previous = queues.get(id) || Promise.resolve();
      const job = previous.then(async () => {
        if (res.destroyed) return;
        await ensureDirectory(base, true);
        await ensureDirectory(folder);
        if (parts[0] === "files") await files(req, res, folder, parts);
        else await threads(req, res, folder, parts);
      });
      const next = job.catch(() => {});
      queues.set(id, next);
      try {
        await job;
      } finally {
        if (queues.get(id) === next) queues.delete(id);
      }
    } catch (error) {
      req.resume();
      if (res.destroyed) return;
      if (res.headersSent) return res.destroy();
      if (error instanceof StorageError)
        return send(res, { error: error.message }, error.status);
      if (error.code === "ENOSPC")
        return send(res, { error: "Недостаточно места на диске." }, 507);
      send(res, { error: "Хранилище временно недоступно." }, 500);
    }
  };
}
