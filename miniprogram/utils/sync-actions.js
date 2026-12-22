"use strict";

const syncCrypto = require("./sync-crypto.js");
const copy = require("./copy.js");
const api = require("./api-client.js");
const { confirmPassword, validatePassword, validateUsername } = require("./account.js");
const { clearToken, loadSession, saveSession } = require("./session.js");
const {
  adoptDeviceProfile,
  buildSettingsPatch,
  hasSettings,
  loadSettings,
  savePatch,
  writeSettings,
} = require("./settings-store.js");
const { effectiveServerUrl, normalizeServerInput } = require("./server-url.js");
const { planConflictChoice, planLoginSync } = require("./sync-plan.js");

function result(partial) {
  return Object.assign({
    ok: false,
    message: "",
    syncStatus: "",
    session: null,
    settings: null,
    conflict: null,
    needLogin: false,
    needPassword: false,
    unauthorized: false,
    uploaded: false,
    localSaved: false,
  }, partial);
}

async function persistServerInput(io, input) {
  const current = await loadSession(io);
  const normalized = normalizeServerInput(input);
  if (!normalized.ok) {
    return {
      ok: false,
      message: normalized.message,
      session: current,
      baseUrl: effectiveServerUrl(current),
    };
  }
  if (current.serverUrl === normalized.serverUrl) {
    return { ok: true, message: "", session: current, baseUrl: normalized.effective };
  }
  const session = await saveSession(io, Object.assign({}, current, { serverUrl: normalized.serverUrl }));
  return { ok: true, message: "", session, baseUrl: normalized.effective };
}

async function putPayload(args) {
  const session = args.session;
  if (!session || !session.token) {
    return result({
      ok: false,
      needLogin: true,
      message: copy.NEED_LOGIN,
      syncStatus: copy.LOGGED_OUT,
      session,
      settings: args.settings || null,
    });
  }
  if (!args.password) {
    return result({
      ok: false,
      needPassword: true,
      message: copy.NEED_PASSWORD,
      session,
      settings: args.settings || null,
    });
  }
  const payload = await syncCrypto.encryptSyncPayload(session.username, args.password, args.settings);
  const response = await api.putConfig(args.request, {
    baseUrl: args.baseUrl,
    token: session.token,
    revision: args.revision,
    payload,
  });
  if (response.network) {
    return result({
      ok: false,
      message: response.message || copy.SYNC_FAIL,
      syncStatus: copy.SYNC_FAIL,
      session,
      settings: args.settings,
    });
  }
  if (response.unauthorized) {
    const next = await saveSession(args.io, clearToken(session));
    return result({
      ok: false,
      unauthorized: true,
      message: response.message || copy.TOKEN_EXPIRED,
      syncStatus: copy.TOKEN_EXPIRED,
      session: next,
      settings: args.settings,
    });
  }
  if (response.conflict) {
    return result({
      ok: false,
      conflict: response.config,
      message: copy.CONFLICT_TITLE,
      syncStatus: copy.SYNC_FAIL,
      session,
      settings: args.settings,
    });
  }
  if (!response.ok || !response.config || !Number.isInteger(response.config.revision)) {
    return result({
      ok: false,
      message: response.message || copy.SYNC_FAIL,
      syncStatus: copy.SYNC_FAIL,
      session,
      settings: args.settings,
    });
  }
  const next = await saveSession(args.io, Object.assign({}, session, { revision: response.config.revision }));
  return result({
    ok: true,
    uploaded: true,
    session: next,
    settings: args.settings,
    syncStatus: copy.SYNC_OK,
  });
}

async function reconcile(args) {
  const session = args.session;
  if (!session || !session.token) {
    return result({
      ok: false,
      needLogin: true,
      message: copy.NEED_LOGIN,
      syncStatus: copy.LOGGED_OUT,
      session: session || null,
    });
  }
  const remote = await api.getConfig(args.request, { baseUrl: args.baseUrl, token: session.token });
  if (remote.network) {
    return result({
      ok: false,
      message: remote.message || copy.SYNC_FAIL,
      syncStatus: copy.SYNC_FAIL,
      session,
    });
  }
  if (remote.unauthorized) {
    const next = await saveSession(args.io, clearToken(session));
    return result({
      ok: false,
      unauthorized: true,
      message: remote.message || copy.TOKEN_EXPIRED,
      syncStatus: copy.TOKEN_EXPIRED,
      session: next,
    });
  }
  if (!remote.ok || !remote.config) {
    return result({
      ok: false,
      message: remote.message || copy.SYNC_FAIL,
      syncStatus: copy.SYNC_FAIL,
      session,
    });
  }
  const hasLocal = await hasSettings(args.io, session.username);
  const localSettings = hasLocal ? await loadSettings(args.io, session.username) : null;
  const payload = remote.config.payload;
  const needsSecret = payload != null || hasLocal;
  if (needsSecret && !args.password) {
    return result({
      ok: false,
      needPassword: true,
      message: copy.NEED_PASSWORD,
      session,
    });
  }
  const plan = planLoginSync({
    remotePayload: payload,
    remoteRevision: remote.config.revision,
    username: session.username,
    password: args.password,
    hasLocal,
    localSettings,
  });
  if (plan.type === "keep-local" || !plan.ok) {
    return result({
      ok: false,
      message: plan.message || copy.SYNC_FAIL,
      syncStatus: copy.SYNC_FAIL,
      session,
    });
  }
  if (plan.type === "keep-empty") {
    const settings = await writeSettings(args.io, session.username, plan.settings);
    const revision = Number.isInteger(remote.config.revision) ? remote.config.revision : 0;
    const next = await saveSession(args.io, Object.assign({}, session, { revision }));
    return result({ ok: true, settings, session: next, syncStatus: copy.SYNC_OK });
  }
  if (plan.type === "apply-cloud") {
    const settings = await writeSettings(args.io, session.username, plan.settings);
    const next = await saveSession(args.io, Object.assign({}, session, { revision: plan.revision }));
    return result({ ok: true, settings, session: next, syncStatus: copy.SYNC_OK });
  }
  if (plan.type === "upload") {
    return putPayload({
      io: args.io,
      request: args.request,
      session,
      baseUrl: args.baseUrl,
      password: args.password,
      settings: plan.settings,
      revision: plan.revision,
    });
  }
  return result({ ok: false, message: copy.SYNC_FAIL, syncStatus: copy.SYNC_FAIL, session });
}

async function finishAuth(args) {
  await adoptDeviceProfile(args.io, args.username);
  const previous = await loadSession(args.io);
  const session = await saveSession(args.io, {
    serverUrl: args.serverUrl,
    token: args.token,
    username: args.username,
    revision: previous.username === args.username ? previous.revision : 0,
  });
  return reconcile({
    io: args.io,
    request: args.request,
    session,
    baseUrl: args.baseUrl,
    password: args.password,
  });
}

async function loginAndSync(args) {
  const name = validateUsername(args.username);
  if (!name.ok) return result({ ok: false, message: name.message });
  const pass = validatePassword(args.password);
  if (!pass.ok) return result({ ok: false, message: pass.message });
  const saved = await persistServerInput(args.io, args.serverInput);
  if (!saved.ok) {
    return result({ ok: false, message: saved.message, session: saved.session });
  }
  const response = await api.login(args.request, {
    baseUrl: saved.baseUrl,
    username: name.username,
    password: args.password,
  });
  if (!response.ok || !response.user || !response.user.username || !response.token) {
    return result({
      ok: false,
      message: response.message || "账号或密码不正确",
      syncStatus: saved.session.token ? copy.SYNC_FAIL : copy.LOGGED_OUT,
      session: saved.session,
    });
  }
  return finishAuth({
    io: args.io,
    request: args.request,
    baseUrl: saved.baseUrl,
    password: args.password,
    token: response.token,
    username: response.user.username,
    serverUrl: saved.session.serverUrl,
  });
}

async function registerAndSync(args) {
  const name = validateUsername(args.username);
  if (!name.ok) return result({ ok: false, message: name.message });
  const pass = confirmPassword(args.password, args.confirm);
  if (!pass.ok) return result({ ok: false, message: pass.message });
  const saved = await persistServerInput(args.io, args.serverInput);
  if (!saved.ok) {
    return result({ ok: false, message: saved.message, session: saved.session });
  }
  const response = await api.register(args.request, {
    baseUrl: saved.baseUrl,
    username: name.username,
    password: args.password,
  });
  if (!response.ok || !response.user || !response.user.username || !response.token) {
    return result({
      ok: false,
      message: response.message || "注册失败",
      syncStatus: saved.session.token ? copy.SYNC_FAIL : copy.LOGGED_OUT,
      session: saved.session,
    });
  }
  return finishAuth({
    io: args.io,
    request: args.request,
    baseUrl: saved.baseUrl,
    password: args.password,
    token: response.token,
    username: response.user.username,
    serverUrl: saved.session.serverUrl,
  });
}

async function logout(io) {
  const session = await loadSession(io);
  const next = await saveSession(io, clearToken(session));
  return result({ ok: true, session: next, syncStatus: copy.LOGGED_OUT, message: "已退出" });
}

async function saveSettings(args) {
  const built = buildSettingsPatch(args.form);
  const current = await loadSession(args.io);
  if (!built.ok) {
    return result({
      ok: false,
      message: built.message,
      session: current,
      syncStatus: current.token ? "" : copy.LOGGED_OUT,
    });
  }
  const saved = await persistServerInput(args.io, args.serverInput);
  if (!saved.ok) return result({ ok: false, message: saved.message, session: saved.session });
  const settings = await savePatch(args.io, saved.session.username, built.patch);
  if (!saved.session.token) {
    return result({
      ok: true,
      settings,
      session: saved.session,
      syncStatus: copy.LOGGED_OUT,
      message: "已保存在本机",
      localSaved: true,
    });
  }
  if (!args.password) {
    return result({
      ok: true,
      needPassword: true,
      settings,
      session: saved.session,
      message: copy.NEED_PASSWORD,
      localSaved: true,
    });
  }
  const uploaded = await putPayload({
    io: args.io,
    request: args.request,
    session: saved.session,
    baseUrl: saved.baseUrl,
    password: args.password,
    settings,
    revision: saved.session.revision,
  });
  return Object.assign({}, uploaded, { settings, localSaved: true });
}

async function uploadCurrent(args) {
  const saved = await persistServerInput(args.io, args.serverInput);
  if (!saved.ok) return result({ ok: false, message: saved.message, session: saved.session });
  if (!saved.session.token) {
    return result({
      ok: false,
      needLogin: true,
      message: copy.NEED_LOGIN,
      syncStatus: copy.LOGGED_OUT,
      session: saved.session,
    });
  }
  if (!args.password) {
    return result({
      ok: false,
      needPassword: true,
      message: copy.NEED_PASSWORD,
      session: saved.session,
    });
  }
  let settings;
  if (await hasSettings(args.io, saved.session.username)) {
    settings = await loadSettings(args.io, saved.session.username);
  } else {
    settings = await savePatch(args.io, saved.session.username, {});
  }
  return putPayload({
    io: args.io,
    request: args.request,
    session: saved.session,
    baseUrl: saved.baseUrl,
    password: args.password,
    settings,
    revision: saved.session.revision,
  });
}

async function downloadCurrent(args) {
  const saved = await persistServerInput(args.io, args.serverInput);
  if (!saved.ok) return result({ ok: false, message: saved.message, session: saved.session });
  if (!saved.session.token) {
    return result({
      ok: false,
      needLogin: true,
      message: copy.NEED_LOGIN,
      syncStatus: copy.LOGGED_OUT,
      session: saved.session,
    });
  }
  return reconcile({
    io: args.io,
    request: args.request,
    session: saved.session,
    baseUrl: saved.baseUrl,
    password: args.password,
  });
}

async function applyConflictChoice(args) {
  const saved = await persistServerInput(args.io, args.serverInput);
  if (!saved.ok) return result({ ok: false, message: saved.message, session: saved.session });
  const session = saved.session;
  if (!session.token) {
    return result({
      ok: false,
      needLogin: true,
      message: copy.NEED_LOGIN,
      session,
      syncStatus: copy.LOGGED_OUT,
    });
  }
  if (!args.password) {
    return result({ ok: false, needPassword: true, message: copy.NEED_PASSWORD, session });
  }
  const localSettings = await loadSettings(args.io, session.username);
  const plan = planConflictChoice({
    choice: args.choice,
    config: args.config,
    username: session.username,
    password: args.password,
    localSettings,
  });
  if (!plan.ok) {
    return result({ ok: false, message: plan.message, syncStatus: copy.SYNC_FAIL, session });
  }
  if (plan.type === "apply-cloud") {
    const settings = await writeSettings(args.io, session.username, plan.settings);
    const next = await saveSession(args.io, Object.assign({}, session, { revision: plan.revision }));
    return result({ ok: true, settings, session: next, syncStatus: copy.SYNC_OK });
  }
  return putPayload({
    io: args.io,
    request: args.request,
    session,
    baseUrl: saved.baseUrl,
    password: args.password,
    settings: plan.settings,
    revision: plan.revision,
  });
}

module.exports = {
  applyConflictChoice,
  downloadCurrent,
  loginAndSync,
  logout,
  persistServerInput,
  registerAndSync,
  saveSettings,
  uploadCurrent,
};
