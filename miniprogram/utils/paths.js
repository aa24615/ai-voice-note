"use strict";

const SESSION_FILE = "session.json";
const NOTES_FILE = "notes.json";

// 用户名只允许字母、数字和下划线，连字符不会和真实账号撞名。
const DEVICE_PROFILE_ID = "local-device";

function profileId(username) {
  if (typeof username === "string" && username.length > 0) return username;
  return DEVICE_PROFILE_ID;
}

function settingsPath(username) {
  return `profiles/${encodeURIComponent(profileId(username))}/settings.json`;
}

function audioRelativePath(id) {
  return `recordings/${id}.mp3`;
}

function joinUserPath(root, relative) {
  const base = String(root || "").replace(/\/+$/, "");
  const rel = String(relative || "").replace(/^\/+/, "");
  if (!base) return rel;
  if (!rel) return base;
  return `${base}/${rel}`;
}

function parentPath(filePath) {
  const normalized = String(filePath || "").replace(/\\/g, "/").replace(/\/+$/, "");
  const index = normalized.lastIndexOf("/");
  if (index < 0) return "";
  if (index === 0) return "/";
  return normalized.slice(0, index);
}

module.exports = {
  DEVICE_PROFILE_ID,
  NOTES_FILE,
  SESSION_FILE,
  audioRelativePath,
  joinUserPath,
  parentPath,
  profileId,
  settingsPath,
};
