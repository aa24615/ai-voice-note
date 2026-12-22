"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const { createMemoryIo } = require("../utils/memory-io.js");
const {
  blankNote,
  createNote,
  deleteNote,
  formatNoteTime,
  getNote,
  loadNotes,
  saveTranscript,
} = require("../utils/notes.js");
const { noteFromRecording, normalizeDuration, recordClock } = require("../utils/record-note.js");
const { replaceRecording, saveNewRecording } = require("../utils/recordings.js");
const { createNoteId } = require("../utils/ids.js");
const { parentPath } = require("../utils/paths.js");
const { MAX_RECORD_MS } = require("../utils/copy.js");

test("atomic write replaces the file and leaves no temp", async () => {
  const io = createMemoryIo();
  await io.writeTextAtomic("notes.json", "a");
  await io.writeTextAtomic("notes.json", "b");
  assert.equal(io.files.get("notes.json"), "b");
  for (const key of io.files.keys()) {
    assert.equal(key.includes(".tmp"), false, key);
  }
});

test("parent paths", () => {
  assert.equal(parentPath("notes.json"), "");
  assert.equal(parentPath("profiles/alice/settings.json"), "profiles/alice");
  assert.equal(parentPath("/root/notes.json"), "/root");
});

test("notes sort newest first and keep audio paths", async () => {
  const io = createMemoryIo();
  const newer = "2026-12-11T13:30:00.000Z";
  const older = "2026-12-10T13:30:00.000Z";
  await createNote(io, blankNote("old", older, 1000));
  await createNote(io, blankNote("new", newer, 12500));
  const notes = await loadNotes(io);
  assert.deepEqual(notes.map((note) => note.id), ["new", "old"]);
  assert.equal(notes[0].audioFile, "recordings/new.mp3");
  assert.equal(notes[0].title, `录音 ${formatNoteTime(newer)}`);
  assert.equal(notes[0].transcriptStatus, "empty");
  assert.equal(notes[0].summaryStatus, "empty");
  for (const key of io.files.keys()) {
    assert.equal(key.includes(".tmp"), false);
  }
});

test("manual transcript uses done only when text is non-empty", async () => {
  const io = createMemoryIo();
  await createNote(io, blankNote("n1", "2026-12-11T13:30:00.000Z", 1000));
  const saved = await saveTranscript(io, "n1", " 你好", "2026-12-11T14:00:00.000Z");
  assert.equal(saved.transcript, " 你好");
  assert.equal(saved.transcriptStatus, "done");
  assert.equal(saved.transcriptError, "");
  const cleared = await saveTranscript(io, "n1", "", "2026-12-11T15:00:00.000Z");
  assert.equal(cleared.transcriptStatus, "empty");
  assert.equal(cleared.createdAt, "2026-12-11T13:30:00.000Z");
});

test("corrupt notes are not overwritten", async () => {
  const io = createMemoryIo();
  await io.writeTextAtomic("notes.json", "{");
  await assert.rejects(() => loadNotes(io), /笔记读取失败/);
  assert.equal(io.files.get("notes.json"), "{");
});

test("delete removes the note and the audio file", async () => {
  const io = createMemoryIo();
  await createNote(io, blankNote("n1", "2026-12-11T13:30:00.000Z", 1000));
  await io.copyFile("/tmp/a.mp3", "recordings/n1.mp3");
  const removed = await deleteNote(io, "n1");
  assert.equal(removed.id, "n1");
  assert.equal(await getNote(io, "n1"), null);
  assert.equal(io.files.has("recordings/n1.mp3"), false);
  assert.equal(await deleteNote(io, "missing"), null);
});

test("recording files are copied into recordings/<id>.mp3", async () => {
  const io = createMemoryIo();
  const note = await saveNewRecording(io, {
    id: "rec1",
    createdAt: "2026-12-11T13:30:00.000Z",
    durationMs: 1500,
    tempFilePath: "/tmp/wxfile.mp3",
    transcript: "你好听记",
    pluginUsed: true,
  });
  assert.equal(note.transcriptStatus, "done");
  assert.equal(note.transcript, "你好听记");
  assert.equal(io.files.get("recordings/rec1.mp3"), "copied:/tmp/wxfile.mp3");
  const replaced = await replaceRecording(io, {
    noteId: "rec1",
    durationMs: 2000,
    tempFilePath: "/tmp/next.mp3",
    transcript: "",
    pluginUsed: true,
    updatedAt: "2026-12-11T13:40:00.000Z",
  });
  assert.equal(replaced.transcriptStatus, "error");
  assert.equal(replaced.transcriptError, "没有识别到文字");
  assert.equal(replaced.title, note.title);
  assert.equal(replaced.createdAt, note.createdAt);
  assert.equal(io.files.get("recordings/rec1.mp3"), "copied:/tmp/next.mp3");
});

test("plain recorder keeps the file and leaves transcript empty", () => {
  const note = noteFromRecording({
    id: "x",
    createdAt: "2026-12-11T13:30:00.000Z",
    durationMs: 10,
    pluginUsed: false,
    transcript: "不应写入",
  });
  assert.equal(note.transcript, "");
  assert.equal(note.transcriptStatus, "empty");
  assert.equal(note.audioFile, "recordings/x.mp3");
});

test("duration and countdown stay within 60 seconds", () => {
  assert.equal(MAX_RECORD_MS, 60000);
  assert.equal(normalizeDuration(5000, 5000), 5000);
  assert.equal(normalizeDuration(10, 10000), 10000);
  assert.equal(normalizeDuration(0, 4000), 4000);
  assert.equal(normalizeDuration(90000, 90000), 60000);
  assert.deepEqual(recordClock(0), { elapsedText: "00:00", remainText: "01:00" });
  assert.deepEqual(recordClock(5000), { elapsedText: "00:05", remainText: "00:55" });
});

test("createNoteId returns a uuid", async () => {
  const id = await createNoteId();
  assert.match(id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
});

test("list editor supports save, cancel and returning to automatic titles", async (t) => {
  const io = createMemoryIo();
  const note = blankNote("edit", "2026-12-11T13:30:00.000Z", 2500);
  delete note.titleEdited;
  delete note.remark;
  await createNote(io, note);
  let page;
  global.getApp = () => ({ io });
  global.Page = (spec) => { page = { ...spec, setData(patch) { Object.assign(this.data, patch); } }; };
  t.after(() => { delete global.Page; delete global.getApp; });
  require("../pages/index/index.js");
  await page.reload();
  const start = () => page.editInfo({ currentTarget: { dataset: { id: "edit" } } });
  start();
  page.changeName({ detail: { value: "取消修改" } });
  page.cancelInfo();
  assert.equal((await getNote(io, "edit")).title, note.title);
  start();
  page.changeName({ detail: { value: "部门周会" } });
  page.changeRemark({ detail: { value: "仅自己可见\n本周" } });
  await page.saveInfo();
  assert.equal(page.data.notes[0].remark, "仅自己可见\n本周");
  const { summarizeNote } = require("../utils/summary-run.js");
  await require("../utils/settings-store.js").savePatch(io, "", { openai: { apiKey: "test" } });
  let request;
  const result = await summarizeNote({
    io, username: "", noteId: "edit", transcript: "讨论交付",
    postChat: async ({ body }) => {
      request = JSON.stringify(body);
      return { status: 200, body: { choices: [{ message: { content: "# 交付计划" } }] } };
    },
  });
  assert.equal(result.note.title, "部门周会");
  assert.ok(!request.includes("仅自己可见"));
  assert.equal(result.note.audioFile, note.audioFile);
  start();
  page.changeName({ detail: { value: "" } });
  page.changeRemark({ detail: { value: "" } });
  await page.saveInfo();
  assert.equal(page.data.notes[0].title, "交付计划");
  assert.equal(page.data.notes[0].remark, "");
  assert.equal((await getNote(io, "edit")).titleEdited, false);
});
