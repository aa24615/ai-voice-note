"use strict";

const VERSION = "0.1.0";
const SLOGAN = "让每一句讨论，都转化为行动。";
const EMPTY_LIST = "还没有录音。点下面的按钮开始录音，音频只保存在这台设备。";
const DELETE_CONFIRM = "删除后无法恢复，录音文件也会从本机移除。";
const RETRANSCRIBE_CONFIRM = "重新转写会覆盖当前文字";
const PLUGIN_HINT = "同声传译插件不可用时，可以在这里修改或粘贴文字，再生成总结。";
const HTTPS_WARNING = "当前服务器没有使用 HTTPS，密码可能被窃听。";
const CONFLICT_TITLE = "云端配置已更新";
const CONFLICT_BODY = "另一台设备刚刚同步过配置。";
const CLOUD_DECRYPT_KEEP = "云端配置无法用当前密码解密。本机设置已保留。";
const NEED_LOGIN = "请先登录";
const NEED_PASSWORD = "请输入当前密码";
const SYNC_OK = "已同步";
const SYNC_FAIL = "同步失败";
const LOGGED_OUT = "未登录";
const LOGGED_IN = "已登录";
const TOKEN_EXPIRED = "登录已失效";
const ABOUT = "AI声记 · " + SLOGAN + "\n版本 0.1.0。录音和笔记只在本机。总结发往你填写的接口。配置同步是加密的。";
const MAX_RECORD_MS = 60000;
const CHOOSE_CLOUD = "使用云端";
const CHOOSE_LOCAL = "用本机覆盖";
const PASSWORD_HINT = "只用于在本机派生密钥，不会发给总结接口。";
const MIC_DENIED = "请允许使用麦克风后再录音。录音只保存在这台设备。";

module.exports = {
  ABOUT,
  SLOGAN,
  CHOOSE_CLOUD,
  CHOOSE_LOCAL,
  CLOUD_DECRYPT_KEEP,
  CONFLICT_BODY,
  CONFLICT_TITLE,
  DELETE_CONFIRM,
  EMPTY_LIST,
  HTTPS_WARNING,
  LOGGED_IN,
  LOGGED_OUT,
  MAX_RECORD_MS,
  MIC_DENIED,
  NEED_LOGIN,
  NEED_PASSWORD,
  PASSWORD_HINT,
  PLUGIN_HINT,
  RETRANSCRIBE_CONFIRM,
  SYNC_FAIL,
  SYNC_OK,
  TOKEN_EXPIRED,
  VERSION,
};
