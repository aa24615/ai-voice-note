"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { Readable } = require("node:stream");
const { createDialogue } = require("../lib/dialogue");
const { formatDialogue } = require("../lib/dialogue-runner");
const { files, plans } = require("../lib/dialogue-data/dialogue.json");
const { tempDir, removeDir } = require("./helpers");

test("speaker tags follow the first audible turn, even for sparse cluster IDs", () => {
  const segments = [
    { start: 62, end: 90, speaker: 8 },
    { start: 0, end: 1, speaker: 7 },
    { start: 7, end: 9, speaker: 2 },
    { start: 2.9, end: 5, speaker: 8 },
  ];
  const text = formatDialogue(segments, (t, end) => {
    assert.ok(end - t <= 25);
    return t ? String(t) : " ";
  });
  assert.equal(text, "[00:02] A：2.9\n[00:07] B：7\n[01:02] A：62 87");
  assert.equal(formatDialogue([], () => "无"), "");
});

test("catalog lists only complete sources and rejects arbitrary downloads", async (t) => {
  const dir = tempDir();
  t.after(() => removeDir(dir));
  let downloads = 0;
  const model = createDialogue(dir, () => { downloads++; });
  for (const f of Object.values(files)) {
    assert.match(f.sha256, /^[a-f0-9]{64}$/);
    assert.ok(f.bytes > 0);
    for (const url of Object.values(f.urls)) assert.match(url, /^https:\/\/(github.com|huggingface.co|modelscope.cn)\//);
  }
  const { plans: choices } = model.status();
  assert.equal(choices.length, 6);
  assert.ok(choices.every((p) => !p.installed && p.sources.length >= 2));
  const valid = { id: "zip-eres", source: "ms", count: -1 };
  for (const patch of [{ id: "sense-campMix" }, { id: "../test" }, { source: "file:///" }, { count: 0 }, { count: 11 }]) {
    assert.equal((await model.activate({ ...valid, ...patch })).ok, false);
  }
  assert.equal(downloads, 0);
  assert.equal(model.config(), null);
});

test("cached models switch offline and a bad replacement leaves the current plan intact", async (t) => {
  const dir = tempDir();
  t.after(() => removeDir(dir));
  const cache = path.join(dir, "models", "dialogue");
  fs.mkdirSync(cache, { recursive: true });
  for (const [role, key] of Object.entries(plans[0].files)) {
    const file = files[key];
    const dest = path.join(cache, file.sha256 + (role === "tokens" ? ".txt" : ".onnx"));
    fs.writeFileSync(dest, "");
    fs.truncateSync(dest, file.bytes);
  }
  let requests = 0;
  const model = createDialogue(dir, async (url) => {
    requests++;
    assert.equal(url, files.camp.urls.gh);
    return { ok: true, url, body: Readable.from([Buffer.from("broken")]) };
  });
  const choice = { id: "zip-eres", source: "ms", count: 3 };
  assert.ok((await model.activate(choice)).ok);
  assert.equal(requests, 0);
  assert.equal(model.config().count, 3);
  const failed = model.activate({ ...choice, id: "zip-camp" });
  assert.equal((await model.activate(null)).ok, false);
  assert.equal((await failed).ok, false);
  assert.equal(requests, 1);
  assert.deepEqual(createDialogue(dir).status().active, choice);
  assert.ok(fs.readdirSync(cache).every((name) => !name.endsWith(".part")));
  assert.ok((await model.activate(null)).ok);
  assert.equal(model.config(), null);
  assert.ok(model.status().plans[0].installed);
});
