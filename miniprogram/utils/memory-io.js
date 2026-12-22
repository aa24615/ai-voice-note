"use strict";

const { parentPath } = require("./paths.js");
const { writeTextAtomic } = require("./atomic-write.js");

function createMemoryIo() {
  const files = new Map();
  const adapter = {
    async mkdir() {},
    async writeFile(filePath, text) {
      files.set(filePath, text);
    },
    async rename(from, to) {
      if (!files.has(from)) throw new Error("no such file");
      if (files.has(to)) throw new Error("file already exists");
      files.set(to, files.get(from));
      files.delete(from);
    },
    async remove(filePath) {
      if (!files.has(filePath)) throw new Error("no such file");
      files.delete(filePath);
    },
    async copyFile(src, dest) {
      files.set(dest, `copied:${src}`);
    },
  };
  return {
    files,
    async readText(relativePath) {
      return files.has(relativePath) ? files.get(relativePath) : null;
    },
    writeTextAtomic(relativePath, text) {
      return writeTextAtomic(adapter, relativePath, text);
    },
    async remove(relativePath) {
      if (!files.has(relativePath)) return;
      files.delete(relativePath);
    },
    async exists(relativePath) {
      return files.has(relativePath);
    },
    async copyFile(src, dest) {
      const dir = parentPath(dest);
      if (dir) await adapter.mkdir(dir);
      await adapter.copyFile(src, dest);
    },
  };
}

module.exports = {
  createMemoryIo,
};
