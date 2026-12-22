"use strict";

const DEFAULT_SYSTEM_PROMPT = [
  "你是「AI声记」助手。用户会给你一段由语音转写来的文字，可能有错别字和口语。请只根据这段文字整理纪要，不要补充原文里没有的事实、数字或决定。",
  "",
  "输出使用简体中文，结构固定为：",
  "",
  "# 标题",
  "用一句短标题概括主题",
  "",
  "## 摘要",
  "用 3 到 6 句话说明这段话在说什么",
  "",
  "## 要点",
  "- 列出关键信息",
  "",
  "## 待办",
  "- 列出需要某人去做的事；如果没有，只写「无」",
].join("\n");

const DEFAULT_OPENAI_BASE_URL = "https://api.openai.com/v1";
const DEFAULT_OPENAI_MODEL = "gpt-4o-mini";
const DEFAULT_TEMPERATURE = 0.3;

function createEmptyPayload() {
  return {
    version: 1,
    openai: {
      baseUrl: DEFAULT_OPENAI_BASE_URL,
      apiKey: "",
      model: DEFAULT_OPENAI_MODEL,
      temperature: DEFAULT_TEMPERATURE,
    },
    summary: {
      systemPrompt: DEFAULT_SYSTEM_PROMPT,
    },
  };
}

// 默认接口沿用 openai，旧客户端依然可以编辑它，密钥只存一份。
function aiProfiles(settings) {
  const others = Array.isArray(settings.aiAlternatives) ? settings.aiAlternatives : [];
  const seen = new Set();
  const profiles = [];
  for (const [index, item] of [settings.openai, ...others].entries()) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const profileId = item.profileId || (index === 0 ? "legacy" : "");
    if (typeof profileId !== "string" || !profileId || seen.has(profileId)) continue;
    seen.add(profileId);
    const profile = {
      ...item, profileId,
      profileName: String(item.profileName || "").trim() || "接口 " + (index + 1),
    };
    // 兼容旧客户端修改默认模型后，附加列表仍含同名模型的配置。
    const extra = Array.isArray(item.additionalModels) ? item.additionalModels : [];
    const names = extra.filter((name) => typeof name === "string").map((name) => name.trim());
    const unique = [...new Set(names.filter((name) => name && name !== item.model))];
    if (unique.length) profile.additionalModels = unique;
    else delete profile.additionalModels;
    profiles.push(profile);
  }
  return profiles;
}

function profileOptions(settings) {
  const options = [];
  for (const profile of aiProfiles(settings)) {
    for (const model of [profile.model, ...(profile.additionalModels || [])]) {
      options.push({
        id: profile.profileId, model,
        label: profile.profileName + " · " + model + (options.length ? "" : "（默认）"),
      });
    }
  }
  return options;
}

function settingsForProfile(settings, id, model) {
  if (id == null) return model == null ? settings : null;
  const selected = aiProfiles(settings).find((item) => item.profileId === id);
  if (!selected) return null;
  if (model != null) {
    if (model !== selected.model && !(selected.additionalModels || []).includes(model)) return null;
    selected.model = model;
  }
  return { ...settings, openai: selected };
}

function prepareProfiles(profiles) {
  if (!Array.isArray(profiles) || !profiles.length) return { ok: false, message: "请保留至少一个接口" };
  const ids = new Set();
  const result = [];
  for (const item of profiles) {
    if (!item || typeof item.profileId !== "string" || !item.profileId || ids.has(item.profileId)) {
      return { ok: false, message: "接口编号无效，请重新加载设置" };
    }
    ids.add(item.profileId);
    const profileName = String(item.profileName || "").trim();
    if (!profileName) return { ok: false, message: "请填写接口名称" };
    const baseUrl = String(item.baseUrl || "").trim();
    const model = String(item.model || "").trim();
    const raw = String(item.temperature == null ? "" : item.temperature).trim();
    const temperature = raw ? Number(raw) : DEFAULT_TEMPERATURE;
    if (!/^https?:\/\/[^\s/?#]+[^\s]*$/i.test(baseUrl)) return { ok: false, message: profileName + " 的接口地址无效" };
    if (!model) return { ok: false, message: profileName + " 需要填写模型名称" };
    if (!Number.isFinite(temperature)) return { ok: false, message: profileName + " 的温度需要是数字" };
    const profile = { ...item, profileName, baseUrl, model, temperature, apiKey: String(item.apiKey || "").trim() };
    const extra = item.additionalModels ?? [];
    if (!Array.isArray(extra) || extra.some((name) => typeof name !== "string" || !name.trim())) {
      return { ok: false, message: profileName + " 的模型名称不能为空" };
    }
    const names = extra.map((name) => name.trim());
    if (new Set([model, ...names]).size !== names.length + 1) {
      return { ok: false, message: profileName + " 的模型名称不能重复" };
    }
    if (names.length) profile.additionalModels = names;
    else delete profile.additionalModels;
    result.push(profile);
  }
  return { ok: true, profiles: result };
}

function applySettings(existing, patch) {
  const base =
    existing && typeof existing === "object" && !Array.isArray(existing)
      ? JSON.parse(JSON.stringify(existing))
      : createEmptyPayload();
  const openaiPatch = patch && patch.openai && typeof patch.openai === "object" ? patch.openai : {};
  const summaryPatch = patch && patch.summary && typeof patch.summary === "object" ? patch.summary : {};
  base.version = 1;
  base.openai = {
    ...(base.openai && typeof base.openai === "object" ? base.openai : {}),
    ...openaiPatch,
  };
  if (patch && patch.profiles) {
    const prepared = prepareProfiles(patch.profiles);
    if (!prepared.ok) throw new Error(prepared.message);
    base.openai = prepared.profiles[0];
    base.aiAlternatives = prepared.profiles.slice(1);
  }
  base.summary = {
    ...(base.summary && typeof base.summary === "object" ? base.summary : {}),
    ...summaryPatch,
  };
  if (typeof base.openai.baseUrl !== "string" || base.openai.baseUrl.trim() === "") {
    base.openai.baseUrl = DEFAULT_OPENAI_BASE_URL;
  }
  if (typeof base.openai.model !== "string" || base.openai.model.trim() === "") {
    base.openai.model = DEFAULT_OPENAI_MODEL;
  }
  if (typeof base.openai.apiKey !== "string") {
    base.openai.apiKey = "";
  }
  if (typeof base.openai.temperature !== "number" || Number.isNaN(base.openai.temperature)) {
    base.openai.temperature = DEFAULT_TEMPERATURE;
  }
  if (typeof base.summary.systemPrompt !== "string" || base.summary.systemPrompt.trim() === "") {
    base.summary.systemPrompt = DEFAULT_SYSTEM_PROMPT;
  }
  return base;
}

function validateSettings(payload) {
  const openai = payload && payload.openai;
  if (!openai || typeof openai.baseUrl !== "string" || !/^https?:\/\//i.test(openai.baseUrl.trim())) {
    return { ok: false, message: "请填写以 http:// 或 https:// 开头的接口地址" };
  }
  if (typeof openai.apiKey !== "string" || openai.apiKey.trim() === "") {
    return { ok: false, message: "请填写 API Key" };
  }
  if (typeof openai.model !== "string" || openai.model.trim() === "") {
    return { ok: false, message: "请填写模型名称" };
  }
  return { ok: true, message: "" };
}

module.exports = {
  DEFAULT_OPENAI_BASE_URL,
  DEFAULT_OPENAI_MODEL,
  DEFAULT_SYSTEM_PROMPT,
  DEFAULT_TEMPERATURE,
  aiProfiles,
  prepareProfiles,
  profileOptions,
  settingsForProfile,
  applySettings,
  createEmptyPayload,
  validateSettings,
};
