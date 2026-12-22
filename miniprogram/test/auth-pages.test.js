"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { createMemoryIo } = require("../utils/memory-io.js");
const { loadSession } = require("../utils/session.js");

test("separate login and register pages share settings but never pass passwords in navigation", async (t) => {
  const app = { io: createMemoryIo(), globalData: {} };
  const pages = [];
  const requests = [];
  let current;
  let returning;
  global.getApp = () => app;
  global.getCurrentPages = () => pages;
  global.Page = (page) => {
    current = { ...page, setData(patch) { Object.assign(this.data, patch); } };
    pages.push(current);
  };
  global.wx = {
    navigateTo({ url }) {
      assert.match(url, /^\/pages\/(login|register)\/\1$/);
      const file = require.resolve(".." + url + ".js");
      delete require.cache[file];
      require(file);
      current.onLoad();
    },
    redirectTo(args) {
      pages.pop();
      wx.navigateTo(args);
    },
    navigateBack() {
      pages.pop();
      current = pages.at(-1);
      returning = current.onShow();
    },
    showToast() {},
    showModal() {},
    request({ url, data, success }) {
      requests.push(url);
      if (url.endsWith("/config")) {
        success({ statusCode: 200, data: { revision: 0, payload: null } });
      } else if (JSON.parse(data).password !== "test12345") {
        success({ statusCode: 401, data: { error: { message: "密码不正确" } } });
      } else {
        success({ statusCode: url.endsWith("/register") ? 201 : 200, data: { user: { username: "Alice" }, token: "test-token" } });
      }
    },
  };
  t.after(() => {
    for (const key of ["getApp", "getCurrentPages", "Page", "wx"]) delete global[key];
  });
  require("../pages/settings/settings.js");
  const settings = current;
  await settings.reload();
  settings.data.serverInput = "https://local.test/";
  settings.data.model = "unsaved";
  settings.onRegister();
  current.switchPage();
  wx.navigateBack();
  assert.equal(current, settings);
  assert.equal(settings.data.model, "unsaved");
  settings.onLogin();
  current.switchPage();
  assert.equal(pages.length, 2);
  assert.equal(current.data.serverInput, "https://local.test");
  const submit = (password, confirm) => current.submit({ detail: { value: { username: "alice", password, confirm } } });
  await submit("test12345", "mismatch");
  assert.match(current.data.error, /不一致/);
  assert.equal(requests.length, 0);
  await submit("test12345", "test12345");
  await returning;
  assert.equal(current, settings);
  assert.equal(settings.data.loggedIn, true);
  assert.equal(settings.data.sessionUsername, "Alice");
  assert.equal(requests[0], "https://local.test/api/v1/auth/register");
  assert.equal(requests[1], "https://local.test/api/v1/sync/config");
  await settings.onLogout();
  settings.onLogin();
  assert.equal(current.data.username, "Alice");
  await submit("incorrect");
  assert.match(current.data.error, /不正确/);
  assert.equal(current.data.busy, false);
  await submit("test12345");
  await returning;
  assert.equal(requests[2], "https://local.test/api/v1/auth/login");
  assert.equal(settings.data.loggedIn, true);
  assert.equal((await loadSession(app.io)).token, "test-token");
  assert.equal(app.globalData.password, "test12345");
  assert.doesNotMatch(JSON.stringify(settings.data), /test12345/);
});
