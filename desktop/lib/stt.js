"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { spawn, spawnSync } = require("node:child_process");
const { DEFAULT_STT_MODEL, MOCK_TRANSCRIPT } = require("./constants");

function childEnvironment() {
  const environment = { ...process.env };
  delete environment.TINGJI_STT_MOCK;
  delete environment.HF_TOKEN;
  delete environment.HUGGING_FACE_HUB_TOKEN;
  delete environment.ELECTRON_RUN_AS_NODE;
  environment.ORT_DISABLE_TELEMETRY = "1";
  environment.HF_HUB_DISABLE_TELEMETRY = "1";
  environment.HF_HUB_DISABLE_IMPLICIT_TOKEN = "1";
  return environment;
}

function resolveNodeBinary() {
  if (process.env.TINGJI_NODE_BIN) return process.env.TINGJI_NODE_BIN;
  if (!process.versions.electron) return process.execPath;
  const command = process.platform === "win32" ? "where" : "which";
  const result = spawnSync(command, ["node"], { encoding: "utf8" });
  if (result.status !== 0) return "";
  return result.stdout.split(/\r?\n/).map((line) => line.trim()).find(Boolean) || "";
}

function publicError(error) {
  const message = error instanceof Error ? error.message : "";
  if (
    message.startsWith("转写") ||
    message.startsWith("找不到") ||
    message.startsWith("录音") ||
    message.startsWith("没有识别")
  ) {
    return message;
  }
  return "转写失败，请稍后重试。录音已保留。";
}

function transcribeWithChild(wavPath, options) {
  const nodeBinary = options.dialogue ? process.execPath : resolveNodeBinary();
  if (!nodeBinary) {
    return Promise.reject(new Error("找不到本机的 Node.js，无法转写。录音已保存，你可以手动输入文字后再生成总结。"));
  }
  return new Promise((resolve, reject) => {
    const child = spawn(nodeBinary, [path.join(__dirname, "stt-runner.js")], {
      stdio: ["ignore", "ignore", "ignore", "ipc"],
      env: {
        ...childEnvironment(),
        ELECTRON_RUN_AS_NODE: "1",
        TINGJI_DIALOGUE: options.dialogue ? JSON.stringify(options.dialogue) : "",
        TINGJI_WAV_PATH: wavPath,
        TINGJI_CACHE_DIR: options.cacheDir,
        TINGJI_STT_MODEL: options.model || DEFAULT_STT_MODEL,
      },
      windowsHide: true,
    });
    let settled = false;
    const finish = (error, text) => {
      if (settled) return;
      settled = true;
      if (error) reject(error);
      else resolve(text);
    };
    child.on("message", (message) => {
      if (message && message.ok) {
        const text = String(message.text || "").trim();
        if (!text) finish(new Error("没有识别到文字"));
        else finish(null, text);
        return;
      }
      finish(new Error((message && message.error) || "转写失败，请稍后重试。录音已保留。"));
    });
    child.on("error", () => finish(new Error("转写失败，请稍后重试。录音已保留。")));
    child.on("exit", () => {
      if (!settled) finish(new Error("转写失败，请稍后重试。录音已保留。"));
    });
  });
}

async function transcribeWavFile(wavPath, options = {}) {
  // 测试设置该变量时直接返回固定句子，不能加载或下载 Whisper。
  if (options.mock === true || process.env.TINGJI_STT_MOCK === "1") return MOCK_TRANSCRIPT;
  if (!wavPath || !fs.existsSync(wavPath)) throw new Error("找不到录音文件");
  try {
    return await transcribeWithChild(wavPath, options);
  } catch (error) {
    throw new Error(publicError(error));
  }
}

module.exports = {
  MOCK_TRANSCRIPT,
  transcribeWavFile,
};
