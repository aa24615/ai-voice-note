"use strict";

// 在 desktop 目录运行 env -u ELECTRON_RUN_AS_NODE ./node_modules/.bin/electron test/auth-smoke.cjs
const { app, BrowserWindow, ipcMain } = require("electron");
const assert = require("node:assert/strict");
const path = require("node:path");
const { tempDir, removeDir, startFakeServer } = require("./helpers");
const { createDesktopApp } = require("../lib/service");
const dir = tempDir();
app.setPath("userData", dir);
app.on("quit", () => removeDir(dir));

async function run() {
  const service = createDesktopApp(path.join(dir, "data"));
  const server = await startFakeServer();
  service.setServerUrl(server.baseUrl);
  for (const [channel, method] of Object.entries({
    "app:getSnapshot": "getSnapshot", "dialogue:status": "dialogueStatus",
    "recordings:directory": "recordingLocation", "auth:login": "login",
    "auth:register": "register", "auth:logout": "logout",
  })) {
    ipcMain.handle(channel, (_, ...args) => service[method](...args));
  }
  const win = new BrowserWindow({
    width: 700, height: 550, show: false,
    webPreferences: { preload: path.resolve(__dirname, "../preload.js"), sandbox: true, contextIsolation: true },
  });
  const run = (code) => win.webContents.executeJavaScript(code);
  async function check(expression) {
    for (let i = 0; i < 80; i++) {
      if (await run(expression)) return;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    assert.fail(expression);
  }
  await win.loadFile(path.resolve(__dirname, "../renderer/settings.html"));
  await check('$("auth-server").textContent.includes("127.0.0.1")');
  await run('document.querySelector("[data-section=account]").click(); $("login").click()');
  await check('location.hash === "#login" && preferences.hidden && !$("login-page").hidden && $("register-page").hidden');
  await run('$("login-page").elements.password.value="discard"; $("login-page").querySelector(".switch").click()');
  await check('location.hash === "#register" && !$("register-page").hidden && $("login-page").hidden && !$("login-page").elements.password.value');
  await run('$("auth-back").click()');
  await check('!preferences.hidden && !$("account").hidden && $("auth").hidden');
  await run(`
    $("register").click();
    const reg = $("register-page");
    reg.elements.username.value="test_account";
    reg.elements.password.value="test123456";
    reg.elements.confirmPassword.value="test654321";
    reg.requestSubmit();
  `);
  await check('$("auth-error").textContent.includes("不一致") && !authBusy');
  await run('reg.elements.confirmPassword.value="test123456"; reg.requestSubmit()');
  await check('!$("signed-in").hidden && $("account-name").textContent === "test_account" && $("auth").hidden && !reg.elements.password.value');
  await run('$("logout").click()');
  await check('!$("account-entry").hidden');
  await run('$("login").click(); const loginForm = $("login-page"); loginForm.elements.password.value="incorrect"; loginForm.requestSubmit()');
  await check('$("auth-error").textContent.includes("不正确") && !authBusy');
  await run('loginForm.elements.password.value="test123456"; loginForm.requestSubmit()');
  await check('!$("signed-in").hidden && $("auth").hidden && !loginForm.elements.password.value');
  assert.equal(service.getSnapshot().loggedIn, true);
  console.log("PASS: account navigation, password reset, registration, logout, failed and successful login");
}

app.whenReady().then(run).then(() => app.exit(0)).catch((error) => {
  console.error(error);
  app.exit(1);
});
