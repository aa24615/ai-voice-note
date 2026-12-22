"use strict";

const copy = require("../../utils/copy.js");
const { DEFAULT_SYSTEM_PROMPT, aiProfiles } = require("../../utils/sync-payload.js");
const { createNoteId } = require("../../utils/ids.js");
const { getIo } = require("../../utils/wx-io.js");
const { wxRequest } = require("../../utils/wx-net.js");
const { loadSession } = require("../../utils/session.js");
const { loadSettings } = require("../../utils/settings-store.js");
const { effectiveServerUrl, httpsWarning, readOfficialServerUrl } = require("../../utils/server-url.js");
const {
  applyConflictChoice,
  downloadCurrent,
  logout,
  persistServerInput,
  saveSettings,
  uploadCurrent,
} = require("../../utils/sync-actions.js");
const { showInfo } = require("../../utils/ui.js");

Page({
  data: {
    profileRows: [],
    modelRows: [],
    profileIndex: 0,
    profileName: "",
    serverInput: "",
    warning: "",
    baseUrl: "",
    apiKey: "",
    model: "",
    temperature: "",
    systemPrompt: "",
    loggedIn: false,
    sessionUsername: "",
    syncStatus: copy.LOGGED_OUT,
    conflictVisible: false,
    passwordVisible: false,
    passwordDraft: "",
    about: copy.ABOUT,
    githubUrl: "https://github.com/aa24615/ai-voice-note.git",
    conflictTitle: copy.CONFLICT_TITLE,
    conflictBody: copy.CONFLICT_BODY,
    chooseCloud: copy.CHOOSE_CLOUD,
    chooseLocal: copy.CHOOSE_LOCAL,
    passwordTitle: copy.NEED_PASSWORD,
    passwordHint: copy.PASSWORD_HINT,
  },
  copyGithub() {
    wx.setClipboardData({
      data: this.data.githubUrl,
      fail: () => showInfo("复制失败，请长按地址复制"),
    });
  },
  onShow() {
    if (this.authOpen) {
      this.authOpen = false;
      const result = this.authResult;
      this.authResult = null;
      if (!result) return;
      return this.finishAuth(result);
    }
    if (this.data.passwordVisible || this.data.conflictVisible) return;
    this.reload().catch((err) => {
      showInfo(err && err.message ? err.message : "读取设置失败");
    });
  },
  async reload() {
    const session = await loadSession(getIo());
    const settings = await loadSettings(getIo(), session.username);
    const previous = this.profiles && this.profiles[this.data.profileIndex];
    this.profiles = aiProfiles(settings);
    const index = previous ? this.profiles.findIndex((item) => item.profileId === previous.profileId) : 0;
    const serverInput = effectiveServerUrl(session);
    let syncStatus = getApp().globalData.syncStatus;
    if (!session.token) {
      syncStatus = syncStatus === copy.TOKEN_EXPIRED ? copy.TOKEN_EXPIRED : copy.LOGGED_OUT;
    } else if (!syncStatus || syncStatus === copy.LOGGED_OUT) {
      syncStatus = copy.LOGGED_IN;
    }
    getApp().globalData.syncStatus = syncStatus;
    const next = {
      serverInput,
      warning: httpsWarning(serverInput),
      systemPrompt: settings.summary.systemPrompt,
      loggedIn: Boolean(session.token),
      sessionUsername: session.username,
      syncStatus,
    };
    this.setData(next);
    this.editProfile(Math.max(index, 0));
  },
  readProfile() {
    const { profileIndex, profileName, baseUrl, apiKey, model, temperature } = this.data;
    const additionalModels = this.data.modelRows.map((row) => row.name);
    Object.assign(this.profiles[profileIndex], { profileName, baseUrl, apiKey, model, temperature, additionalModels });
  },
  profileRows() {
    return this.profiles.map((item) => ({
      id: item.profileId,
      name: item.profileName || "未命名",
      models: [item.model, ...(item.additionalModels || [])].map((name) => name || "未填模型").join(" · "),
    }));
  },
  editProfile(profileIndex) {
    const item = this.profiles[profileIndex];
    this.setData({
      profileIndex,
      profileRows: this.profileRows(),
      modelRows: (item.additionalModels || []).map((name, slot) => ({ name, slot })),
      profileName: item.profileName,
      baseUrl: item.baseUrl || "",
      apiKey: item.apiKey || "",
      model: item.model || "",
      temperature: String(item.temperature == null ? 0.3 : item.temperature),
    });
  },
  selectProfile(e) {
    this.readProfile();
    this.editProfile(Number(e.currentTarget.dataset.index));
  },
  modelNames() {
    return [this.data.model, ...this.data.modelRows.map((row) => row.name)];
  },
  updateModels(names) {
    this.setData({ model: names[0], modelRows: names.slice(1).map((name, slot) => ({ name, slot })) });
    this.refreshRows();
  },
  refreshRows() {
    this.readProfile();
    this.setData({ profileRows: this.profileRows() });
  },
  addModel() {
    this.updateModels([...this.modelNames(), ""]);
  },
  editModel(e) {
    this.data.modelRows[e.currentTarget.dataset.index].name = e.detail.value;
    this.refreshRows();
  },
  defaultModel(e) {
    const names = this.modelNames();
    names.unshift(...names.splice(Number(e.currentTarget.dataset.index), 1));
    this.updateModels(names);
  },
  removeModel(e) {
    const names = this.modelNames();
    if (names.length < 2) return;
    names.splice(Number(e.currentTarget.dataset.index), 1);
    this.updateModels(names);
  },
  async addProfile() {
    if (this.busy || !this.profiles) return;
    try {
      const profileId = await createNoteId();
      this.readProfile();
      this.profiles.push({ profileId, profileName: "接口 " + (this.profiles.length + 1) });
      this.editProfile(this.profiles.length - 1);
    } catch {
      showInfo("暂时无法新增接口");
    }
  },
  makeDefault() {
    this.readProfile();
    this.profiles.unshift(...this.profiles.splice(this.data.profileIndex, 1));
    this.editProfile(0);
  },
  removeProfile() {
    if (this.profiles.length < 2) return;
    wx.showModal({
      title: "删除此接口？",
      content: "保存设置后生效。删除默认接口时，下一项会成为默认接口。",
      success: ({ confirm }) => {
        if (!confirm) return;
        this.profiles.splice(this.data.profileIndex, 1);
        this.editProfile(0);
      },
    });
  },
  onField(e) {
    const field = e.currentTarget.dataset.field;
    this.data[field] = e.detail.value;
    if (field === "profileName" || field === "model") this.refreshRows();
    if (field === "serverInput") {
      this.setData({ warning: httpsWarning(e.detail.value) });
    }
  },
  async present(result, options) {
    if (!result) return;
    if (result.syncStatus) getApp().globalData.syncStatus = result.syncStatus;
    if (result.unauthorized) getApp().globalData.password = "";
    if (!result.ok && result.message === copy.CLOUD_DECRYPT_KEEP) {
      getApp().globalData.password = "";
    }
    const patch = {};
    if (result.syncStatus) patch.syncStatus = result.syncStatus;
    if (result.session) {
      patch.loggedIn = Boolean(result.session.token);
      patch.sessionUsername = result.session.username || "";
    }
    if (Object.keys(patch).length) this.setData(patch);
    if (result.needPassword) {
      this.askPassword(options && options.onPassword);
      return;
    }
    if (result.conflict) {
      this.conflict = result.conflict;
      this.setData({ conflictVisible: true });
      return;
    }
    if (!result.ok) {
      if (result.message) showInfo(result.message);
      return;
    }
    if (options && options.reload) {
      await this.reload();
    }
    if (result.syncStatus === copy.SYNC_OK) showInfo(copy.SYNC_OK);
    else if (result.message) showInfo(result.message);
  },
  askPassword(next) {
    this.afterPassword = next || null;
    this.setData({ passwordVisible: true, passwordDraft: "" });
    this.data.passwordDraft = "";
  },
  cancelPassword() {
    this.afterPassword = null;
    this.setData({ passwordVisible: false, passwordDraft: "" });
    showInfo("已取消");
  },
  async confirmPassword() {
    const password = this.data.passwordDraft;
    if (!password) {
      showInfo(copy.NEED_PASSWORD);
      return;
    }
    getApp().globalData.password = password;
    const next = this.afterPassword;
    this.afterPassword = null;
    this.setData({ passwordVisible: false, passwordDraft: "" });
    this.data.passwordDraft = "";
    if (next) await next(password);
  },
  form() {
    this.readProfile();
    return {
      profiles: this.profiles,
      systemPrompt: this.data.systemPrompt,
    };
  },
  async restoreOfficial() {
    const official = readOfficialServerUrl();
    this.data.serverInput = official;
    this.setData({ serverInput: official, warning: httpsWarning(official) });
    try {
      const saved = await persistServerInput(getIo(), official);
      if (!saved.ok) {
        showInfo(saved.message || "保存失败");
        return;
      }
      showInfo("已恢复");
    } catch (err) {
      showInfo(err && err.message ? err.message : "保存失败");
    }
  },
  async restorePrompt() {
    this.data.systemPrompt = DEFAULT_SYSTEM_PROMPT;
    this.setData({ systemPrompt: DEFAULT_SYSTEM_PROMPT });
    await this.onSave();
  },
  async onSave() {
    if (this.busy) return;
    this.busy = true;
    try {
      const result = await saveSettings({
        io: getIo(),
        request: wxRequest,
        password: getApp().globalData.password,
        serverInput: this.data.serverInput,
        form: this.form(),
      });
      if (result.needPassword) {
        this.busy = false;
        await this.present(result, {
          onPassword: (password) => this.afterPasswordUpload(password),
        });
        return;
      }
      await this.present(result, { reload: result.ok && !result.conflict });
    } catch (err) {
      showInfo(err && err.message ? err.message : "保存失败");
    } finally {
      this.busy = false;
    }
  },
  async afterPasswordUpload(password) {
    this.busy = true;
    try {
      const result = await uploadCurrent({
        io: getIo(),
        request: wxRequest,
        password,
        serverInput: this.data.serverInput,
      });
      await this.present(result, { reload: result.ok && !result.conflict });
    } catch (err) {
      showInfo(err && err.message ? err.message : "同步失败");
    } finally {
      this.busy = false;
    }
  },
  onLogin() {
    this.openAuth("/pages/login/login");
  },
  onRegister() {
    this.openAuth("/pages/register/register");
  },
  openAuth(url) {
    if (this.busy || this.authOpen || this.data.loggedIn) return;
    this.authOpen = true;
    wx.navigateTo({
      url,
      fail: () => {
        this.authOpen = false;
        showInfo("无法打开账号页面");
      },
    });
  },
  async finishAuth(result) {
    try {
      await this.reload();
      await this.present(result);
    } catch {
      showInfo("读取账号设置失败");
    }
  },
  async onLogout() {
    if (this.busy) return;
    this.busy = true;
    try {
      const result = await logout(getIo());
      getApp().globalData.password = "";
      await this.present(result, { reload: true });
    } catch (err) {
      showInfo(err && err.message ? err.message : "退出失败");
    } finally {
      this.busy = false;
    }
  },
  async onUpload() {
    if (this.busy) return;
    this.busy = true;
    try {
      const result = await uploadCurrent({
        io: getIo(),
        request: wxRequest,
        password: getApp().globalData.password,
        serverInput: this.data.serverInput,
      });
      if (result.needPassword) {
        this.busy = false;
        await this.present(result, {
          onPassword: (password) => this.afterPasswordUpload(password),
        });
        return;
      }
      await this.present(result, { reload: result.ok && !result.conflict });
    } catch (err) {
      showInfo(err && err.message ? err.message : "同步失败");
    } finally {
      this.busy = false;
    }
  },
  async onDownload() {
    if (this.busy) return;
    this.busy = true;
    try {
      const result = await downloadCurrent({
        io: getIo(),
        request: wxRequest,
        password: getApp().globalData.password,
        serverInput: this.data.serverInput,
      });
      if (result.needPassword) {
        this.busy = false;
        await this.present(result, {
          onPassword: (password) => this.retryDownload(password),
        });
        return;
      }
      await this.present(result, { reload: result.ok });
    } catch (err) {
      showInfo(err && err.message ? err.message : "同步失败");
    } finally {
      this.busy = false;
    }
  },
  async retryDownload(password) {
    this.busy = true;
    try {
      const result = await downloadCurrent({
        io: getIo(),
        request: wxRequest,
        password,
        serverInput: this.data.serverInput,
      });
      await this.present(result, { reload: result.ok && !result.conflict });
    } catch (err) {
      showInfo(err && err.message ? err.message : "同步失败");
    } finally {
      this.busy = false;
    }
  },
  useCloud() {
    return this.choose("cloud");
  },
  useLocal() {
    return this.choose("local");
  },
  async choose(choice) {
    const config = this.conflict;
    if (!config || this.busy) return;
    const run = async (password) => {
      this.busy = true;
      try {
        const result = await applyConflictChoice({
          io: getIo(),
          request: wxRequest,
          password,
          serverInput: this.data.serverInput,
          choice,
          config,
        });
        if (result.ok) {
          this.conflict = null;
          this.setData({ conflictVisible: false });
        } else if (result.conflict) {
          this.conflict = result.conflict;
        }
        await this.present(result, { reload: result.ok });
      } catch (err) {
        showInfo(err && err.message ? err.message : "同步失败");
      } finally {
        this.busy = false;
      }
    };
    const password = getApp().globalData.password;
    if (!password) {
      this.askPassword(run);
      return;
    }
    await run(password);
  },
});
