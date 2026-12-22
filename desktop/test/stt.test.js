"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");

process.env.TINGJI_STT_MOCK = "1";

const { MOCK_TRANSCRIPT, transcribeWavFile } = require("../lib/stt");
const { createDesktopApp } = require("../lib/service");
const { removeDir, tempDir } = require("./helpers");

test("TINGJI_STT_MOCK=1 returns the fixed sentence and does not load the model", async () => {
  const text = await transcribeWavFile(path.join(os.tmpdir(), "missing-tingji-audio.wav"), {
    cacheDir: path.join(os.tmpdir(), "tingji-models-must-not-download"),
    model: "Xenova/whisper-small",
  });
  assert.equal(text, "这是一段测试转写。");
  assert.equal(text, MOCK_TRANSCRIPT);
  const loaded = Object.keys(require.cache).some((item) => (
    item.includes(`${path.sep}@huggingface${path.sep}transformers`) || item.endsWith(`${path.sep}stt-runner.js`)
  ));
  assert.equal(loaded, false);
  assert.equal(fs.existsSync(path.join(os.tmpdir(), "tingji-models-must-not-download")), false);
});

test("mock transcription is stored on the note", async () => {
  const dir = tempDir();
  try {
    const app = createDesktopApp(dir);
    const created = app.saveRecording({ pcm: Buffer.alloc(32), durationMs: 800 });
    const result = await app.transcribeNote(created.note.id);
    assert.equal(result.ok, true);
    assert.equal(result.note.transcript, "这是一段测试转写。");
    assert.equal(result.note.transcriptStatus, "done");
    assert.equal(result.note.transcriptError, "");
    assert.equal(fs.existsSync(path.join(dir, "models")), false);
    assert.equal(fs.existsSync(path.join(dir, created.note.audioFile)), true);
  } finally {
    removeDir(dir);
  }
});

test("a manual save during transcription wins over the pending result", async () => {
  const dir = tempDir();
  try {
    const app = createDesktopApp(dir);
    const { note } = app.saveRecording({ pcm: Buffer.alloc(320) });
    const pending = app.transcribeNote(note.id);
    app.saveTranscript(note.id, "手工校对的文字");
    await pending;
    assert.equal(app.getNote(note.id).transcript, "手工校对的文字");
  } finally {
    removeDir(dir);
  }
});
