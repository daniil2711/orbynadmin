// Server-only adapter. Native sessions never become browser credentials.
const stages = new Set(["лид", "задача", "кп", "договор", "предоплата", "выполнение", "готово", "пауза"]);
const priorities = ["", "высокий", "средний", "низкий"];
const textFields = { project: 200, client: 200, type: 200, progress: 2000, next: 2000, deadline: 100 };
const moneyFields = ["amount", "paid"];
const errors = {
  400: "Проверьте поля проекта.",
  401: "Требуется вход в CRM.",
  403: "Нет доступа к данным CRM.",
  404: "Проект не найден.",
  429: "Слишком много попыток. Попробуйте позже.",
  502: "CRM недоступна или вернула неожиданный ответ.",
};
// Only errors created here contain messages suitable for the client.
export class BridgeError extends Error {}
function problem(status, message = errors[status]) {
  return Object.assign(new BridgeError(message), { status });
}
const scalar = value => ["number", "string"].includes(typeof value) ? String(value).trim() : "";
const record = value => value !== null && typeof value === "object" && !Array.isArray(value);
const validId = id => typeof id === "string" && /^[a-z0-9а-яё_-]{1,255}$/iu.test(id);

function projectPath(id) {
  if (!validId(id)) throw problem(400, "Неизвестный идентификатор проекта.");
  return "/api/projects/" + encodeURIComponent(id);
}

function parseTags(value) {
  if (Array.isArray(value)) return value.map(scalar).filter(Boolean);
  return scalar(value).replace(/^\[|\]$/g, "").split(",")
    .map(t => t.trim().replace(/^["']|["']$/g, "")).filter(Boolean);
}

function asProject(row, id) {
  // Directory names from older versions may have punctuation. Keep them in
  // the list but enforce the stricter native route grammar in projectPath.
  if (!record(row) || typeof row.id !== "string" || !row.id || (id !== undefined && id !== row.id) || !scalar(row.project)) {
    throw problem(502);
  }
  const prio = scalar(row.prio || row.priority);
  const named = priorities.indexOf(scalar(row.priority).toLowerCase());
  const result = {
    id: row.id,
    stage: scalar(row.stage),
    priority: /^[1-3]$/.test(prio) ? Number(prio) : named > 0 ? named : 2,
    archived: Boolean(row.archived),
    updated: scalar(row.updated),
    tags: parseTags(row.tags),
  };
  for (const field of Object.keys(textFields)) result[field] = scalar(row[field]);
  for (const key of moneyFields) {
    const raw = scalar(row[key]);
    const amount = /^(?:\d+|\d{1,3}(?:[ \u00a0\u202f]\d{3})+)(?:[.,]\d{1,2})?$/.test(raw)
      ? Number(raw.replace(/\s/g, "").replace(",", ".")) : NaN;
    if (Number.isFinite(amount) && amount <= Number.MAX_SAFE_INTEGER / 100) {
      result[key] = amount;
    } else {
      result[key] = 0;
      if (raw) result[key + "Text"] = raw;
    }
  }
  return result;
}

// Only the fields actually edited by the user go to POST /status. In
// particular, the filesystem fields repo, prod and id are not writable here.
function changes(body) {
  if (!record(body)) throw problem(400);
  const patch = {};
  for (const [key, value] of Object.entries(body)) {
    if (Object.hasOwn(textFields, key)) {
      if (typeof value !== "string" || value.length > textFields[key] || /[\u0000-\u001f\u007f]/.test(value)) {
        throw problem(400);
      }
      if (key === "project" && !value.trim()) throw problem(400, "Укажите название проекта.");
      patch[key] = value.trim();
    } else if (key === "stage" && stages.has(value)) {
      patch.stage = value;
    } else if (key === "priority" && [1, 2, 3].includes(value)) {
      patch.priority = priorities[value];
      patch.prio = String(value);
    } else if (moneyFields.includes(key) && Number.isFinite(value) && value >= 0 &&
               value <= Number.MAX_SAFE_INTEGER / 100 && Number(value.toFixed(2)) === value) {
      patch[key] = String(value);
    } else {
      throw problem(400, "Поле нельзя сохранить в таком виде.");
    }
  }
  if (!Object.keys(patch).length) throw problem(400, "Нет изменений.");
  return patch;
}

export function createBridge(origin) {
  if (typeof origin !== "string" || !/^(?:http:\/\/127\.0\.0\.1:[1-9]\d{0,4})\/?$/.test(origin)) {
    throw new TypeError("Неверный адрес CRM.");
  }
  const base = new URL(origin).origin;
  const sessions = new WeakMap();

  async function request(session, path, body) {
    const login = path === "/api/login";
    const cookie = sessions.get(session);
    if (!login && !cookie) throw problem(401);
    let response;
    try {
      response = await fetch(base + path, {
        method: body ? "POST" : "GET", redirect: "manual",
        signal: AbortSignal.timeout(20000),
        headers: {
          Accept: "application/json",
          ...(body ? { "Content-Type": "application/json" } : {}),
          ...(cookie ? { Cookie: cookie } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
      });
    } catch {
      throw problem(502);
    }
    if (response.status !== 200) {
      await response.body?.cancel().catch(() => {});
      if (response.status === 401) sessions.delete(session);
      const status = Object.hasOwn(errors, response.status) ? response.status : 502;
      if (login && status === 401) throw problem(401, "Неверное имя пользователя или пароль.");
      if (path === "/api/projects" && status === 400) {
        throw problem(400, "Проверьте название проекта. Возможно, такой проект уже существует.");
      }
      throw problem(status);
    }
    const payload = await response.json().catch(() => { throw problem(502); });
    const issued = response.headers.getSetCookie()
      .map(v => v.split(";", 1)[0])
      .find(v => /^tgsess=\d+\.[A-Za-z0-9_-]+$/.test(v));
    if (login && (!issued || payload?.ok !== true)) throw problem(502);
    if (!login && !sessions.has(session)) throw problem(401);
    if (issued) sessions.set(session, issued);
    return payload;
  }

  async function get(session, id) {
    const response = await request(session, projectPath(id) + "?view=card");
    return asProject(response?.card, id);
  }

  return {
    async login(user, pass) {
      if (typeof user !== "string" || !user.trim() || user.length > 255 ||
          typeof pass !== "string" || !pass || pass.length > 4096) {
        throw problem(400, "Введите имя пользователя и пароль.");
      }
      const session = Object.freeze({});
      await request(session, "/api/login", { user, pass });
      return session;
    },

    logout(session) {
      sessions.delete(session);
    },

    async check(session) {
      const order = await request(session, "/api/project-order");
      if (!record(order)) throw problem(502);
      return true;
    },

    async list(session) {
      const rows = await request(session, "/api/projects?archived=all");
      if (!Array.isArray(rows)) throw problem(502);
      return rows.map(row => asProject(row));
    },

    get,

    async create(session, body) {
      const { progress, deadline, ...initial } = changes(body);
      if (!initial.project) throw problem(400, "Укажите название проекта.");
      const project = asProject(await request(session, "/api/projects", initial));
      // The old create endpoint ignores these two fields.
      const extra = {};
      if (progress) extra.progress = progress;
      if (deadline) extra.deadline = deadline;
      if (!Object.keys(extra).length) return project;
      try {
        return asProject(await request(session, projectPath(project.id) + "/status", extra), project.id);
      } catch (err) {
        throw problem(err.status || 502, "Проект создан. Проверьте срок и прогресс в его карточке, не создавайте проект повторно.");
      }
    },

    async update(session, id, body) {
      const path = projectPath(id);
      if (record(body) && typeof body.archived === "boolean" && Object.keys(body).length === 1) {
        return asProject(await request(session, path + "/archive", { archived: body.archived }), id);
      }
      const patch = changes(body);
      const existing = await get(session, id);
      if (existing.archived) throw problem(403, "Сначала верните проект из архива.");
      if (moneyFields.some(key => Object.hasOwn(patch, key))) {
        for (const key of moneyFields) {
          if (!Object.hasOwn(patch, key) || !existing[key + "Text"]) continue;
          if (Number(patch[key]) !== existing[key]) {
            throw problem(400, "Текстовое значение суммы или оплаты нужно изменить в исходной CRM.");
          }
          delete patch[key];
        }
        if (!Object.keys(patch).length) return existing;
      }
      return asProject(await request(session, path + "/status", patch), id);
    },
  };
}
