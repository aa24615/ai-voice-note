"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.resolve(__dirname, "..");

test("setOfficialServer writes only the selected client", async () => {
  const os = require("node:os");
  const { mkdtempSync, mkdirSync, copyFileSync, readFileSync, rmSync } = fs;
  const { setOfficialServer } = await import("./set-official-server.mjs");
  const project = mkdtempSync(path.join(os.tmpdir(), "tingji-official-"));
  try {
    mkdirSync(path.join(project, "miniprogram/config"), { recursive: true });
    mkdirSync(path.join(project, "desktop"), { recursive: true });
    mkdirSync(path.join(project, "android"), { recursive: true });
    for (const file of [
      "miniprogram/config/official.js",
      "desktop/official-server.js",
      "android/official.properties",
    ]) {
      copyFileSync(path.join(root, file), path.join(project, file));
    }
    setOfficialServer("https://android.example.com", project, "android");
    assert.match(readFileSync(path.join(project, "android/official.properties"), "utf8"), /official\.server\.url=https:\/\/android\.example\.com/);
    assert.match(readFileSync(path.join(project, "desktop/official-server.js"), "utf8"), /https:\/\/api\.example\.com/);
    assert.match(readFileSync(path.join(project, "miniprogram/config/official.js"), "utf8"), /https:\/\/api\.example\.com/);
  } finally {
    rmSync(project, { recursive: true, force: true });
  }
});

test("packaged official server files keep the marker and default URL", () => {
  const files = [
    "miniprogram/config/official.js",
    "desktop/official-server.js",
    "android/official.properties",
  ];
  for (const file of files) {
    const text = fs.readFileSync(path.join(root, file), "utf8");
    assert.match(text, /TINGJI_OFFICIAL_SERVER_URL/);
    assert.match(text, /https:\/\/api\.example\.com/);
  }
});
