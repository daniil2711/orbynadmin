import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { createServer, request } from "node:http";
import { createBridge } from "./bridge.mjs";
import { createApi } from "./api.mjs";

const origin = "http://127.0.0.1:3418";
const project = { id: "витрина", project: "Витрина", stage: "лид", client: "Демо", amount: "123" };
const path = "/api/projects/" + encodeURIComponent(project.id);
const random = () => randomBytes(24).toString("base64url");

async function listen(t, server) {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => {
    server.close();
    server.closeAllConnections();
  });
  return server.address().port;
}

async function setup(t) {
  const credentials = { user: random(), pass: random() };
  const native = "tgsess=" + (Date.now() + 100000) + "." + random();
  let expired = false, checks = 0;
  let time = Date.now();
  const port = await listen(t, createServer(async (req, res) => {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const data = chunks.length ? JSON.parse(Buffer.concat(chunks)) : {};
    const reply = (code, result) => res.writeHead(code, { "Content-Type": "application/json" }).end(JSON.stringify(result));
    if (req.url === "/api/login") {
      checks++;
      if (data.user !== credentials.user || data.pass !== credentials.pass) return reply(401, {});
      res.setHeader("Set-Cookie", native + "; HttpOnly");
      return reply(200, { ok: true });
    }
    if (expired || req.headers.cookie !== native) return reply(401, {});
    switch (req.url) {
      case "/api/project-order": return reply(200, { order: [project.id] });
      case "/api/projects?archived=all": return reply(200, [project]);
      case "/api/projects": return reply(200, { ...project, ...data });
      case path + "?view=card": return reply(200, { card: project });
      case path + "/status":
        if (data.progress) return reply(403, { error: "Закрытые данные" });
        return reply(200, { ...project, ...data });
      default: return reply(404, {});
    }
  }));
  const front = await listen(t, createApi(createBridge("http://127.0.0.1:" + port), () => time));
  function call(method, url, body, cookie, extra = {}) {
    const headers = { Host: "127.0.0.1:3418", ...(cookie ? { Cookie: cookie } : {}) };
    if (method !== "GET") Object.assign(headers, { Origin: origin, "Content-Type": "application/json" });
    Object.assign(headers, extra);
    if (headers.Origin === null) delete headers.Origin;
    return new Promise((resolve, reject) => {
      const req = request({ host: "127.0.0.1", port: front, method, path: url, headers }, res => {
        const chunks = [];
        res.on("data", chunk => chunks.push(chunk));
        res.on("error", reject);
        res.on("end", () => {
          const text = Buffer.concat(chunks).toString();
          const grant = res.headers["set-cookie"]?.[0];
          const payload = JSON.parse(text);
          assert.equal(text.includes(native), false);
          assert.equal(text.includes(credentials.pass), false);
          assert.equal(grant?.includes(native) ?? false, false);
          assert.match(res.headers["cache-control"], /no-store/);
          if (res.statusCode >= 400) assert.deepEqual(Object.keys(payload), ["error"]);
          resolve({ status: res.statusCode, data: payload, cookie: grant?.split(";")[0], grant });
        });
      });
      req.on("error", reject);
      req.end(typeof body === "string" ? body : JSON.stringify(body));
    });
  }
  return {
    call, login: id => call("POST", "/api/login", credentials, id),
    disable: () => { expired = true; }, attempts: () => checks, advance: ms => { time += ms; },
  };
}

test("Сессионный вход, чтение, создание и правка через адаптер", async t => {
  const { call, login } = await setup(t);
  assert.deepEqual((await call("GET", "/api/session")).data, { authenticated: false, live: true });
  assert.equal((await call("GET", "/api/projects")).status, 401);
  const auth = await login();
  assert.deepEqual(auth.data, { authenticated: true, live: true });
  assert.equal(/^orbyn_sid=[a-zA-Z0-9_-]{43}; HttpOnly; SameSite=Strict; Path=\/api\/; Max-Age=28800$/.test(auth.grant), true);
  const { cookie } = auth;
  assert.equal((await call("GET", "/api/session", undefined, cookie)).data.authenticated, true);
  assert.equal((await call("GET", "/api/projects", undefined, cookie)).data[0].id, project.id);
  assert.equal((await call("GET", path, undefined, cookie)).data.amount, 123);
  assert.equal((await call("POST", "/api/projects", { project: "Заявки" }, cookie)).data.project, "Заявки");
  assert.equal((await call("PATCH", path, { stage: "выполнение" }, cookie)).data.stage, "выполнение");
});

test("Смена сессии, выход, истечение и отзыв доступа в старой CRM", async t => {
  const { call, login, advance, disable } = await setup(t);
  const { cookie: old } = await login();
  const { cookie } = await login(old);
  assert.equal(cookie === old, false);
  const status = id => call("GET", "/api/projects", undefined, id).then(r => r.status);
  assert.equal(await status(old), 401);
  const out = await call("POST", "/api/logout", {}, cookie);
  assert.equal(out.data.authenticated, false);
  assert.equal(out.grant.endsWith("Max-Age=0"), true);
  assert.equal(await status(cookie), 401);
  const next = await login();
  advance(8 * 60 * 60 * 1000);
  assert.equal(await status(next.cookie), 401);
  const real = await login();
  disable();
  assert.equal((await call("GET", "/api/session", undefined, real.cookie)).data.authenticated, false);
  assert.equal(await status(real.cookie), 401);
});

test("Строгая проверка Host, Origin, URL, формата и размера тела", async t => {
  const { call, login } = await setup(t);
  const { cookie } = await login();
  for (const extra of [{ Origin: null }, { Origin: "https://example.invalid" }, { Host: "127.0.0.1:3417" }]) {
    assert.equal((await call("PATCH", path, { stage: "готово" }, cookie, extra)).status, 403);
  }
  assert.equal((await call("GET", "/api/projects", undefined, cookie, { Host: "localhost:3418" })).status, 403);
  assert.equal((await call("POST", "/api/projects", "{}", cookie, { "Content-Type": "text/plain" })).status, 415);
  assert.equal((await call("POST", "/api/projects", "x".repeat(35000), cookie)).status, 413);
  assert.equal((await call("POST", "/api/projects", "{", cookie)).status, 400);
  assert.equal((await call("PATCH", path, { repo: "путь" }, cookie)).status, 400);
  assert.equal((await call("GET", "/api/projects/%2F", undefined, cookie)).status, 400);
  assert.equal((await call("GET", "/api/projects/%", undefined, cookie)).status, 400);
  assert.equal((await call("DELETE", path, undefined, cookie)).status, 405);
  assert.equal((await call("GET", "/api/config", undefined, cookie)).status, 404);
  assert.equal((await call("GET", "/api/projects", undefined, cookie + "; " + cookie)).status, 401);
});

test("Ограничение входа работает до обращения к CRM и сбрасывается по времени", async t => {
  const { call, attempts, login, advance } = await setup(t);
  for (let i = 0; i < 8; i++) {
    const r = await call("POST", "/api/login", { user: random(), pass: random() });
    assert.equal(r.status, 401);
  }
  assert.equal((await login()).status, 429);
  assert.equal(attempts(), 8);
  advance(10 * 60 * 1000);
  assert.equal((await login()).status, 200);
});


test("После частичного сохранения возвращается безопасное предупреждение", async t => {
  const { call, login } = await setup(t);
  const { cookie } = await login();
  const r = await call("POST", "/api/projects", { project: "Согласование", progress: "Есть макет" }, cookie);
  assert.equal(r.status, 403);
  assert.match(r.data.error, /^Проект создан/);
  assert.doesNotMatch(r.data.error, /Закрытые данные/);
});

test("Ошибка входа аннулирует предыдущее разрешение этого браузера", async t => {
  const { call, login } = await setup(t);
  const { cookie } = await login();
  const r = await call("POST", "/api/login", { user: random(), pass: random() }, cookie);
  assert.equal(r.status, 401);
  assert.equal(r.grant.endsWith("Max-Age=0"), true);
  assert.equal((await call("GET", "/api/projects", undefined, cookie)).status, 401);
});
