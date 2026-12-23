"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { createId, summaryTitle, importedTitle } = require("./format");
const { applySettings, createEmptyPayload } = require("./sync-payload");
const { readJson, writeJsonAtomic } = require("./atomic");
const { writeWavFile, toPcmBuffer, SAMPLE_RATE } = require("./wav");
const { createRecording, recoverRecordings } = require("./live-recording");
const { DEFAULT_STT_MODEL } = require("./constants");

const STATUSES = new Set(["empty", "running", "done", "error"]);

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function emptySession() {
  return { serverUrl: "", token: "", username: "", revision: 0 };
}

function profileFile(rootDir, username) {
  return path.join(rootDir, "profiles", encodeURIComponent(username), "settings.json");
}

function normalizeStatus(value) {
  return STATUSES.has(value) ? value : "empty";
}

function normalizeNote(note) {
  const createdAt = String(note.createdAt || "");
  return {
    id: String(note.id || ""),
    title: String(note.title || summaryTitle("", createdAt)),
    titleEdited: note.titleEdited === true,
    remark: typeof note.remark === "string" ? note.remark : "",
    createdAt,
    updatedAt: String(note.updatedAt || createdAt),
    durationMs: Math.max(0, Math.round(Number(note.durationMs) || 0)),
    audioFile: String(note.audioFile || "").replace(/\\/g, "/"),
    transcript: String(note.transcript || ""),
    transcriptStatus: normalizeStatus(note.transcriptStatus),
    transcriptError: String(note.transcriptError || ""),
    summary: String(note.summary || ""),
    summaryStatus: normalizeStatus(note.summaryStatus),
    summaryError: String(note.summaryError || ""),
    summaryModel: String(note.summaryModel || ""),
  };
}

function createStore(rootDir) {
  const notesFile = path.join(rootDir, "notes.json");
  const sessionFile = path.join(rootDir, "session.json");
  const anonymousFile = path.join(rootDir, "settings.json");
  const sttFile = path.join(rootDir, "stt.json");
  fs.mkdirSync(rootDir, { recursive: true });

  function readNotes() {
    if (!fs.existsSync(notesFile)) return [];
    const parsed = readJson(notesFile);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item) => item && typeof item === "object").map(normalizeNote);
  }

  function writeNotes(notes) {
    writeJsonAtomic(notesFile, notes.map(normalizeNote));
  }

  function readSession() {
    if (!fs.existsSync(sessionFile)) return emptySession();
    const parsed = readJson(sessionFile);
    const revision = Number(parsed && parsed.revision);
    return {
      serverUrl: parsed && typeof parsed.serverUrl === "string" ? parsed.serverUrl : "",
      token: parsed && typeof parsed.token === "string" ? parsed.token : "",
      username: parsed && typeof parsed.username === "string" ? parsed.username : "",
      revision: Number.isInteger(revision) && revision >= 0 ? revision : 0,
    };
  }

  function updateSession(patch) {
    const current = readSession();
    const revision = patch.revision !== undefined ? Number(patch.revision) : current.revision;
    const next = {
      serverUrl: patch.serverUrl !== undefined ? String(patch.serverUrl) : current.serverUrl,
      token: patch.token !== undefined ? String(patch.token) : current.token,
      username: patch.username !== undefined ? String(patch.username) : current.username,
      revision: Number.isInteger(revision) && revision >= 0 ? revision : 0,
    };
    writeJsonAtomic(sessionFile, next);
    return next;
  }

  function readSettingsFile(filePath) {
    if (!fs.existsSync(filePath)) return null;
    const parsed = readJson(filePath);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    return applySettings(parsed, {});
  }

  function resolveAudio(audioFile) {
    const recordings = path.resolve(rootDir, "recordings");
    const resolved = path.resolve(rootDir, String(audioFile || ""));
    const relative = path.relative(recordings, resolved);
    if (!relative || relative.startsWith("..") || path.isAbsolute(relative)) {
      throw new Error("录音路径无效");
    }
    return resolved;
  }

  function recoverInterrupted() {
    const notes = readNotes();
    let changed = false;
    for (const note of notes) {
      if (note.transcriptStatus === "running") {
        note.transcriptStatus = "error";
        note.transcriptError = note.transcriptError || "转写已中断，请重试";
        changed = true;
      }
      if (note.summaryStatus === "running") {
        note.summaryStatus = "error";
        note.summaryError = note.summaryError || "总结已中断，请重试";
        changed = true;
      }
    }
    if (changed) writeNotes(notes);
  }

  function savePart({ id, createdAt, durationMs }) {
    const note = normalizeNote({ id, createdAt, durationMs, audioFile: `recordings/${id}.wav` });
    writeNotes([...readNotes(), note]);
    return note;
  }

  recoverInterrupted();
  const directory = path.join(rootDir, "recordings");
  if (fs.lstatSync(directory, { throwIfNoEntry: false })?.isDirectory()) {
    recoverRecordings(directory, savePart);
  }

  return {
    rootDir,
    readSession,
    updateSession,
    recoverInterrupted,
    hasProfile(username) {
      return Boolean(username) && fs.existsSync(profileFile(rootDir, username));
    },
    readProfile(username) {
      return readSettingsFile(profileFile(rootDir, username));
    },
    writeProfile(username, settings) {
      writeJsonAtomic(profileFile(rootDir, username), applySettings(settings, {}));
    },
    hasAnonymous() {
      return fs.existsSync(anonymousFile);
    },
    readAnonymous() {
      return readSettingsFile(anonymousFile);
    },
    writeAnonymous(settings) {
      writeJsonAtomic(anonymousFile, applySettings(settings, {}));
    },
    currentSettings() {
      const session = readSession();
      if (session.username) {
        if (fs.existsSync(profileFile(rootDir, session.username))) {
          return readSettingsFile(profileFile(rootDir, session.username));
        }
        return createEmptyPayload();
      }
      return readSettingsFile(anonymousFile) || createEmptyPayload();
    },
    getSttModel() {
      if (!fs.existsSync(sttFile)) return DEFAULT_STT_MODEL;
      const parsed = readJson(sttFile);
      const model = parsed && typeof parsed.model === "string" ? parsed.model.trim() : "";
      return model || DEFAULT_STT_MODEL;
    },
    setSttModel(model) {
      const trimmed = String(model || "").trim() || DEFAULT_STT_MODEL;
      writeJsonAtomic(sttFile, { model: trimmed });
      return trimmed;
    },
    listNotes() {
      return readNotes().sort((left, right) => {
        if (left.createdAt === right.createdAt) return 0;
        return left.createdAt < right.createdAt ? 1 : -1;
      });
    },
    getNote(id) {
      return readNotes().find((note) => note.id === id) || null;
    },
    startRecording() {
      return createRecording(this.recordingDirectory(), savePart);
    },
    createNote({ pcm, durationMs, createdAt, importName } = {}) {
      const bytes = toPcmBuffer(pcm);
      if (!bytes?.length || bytes.length % 2) {
        const error = new Error("没有录音数据");
        error.code = "NO_AUDIO";
        throw error;
      }
      const id = createId();
      const stamp = createdAt || new Date().toISOString();
      const audioFile = `recordings/${id}.wav`;
      const file = path.join(this.recordingDirectory(), `${id}.wav`);
      const title = importedTitle(importName);
      const computed = Math.round((bytes.length / 2 / SAMPLE_RATE) * 1000);
      const note = normalizeNote({
        id,
        title: title || summaryTitle("", stamp),
        titleEdited: Boolean(title),
        createdAt: stamp,
        updatedAt: stamp,
        durationMs: Number.isFinite(Number(durationMs)) ? Number(durationMs) : computed,
        audioFile,
        transcript: "",
        transcriptStatus: "empty",
        transcriptError: "",
        summary: "",
        summaryStatus: "empty",
        summaryError: "",
        summaryModel: "",
      });
      const notes = readNotes();
      notes.push(note);
      writeWavFile(file, bytes, SAMPLE_RATE);
      try {
        writeNotes(notes);
      } catch (error) {
        fs.rmSync(file, { force: true });
        throw error;
      }
      return clone(note);
    },
    updateNote(id, patch) {
      const notes = readNotes();
      const index = notes.findIndex((note) => note.id === id);
      if (index < 0) {
        const error = new Error("找不到这条录音");
        error.code = "NOT_FOUND";
        throw error;
      }
      const next = normalizeNote({
        ...notes[index],
        ...(typeof patch === "function" ? patch(notes[index]) : patch),
        id: notes[index].id,
        audioFile: notes[index].audioFile,
        createdAt: notes[index].createdAt,
        updatedAt: new Date().toISOString(),
      });
      notes[index] = next;
      writeNotes(notes);
      return clone(next);
    },
    deleteNote(id) {
      const notes = readNotes();
      const note = notes.find((item) => item.id === id);
      if (!note) {
        const error = new Error("找不到这条录音");
        error.code = "NOT_FOUND";
        throw error;
      }
      try {
        fs.rmSync(resolveAudio(note.audioFile), { force: true });
      } catch (error) {
        if (error.code !== "ENOENT" && error.message !== "录音路径无效") throw error;
      }
      writeNotes(notes.filter((item) => item.id !== id));
      return clone(note);
    },
    recordingDirectory() {
      const directory = path.join(rootDir, "recordings");
      fs.mkdirSync(directory, { recursive: true });
      if (!fs.lstatSync(directory).isDirectory()) throw new Error("录音目录无效");
      return directory;
    },
    recordingFile(id) {
      const note = this.getNote(id);
      if (!note) throw new Error("找不到这条录音");
      const file = resolveAudio(note.audioFile);
      if (path.dirname(file) !== this.recordingDirectory() || !file.endsWith(".wav")) {
        throw new Error("录音路径无效");
      }
      if (!fs.lstatSync(file, { throwIfNoEntry: false })?.isFile()) throw new Error("找不到录音文件");
      return file;
    },
    readAudio(id) {
      const file = this.recordingFile(id);
      return { audio: fs.readFileSync(file), path: file };
    },
  };
}

module.exports = {
  createStore,
};
