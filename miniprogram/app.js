"use strict";

const { createWxIo } = require("./utils/wx-io.js");

App({
  globalData: {
    password: "",
    syncStatus: "",
  },
  onLaunch() {
    this.io = createWxIo();
  },
});
