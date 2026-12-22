import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function assertOfficialUrl(url) {
  if (typeof url !== "string" || /\s/.test(url)) {
    throw new Error("地址不能为空，也不能包含空白");
  }
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error("地址不是合法的 URL");
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("只支持 http 或 https");
  }
  if (parsed.username || parsed.password) {
    throw new Error("不要把账号密码写进服务器地址");
  }
  if (url.endsWith("/")) {
    throw new Error("地址不要以斜杠结尾");
  }
  return url;
}

function replaceOfficialUrl(text, file, url) {
  if (!text.includes("TINGJI_OFFICIAL_SERVER_URL")) {
    throw new Error(`${file} 缺少标记 TINGJI_OFFICIAL_SERVER_URL`);
  }
  const expected = file.endsWith(".properties")
    ? `official.server.url=${url}`
    : `OFFICIAL_SERVER_URL: ${JSON.stringify(url)}`;
  const next = file.endsWith(".properties")
    ? text.replace(/^official\.server\.url=.*$/m, () => expected)
    : text.replace(/OFFICIAL_SERVER_URL:\s*(["'])[\s\S]*?\1/, () => expected);
  if (!next.includes(expected)) {
    throw new Error(`${file} 没有写入新的服务器地址`);
  }
  return next;
}

const CLIENT_FILES = {
  miniprogram: ["miniprogram/config/official.js"],
  desktop: ["desktop/official-server.js"],
  android: ["android/official.properties"],
};

function setOfficialServer(url, projectRoot = root, client) {
  const officialUrl = assertOfficialUrl(url);
  const files = client == null
    ? Object.values(CLIENT_FILES).flat()
    : CLIENT_FILES[client];
  if (!files) {
    throw new Error("客户端只能是 android、desktop 或 miniprogram");
  }
  for (const file of files) {
    const full = path.join(projectRoot, file);
    const before = fs.readFileSync(full, "utf8");
    fs.writeFileSync(full, replaceOfficialUrl(before, file, officialUrl));
  }
  return officialUrl;
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isMain) {
  const url = process.argv[2];
  const client = process.argv[3];
  if (!url) {
    console.error("用法: node scripts/set-official-server.mjs https://api.example.com [android|desktop|miniprogram]");
    process.exit(1);
  }
  try {
    const written = setOfficialServer(url, root, client);
    console.log(`官方服务器地址已写入: ${written}`);
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  }
}

export { assertOfficialUrl, setOfficialServer };
