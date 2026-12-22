"use strict";

const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const crypto = require("node:crypto");

function tempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "tingji-desktop-"));
}

function removeDir(dir) {
  fs.rmSync(dir, { recursive: true, force: true });
}

function readBody(request) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    request.on("data", (chunk) => chunks.push(chunk));
    request.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    request.on("error", reject);
  });
}

function listen(server) {
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve(server.address().port));
  });
}

function closeServer(server) {
  return new Promise((resolve) => server.close(() => resolve()));
}

async function startFakeServer() {
  const users = [];
  const configs = new Map();
  const tokens = new Map();
  const server = http.createServer(async (request, response) => {
    const url = new URL(request.url, "http://127.0.0.1");
    let body = null;
    if (request.method === "POST" || request.method === "PUT") {
      const raw = await readBody(request);
      body = raw ? JSON.parse(raw) : {};
    }
    const send = (status, data) => {
      response.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
      response.end(JSON.stringify(data));
    };
    if (request.method === "POST" && url.pathname === "/api/v1/auth/register") {
      const username = String(body.username || "").trim();
      const password = String(body.password || "");
      if (users.some((user) => user.username.toLowerCase() === username.toLowerCase())) {
        send(409, { error: { code: "USERNAME_TAKEN", message: "用户名已存在" } });
        return;
      }
      const user = {
        id: crypto.randomUUID(),
        username,
        password,
        createdAt: new Date().toISOString(),
      };
      users.push(user);
      const token = `token-${user.id}`;
      tokens.set(token, user.id);
      send(201, { user: { id: user.id, username: user.username, createdAt: user.createdAt }, token });
      return;
    }
    if (request.method === "POST" && url.pathname === "/api/v1/auth/login") {
      const username = String(body.username || "").trim();
      const password = String(body.password || "");
      const user = users.find((item) => item.username.toLowerCase() === username.toLowerCase());
      if (!user || user.password !== password) {
        send(401, { error: { code: "INVALID_CREDENTIALS", message: "账号或密码不正确" } });
        return;
      }
      const token = `token-${user.id}-${tokens.size}`;
      tokens.set(token, user.id);
      send(200, { user: { id: user.id, username: user.username, createdAt: user.createdAt }, token });
      return;
    }
    const header = request.headers.authorization || "";
    const token = header.startsWith("Bearer ") ? header.slice("Bearer ".length) : "";
    const user = users.find((item) => item.id === tokens.get(token));
    if (!user) {
      send(401, { error: { code: "UNAUTHORIZED", message: "登录已失效" } });
      return;
    }
    if (request.method === "GET" && url.pathname === "/api/v1/sync/config") {
      const config = configs.get(user.id);
      send(200, config || { revision: 0, payload: null, updatedAt: null });
      return;
    }
    if (request.method === "PUT" && url.pathname === "/api/v1/sync/config") {
      const revision = body.revision;
      const current = configs.get(user.id);
      if (!current) {
        if (revision !== 0) {
          send(409, {
            error: { code: "REVISION_CONFLICT", message: "云端配置已更新" },
            config: { revision: 0, payload: null, updatedAt: null },
          });
          return;
        }
        const next = { revision: 1, payload: body.payload, updatedAt: new Date().toISOString() };
        configs.set(user.id, next);
        send(200, next);
        return;
      }
      if (current.revision !== revision) {
        send(409, {
          error: { code: "REVISION_CONFLICT", message: "云端配置已更新" },
          config: current,
        });
        return;
      }
      const next = { revision: current.revision + 1, payload: body.payload, updatedAt: new Date().toISOString() };
      configs.set(user.id, next);
      send(200, next);
      return;
    }
    send(404, { error: { code: "NOT_FOUND", message: "路径不存在" } });
  });
  const port = await listen(server);
  return {
    baseUrl: `http://127.0.0.1:${port}`,
    users,
    configs,
    tokens,
    close: () => closeServer(server),
  };
}

async function startChatServer(handler) {
  const requests = [];
  const server = http.createServer(async (request, response) => {
    const raw = await readBody(request);
    const body = raw ? JSON.parse(raw) : null;
    requests.push({
      url: request.url,
      method: request.method,
      headers: request.headers,
      body,
      raw,
    });
    const result = handler({ url: request.url, method: request.method, headers: request.headers, body, raw });
    response.writeHead(result.status || 200, { "Content-Type": "application/json; charset=utf-8" });
    response.end(JSON.stringify(result.body ?? {}));
  });
  const port = await listen(server);
  return {
    baseUrl: `http://127.0.0.1:${port}/v1`,
    requests,
    close: () => closeServer(server),
  };
}

module.exports = {
  closeServer,
  removeDir,
  startChatServer,
  startFakeServer,
  tempDir,
};
