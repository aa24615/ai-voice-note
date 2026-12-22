"use strict";

const { parentPath } = require("./paths.js");

function errorText(err) {
  return String((err && (err.errMsg || err.message)) || "").toLowerCase();
}

function isMissingError(err) {
  const msg = errorText(err);
  return msg.includes("no such file") || msg.includes("not found") || msg.includes("not exist");
}

function isExistError(err) {
  const msg = errorText(err);
  return msg.includes("already exist") || msg.includes("file exists") || msg.includes("eexist");
}

async function mkdirSafe(adapter, dir) {
  if (!dir || dir === "/") return;
  try {
    await adapter.mkdir(dir);
  } catch (err) {
    if (!isExistError(err)) throw err;
  }
}

async function writeTextAtomic(adapter, absolutePath, text) {
  const tmp = `${absolutePath}.${Date.now()}-${Math.random().toString(16).slice(2)}.tmp`;
  const dir = parentPath(absolutePath);
  if (dir) await mkdirSafe(adapter, dir);
  await adapter.writeFile(tmp, text);
  try {
    await adapter.rename(tmp, absolutePath);
    return;
  } catch (err) {
    if (!isExistError(err)) {
      try {
        await adapter.remove(tmp);
      } catch (cleanupErr) {
        if (!isMissingError(cleanupErr)) {
          // 临时文件清不掉时仍把原来的错误抛回去。
        }
      }
      throw err;
    }
  }
  try {
    await adapter.remove(absolutePath);
  } catch (removeErr) {
    if (!isMissingError(removeErr)) throw removeErr;
  }
  await adapter.rename(tmp, absolutePath);
}

module.exports = {
  isExistError,
  isMissingError,
  writeTextAtomic,
};
