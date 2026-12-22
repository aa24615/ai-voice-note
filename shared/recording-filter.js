"use strict";

// Electron 的隔离渲染进程通过普通 script 加载，小程序和测试使用 CommonJS。
(function () {
  const periods = [
    ["all", "全部时间"], ["today", "今天"], ["yesterday", "昨天"],
    ["week", "近 7 天"], ["last30", "近 30 天"], ["month", "本月"], ["custom", "自定义日期"],
  ];

  function localDay(date) {
    if (Number.isNaN(date.getTime())) return "";
    const pad = (n) => String(n).padStart(2, "0");
    return date.getFullYear() + "-" + pad(date.getMonth() + 1) + "-" + pad(date.getDate());
  }

  function dateRange(period, start = "", end = "", now = new Date()) {
    // 按当地日历回退，跨夏令时的一天不一定是 24 小时。
    const daysAgo = (n) => localDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() - n));
    const today = localDay(now);
    switch (period) {
      case "today": return [today, today];
      case "yesterday": return [daysAgo(1), daysAgo(1)];
      case "week": return [daysAgo(6), today];
      case "last30": return [daysAgo(29), today];
      case "month": return [today.slice(0, 8) + "01", localDay(new Date(now.getFullYear(), now.getMonth() + 1, 0))];
      case "custom": return [start, end];
      default: return ["", ""];
    }
  }

  function filterNotes(notes, { query = "", scope, period, start, end } = {}, now) {
    const [from, to] = dateRange(period, start, end, now);
    if (from && to && from > to) return { items: [], error: "开始日期不能晚于结束日期" };
    const keyword = query.trim().toLowerCase();
    const contains = (text) => typeof text === "string" && text.toLowerCase().includes(keyword);
    const items = notes.filter((note) => {
      if (from || to) {
        const day = localDay(new Date(note.createdAt));
        if (!day || (from && day < from) || (to && day > to)) return false;
      }
      if (!keyword || contains(note.title)) return true;
      return scope === "full" && (contains(note.remark) || contains(note.createdAtText) ||
        contains(note.transcript) || contains(note.summary));
    });
    return { items, error: "" };
  }

  const api = { periods, dateRange, filterNotes };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else window.RecordingFilter = api;
})();
