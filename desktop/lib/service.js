"use strict";

const path = require("node:path");
const { formatDuration, summaryTitle, recordingEdits } = require("./format");
const { DEFAULT_SYSTEM_PROMPT, aiProfiles, profileOptions, settingsForProfile, prepareProfiles, validateSettings } = require("./sync-payload");
const { createStore } = require("./store");
const { createAccount } = require("./account");
const { createSummary } = require("./summarize");
const { transcribeWavFile } = require("./stt");
const { createDialogue } = require("./dialogue");
const { formatLocalDateTime } = require("./display");
const {
  OFFICIAL_SERVER_URL,
  effectiveServerUrl,
  insecureServerWarning,
  normalizeServerInput,
} = require("./address");
const { APP_VERSION } = require("./constants");

function createDesktopApp(rootDir, options = {}) {
  const store = createStore(rootDir);
  const dialogue = createDialogue(rootDir);
  const account = createAccount(store, options);

  function decorate(note) {
    if (!note) return null;
    return {
      ...note,
      durationText: formatDuration(note.durationMs),
      createdAtText: formatLocalDateTime(note.createdAt),
    };
  }

  function fail(error) {
    return { ok: false, message: error instanceof Error ? error.message : "操作失败" };
  }

  return {
    dialogueStatus: dialogue.status,
    activateDialogue: dialogue.activate,
    summaryProfiles() {
      return profileOptions(store.currentSettings());
    },
    getSnapshot() {
      const settings = store.currentSettings();
      const session = store.readSession();
      const status = account.status();
      const effective = effectiveServerUrl(session.serverUrl);
      return {
        version: APP_VERSION,
        notes: store.listNotes().map(decorate),
        settings,
        profiles: aiProfiles(settings),
        serverUrl: session.serverUrl,
        effectiveServerUrl: effective,
        officialServerUrl: OFFICIAL_SERVER_URL,
        username: session.username,
        loggedIn: Boolean(session.token),
        revision: session.revision,
        syncStatus: status.syncStatus,
        hasPassword: status.hasPassword,
        insecureWarning: insecureServerWarning(effective),
        sttModel: store.getSttModel(),
        defaultSystemPrompt: DEFAULT_SYSTEM_PROMPT,
      };
    },
    listNotes() {
      return store.listNotes().map(decorate);
    },
    getNote(id) {
      return decorate(store.getNote(id));
    },
    startRecording: () => store.startRecording(),
    saveRecording(input) {
      try {
        return { ok: true, note: decorate(store.createNote(input || {})) };
      } catch (error) {
        return fail(error);
      }
    },
    saveRecordingInfo(id, title, remark) {
      try {
        const note = store.updateNote(id, (current) => recordingEdits(current, title, remark));
        return { ok: true, note: decorate(note) };
      } catch (error) {
        return fail(error);
      }
    },
    saveTranscript(id, text) {
      const transcript = String(text ?? "").replace(/\r\n/g, "\n").trim();
      try {
        const note = store.updateNote(id, {
          transcript,
          transcriptStatus: transcript ? "done" : "empty",
          transcriptError: "",
        });
        return { ok: true, note: decorate(note) };
      } catch (error) {
        return fail(error);
      }
    },
    deleteNote(id) {
      try {
        store.deleteNote(id);
        return { ok: true };
      } catch (error) {
        return fail(error);
      }
    },
    recordingLocation(id) {
      try {
        const location = id === undefined ? store.recordingDirectory() : store.recordingFile(id);
        return { ok: true, path: location };
      } catch (error) {
        return fail(error);
      }
    },
    readAudio(id) {
      try {
        return { ok: true, ...store.readAudio(id) };
      } catch (error) {
        return fail(error);
      }
    },
    async transcribeNote(id) {
      const existing = store.getNote(id);
      if (!existing) return { ok: false, message: "找不到这条录音" };
      store.updateNote(id, { transcriptStatus: "running", transcriptError: "" });
      // 转写期间手动保存的原文优先，避免异步结果覆盖用户编辑。
      const complete = (patch) => {
        const current = store.getNote(id);
        if (current?.transcriptStatus !== "running") return current;
        return store.updateNote(id, patch);
      };
      try {
        const text = await transcribeWavFile(store.recordingFile(id), {
          cacheDir: path.join(store.rootDir, "models"),
          model: store.getSttModel(),
          dialogue: dialogue.config(),
        });
        const note = complete({
          transcript: text,
          transcriptStatus: "done",
          transcriptError: "",
        });
        return { ok: true, note: decorate(note) };
      } catch (error) {
        const message = error instanceof Error ? error.message : "转写失败，请稍后重试。录音已保留。";
        const note = complete({ transcriptStatus: "error", transcriptError: message });
        return { ok: false, message, note: decorate(note) };
      }
    },
    async summarizeNote(id, hooks = {}) {
      const existing = store.getNote(id);
      if (!existing) return { ok: false, message: "找不到这条录音" };
      const settings = settingsForProfile(store.currentSettings(), hooks.profileId, hooks.model);
      if (!settings) return { ok: false, message: "接口或模型已变更，请重新选择" };
      const validation = validateSettings(settings);
      if (!validation.ok) {
        const note = store.updateNote(id, { summaryStatus: "error", summaryError: validation.message });
        return { ok: false, message: validation.message, note: decorate(note) };
      }
      store.updateNote(id, { summaryStatus: "running", summaryError: "" });
      const result = await createSummary(existing.transcript, settings, hooks);
      if (!result.ok) {
        const note = store.updateNote(id, { summaryStatus: "error", summaryError: result.message });
        return { ok: false, message: result.message, note: decorate(note) };
      }
      const note = store.updateNote(id, (current) => ({
        summary: result.summary,
        summaryStatus: "done",
        summaryError: "",
        summaryModel: result.model,
        title: current.titleEdited ? current.title : summaryTitle(result.summary, current.createdAt),
      }));
      return { ok: true, note: decorate(note), message: "" };
    },
    setServerUrl(input) {
      const normalized = normalizeServerInput(input);
      if (!normalized.ok) return normalized;
      store.updateSession({ serverUrl: normalized.serverUrl });
      const effective = effectiveServerUrl(normalized.serverUrl);
      return {
        ok: true,
        serverUrl: normalized.serverUrl,
        effectiveServerUrl: effective,
        insecureWarning: insecureServerWarning(effective),
      };
    },
    restoreOfficialServer() {
      store.updateSession({ serverUrl: "" });
      const effective = effectiveServerUrl("");
      return {
        ok: true,
        serverUrl: "",
        effectiveServerUrl: effective,
        insecureWarning: insecureServerWarning(effective),
      };
    },
    register(input) {
      return account.register(input);
    },
    login(input) {
      return account.login(input);
    },
    logout() {
      return account.logout();
    },
    saveSttModel(model) {
      return { ok: true, model: store.setSttModel(model) };
    },
    saveSettings(input, password) {
      if (input?.profiles) {
        const prepared = prepareProfiles(input.profiles);
        if (!prepared.ok) return prepared;
      }
      if (input && Object.prototype.hasOwnProperty.call(input, "sttModel")) {
        store.setSttModel(input.sttModel);
      }
      return account.saveSettings({
        profiles: input && input.profiles,
        openai: input && input.openai,
        summary: input && input.summary,
      }, password);
    },
    uploadConfig(password) {
      return account.uploadConfig(password);
    },
    downloadConfig(password) {
      return account.downloadConfig(password);
    },
    resolveConflict(choice, password) {
      return account.resolveConflict(choice, password);
    },
  };
}

module.exports = {
  createDesktopApp,
};
