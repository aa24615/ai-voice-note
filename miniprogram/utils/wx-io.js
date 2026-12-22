"use strict";

const { isExistError, isMissingError, writeTextAtomic } = require("./atomic-write.js");
const { joinUserPath, parentPath } = require("./paths.js");

function createWxIo() {
  const fs = wx.getFileSystemManager();

  function absolute(relative) {
    return joinUserPath(wx.env.USER_DATA_PATH, relative);
  }

  function invoke(name, options) {
    return new Promise((resolve, reject) => {
      fs[name](Object.assign({}, options, {
        success(res) {
          resolve(res || {});
        },
        fail(err) {
          reject(err || new Error("文件操作失败"));
        },
      }));
    });
  }

  const adapter = {
    mkdir(dir) {
      return invoke("mkdir", { dirPath: dir, recursive: true });
    },
    writeFile(filePath, text) {
      return invoke("writeFile", { filePath, data: text, encoding: "utf8" });
    },
    rename(from, to) {
      return invoke("rename", { oldPath: from, newPath: to });
    },
    remove(filePath) {
      return invoke("unlink", { filePath });
    },
    copyFile(src, dest) {
      return invoke("copyFile", { srcPath: src, destPath: dest });
    },
  };

  return {
    async readText(relativePath) {
      try {
        const res = await invoke("readFile", { filePath: absolute(relativePath), encoding: "utf8" });
        if (res.data == null) return "";
        return typeof res.data === "string" ? res.data : String(res.data);
      } catch (err) {
        if (isMissingError(err)) return null;
        throw err;
      }
    },
    writeTextAtomic(relativePath, text) {
      return writeTextAtomic(adapter, absolute(relativePath), text);
    },
    async remove(relativePath) {
      try {
        await adapter.remove(absolute(relativePath));
      } catch (err) {
        if (!isMissingError(err)) throw err;
      }
    },
    async exists(relativePath) {
      try {
        await invoke("access", { path: absolute(relativePath) });
        return true;
      } catch (err) {
        if (isMissingError(err)) return false;
        throw err;
      }
    },
    async copyFile(srcAbs, relativeDest) {
      const dest = absolute(relativeDest);
      const dir = parentPath(dest);
      if (dir) {
        try {
          await adapter.mkdir(dir);
        } catch (err) {
          if (!isExistError(err)) throw err;
        }
      }
      try {
        await adapter.copyFile(srcAbs, dest);
      } catch (err) {
        try {
          await adapter.remove(dest);
        } catch (removeErr) {
          if (!isMissingError(removeErr)) throw err;
        }
        await adapter.copyFile(srcAbs, dest);
      }
    },
  };
}

function getIo() {
  if (typeof getApp !== "function") throw new Error("当前环境没有小程序实例");
  const app = getApp();
  if (!app.io) app.io = createWxIo();
  return app.io;
}

module.exports = {
  createWxIo,
  getIo,
};
