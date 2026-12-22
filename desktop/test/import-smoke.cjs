"use strict";

// env -u ELECTRON_RUN_AS_NODE ./node_modules/.bin/electron test/import-smoke.cjs
const { app, BrowserWindow, ipcMain } = require("electron");
const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");
const { tempDir, removeDir } = require("./helpers");
const { createDesktopApp } = require("../lib/service");
const { encodeWav, decodeWav } = require("../lib/wav");

const dir = tempDir();
app.setPath("userData", dir);
process.env.TINGJI_STT_MOCK = "1";
app.on("quit", () => removeDir(dir));

async function run() {
  const service = createDesktopApp(path.join(dir, "data"));
  for (const [channel, method] of Object.entries({
    "notes:list": "listNotes", "notes:readAudio": "readAudio", "notes:saveRecording": "saveRecording",
    "notes:transcribe": "transcribeNote", "summary:profiles": "summaryProfiles",
  })) ipcMain.handle(channel, (_, ...args) => service[method](...args));
  const win = new BrowserWindow({
    width: 800, height: 600, show: false,
    webPreferences: { preload: path.resolve(__dirname, "../preload.js"), sandbox: true, contextIsolation: true },
  });
  const js = (code) => win.webContents.executeJavaScript(code);
  await win.loadFile(path.resolve(__dirname, "../renderer/index.html"));
  const wav = encodeWav(Int16Array.from({ length: 88200 }, (_, i) => i % 2 ? 0 : 16384), 44100);
  wav.writeUInt16LE(2, 22);
  wav.writeUInt32LE(44100 * 4, 28);
  wav.writeUInt16LE(4, 32);
  await js('const file = new File([Uint8Array.fromBase64("' + wav.toString("base64") + '")], "例会.一.WAV");');
  await js('importAudio(new File(["bad"],"bad.mp3"))');
  assert.equal(service.listNotes().length, 0);
  assert(await js('$("message-dialog").open && !recordBusy'));
  await js('$("message-ok").click(); $("search").value="无匹配"; changeFilters();');
  await js('const selection = new DataTransfer(); selection.items.add(file); $("audio-file").files=selection.files; $("audio-file").dispatchEvent(new Event("change"))');
  for (let i = 0; i < 100 && await js("recordBusy || transcribing.size"); i++) {
    await new Promise((resolve) => setTimeout(resolve, 30));
  }
  assert.equal(await js('$("audio-file").value'), "");
  const [note] = service.listNotes();
  assert.equal(note?.title, "例会.一");
  assert(note.titleEdited);
  assert.equal(note.durationMs, 1000);
  const audio = decodeWav(service.readAudio(note.id).audio);
  assert.equal(audio.samples.length, 16000);
  assert(Math.abs(audio.samples[1000] - 0.25) < 0.01);
  assert(await js('!$("search").value && !$("view-detail").hidden && $("detail-title").textContent==="例会.一"'));
  assert.equal(service.getNote(note.id).transcriptStatus, "done");
  await js('const dt = new DataTransfer(); dt.items.add(file); window.dispatchEvent(new DragEvent("drop", { dataTransfer: dt }))');
  for (let i = 0; i < 100 && await js("recordBusy || transcribing.size"); i++) {
    await new Promise((resolve) => setTimeout(resolve, 30));
  }
  assert.equal(service.listNotes().length, 2);
  assert.equal(new Set(service.listNotes().map(n => n.id)).size, 2);
  for (const source of process.argv.slice(2)) {
    const bytes = fs.readFileSync(source).toString("base64");
    const pcm = await js('decodeRecording(new File([Uint8Array.fromBase64("' + bytes + '")], ' +
      JSON.stringify(path.basename(source)) + ')).then(b=>b.length)');
    assert(pcm > 0);
    console.log(path.extname(source), pcm, "bytes");
  }
  console.log("PASS: invalid audio, stereo conversion, auto transcription (mock), search reset and duplicate drop");
}

app.whenReady().then(run).then(() => app.exit(0)).catch(error => {
  console.error(error);
  app.exit(1);
});
