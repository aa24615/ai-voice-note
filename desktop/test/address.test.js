"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const { OFFICIAL_SERVER_URL } = require("../official-server");
const { INSECURE_WARNING, joinServerUrl } = require("../lib/address");
const { createDesktopApp } = require("../lib/service");
const { removeDir, tempDir } = require("./helpers");

test("an empty server address falls back to the packaged official URL", () => {
  const dir = tempDir();
  try {
    const app = createDesktopApp(dir);
    const snapshot = app.getSnapshot();
    assert.equal(snapshot.serverUrl, "");
    assert.equal(snapshot.effectiveServerUrl, OFFICIAL_SERVER_URL);
    assert.equal(snapshot.officialServerUrl, OFFICIAL_SERVER_URL);
    assert.equal(snapshot.insecureWarning, "");

    const custom = app.setServerUrl("http://192.168.1.20:8787/");
    assert.equal(custom.ok, true);
    assert.equal(custom.effectiveServerUrl, "http://192.168.1.20:8787");
    assert.equal(custom.insecureWarning, INSECURE_WARNING);
    assert.equal(app.getSnapshot().serverUrl, "http://192.168.1.20:8787");

    const restored = app.restoreOfficialServer();
    assert.equal(restored.serverUrl, "");
    assert.equal(restored.effectiveServerUrl, OFFICIAL_SERVER_URL);
    assert.equal(app.getSnapshot().insecureWarning, "");

    const sameAsOfficial = app.setServerUrl(OFFICIAL_SERVER_URL);
    assert.equal(sameAsOfficial.serverUrl, "");
    assert.equal(app.setServerUrl("http://127.0.0.1:8787").insecureWarning, "");
    assert.equal(app.setServerUrl("http://localhost:8787").insecureWarning, "");
    assert.equal(app.setServerUrl("http://10.0.2.2:8787").insecureWarning, "");
    assert.equal(app.setServerUrl("https://files.example.com").insecureWarning, "");
    assert.equal(app.setServerUrl("http://10.1.1.1:8787").insecureWarning, INSECURE_WARNING);
    assert.equal(app.setServerUrl("ftp://127.0.0.1").ok, false);
    assert.match(app.setServerUrl("not a url").message, /http/);
    assert.equal(app.setServerUrl("http://user:secret@127.0.0.1:8787").ok, false);
    assert.equal(joinServerUrl("https://example.com/tingji/", "/api/v1/me"), "https://example.com/tingji/api/v1/me");
    assert.equal(joinServerUrl("http://127.0.0.1:8787", "/api/v1/me"), "http://127.0.0.1:8787/api/v1/me");
  } finally {
    removeDir(dir);
  }
});
