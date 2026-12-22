"use strict";

const { SESSION_FILE } = require("./paths.js");

function normalizeSession(input) {
  const source = input && typeof input === "object" && !Array.isArray(input) ? input : {};
  let serverUrl = "";
  if (typeof source.serverUrl === "string") {
    serverUrl = source.serverUrl.trim().replace(/\/+$/, "");
  }
  const token = typeof source.token === "string" ? source.token : "";
  const username = typeof source.username === "string" ? source.username : "";
  const revision = Number.isInteger(source.revision) && source.revision >= 0 ? source.revision : 0;
  return { serverUrl, token, username, revision };
}

async function loadSession(io) {
  const text = await io.readText(SESSION_FILE);
  if (text == null || text === "") return normalizeSession(null);
  let data;
  try {
    data = JSON.parse(text);
  } catch (err) {
    throw new Error("登录状态读取失败");
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new Error("登录状态读取失败");
  }
  return normalizeSession(data);
}

async function saveSession(io, input) {
  const session = normalizeSession(input);
  await io.writeTextAtomic(SESSION_FILE, JSON.stringify(session));
  return session;
}

function clearToken(session) {
  return normalizeSession(Object.assign({}, session, { token: "" }));
}

module.exports = {
  clearToken,
  loadSession,
  normalizeSession,
  saveSession,
};
