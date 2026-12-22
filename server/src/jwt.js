import crypto from "node:crypto";

const TOKEN_TTL_SECONDS = 2592000;
const CLOCK_SKEW_SECONDS = 30;
const HEADER_JSON = JSON.stringify({ alg: "HS256", typ: "JWT" });
const HEADER_SEGMENT = Buffer.from(HEADER_JSON).toString("base64url");

export function signToken(secret, user, nowSeconds = Math.floor(Date.now() / 1000)) {
  const payloadJson = JSON.stringify({
    sub: user.id,
    username: user.username,
    iat: nowSeconds,
    exp: nowSeconds + TOKEN_TTL_SECONDS,
  });
  const payloadSegment = Buffer.from(payloadJson).toString("base64url");
  const input = `${HEADER_SEGMENT}.${payloadSegment}`;
  const signature = hmac(secret, input).toString("base64url");
  return `${input}.${signature}`;
}

export function verifyToken(secret, token, nowSeconds = Math.floor(Date.now() / 1000)) {
  if (typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [header, payload, signature] = parts;
  if (header !== HEADER_SEGMENT || !isBase64Url(payload) || !isBase64Url(signature)) return null;
  const expected = hmac(secret, `${header}.${payload}`);
  const actual = Buffer.from(signature, "base64url");
  if (actual.length !== expected.length || !crypto.timingSafeEqual(actual, expected)) return null;
  let body;
  try {
    body = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
  } catch {
    return null;
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  if (typeof body.sub !== "string" || body.sub.length === 0) return null;
  if (typeof body.username !== "string") return null;
  if (typeof body.exp !== "number" || !Number.isFinite(body.exp)) return null;
  // 允许 30 秒时钟偏差：exp 必须大于当前时间减 30 秒。
  if (!(body.exp > nowSeconds - CLOCK_SKEW_SECONDS)) return null;
  return body;
}

function hmac(secret, data) {
  return crypto.createHmac("sha256", Buffer.from(secret, "utf8")).update(data).digest();
}

function isBase64Url(value) {
  return value.length > 0 && /^[A-Za-z0-9_-]+$/.test(value);
}
