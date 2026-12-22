"use strict";

const fs = require("node:fs");
const path = require("node:path");

function writeFileAtomic(destination, data) {
  const directory = path.dirname(destination);
  fs.mkdirSync(directory, { recursive: true });
  const temporary = path.join(
    directory,
    `.${path.basename(destination)}.${process.pid}.${Date.now()}.tmp`
  );
  fs.writeFileSync(temporary, data);
  try {
    fs.renameSync(temporary, destination);
  } catch (error) {
    if (fs.existsSync(destination)) {
      fs.rmSync(destination, { force: true });
      fs.renameSync(temporary, destination);
      return;
    }
    fs.rmSync(temporary, { force: true });
    throw error;
  }
}

function writeJsonAtomic(destination, value) {
  writeFileAtomic(destination, `${JSON.stringify(value, null, 2)}\n`);
}

function readJson(destination) {
  const text = fs.readFileSync(destination, "utf8");
  return JSON.parse(text);
}

module.exports = {
  readJson,
  writeFileAtomic,
  writeJsonAtomic,
};
