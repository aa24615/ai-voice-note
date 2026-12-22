import assert from "node:assert/strict";
import crypto from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer, Agent, request as httpRequest } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { DatabaseSync } from "node:sqlite";
import { createApp } from "../src/app.js";
import { DATABASE_FILENAME } from "../src/db.js";

const JWT_SECRET = "test-secret-value";
const agent = new Agent({ keepAlive: false });

after(() => {
  agent.destroy();
});

test("registers a user and returns a signed token", async () => {
  const lines = [];
  await withServer(async (base, dataDir) => {
    const created = await api(base, "/api/v1/auth/register", {
      method: "POST",
      body: { username: "  Alice  ", password: "password123", extra: true },
    });
    assert.equal(created.status, 201);
    assert.equal(created.json.user.username, "Alice");
    assert.match(created.json.user.id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
    assert.match(created.json.user.createdAt, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    assert.deepEqual(Object.keys(created.json).sort(), ["token", "user"]);
    assert.deepEqual(Object.keys(created.json.user).sort(), ["createdAt", "id", "username"]);
    assert.equal(created.json.token.includes("="), false);

    const [headerPart, payloadPart, signature] = created.json.token.split(".");
    const header = JSON.parse(Buffer.from(headerPart, "base64url").toString("utf8"));
    const payload = JSON.parse(Buffer.from(payloadPart, "base64url").toString("utf8"));
    assert.deepEqual(Object.keys(header), ["alg", "typ"]);
    assert.equal(header.alg, "HS256");
    assert.equal(header.typ, "JWT");
    assert.deepEqual(Object.keys(payload), ["sub", "username", "iat", "exp"]);
    assert.equal(payload.sub, created.json.user.id);
    assert.equal(payload.username, "Alice");
    assert.equal(payload.exp, payload.iat + 2592000);
    assert.ok(Math.abs(payload.iat - Math.floor(Date.now() / 1000)) < 5);
    const expected = crypto.createHmac("sha256", Buffer.from(JWT_SECRET, "utf8"))
      .update(`${headerPart}.${payloadPart}`)
      .digest("base64url");
    assert.equal(signature, expected);

    const me = await api(base, "/api/v1/me", { token: created.json.token });
    assert.equal(me.status, 200);
    assert.deepEqual(me.json, created.json.user);

    const db = new DatabaseSync(join(dataDir, DATABASE_FILENAME), { readOnly: true });
    try {
      const row = db.prepare("SELECT username, username_lower, password_hash FROM users").get();
      assert.equal(row.username, "Alice");
      assert.equal(row.username_lower, "alice");
      assert.match(row.password_hash, /^scrypt\$16384\$8\$1\$[A-Za-z0-9_-]+\$[A-Za-z0-9_-]+$/);
      assert.equal(row.password_hash.includes("password123"), false);
    } finally {
      db.close();
    }
    assertSafeLogs(lines, ["password123", created.json.token]);
  }, { log: (line) => lines.push(line) });
});

test("rejects a duplicate username regardless of case", async () => {
  await withServer(async (base) => {
    const first = await api(base, "/api/v1/auth/register", {
      method: "POST",
      body: { username: "Alice", password: "password123" },
    });
    assert.equal(first.status, 201);
    const duplicate = await api(base, "/api/v1/auth/register", {
      method: "POST",
      body: { username: "alice", password: "password123" },
    });
    assert.equal(duplicate.status, 409);
    assert.deepEqual(duplicate.json, {
      error: { code: "USERNAME_TAKEN", message: "用户名已存在" },
    });
  });
});

test("login returns the stored username when the case differs", async () => {
  await withServer(async (base) => {
    await api(base, "/api/v1/auth/register", {
      method: "POST",
      body: { username: "Alice", password: "password123" },
    });
    const loggedIn = await api(base, "/api/v1/auth/login", {
      method: "POST",
      body: { username: "aLiCe", password: "password123" },
    });
    assert.equal(loggedIn.status, 200);
    assert.equal(loggedIn.json.user.username, "Alice");
    assert.equal(typeof loggedIn.json.token, "string");
    const me = await api(base, "/api/v1/me", { token: loggedIn.json.token });
    assert.equal(me.json.username, "Alice");
  });
});

test("rejects a wrong password and an unknown user the same way", async () => {
  await withServer(async (base) => {
    await api(base, "/api/v1/auth/register", {
      method: "POST",
      body: { username: "Alice", password: "password123" },
    });
    const wrong = await api(base, "/api/v1/auth/login", {
      method: "POST",
      body: { username: "Alice", password: "password124" },
    });
    const spaced = await api(base, "/api/v1/auth/login", {
      method: "POST",
      body: { username: "Alice", password: "password123 " },
    });
    const unknown = await api(base, "/api/v1/auth/login", {
      method: "POST",
      body: { username: "bob_1", password: "password123" },
    });
    assert.equal(wrong.status, 401);
    assert.deepEqual(wrong.json, {
      error: { code: "INVALID_CREDENTIALS", message: "账号或密码不正确" },
    });
    assert.deepEqual(spaced.json, wrong.json);
    assert.deepEqual(unknown.json, wrong.json);
  });
});

test("rejects /me without a usable token", async () => {
  await withServer(async (base) => {
    const missing = await api(base, "/api/v1/me");
    assert.equal(missing.status, 401);
    assert.deepEqual(missing.json, {
      error: { code: "UNAUTHORIZED", message: "登录已失效" },
    });
    assert.equal(missing.headers["access-control-allow-origin"], "*");

    const created = await api(base, "/api/v1/auth/register", {
      method: "POST",
      body: { username: "Alice", password: "password123" },
    });
    const token = created.json.token;
    const lower = await api(base, "/api/v1/me", {
      headers: { authorization: `bearer ${token}` },
    });
    assert.equal(lower.status, 401);
    const doubleSpace = await api(base, "/api/v1/me", {
      headers: { authorization: `Bearer  ${token}` },
    });
    assert.equal(doubleSpace.status, 401);
    const [header, payload, signature] = token.split(".");
    const flipped = `${header}.${payload[0] === "A" ? "B" : "A"}${payload.slice(1)}.${signature}`;
    const tampered = await api(base, "/api/v1/me", { token: flipped });
    assert.equal(tampered.status, 401);
    assert.equal(tampered.json.error.message, "登录已失效");
  });
});

test("stores config ciphertext unchanged and reports revision conflicts", async () => {
  const lines = [];
  const opaque = "abcd efgh+/=ijkl\nMNOP====";
  const nextPayload = Buffer.from(
    '{"apiKey":"sk-test","baseUrl":"https://example.invalid/v1"}',
    "utf8",
  ).toString("base64");
  await withServer(async (base) => {
    const anonymous = await api(base, "/api/v1/sync/config");
    assert.equal(anonymous.status, 401);
    assert.equal(anonymous.json.error.code, "UNAUTHORIZED");

    const deniedWrite = await api(base, "/api/v1/sync/config", {
      method: "PUT",
      body: { revision: 0, payload: opaque },
    });
    assert.equal(deniedWrite.status, 401);

    const created = await api(base, "/api/v1/auth/register", {
      method: "POST",
      body: { username: "alice", password: "password123" },
    });
    const token = created.json.token;
    const put = (body) => api(base, "/api/v1/sync/config", { method: "PUT", token, body });

    const empty = await api(base, "/api/v1/sync/config", { token });
    assert.deepEqual(empty.json, { revision: 0, payload: null, updatedAt: null });

    const badCharset = await put({ revision: 0, payload: "abcd-efgh" });
    assert.equal(badCharset.status, 400);
    assert.equal(badCharset.json.error.code, "VALIDATION");
    const badRevision = await put({ revision: "0", payload: "abcd" });
    assert.equal(badRevision.status, 400);

    const early = await put({ revision: 2, payload: "aaaa" });
    assert.equal(early.status, 409);
    assert.equal(early.json.error.code, "REVISION_CONFLICT");
    assert.equal(early.json.error.message, "云端配置已更新");
    assert.ok(Object.hasOwn(early.json, "config"));
    assert.deepEqual(early.json.config, { revision: 0, payload: null, updatedAt: null });

    const first = await put({ revision: 0, payload: opaque, ignored: true });
    assert.equal(first.status, 200);
    assert.equal(first.json.revision, 1);
    assert.equal(typeof first.json.revision, "number");
    assert.equal(first.json.payload, opaque);
    assert.match(first.json.updatedAt, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    assert.deepEqual(Object.keys(first.json).sort(), ["payload", "revision", "updatedAt"]);
    assert.equal(first.json.apiKey, undefined);

    const fetched = await api(base, "/api/v1/sync/config", { token });
    assert.deepEqual(fetched.json, first.json);

    const second = await put({ revision: 1, payload: nextPayload });
    assert.equal(second.status, 200);
    assert.equal(second.json.revision, 2);
    assert.equal(second.json.payload, nextPayload);
    assert.equal(second.json.apiKey, undefined);

    const conflict = await put({ revision: 1, payload: "zzzz" });
    assert.equal(conflict.status, 409);
    assert.equal(conflict.json.error.code, "REVISION_CONFLICT");
    assert.equal(conflict.json.error.message, "云端配置已更新");
    assert.ok(Object.hasOwn(conflict.json, "config"));
    assert.deepEqual(conflict.json.config, {
      revision: 2,
      payload: nextPayload,
      updatedAt: second.json.updatedAt,
    });

    const after = await api(base, "/api/v1/sync/config", { token });
    assert.equal(after.json.revision, 2);
    assert.equal(after.json.payload, nextPayload);
    assertSafeLogs(lines, [opaque, nextPayload, "password123", "sk-test", token]);
  }, { log: (line) => lines.push(line) });
});

test("explains whether the username or the password is invalid", async () => {
  await withServer(async (base) => {
    const username = await api(base, "/api/v1/auth/register", {
      method: "POST",
      body: { username: "ab", password: "password123" },
    });
    assert.equal(username.status, 400);
    assert.equal(username.json.error.code, "VALIDATION");
    assert.match(username.json.error.message, /用户名/);
    assert.doesNotMatch(username.json.error.message, /密码/);

    const password = await api(base, "/api/v1/auth/register", {
      method: "POST",
      body: { username: "alice", password: "short" },
    });
    assert.equal(password.status, 400);
    assert.match(password.json.error.message, /密码/);
    assert.doesNotMatch(password.json.error.message, /用户名/);

    const both = await api(base, "/api/v1/auth/register", {
      method: "POST",
      body: { username: "a", password: "short" },
    });
    assert.equal(both.status, 400);
    assert.match(both.json.error.message, /用户名/);
    assert.match(both.json.error.message, /密码/);

    const longPassword = await api(base, "/api/v1/auth/register", {
      method: "POST",
      body: { username: "alice", password: "a".repeat(129) },
    });
    assert.equal(longPassword.status, 400);
    const spacedName = await api(base, "/api/v1/auth/register", {
      method: "POST",
      body: { username: "bad name", password: "password123" },
    });
    assert.equal(spacedName.status, 400);
    const empty = await api(base, "/api/v1/auth/register", {
      method: "POST",
      body: "",
    });
    assert.equal(empty.status, 400);
    assert.equal(empty.json.error.message, "请求体不是有效的 JSON");

    const unicode = await api(base, "/api/v1/auth/register", {
      method: "POST",
      body: { username: "张三丰", password: "12345678" },
    });
    assert.equal(unicode.status, 201);
    assert.equal(unicode.json.user.username, "张三丰");
  });
});

test("rate limits register and login together", async () => {
  await withServer(async (base) => {
    for (let i = 0; i < 10; i += 1) {
      const login = await api(base, "/api/v1/auth/login", {
        method: "POST",
        body: { username: "ab", password: "x" },
      });
      assert.equal(login.status, 400);
      const register = await api(base, "/api/v1/auth/register", {
        method: "POST",
        body: { username: "ab", password: "x" },
      });
      assert.equal(register.status, 400);
    }
    const health = await api(base, "/health");
    assert.equal(health.status, 200);
    const blocked = await api(base, "/api/v1/auth/login", {
      method: "POST",
      body: { username: "alice", password: "password123" },
    });
    assert.equal(blocked.status, 429);
    assert.deepEqual(blocked.json, {
      error: { code: "RATE_LIMITED", message: "尝试次数过多，请稍后再试" },
    });
  });
});

test("rejects unknown routes, non-JSON bodies, and bodies over 300 KiB", async () => {
  await withServer(async (base) => {
    const missing = await api(base, "/missing");
    assert.equal(missing.status, 404);
    assert.deepEqual(missing.json, {
      error: { code: "NOT_FOUND", message: "路径不存在" },
    });

    const text = await api(base, "/api/v1/auth/login", {
      method: "POST",
      body: "{}",
      json: false,
      headers: { "content-type": "text/plain" },
    });
    assert.equal(text.status, 415);
    assert.deepEqual(text.json, {
      error: { code: "VALIDATION", message: "请使用 JSON" },
    });

    const exact = await api(base, "/api/v1/auth/register", {
      method: "POST",
      body: Buffer.alloc(300 * 1024, 0x7b),
    });
    assert.equal(exact.status, 400);

    const oversized = await api(base, "/api/v1/auth/register", {
      method: "POST",
      body: Buffer.alloc(300 * 1024 + 1, 0x61),
    });
    assert.equal(oversized.status, 413);
    assert.deepEqual(oversized.json, {
      error: { code: "PAYLOAD_TOO_LARGE", message: "请求体超过 300 KiB" },
    });
  });
});

test("answers health and CORS preflight", async () => {
  const lines = [];
  await withServer(async (base) => {
    const health = await api(base, "/health?access_token=secret");
    assert.equal(health.status, 200);
    assert.deepEqual(health.json, { ok: true, service: "tingji-server", version: "0.1.0" });
    assert.equal(health.headers["access-control-allow-origin"], "*");
    assert.equal(health.headers["access-control-allow-headers"], "Authorization, Content-Type");
    assert.equal(health.headers["access-control-allow-methods"], "GET, POST, PUT, OPTIONS");
    assert.match(health.headers["content-type"], /^application\/json/);

    const preflight = await api(base, "/api/v1/auth/login", { method: "OPTIONS" });
    assert.equal(preflight.status, 204);
    assert.equal(preflight.text, "");
    assert.equal(preflight.headers["access-control-allow-origin"], "*");
    assert.equal(preflight.headers["access-control-allow-headers"], "Authorization, Content-Type");
    assert.equal(preflight.headers["access-control-allow-methods"], "GET, POST, PUT, OPTIONS");
    assert.deepEqual(lines, ["GET /health 200", "OPTIONS /api/v1/auth/login 204"]);
  }, { log: (line) => lines.push(line) });
});

function assertSafeLogs(lines, secrets) {
  assert.ok(lines.length > 0);
  for (const line of lines) {
    assert.match(line, /^(OPTIONS|GET|POST|PUT) \/\S* \d{3}$/);
    assert.equal(line.includes("?"), false, line);
    for (const secret of secrets) {
      if (!secret) continue;
      assert.equal(line.includes(secret), false, line);
    }
  }
}

async function withServer(fn, options = {}) {
  const dataDir = await mkdtemp(join(tmpdir(), "tingji-server-"));
  let app;
  let server;
  try {
    app = createApp({
      dataDir,
      jwtSecret: options.jwtSecret ?? JWT_SECRET,
      log: options.log,
    });
    server = createServer(app.handle);
    server.keepAliveTimeout = 100;
    await new Promise((resolve, reject) => {
      const onError = (err) => {
        server.off("listening", onListening);
        reject(err);
      };
      const onListening = () => {
        server.off("error", onError);
        resolve();
      };
      server.once("error", onError);
      server.once("listening", onListening);
      server.listen(0, "127.0.0.1");
    });
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("监听失败");
    await fn(`http://127.0.0.1:${address.port}`, dataDir);
  } finally {
    if (server) {
      server.closeAllConnections?.();
      await new Promise((resolve) => server.close(() => resolve()));
    }
    if (app) {
      try {
        app.close();
      } catch {
        // 数据库已经关闭。
      }
    }
    await rm(dataDir, { recursive: true, force: true });
  }
}

function api(base, path, options = {}) {
  const method = options.method ?? "GET";
  const payload = encodeBody(options.body);
  const headers = { connection: "close", ...options.headers };
  if (options.token) headers.authorization = `Bearer ${options.token}`;
  if (payload !== null) {
    headers["content-length"] = String(payload.length);
    if (!hasHeader(headers, "content-type") && options.json !== false) {
      headers["content-type"] = "application/json; charset=utf-8";
    }
  }
  const url = new URL(path, base);
  return new Promise((resolve, reject) => {
    const req = httpRequest(
      {
        protocol: url.protocol,
        hostname: url.hostname,
        port: url.port,
        path: `${url.pathname}${url.search}`,
        method,
        headers,
        agent,
      },
      (res) => {
        const chunks = [];
        res.on("data", (chunk) => chunks.push(chunk));
        res.on("end", () => {
          const text = Buffer.concat(chunks).toString("utf8");
          let json = null;
          if (text.length > 0) {
            try {
              json = JSON.parse(text);
            } catch {
              json = null;
            }
          }
          resolve({ status: res.statusCode, json, text, headers: res.headers });
        });
      },
    );
    req.setTimeout(5000, () => req.destroy(new Error(`请求超时 ${method} ${path}`)));
    req.on("error", reject);
    if (payload !== null) req.end(payload);
    else req.end();
  });
}

function encodeBody(body) {
  if (body === undefined) return null;
  if (Buffer.isBuffer(body)) return body;
  if (typeof body === "string") return Buffer.from(body);
  return Buffer.from(JSON.stringify(body));
}

function hasHeader(headers, name) {
  const target = name.toLowerCase();
  return Object.keys(headers).some((key) => key.toLowerCase() === target);
}
