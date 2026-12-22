"use strict";

const {
  buildChatRequest,
  buildMergeMessages,
  chatCompletionsUrl,
  extractChatContent,
  optionalOrganizationHeader,
  parseChatError,
  planSummary,
} = require("./summary");
const { validateSettings } = require("./sync-payload");

const CHAT_TIMEOUT_MS = 60_000;

async function postChat(url, settings, messages, fetchImpl) {
  const openai = settings.openai;
  const headers = {
    Authorization: `Bearer ${openai.apiKey}`,
    "Content-Type": "application/json",
    Accept: "application/json",
    ...optionalOrganizationHeader(openai),
  };
  const fetchFn = fetchImpl || globalThis.fetch;
  let response;
  try {
    response = await fetchFn(url, {
      method: "POST",
      headers,
      body: JSON.stringify(buildChatRequest(messages, openai)),
      signal: AbortSignal.timeout(CHAT_TIMEOUT_MS),
    });
  } catch (error) {
    if (error && (error.name === "TimeoutError" || error.name === "AbortError")) {
      throw new Error("总结超时");
    }
    throw new Error("无法连接总结接口");
  }
  const bodyText = await response.text();
  if (!response.ok) {
    throw new Error(parseChatError(response.status, bodyText, [openai.apiKey]));
  }
  let data;
  try {
    data = JSON.parse(bodyText);
  } catch {
    throw new Error(parseChatError(response.status, bodyText, [openai.apiKey]));
  }
  return extractChatContent(data);
}

async function createSummary(transcript, settings, { fetchImpl, onProgress } = {}) {
  const validation = validateSettings(settings);
  if (!validation.ok) return { ok: false, message: validation.message };
  let plan;
  try {
    plan = planSummary(transcript, settings.summary.systemPrompt);
  } catch (error) {
    return { ok: false, message: error.message || "没有可总结的文字" };
  }
  let url;
  try {
    url = chatCompletionsUrl(settings.openai.baseUrl);
  } catch (error) {
    return { ok: false, message: error.message || "接口地址不正确" };
  }
  try {
    if (plan.mode === "single") {
      if (onProgress) onProgress("正在总结");
      const summary = await postChat(url, settings, plan.calls[0], fetchImpl);
      return { ok: true, summary, model: settings.openai.model };
    }
    const parts = [];
    const total = plan.calls.length;
    for (let index = 0; index < plan.calls.length; index += 1) {
      if (onProgress) onProgress(`正在总结 ${index + 1}/${total}`);
      parts.push(await postChat(url, settings, plan.calls[index], fetchImpl));
    }
    if (onProgress) onProgress("正在合并总结");
    const summary = await postChat(
      url,
      settings,
      buildMergeMessages(parts, settings.summary.systemPrompt),
      fetchImpl
    );
    return { ok: true, summary, model: settings.openai.model };
  } catch (error) {
    return { ok: false, message: error.message || "总结失败" };
  }
}

module.exports = {
  CHAT_TIMEOUT_MS,
  createSummary,
};
