"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { createId } = require("./format");
const { encodeWav, SAMPLE_RATE, toPcmBuffer } = require("./wav");

const RATE = SAMPLE_RATE * 2;
const PART_BYTES = RATE * 30 * 60;
const partialName = /^\.capture-(\d+)-([0-9a-f-]{36})\.wav$/;

function writeAll(fd, bytes, position) {
  let offset = 0;
  while (offset < bytes.length) {
    const count = fs.writeSync(fd, bytes, offset, bytes.length - offset, position + offset);
    if (!count) throw new Error("无法写入录音");
    offset += count;
  }
}

// 异常退出时文件头可能未更新，按实际写入的完整 PCM 采样修复。
function commit(file, save) {
  const [, time, id] = partialName.exec(path.basename(file));
  const length = fs.lstatSync(file);
  if (!length.isFile()) throw new Error("录音路径无效");
  const bytes = Math.floor((length.size - 44) / 2) * 2;
  if (bytes <= 0) {
    fs.unlinkSync(file);
    return null;
  }
  const header = encodeWav([]);
  header.writeUInt32LE(36 + bytes, 4);
  header.writeUInt32LE(bytes, 40);
  const fd = fs.openSync(file, "r+");
  try {
    fs.ftruncateSync(fd, 44 + bytes);
    writeAll(fd, header, 0);
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
  const dest = path.join(path.dirname(file), id + ".wav");
  if (fs.existsSync(dest)) throw new Error("录音文件已存在");
  fs.renameSync(file, dest);
  try {
    return save({ id, createdAt: new Date(Number(time)).toISOString(), durationMs: Math.max(1, Math.round(bytes * 1000 / RATE)) });
  } catch (error) {
    fs.renameSync(dest, file);
    throw error;
  }
}

function recoverRecordings(directory, save) {
  for (const name of fs.readdirSync(directory)) {
    if (!partialName.test(name)) continue;
    try {
      commit(path.join(directory, name), save);
    } catch {
      // 空间不足时保留文件，下一次启动再尝试。
    }
  }
}

function createRecording(directory, save, partBytes = PART_BYTES) {
  if (!Number.isSafeInteger(partBytes) || partBytes <= 0 || partBytes % 2) throw new Error("分段长度无效");
  let fd = null;
  let used = 0;
  let ended = false;
  const files = [];

  function closePart() {
    const current = fd;
    fd = null;
    if (current !== null) fs.closeSync(current);
  }

  function openPart() {
    const file = path.join(directory, `.capture-${Date.now()}-${createId()}.wav`);
    fd = fs.openSync(file, "wx", 0o600);
    files.push(file);
    used = 0;
    writeAll(fd, encodeWav([]), 0);
  }

  return {
    append(pcm) {
      if (ended) throw new Error("录音已结束");
      const bytes = toPcmBuffer(pcm);
      if (!bytes?.length || bytes.length % 2) throw new Error("无效的录音数据");
      for (let offset = 0; offset < bytes.length;) {
        if (fd === null) openPart();
        const size = Math.min(bytes.length - offset, partBytes - used);
        writeAll(fd, bytes.subarray(offset, offset + size), 44 + used);
        used += size;
        offset += size;
        if (used === partBytes) closePart();
      }
    },
    finish() {
      if (ended) throw new Error("录音已结束");
      ended = true;
      const notes = [];
      let message = "";
      try { closePart(); } catch { message = "录音写入异常，请检查存储空间。"; }
      for (const file of files) {
        try {
          const note = commit(file, save);
          if (note) notes.push(note);
        } catch {
          message = "部分录音未保存，请检查存储空间后重启应用以恢复。";
        }
      }
      if (!notes.length && !message) message = "录音时间太短，请重新录制。";
      return { ok: notes.length > 0, notes, message };
    },
  };
}

module.exports = { createRecording, recoverRecordings };
