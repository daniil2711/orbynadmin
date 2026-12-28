import assert from "node:assert/strict";
import { test } from "node:test";
import {
  mkdtemp,
  readdir,
  readFile,
  rm,
  mkdir,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer, request } from "node:http";
import { once } from "node:events";
import { createStorage } from "./storage.mjs";

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), "crm-workspace-"));
  let storage = createStorage(root);
  const server = createServer((req, res) => {
    const [project, ...parts] = req.url
      .slice(1)
      .split("/")
      .map(decodeURIComponent);
    void storage(req, res, project, parts, req.headers.archive === "yes");
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    await rm(root, { recursive: true, force: true });
  });
  const url = "http://127.0.0.1:" + server.address().port;
  const get = (path, options) => fetch(url + "/" + path, options);
  const file = (name, body = "тест", project = "пример", extra = {}) =>
    get(project + "/files", {
      method: "POST",
      body,
      headers: { "X-File-Name": encodeURIComponent(name), ...extra },
    });
  const change = (path, data, method = "POST", headers = {}) =>
    get(path, {
      method,
      body: JSON.stringify(data),
      headers: { "Content-Type": "application/json", ...headers },
    });
  const folder = async () => join(root, (await readdir(root))[0]);
  return {
    get,
    file,
    change,
    folder,
    url,
    restart() {
      storage = createStorage(root);
    },
  };
}

async function ok(response) {
  assert.equal(response.status, 200);
  return response.json();
}

async function bad(response, code) {
  assert.equal(response.status, code);
  const value = await response.json();
  assert.deepEqual(Object.keys(value), ["error"]);
  assert.match(value.error, /[а-я]/iu);
}

test("Файлы с одинаковым именем, перезапуск и скачивание", async (t) => {
  const { get, file, restart } = await fixture(t);
  const data = Buffer.alloc(400000, 123);
  data[1234] = 12;
  const name = "Счёт 1 (копия) + 100%.xlsx";
  const a = await ok(await file(name, data));
  const b = await ok(await file(name, "версия 2"));
  assert.notEqual(a.id, b.id);
  assert.equal(a.size, data.length);
  assert.equal(a.name, name);
  restart();
  const list = await ok(await get("пример/files"));
  assert.equal(list.length, 2);
  assert.deepEqual(
    list.find((i) => i.id === a.id),
    a,
  );
  const result = await get("пример/files/" + a.id);
  assert.equal(result.headers.get("content-type"), "application/octet-stream");
  assert.equal(result.headers.get("x-content-type-options"), "nosniff");
  const cd = result.headers.get("content-disposition");
  assert.match(cd, /^attachment;/);
  assert.equal(decodeURIComponent(cd.split("UTF-8''")[1]), name);
  assert.deepEqual(Buffer.from(await result.arrayBuffer()), data);
  await bad(await get("второй/files/" + a.id), 404);
  assert.deepEqual(await ok(await get("второй/files")), []);
});

test("Корзина сохраняет содержимое и не перезаписывает старую запись", async (t) => {
  const { get, file, folder } = await fixture(t);
  const a = await ok(await file("Смета.txt", "Старый текст"));
  const p = await folder();
  const url = "пример/files/" + a.id;
  assert.deepEqual(await ok(await get(url, { method: "DELETE" })), {
    ok: true,
  });
  await bad(await get(url), 404);
  await bad(await get(url, { method: "DELETE" }), 404);
  const trash = join(p, "trash", a.id);
  assert.equal(await readFile(join(trash, "data"), "utf8"), "Старый текст");
  assert.deepEqual(
    JSON.parse(await readFile(join(trash, "meta.json"), "utf8")),
    a,
  );
  const b = await ok(await file("Смета.txt", "Новый текст"));
  const existing = join(p, "trash", b.id);
  await mkdir(existing);
  await writeFile(join(existing, "data"), "Существующий файл");
  await bad(await get("пример/files/" + b.id, { method: "DELETE" }), 409);
  assert.equal(
    await readFile(join(existing, "data"), "utf8"),
    "Существующий файл",
  );
  assert.equal(await (await get("пример/files/" + b.id)).text(), "Новый текст");
});

test("Проверка имён для Windows, путей и типа запроса", async (t) => {
  const { file, get } = await fixture(t);
  for (const name of [
    "",
    "../список",
    "A\\b",
    "con.TXT",
    "aux",
    "COM1",
    "LPT².pdf",
    "C:путь",
    "a\nb",
    "a\u202eb",
    "отчёт.",
    "файл. ",
    "a?b",
  ]) {
    await bad(await file(name), 400);
  }
  await bad(await file("файл", "a", "пример", { "X-File-Name": "%ff" }), 400);
  await bad(await get("проект/files/%2e%2e%2fsecret"), 404);
  await bad(await get("a%2fb/files"), 400);
  await bad(await get("пример/threads", { method: "POST", body: "text" }), 415);
  await bad(
    await get("пример/threads", {
      method: "POST",
      body: "[",
      headers: { "content-type": "application/json" },
    }),
    400,
  );
  assert.deepEqual(await ok(await get("пример/files")), []);
});

test("Ограничение потока без Content-Length и очистка незавершённых файлов", async (t) => {
  const { get, url, folder } = await fixture(t);
  const status = await new Promise((resolve, reject) => {
    const req = request(
      url + "/test/files",
      { method: "POST", headers: { "x-file-name": "large.txt" } },
      (res) => {
        res.resume();
        resolve(res.statusCode);
      },
    );
    req.on("error", reject);
    const data = Buffer.alloc(1024 * 1024);
    let n = 0;
    function write() {
      while (n < 25) {
        n++;
        if (!req.write(data)) return req.once("drain", write);
      }
      req.end("x");
    }
    write();
  });
  assert.equal(status, 413);
  assert.deepEqual(await ok(await get("test/files")), []);
  assert.deepEqual(await readdir(await folder()), ["files"]);
});

test("Сообщения пишутся без потерь, переименование сохраняет историю после перезапуска", async (t) => {
  const { get, change, restart } = await fixture(t);
  const a = await ok(await change("один/threads", { title: "Обсуждение" }));
  const path = "один/threads/" + a.id;
  const texts = Array.from({ length: 16 }, (_, i) => "вопрос " + i);
  await Promise.all(
    texts.map(async (text) => ok(await change(path + "/messages", { text }))),
  );
  const updated = await ok(
    await change(path, { title: "Новая тема" }, "PATCH"),
  );
  assert.equal(updated.messages.length, 16);
  assert.deepEqual(updated.messages.map((v) => v.text).sort(), texts.sort());
  assert.equal(new Set(updated.messages.map((v) => v.id)).size, 16);
  restart();
  assert.deepEqual(await ok(await get("один/threads")), [updated]);
  assert.deepEqual(await ok(await get("два/threads")), []);
  await bad(
    await change("два/threads/" + a.id + "/messages", { text: "чужой" }),
    404,
  );
  await bad(await change(path + "/messages", { text: " " }), 400);
  await bad(await change(path + "/messages", { text: "а".repeat(16001) }), 400);
  await bad(await change(path, { title: "а".repeat(161) }, "PATCH"), 400);
  await bad(await change("один/threads", { title: "" }), 400);
  await bad(await change("один/threads", { title: "а".repeat(65536) }), 413);
  assert.deepEqual(await ok(await get("один/threads")), [updated]);
});

test("В архиве файлы и темы открываются только для чтения", async (t) => {
  const { get, file, change } = await fixture(t);
  const headers = { archive: "yes" };
  const a = await ok(await file("данные.txt"));
  const thread = await ok(
    await change("пример/threads", { title: "Переписка" }),
  );
  const path = "пример/threads/" + thread.id;
  await bad(await file("данные.txt", "1", "пример", headers), 403);
  await bad(
    await get("пример/files/" + a.id, { method: "DELETE", headers }),
    403,
  );
  await bad(
    await change("пример/threads", { title: "Новый" }, "POST", headers),
    403,
  );
  await bad(await change(path, { title: "Изменён" }, "PATCH", headers), 403);
  await bad(
    await change(path + "/messages", { text: "Проверка" }, "POST", headers),
    403,
  );
  assert.deepEqual(await ok(await get("пример/threads", { headers })), [
    thread,
  ]);
  assert.deepEqual(await ok(await get("пример/files", { headers })), [a]);
  assert.equal(
    await (await get("пример/files/" + a.id, { headers })).text(),
    "тест",
  );
});
