"use strict";

function showInfo(message) {
  const text = message || "已完成";
  if (typeof wx === "undefined") return;
  if (Array.from(text).length <= 7) {
    wx.showToast({ title: text, icon: "none" });
    return;
  }
  wx.showModal({
    title: "提示",
    content: text,
    showCancel: false,
  });
}

module.exports = {
  showInfo,
};
