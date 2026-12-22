"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { summaryTitle, formatDuration } = require("../lib/format");
const { decodeWav } = require("../lib/wav");
const { createDesktopApp } = require("../lib/service");
const { removeDir, tempDir } = require("./helpers");

test("notes can be created, edited, and deleted with the audio file", () => {
  const dir = tempDir();
  try {
    const app = createDesktopApp(dir);
    const older = app.saveRecording({
      pcm: Buffer.alloc(320),
      durationMs: 1500,
      createdAt: "2026-12-11T01:00:00.000Z",
    });
    const pcm = Buffer.alloc(4);
    pcm.writeInt16LE(16384, 0);
    pcm.writeInt16LE(-16384, 2);
    const newer = app.saveRecording({
      pcm,
      durationMs: 2500,
      createdAt: "2026-12-11T03:00:00.000Z",
    });
    assert.equal(older.ok, true);
    assert.equal(newer.ok, true);
    assert.equal(older.note.title, summaryTitle("", older.note.createdAt));
    assert.equal(older.note.audioFile, `recordings/${older.note.id}.wav`);
    assert.equal(older.note.audioFile.includes("\\"), false);
    assert.equal(older.note.transcriptStatus, "empty");
    assert.equal(older.note.summaryStatus, "empty");

    const listed = app.listNotes();
    assert.deepEqual(listed.map((note) => note.id), [newer.note.id, older.note.id]);
    assert.equal(listed[0].durationText, formatDuration(2500));

    const wav = fs.readFileSync(path.join(dir, newer.note.audioFile));
    assert.equal(wav.toString("ascii", 0, 4), "RIFF");
    assert.equal(wav.toString("ascii", 8, 12), "WAVE");
    assert.equal(wav.readUInt32LE(24), 16000);
    assert.equal(wav.readUInt16LE(22), 1);
    assert.equal(wav.readUInt16LE(34), 16);
    const decoded = decodeWav(wav);
    assert.ok(Math.abs(decoded.samples[0] - 0.5) < 0.001);
    assert.ok(Math.abs(decoded.samples[1] + 0.5) < 0.001);

    const saved = app.saveTranscript(older.note.id, "  手动转写  ");
    assert.equal(saved.note.transcript, "手动转写");
    assert.equal(saved.note.transcriptStatus, "done");
    const cleared = app.saveTranscript(older.note.id, " \n ");
    assert.equal(cleared.note.transcript, "");
    assert.equal(cleared.note.transcriptStatus, "empty");

    const removed = app.deleteNote(newer.note.id);
    assert.equal(removed.ok, true);
    assert.equal(fs.existsSync(path.join(dir, newer.note.audioFile)), false);
    assert.equal(app.getNote(newer.note.id), null);
    assert.equal(app.listNotes().some((note) => note.id === newer.note.id), false);
    assert.equal(fs.readdirSync(dir).some((name) => name.endsWith(".tmp")), false);
  } finally {
    removeDir(dir);
  }
});

test("an interrupted transcription is marked for retry on the next open", () => {
  const dir = tempDir();
  try {
    const app = createDesktopApp(dir);
    const created = app.saveRecording({ pcm: Buffer.alloc(32), durationMs: 400 });
    const notesFile = path.join(dir, "notes.json");
    const notes = JSON.parse(fs.readFileSync(notesFile, "utf8"));
    notes[0].transcriptStatus = "running";
    notes[0].transcript = "未完成";
    fs.writeFileSync(notesFile, JSON.stringify(notes));
    const reopened = createDesktopApp(dir);
    const note = reopened.getNote(created.note.id);
    assert.equal(note.transcript, "未完成");
    assert.equal(note.transcriptStatus, "error");
    assert.match(note.transcriptError, /重试/);
    assert.equal(app.saveRecording({ pcm: null }).ok, false);
  } finally {
    removeDir(dir);
  }
});

test("recording locations match saved WAVs and reject missing or unrelated files", () => {
  const dir = tempDir();
  try {
    const app = createDesktopApp(dir);
    const folder = app.recordingLocation();
    assert.equal(folder.path, path.join(dir, "recordings"));
    assert.ok(fs.statSync(folder.path).isDirectory());
    const { note } = app.saveRecording({ pcm: Buffer.alloc(32000) });
    const file = path.join(dir, note.audioFile);
    assert.equal(app.recordingLocation(note.id).path, file);
    assert.equal(app.readAudio(note.id).path, file);
    assert.equal(app.readAudio(note.id).audio.length, 32044);
    assert.equal(note.durationText, "00:01");
    assert.equal(app.recordingLocation(file).ok, false);
    fs.unlinkSync(file);
    assert.equal(app.recordingLocation(note.id).ok, false);
    assert.equal(app.readAudio(note.id).ok, false);
    const notes = path.join(dir, "notes.json");
    for (const audioFile of ["notes.json", "recordings/../outside.wav", "recordings/foo.txt"]) {
      fs.writeFileSync(notes, JSON.stringify([{ ...note, audioFile }]));
      assert.equal(app.recordingLocation(note.id).ok, false);
    }
  } finally {
    removeDir(dir);
  }
});

test("changing the local speech model leaves summary and sync settings untouched", () => {
  const dir = tempDir();
  try {
    const app = createDesktopApp(dir);
    const before = app.getSnapshot();
    assert.equal(app.saveSttModel("  local/model  ").model, "local/model");
    assert.deepEqual(app.getSnapshot(), { ...before, sttModel: "local/model" });
    app.saveSttModel("");
    assert.deepEqual(app.getSnapshot(), before);
  } finally {
    removeDir(dir);
  }
});

test("recording names and remarks survive reload and concurrent summary without renaming audio", async (t) => {
  const dir = tempDir();
  t.after(() => removeDir(dir));
  const app = createDesktopApp(dir);
  const { note } = app.saveRecording({ pcm: Buffer.alloc(256) });
  const file = path.join(dir, "notes.json");
  const [legacy] = JSON.parse(fs.readFileSync(file, "utf8"));
  delete legacy.titleEdited;
  delete legacy.remark;
  fs.writeFileSync(file, JSON.stringify([legacy]));
  const id = legacy.id;
  assert.equal(app.getNote(id).remark, "");
  assert.equal(app.getNote(id).titleEdited, false);
  assert.ok(app.saveRecordingInfo(id, null, "仅本机的备注").ok);
  assert.equal(app.getNote(id).titleEdited, false);
  app.saveTranscript(id, "讨论进度");
  await app.saveSettings({ openai: { apiKey: "test" } });
  let body;
  const fetchImpl = async (_, request) => {
    body = request.body;
    return new Response(JSON.stringify({ choices: [{ message: { content: "# 自动标题\n正文" } }] }));
  };
  const pending = app.summarizeNote(id, { fetchImpl });
  const saved = app.saveRecordingInfo(id, "  研发周会  ", "  北京\r\n参加人  ");
  assert.equal(saved.ok, true);
  assert.ok((await pending).ok);
  assert.ok(!body.includes("仅本机的备注"));
  const restarted = createDesktopApp(dir);
  const after = restarted.getNote(id);
  assert.equal(after.title, "研发周会");
  assert.equal(after.remark, "北京\n参加人");
  assert.equal(after.audioFile, legacy.audioFile);
  assert.ok(fs.existsSync(path.join(dir, after.audioFile)));
  assert.equal(after.transcript, "讨论进度");
  assert.equal(after.summary, "# 自动标题\n正文");
  assert.ok((await restarted.summarizeNote(id, { fetchImpl })).ok);
  assert.ok(!body.includes("北京") && !body.includes("研发周会"));
  assert.equal(restarted.getNote(id).title, "研发周会");
  assert.equal(restarted.saveRecordingInfo(id, " ", "").note.title, "自动标题");
  assert.equal(restarted.getNote(id).titleEdited, false);
  assert.equal(restarted.getNote(id).remark, "");
  assert.equal(restarted.saveRecordingInfo(id, "名".repeat(121), "").ok, false);
  assert.equal(restarted.saveRecordingInfo(id, "错误", "字".repeat(2001)).ok, false);
  assert.equal(restarted.getNote(id).title, "自动标题");
  assert.equal(restarted.saveRecordingInfo("missing", "标题", "").ok, false);
});
