"use strict";

const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const files = ["sync-crypto.js", "sync-payload.js", "summary.js", "format.js", "recording-filter.js"];
const targets = [
  path.join(root, "miniprogram", "utils"),
  path.join(root, "desktop", "lib"),
];

for (const dir of targets) {
  fs.mkdirSync(dir, { recursive: true });
  for (const file of files) {
    fs.copyFileSync(path.join(root, "shared", file), path.join(dir, file));
  }
}

console.log("copied shared JS into miniprogram/utils and desktop/lib");
