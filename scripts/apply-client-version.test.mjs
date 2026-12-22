import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { applyClientVersion } from "./apply-client-version.mjs";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function makeProject() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "tingji-version-"));
  fs.mkdirSync(path.join(root, "android"), { recursive: true });
  fs.mkdirSync(path.join(root, "desktop/lib"), { recursive: true });
  fs.mkdirSync(path.join(root, "miniprogram/utils"), { recursive: true });
  fs.copyFileSync(path.join(repoRoot, "android/version.properties"), path.join(root, "android/version.properties"));
  fs.copyFileSync(path.join(repoRoot, "desktop/package.json"), path.join(root, "desktop/package.json"));
  fs.copyFileSync(path.join(repoRoot, "desktop/package-lock.json"), path.join(root, "desktop/package-lock.json"));
  fs.copyFileSync(path.join(repoRoot, "desktop/lib/constants.js"), path.join(root, "desktop/lib/constants.js"));
  fs.copyFileSync(path.join(repoRoot, "miniprogram/utils/copy.js"), path.join(root, "miniprogram/utils/copy.js"));
  fs.writeFileSync(path.join(root, "CHANGELOG.md"), "# 更新记录\n\n发版时在这里追加版本说明。\n");
  return root;
}

function read(root, file) {
  return fs.readFileSync(path.join(root, file), "utf8");
}

test("android release does not change the other clients", () => {
  const root = makeProject();
  const beforeLock = JSON.parse(fs.readFileSync(path.join(repoRoot, "desktop/package-lock.json"), "utf8"));
  const desktopBefore = JSON.parse(read(root, "desktop/package.json")).version;
  const constantsBefore = read(root, "desktop/lib/constants.js");
  const miniprogramBefore = read(root, "miniprogram/utils/copy.js");
  try {
    const plan = applyClientVersion(root, {
      client: "android",
      version: "0.2.0",
      versionCode: 3,
      releaseType: "minor",
    });
    assert.deepEqual(plan, {
      client: "android",
      version: "0.2.0",
      versionCode: "3",
      tag: "android-v0.2.0",
      title: "AI声记 Android 0.2.0",
    });
    assert.match(read(root, "android/version.properties"), /^VERSION_CODE=3$/m);
    assert.match(read(root, "android/version.properties"), /^VERSION_NAME=0\.2\.0$/m);
    assert.equal(JSON.parse(read(root, "desktop/package.json")).version, desktopBefore);
    assert.equal(read(root, "desktop/lib/constants.js"), constantsBefore);
    assert.equal(read(root, "miniprogram/utils/copy.js"), miniprogramBefore);
    assert.match(read(root, "CHANGELOG.md"), /^# 更新记录\n\n## Android 0\.2\.0\n\n- 更新类型：特性更新\n- versionCode：3\n/);
    assert.equal(
      JSON.parse(read(root, "desktop/package-lock.json")).packages["node_modules/@huggingface/transformers"].version,
      beforeLock.packages["node_modules/@huggingface/transformers"].version,
    );
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("desktop release updates its own version files", () => {
  const root = makeProject();
  const androidBefore = read(root, "android/version.properties");
  const miniprogramBefore = read(root, "miniprogram/utils/copy.js");
  try {
    applyClientVersion(root, { client: "desktop", version: "0.1.1", releaseType: "patch" });
    assert.equal(JSON.parse(read(root, "desktop/package.json")).version, "0.1.1");
    assert.equal(JSON.parse(read(root, "desktop/package.json")).build.appId, "app.tingji");
    const lock = JSON.parse(read(root, "desktop/package-lock.json"));
    assert.equal(lock.version, "0.1.1");
    assert.equal(lock.packages[""].version, "0.1.1");
    assert.match(read(root, "desktop/lib/constants.js"), /APP_VERSION = "0\.1\.1"/);
    assert.equal(read(root, "android/version.properties"), androidBefore);
    assert.equal(read(root, "miniprogram/utils/copy.js"), miniprogramBefore);
    assert.match(read(root, "CHANGELOG.md"), /## 桌面端 0\.1\.1\n\n- 更新类型：修复补丁\n- 安装包：Windows\n/);
    assert.equal(JSON.parse(read(root, "release-plan.json")).tag, "desktop-v0.1.1");
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("miniprogram release updates the about copy", () => {
  const root = makeProject();
  const androidBefore = read(root, "android/version.properties");
  const desktopBefore = read(root, "desktop/package.json");
  try {
    applyClientVersion(root, { client: "miniprogram", version: "1.0.0", releaseType: "major" });
    const copy = read(root, "miniprogram/utils/copy.js");
    assert.match(copy, /const VERSION = "1\.0\.0"/);
    assert.match(copy, /版本 1\.0\.0。录音和笔记只在本机/);
    assert.equal(read(root, "android/version.properties"), androidBefore);
    assert.equal(read(root, "desktop/package.json"), desktopBefore);
    assert.match(read(root, "CHANGELOG.md"), /## 小程序 1\.0\.0\n\n- 更新类型：版本升级\n/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("applyClientVersion rejects an unknown client or release type", () => {
  const root = makeProject();
  try {
    assert.throws(
      () => applyClientVersion(root, { client: "server", version: "0.1.1", releaseType: "patch" }),
      /客户端/,
    );
    assert.throws(
      () => applyClientVersion(root, { client: "desktop", version: "0.1.1", releaseType: "beta" }),
      /更新类型/,
    );
    assert.throws(
      () => applyClientVersion(root, { client: "desktop", version: "0.1.1", versionCode: 2, releaseType: "patch" }),
      /versionCode/,
    );
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
