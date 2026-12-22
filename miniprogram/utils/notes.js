"use strict";

const { formatDuration, summaryTitle, recordingEdits } = require("./format.js");
const { NOTES_FILE, audioRelativePath } = require("./paths.js");

function sortNotes(notes) {
  return notes.slice().sort((left, right) => {
    const a = typeof left.createdAt === "string" ? left.createdAt : "";
    const b = typeof right.createdAt === "string" ? right.createdAt : "";
    if (a === b) return String(left.id).localeCompare(String(right.id));
    return a < b ? 1 : -1;
  });
}

function formatNoteTime(iso) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (value) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function presentNote(note) {
  return Object.assign({}, note, {
    timeText: formatNoteTime(note.createdAt),
    durationText: formatDuration(note.durationMs),
  });
}

function blankNote(id, createdAt, durationMs) {
  return {
    id,
    title: summaryTitle("", createdAt),
    titleEdited: false,
    remark: "",
    createdAt,
    updatedAt: createdAt,
    durationMs: Math.max(0, Math.round(Number(durationMs) || 0)),
    audioFile: audioRelativePath(id),
    transcript: "",
    transcriptStatus: "empty",
    transcriptError: "",
    summary: "",
    summaryStatus: "empty",
    summaryError: "",
    summaryModel: "",
  };
}

async function loadNotes(io) {
  const text = await io.readText(NOTES_FILE);
  if (text == null || text === "") return [];
  let data;
  try {
    data = JSON.parse(text);
  } catch (err) {
    throw new Error("笔记读取失败");
  }
  if (!Array.isArray(data)) throw new Error("笔记读取失败");
  return sortNotes(data.map((note) => ({
    ...note, titleEdited: note.titleEdited === true,
    remark: typeof note.remark === "string" ? note.remark : "",
  })));
}

async function saveNotes(io, notes) {
  const sorted = sortNotes(notes);
  await io.writeTextAtomic(NOTES_FILE, JSON.stringify(sorted));
  return sorted;
}

async function getNote(io, id) {
  const notes = await loadNotes(io);
  for (let i = 0; i < notes.length; i += 1) {
    if (notes[i].id === id) return notes[i];
  }
  return null;
}

async function createNote(io, note) {
  const notes = await loadNotes(io);
  notes.push(note);
  await saveNotes(io, notes);
  return note;
}

// 列表编辑和后台总结可能同时写同一个 notes.json。
const updates = new WeakMap();
function updateNote(io, id, patch) {
  const previous = updates.get(io) || Promise.resolve();
  const next = previous.then(() => applyUpdate(io, id, patch));
  updates.set(io, next.catch(() => {}));
  return next;
}

async function applyUpdate(io, id, patch) {
  const notes = await loadNotes(io);
  const index = notes.findIndex((note) => note.id === id);
  if (index < 0) return null;
  const current = notes[index];
  const next = Object.assign({}, current, typeof patch === "function" ? patch(current) : patch, {
    id: current.id,
    createdAt: current.createdAt,
  });
  notes[index] = next;
  await saveNotes(io, notes);
  return next;
}

function saveRecordingInfo(io, id, title, remark, now) {
  return updateNote(io, id, (note) => ({
    ...recordingEdits(note, title, remark), updatedAt: nowIso(now),
  }));
}

function nowIso(now) {
  return typeof now === "string" && now ? now : new Date().toISOString();
}

async function saveTranscript(io, id, transcript, now) {
  const text = typeof transcript === "string" ? transcript : "";
  return updateNote(io, id, {
    transcript: text,
    transcriptStatus: text.length > 0 ? "done" : "empty",
    transcriptError: "",
    updatedAt: nowIso(now),
  });
}

async function deleteNote(io, id) {
  const notes = await loadNotes(io);
  const note = notes.find((item) => item.id === id);
  if (!note) return null;
  await saveNotes(io, notes.filter((item) => item.id !== id));
  if (note.audioFile) await io.remove(note.audioFile);
  return note;
}

module.exports = {
  blankNote,
  createNote,
  deleteNote,
  formatNoteTime,
  getNote,
  loadNotes,
  presentNote,
  saveNotes,
  saveRecordingInfo,
  saveTranscript,
  sortNotes,
  updateNote,
};
