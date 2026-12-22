"use strict";

const { createNoteId } = require("./ids.js");
const { createNote, getNote, updateNote } = require("./notes.js");
const { noteFromRecording } = require("./record-note.js");

async function saveNewRecording(io, input) {
  const id = input.id || await createNoteId();
  const createdAt = input.createdAt || new Date().toISOString();
  const note = noteFromRecording({
    id,
    createdAt,
    durationMs: input.durationMs,
    transcript: input.transcript,
    pluginUsed: input.pluginUsed,
    recognizeError: input.recognizeError,
  });
  await io.copyFile(input.tempFilePath, note.audioFile);
  await createNote(io, note);
  return note;
}

async function replaceRecording(io, input) {
  const existing = await getNote(io, input.noteId);
  if (!existing || existing.imported) return null;
  const recorded = noteFromRecording({
    id: existing.id,
    createdAt: existing.createdAt,
    durationMs: input.durationMs,
    transcript: input.transcript,
    pluginUsed: input.pluginUsed,
    recognizeError: input.recognizeError,
  });
  await io.copyFile(input.tempFilePath, existing.audioFile);
  const updatedAt = input.updatedAt || new Date().toISOString();
  return updateNote(io, existing.id, {
    durationMs: recorded.durationMs,
    transcript: recorded.transcript,
    transcriptStatus: recorded.transcriptStatus,
    transcriptError: recorded.transcriptError,
    updatedAt,
  });
}

module.exports = {
  replaceRecording,
  saveNewRecording,
};
