"use strict";

const { createId } = require("./format.js");

function randomBytesFromWx() {
  return new Promise((resolve, reject) => {
    if (typeof wx === "undefined" || !wx || typeof wx.getRandomValues !== "function") {
      reject(new Error("当前环境无法生成编号"));
      return;
    }
    wx.getRandomValues({
      length: 16,
      success(res) {
        const raw = res && res.randomValues;
        const bytes = raw instanceof Uint8Array ? raw : new Uint8Array(raw);
        resolve(bytes);
      },
      fail(err) {
        reject(err instanceof Error ? err : new Error("当前环境无法生成编号"));
      },
    });
  });
}

async function createNoteId() {
  if (globalThis.crypto && typeof globalThis.crypto.getRandomValues === "function") {
    return createId();
  }
  const bytes = await randomBytesFromWx();
  return createId(bytes);
}

module.exports = {
  createNoteId,
};
