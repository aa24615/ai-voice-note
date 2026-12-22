"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { decryptSyncPayload, encryptSyncPayloadWithIv } = require("../lib/sync-crypto");
const { createDesktopApp } = require("../lib/service");
const { removeDir, startFakeServer, tempDir } = require("./helpers");

const PASSWORD = "password123";

function readSession(dir) {
  return JSON.parse(fs.readFileSync(path.join(dir, "session.json"), "utf8"));
}

test("login encrypts settings for upload and another directory can decrypt them", async () => {
  const server = await startFakeServer();
  const dirA = tempDir();
  const dirB = tempDir();
  try {
    const first = createDesktopApp(dirA);
    first.setServerUrl(server.baseUrl);
    const mismatch = await first.register({
      username: "Alice",
      password: PASSWORD,
      confirmPassword: "different1",
    });
    assert.equal(mismatch.ok, false);
    assert.equal(mismatch.message, "两次输入的密码不一致");
    assert.equal(server.users.length, 0);

    const registered = await first.register({
      username: "Alice",
      password: PASSWORD,
      confirmPassword: PASSWORD,
    });
    assert.equal(registered.ok, true);
    assert.equal(registered.username, "Alice");
    assert.equal(server.configs.size, 0);
    const session = readSession(dirA);
    assert.deepEqual(Object.keys(session).sort(), ["revision", "serverUrl", "token", "username"]);
    assert.equal(JSON.stringify(session).includes(PASSWORD), false);

    const saved = await first.saveSettings({
      openai: {
        baseUrl: "https://api.openai.com/v1",
        apiKey: "sk-test-key",
        model: "gpt-4o-mini",
        temperature: 0.3,
      },
    });
    assert.equal(saved.ok, true);
    assert.equal(saved.synced, true);
    const stored = server.configs.get(server.users[0].id);
    assert.equal(stored.revision, 1);
    assert.equal(stored.payload.includes("sk-test-key"), false);
    assert.equal(decryptSyncPayload("Alice", PASSWORD, stored.payload).openai.apiKey, "sk-test-key");

    const second = createDesktopApp(dirB);
    second.setServerUrl(server.baseUrl);
    const loggedIn = await second.login({ username: "alice", password: PASSWORD });
    assert.equal(loggedIn.ok, true);
    assert.equal(second.getSnapshot().username, "Alice");
    assert.equal(second.getSnapshot().settings.openai.apiKey, "sk-test-key");
    assert.equal(second.getSnapshot().revision, 1);

    const restarted = createDesktopApp(dirA);
    const needsPassword = await restarted.saveSettings({ openai: { apiKey: "sk-next" } });
    assert.equal(needsPassword.needPassword, true);
    assert.equal(needsPassword.savedLocal, true);
    const uploaded = await restarted.saveSettings({
      openai: { apiKey: "sk-next" },
      sttModel: "Xenova/whisper-tiny",
    }, PASSWORD);
    assert.equal(uploaded.ok, true);
    assert.equal(restarted.getSnapshot().sttModel, "Xenova/whisper-tiny");
    const uploadedPayload = server.configs.get(server.users[0].id).payload;
    assert.equal(decryptSyncPayload("Alice", PASSWORD, uploadedPayload).sttModel, undefined);
    const downloaded = await second.downloadConfig();
    assert.equal(downloaded.ok, true);
    assert.equal(downloaded.settings.openai.apiKey, "sk-next");

    server.tokens.clear();
    const expired = await restarted.downloadConfig();
    assert.equal(expired.ok, false);
    assert.equal(expired.message, "登录已失效");
    assert.equal(restarted.getSnapshot().loggedIn, false);
    assert.equal(restarted.getSnapshot().syncStatus, "登录已失效");
    assert.equal(readSession(dirA).token, "");

    const loggedOut = second.logout();
    assert.equal(loggedOut.syncStatus, "未登录");
    assert.equal(second.getSnapshot().username, "Alice");
    assert.equal(second.getSnapshot().settings.openai.apiKey, "sk-next");
    assert.equal((await second.uploadConfig()).message, "请先登录");
  } finally {
    await server.close();
    removeDir(dirA);
    removeDir(dirB);
  }
});

async function prepareConflict() {
  const server = await startFakeServer();
  const dirA = tempDir();
  const dirB = tempDir();
  const first = createDesktopApp(dirA);
  const second = createDesktopApp(dirB);
  first.setServerUrl(server.baseUrl);
  second.setServerUrl(server.baseUrl);
  await first.register({ username: "Alice", password: PASSWORD, confirmPassword: PASSWORD });
  await first.saveSettings({
    openai: { baseUrl: "https://api.openai.com/v1", apiKey: "sk-original", model: "gpt-4o-mini" },
  });
  await second.login({ username: "Alice", password: PASSWORD });
  await first.saveSettings({ openai: { apiKey: "sk-cloud" } });
  const conflict = await second.saveSettings({ openai: { apiKey: "sk-local" } });
  return { server, dirA, dirB, second, conflict };
}

test("a cloud payload that cannot be decrypted keeps the local settings", async () => {
  const server = await startFakeServer();
  const dir = tempDir();
  try {
    const app = createDesktopApp(dir);
    app.setServerUrl(server.baseUrl);
    await app.register({ username: "Alice", password: PASSWORD, confirmPassword: PASSWORD });
    await app.saveSettings({
      openai: { baseUrl: "https://api.openai.com/v1", apiKey: "sk-local", model: "gpt-4o-mini" },
    });
    const user = server.users[0];
    const current = server.configs.get(user.id);
    current.payload = encryptSyncPayloadWithIv(
      "Alice",
      "other-password",
      { openai: { apiKey: "sk-other" } },
      new Uint8Array(12)
    );
    const reopened = createDesktopApp(dir);
    const result = await reopened.downloadConfig(PASSWORD);
    assert.equal(result.ok, false);
    assert.equal(result.message, "云端配置无法用当前密码解密。本机设置已保留。");
    assert.equal(reopened.getSnapshot().loggedIn, true);
    assert.equal(reopened.getSnapshot().settings.openai.apiKey, "sk-local");
  } finally {
    await server.close();
    removeDir(dir);
  }
});

test("a revision conflict can keep the cloud settings", async () => {
  const { server, dirA, dirB, second, conflict } = await prepareConflict();
  try {
    assert.equal(conflict.conflict, true);
    assert.equal(conflict.message, "云端配置已更新");
    assert.equal(second.getSnapshot().settings.openai.apiKey, "sk-local");
    const resolved = await second.resolveConflict("remote");
    assert.equal(resolved.ok, true);
    assert.equal(second.getSnapshot().settings.openai.apiKey, "sk-cloud");
    assert.equal(second.getSnapshot().revision, server.configs.get(server.users[0].id).revision);
    assert.equal(second.getSnapshot().revision, 2);
  } finally {
    await server.close();
    removeDir(dirA);
    removeDir(dirB);
  }
});

test("a revision conflict can overwrite the cloud with this device", async () => {
  const { server, dirA, dirB, second, conflict } = await prepareConflict();
  try {
    assert.equal(conflict.conflict, true);
    const resolved = await second.resolveConflict("local");
    assert.equal(resolved.ok, true);
    const stored = server.configs.get(server.users[0].id);
    assert.equal(stored.revision, 3);
    assert.equal(decryptSyncPayload("Alice", PASSWORD, stored.payload).openai.apiKey, "sk-local");
    assert.equal(second.getSnapshot().revision, 3);
  } finally {
    await server.close();
    removeDir(dirA);
    removeDir(dirB);
  }
});

test("an encrypted sync round trip retains independent providers and default", async (t) => {
  const server = await startFakeServer();
  const a = tempDir();
  const b = tempDir();
  t.after(async () => { await server.close(); removeDir(a); removeDir(b); });
  const source = createDesktopApp(a);
  const target = createDesktopApp(b);
  source.setServerUrl(server.baseUrl);
  target.setServerUrl(server.baseUrl);
  const credentials = { username: "Alice", password: PASSWORD };
  await source.register({ ...credentials, confirmPassword: PASSWORD });
  const profiles = ["a", "b"].map((id) => ({
    profileId: id, profileName: id, apiKey: "private-" + id,
    baseUrl: "https://" + id + ".example/v1", model: "sample", additionalModels: ["other-" + id], temperature: 0.2,
  }));
  assert.ok((await source.saveSettings({ profiles })).synced);
  assert.ok(!JSON.stringify([...server.configs.values()]).includes("private-"));
  assert.ok((await target.login(credentials)).ok);
  assert.deepEqual(target.getSnapshot().profiles, profiles);
});
