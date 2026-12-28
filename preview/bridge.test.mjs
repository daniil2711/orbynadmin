import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { createBridge } from "./bridge.mjs";

const rand = () => randomBytes(16).toString("base64url");
const status = expected => err => err.status === expected;
const row = {
  id: "новый_сайт", project: "Новый сайт", prio: "1", priority: "высокий",
  stage: "кп", amount: "125 000,50", paid: "Аванс частично", tags: "[сайт, проект]",
  updated: "2026-01-03", repo: "/internal", body: "Не отдавать", files: [{ name: "local" }],
};
const route = "/api/projects/" + encodeURIComponent(row.id);

async function mock(t, handler) {
  const credentials = [rand(), rand()];
  let sid;
  const hits = [];
  const server = createServer(async (req, res) => {
    const chunks = [];
    for await (const part of req) chunks.push(part);
    const body = chunks.length ? JSON.parse(Buffer.concat(chunks)) : undefined;
    const answer = (code, payload) => {
      res.writeHead(code, { "Content-Type": "application/json" });
      res.end(JSON.stringify(payload));
    };
    const renew = () => {
      sid = "tgsess=" + (Date.now() + 600000) + "." + rand();
      res.setHeader("Set-Cookie", ["dummy=ignored; Path=/", sid + "; Path=/; HttpOnly; SameSite=Lax"]);
    };
    if (req.url === "/api/login" && req.method === "POST") {
      if (body?.user !== credentials[0] || body?.pass !== credentials[1]) return answer(401, {});
      renew();
      return answer(200, { ok: true });
    }
    if (!sid || sid !== req.headers.cookie) return answer(401, {});
    const hit = { method: req.method, path: req.url, body };
    hits.push(hit);
    handler({ hit, answer, renew, res });
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => {
    server.close();
    server.closeAllConnections();
  });
  const api = createBridge("http://127.0.0.1:" + server.address().port);
  return { api, hits, credentials };
}

test("Вход, обновление сессии, чтение карточки и списка со всеми проектами", async t => {
  const { api, credentials, hits } = await mock(t, ({ hit, renew, answer }) => {
    renew();
    if (hit.path === "/api/project-order") return answer(200, { order: [], pinned: [] });
    if (hit.path === "/api/projects?archived=all") {
      return answer(200, [row, { ...row, id: "старый", archived: "2026-01-03", paid: "900", amount: "По договору" }]);
    }
    if (hit.path === route + "?view=card") return answer(200, { card: row, topics: [{}] });
    return answer(404, {});
  });
  await assert.rejects(api.login(credentials[0], rand()), status(401));
  const session = await api.login(...credentials);
  assert.equal(JSON.stringify(session), "{}");
  await assert.rejects(api.list({}), status(401));
  assert.equal(await api.check(session), true);
  const [active, archived] = await api.list(session);
  assert.deepEqual(active, {
    id: row.id, project: row.project, priority: 1, stage: "кп", amount: 125000.5,
    paid: 0, paidText: row.paid, tags: ["сайт", "проект"], archived: false,
    updated: row.updated, next: "", progress: "", deadline: "", client: "", type: "",
  });
  assert.equal(archived.archived, true);
  assert.equal(archived.amountText, "По договору");
  assert.equal(archived.paid, 900);
  assert.deepEqual(await api.get(session, row.id), active);
  api.logout(session);
  await assert.rejects(api.check(session), status(401));
  assert.equal(hits.length, 3);
});

test("Создание и дозапись срока и прогресса без перезаписи созданных сервером полей", async t => {
  const { api, credentials, hits } = await mock(t, ({ hit, answer }) => {
    if (hit.path === "/api/projects" || hit.path === route + "/status") return answer(200, { ...row, ...hit.body });
    answer(404, {});
  });
  const session = await api.login(...credentials);
  const initial = { project: row.project, client: "Студия", priority: 1, amount: 0, stage: "задача" };
  const extra = { progress: "Согласован макет", deadline: "2026-01-19" };
  const created = await api.create(session, { ...initial, ...extra });
  assert.equal(created.id, row.id);
  assert.equal(created.deadline, extra.deadline);
  assert.deepEqual(hits, [
    { method: "POST", path: "/api/projects", body: { ...initial, priority: "высокий", prio: "1", amount: "0" } },
    { method: "POST", path: route + "/status", body: extra },
  ]);
});

test("При неудачной дозаписи клиент узнаёт, что проект уже создан", async t => {
  const { api, credentials, hits } = await mock(t, ({ hit, answer }) => {
    if (hit.path === "/api/projects") return answer(200, row);
    return answer(403, {});
  });
  const session = await api.login(...credentials);
  await assert.rejects(api.create(session, { project: row.project, progress: "В работе" }),
    e => e.status === 403 && /Проект создан/.test(e.message));
  assert.equal(hits.length, 2);
});

test("Изменение только переданных полей, защита текстовых оплат и отдельный архив", async t => {
  const { api, credentials, hits } = await mock(t, ({ hit, answer }) => {
    if (hit.method === "GET") return answer(200, { card: row });
    return answer(200, { ...row, ...hit.body });
  });
  const session = await api.login(...credentials);
  await api.update(session, row.id, { stage: "договор" });
  await api.update(session, row.id, { paid: 0, amount: 100, next: "Подписать" });
  await assert.rejects(api.update(session, row.id, { paid: 100 }), status(400));
  assert.equal((await api.update(session, row.id, { archived: true })).archived, true);
  assert.deepEqual(hits.filter(h => h.method === "POST").map(({ path, body }) => ({ path, body })), [
    { path: route + "/status", body: { stage: "договор" } },
    { path: route + "/status", body: { amount: "100", next: "Подписать" } },
    { path: route + "/archive", body: { archived: true } },
  ]);
});

test("Проверка адреса, идентификатора, состава и типов полей до запроса", async t => {
  for (const origin of ["http://demo.invalid", "https://example.invalid", "http://127.0.0.1:3417/page", "http://127.0.0.1:12?x"]) {
    assert.throws(() => createBridge(origin));
  }
  const { api, credentials, hits } = await mock(t, ({ answer }) => answer(500, {}));
  const session = await api.login(...credentials);
  for (const id of ["", "../", "неверно?", "a%2F", "имя/статус"]) await assert.rejects(api.get(session, id), status(400));
  for (const body of [{}, { tags: [] }, { stage: "идёт" }, { project: " " }, { next: "a\nb" }, { paid: null },
    { priority: 10 }, { repo: "путь" }, { archived: true, stage: "пауза" }, { amount: -1 }]) {
    await assert.rejects(api.update(session, row.id, body), status(400));
  }
  assert.equal(hits.length, 0);
});

test("Ошибки не раскрывают содержимое ответа, сессия после 401 недействительна", async t => {
  const codes = [302, 403, 404, 429, 500, 401];
  const { api, credentials, hits } = await mock(t, ({ res, answer }) => {
    const code = codes.shift();
    if (code === 302) res.setHeader("location", "/api/project-order");
    answer(code || 500, { error: "Закрытые данные" });
  });
  const session = await api.login(...credentials);
  for (const code of [502, 403, 404, 429, 502, 401, 401]) {
    await assert.rejects(api.list(session), err => err.status === code && !err.message.includes("Закрытые данные"));
  }
  assert.equal(hits.length, 6);
});

test("Архивная карточка доступна для чтения и восстановления", async t => {
  const { api, credentials, hits } = await mock(t, ({ hit, answer }) => {
    if (hit.method === "GET") return answer(200, { card: { ...row, archived: true } });
    if (hit.path === route + "/archive") return answer(200, { ...row, archived: false });
    return answer(500, {});
  });
  const session = await api.login(...credentials);
  await assert.rejects(api.update(session, row.id, { next: "Согласовать" }), status(403));
  await assert.rejects(api.update(session, row.id, { amount: 100 }), status(403));
  assert.equal((await api.update(session, row.id, { archived: false })).archived, false);
  assert.deepEqual(hits.map(h => h.method), ["GET", "GET", "POST"]);
});
