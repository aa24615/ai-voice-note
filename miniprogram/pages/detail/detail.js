"use strict";

const copy = require("../../utils/copy.js");
const { getIo } = require("../../utils/wx-io.js");
const { joinUserPath } = require("../../utils/paths.js");
const { deleteNote, getNote, presentNote, saveTranscript } = require("../../utils/notes.js");
const { loadRecognitionManager } = require("../../utils/plugin.js");
const { loadSession } = require("../../utils/session.js");
const { loadSettings } = require("../../utils/settings-store.js");
const { profileOptions } = require("../../utils/sync-payload.js");
const { summarizeNote, summaryProgressText } = require("../../utils/summary-run.js");
const { showInfo } = require("../../utils/ui.js");
const { wxPostChat } = require("../../utils/wx-net.js");

Page({
  data: {
    profileOptions: [],
    profileIndex: 0,
    missing: false,
    title: "",
    timeText: "",
    durationText: "",
    transcript: "",
    transcriptStatus: "empty",
    transcriptError: "",
    summary: "",
    summaryStatus: "empty",
    summaryError: "",
    summaryModel: "",
    progressText: "",
    playing: false,
    pluginReady: true,
    pluginHint: copy.PLUGIN_HINT,
  },
  onLoad(options) {
    this.noteId = options && options.id ? options.id : "";
    this.note = null;
    this.dirty = false;
    this.left = false;
    this.busy = false;
    this.unloaded = false;
    this.pluginReady = Boolean(loadRecognitionManager());
    this.setData({ pluginReady: this.pluginReady });
  },
  onShow() {
    if (this.left) {
      this.left = false;
      this.dirty = false;
    }
    if (this.busy) return;
    this.loadProfiles().catch(() => showInfo("读取总结接口失败"));
    if (!this.dirty) this.reload();
  },
  async loadProfiles() {
    const session = await loadSession(getIo());
    const options = profileOptions(await loadSettings(getIo(), session.username));
    this.setData({ profileOptions: options, profileIndex: 0 });
  },
  selectProfile(e) {
    this.setData({ profileIndex: Number(e.detail.value) });
  },
  onHide() {
    this.left = true;
    if (this.audio && this.data.playing) {
      this.audio.pause();
      this.setData({ playing: false });
    }
  },
  onUnload() {
    this.unloaded = true;
    if (this.audio) {
      this.audio.destroy();
      this.audio = null;
    }
  },
  async reload() {
    if (!this.noteId) {
      this.setData({ missing: true });
      return;
    }
    try {
      const note = await getNote(getIo(), this.noteId);
      if (!note) {
        this.note = null;
        this.setData({ missing: true });
        return;
      }
      this.applyNote(note);
    } catch (err) {
      showInfo(err && err.message ? err.message : "笔记读取失败");
    }
  },
  applyNote(note) {
    this.note = note;
    const view = presentNote(note);
    this.data.transcript = view.transcript;
    this.setData({
      missing: false,
      title: view.title,
      imported: Boolean(view.imported),
      remark: view.remark,
      timeText: view.timeText,
      durationText: view.durationText,
      transcript: view.transcript,
      transcriptStatus: view.transcriptStatus,
      transcriptError: view.transcriptError,
      summary: view.summary,
      summaryStatus: view.summaryStatus,
      summaryError: view.summaryError,
      summaryModel: view.summaryModel,
      progressText: view.summaryStatus === "running" ? (this.data.progressText || "正在总结") : "",
    });
    if (view.title) wx.setNavigationBarTitle({ title: view.title });
  },
  onTranscript(e) {
    this.data.transcript = e.detail.value;
    this.dirty = true;
  },
  async saveText() {
    if (this.busy) return;
    this.busy = true;
    try {
      const note = await saveTranscript(getIo(), this.noteId, this.data.transcript);
      if (!note) {
        showInfo("找不到这条录音");
        return;
      }
      this.dirty = false;
      this.applyNote(note);
      showInfo("已保存");
    } catch (err) {
      showInfo(err && err.message ? err.message : "保存失败");
    } finally {
      this.busy = false;
    }
  },
  retranscribe() {
    if (!this.pluginReady) {
      showInfo(copy.PLUGIN_HINT);
      return;
    }
    const text = this.data.transcript || "";
    const go = () => {
      wx.navigateTo({ url: `/pages/record/record?noteId=${this.noteId}` });
    };
    if (text.length > 0) {
      wx.showModal({
        title: "重新转写",
        content: `${copy.RETRANSCRIBE_CONFIRM}。需要再录一段，这条笔记里的音频也会被替换。`,
        confirmText: "继续",
        success(res) {
          if (res.confirm) go();
        },
      });
      return;
    }
    go();
  },
  async summarize() {
    if (this.busy) return;
    const selected = this.data.profileOptions[this.data.profileIndex];
    if (!selected) return showInfo("请先选择总结接口");
    this.busy = true;
    this.setData({ progressText: "正在总结", summaryStatus: "running" });
    try {
      const session = await loadSession(getIo());
      const result = await summarizeNote({
        profileId: selected.id, model: selected.model,
        io: getIo(),
        username: session.username,
        noteId: this.noteId,
        transcript: this.data.transcript,
        postChat: wxPostChat,
        onProgress: (progress) => {
          if (!this.unloaded) this.setData({ progressText: summaryProgressText(progress) });
        },
      });
      this.dirty = false;
      if (result.note) this.applyNote(result.note);
      else this.setData({ summaryStatus: this.note ? this.note.summaryStatus : "empty", progressText: "" });
      if (!result.ok) showInfo(result.message || "总结失败");
      else showInfo("已生成总结");
    } catch (err) {
      showInfo(err && err.message ? err.message : "总结失败");
      await this.reload();
    } finally {
      this.busy = false;
    }
  },
  togglePlay() {
    const note = this.note;
    if (!note || !note.audioFile) {
      showInfo("没有录音文件");
      return;
    }
    if (!this.audio) {
      this.audio = wx.createInnerAudioContext();
      this.audio.obeyMuteSwitch = false;
      this.audio.onEnded(() => {
        if (!this.unloaded) this.setData({ playing: false });
      });
      this.audio.onError(() => {
        if (!this.unloaded) this.setData({ playing: false });
        showInfo("无法播放录音");
      });
    }
    if (this.data.playing) {
      this.audio.pause();
      this.setData({ playing: false });
      return;
    }
    this.audio.src = joinUserPath(wx.env.USER_DATA_PATH, note.audioFile);
    this.audio.play();
    this.setData({ playing: true });
  },
  remove() {
    wx.showModal({
      title: "删除录音",
      content: copy.DELETE_CONFIRM,
      confirmText: "删除",
      confirmColor: "#9F2D2D",
      success: async (res) => {
        if (!res.confirm) return;
        try {
          await deleteNote(getIo(), this.noteId);
          wx.navigateBack({
            fail() {
              wx.reLaunch({ url: "/pages/index/index" });
            },
          });
        } catch (err) {
          showInfo(err && err.message ? err.message : "删除失败");
        }
      },
    });
  },
});
