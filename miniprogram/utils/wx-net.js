"use strict";

function wxRequest(options) {
  return new Promise((resolve, reject) => {
    const payload = {
      url: options.url,
      method: options.method || "GET",
      header: options.headers || {},
      timeout: options.timeout || 60000,
      dataType: "text",
      responseType: "text",
      success(res) {
        const data = res ? res.data : "";
        resolve({
          status: res && typeof res.statusCode === "number" ? res.statusCode : 0,
          body: typeof data === "string" ? data : (data == null ? "" : JSON.stringify(data)),
        });
      },
      fail() {
        reject(new Error("无法连接服务器"));
      },
    };
    if (options.body) payload.data = options.body;
    wx.request(payload);
  });
}

function wxPostChat(options) {
  return new Promise((resolve, reject) => {
    wx.request({
      url: options.url,
      method: "POST",
      header: options.headers || {},
      data: JSON.stringify(options.body || {}),
      timeout: options.timeoutMs || 60000,
      dataType: "text",
      responseType: "text",
      success(res) {
        const data = res ? res.data : "";
        resolve({
          status: res && typeof res.statusCode === "number" ? res.statusCode : 0,
          body: typeof data === "string" ? data : (data == null ? "" : JSON.stringify(data)),
        });
      },
      fail() {
        reject(new Error("无法连接总结接口"));
      },
    });
  });
}

module.exports = {
  wxPostChat,
  wxRequest,
};
