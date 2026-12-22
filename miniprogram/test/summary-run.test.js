"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const { createMemoryIo } = require("../utils/memory-io.js");
const { blankNote, createNote, updateNote } = require("../utils/notes.js");
const { savePatch } = require("../utils/settings-store.js");
const { applySettings } = require("../utils/sync-payload.js");
const { runSummary, summarizeNote, summaryProgressText } = require("../utils/summary-run.js");

function readySettings(extra) {
  return applySettings(Object.assign({
    openai: {
      baseUrl: "https://example.com/v1/",
      apiKey: "sk-test-key-1234",
      model: "demo-model",
      organization: "org-1",
    },
  }, extra || {}), {});
}

test("single summary calls chat completions and hides the api key", async () => {
  const calls = [];
  const result = await runSummary({
    transcript: "今天讨论发布",
    settings: readySettings(),
    onProgress: (progress) => calls.push(summaryProgressText(progress)),
    postChat: async (request) => {
      calls.push(request);
      return {
        status: 200,
        body: JSON.stringify({ choices: [{ message: { content: "# 发布安排\n细节" } }] }),
      };
    },
  });
  assert.equal(result.ok, true);
  assert.equal(result.summary, "# 发布安排\n细节");
  assert.equal(result.model, "demo-model");
  const request = calls[1];
  assert.equal(calls[0], "正在总结");
  assert.equal(request.url, "https://example.com/v1/chat/completions");
  assert.equal(request.timeoutMs, 60000);
  assert.equal(request.headers.Authorization, "Bearer sk-test-key-1234");
  assert.equal(request.headers["Content-Type"], "application/json");
  assert.equal(request.headers["OpenAI-Organization"], "org-1");
  assert.equal(request.body.apiKey, undefined);
  assert.deepEqual(Object.keys(request.body).sort(), ["messages", "model", "temperature"]);
  assert.equal(request.body.messages[1].content, "今天讨论发布");
});

test("chunked summary follows the shared plan and stops on the first failure", async () => {
  const settings = readySettings();
  const progress = [];
  let calls = 0;
  const failed = await runSummary({
    transcript: "a".repeat(12001),
    settings,
    onProgress: (item) => progress.push(summaryProgressText(item)),
    postChat: async () => {
      calls += 1;
      if (calls === 2) {
        return { status: 500, body: JSON.stringify({ error: { message: "bad sk-test-key-1234" } }) };
      }
      return { status: 200, body: JSON.stringify({ choices: [{ message: { content: `段${calls}` } }] }) };
    },
  });
  assert.equal(failed.ok, false);
  assert.equal(calls, 2);
  assert.equal(failed.message.includes("sk-test-key-1234"), false);
  assert.match(failed.message, /总结失败（HTTP 500）/);
  assert.deepEqual(progress, ["正在总结 1/2", "正在总结 2/2"]);

  const merged = [];
  let index = 0;
  const ok = await runSummary({
    transcript: "a".repeat(12001),
    settings,
    onProgress: (item) => merged.push(summaryProgressText(item)),
    postChat: async (request) => {
      index += 1;
      const content = request.body.messages[1].content;
      if (index < 3) assert.match(content, new RegExp(`第 ${index}/2 段`));
      else assert.match(content, /合并成一份完整纪要/);
      return { status: 200, body: JSON.stringify({ choices: [{ message: { content: `总结${index}` } }] }) };
    },
  });
  assert.equal(ok.ok, true);
  assert.equal(ok.summary, "总结3");
  assert.deepEqual(merged, ["正在总结 1/2", "正在总结 2/2", "正在合并总结"]);
});

test("empty text and missing key do not call the chat API", async () => {
  let called = false;
  const postChat = async () => {
    called = true;
    throw new Error("不应请求");
  };
  const empty = await runSummary({
    transcript: "   ",
    settings: readySettings(),
    postChat,
  });
  assert.equal(empty.ok, false);
  assert.equal(empty.message, "没有可总结的文字");
  const missing = await runSummary({
    transcript: "有文字",
    settings: applySettings({ openai: { apiKey: "", baseUrl: "https://example.com/v1", model: "m" } }, {}),
    postChat,
  });
  assert.match(missing.message, /API Key/);
  assert.equal(called, false);
});

test("summarizeNote stores the title and keeps the transcript when chat fails", async () => {
  const io = createMemoryIo();
  await createNote(io, blankNote("n1", "2026-12-11T00:00:00.000Z", 1000));
  await updateNote(io, "n1", { summary: "旧总结", summaryStatus: "done" });
  await savePatch(io, "", {
    openai: {
      apiKey: "sk-test-key-1234",
      baseUrl: "http://127.0.0.1:9/v1",
      model: "demo-model",
    },
  });
  const failed = await summarizeNote({
    io,
    username: "",
    noteId: "n1",
    transcript: "保留这段转写",
    now: "2026-12-11T02:00:00.000Z",
    postChat: async () => ({
      status: 401,
      body: JSON.stringify({ error: { message: "bad sk-test-key-1234" } }),
    }),
  });
  assert.equal(failed.ok, false);
  assert.equal(failed.message.includes("sk-test-key-1234"), false);
  assert.equal(failed.note.transcript, "保留这段转写");
  assert.equal(failed.note.transcriptStatus, "done");
  assert.equal(failed.note.summary, "旧总结");
  assert.equal(failed.note.summaryStatus, "error");

  const ok = await summarizeNote({
    io,
    username: "",
    noteId: "n1",
    transcript: "今天讨论发布",
    now: "2026-12-11T03:00:00.000Z",
    postChat: async () => ({
      status: 200,
      body: JSON.stringify({ choices: [{ message: { content: "# 发布安排\n细节" } }] }),
    }),
  });
  assert.equal(ok.ok, true);
  assert.equal(ok.note.title, "发布安排");
  assert.equal(ok.note.summaryStatus, "done");
  assert.equal(ok.note.summaryModel, "demo-model");
  assert.equal(ok.note.summary.startsWith("# 发布安排"), true);
});

test("a one-time alternative selects the right model without falling back after failure", async () => {
  const io = createMemoryIo();
  await createNote(io, blankNote("n1", "2026-12-11T00:00:00.000Z", 1000));
  const profiles = ["east", "west"].map((id) => ({
    profileId: id, profileName: id, baseUrl: "https://" + id + ".example/v1", model: id, additionalModels: ["shared"], apiKey: "key-" + id,
  }));
  await savePatch(io, "Alice", { profiles });
  const calls = [];
  const args = {
    io, username: "Alice", noteId: "n1", transcript: "开会",
    postChat: async (request) => { calls.push(request); return { status: 503, body: {} }; },
  };
  assert.equal((await summarizeNote({ ...args, profileId: "west", model: "shared" })).ok, false);
  assert.equal(calls[0].url, "https://west.example/v1/chat/completions");
  assert.equal(calls[0].headers.Authorization, "Bearer key-west");
  assert.equal(calls[0].body.model, "shared");
  assert.equal((await summarizeNote({ ...args, profileId: "west", model: "east" })).ok, false);
  assert.equal((await summarizeNote({ ...args, profileId: "deleted" })).ok, false);
  assert.equal(calls.length, 1);
  await summarizeNote(args);
  assert.equal(calls[1].headers.Authorization, "Bearer key-east");
});
