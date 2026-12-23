"use strict";

// Electron 内置模拟麦克风，隔离于用户录音和配置。
const { app, BrowserWindow, powerSaveBlocker } = require("electron");
const assert = require("node:assert/strict");
const { tempDir, removeDir } = require("./helpers");
const { setTimeout: wait } = require("node:timers/promises");
const dir = tempDir();
app.setPath("appData", dir);
app.setPath("userData", dir);
app.commandLine.appendSwitch("use-fake-device-for-media-stream");
app.commandLine.appendSwitch("use-fake-ui-for-media-stream");
process.env.TINGJI_STT_MOCK = "1";
let blocker;
const start = powerSaveBlocker.start.bind(powerSaveBlocker);
powerSaveBlocker.start = mode => {
  assert.equal(mode, "prevent-app-suspension");
  return blocker = start(mode);
};
app.on("quit", () => removeDir(dir));

async function check(win) {
  const js = code => win.webContents.executeJavaScript(code);
  await js("toggleRecording()");
  assert.equal(await js("!!recorder"), true);
  assert.ok(powerSaveBlocker.isStarted(blocker));
  win.hide();
  await wait(600);
  const before = await js("recorder.samples");
  await wait(1800);
  const after = await js("recorder.samples");
  assert.ok(after - before > 16000, "隐藏窗口后仍应持续采集");
  await js('$("pause-record").click()');
  const paused = await js("recorder.samples");
  await wait(400);
  assert.equal(await js("recorder.samples"), paused);
  await js('$("pause-record").click()');
  await wait(500);
  assert.ok(await js("recorder.samples") > paused);
  await js("toggleRecording()");
  assert.ok(!powerSaveBlocker.isStarted(blocker));
  assert.ok(await js("notes.length === 1 && notes[0].durationMs > 1500 && !recorder"));
  await js("toggleRecording()");
  await wait(600);
  await js('showMessage("测试"); recorder.stream.getAudioTracks()[0].dispatchEvent(new Event("ended"))');
  for (let i = 0; i < 50 && await js("recordBusy"); i++) await wait(20);
  assert.ok(!powerSaveBlocker.isStarted(blocker));
  assert.ok(await js("notes.length === 2 && !recorder"));
  await js('$("message-ok").click(); toggleRecording()');
  await wait(600);
  win.destroy();
  for (let i = 0; i < 50 && powerSaveBlocker.isStarted(blocker); i++) await wait(20);
  assert.ok(!powerSaveBlocker.isStarted(blocker));
  const notes = require("../lib/store").createStore(dir).listNotes();
  assert.equal(notes.length, 3);
  console.log("PASS: background samples, pause/resume, stop, mic interruption, window destruction and sleep blocker cleanup");
}
app.once("browser-window-created", (_, win) => {
  win.webContents.once("did-finish-load", () => {
    check(win).then(() => app.exit(0)).catch(e => { console.error(e); app.exit(1); });
  });
});
require("../main");
