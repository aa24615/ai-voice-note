"use strict";

const { summaryTitle } = require("./format.js");
const { saveTranscript, updateNote } = require("./notes.js");
const { loadSettings } = require("./settings-store.js");
const { validateSettings, settingsForProfile } = require("./sync-payload.js");
const {
  buildChatRequest,
  buildMergeMessages,
  chatCompletionsUrl,
  extractChatContent,
  optionalOrganizationHeader,
  parseChatError,
  planSummary,
} = require("./summary.js");

function summaryProgressText(progress) {
  if (!progress) return "正在总结";
  if (progress.merging) return "正在合并总结";
  if (progress.total > 1) return `正在总结 ${progress.index}/${progress.total}`;
  return "正在总结";
}

function responseText(body) {
  if (typeof body === "string") return body;
  if (body == null) return "";
  return JSON.stringify(body);
}

async function runSummary(args) {
  const settings = args.settings;
  const check = validateSettings(settings);
  if (!check.ok) return { ok: false, message: check.message };
  let plan;
  try {
    plan = planSummary(args.transcript, settings.summary.systemPrompt);
  } catch (err) {
    return { ok: false, message: err && err.message ? err.message : "没有可总结的文字" };
  }
  let url;
  try {
    url = chatCompletionsUrl(settings.openai.baseUrl);
  } catch (err) {
    return { ok: false, message: err.message };
  }
  const headers = Object.assign({
    Authorization: `Bearer ${settings.openai.apiKey}`,
    "Content-Type": "application/json",
  }, optionalOrganizationHeader(settings.openai));
  const secrets = [settings.openai.apiKey];

  async function send(messages, progress) {
    if (args.onProgress) args.onProgress(progress);
    let res;
    try {
      res = await args.postChat({
        url,
        headers,
        body: buildChatRequest(messages, settings.openai),
        timeoutMs: 60000,
      });
    } catch (err) {
      throw new Error(err && err.message ? err.message : "无法连接总结接口");
    }
    const status = res && typeof res.status === "number" ? res.status : 0;
    const raw = responseText(res && res.body);
    if (status < 200 || status >= 300) {
      throw new Error(parseChatError(status, raw, secrets));
    }
    let data = res ? res.body : null;
    if (typeof data === "string") {
      try {
        data = JSON.parse(data);
      } catch (err) {
        throw new Error("模型没有返回总结内容");
      }
    }
    return extractChatContent(data);
  }

  try {
    if (plan.mode === "single") {
      const summary = await send(plan.calls[0], { index: 1, total: 1, merging: false });
      return { ok: true, summary, model: settings.openai.model };
    }
    const total = plan.calls.length;
    const parts = [];
    for (let i = 0; i < total; i += 1) {
      parts.push(await send(plan.calls[i], { index: i + 1, total, merging: false }));
    }
    const summary = await send(buildMergeMessages(parts, settings.summary.systemPrompt), {
      index: total,
      total,
      merging: true,
    });
    return { ok: true, summary, model: settings.openai.model };
  } catch (err) {
    return { ok: false, message: err && err.message ? err.message : "总结失败" };
  }
}

function stamp(now) {
  return typeof now === "string" && now ? now : new Date().toISOString();
}

async function summarizeNote(args) {
  const saved = await saveTranscript(args.io, args.noteId, args.transcript, args.now);
  if (!saved) return { ok: false, message: "找不到这条录音" };
  const settings = settingsForProfile(await loadSettings(args.io, args.username), args.profileId, args.model);
  if (!settings) return { ok: false, message: "接口或模型已变更，请重新选择", note: saved };
  const check = validateSettings(settings);
  if (!check.ok) return { ok: false, message: check.message, note: saved };
  try {
    planSummary(saved.transcript, settings.summary.systemPrompt);
  } catch (err) {
    return { ok: false, message: err.message || "没有可总结的文字", note: saved };
  }
  await updateNote(args.io, args.noteId, {
    summaryStatus: "running",
    summaryError: "",
    updatedAt: stamp(args.now),
  });
  const result = await runSummary({
    transcript: saved.transcript,
    settings,
    postChat: args.postChat,
    onProgress: args.onProgress,
  });
  if (!result.ok) {
    const note = await updateNote(args.io, args.noteId, {
      summaryStatus: "error",
      summaryError: result.message,
      updatedAt: stamp(args.now),
    });
    return { ok: false, message: result.message, note };
  }
  const note = await updateNote(args.io, args.noteId, (current) => ({
    summary: result.summary,
    summaryStatus: "done",
    summaryError: "",
    summaryModel: result.model,
    title: current.titleEdited ? current.title : summaryTitle(result.summary, current.createdAt),
    updatedAt: stamp(args.now),
  }));
  return { ok: true, note, message: "" };
}

module.exports = {
  runSummary,
  summarizeNote,
  summaryProgressText,
};
