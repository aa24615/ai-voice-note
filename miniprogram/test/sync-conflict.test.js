"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const syncCrypto = require("../utils/sync-crypto.js");
const copy = require("../utils/copy.js");
const { createMemoryIo } = require("../utils/memory-io.js");
const { settingsPath } = require("../utils/paths.js");
const { loadSession, saveSession } = require("../utils/session.js");
const { loadSettings, savePatch } = require("../utils/settings-store.js");
const { planConflictChoice, planLoginSync } = require("../utils/sync-plan.js");
const { applySettings } = require("../utils/sync-payload.js");
const {
  applyConflictChoice,
  downloadCurrent,
  loginAndSync,
  logout,
  registerAndSync,
  saveSettings,
} = require("../utils/sync-actions.js");
const { blankNote, createNote, getNote } = require("../utils/notes.js");

const iv = Uint8Array.from({ length: 12 }, (_, index) => index + 1);
let cloudPayload = "";

test.before(() => {
  cloudPayload = syncCrypto.encryptSyncPayloadWithIv("Alice", "password123", {
    openai: { apiKey: "sk-cloud-key-abcdef" },
    extra: { from: "android" },
  }, iv);
});

function createFakeServer() {
  let config = null;
  const calls = [];
  async function request(options) {
    calls.push(options);
    const path = String(options.url).replace(/^https?:\/\/[^/]+/, "");
    const method = options.method;
    if (method === "POST" && (path === "/api/v1/auth/login" || path === "/api/v1/auth/register")) {
      const json = JSON.parse(options.body);
      assert.equal(options.headers["Content-Type"], "application/json");
      assert.equal(json.confirm, undefined);
      if (json.password !== "password123") {
        return {
          status: 401,
          body: JSON.stringify({ error: { code: "INVALID_CREDENTIALS", message: "账号或密码不正确" } }),
        };
      }
      return {
        status: method === "POST" && path.endsWith("register") ? 201 : 200,
        body: JSON.stringify({
          user: { id: "1", username: "Alice", createdAt: "2026-12-11T00:00:00.000Z" },
          token: "token-1",
        }),
      };
    }
    if ((options.headers || {}).Authorization !== "Bearer token-1") {
      return {
        status: 401,
        body: JSON.stringify({ error: { code: "UNAUTHORIZED", message: "登录已失效" } }),
      };
    }
    if (method === "GET" && path === "/api/v1/sync/config") {
      if (!config) {
        return { status: 200, body: JSON.stringify({ revision: 0, payload: null, updatedAt: null }) };
      }
      return { status: 200, body: JSON.stringify(config) };
    }
    if (method === "PUT" && path === "/api/v1/sync/config") {
      const json = JSON.parse(options.body);
      assert.equal(json.password, undefined);
      assert.equal(String(options.body).includes("sk-local-visible-key-0123456789"), false);
      if (!config) {
        if (json.revision !== 0) {
          return {
            status: 409,
            body: JSON.stringify({
              error: { code: "REVISION_CONFLICT", message: "云端配置已更新" },
              config: { revision: 0, payload: null, updatedAt: null },
            }),
          };
        }
        config = { revision: 1, payload: json.payload, updatedAt: "2026-12-11T00:00:00.000Z" };
        return { status: 200, body: JSON.stringify(config) };
      }
      if (json.revision !== config.revision) {
        return {
          status: 409,
          body: JSON.stringify({
            error: { code: "REVISION_CONFLICT", message: "云端配置已更新" },
            config,
          }),
        };
      }
      config = { revision: config.revision + 1, payload: json.payload, updatedAt: "2026-12-11T00:01:00.000Z" };
      return { status: 200, body: JSON.stringify(config) };
    }
    return { status: 404, body: JSON.stringify({ error: { code: "NOT_FOUND", message: "路径不存在" } }) };
  }
  return {
    request,
    calls,
    setConfig(value) {
      config = value;
    },
    getConfig() {
      return config;
    },
  };
}

test("empty cloud config is stored locally and not uploaded", async () => {
  const io = createMemoryIo();
  const server = createFakeServer();
  const result = await loginAndSync({
    io,
    request: server.request,
    username: "alice",
    password: "password123",
    serverInput: "http://127.0.0.1:8787/",
  });
  assert.equal(result.ok, true);
  assert.equal(result.uploaded, false);
  assert.equal(result.session.username, "Alice");
  assert.equal(result.session.token, "token-1");
  assert.equal(result.syncStatus, copy.SYNC_OK);
  assert.equal(server.calls.filter((call) => call.method === "PUT").length, 0);
  assert.equal((await loadSettings(io, "Alice")).openai.apiKey, "");
  const sessionText = await io.readText("session.json");
  assert.equal(sessionText.includes("password123"), false);
});

test("existing local config uploads with revision 0 and the server username", async () => {
  const io = createMemoryIo();
  const server = createFakeServer();
  await savePatch(io, "", { openai: { apiKey: "sk-local-visible-key-0123456789" } });
  const result = await loginAndSync({
    io,
    request: server.request,
    username: "alice",
    password: "password123",
    serverInput: "http://127.0.0.1:8787",
  });
  assert.equal(result.ok, true);
  assert.equal(result.uploaded, true);
  assert.equal(result.session.revision, 1);
  assert.equal(result.session.username, "Alice");
  assert.equal(await io.exists(settingsPath("")), false);
  const put = server.calls.find((call) => call.method === "PUT");
  const body = JSON.parse(put.body);
  assert.equal(body.revision, 0);
  assert.equal(put.headers.Authorization, "Bearer token-1");
  const decrypted = syncCrypto.decryptSyncPayload("Alice", "password123", body.payload);
  assert.equal(decrypted.openai.apiKey, "sk-local-visible-key-0123456789");
  assert.throws(() => syncCrypto.decryptSyncPayload("alice", "password123", body.payload), /配置无法解密/);
});

test("cloud payload overwrites local settings", async () => {
  const io = createMemoryIo();
  const server = createFakeServer();
  server.setConfig({
    revision: 4,
    payload: cloudPayload,
    updatedAt: "2026-12-11T00:00:00.000Z",
  });
  await savePatch(io, "Alice", { openai: { apiKey: "sk-local-key" } });
  const result = await loginAndSync({
    io,
    request: server.request,
    username: "Alice",
    password: "password123",
    serverInput: "https://api.example.com",
  });
  assert.equal(result.ok, true);
  assert.equal(result.uploaded, false);
  assert.equal(result.session.revision, 4);
  assert.equal(server.calls.filter((call) => call.method === "PUT").length, 0);
  const settings = await loadSettings(io, "Alice");
  assert.equal(settings.openai.apiKey, "sk-cloud-key-abcdef");
  assert.equal(settings.extra.from, "android");
});

test("decrypt failure keeps local settings", () => {
  const plan = planLoginSync({
    remotePayload: cloudPayload,
    remoteRevision: 4,
    username: "Alice",
    password: "password123x",
    hasLocal: true,
    localSettings: applySettings({ openai: { apiKey: "sk-local-key" } }, {}),
  });
  assert.equal(plan.ok, false);
  assert.equal(plan.type, "keep-local");
  assert.equal(plan.message, copy.CLOUD_DECRYPT_KEEP);
  const empty = planLoginSync({
    remotePayload: null,
    remoteRevision: 0,
    username: "Alice",
    password: "password123",
    hasLocal: false,
    localSettings: null,
  });
  assert.equal(empty.type, "keep-empty");
  const upload = planLoginSync({
    remotePayload: null,
    remoteRevision: 0,
    username: "Alice",
    password: "password123",
    hasLocal: true,
    localSettings: { openai: { apiKey: "sk-local-key" } },
  });
  assert.equal(upload.type, "upload");
  assert.equal(upload.revision, 0);
});

test("conflict choice keeps cloud or uploads local with the cloud revision", async () => {
  const localPlan = planConflictChoice({
    choice: "local",
    config: { revision: 4, payload: cloudPayload, updatedAt: "t" },
    username: "Alice",
    password: "password123",
    localSettings: { openai: { apiKey: "sk-local-key" } },
  });
  assert.equal(localPlan.type, "upload");
  assert.equal(localPlan.revision, 4);

  const cloudIo = createMemoryIo();
  await saveSession(cloudIo, { token: "token-1", username: "Alice", revision: 1, serverUrl: "" });
  await savePatch(cloudIo, "Alice", { openai: { apiKey: "sk-local-key" } });
  const cloud = await applyConflictChoice({
    io: cloudIo,
    request: async () => {
      throw new Error("使用云端时不应上传");
    },
    password: "password123",
    serverInput: "https://api.example.com",
    choice: "cloud",
    config: { revision: 4, payload: cloudPayload, updatedAt: "2026-12-11T00:00:00.000Z" },
  });
  assert.equal(cloud.ok, true);
  assert.equal(cloud.session.revision, 4);
  assert.equal((await loadSettings(cloudIo, "Alice")).openai.apiKey, "sk-cloud-key-abcdef");
  assert.equal((await loadSettings(cloudIo, "Alice")).extra.from, "android");

  const localIo = createMemoryIo();
  await saveSession(localIo, { token: "token-1", username: "Alice", revision: 1, serverUrl: "" });
  await savePatch(localIo, "Alice", { openai: { apiKey: "sk-local-key" } });
  let putRevision = null;
  const local = await applyConflictChoice({
    io: localIo,
    request: async (options) => {
      putRevision = JSON.parse(options.body).revision;
      return {
        status: 200,
        body: JSON.stringify({ revision: 5, payload: JSON.parse(options.body).payload, updatedAt: "t" }),
      };
    },
    password: "password123",
    serverInput: "https://api.example.com",
    choice: "local",
    config: { revision: 4, payload: cloudPayload, updatedAt: "t" },
  });
  assert.equal(putRevision, 4);
  assert.equal(local.session.revision, 5);
  assert.equal((await loadSettings(localIo, "Alice")).openai.apiKey, "sk-local-key");
});

test("saving while logged in writes local settings before upload", async () => {
  const io = createMemoryIo();
  await saveSession(io, { token: "token-1", username: "Alice", revision: 2, serverUrl: "" });
  await savePatch(io, "Alice", { openai: { apiKey: "old-key" } });
  let sawNewKey = false;
  const result = await saveSettings({
    io,
    password: "password123",
    serverInput: "https://api.example.com",
    form: {
      baseUrl: "https://api.openai.com/v1",
      apiKey: "sk-new-key-before-upload",
      model: "gpt-4o-mini",
      temperature: "0.3",
      systemPrompt: "保持这段提示词",
    },
    request: async () => {
      const text = await io.readText(settingsPath("Alice"));
      sawNewKey = text.includes("sk-new-key-before-upload");
      return { status: 200, body: JSON.stringify({ revision: 3, payload: "ciphertext", updatedAt: "t" }) };
    },
  });
  assert.equal(sawNewKey, true);
  assert.equal(result.localSaved, true);
  assert.equal(result.uploaded, true);
  assert.equal(result.session.revision, 3);
});

test("stale revision returns the cloud config for an explicit choice", async () => {
  const io = createMemoryIo();
  await saveSession(io, { token: "token-1", username: "Alice", revision: 1, serverUrl: "" });
  const result = await saveSettings({
    io,
    password: "password123",
    serverInput: "https://api.example.com",
    form: {
      baseUrl: "https://api.openai.com/v1",
      apiKey: "sk-conflict-key",
      model: "gpt-4o-mini",
      temperature: "0.3",
      systemPrompt: "提示",
    },
    request: async () => ({
      status: 409,
      body: JSON.stringify({
        error: { code: "REVISION_CONFLICT", message: "云端配置已更新" },
        config: { revision: 4, payload: cloudPayload, updatedAt: "2026-12-11T00:00:00.000Z" },
      }),
    }),
  });
  assert.equal(result.conflict.revision, 4);
  assert.equal(result.conflict.payload, cloudPayload);
  assert.equal(result.session.revision, 1);
  assert.equal((await loadSettings(io, "Alice")).openai.apiKey, "sk-conflict-key");
});

test("401 clears only the token", async () => {
  const io = createMemoryIo();
  await saveSession(io, { serverUrl: "http://127.0.0.1:8787", token: "old", username: "Alice", revision: 3 });
  await savePatch(io, "Alice", { openai: { apiKey: "sk-keep" } });
  await createNote(io, blankNote("n1", "2026-12-11T00:00:00.000Z", 1000));
  const result = await downloadCurrent({
    io,
    password: "password123",
    serverInput: "http://127.0.0.1:8787",
    request: async () => ({
      status: 401,
      body: JSON.stringify({ error: { code: "UNAUTHORIZED", message: "登录已失效" } }),
    }),
  });
  assert.equal(result.unauthorized, true);
  assert.equal(result.syncStatus, copy.TOKEN_EXPIRED);
  const session = await loadSession(io);
  assert.equal(session.token, "");
  assert.equal(session.username, "Alice");
  assert.equal(session.serverUrl, "http://127.0.0.1:8787");
  assert.equal(session.revision, 3);
  assert.equal((await loadSettings(io, "Alice")).openai.apiKey, "sk-keep");
  assert.equal((await getNote(io, "n1")).id, "n1");
});

test("logout keeps server, username, settings, and notes", async () => {
  const io = createMemoryIo();
  await saveSession(io, { serverUrl: "http://127.0.0.1:8787", token: "token-1", username: "Alice", revision: 2 });
  await savePatch(io, "Alice", { openai: { apiKey: "sk-keep" } });
  const result = await logout(io);
  assert.equal(result.session.token, "");
  assert.equal(result.session.username, "Alice");
  assert.equal(result.syncStatus, copy.LOGGED_OUT);
  assert.equal((await loadSettings(io, "Alice")).openai.apiKey, "sk-keep");
});

test("register checks the confirm password before any request", async () => {
  const io = createMemoryIo();
  let called = false;
  const result = await registerAndSync({
    io,
    request: async () => {
      called = true;
      throw new Error("不应请求");
    },
    username: "alice",
    password: "password123",
    confirm: "password321",
    serverInput: "http://127.0.0.1:8787",
  });
  assert.equal(called, false);
  assert.match(result.message, /不一致/);
});

test("upload asks for login when there is no token", async () => {
  const io = createMemoryIo();
  const { uploadCurrent } = require("../utils/sync-actions.js");
  const result = await uploadCurrent({
    io,
    request: async () => {
      throw new Error("不应请求");
    },
    password: "password123",
    serverInput: "https://api.example.com",
  });
  assert.equal(result.needLogin, true);
  assert.equal(result.message, copy.NEED_LOGIN);
});
