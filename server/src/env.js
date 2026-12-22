import { readFileSync } from "node:fs";

const KEY_PATTERN = /^[A-Za-z_][A-Za-z0-9_]*$/;

export function loadEnvFile(filePath, env = process.env) {
  let text;
  try {
    text = readFileSync(filePath, "utf8");
  } catch (err) {
    if (err && err.code === "ENOENT") return;
    throw err;
  }
  if (text.charCodeAt(0) === 0xfeff) {
    text = text.slice(1);
  }
  for (const line of text.split("\n")) {
    const raw = line.endsWith("\r") ? line.slice(0, -1) : line;
    if (/^\s*$/.test(raw) || /^\s*#/.test(raw)) continue;
    const eq = raw.indexOf("=");
    if (eq <= 0) continue;
    const key = raw.slice(0, eq).trim();
    if (!KEY_PATTERN.test(key)) continue;
    if (env[key] !== undefined) continue;
    env[key] = raw.slice(eq + 1);
  }
}

export function readListenConfig(env = process.env) {
  const host = typeof env.HOST === "string" && env.HOST !== "" ? env.HOST : "0.0.0.0";
  const dataDir = typeof env.DATA_DIR === "string" && env.DATA_DIR !== "" ? env.DATA_DIR : "./data";
  return {
    host,
    port: parsePort(env.PORT),
    dataDir,
  };
}

function parsePort(value) {
  if (value === undefined || value === "") return 8787;
  if (typeof value !== "string" || !/^\d+$/.test(value)) {
    throw new Error("PORT 必须是 0 到 65535 的整数");
  }
  const port = Number(value);
  if (port > 65535) {
    throw new Error("PORT 必须是 0 到 65535 的整数");
  }
  return port;
}
