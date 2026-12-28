// The Windows front end sends only explicitly allowed API requests here via SSH.
// Bind exclusively to loopback. No public HTTP listener, session files or logs.
import { randomBytes } from "node:crypto";
import { createServer } from "node:http";
import { pathToFileURL } from "node:url";
import { BridgeError, createBridge } from "./bridge.mjs";

const HOST = "127.0.0.1:3418";
const ORIGIN = "http://" + HOST;
const MAX_BODY = 32 * 1024;
const TTL = 8 * 60 * 60;
const LIMIT = 8;
const WINDOW_MS = 10 * 60 * 1000;
const COOKIE = "orbyn_sid";
const errorText = {
  400: "Проверьте данные запроса.",
  401: "Войдите в CRM.",
  403: "Доступ запрещён.",
  404: "Раздел не найден.",
  405: "Действие недоступно.",
  413: "Слишком большой запрос.",
  415: "Нужен запрос в формате JSON.",
  429: "Слишком много попыток. Попробуйте позже.",
  501: "Действие пока не поддерживается.",
  502: "Сейчас не удалось связаться с CRM.",
};

function fail(status) {
  throw Object.assign(new Error(errorText[status]), { status });
}

function send(res, status, payload) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
  });
  res.end(JSON.stringify(payload));
}

async function readObject(req) {
  if (!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(req.headers["content-type"] || "")) fail(415);
  if (Number(req.headers["content-length"]) > MAX_BODY) fail(413);
  const chunks = [];
  let size = 0;
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > MAX_BODY) fail(413);
    chunks.push(chunk);
  }
  try {
    const data = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks)));
    if (data && typeof data === "object" && !Array.isArray(data)) return data;
  } catch { /* reject invalid JSON without echoing input */ }
  fail(400);
}

function sessionId(req) {
  const matches = (req.headers.cookie || "").split(";").map(part => part.trim())
    .filter(part => part.startsWith(COOKIE + "="));
  if (matches.length !== 1) return "";
  const id = matches[0].slice(COOKIE.length + 1);
  return /^[0-9a-zA-Z_-]{43}$/.test(id) ? id : "";
}

function setCookie(res, id = "") {
  res.setHeader("Set-Cookie", COOKIE + "=" + id + "; HttpOnly; SameSite=Strict; Path=/api/; Max-Age=" + (id ? TTL : 0));
}

export function createApi(bridge = createBridge("http://127.0.0.1:8095"), now = Date.now) {
  const sessions = new Map();
  // This listener serves one owner and sees only the SSH tunnel peer. Do not
  // rely on client-supplied forwarding headers to distinguish login attempts.
  let attempts = [];
  let pending = 0;
  function forget(id) {
    const current = sessions.get(id);
    if (current) bridge.logout(current.native);
    sessions.delete(id);
  }
  function purge() {
    const time = now();
    for (const [id, entry] of sessions) if (entry.expires <= time) forget(id);
    attempts = attempts.filter(start => time - start < WINDOW_MS);
  }
  const sweeper = setInterval(purge, 60000);
  sweeper.unref();

  async function handle(req, res) {
    const method = req.method;
    const path = req.url;
    if (req.headersDistinct.host?.length !== 1 || req.headers.host !== HOST) fail(403);
    if (req.headers.origin !== undefined && req.headers.origin !== ORIGIN) fail(403);
    if (method !== "GET" && req.headers.origin !== ORIGIN) fail(403);
    if (method !== "GET" && method !== "POST" && method !== "PATCH") fail(405);
    purge();
    const id = sessionId(req);
    const session = sessions.get(id);
    const signedOut = { authenticated: false, live: true };

    if (path === "/api/login" && method === "POST") {
      const { user, pass } = await readObject(req);
      if (typeof user !== "string" || !user.trim() || typeof pass !== "string" || !pass) fail(400);
      if (pending >= 2 || attempts.length >= LIMIT) fail(429);
      pending++;
      attempts.push(now());
      let native;
      try {
        native = await bridge.login(user, pass);
      } catch (err) {
        if (err.status === 401 && id) {
          forget(id);
          setCookie(res);
        }
        throw err;
      } finally {
        pending--;
      }
      attempts = [];
      if (res.destroyed) {
        bridge.logout(native);
        return;
      }
      forget(id);
      if (sessions.size >= 16) forget(sessions.keys().next().value);
      const fresh = randomBytes(32).toString("base64url");
      sessions.set(fresh, { native, expires: now() + TTL * 1000 });
      setCookie(res, fresh);
      return send(res, 200, { authenticated: true, live: true });
    }
    if (path === "/api/logout" && method === "POST") {
      await readObject(req);
      forget(id);
      setCookie(res);
      return send(res, 200, signedOut);
    }
    const checking = path === "/api/session" && method === "GET";
    if (!session) {
      if (id) setCookie(res);
      if (checking) return send(res, 200, signedOut);
      fail(401);
    }

    let result;
    try {
      if (checking) {
        await bridge.check(session.native);
        result = { authenticated: true, live: true };
      } else if (path === "/api/projects") {
        if (method === "GET") result = await bridge.list(session.native);
        else if (method === "POST") result = await bridge.create(session.native, await readObject(req));
        else fail(405);
      } else {
        const match = /^\/api\/projects\/([^/?#]+)$/.exec(path);
        if (!match) fail(404);
        let projectId;
        try { projectId = decodeURIComponent(match[1]); } catch { fail(400); }
        if (!/^[a-z0-9а-яё_-]{1,255}$/iu.test(projectId)) fail(400);
        if (method === "GET") result = await bridge.get(session.native, projectId);
        else if (method === "PATCH") result = await bridge.update(session.native, projectId, await readObject(req));
        else fail(405);
      }
      if (sessions.get(id) !== session || session.expires <= now()) fail(401);
    } catch (err) {
      if (err.status === 401) {
        forget(id);
        setCookie(res);
        if (checking) return send(res, 200, signedOut);
      }
      throw err;
    }
    return send(res, 200, result);
  }

  const server = createServer({ requestTimeout: 25000, headersTimeout: 10000 }, (req, res) => {
    handle(req, res).catch(err => {
      req.resume();
      if (res.destroyed || res.headersSent) return;
      const code = Number.isInteger(err?.status) && Object.hasOwn(errorText, err.status) ? err.status : 502;
      send(res, code, { error: err instanceof BridgeError ? err.message : errorText[code] });
    });
  });
  server.on("close", () => {
    clearInterval(sweeper);
    for (const id of sessions.keys()) forget(id);
  });
  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  createApi().listen(13419, "127.0.0.1");
}
