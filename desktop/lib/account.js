"use strict";

const { applySettings, createEmptyPayload } = require("./sync-payload");
const { decryptSyncPayload, encryptSyncPayload } = require("./sync-crypto");
const { effectiveServerUrl, joinServerUrl } = require("./address");

const DECRYPT_FAILED = "云端配置无法用当前密码解密。本机设置已保留。";

function codePoints(text) {
  return Array.from(String(text ?? "")).length;
}

function validateUsername(username) {
  if (codePoints(username) < 3 || codePoints(username) > 32 || !/^[\p{L}\p{N}_]+$/u.test(username)) {
    return "用户名需要 3 到 32 个字符，只能包含字母、数字和下划线";
  }
  return "";
}

function validatePassword(password) {
  const length = codePoints(password);
  if (length < 8 || length > 128) return "密码需要 8 到 128 个字符";
  return "";
}

function messageFrom(data) {
  return data && data.error && typeof data.error.message === "string" ? data.error.message : "";
}

function createAccount(store, options = {}) {
  // 密码只留在内存里给这次登录后的加密使用，不写入 session.json。
  let memoryPassword = "";
  let syncStatus = store.readSession().token ? "已同步" : "未登录";
  let pendingConflict = null;

  async function request(method, pathname, { token, body } = {}) {
    const url = joinServerUrl(effectiveServerUrl(store.readSession().serverUrl), pathname);
    const headers = { Accept: "application/json" };
    if (body !== undefined) headers["Content-Type"] = "application/json";
    if (token) headers.Authorization = `Bearer ${token}`;
    const fetchFn = options.fetch || globalThis.fetch;
    let response;
    try {
      response = await fetchFn(url, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch {
      return { network: true, status: 0, data: null, message: "无法连接服务器" };
    }
    const text = await response.text();
    let data = null;
    if (text) {
      try {
        data = JSON.parse(text);
      } catch {
        data = null;
      }
    }
    return { network: false, status: response.status, data, message: messageFrom(data) };
  }

  function markUnauthorized() {
    pendingConflict = null;
    store.updateSession({ token: "" });
    syncStatus = "登录已失效";
  }

  function requireToken() {
    if (store.readSession().token) return null;
    return {
      ok: false,
      message: syncStatus === "登录已失效" ? "登录已失效" : "请先登录",
      syncStatus,
    };
  }

  function rememberPassword(password) {
    if (typeof password === "string" && password.length > 0) memoryPassword = password;
  }

  async function uploadSettings(settings, password, revision) {
    const session = store.readSession();
    rememberPassword(password);
    const payload = await encryptSyncPayload(session.username, password, settings);
    const result = await request("PUT", "/api/v1/sync/config", {
      token: session.token,
      body: { revision, payload },
    });
    if (result.status === 401) {
      markUnauthorized();
      return { ok: false, message: "登录已失效", syncStatus, savedLocal: true };
    }
    if (result.network) {
      syncStatus = "同步失败";
      return { ok: false, message: result.message, syncStatus, savedLocal: true };
    }
    if (result.status === 409 && result.data && result.data.config) {
      pendingConflict = result.data.config;
      syncStatus = "同步失败";
      return {
        ok: false,
        conflict: true,
        savedLocal: true,
        message: "云端配置已更新",
        detail: "另一台设备刚刚同步过配置。",
        syncStatus,
      };
    }
    if (result.status !== 200 || !result.data || typeof result.data.revision !== "number") {
      syncStatus = "同步失败";
      return { ok: false, message: result.message || "同步失败", syncStatus, savedLocal: true };
    }
    store.updateSession({ revision: result.data.revision });
    pendingConflict = null;
    syncStatus = "已同步";
    return { ok: true, synced: true, savedLocal: true, settings, syncStatus, message: "" };
  }

  function adoptRemote(settings, revision) {
    store.writeProfile(store.readSession().username, settings);
    store.updateSession({ revision });
    pendingConflict = null;
    syncStatus = "已同步";
  }

  async function pull(password, previousUsername = null) {
    const session = store.readSession();
    const result = await request("GET", "/api/v1/sync/config", { token: session.token });
    if (result.status === 401) {
      markUnauthorized();
      return { ok: false, message: "登录已失效", syncStatus };
    }
    if (result.network || result.status !== 200 || !result.data) {
      syncStatus = "同步失败";
      return { ok: false, message: result.message || "无法连接服务器", syncStatus };
    }
    if (result.data.payload == null) {
      if (store.hasProfile(session.username)) {
        return uploadSettings(store.readProfile(session.username), password, 0);
      }
      // 还没有用户名时保存的配置，属于这台设备上第一次登录的本地配置。
      if (!previousUsername && store.hasAnonymous()) {
        const local = applySettings(store.readAnonymous(), {});
        store.writeProfile(session.username, local);
        return uploadSettings(local, password, 0);
      }
      const empty = applySettings(createEmptyPayload(), {});
      store.writeProfile(session.username, empty);
      store.updateSession({ revision: 0 });
      syncStatus = "已同步";
      return { ok: true, synced: false, settings: empty, syncStatus, message: "" };
    }
    try {
      const raw = decryptSyncPayload(session.username, password, result.data.payload);
      const settings = applySettings(raw, {});
      adoptRemote(settings, result.data.revision);
      return { ok: true, synced: true, settings, syncStatus, message: "" };
    } catch {
      syncStatus = "同步失败";
      return { ok: false, message: DECRYPT_FAILED, syncStatus, settings: store.currentSettings() };
    }
  }

  function localSettingsForSession() {
    const session = store.readSession();
    if (session.username && store.hasProfile(session.username)) return store.readProfile(session.username);
    if (!session.username && store.hasAnonymous()) return store.readAnonymous();
    return createEmptyPayload();
  }

  function writeLocal(settings) {
    const session = store.readSession();
    if (session.username) store.writeProfile(session.username, settings);
    else store.writeAnonymous(settings);
  }

  async function authenticate(kind, input) {
    const username = String((input && input.username) || "").trim();
    const password = String((input && input.password) || "");
    const confirmPassword = String((input && input.confirmPassword) || "");
    const usernameError = validateUsername(username);
    if (usernameError) return { ok: false, message: usernameError };
    const passwordError = validatePassword(password);
    if (passwordError) return { ok: false, message: passwordError };
    if (kind === "register" && password !== confirmPassword) {
      return { ok: false, message: "两次输入的密码不一致" };
    }
    const previousUsername = store.readSession().username;
    const result = await request("POST", kind === "register" ? "/api/v1/auth/register" : "/api/v1/auth/login", {
      body: { username, password },
    });
    if (result.network) return { ok: false, message: "无法连接服务器" };
    const expected = kind === "register" ? 201 : 200;
    if (result.status !== expected || !result.data || typeof result.data.token !== "string") {
      return { ok: false, message: result.message || (kind === "register" ? "注册失败" : "账号或密码不正确") };
    }
    const canonical = result.data.user && typeof result.data.user.username === "string"
      ? result.data.user.username
      : username;
    store.updateSession({ token: result.data.token, username: canonical });
    memoryPassword = password;
    pendingConflict = null;
    const synced = await pull(password, previousUsername);
    return {
      ok: true,
      username: canonical,
      message: synced.ok ? "" : synced.message || "",
      syncStatus,
      settings: synced.settings || store.currentSettings(),
    };
  }

  return {
    status() {
      return { syncStatus, hasPassword: memoryPassword.length > 0 };
    },
    register(input) {
      return authenticate("register", input || {});
    },
    login(input) {
      return authenticate("login", input || {});
    },
    logout() {
      memoryPassword = "";
      pendingConflict = null;
      store.updateSession({ token: "" });
      syncStatus = "未登录";
      return { ok: true, syncStatus, message: "" };
    },
    async saveSettings(patch, password) {
      const settings = applySettings(localSettingsForSession(), patch || {});
      writeLocal(settings);
      const session = store.readSession();
      if (!session.token) {
        return { ok: true, savedLocal: true, synced: false, settings, syncStatus, message: "已保存在本机" };
      }
      const secret = typeof password === "string" && password.length > 0 ? password : memoryPassword;
      if (!secret) {
        syncStatus = "同步失败";
        return {
          ok: false,
          savedLocal: true,
          needPassword: true,
          settings,
          syncStatus,
          message: "配置已保存在本机。请再输入一次当前密码，密码只用于加密，不会发给总结接口。",
        };
      }
      return uploadSettings(settings, secret, session.revision);
    },
    async uploadConfig(password) {
      const blocked = requireToken();
      if (blocked) return blocked;
      const session = store.readSession();
      const secret = typeof password === "string" && password.length > 0 ? password : memoryPassword;
      if (!secret) {
        return {
          ok: false,
          needPassword: true,
          syncStatus,
          message: "请输入当前密码以加密并上传配置",
        };
      }
      const settings = applySettings(localSettingsForSession(), {});
      writeLocal(settings);
      return uploadSettings(settings, secret, session.revision);
    },
    async downloadConfig(password) {
      const blocked = requireToken();
      if (blocked) return blocked;
      const secret = typeof password === "string" && password.length > 0 ? password : memoryPassword;
      if (!secret) {
        return {
          ok: false,
          needPassword: true,
          syncStatus,
          message: "请输入当前密码以解密云端配置",
        };
      }
      return pull(secret, store.readSession().username);
    },
    async resolveConflict(choice, password) {
      const blocked = requireToken();
      if (blocked) return blocked;
      if (!pendingConflict) return { ok: false, message: "没有待处理的配置冲突", syncStatus };
      const secret = typeof password === "string" && password.length > 0 ? password : memoryPassword;
      if (!secret) {
        return { ok: false, needPassword: true, syncStatus, message: "请输入当前密码以完成同步" };
      }
      if (choice === "remote") {
        try {
          const raw = decryptSyncPayload(store.readSession().username, secret, pendingConflict.payload);
          const settings = applySettings(raw, {});
          adoptRemote(settings, pendingConflict.revision);
          rememberPassword(secret);
          return { ok: true, settings, syncStatus, message: "" };
        } catch {
          return { ok: false, message: DECRYPT_FAILED, syncStatus };
        }
      }
      if (choice === "local") {
        const settings = applySettings(localSettingsForSession(), {});
        const revision = pendingConflict.revision;
        return uploadSettings(settings, secret, revision);
      }
      return { ok: false, message: "请选择使用云端或用本机覆盖", syncStatus };
    },
  };
}

module.exports = {
  createAccount,
};
