"use strict";

const syncCrypto = require("./sync-crypto.js");
const { applySettings } = require("./sync-payload.js");
const { CLOUD_DECRYPT_KEEP } = require("./copy.js");

function planLoginSync(input) {
  if (input.remotePayload == null) {
    if (input.hasLocal) {
      return { ok: true, type: "upload", revision: 0, settings: input.localSettings };
    }
    return { ok: true, type: "keep-empty", settings: applySettings(null, {}) };
  }
  try {
    const decrypted = syncCrypto.decryptSyncPayload(input.username, input.password, input.remotePayload);
    if (!Number.isInteger(input.remoteRevision) || input.remoteRevision < 0) {
      return { ok: false, type: "keep-local", message: "云端版本号无效" };
    }
    return {
      ok: true,
      type: "apply-cloud",
      revision: input.remoteRevision,
      settings: applySettings(decrypted, {}),
    };
  } catch (err) {
    return { ok: false, type: "keep-local", message: CLOUD_DECRYPT_KEEP };
  }
}

function planConflictChoice(input) {
  const config = input.config;
  if (!config || !Number.isInteger(config.revision) || config.revision < 0) {
    return { ok: false, message: "云端版本号无效" };
  }
  if (input.choice === "local") {
    return { ok: true, type: "upload", revision: config.revision, settings: input.localSettings };
  }
  if (input.choice === "cloud") {
    if (typeof config.payload !== "string" || !config.payload) {
      return { ok: false, type: "keep-local", message: CLOUD_DECRYPT_KEEP };
    }
    try {
      const decrypted = syncCrypto.decryptSyncPayload(input.username, input.password, config.payload);
      return {
        ok: true,
        type: "apply-cloud",
        revision: config.revision,
        settings: applySettings(decrypted, {}),
      };
    } catch (err) {
      return { ok: false, type: "keep-local", message: CLOUD_DECRYPT_KEEP };
    }
  }
  return { ok: false, message: "未知的冲突选择" };
}

module.exports = {
  planConflictChoice,
  planLoginSync,
};
