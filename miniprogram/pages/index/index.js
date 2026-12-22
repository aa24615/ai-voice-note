"use strict";

const copy = require("../../utils/copy.js");
const { getIo } = require("../../utils/wx-io.js");
const { loadNotes, presentNote, saveRecordingInfo } = require("../../utils/notes.js");
const { showInfo } = require("../../utils/ui.js");
const { periods, filterNotes } = require("../../utils/recording-filter.js");
const { chooseRecording, importAudio } = require("../../utils/import-audio.js");
const pageSize = 50;

function preview(note) {
  return { ...note, remark: Array.from(note.remark).slice(0, 90).join("") };
}

Page({
  data: {
    notes: [],
    query: "",
    periods: periods.map((item) => item[1]),
    periodIndex: 0,
    start: "",
    end: "",
    custom: false,
    filtering: false,
    total: 0,
    rangeError: "",
    editingId: "",
    nameDraft: "",
    remarkDraft: "",
    saving: false,
    importing: false,
    slogan: copy.SLOGAN,
    emptyText: copy.EMPTY_LIST,
    loadError: "",
  },
  onShow() {
    this.reload();
  },
  onPullDownRefresh() {
    this.reload().finally(() => {
      wx.stopPullDownRefresh();
    });
  },
  async reload() {
    try {
      const notes = await loadNotes(getIo());
      if (this.data.editingId && !notes.some((item) => item.id === this.data.editingId)) this.cancelInfo();
      // 列表不需要把长转写和总结传给视图层。
      this.allNotes = notes.map(({ id, createdAt, durationMs, title, remark }) =>
        presentNote({ id, createdAt, durationMs, title, remark }));
      this.applyFilters({ loadError: "" }, Math.max(this.data.notes.length, pageSize));
    } catch (err) {
      const message = err && err.message ? err.message : "笔记读取失败";
      this.setData({ loadError: message });
      showInfo(message);
    }
  },
  applyFilters(patch, limit = pageSize) {
    const { query, periodIndex, start, end } = { ...this.data, ...patch };
    const period = periods[periodIndex][0];
    const result = filterNotes(this.allNotes || [], { query, period, start, end });
    this.matches = result.items;
    this.setData({
      ...patch,
      filtering: Boolean(query || period !== "all"),
      custom: period === "custom",
      rangeError: result.error,
      total: this.matches.length,
      notes: this.matches.slice(0, limit).map(preview),
    });
  },
  search(e) {
    this.applyFilters({ query: e.detail.value });
  },
  selectPeriod(e) {
    this.applyFilters({ periodIndex: Number(e.detail.value) });
  },
  selectDate(e) {
    const field = e.currentTarget.dataset.field;
    this.applyFilters({ [field]: e.detail.value || "" });
  },
  resetFilters() {
    if (this.data.editingId) return;
    this.applyFilters({ query: "", periodIndex: 0, start: "", end: "" });
  },
  onReachBottom() {
    const offset = this.data.notes.length;
    if (!this.matches || offset >= this.matches.length) return;
    const patch = {};
    this.matches.slice(offset, offset + pageSize).forEach((note, i) => {
      patch["notes[" + (offset + i) + "]"] = preview(note);
    });
    this.setData(patch);
  },
  editInfo(e) {
    if (this.data.saving) return;
    const note = this.allNotes.find((item) => item.id === e.currentTarget.dataset.id);
    if (!note) return;
    if (this.data.editingId) return showInfo("请先保存或取消当前编辑");
    this.originalTitle = note.title;
    this.setData({ editingId: note.id, nameDraft: note.title, remarkDraft: note.remark });
  },
  changeName(e) {
    this.setData({ nameDraft: e.detail.value });
  },
  changeRemark(e) {
    this.setData({ remarkDraft: e.detail.value });
  },
  cancelInfo() {
    this.setData({ editingId: "", nameDraft: "", remarkDraft: "" });
  },
  async saveInfo() {
    const { editingId, nameDraft, remarkDraft, saving } = this.data;
    if (!editingId || saving) return;
    this.setData({ saving: true });
    try {
      const name = nameDraft.trim();
      const updated = await saveRecordingInfo(getIo(), editingId, name === this.originalTitle ? null : name, remarkDraft);
      this.cancelInfo();
      await this.reload();
      showInfo(updated ? "已保存" : "找不到这条录音");
    } catch {
      showInfo("保存失败，请重试");
    } finally {
      this.setData({ saving: false });
    }
  },
  openSettings() {
    wx.navigateTo({ url: "/pages/settings/settings" });
  },
  async importRecording() {
    if (this.data.importing || this.data.editingId) return;
    this.setData({ importing: true });
    let loading = false;
    try {
      const file = await chooseRecording();
      if (!file) return;
      wx.showLoading({ title: "正在导入", mask: true });
      loading = true;
      const note = await importAudio(getIo(), file);
      this.resetFilters();
      await this.reload();
      wx.navigateTo({ url: "/pages/detail/detail?id=" + note.id });
    } catch (error) {
      if (loading) wx.hideLoading();
      loading = false;
      showInfo(error.message || "无法导入这条录音。");
    } finally {
      if (loading) wx.hideLoading();
      this.setData({ importing: false });
    }
  },
  startRecord() {
    wx.navigateTo({ url: "/pages/record/record" });
  },
  openDetail(e) {
    const id = e.currentTarget.dataset.id;
    wx.navigateTo({ url: `/pages/detail/detail?id=${id}` });
  },
});
