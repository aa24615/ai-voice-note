"use strict";

const copy = require("../../utils/copy.js");
const { getIo } = require("../../utils/wx-io.js");
const { loadRecognitionManager } = require("../../utils/plugin.js");
const { normalizeDuration, recordClock } = require("../../utils/record-note.js");
const { replaceRecording, saveNewRecording } = require("../../utils/recordings.js");
const { showInfo } = require("../../utils/ui.js");

const RECORDER_OPTIONS = {
  duration: copy.MAX_RECORD_MS,
  sampleRate: 16000,
  numberOfChannels: 1,
  encodeBitRate: 48000,
  format: "mp3",
};

function ensureRecord() {
  return new Promise((resolve) => {
    wx.getSetting({
      success(res) {
        const auth = res && res.authSetting ? res.authSetting : {};
        if (auth["scope.record"]) {
          resolve(true);
          return;
        }
        wx.authorize({
          scope: "scope.record",
          success() {
            resolve(true);
          },
          fail() {
            resolve(false);
          },
        });
      },
      fail() {
        resolve(false);
      },
    });
  });
}

Page({
  data: Object.assign({
    recording: false,
    saving: false,
    pluginReady: true,
    partial: "",
    hint: "",
  }, recordClock(0)),
  onLoad(options) {
    this.noteId = options && options.noteId ? options.noteId : "";
    this.phase = "idle";
    this.finished = false;
    this.usingPlugin = false;
    this.unloaded = false;
    this.startedAt = 0;
    this.recorder = wx.getRecorderManager();
    this.recorder.onStop((res) => {
      if (this.usingPlugin) return;
      this.finish({
        tempFilePath: res && res.tempFilePath,
        durationMs: res && res.duration,
        transcript: "",
        pluginUsed: false,
      });
    });
    this.recorder.onError(() => {
      if (this.usingPlugin) return;
      this.onEngineError(null);
    });
    this.pluginManager = loadRecognitionManager();
    if (!this.pluginManager) {
      this.setData({ pluginReady: false, hint: copy.PLUGIN_HINT });
    } else {
      this.pluginManager.onStop = (res) => {
        if (!this.usingPlugin) return;
        this.finish({
          tempFilePath: res && res.tempFilePath,
          durationMs: res && res.duration,
          transcript: res && res.result ? res.result : "",
          pluginUsed: true,
        });
      };
      this.pluginManager.onError = (res) => {
        if (!this.usingPlugin) return;
        this.onEngineError(res);
      };
      this.pluginManager.onRecognize = (res) => {
        if (!this.usingPlugin || this.unloaded) return;
        this.setData({ partial: res && res.result ? res.result : "" });
      };
    }
  },
  onHide() {
    if (this.phase === "recording") this.stop();
  },
  onUnload() {
    this.unloaded = true;
    if (this.phase === "recording") this.stop();
    this.clearTick();
  },
  clearTick() {
    if (this.tick) {
      clearInterval(this.tick);
      this.tick = null;
    }
  },
  toggle() {
    if (this.data.saving) return;
    if (this.phase === "recording") {
      this.stop();
      return;
    }
    if (this.phase === "idle") this.start();
  },
  async start() {
    if (this.phase !== "idle") return;
    const allowed = await ensureRecord();
    if (!allowed) {
      wx.showModal({
        title: "无法录音",
        content: copy.MIC_DENIED,
        confirmText: "去设置",
        success(res) {
          if (res.confirm && wx.openSetting) wx.openSetting({});
        },
      });
      return;
    }
    this.finished = false;
    this.startedAt = Date.now();
    this.phase = "recording";
    this.setData(Object.assign({ recording: true, saving: false, partial: "" }, recordClock(0)));
    this.clearTick();
    this.tick = setInterval(() => {
      if (this.phase !== "recording") return;
      const elapsed = Date.now() - this.startedAt;
      if (!this.unloaded) this.setData(recordClock(elapsed));
      if (elapsed >= copy.MAX_RECORD_MS) this.stop();
    }, 200);
    this.startEngine();
  },
  startEngine() {
    if (this.pluginManager) {
      try {
        this.pluginManager.start({ duration: copy.MAX_RECORD_MS, lang: "zh_CN" });
        this.usingPlugin = true;
        return;
      } catch (err) {
        this.pluginManager = null;
        this.usingPlugin = false;
        this.setData({ pluginReady: false, hint: copy.PLUGIN_HINT });
      }
    }
    this.usingPlugin = false;
    this.recorder.start(RECORDER_OPTIONS);
  },
  stop() {
    if (this.phase !== "recording") return;
    this.phase = "stopping";
    this.clearTick();
    try {
      if (this.usingPlugin && this.pluginManager) this.pluginManager.stop();
      else this.recorder.stop();
    } catch (err) {
      this.abortRecord("录音失败，请检查麦克风后重试");
    }
  },
  onEngineError(res) {
    const temp = res && res.tempFilePath;
    if (temp) {
      this.finish({
        tempFilePath: temp,
        durationMs: res.duration,
        transcript: res.result || "",
        pluginUsed: this.usingPlugin,
      });
      return;
    }
    if (this.usingPlugin && this.phase === "recording") {
      this.pluginManager = null;
      this.usingPlugin = false;
      if (!this.unloaded) this.setData({ pluginReady: false, hint: copy.PLUGIN_HINT });
      try {
        this.recorder.start(RECORDER_OPTIONS);
        return;
      } catch (err) {
        this.abortRecord("录音失败，请检查麦克风后重试");
        return;
      }
    }
    if (this.phase === "stopping") {
      this.abortRecord("没有录到音频");
      return;
    }
    this.abortRecord("录音失败，请检查麦克风后重试");
  },
  abortRecord(message) {
    if (this.finished) return;
    this.phase = "idle";
    this.usingPlugin = false;
    this.clearTick();
    if (!this.unloaded) this.setData({ recording: false, saving: false });
    if (message) showInfo(message);
  },
  async finish(payload) {
    if (this.finished) return;
    if (!payload || !payload.tempFilePath) {
      this.abortRecord("没有录到音频");
      return;
    }
    this.finished = true;
    this.phase = "saving";
    this.clearTick();
    if (!this.unloaded) this.setData({ recording: false, saving: true, partial: "" });
    try {
      const durationMs = normalizeDuration(payload.durationMs, Date.now() - this.startedAt);
      const io = getIo();
      const fields = {
        tempFilePath: payload.tempFilePath,
        durationMs,
        transcript: payload.transcript,
        pluginUsed: payload.pluginUsed,
        recognizeError: payload.recognizeError || "",
      };
      let note;
      if (this.noteId) {
        note = await replaceRecording(io, Object.assign({ noteId: this.noteId }, fields));
        if (!note) throw new Error("找不到这条录音");
      } else {
        note = await saveNewRecording(io, fields);
      }
      const url = `/pages/detail/detail?id=${note.id}`;
      if (this.noteId) {
        wx.navigateBack({
          fail() {
            wx.redirectTo({ url });
          },
        });
      } else {
        wx.redirectTo({ url });
      }
    } catch (err) {
      this.finished = false;
      this.phase = "idle";
      if (!this.unloaded) this.setData({ saving: false, recording: false });
      showInfo(err && err.message ? err.message : "录音保存失败，请再录一次");
    }
  },
});
