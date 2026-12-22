"use strict";

function codePointLength(text) {
  return Array.from(String(text == null ? "" : text)).length;
}

function validateUsername(input) {
  const username = String(input == null ? "" : input).trim();
  const length = codePointLength(username);
  if (length < 3 || length > 32 || !/^[\p{L}\p{N}_]+$/u.test(username)) {
    return { ok: false, message: "用户名需要 3 到 32 个字母、数字或下划线" };
  }
  return { ok: true, username, message: "" };
}

function validatePassword(password) {
  const value = String(password == null ? "" : password);
  const length = codePointLength(value);
  if (length < 8 || length > 128) {
    return { ok: false, message: "密码需要 8 到 128 个字符" };
  }
  return { ok: true, message: "" };
}

function confirmPassword(password, confirm) {
  const left = String(password == null ? "" : password);
  const right = String(confirm == null ? "" : confirm);
  if (left !== right) return { ok: false, message: "两次输入的密码不一致" };
  return validatePassword(left);
}

module.exports = {
  confirmPassword,
  validatePassword,
  validateUsername,
};
