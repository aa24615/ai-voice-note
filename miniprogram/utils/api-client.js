"use strict";

function joinUrl(baseUrl, path) {
  return `${String(baseUrl || "").replace(/\/+$/, "")}${path}`;
}

function parseBody(body) {
  if (body && typeof body === "object") return body;
  if (typeof body !== "string" || !body) return null;
  try {
    return JSON.parse(body);
  } catch (err) {
    return null;
  }
}

function readConfig(data) {
  if (!data || typeof data !== "object") return null;
  if (data.config && typeof data.config === "object") return data.config;
  if (Object.prototype.hasOwnProperty.call(data, "payload")) {
    return {
      revision: data.revision,
      payload: data.payload,
      updatedAt: data.updatedAt,
    };
  }
  return null;
}

async function send(request, options) {
  const headers = {};
  if (options.json != null) headers["Content-Type"] = "application/json";
  if (options.token) headers.Authorization = `Bearer ${options.token}`;
  const payload = {
    url: joinUrl(options.baseUrl, options.path),
    method: options.method,
    headers,
    timeout: 60000,
  };
  if (options.json != null) payload.body = JSON.stringify(options.json);
  let res;
  try {
    res = await request(payload);
  } catch (err) {
    return {
      ok: false,
      status: 0,
      network: true,
      message: "无法连接服务器",
      code: "",
      config: null,
      conflict: false,
      unauthorized: false,
      user: null,
      token: "",
    };
  }
  const data = parseBody(res && res.body);
  const status = res && typeof res.status === "number" ? res.status : 0;
  const error = data && data.error && typeof data.error === "object" ? data.error : null;
  const message = error && typeof error.message === "string" ? error.message : "";
  const code = error && typeof error.code === "string" ? error.code : "";
  return {
    ok: status >= 200 && status < 300,
    status,
    network: false,
    data,
    code,
    message,
    config: readConfig(data),
    conflict: status === 409 && code === "REVISION_CONFLICT",
    unauthorized: status === 401 && code !== "INVALID_CREDENTIALS",
    user: data && data.user ? data.user : null,
    token: data && typeof data.token === "string" ? data.token : "",
  };
}

function register(request, args) {
  return send(request, {
    baseUrl: args.baseUrl,
    path: "/api/v1/auth/register",
    method: "POST",
    json: { username: args.username, password: args.password },
  });
}

function login(request, args) {
  return send(request, {
    baseUrl: args.baseUrl,
    path: "/api/v1/auth/login",
    method: "POST",
    json: { username: args.username, password: args.password },
  });
}

function getConfig(request, args) {
  return send(request, {
    baseUrl: args.baseUrl,
    path: "/api/v1/sync/config",
    method: "GET",
    token: args.token,
  });
}

function putConfig(request, args) {
  return send(request, {
    baseUrl: args.baseUrl,
    path: "/api/v1/sync/config",
    method: "PUT",
    token: args.token,
    json: { revision: args.revision, payload: args.payload },
  });
}

module.exports = {
  getConfig,
  joinUrl,
  login,
  putConfig,
  register,
};
