"use strict";

function createId(randomBytes) {
  const bytes = randomBytes instanceof Uint8Array ? new Uint8Array(randomBytes) : new Uint8Array(16);
  if (!(randomBytes instanceof Uint8Array)) {
    if (!globalThis.crypto || typeof globalThis.crypto.getRandomValues !== "function") {
      throw new Error("当前环境无法生成编号");
    }
    globalThis.crypto.getRandomValues(bytes);
  }
  if (bytes.length !== 16) {
    throw new Error("编号随机数必须是 16 字节");
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (value) => value.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function formatDuration(durationMs) {
  const total = Math.max(0, Math.round(Number(durationMs) / 1000) || 0);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  const pad = (value) => String(value).padStart(2, "0");
  if (hours > 0) return `${hours}:${pad(minutes)}:${pad(seconds)}`;
  return `${pad(minutes)}:${pad(seconds)}`;
}

function summaryTitle(summary, createdAt) {
  const lines = String(summary || "").split(/\n/);
  for (const line of lines) {
    const cleaned = line.replace(/^#+\s*/, "").replace(/^\*+\s*/, "").trim();
    if (!cleaned) continue;
    const chars = Array.from(cleaned);
    return chars.length > 24 ? chars.slice(0, 24).join("") : cleaned;
  }
  const date = new Date(createdAt);
  if (Number.isNaN(date.getTime())) return "录音";
  const pad = (value) => String(value).padStart(2, "0");
  return `录音 ${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

// null 表示用户没有修改名称，避免备注覆盖编辑期间生成的新标题。
function recordingEdits(note, title, remark) {
  if (typeof remark !== "string" || (title !== null && typeof title !== "string")) {
    throw new Error("录音信息格式不正确");
  }
  const patch = { remark: remark.replace(/\r\n?/g, "\n").trim() };
  if (patch.remark.length > 2000) throw new Error("备注最多 2000 个字符");
  if (title !== null) {
    const name = title.replace(/[\r\n]+/g, " ").trim();
    if (name.length > 120) throw new Error("名称最多 120 个字符");
    patch.title = name || summaryTitle(note.summary, note.createdAt);
    patch.titleEdited = Boolean(name);
  }
  return patch;
}

function importedTitle(filename) {
  if (typeof filename !== "string") return "";
  const base = filename.split(/[\\/]/).pop().replace(/\.[^.]+$/, "").replace(/[\x00-\x1f]+/g, " ").trim();
  return base.slice(0, 120).replace(/[\ud800-\udbff]$/, "").trim();
}

module.exports = {
  importedTitle,
  recordingEdits,
  createId,
  formatDuration,
  summaryTitle,
};
