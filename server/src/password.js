import crypto from "node:crypto";

const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const KEYLEN = 64;
const MAXMEM = 64 * 1024 * 1024;

export function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(password, salt, KEYLEN, {
    N: SCRYPT_N,
    r: SCRYPT_R,
    p: SCRYPT_P,
    maxmem: MAXMEM,
  });
  return `scrypt$${SCRYPT_N}$${SCRYPT_R}$${SCRYPT_P}$${salt.toString("base64url")}$${hash.toString("base64url")}`;
}

// 账号不存在时也走一次相同成本的 scrypt，避免用响应时间区分账号。
const DUMMY_HASH = hashPassword("timing-equalizer");

export function verifyPassword(password, stored) {
  if (typeof password !== "string" || typeof stored !== "string") return false;
  const parts = stored.split("$");
  if (parts.length !== 6 || parts[0] !== "scrypt") return false;
  const N = readPositiveInt(parts[1]);
  const r = readPositiveInt(parts[2]);
  const p = readPositiveInt(parts[3]);
  if (N === null || r === null || p === null) return false;
  if (!isBase64Url(parts[4]) || !isBase64Url(parts[5])) return false;
  const salt = Buffer.from(parts[4], "base64url");
  const expected = Buffer.from(parts[5], "base64url");
  if (salt.length !== 16 || expected.length !== KEYLEN) return false;
  let actual;
  try {
    actual = crypto.scryptSync(password, salt, expected.length, {
      N,
      r,
      p,
      maxmem: MAXMEM,
    });
  } catch {
    return false;
  }
  if (actual.length !== expected.length) return false;
  return crypto.timingSafeEqual(actual, expected);
}

export function verifyPasswordOrDummy(password, stored) {
  return verifyPassword(password, stored || DUMMY_HASH);
}

function readPositiveInt(value) {
  if (!/^\d+$/.test(value)) return null;
  const number = Number(value);
  if (!Number.isSafeInteger(number) || number <= 0) return null;
  return number;
}

function isBase64Url(value) {
  return value.length > 0 && /^[A-Za-z0-9_-]+$/.test(value);
}
