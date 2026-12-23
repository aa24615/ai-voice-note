"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { app, BrowserWindow, Menu, clipboard, ipcMain, session, shell, powerSaveBlocker } = require("electron");
const { createDesktopApp } = require("./lib/service");

app.setName("AI声记");
// 升级时原地读取旧版数据，避免改名后录音、模型和账号配置被分到两个目录。
const legacyData = path.join(app.getPath("appData"), "听记");
if (fs.existsSync(legacyData)) app.setPath("userData", legacyData);
app.setAppUserModelId("app.tingji");

let mainWindow = null;
let settingsWindow = null;
const mac = process.platform === "darwin";
let desktop = null;

function getDesktop() {
  if (!desktop) desktop = createDesktopApp(app.getPath("userData"));
  return desktop;
}

async function invoke(work) {
  try {
    return await work();
  } catch {
    return { ok: false, message: "操作失败" };
  }
}

function installPermissions() {
  const current = session.defaultSession;
  current.setPermissionRequestHandler((_webContents, permission, callback) => {
    callback(permission === "media");
  });
  current.setPermissionCheckHandler((_webContents, permission) => permission === "media");
  if (typeof current.setDevicePermissionHandler === "function") {
    current.setDevicePermissionHandler((details) => details.deviceType === "microphone");
  }
}

function installMenu() {
  const template = [];
  if (process.platform === "darwin") {
    template.push({
      label: "AI声记",
      submenu: [
        { label: "关于AI声记", click: () => openSettings("about") },
        { label: "设置…", accelerator: "Cmd+,", click: () => openSettings() },
        { type: "separator" },
        { role: "hide", label: "隐藏AI声记" },
        { role: "hideOthers", label: "隐藏其他" },
        { role: "unhide", label: "显示全部" },
        { type: "separator" },
        { role: "quit", label: "退出AI声记" },
      ],
    });
  }
  template.push(
    {
      label: "文件",
      submenu: [
        { label: "AI声记主窗口", click: () => mainWindow ? mainWindow.show() : createWindow() },
        { role: "close", label: "关闭窗口" },
      ],
    },
    {
      label: "编辑",
      submenu: [
        { role: "undo", label: "撤销" },
        { role: "redo", label: "重做" },
        { type: "separator" },
        { role: "cut", label: "剪切" },
        { role: "copy", label: "复制" },
        { role: "paste", label: "粘贴" },
        { role: "selectAll", label: "全选" },
      ],
    },
    {
      label: "录音",
      submenu: [
        {
          label: "开始或停止录音",
          click: () => {
            if (mainWindow) mainWindow.webContents.send("shortcut-record");
          },
        },
      ],
    }
  );
  if (process.platform !== "darwin") {
    template[template.length - 1].submenu.push(
      { type: "separator" },
      { role: "quit", label: "退出" }
    );
  }
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function windowFor(page, options) {
  const win = new BrowserWindow({
    ...options,
    ...(process.platform === "win32" ? { icon: path.join(__dirname, "renderer", "tingji.ico") } : {}),
    ...(mac ? { titleBarStyle: "hidden", trafficLightPosition: { x: 18, y: 17 } } : {}),
    backgroundColor: "#F6F4EF",
    show: false,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  win.once("ready-to-show", () => win.show());
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  win.webContents.on("will-navigate", (event) => event.preventDefault());
  win.loadFile(path.join(__dirname, "renderer", page));
  return win;
}

function openSettings(section) {
  if (!settingsWindow) {
    const win = windowFor("settings.html", {
      width: 790, height: 620, minWidth: 700, minHeight: 550, title: "AI声记设置",
    });
    settingsWindow = win;
    win.on("closed", () => { settingsWindow = null; });
  }
  const win = settingsWindow;
  if (win.isMinimized()) win.restore();
  win.focus();
  if (section) {
    const select = () => win.webContents.send("settings:section", section);
    if (win.webContents.isLoading()) win.webContents.once("did-finish-load", select);
    else select();
  }
}

function createWindow() {
  const win = windowFor("index.html", {
    width: 960, height: 720, minWidth: 800, minHeight: 600, title: "AI声记",
  });
  mainWindow = win;
  const sender = win.webContents;
  const cleanup = () => finishCapture(sender);
  sender.on("render-process-gone", cleanup);
  sender.on("destroyed", cleanup);
  sender.on("did-start-navigation", ({ isSameDocument, isMainFrame }) => {
    if (isMainFrame && !isSameDocument) cleanup();
  });
  win.on("closed", () => { mainWindow = null; });
  win.webContents.on("before-input-event", (event, input) => {
    const key = String(input.key || "").toLowerCase();
    if (input.type !== "keyDown" || input.isAutoRepeat) return;
    if ((input.control || input.meta) && !input.alt && key === "r") {
      event.preventDefault();
      win.webContents.send("shortcut-record");
    }
  });
}

let capture = null;

function finishCapture(sender) {
  if (!capture || capture.sender !== sender) return { ok: false, message: "没有正在进行的录音" };
  const { writer, blocker } = capture;
  capture = null;
  try {
    return writer.finish();
  } finally {
    powerSaveBlocker.stop(blocker);
    if (!sender.isDestroyed()) sender.setBackgroundThrottling(true);
  }
}

function registerIpc() {
  ipcMain.handle("capture:start", ({ sender }) => invoke(() => {
    if (capture || sender !== mainWindow?.webContents) return { ok: false, message: "无法开始录音" };
    const writer = getDesktop().startRecording();
    const blocker = powerSaveBlocker.start("prevent-app-suspension");
    capture = { sender, writer, blocker };
    try {
      sender.setBackgroundThrottling(false);
      return { ok: true };
    } catch (error) {
      finishCapture(sender);
      throw error;
    }
  }));
  ipcMain.handle("capture:append", ({ sender }, pcm) => {
    if (!capture || capture.sender !== sender || capture.failed) return false;
    try {
      capture.writer.append(pcm);
      return true;
    } catch {
      capture.failed = true;
      return false;
    }
  });
  ipcMain.handle("capture:finish", ({ sender }) => invoke(() => finishCapture(sender)));
  ipcMain.on("settings:open", (_event, section) => openSettings(section));
  ipcMain.handle("about:github", (_event, action) => invoke(async () => {
    const url = "https://github.com/aa24615/ai-voice-note";
    if (action === "open") await shell.openExternal(url);
    else if (action === "copy") clipboard.writeText(url + ".git");
    else return { ok: false };
    return { ok: true };
  }));
  ipcMain.handle("settings:stt", (_event, model) => invoke(() => getDesktop().saveSttModel(model)));
  ipcMain.handle("dialogue:status", () => invoke(() => getDesktop().dialogueStatus()));
  ipcMain.handle("dialogue:activate", (_event, choice) => invoke(() => getDesktop().activateDialogue(choice)));
  ipcMain.handle("recordings:directory", () => invoke(() => getDesktop().recordingLocation()));
  ipcMain.handle("recordings:show", (_event, id) => invoke(async () => {
    const result = getDesktop().recordingLocation(id);
    if (!result.ok) return result;
    if (id === undefined) {
      const error = await shell.openPath(result.path);
      if (error) return { ok: false, message: "无法打开录音目录，请复制路径后手动打开。" };
    } else {
      shell.showItemInFolder(result.path);
    }
    return { ok: true };
  }));
  ipcMain.handle("notes:list", () => invoke(() => getDesktop().listNotes()));
  ipcMain.handle("app:getSnapshot", () => invoke(() => getDesktop().getSnapshot()));
  ipcMain.handle("notes:saveRecording", (_event, payload) => invoke(() => getDesktop().saveRecording({
    pcm: payload && payload.pcm,
    importName: payload?.importName,
    durationMs: payload && payload.durationMs,
  })));
  ipcMain.handle("notes:transcribe", (_event, id) => invoke(() => getDesktop().transcribeNote(id)));
  ipcMain.handle("notes:saveTranscript", (_event, id, text) => invoke(() => getDesktop().saveTranscript(id, text)));
  ipcMain.handle("notes:saveInfo", (_event, id, title, remark) => invoke(() => getDesktop().saveRecordingInfo(id, title, remark)));
  ipcMain.handle("notes:delete", (_event, id) => invoke(() => getDesktop().deleteNote(id)));
  ipcMain.handle("summary:profiles", () => invoke(() => getDesktop().summaryProfiles()));
  ipcMain.handle("notes:summarize", (event, id, profileId, model) => invoke(() => getDesktop().summarizeNote(id, {
    profileId, model,
    onProgress(text) {
      if (!event.sender.isDestroyed()) event.sender.send("summary-progress", { id, text });
    },
  })));
  ipcMain.handle("notes:readAudio", (_event, id) => invoke(() => getDesktop().readAudio(id)));
  ipcMain.handle("server:setUrl", (_event, url) => invoke(() => getDesktop().setServerUrl(url)));
  ipcMain.handle("server:restoreOfficial", () => invoke(() => getDesktop().restoreOfficialServer()));
  ipcMain.handle("auth:register", (_event, input) => invoke(() => getDesktop().register(input)));
  ipcMain.handle("auth:login", (_event, input) => invoke(() => getDesktop().login(input)));
  ipcMain.handle("auth:logout", () => invoke(() => getDesktop().logout()));
  ipcMain.handle("settings:save", (_event, patch, password) => invoke(() => getDesktop().saveSettings(patch, password)));
  ipcMain.handle("settings:upload", (_event, password) => invoke(() => getDesktop().uploadConfig(password)));
  ipcMain.handle("settings:download", (_event, password) => invoke(() => getDesktop().downloadConfig(password)));
  ipcMain.handle("settings:resolveConflict", (_event, choice, password) => invoke(() => (
    getDesktop().resolveConflict(choice, password)
  )));
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on("will-quit", () => { if (capture) finishCapture(capture.sender); });
  app.on("second-instance", () => {
    if (!mainWindow) return createWindow();
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  });
  app.whenReady().then(() => {
    installPermissions();
    installMenu();
    registerIpc();
    createWindow();
  });
  app.on("activate", () => {
    if (!mainWindow) createWindow();
  });
  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") app.quit();
  });
}
