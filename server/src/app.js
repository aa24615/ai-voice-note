import crypto from "node:crypto";
import { signToken, verifyToken } from "./jwt.js";
import { openDatabase } from "./db.js";
import { hashPassword, verifyPasswordOrDummy } from "./password.js";

const VERSION = "0.1.0";
const MAX_BODY_BYTES = 300 * 1024;
const EXTRA_DRAIN_BYTES = 64 * 1024;
const MAX_PAYLOAD_CHARS = 262144;
const RATE_LIMIT = 20;
const RATE_WINDOW_MS = 60_000;
const USERNAME_PATTERN = /^[\p{L}\p{N}_]+$/u;
const PAYLOAD_PATTERN = /^[A-Za-z0-9+/=\s]+$/;
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "Authorization, Content-Type",
  "Access-Control-Allow-Methods": "GET, POST, PUT, OPTIONS",
};

export function createApp({ dataDir, jwtSecret, log = console.log } = {}) {
  if (typeof dataDir !== "string" || dataDir.length === 0) {
    throw new TypeError("dataDir is required");
  }
  if (typeof jwtSecret !== "string" || jwtSecret.length === 0) {
    throw new TypeError("jwtSecret is required");
  }
  const store = openDatabase(dataDir);
  const allowAttempt = createRateLimiter(RATE_LIMIT, RATE_WINDOW_MS);
  const writeLog = typeof log === "function" ? log : console.log;

  function handle(req, res) {
    req.on("error", () => {});
    res.on("error", () => {});
    processRequest(req, res).catch(() => {
      if (!res.writableEnded) res.destroy();
    });
  }

  async function processRequest(req, res) {
    const path = requestPath(req);
    let status = 500;
    try {
      status = await dispatch(req, res);
    } catch {
      if (!res.headersSent) {
        try {
          sendJson(res, 500, { error: { code: "INTERNAL", message: "服务器内部错误" } });
        } catch {
          // 连接已断开时无法再写响应。
        }
      }
      status = 500;
    }
    try {
      writeLog(`${req.method} ${path} ${status}`);
    } catch {
      // 日志失败不影响已经写出的响应。
    }
  }

  async function dispatch(req, res) {
    if (req.method === "OPTIONS") {
      req.resume();
      sendEmpty(res, 204);
      return 204;
    }

    const pathname = pathnameOf(req);
    if (req.method === "GET" && pathname === "/health") {
      sendJson(res, 200, { ok: true, service: "tingji-server", version: VERSION });
      return 200;
    }

    let body = null;
    if (req.method === "POST" || req.method === "PUT") {
      const read = await readLimited(req, MAX_BODY_BYTES);
      if (read.tooLarge) {
        sendError(res, 413, "PAYLOAD_TOO_LARGE", "请求体超过 300 KiB");
        if (!req.readableEnded && !req.destroyed) req.destroy();
        return 413;
      }
      body = read.buffer;
    }

    if (req.method === "POST" && pathname === "/api/v1/auth/register") {
      return handleRegister(req, res, body);
    }
    if (req.method === "POST" && pathname === "/api/v1/auth/login") {
      return handleLogin(req, res, body);
    }
    if (req.method === "GET" && pathname === "/api/v1/me") {
      return handleMe(req, res);
    }
    if (req.method === "GET" && pathname === "/api/v1/sync/config") {
      return handleGetConfig(req, res);
    }
    if (req.method === "PUT" && pathname === "/api/v1/sync/config") {
      return handlePutConfig(req, res, body);
    }

    sendError(res, 404, "NOT_FOUND", "路径不存在");
    return 404;
  }

  function handleRegister(req, res, body) {
    if (!allowAttempt(clientIp(req))) {
      sendError(res, 429, "RATE_LIMITED", "尝试次数过多，请稍后再试");
      return 429;
    }
    const parsed = parseJsonBody(req, res, body);
    if (parsed.done) return parsed.status;
    const credentials = readCredentials(parsed.value);
    if (credentials.error) {
      sendError(res, 400, "VALIDATION", credentials.error);
      return 400;
    }
    const { username, password } = credentials;
    if (store.findUserByName(username.toLowerCase())) {
      sendError(res, 409, "USERNAME_TAKEN", "用户名已存在");
      return 409;
    }
    const user = {
      id: crypto.randomUUID(),
      username,
      passwordHash: hashPassword(password),
      createdAt: new Date().toISOString(),
    };
    const inserted = store.insertUser(user);
    if (!inserted.ok) {
      sendError(res, 409, "USERNAME_TAKEN", "用户名已存在");
      return 409;
    }
    sendJson(res, 201, {
      user: publicUser(user),
      token: signToken(jwtSecret, user),
    });
    return 201;
  }

  function handleLogin(req, res, body) {
    if (!allowAttempt(clientIp(req))) {
      sendError(res, 429, "RATE_LIMITED", "尝试次数过多，请稍后再试");
      return 429;
    }
    const parsed = parseJsonBody(req, res, body);
    if (parsed.done) return parsed.status;
    const credentials = readCredentials(parsed.value);
    if (credentials.error) {
      sendError(res, 400, "VALIDATION", credentials.error);
      return 400;
    }
    const user = store.findUserByName(credentials.username.toLowerCase());
    const matches = verifyPasswordOrDummy(credentials.password, user ? user.passwordHash : null);
    if (!user || !matches) {
      sendError(res, 401, "INVALID_CREDENTIALS", "账号或密码不正确");
      return 401;
    }
    sendJson(res, 200, {
      user: publicUser(user),
      token: signToken(jwtSecret, user),
    });
    return 200;
  }

  function handleMe(req, res) {
    const user = authenticate(req);
    if (!user) {
      sendError(res, 401, "UNAUTHORIZED", "登录已失效");
      return 401;
    }
    sendJson(res, 200, user);
    return 200;
  }

  function handleGetConfig(req, res) {
    const user = authenticate(req);
    if (!user) {
      sendError(res, 401, "UNAUTHORIZED", "登录已失效");
      return 401;
    }
    sendJson(res, 200, store.readConfig(user.id));
    return 200;
  }

  function handlePutConfig(req, res, body) {
    const user = authenticate(req);
    if (!user) {
      sendError(res, 401, "UNAUTHORIZED", "登录已失效");
      return 401;
    }
    const parsed = parseJsonBody(req, res, body);
    if (parsed.done) return parsed.status;
    const update = readSyncUpdate(parsed.value);
    if (update.error) {
      sendError(res, 400, "VALIDATION", update.error);
      return 400;
    }
    const saved = store.saveConfig(user.id, update.revision, update.payload);
    if (saved.conflict) {
      sendJson(res, 409, {
        error: { code: "REVISION_CONFLICT", message: "云端配置已更新" },
        config: saved.conflict,
      });
      return 409;
    }
    sendJson(res, 200, saved.config);
    return 200;
  }

  function authenticate(req) {
    const token = readBearer(req);
    if (!token) return null;
    const payload = verifyToken(jwtSecret, token);
    if (!payload) return null;
    return store.findUserById(payload.sub);
  }

  function close() {
    store.close();
  }

  return { handle, close };
}

function parseJsonBody(req, res, buffer) {
  if (!isJsonContentType(req)) {
    sendError(res, 415, "VALIDATION", "请使用 JSON");
    return { done: true, status: 415 };
  }
  try {
    return { done: false, value: JSON.parse(buffer.toString("utf8")) };
  } catch {
    sendError(res, 400, "VALIDATION", "请求体不是有效的 JSON");
    return { done: true, status: 400 };
  }
}

function readCredentials(body) {
  if (body === null || typeof body !== "object" || Array.isArray(body)) {
    return { error: "请求体格式不正确" };
  }
  const username = normalizeUsername(body.username);
  const passwordOk = isValidPassword(body.password);
  if (!username && !passwordOk) return { error: "用户名和密码不符合要求" };
  if (!username) return { error: "用户名不符合要求" };
  if (!passwordOk) return { error: "密码不符合要求" };
  return { username, password: body.password };
}

function normalizeUsername(value) {
  if (typeof value !== "string") return null;
  const username = value.trim();
  const count = Array.from(username).length;
  if (count < 3 || count > 32) return null;
  if (!USERNAME_PATTERN.test(username)) return null;
  return username;
}

function isValidPassword(value) {
  if (typeof value !== "string") return false;
  const count = Array.from(value).length;
  return count >= 8 && count <= 128;
}

function readSyncUpdate(body) {
  if (body === null || typeof body !== "object" || Array.isArray(body)) {
    return { error: "请求体格式不正确" };
  }
  const revisionOk = Number.isSafeInteger(body.revision) && body.revision >= 0;
  const payload = body.payload;
  const payloadOk = typeof payload === "string"
    && payload.length >= 1
    && payload.length <= MAX_PAYLOAD_CHARS
    && PAYLOAD_PATTERN.test(payload);
  if (!revisionOk && !payloadOk) return { error: "revision 和 payload 不符合要求" };
  if (!revisionOk) return { error: "revision 必须是大于等于 0 的整数" };
  if (!payloadOk) {
    return { error: "payload 必须是 1 到 262144 个字符，且只包含字母、数字、+、/、= 和空白" };
  }
  return { revision: body.revision, payload };
}

function readBearer(req) {
  const header = req.headers.authorization;
  if (typeof header !== "string") return null;
  const matched = /^Bearer (\S+)$/.exec(header);
  if (!matched) return null;
  return matched[1];
}

function isJsonContentType(req) {
  const value = req.headers["content-type"];
  if (typeof value !== "string") return false;
  return value.split(";")[0].trim().toLowerCase() === "application/json";
}

function clientIp(req) {
  return req.socket?.remoteAddress || "unknown";
}

function createRateLimiter(limit, windowMs) {
  const hits = new Map();
  return function allow(ip) {
    const now = Date.now();
    const recent = (hits.get(ip) ?? []).filter((stamp) => now - stamp < windowMs);
    if (recent.length >= limit) {
      hits.set(ip, recent);
      return false;
    }
    recent.push(now);
    hits.set(ip, recent);
    return true;
  };
}

function readLimited(req, limit) {
  const declared = contentLengthOf(req);
  if (declared !== null && declared > limit + EXTRA_DRAIN_BYTES) {
    return Promise.resolve({ tooLarge: true });
  }
  if (req.readableEnded) {
    return Promise.resolve({ tooLarge: false, buffer: Buffer.alloc(0) });
  }
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let tooLarge = false;
    let settled = false;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      resolve(value);
    };
    req.on("data", (chunk) => {
      if (settled) return;
      size += chunk.length;
      if (size > limit) {
        tooLarge = true;
        chunks.length = 0;
        if (size > limit + EXTRA_DRAIN_BYTES) {
          finish({ tooLarge: true });
          req.destroy();
        }
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      if (tooLarge) finish({ tooLarge: true });
      else finish({ tooLarge: false, buffer: Buffer.concat(chunks) });
    });
    req.on("error", (err) => {
      if (settled) return;
      settled = true;
      reject(err);
    });
  });
}

function contentLengthOf(req) {
  const raw = req.headers["content-length"];
  if (typeof raw !== "string" || !/^\d+$/.test(raw)) return null;
  const value = Number(raw);
  if (!Number.isSafeInteger(value)) return null;
  return value;
}

function pathnameOf(req) {
  try {
    return new URL(req.url ?? "/", "http://127.0.0.1").pathname;
  } catch {
    return null;
  }
}

function requestPath(req) {
  const raw = req.url ?? "/";
  const stop = raw.search(/[?#]/);
  const path = stop === -1 ? raw : raw.slice(0, stop);
  return path || "/";
}

function publicUser(user) {
  return {
    id: user.id,
    username: user.username,
    createdAt: user.createdAt,
  };
}

function sendError(res, status, code, message) {
  sendJson(res, status, { error: { code, message } });
}

function sendJson(res, status, body) {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    ...CORS,
    "Cache-Control": "no-store",
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(payload),
  });
  res.end(payload);
}

function sendEmpty(res, status) {
  res.writeHead(status, {
    ...CORS,
    "Content-Length": "0",
  });
  res.end();
}
