"use strict";

const { loginAndSync, registerAndSync } = require("./sync-actions.js");
const { getIo } = require("./wx-io.js");
const { wxRequest } = require("./wx-net.js");
const { effectiveServerUrl, httpsWarning } = require("./server-url.js");

function authPage(kind) {
  const registering = kind === "register";
  const authenticate = registering ? registerAndSync : loginAndSync;
  return {
    data: { username: "", serverInput: "", warning: "", error: "", busy: false },
    onLoad() {
      const pages = getCurrentPages();
      const settings = pages[pages.length - 2];
      if (!settings || !settings.authOpen) {
        wx.redirectTo({ url: "/pages/settings/settings" });
        return;
      }
      this.settings = settings;
      const serverInput = effectiveServerUrl({ serverUrl: settings.data.serverInput });
      this.setData({
        username: registering ? "" : settings.data.sessionUsername,
        serverInput,
        warning: httpsWarning(serverInput),
      });
    },
    switchPage() {
      if (this.data.busy) return;
      wx.redirectTo({ url: registering ? "/pages/login/login" : "/pages/register/register" });
    },
    async submit(event) {
      if (this.data.busy || !this.settings) return;
      const settings = this.settings;
      const { username, password, confirm } = event.detail.value;
      this.setData({ busy: true, error: "" });
      settings.busy = true;
      try {
        const result = await authenticate({
          io: getIo(), request: wxRequest, username, password, confirm,
          serverInput: this.data.serverInput,
        });
        const pages = getCurrentPages();
        const visible = pages[pages.length - 1] === this;
        if (!result.session || !result.session.token) {
          if (visible) this.setData({ error: result.message || "账号验证失败" });
          return;
        }
        getApp().globalData.password = password;
        if (visible) {
          settings.authResult = result;
          wx.navigateBack();
        } else if (pages.includes(settings)) {
          // 请求期间用户已通过系统返回键回到设置。
          await settings.finishAuth(result);
        }
      } catch {
        if (settings.authOpen) this.setData({ error: registering ? "注册失败，请重试" : "登录失败，请重试" });
      } finally {
        settings.busy = false;
        if (settings.authOpen && !settings.authResult) this.setData({ busy: false });
      }
    },
  };
}

module.exports = { authPage };
