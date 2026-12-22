"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const { createDesktopApp } = require("../lib/service");
const { removeDir, startChatServer, tempDir } = require("./helpers");

async function noteWithText(app, text) {
  const created = app.saveRecording({ pcm: Buffer.alloc(64), durationMs: 1000 });
  app.saveTranscript(created.note.id, text);
  return created.note.id;
}

test("a fake chat endpoint writes the summary and title", async () => {
  const chat = await startChatServer(() => ({
    status: 200,
    body: { choices: [{ message: { content: "# 项目周会\n纪要正文" } }] },
  }));
  const dir = tempDir();
  try {
    const app = createDesktopApp(dir);
    const saved = await app.saveSettings({
      openai: {
        baseUrl: chat.baseUrl,
        apiKey: "sk-test-key",
        model: "gpt-test",
        temperature: 0.3,
      },
    });
    assert.equal(saved.ok, true);
    const id = await noteWithText(app, "今天下午三点开会");
    const progress = [];
    const result = await app.summarizeNote(id, { onProgress: (text) => progress.push(text) });
    assert.equal(result.ok, true);
    assert.equal(result.note.summary, "# 项目周会\n纪要正文");
    assert.equal(result.note.title, "项目周会");
    assert.equal(result.note.summaryStatus, "done");
    assert.equal(result.note.summaryModel, "gpt-test");
    assert.equal(result.note.transcript, "今天下午三点开会");
    assert.deepEqual(progress, ["正在总结"]);
    const request = chat.requests[0];
    assert.equal(request.method, "POST");
    assert.equal(request.url, "/v1/chat/completions");
    assert.equal(request.headers.authorization, "Bearer sk-test-key");
    assert.equal(request.body.model, "gpt-test");
    assert.equal(request.body.temperature, 0.3);
    assert.equal(request.body.messages[1].content, "今天下午三点开会");
    assert.equal(request.raw.includes("password123"), false);
  } finally {
    await chat.close();
    removeDir(dir);
  }
});

test("chat failures stay on the note and redact the API key", async () => {
  const chat = await startChatServer(() => ({
    status: 401,
    body: { error: { message: "bad sk-test-key" } },
  }));
  const dir = tempDir();
  try {
    const app = createDesktopApp(dir);
    await app.saveSettings({
      openai: { baseUrl: chat.baseUrl, apiKey: "sk-test-key", model: "gpt-test" },
    });
    const id = await noteWithText(app, "今天下午三点开会");
    const result = await app.summarizeNote(id);
    assert.equal(result.ok, false);
    assert.equal(result.message, "总结失败（HTTP 401）：bad ***");
    assert.equal(result.note.summaryStatus, "error");
    assert.equal(result.note.transcript, "今天下午三点开会");
    assert.equal(chat.requests.length, 1);
  } finally {
    await chat.close();
    removeDir(dir);
  }
});

test("missing API settings do not call the chat server", async () => {
  const chat = await startChatServer(() => ({ status: 200, body: {} }));
  const dir = tempDir();
  try {
    const app = createDesktopApp(dir);
    const id = await noteWithText(app, "有文字但没有钥匙");
    const result = await app.summarizeNote(id);
    assert.equal(result.ok, false);
    assert.equal(result.message, "请填写 API Key");
    assert.equal(result.note.summaryStatus, "error");
    assert.equal(chat.requests.length, 0);
  } finally {
    await chat.close();
    removeDir(dir);
  }
});

test("selected provider handles every chunk and merge with its own credentials", async (t) => {
  const reply = () => ({ body: { choices: [{ message: { content: "# 纪要" } }] } });
  const first = await startChatServer(reply);
  const second = await startChatServer(reply);
  const dir = tempDir();
  t.after(async () => { await first.close(); await second.close(); removeDir(dir); });
  const app = createDesktopApp(dir);
  await app.saveSettings({ openai: { baseUrl: first.baseUrl, model: "one", apiKey: "key-A", organization: "only-A" } });
  const legacy = app.getSnapshot().profiles[0];
  assert.equal(legacy.profileId, "legacy");
  const other = {
    profileId: "second", profileName: "内网", baseUrl: second.baseUrl, apiKey: "key-B", model: "two", additionalModels: ["one", "large"], temperature: "0.6",
  };
  assert.ok((await app.saveSettings({ profiles: [legacy, other] })).ok);
  const reloaded = createDesktopApp(dir);
  assert.equal(reloaded.summaryProfiles().length, 4);
  assert.equal(reloaded.summaryProfiles()[2].label, "内网 · one");
  assert.ok(!JSON.stringify(reloaded.summaryProfiles()).includes("key-"));
  const id = await noteWithText(reloaded, "会".repeat(12001));
  const result = await reloaded.summarizeNote(id, { profileId: "second", model: "one" });
  assert.ok(result.ok);
  assert.equal(result.note.summaryModel, "one");
  assert.equal(first.requests.length, 0);
  assert.equal(second.requests.length, 3);
  for (const req of second.requests) {
    assert.equal(req.headers.authorization, "Bearer key-B");
    assert.equal(req.headers["openai-organization"], undefined);
    assert.equal(req.body.model, "one");
    assert.equal(req.body.temperature, 0.6);
    assert.equal(req.raw.includes("key-A"), false);
  }
  assert.equal(reloaded.getSnapshot().settings.openai.apiKey, "key-A");
  assert.equal(reloaded.getSnapshot().profiles[1].model, "two");
  assert.ok((await reloaded.saveSettings({ profiles: [{ ...other, additionalModels: [] }, legacy] })).ok);
  assert.equal((await reloaded.summarizeNote(id, { profileId: "second", model: "one" })).ok, false);
  assert.equal(second.requests.length, 3);
  assert.equal(reloaded.getSnapshot().settings.openai.organization, undefined);
  assert.equal(reloaded.getSnapshot().settings.openai.apiKey, "key-B");
  assert.ok((await reloaded.saveSettings({ profiles: [legacy] })).ok);
  assert.equal((await reloaded.summarizeNote(id, { profileId: "second" })).ok, false);
  assert.equal(first.requests.length, 0);
  assert.equal(second.requests.length, 3);
  assert.equal(reloaded.getSnapshot().profiles.length, 1);
  assert.ok((await reloaded.summarizeNote(id)).ok);
  assert.equal(first.requests[0].headers.authorization, "Bearer key-A");
  assert.equal(first.requests[0].headers["openai-organization"], "only-A");
});

test("invalid edits do not replace a saved profile", async (t) => {
  const dir = tempDir();
  t.after(() => removeDir(dir));
  const app = createDesktopApp(dir);
  const previous = app.getSnapshot().profiles;
  const item = previous[0];
  for (const profiles of [[], [item, item], [{ ...item, baseUrl: "" }], [{ ...item, temperature: "abc" }]]) {
    assert.equal((await app.saveSettings({ profiles })).ok, false);
    assert.deepEqual(app.getSnapshot().profiles, previous);
  }
});
