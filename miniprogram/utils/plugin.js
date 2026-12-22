"use strict";

function loadRecognitionManager() {
  if (typeof requirePlugin !== "function") return null;
  try {
    const plugin = requirePlugin("WechatSI");
    if (!plugin || typeof plugin.getRecordRecognitionManager !== "function") return null;
    return plugin.getRecordRecognitionManager();
  } catch (err) {
    return null;
  }
}

module.exports = {
  loadRecognitionManager,
};
