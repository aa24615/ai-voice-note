"use strict";

const fs = require("node:fs");
const { readWavFile } = require("./wav");
const { createStreamingResampler } = require("../renderer/pcm");
const { DEFAULT_STT_MODEL } = require("./constants");

function resampleTo16k(samples, sampleRate) {
  if (sampleRate === 16000) return samples;
  const resampler = createStreamingResampler(sampleRate, 16000);
  const head = resampler.push(samples);
  const tail = resampler.flush();
  const output = new Float32Array(head.length + tail.length);
  output.set(head, 0);
  output.set(tail, head.length);
  return output;
}

function userFacing(error) {
  const message = error instanceof Error ? error.message : "";
  if (message.startsWith("录音") || message.startsWith("找不到")) return message;
  return "转写失败，请稍后重试。录音已保留。";
}

function reply(message, code) {
  if (typeof process.send !== "function") {
    process.exit(code);
    return;
  }
  process.send(message, () => process.exit(code));
}

async function main() {
  const wavPath = process.env.TINGJI_WAV_PATH;
  const cacheDir = process.env.TINGJI_CACHE_DIR;
  const model = process.env.TINGJI_STT_MODEL || DEFAULT_STT_MODEL;
  if (!wavPath || !cacheDir) {
    reply({ ok: false, error: "找不到录音文件" }, 1);
    return;
  }
  try {
    fs.mkdirSync(cacheDir, { recursive: true });
    const decoded = readWavFile(wavPath);
    const audio = resampleTo16k(decoded.samples, decoded.sampleRate);
    if (process.env.TINGJI_DIALOGUE) {
      const { transcribeDialogue } = require("./dialogue-runner");
      const text = transcribeDialogue(audio, JSON.parse(process.env.TINGJI_DIALOGUE));
      reply({ ok: true, text }, 0);
      return;
    }
    const { pipeline, env } = await import("@huggingface/transformers");
    env.cacheDir = cacheDir;
    env.allowRemoteModels = true;
    env.allowLocalModels = true;
    const transcriber = await pipeline("automatic-speech-recognition", model, {
      cache_dir: cacheDir,
      device: "cpu",
    });
    const options = { language: "chinese", task: "transcribe" };
    if (audio.length > 16000 * 30) {
      options.chunk_length_s = 30;
      options.stride_length_s = 5;
    }
    const result = await transcriber(audio, options);
    const text = result && typeof result.text === "string" ? result.text.trim() : "";
    reply({ ok: true, text }, 0);
  } catch (error) {
    reply({ ok: false, error: userFacing(error) }, 1);
  }
}

if (require.main === module) {
  main();
}
