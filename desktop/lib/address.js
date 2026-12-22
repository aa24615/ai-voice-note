"use strict";

const { OFFICIAL_SERVER_URL } = require("../official-server");

const LOCAL_HTTP_HOSTS = new Set(["localhost", "127.0.0.1", "10.0.2.2"]);
const INSECURE_WARNING = "当前服务器没有使用 HTTPS，密码可能被窃听。";

function stripTrailingSlashes(value) {
  return String(value || "").trim().replace(/\/+$/, "");
}

function effectiveServerUrl(serverUrl) {
  return stripTrailingSlashes(serverUrl) || stripTrailingSlashes(OFFICIAL_SERVER_URL);
}

// 官方地址可以带路径前缀，例如 https://example.com/tingji，接口要接在整段地址后面。
function joinServerUrl(serverUrl, pathname) {
  const base = stripTrailingSlashes(serverUrl);
  const suffix = pathname.startsWith("/") ? pathname : `/${pathname}`;
  return `${base}${suffix}`;
}

function insecureServerWarning(serverUrl) {
  let parsed;
  try {
    parsed = new URL(String(serverUrl || ""));
  } catch {
    return "";
  }
  if (parsed.protocol !== "http:") return "";
  if (LOCAL_HTTP_HOSTS.has(parsed.hostname)) return "";
  return INSECURE_WARNING;
}

function normalizeServerInput(input) {
  const raw = stripTrailingSlashes(input);
  if (!raw) return { ok: true, serverUrl: "" };
  let parsed;
  try {
    parsed = new URL(raw);
  } catch {
    return { ok: false, message: "服务器地址需要以 http:// 或 https:// 开头" };
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return { ok: false, message: "服务器地址需要以 http:// 或 https:// 开头" };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, message: "服务器地址不能包含用户名或密码" };
  }
  const official = stripTrailingSlashes(OFFICIAL_SERVER_URL);
  return { ok: true, serverUrl: raw === official ? "" : raw };
}

module.exports = {
  INSECURE_WARNING,
  OFFICIAL_SERVER_URL,
  effectiveServerUrl,
  insecureServerWarning,
  joinServerUrl,
  normalizeServerInput,
};
