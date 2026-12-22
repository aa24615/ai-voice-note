"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { createHash } = require("node:crypto");
const { pipeline } = require("node:stream/promises");
const { readJson, writeJsonAtomic } = require("./atomic");
const { plans, files, sources } = require("./dialogue-data/dialogue.json");

function parts(plan, source) {
  return Object.entries(plan.files).map(([role, id]) => {
    const file = files[id];
    const host = role === "embedding" ? source.voice : source.model;
    return { ...file, role, url: file.urls[host] };
  });
}

function selection(input) {
  const plan = plans.find((item) => item.id === input?.id);
  const source = sources.find((item) => item.id === input?.source);
  const count = input?.count;
  if (!plan || !source || !Number.isInteger(count) || (count !== -1 && (count < 2 || count > 10))) return null;
  const items = parts(plan, source);
  if (items.some((file) => !file.url)) return null;
  return { plan, items, preference: { id: plan.id, source: source.id, count } };
}

async function download(file, dest, progress, request) {
  const tmp = dest + ".part";
  try {
    const response = await request(file.url, { signal: AbortSignal.timeout(1800000) });
    if (!response.ok || !response.body || !response.url.startsWith("https://")) throw new Error();
    const hash = createHash("sha256");
    let size = 0;
    await pipeline(response.body, async function* (chunks) {
      for await (const chunk of chunks) {
        size += chunk.length;
        if (size > file.bytes) throw new Error();
        hash.update(chunk);
        progress(size);
        yield chunk;
      }
    }, fs.createWriteStream(tmp));
    if (size !== file.bytes || hash.digest("hex") !== file.sha256) throw new Error();
    fs.renameSync(tmp, dest);
  } finally {
    fs.rmSync(tmp, { force: true });
  }
}

function createDialogue(root, request = fetch) {
  const dir = path.join(root, "models", "dialogue");
  const settings = path.join(root, "dialogue.json");
  const target = (file) => path.join(dir, file.sha256 + (file.role === "tokens" ? ".txt" : ".onnx"));
  const ready = (file) => fs.statSync(target(file), { throwIfNoEntry: false })?.size === file.bytes;
  const current = () => fs.existsSync(settings) ? selection(readJson(settings)) : null;
  let percent = null;

  return {
    status() {
      return {
        active: current()?.preference || null,
        percent,
        plans: plans.map((plan) => {
          const items = parts(plan, sources[0]);
          return {
            id: plan.id,
            name: plan.name,
            bytes: items.reduce((sum, file) => sum + file.bytes, 0),
            installed: items.every(ready),
            sources: sources.filter((source) => parts(plan, source).every((item) => item.url)),
          };
        }),
      };
    },
    config() {
      const active = current();
      if (!active) return null;
      if (!active.items.every(ready)) throw new Error("请在语音转写设置中重新下载多人模型");
      return {
        engine: active.plan.engine, count: active.preference.count,
        ...Object.fromEntries(active.items.map((file) => [file.role, target(file)])),
      };
    },
    async activate(input) {
      if (percent !== null) return { ok: false, message: "正在下载，请稍候" };
      if (input === null) {
        fs.rmSync(settings, { force: true });
        return { ok: true };
      }
      const selected = selection(input);
      if (!selected) return { ok: false, message: "请选择有效的模型、下载源和人数" };
      percent = 0;
      try {
        fs.mkdirSync(dir, { recursive: true });
        const missing = selected.items.filter((file) => !ready(file));
        const total = missing.reduce((sum, file) => sum + file.bytes, 0);
        let done = 0;
        for (const file of missing) {
          await download(file, target(file), (n) => {
            percent = Math.floor(100 * (done + n) / total);
          }, request);
          done += file.bytes;
        }
        writeJsonAtomic(settings, selected.preference);
        return { ok: true };
      } catch {
        return { ok: false, message: "下载或校验失败，请检查存储空间或切换下载源后重试。原设置已保留。" };
      } finally {
        percent = null;
      }
    },
  };
}

module.exports = { createDialogue };
