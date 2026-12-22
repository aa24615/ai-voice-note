"use strict";

const { OFFICIAL_SERVER_URL } = require("../config/official.js");
const { HTTPS_WARNING } = require("./copy.js");

const SAFE_HTTP_HOSTS = {
  localhost: true,
  "127.0.0.1": true,
  "10.0.2.2": true,
};

function readOfficialServerUrl() {
  return OFFICIAL_SERVER_URL;
}

function stripSlash(value) {
  return String(value || "").trim().replace(/\/+$/, "");
}

function effectiveServerUrl(session) {
  const custom = session && typeof session.serverUrl === "string" ? stripSlash(session.serverUrl) : "";
  if (!custom) return stripSlash(OFFICIAL_SERVER_URL);
  return custom;
}

function normalizeServerInput(input) {
  const official = stripSlash(OFFICIAL_SERVER_URL);
  const trimmed = stripSlash(input);
  if (!trimmed || trimmed === official) {
    return { ok: true, serverUrl: "", effective: official };
  }
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch (err) {
    return { ok: false, message: "服务器地址需要以 http:// 或 https:// 开头" };
  }
  if ((parsed.protocol !== "http:" && parsed.protocol !== "https:") || !parsed.hostname) {
    return { ok: false, message: "服务器地址需要以 http:// 或 https:// 开头" };
  }
  return { ok: true, serverUrl: trimmed, effective: trimmed };
}

function httpsWarning(input) {
  const trimmed = String(input || "").trim();
  if (!trimmed) return "";
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch (err) {
    return "";
  }
  if (parsed.protocol === "https:") return "";
  const host = String(parsed.hostname || "").toLowerCase();
  if (SAFE_HTTP_HOSTS[host]) return "";
  if (parsed.protocol === "http:") return HTTPS_WARNING;
  return "";
}

module.exports = {
  effectiveServerUrl,
  httpsWarning,
  normalizeServerInput,
  readOfficialServerUrl,
};
