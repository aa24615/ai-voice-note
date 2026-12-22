"use strict";

const { applySettings, prepareProfiles } = require("./sync-payload.js");
const { DEVICE_PROFILE_ID, settingsPath } = require("./paths.js");

function parseTemperature(value) {
  if (typeof value === "number") {
    if (!Number.isFinite(value)) return { ok: false, message: "温度需要是数字" };
    return { ok: true, value };
  }
  const text = String(value == null ? "" : value).trim();
  if (!text) return { ok: true, value: undefined };
  const number = Number(text);
  if (!Number.isFinite(number)) return { ok: false, message: "温度需要是数字" };
  return { ok: true, value: number };
}

function buildSettingsPatch(form) {
  const source = form || {};
  if (source.profiles) {
    const prepared = prepareProfiles(source.profiles);
    if (!prepared.ok) return prepared;
    return { ok: true, patch: {
      profiles: prepared.profiles,
      summary: { systemPrompt: String(source.systemPrompt || "") },
    } };
  }
  const temperature = parseTemperature(source.temperature);
  if (!temperature.ok) return temperature;
  const openai = {
    baseUrl: String(source.baseUrl || "").trim(),
    apiKey: String(source.apiKey || "").trim(),
    model: String(source.model || "").trim(),
  };
  if (temperature.value !== undefined) openai.temperature = temperature.value;
  return {
    ok: true,
    patch: {
      openai,
      summary: {
        systemPrompt: String(source.systemPrompt == null ? "" : source.systemPrompt),
      },
    },
  };
}

async function readRawSettings(io, username) {
  const text = await io.readText(settingsPath(username));
  if (text == null) return { exists: false, value: null };
  try {
    return { exists: true, value: JSON.parse(text) };
  } catch (err) {
    throw new Error("本机配置已损坏");
  }
}

async function hasSettings(io, username) {
  return io.exists(settingsPath(username));
}

async function loadSettings(io, username) {
  const raw = await readRawSettings(io, username);
  return applySettings(raw.value, {});
}

async function writeSettings(io, username, settings) {
  const normalized = applySettings(settings, {});
  await io.writeTextAtomic(settingsPath(username), JSON.stringify(normalized));
  return normalized;
}

async function savePatch(io, username, patch) {
  const raw = await readRawSettings(io, username);
  const next = applySettings(raw.value, patch || {});
  await io.writeTextAtomic(settingsPath(username), JSON.stringify(next));
  return next;
}

async function adoptDeviceProfile(io, username) {
  if (!username || username === DEVICE_PROFILE_ID) return false;
  const dest = settingsPath(username);
  if (await io.exists(dest)) return false;
  const src = settingsPath("");
  if (!(await io.exists(src))) return false;
  const text = await io.readText(src);
  await io.writeTextAtomic(dest, text);
  await io.remove(src);
  return true;
}

module.exports = {
  adoptDeviceProfile,
  buildSettingsPatch,
  hasSettings,
  loadSettings,
  parseTemperature,
  savePatch,
  writeSettings,
};
