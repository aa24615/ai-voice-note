"use strict";

const { importedTitle } = require("./format.js");
const { createNoteId } = require("./ids.js");
const { blankNote, createNote } = require("./notes.js");

const formats = ["mp3", "m4a", "aac", "wav"];
const invalid = "无法播放这个文件，请检查录音是否完整，或转为 MP3 后重试。";

function chooseRecording() {
  return new Promise((resolve, reject) => {
    wx.chooseMessageFile({
      count: 1,
      type: "file",
      extension: formats,
      success: (result) => resolve(result.tempFiles[0]),
      fail: (error) => {
        if (/cancel/i.test(error.errMsg || "")) resolve(null);
        else reject(new Error("无法打开聊天文件，请在微信中重新选择音频文件。"));
      },
    });
  });
}

// 部分设备在 onCanplay 回调之后才填充 duration，不需要开始播放。
function readDuration(path) {
  return new Promise((resolve, reject) => {
    const audio = wx.createInnerAudioContext();
    let poll;
    let done = false;
    const timeout = setTimeout(() => finish(0), 12000);
    function finish(seconds) {
      if (done) return;
      done = true;
      clearTimeout(timeout);
      clearInterval(poll);
      audio.destroy();
      if (seconds > 0) resolve(Math.round(seconds * 1000));
      else reject(new Error(invalid));
    }
    function check() {
      const seconds = audio.duration;
      if (Number.isFinite(seconds) && seconds > 0) finish(seconds);
    }
    audio.onError(() => finish(0));
    audio.onCanplay(() => {
      if (done || poll) return;
      poll = setInterval(check, 100);
      check();
    });
    audio.src = path;
  });
}

async function importAudio(io, file, duration = readDuration) {
  const name = String(file.name || "");
  const ext = name.slice(name.lastIndexOf(".") + 1).toLowerCase();
  if (!file.path || !name.includes(".") || !formats.includes(ext)) {
    throw new Error("请选择 MP3、M4A、AAC 或 WAV 录音。");
  }
  if (!file.size) throw new Error("录音文件为空。");
  if (file.size > 50 * 1024 * 1024) throw new Error("录音超过 50 MiB，请分段后再导入。");
  const ms = await duration(file.path);
  if (!Number.isFinite(ms) || ms <= 0) throw new Error(invalid);
  if (ms > 3600000) throw new Error("录音超过 60 分钟，请分段后再导入。");
  const id = await createNoteId();
  const note = blankNote(id, new Date().toISOString(), ms);
  const title = importedTitle(name);
  if (title) {
    note.title = title;
    note.titleEdited = true;
  }
  note.imported = true;
  note.audioFile = "recordings/" + id + "." + ext;
  try {
    await io.copyFile(file.path, note.audioFile);
    await createNote(io, note);
  } catch {
    await io.remove(note.audioFile).catch(() => {});
    throw new Error("导入失败，请检查小程序存储空间后重试。");
  }
  return note;
}

module.exports = { chooseRecording, importAudio };
