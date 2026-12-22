import crypto from "node:crypto";
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export const JWT_SECRET_FILENAME = "jwt.secret";

export function resolveJwtSecret(dataDir, env = process.env, log = console.log) {
  const configured = env.JWT_SECRET;
  if (typeof configured === "string" && configured.trim() !== "") {
    return configured;
  }
  mkdirSync(dataDir, { recursive: true });
  const file = join(dataDir, JWT_SECRET_FILENAME);
  if (existsSync(file)) {
    const existing = readFileSync(file, "utf8").trim();
    if (existing !== "") {
      try {
        chmodSync(file, 0o600);
      } catch {
        // POSIX 上失败则忽略，Windows 可能不支持这个权限位。
      }
      return existing;
    }
  }
  const secret = crypto.randomBytes(32).toString("hex");
  writeFileSync(file, secret, { encoding: "utf8", mode: 0o600 });
  try {
    chmodSync(file, 0o600);
  } catch {
    // 同上。
  }
  log("生产环境应自行设置 JWT_SECRET");
  return secret;
}
