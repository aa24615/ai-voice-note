"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const { createMemoryIo } = require("../utils/memory-io");
const { chooseRecording, importAudio } = require("../utils/import-audio");
const { getNote, deleteNote, saveTranscript } = require("../utils/notes");
const { replaceRecording } = require("../utils/recordings");

const file = { name: "讨论.复盘.M4A", path: "wxfile://example", size: 2000 };

test("imported audio keeps its own format, title and private copy", async () => {
  const io = createMemoryIo();
  io.files.set(file.path, "original");
  const [a, b] = await Promise.all([
    importAudio(io, file, async () => 72000),
    importAudio(io, file, async () => 72000),
  ]);
  assert(await getNote(io, b.id));
  assert.notEqual(a.id, b.id);
  assert.equal(a.title, "讨论.复盘");
  assert.equal(a.titleEdited, true);
  assert.equal(a.audioFile, "recordings/" + a.id + ".m4a");
  assert.equal(a.durationMs, 72000);
  assert.equal(io.files.get(a.audioFile), "copied:" + file.path);
  assert.equal(await replaceRecording(io, { noteId: a.id }), null);
  await saveTranscript(io, a.id, "手动输入");
  assert.equal((await getNote(io, a.id)).transcriptStatus, "done");
  await deleteNote(io, a.id);
  assert(!io.files.has(a.audioFile));
  assert(io.files.has(b.audioFile));
  assert.equal(io.files.get(file.path), "original");
});

test("cancellation, invalid audio and failed storage leave no note or audio", async () => {
  const io = createMemoryIo();
  global.wx = { chooseMessageFile: ({ fail }) => fail({ errMsg: "chooseMessageFile:fail cancel" }) };
  try {
    assert.equal(await chooseRecording(), null);
  } finally {
    delete global.wx;
  }
  for (const extra of [{ name: "x.txt" }, { size: 0 }, { size: 52428801 }]) {
    await assert.rejects(importAudio(io, { ...file, ...extra }, async () => 500));
  }
  for (const ms of [NaN, 0, 3600001]) await assert.rejects(importAudio(io, file, async () => ms));
  io.writeTextAtomic = async () => { throw new Error("full"); };
  await assert.rejects(importAudio(io, file, async () => 500), /存储空间/);
  assert.equal(io.files.size, 0);
});
