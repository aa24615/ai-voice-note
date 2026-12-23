"use strict";

const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("tingji", {
  isMac: process.platform === "darwin",
  openSettings: (section) => ipcRenderer.send("settings:open", section),
  github: (action) => ipcRenderer.invoke("about:github", action),
  onSection: (callback) => {
    ipcRenderer.on("settings:section", (_event, section) => callback(section));
  },
  listNotes: () => ipcRenderer.invoke("notes:list"),
  saveSttModel: (model) => ipcRenderer.invoke("settings:stt", model),
  dialogueStatus: () => ipcRenderer.invoke("dialogue:status"),
  activateDialogue: (choice) => ipcRenderer.invoke("dialogue:activate", choice),
  recordingDirectory: () => ipcRenderer.invoke("recordings:directory"),
  showRecording: (id) => ipcRenderer.invoke("recordings:show", id),
  getSnapshot: () => ipcRenderer.invoke("app:getSnapshot"),
  startRecording: () => ipcRenderer.invoke("capture:start"),
  appendRecording: (pcm) => ipcRenderer.invoke("capture:append", pcm),
  finishRecording: () => ipcRenderer.invoke("capture:finish"),
  saveRecording: (payload) => ipcRenderer.invoke("notes:saveRecording", payload),
  transcribe: (id) => ipcRenderer.invoke("notes:transcribe", id),
  saveTranscript: (id, text) => ipcRenderer.invoke("notes:saveTranscript", id, text),
  saveRecordingInfo: (id, title, remark) => ipcRenderer.invoke("notes:saveInfo", id, title, remark),
  deleteNote: (id) => ipcRenderer.invoke("notes:delete", id),
  summaryProfiles: () => ipcRenderer.invoke("summary:profiles"),
  summarize: (id, profileId, model) => ipcRenderer.invoke("notes:summarize", id, profileId, model),
  readAudio: (id) => ipcRenderer.invoke("notes:readAudio", id),
  setServerUrl: (url) => ipcRenderer.invoke("server:setUrl", url),
  restoreOfficialServer: () => ipcRenderer.invoke("server:restoreOfficial"),
  register: (input) => ipcRenderer.invoke("auth:register", input),
  login: (input) => ipcRenderer.invoke("auth:login", input),
  logout: () => ipcRenderer.invoke("auth:logout"),
  saveSettings: (patch, password) => ipcRenderer.invoke("settings:save", patch, password),
  uploadConfig: (password) => ipcRenderer.invoke("settings:upload", password),
  downloadConfig: (password) => ipcRenderer.invoke("settings:download", password),
  resolveConflict: (choice, password) => ipcRenderer.invoke("settings:resolveConflict", choice, password),
  onSummaryProgress: (callback) => {
    const listener = (_event, data) => callback(data);
    ipcRenderer.on("summary-progress", listener);
    return () => ipcRenderer.removeListener("summary-progress", listener);
  },
  onRecordShortcut: (callback) => {
    const listener = () => callback();
    ipcRenderer.on("shortcut-record", listener);
    return () => ipcRenderer.removeListener("shortcut-record", listener);
  },
});
