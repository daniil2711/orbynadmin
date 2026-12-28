import http from "node:http";
import { createStorage } from "./storage.mjs";
import { createReadStream, readdirSync, statSync } from "node:fs";
import { extname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { createGzip } from "node:zlib";
import { pipeline } from "node:stream";

// Serve only a static Next.js export, never the checkout or the user's files.
const root = resolve(process.argv[2] || "out");
const port = Number(process.argv[3] || 3417);
const types = new Map(
  Object.entries({
    ".html": "text/html; charset=utf-8",
    ".txt": "text/plain; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".woff2": "font/woff2",
    ".svg": "image/svg+xml",
    ".ico": "image/x-icon",
    ".png": "image/png",
    ".webp": "image/webp",
    ".jpg": "image/jpeg",
  }),
);
const files = new Map();
function addDirectory(dir) {
  for (const file of readdirSync(join(root, dir), { withFileTypes: true })) {
    if (file.isSymbolicLink() || file.name.startsWith(".")) continue;
    const key = join(dir, file.name);
    if (file.isDirectory()) addDirectory(key);
    else if (file.isFile() && types.has(extname(key))) {
      const path = join(root, key);
      files.set("/" + key.split(sep).join("/"), {
        path,
        type: types.get(extname(key)),
        size: statSync(path).size,
      });
    }
  }
}
addDirectory("");
if (!files.has("/projects/index.html")) {
  throw new Error("Expected a complete static preview build");
}

const live = process.argv[4] === "--workspace";
const workspaceHost = "127.0.0.1:3418";
if (live && port !== 3418) throw new Error("Use the dedicated workspace port");

function json(res, status, value) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  res.end(JSON.stringify(value));
}

const storagePath = live && process.argv[5] ? resolve(process.argv[5]) : null;
const fromRoot = storagePath ? relative(root, storagePath) : "";
if (
  live &&
  (!storagePath ||
    !(
      isAbsolute(fromRoot) ||
      fromRoot === ".." ||
      fromRoot.startsWith(".." + sep)
    ))
)
  throw new Error("Укажите отдельную папку хранилища вне сайта.");
const storage = live ? createStorage(storagePath) : null;

// Each request must pass the same owner session and project check as a card.
// Do not forward file data, names or message content to the existing CRM.
async function projectRequest(req, res, match) {
  const reject = (status, error) => {
    req.resume();
    if (!res.headersSent && !res.destroyed) json(res, status, { error });
  };
  const origin = "http://" + workspaceHost;
  if (
    !storage ||
    (req.headers.origin && req.headers.origin !== origin) ||
    (req.method !== "GET" && req.headers.origin !== origin) ||
    (req.headers["sec-fetch-site"] &&
      !["same-origin", "none"].includes(req.headers["sec-fetch-site"]))
  ) {
    return reject(403, "Доступ запрещён.");
  }
  if (!["GET", "POST", "PATCH", "DELETE"].includes(req.method))
    return reject(405, "Действие недоступно.");
  let id, parts;
  try {
    id = decodeURIComponent(match[1]);
    parts = match[2].split("/").map((v) => decodeURIComponent(v));
  } catch {
    return reject(400, "Некорректный путь.");
  }
  if (
    !/^[a-z0-9а-яё_-]{1,255}$/iu.test(id) ||
    parts.some((part) => !/^[a-z0-9-]{1,64}$/i.test(part))
  )
    return reject(400, "Неверный адрес.");
  if (!req.headers.cookie) return reject(401, "Войдите в CRM.");
  try {
    const { status, project } = await checkProject(id, req.headers.cookie);
    if (status === 401) return reject(401, "Войдите в CRM.");
    if (status === 404) return reject(404, "Проект не найден.");
    if (status === 403) return reject(403, "Доступ запрещён.");
    if (status !== 200)
      return reject(502, "Не удалось проверить доступ к проекту.");
    if (project?.id !== id || typeof project.archived !== "boolean")
      return reject(403, "Не удалось подтвердить проект.");
    if (!res.destroyed) await storage(req, res, id, parts, project.archived);
  } catch {
    return reject(502, "Нет связи с хранилищем проекта.");
  }
}

function checkProject(id, cookie) {
  return new Promise((resolve, reject) => {
    const r = http.get(
      {
        host: "127.0.0.1",
        port: 13418,
        path: "/api/projects/" + encodeURIComponent(id),
        headers: { Host: workspaceHost, Cookie: cookie },
        timeout: 24000,
      },
      (response) => {
        let data = "";
        response.setEncoding("utf8");
        response.on("error", reject);
        response.on("data", (part) => {
          data += part;
          if (data.length > 128 * 1024)
            response.destroy(new Error("Размер карточки"));
        });
        response.on("end", () => {
          try {
            resolve({
              status: response.statusCode,
              project: response.statusCode === 200 ? JSON.parse(data) : null,
            });
          } catch (e) {
            reject(e);
          }
        });
      },
    );
    r.on("timeout", () => r.destroy(new Error("timeout")));
    r.on("error", reject);
  });
}

function api(req, res) {
  if (!live) {
    if (req.method === "GET" && req.url === "/api/session")
      return json(res, 200, { live: false, authenticated: false });
    return json(res, 404, {
      error: "В демо доступ к рабочим проектам закрыт.",
    });
  }
  const match =
    /^\/api\/projects\/([^/?#]+)\/((?:threads|files)(?:\/[^/?#]+){0,2})$/.exec(
      req.url,
    );
  if (match) return projectRequest(req, res, match);
  if (!/^\/api\/(login|logout|session|projects(?:\/[^/?#]+)?)$/.test(req.url))
    return json(res, 404, { error: "Раздел не найден." });
  if (!["GET", "PATCH", "POST"].includes(req.method))
    return json(res, 405, { error: "Действие недоступно." });
  if (req.headers["content-length"] > 32768)
    return json(res, 413, { error: "Слишком большой запрос." });
  if (req.method !== "GET" && req.headers.origin !== "http://" + workspaceHost)
    return json(res, 403, { error: "Недопустимый адрес." });
  const headers = { host: workspaceHost };
  for (const field of ["origin", "cookie", "content-type", "content-length"]) {
    if (req.headers[field] !== undefined) headers[field] = req.headers[field];
  }
  const upstream = http.request(
    {
      host: "127.0.0.1",
      port: 13418,
      path: req.url,
      method: req.method,
      headers,
      timeout: 47000,
    },
    (reply) => {
      const result = {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
      };
      if (reply.headers["set-cookie"])
        result["Set-Cookie"] = reply.headers["set-cookie"];
      res.writeHead(reply.statusCode, result);
      pipeline(reply, res, (err) => {
        if (err) res.destroy();
      });
    },
  );
  upstream.on("timeout", () => upstream.destroy(new Error("timeout")));
  upstream.on("error", () => {
    if (!res.headersSent && !res.destroyed)
      json(res, 502, {
        error: "Нет связи с основной CRM. Повторите попытку позже.",
      });
    else res.destroy();
  });
  res.on("close", () => {
    if (!res.writableFinished) upstream.destroy();
  });
  req.on("error", () => upstream.destroy());
  req.pipe(upstream);
}

const server = http.createServer((req, res) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Robots-Tag", "noindex, nofollow, noarchive");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader(
    "Content-Security-Policy",
    "default-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; object-src 'none'; img-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; font-src 'self' data:",
  );
  if (
    live &&
    (req.headers.host !== workspaceHost ||
      req.headersDistinct.host?.length !== 1)
  )
    return json(res, 403, { error: "Недопустимый адрес." });
  if (req.url.startsWith("/api/")) return api(req, res);
  if (req.method !== "GET" && req.method !== "HEAD")
    return res.writeHead(405, { Allow: "GET, HEAD" }).end();
  let key;
  try {
    key = decodeURIComponent(req.url.split("?")[0]);
  } catch {
    return res.writeHead(400).end();
  }
  if (key === "/apps/ai-chat/" || key === "/chats/")
    return res.writeHead(302, { Location: "/projects/#/chats" }).end();
  if (key === "/files/")
    return res.writeHead(302, { Location: "/projects/#/files" }).end();
  if (["/", "/apps/kanban/", "/dashboard/crm/"].includes(key))
    return res.writeHead(302, { Location: "/projects/" }).end();
  if (key.endsWith("/")) key += "index.html";
  let entry = files.get(key) || files.get(key + "/index.html");
  const status = entry ? 200 : 404;
  entry ||= files.get("/404.html");
  if (!entry) return res.writeHead(404).end();
  res.statusCode = status;
  res.setHeader("Content-Type", entry.type);
  res.setHeader(
    "Cache-Control",
    key.startsWith("/_next/static/")
      ? "public,max-age=86400,immutable"
      : "no-store",
  );
  res.setHeader("Vary", "Accept-Encoding");
  const zip =
    entry.type.startsWith("text/") &&
    entry.size > 1024 &&
    /\bgzip\b/.test(req.headers["accept-encoding"] || "");
  if (zip) res.setHeader("Content-Encoding", "gzip");
  else res.setHeader("Content-Length", entry.size);
  if (req.method === "HEAD") return res.end();
  const streams = [createReadStream(entry.path)];
  if (zip) streams.push(createGzip({ level: 3 }));
  pipeline(...streams, res, (err) => {
    if (err) res.destroy();
  });
});
server.listen(port, "127.0.0.1", () =>
  console.log("Serving static demo on loopback", port, files.size),
);
