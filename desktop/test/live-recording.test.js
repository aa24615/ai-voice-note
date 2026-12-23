"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { tempDir, removeDir } = require("./helpers");
const { createStore } = require("../lib/store");
const { createRecording } = require("../lib/live-recording");

function setup(t) {
  const dir = tempDir();
  t.after(() => removeDir(dir));
  return createStore(dir);
}

test("one live stream passes 60 minutes without restarting or losing a frame", t => {
  const store = setup(t);
  const capture = store.startRecording();
  const block = Buffer.alloc(32000);
  for (let second = 0; second < 3601; second++) {
    block.writeUInt32LE(second);
    capture.append(block);
  }
  const result = capture.finish();
  assert.ok(result.ok);
  assert.deepEqual(result.notes.map(n => n.durationMs), [1800000, 1800000, 1000]);
  for (const [i, note] of result.notes.entries()) {
    const fd = fs.openSync(store.recordingFile(note.id), "r");
    const header = Buffer.alloc(48);
    fs.readSync(fd, header);
    fs.closeSync(fd);
    assert.equal(header.readUInt32LE(40), note.durationMs * 32);
    assert.equal(header.readUInt32LE(44), i * 1800);
  }
  assert.throws(() => capture.append(block));
});

test("split inside a callback preserves order, and exact boundaries do not add empty notes", t => {
  const store = setup(t);
  const capture = createRecording(store.recordingDirectory(), note => note, 8);
  const bytes = Buffer.from(Array.from({ length: 24 }, (_, i) => i));
  capture.append(bytes.subarray(0, 6));
  capture.append(bytes.subarray(6));
  const result = capture.finish();
  assert.equal(result.notes.length, 3);
  assert.deepEqual(Buffer.concat(result.notes.map(n =>
    fs.readFileSync(path.join(store.recordingDirectory(), n.id + ".wav")).subarray(44))), bytes);
  assert.equal(store.startRecording().finish().ok, false);
});

test("index failure retains recoverable data, startup repairs the WAV once", t => {
  const store = setup(t);
  const dir = store.recordingDirectory();
  const capture = createRecording(dir, () => { throw new Error("disk full"); });
  const pcm = Buffer.alloc(3200, 7);
  capture.append(pcm);
  assert.equal(capture.finish().ok, false);
  const file = path.join(dir, fs.readdirSync(dir)[0]);
  const fd = fs.openSync(file, "r+");
  fs.writeSync(fd, Buffer.alloc(44));
  fs.closeSync(fd);
  fs.appendFileSync(file, Buffer.from([99]));
  const [note] = createStore(store.rootDir).listNotes();
  assert.equal(note.durationMs, 100);
  const bytes = store.readAudio(note.id).audio;
  assert.equal(bytes.readUInt32LE(40), pcm.length);
  assert.deepEqual(bytes.subarray(44), pcm);
  assert.equal(createStore(store.rootDir).listNotes().length, 1);
});
