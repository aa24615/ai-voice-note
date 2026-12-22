import { gcm } from "@noble/ciphers/aes.js";
import { pbkdf2 } from "@noble/hashes/pbkdf2.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, utf8ToBytes } from "@noble/hashes/utils.js";

const ITERATIONS = 100000;
const AAD_TEXT = "tingji-sync-v1";
const SALT_PREFIX = "tingji-sync-v1:";
const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

function saltFor(username) {
  return utf8ToBytes(SALT_PREFIX + username);
}

function deriveSyncKey(username, password) {
  if (typeof username !== "string" || username.length === 0) {
    throw new Error("缺少用户名");
  }
  if (typeof password !== "string" || password.length === 0) {
    throw new Error("缺少密码");
  }
  return pbkdf2(sha256, utf8ToBytes(password), saltFor(username), {
    c: ITERATIONS,
    dkLen: 32,
  });
}

function bytesToBase64(bytes) {
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i];
    const b = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const c = i + 2 < bytes.length ? bytes[i + 2] : 0;
    const triple = (a << 16) | (b << 8) | c;
    out += B64[(triple >> 18) & 63];
    out += B64[(triple >> 12) & 63];
    out += i + 1 < bytes.length ? B64[(triple >> 6) & 63] : "=";
    out += i + 2 < bytes.length ? B64[triple & 63] : "=";
  }
  return out;
}

function base64ToBytes(b64) {
  if (typeof b64 !== "string") {
    throw new Error("配置数据不是合法的 Base64");
  }
  const clean = b64.replace(/\s/g, "");
  if (clean.length === 0 || clean.length % 4 !== 0) {
    throw new Error("配置数据不是合法的 Base64");
  }
  const pad = clean.endsWith("==") ? 2 : clean.endsWith("=") ? 1 : 0;
  const out = new Uint8Array((clean.length / 4) * 3 - pad);
  let j = 0;
  for (let i = 0; i < clean.length; i += 4) {
    const c0 = B64.indexOf(clean[i]);
    const c1 = B64.indexOf(clean[i + 1]);
    const c2 = clean[i + 2] === "=" ? 0 : B64.indexOf(clean[i + 2]);
    const c3 = clean[i + 3] === "=" ? 0 : B64.indexOf(clean[i + 3]);
    if (c0 < 0 || c1 < 0 || c2 < 0 || c3 < 0) {
      throw new Error("配置数据不是合法的 Base64");
    }
    const n = (c0 << 18) | (c1 << 12) | (c2 << 6) | c3;
    out[j++] = (n >> 16) & 255;
    if (clean[i + 2] !== "=") out[j++] = (n >> 8) & 255;
    if (clean[i + 3] !== "=") out[j++] = n & 255;
  }
  return out;
}

function encryptSyncPayloadWithIv(username, password, payloadObject, ivBytes) {
  const key = deriveSyncKey(username, password);
  const iv = ivBytes instanceof Uint8Array ? ivBytes : new Uint8Array(ivBytes);
  if (iv.length !== 12) {
    throw new Error("IV 必须是 12 字节");
  }
  const plain = utf8ToBytes(JSON.stringify(payloadObject));
  const sealed = gcm(key, iv, utf8ToBytes(AAD_TEXT)).encrypt(plain);
  const packed = new Uint8Array(iv.length + sealed.length);
  packed.set(iv, 0);
  packed.set(sealed, iv.length);
  return bytesToBase64(packed);
}

function randomIv() {
  const iv = new Uint8Array(12);
  if (globalThis.crypto && typeof globalThis.crypto.getRandomValues === "function") {
    globalThis.crypto.getRandomValues(iv);
    return Promise.resolve(iv);
  }
  const wxApi = globalThis.wx;
  if (wxApi && typeof wxApi.getRandomValues === "function") {
    return new Promise((resolve, reject) => {
      wxApi.getRandomValues({
        length: 12,
        success(res) {
          const raw = res && res.randomValues;
          const bytes = raw instanceof Uint8Array ? raw : new Uint8Array(raw);
          if (bytes.length !== 12) {
            reject(new Error("随机数长度不正确"));
            return;
          }
          resolve(bytes);
        },
        fail(err) {
          reject(err instanceof Error ? err : new Error("无法生成随机数"));
        },
      });
    });
  }
  return Promise.reject(new Error("当前环境无法生成随机数"));
}

async function encryptSyncPayload(username, password, payloadObject) {
  const iv = await randomIv();
  return encryptSyncPayloadWithIv(username, password, payloadObject, iv);
}

function decryptSyncPayload(username, password, payloadString) {
  const packed = base64ToBytes(payloadString);
  if (packed.length < 12 + 16) {
    throw new Error("配置数据损坏");
  }
  const iv = packed.slice(0, 12);
  const sealed = packed.slice(12);
  const key = deriveSyncKey(username, password);
  let plain;
  try {
    plain = gcm(key, iv, utf8ToBytes(AAD_TEXT)).decrypt(sealed);
  } catch {
    throw new Error("配置无法解密，请确认密码是否正确");
  }
  const text = new TextDecoder().decode(plain);
  try {
    return JSON.parse(text);
  } catch {
    throw new Error("配置内容不是合法的 JSON");
  }
}

export {
  AAD_TEXT,
  ITERATIONS,
  SALT_PREFIX,
  bytesToHex,
  decryptSyncPayload,
  deriveSyncKey,
  encryptSyncPayload,
  encryptSyncPayloadWithIv,
};
