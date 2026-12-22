"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const copy = require("../utils/copy.js");
const { createMemoryIo } = require("../utils/memory-io.js");
const { settingsPath } = require("../utils/paths.js");
const { loadSession, saveSession } = require("../utils/session.js");
const { adoptDeviceProfile, loadSettings, savePatch } = require("../utils/settings-store.js");
const { effectiveServerUrl, httpsWarning, normalizeServerInput, readOfficialServerUrl } = require("../utils/server-url.js");
const { saveSettings } = require("../utils/sync-actions.js");
const { confirmPassword, validatePassword, validateUsername } = require("../utils/account.js");
const { loadRecognitionManager } = require("../utils/plugin.js");

test("official URL is the packaged address", () => {
  assert.equal(readOfficialServerUrl(), "https://api.example.com");
  assert.equal(effectiveServerUrl(null), "https://api.example.com");
  assert.equal(effectiveServerUrl({ serverUrl: "" }), "https://api.example.com");
  assert.equal(effectiveServerUrl({ serverUrl: "http://127.0.0.1:8787/" }), "http://127.0.0.1:8787");
  const restored = normalizeServerInput("https://api.example.com/");
  assert.equal(restored.ok, true);
  assert.equal(restored.serverUrl, "");
  assert.equal(restored.effective, "https://api.example.com");
  assert.equal(normalizeServerInput("").serverUrl, "");
});

test("https warning matches the contract hosts", () => {
  assert.equal(httpsWarning("https://api.example.com"), "");
  assert.equal(httpsWarning("http://LOCALHOST:8787"), "");
  assert.equal(httpsWarning("http://127.0.0.1:8787"), "");
  assert.equal(httpsWarning("http://10.0.2.2:8787"), "");
  assert.equal(httpsWarning("http://192.168.1.8:8787"), copy.HTTPS_WARNING);
  assert.equal(httpsWarning("not a url"), "");
});

test("project config and WechatSI plugin", () => {
  const root = path.join(__dirname, "..");
  const project = JSON.parse(fs.readFileSync(path.join(root, "project.config.json"), "utf8"));
  assert.equal(project.appid, "touristappid");
  assert.equal(project.setting.urlCheck, false);
  assert.equal(project.libVersion, "3.7.0");
  const app = JSON.parse(fs.readFileSync(path.join(root, "app.json"), "utf8"));
  assert.equal(app.plugins.WechatSI.version, "0.3.5");
  assert.equal(app.plugins.WechatSI.provider, "wx069ba97219f66d99");
  assert.deepEqual(app.pages, [
    "pages/index/index",
    "pages/record/record",
    "pages/detail/detail",
    "pages/settings/settings",
    "pages/login/login",
    "pages/register/register",
  ]);
});

test("user facing sync copy", () => {
  assert.equal(copy.EMPTY_LIST, "还没有录音。点下面的按钮开始录音，音频只保存在这台设备。");
  assert.equal(copy.DELETE_CONFIRM, "删除后无法恢复，录音文件也会从本机移除。");
  assert.equal(copy.RETRANSCRIBE_CONFIRM, "重新转写会覆盖当前文字");
  assert.equal(copy.PLUGIN_HINT, "同声传译插件不可用时，可以在这里修改或粘贴文字，再生成总结。");
  assert.equal(copy.CONFLICT_TITLE, "云端配置已更新");
  assert.equal(copy.CONFLICT_BODY, "另一台设备刚刚同步过配置。");
  assert.equal(copy.CHOOSE_CLOUD, "使用云端");
  assert.equal(copy.CHOOSE_LOCAL, "用本机覆盖");
  assert.equal(copy.CLOUD_DECRYPT_KEEP, "云端配置无法用当前密码解密。本机设置已保留。");
  assert.equal(copy.NEED_LOGIN, "请先登录");
  assert.equal(copy.TOKEN_EXPIRED, "登录已失效");
  assert.match(copy.ABOUT, new RegExp(`版本 ${copy.VERSION.replaceAll(".", "\\.")}。`));
  assert.match(copy.ABOUT, /只在本机/);
  assert.match(copy.ABOUT, /配置同步是加密的/);
});

test("settings stay per username and keep unknown fields", async () => {
  const io = createMemoryIo();
  await io.writeTextAtomic(settingsPath("Alice"), JSON.stringify({
    version: 1,
    extra: { from: "android" },
    openai: {
      organization: "org-9",
      apiKey: "sk-alice",
      baseUrl: "https://api.openai.com/v1",
      model: "gpt-4o-mini",
      temperature: 0.3,
    },
    summary: { systemPrompt: "旧提示" },
  }));
  await io.writeTextAtomic(settingsPath("Bob"), JSON.stringify({
    version: 1,
    desktop: { model: "whisper" },
    openai: {
      apiKey: "sk-bob",
      baseUrl: "https://api.openai.com/v1",
      model: "gpt-4o-mini",
      temperature: 0.3,
    },
    summary: { systemPrompt: "bob" },
  }));
  await saveSession(io, { username: "Alice", token: "", serverUrl: "", revision: 0 });
  let requested = false;
  const saved = await saveSettings({
    io,
    request: async () => {
      requested = true;
      throw new Error("未登录不应上传");
    },
    password: "",
    serverInput: "http://192.168.1.8:8787",
    form: {
      baseUrl: "https://api.openai.com/v1",
      apiKey: "new-key",
      model: "gpt-4o-mini",
      temperature: "0.2",
      systemPrompt: "自定义提示词",
    },
  });
  assert.equal(requested, false);
  assert.equal(saved.ok, true);
  assert.equal(saved.uploaded, false);
  const raw = JSON.parse(await io.readText(settingsPath("Alice")));
  assert.equal(raw.extra.from, "android");
  assert.equal(raw.openai.organization, "org-9");
  assert.equal(raw.openai.apiKey, "new-key");
  assert.equal(raw.openai.temperature, 0.2);
  assert.equal(raw.summary.systemPrompt, "自定义提示词");
  const bob = await loadSettings(io, "Bob");
  assert.equal(bob.openai.apiKey, "sk-bob");
  assert.equal(bob.desktop.model, "whisper");
  const session = await loadSession(io);
  assert.equal(session.serverUrl, "http://192.168.1.8:8787");
  assert.equal(httpsWarning(effectiveServerUrl(session)), copy.HTTPS_WARNING);
});

test("device profile is adopted once and does not replace another account", async () => {
  const io = createMemoryIo();
  await savePatch(io, "", { openai: { apiKey: "sk-device" } });
  await savePatch(io, "Bob", { openai: { apiKey: "sk-bob" } });
  assert.equal(await adoptDeviceProfile(io, "Bob"), false);
  assert.equal((await loadSettings(io, "Bob")).openai.apiKey, "sk-bob");
  assert.equal(await io.exists(settingsPath("")), true);
  assert.equal(await adoptDeviceProfile(io, "Alice"), true);
  assert.equal((await loadSettings(io, "Alice")).openai.apiKey, "sk-device");
  assert.equal(await io.exists(settingsPath("")), false);
  assert.equal(settingsPath("听记用户"), `profiles/${encodeURIComponent("听记用户")}/settings.json`);
});

test("session file never stores the password", async () => {
  const io = createMemoryIo();
  await saveSession(io, {
    serverUrl: "http://127.0.0.1:8787/",
    token: "t",
    username: "Alice",
    revision: 2,
    password: "password123",
  });
  const data = JSON.parse(await io.readText("session.json"));
  assert.equal(data.password, undefined);
  assert.equal(data.token, "t");
  assert.equal(data.username, "Alice");
  assert.equal(data.serverUrl, "http://127.0.0.1:8787");
  assert.equal(data.revision, 2);
  assert.deepEqual(Object.keys(data).sort(), ["revision", "serverUrl", "token", "username"]);
});

test("invalid temperature and server URL are rejected before a request", async () => {
  const io = createMemoryIo();
  const result = await saveSettings({
    io,
    request: async () => {
      throw new Error("不应请求");
    },
    password: "password123",
    serverInput: "https://api.example.com",
    form: { temperature: "hot", baseUrl: "https://api.openai.com/v1", apiKey: "k", model: "m", systemPrompt: "p" },
  });
  assert.equal(result.ok, false);
  assert.match(result.message, /温度/);
  assert.equal(await io.exists(settingsPath("")), false);
  const badUrl = await saveSettings({
    io,
    request: async () => {
      throw new Error("不应请求");
    },
    serverInput: "ftp://example.com",
    form: { temperature: "0.3", baseUrl: "https://api.openai.com/v1", apiKey: "k", model: "m", systemPrompt: "p" },
  });
  assert.equal(badUrl.ok, false);
  assert.match(badUrl.message, /http/);
});

test("account rules", () => {
  assert.equal(validateUsername("  alice  ").username, "alice");
  assert.equal(validateUsername("ab").ok, false);
  assert.equal(validateUsername("a-b").ok, false);
  assert.equal(validatePassword("你好世界测试密码").ok, true);
  assert.equal(validatePassword("abc").ok, false);
  assert.equal(confirmPassword("password123", "password123 ").ok, false);
  assert.match(confirmPassword("password123", "password123 ").message, /不一致/);
});

test("plugin helper does not touch wx when the plugin API is missing", () => {
  assert.equal(loadRecognitionManager(), null);
});

test("settings page switches, saves and removes profiles without reusing a key", async (t) => {
  const app = { io: createMemoryIo(), globalData: {} };
  let page;
  global.getApp = () => app;
  global.Page = (spec) => { page = { ...spec, setData(data) { Object.assign(this.data, data); } }; };
  t.after(() => { delete global.getApp; delete global.Page; delete global.wx; });
  require("../pages/settings/settings.js");
  await page.reload();
  page.data.apiKey = "first-key";
  await page.addProfile();
  assert.equal(page.data.apiKey, "");
  Object.assign(page.data, { profileName: "备用", baseUrl: "https://second.example/v1", model: "model-b", apiKey: "second-key" });
  page.addModel();
  page.editModel({ currentTarget: { dataset: { index: 0 } }, detail: { value: "model-c" } });
  page.defaultModel({ currentTarget: { dataset: { index: 1 } } });
  page.addModel();
  page.removeModel({ currentTarget: { dataset: { index: 2 } } });
  assert.equal(page.data.profileRows[1].models, "model-c · model-b");
  assert.ok(!JSON.stringify(page.data.profileRows).includes("second-key"));
  page.selectProfile({ currentTarget: { dataset: { index: 0 } } });
  assert.deepEqual(page.data.modelRows, []);
  assert.equal(page.data.apiKey, "first-key");
  page.selectProfile({ currentTarget: { dataset: { index: 1 } } });
  page.makeDefault();
  await page.onSave();
  const saved = await loadSettings(app.io, "");
  assert.equal(saved.openai.apiKey, "second-key");
  assert.equal(saved.openai.model, "model-c");
  assert.deepEqual(saved.openai.additionalModels, ["model-b"]);
  assert.equal(saved.aiAlternatives[0].apiKey, "first-key");
  global.wx = { showModal: (options) => options.success({ confirm: true }) };
  page.removeProfile();
  delete global.wx;
  await page.onSave();
  const after = await loadSettings(app.io, "");
  assert.equal(after.openai.apiKey, "first-key");
  assert.deepEqual(after.aiAlternatives, []);
});
