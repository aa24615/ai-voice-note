/* 听记配置同步加密。打包了 @noble/ciphers 2.5.0 与 @noble/hashes 2.5.0，均为 MIT。 */
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __defNormalProp = (obj, key, value) => key in obj ? __defProp(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);
var __publicField = (obj, key, value) => __defNormalProp(obj, typeof key !== "symbol" ? key + "" : key, value);

// sync-crypto.entry.mjs
var sync_crypto_entry_exports = {};
__export(sync_crypto_entry_exports, {
  AAD_TEXT: () => AAD_TEXT,
  ITERATIONS: () => ITERATIONS,
  SALT_PREFIX: () => SALT_PREFIX,
  bytesToHex: () => bytesToHex,
  decryptSyncPayload: () => decryptSyncPayload,
  deriveSyncKey: () => deriveSyncKey,
  encryptSyncPayload: () => encryptSyncPayload,
  encryptSyncPayloadWithIv: () => encryptSyncPayloadWithIv
});
module.exports = __toCommonJS(sync_crypto_entry_exports);

// node_modules/@noble/ciphers/utils.js
/*! noble-ciphers - MIT License (c) 2023 Paul Miller (paulmillr.com) */
function isBytes(a) {
  return a instanceof Uint8Array || ArrayBuffer.isView(a) && a.constructor.name === "Uint8Array" && "BYTES_PER_ELEMENT" in a && a.BYTES_PER_ELEMENT === 1;
}
var atitle = (title) => title ? `"${title}" ` : "";
function anumber(n, title = "") {
  if (typeof n !== "number")
    throw new TypeError(atitle(title) + "expected number, got " + typeof n);
  if (!Number.isSafeInteger(n) || n < 0)
    throw new RangeError(atitle(title) + "expected integer >= 0, got " + n);
  return n;
}
function abytes(value, length, title = "") {
  if (isBytes(value) && (length === void 0 || value.length === length))
    return value;
  if (length !== void 0)
    anumber(length, "length");
  const bytes = isBytes(value);
  const ofLen = length !== void 0 ? ` of length ${length}` : "";
  const got = bytes ? `length=${value.length}` : `type=${typeof value}`;
  const message = atitle(title) + "expected Uint8Array" + ofLen + ", got " + got;
  if (!bytes)
    throw new TypeError(message);
  throw new RangeError(message);
}
function clean(...arrays) {
  for (let i = 0; i < arrays.length; i++) {
    arrays[i].fill(0);
  }
}
var isLE = /* @__PURE__ */ (() => new Uint8Array(new Uint32Array([287454020]).buffer)[0] === 68)();
function byteSwap(word) {
  return word << 24 & 4278190080 | word << 8 & 16711680 | word >>> 8 & 65280 | word >>> 24 & 255;
}
function equalBytes(a, b) {
  a = abytes(a);
  b = abytes(b);
  if (a.length !== b.length)
    return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++)
    diff |= a[i] ^ b[i];
  return diff === 0;
}
function _checkExtraAAD(args, withAAD, start = 0) {
  for (let i = start; i < args.length; i++) {
    if (isBytes(args[i]))
      throw new TypeError(withAAD ? "AAD expected as a single argument" : "AAD not supported");
  }
}
function _consumeEncryption(consumed) {
  if (!consumed)
    return true;
  const error = new Error("cannot encrypt() twice with same key + nonce");
  Object.defineProperty(error, "code", { value: "ERR_CIPHER_ENCRYPT_TWICE" });
  throw error;
}
var wrapCipher = /* @__NO_SIDE_EFFECTS__ */ (params, constructor) => {
  function wrappedCipher(key, ...args) {
    abytes(key, void 0, "key");
    if (params.nonceLength !== void 0) {
      const nonce = args[0];
      abytes(nonce, params.varSizeNonce ? void 0 : params.nonceLength, "nonce");
      args[0] = copyBytes(nonce);
    }
    const tagl = params.tagLength;
    const aadStart = params.nonceLength !== void 0 ? 1 : 0;
    if (!params.withAAD)
      _checkExtraAAD(args, false, aadStart);
    if (params.withAAD && args[aadStart] !== void 0)
      abytes(args[aadStart], void 0, "AAD");
    const cipher = constructor(key, ...args);
    const checkOutput = (fnLength, output) => {
      if (output !== void 0) {
        if (fnLength !== 2)
          throw new TypeError("cipher output not supported");
        abytes(output, void 0, "output");
      }
    };
    let consumed = false;
    const wrCipher = {
      encrypt(data, output) {
        consumed = _consumeEncryption(consumed);
        abytes(data, void 0, "data");
        checkOutput(cipher.encrypt.length, output);
        return cipher.encrypt(data, output);
      },
      decrypt(data, output) {
        abytes(data, void 0, "data");
        if (tagl && data.length < tagl)
          throw new Error('"ciphertext" expected length >= tagLength=' + tagl);
        checkOutput(cipher.decrypt.length, output);
        return cipher.decrypt(data, output);
      }
    };
    return wrCipher;
  }
  Object.assign(wrappedCipher, params);
  return wrappedCipher;
};
function copyBytes(bytes) {
  abytes(bytes);
  const res = new Uint8Array(bytes.length);
  res.set(bytes);
  return res;
}

// node_modules/@noble/ciphers/_polyval.js
var BLOCK_SIZE = 16;
var BIG_THRESHOLD = 512;
var R8 = /* @__PURE__ */ (() => {
  const t = new Int32Array(256);
  for (let i = 0; i < 256; i++) {
    let r = 0;
    for (let b = 0; b < 8; b++)
      if (i & 1 << b)
        r ^= 3774873600 >>> 7 - b;
    t[i] = r;
  }
  return t;
})();
var W0 = /* @__PURE__ */ new Int32Array(1024);
var W1 = /* @__PURE__ */ new Int32Array(1024);
var W2 = /* @__PURE__ */ new Int32Array(1024);
var W3 = /* @__PURE__ */ new Int32Array(1024);
var ST = /* @__PURE__ */ new Int32Array(4);
var PAD = /* @__PURE__ */ new Uint8Array(BLOCK_SIZE);
var be32 = (b, i) => b[i] << 24 | b[i + 1] << 16 | b[i + 2] << 8 | b[i + 3];
var rbe32 = (b, i) => b[i + 3] << 24 | b[i + 2] << 16 | b[i + 1] << 8 | b[i];
var putBE32 = (o, off, v) => {
  o[off] = v >>> 24;
  o[off + 1] = v >>> 16;
  o[off + 2] = v >>> 8;
  o[off + 3] = v;
};
function fillTables(w0, w1, w2, w3, tables, bits, h0, h1, h2, h3) {
  const n = 1 << bits;
  for (let t = 0; t < tables; t++) {
    const off = t * n;
    w0[off] = 0;
    w1[off] = 0;
    w2[off] = 0;
    w3[off] = 0;
    for (let bit = n >>> 1; bit >= 1; bit >>>= 1) {
      const idx = off + bit;
      w0[idx] = h0;
      w1[idx] = h1;
      w2[idx] = h2;
      w3[idx] = h3;
      const m = -(h3 & 1);
      h3 = h3 >>> 1 | h2 << 31;
      h2 = h2 >>> 1 | h1 << 31;
      h1 = h1 >>> 1 | h0 << 31;
      h0 = h0 >>> 1 ^ 3774873600 & m;
    }
    for (let i = 2; i < n; i <<= 1) {
      const bi = off + i;
      const b0 = w0[bi];
      const b1 = w1[bi];
      const b2 = w2[bi];
      const b3 = w3[bi];
      for (let j = 1; j < i; j++) {
        const ji = off + j;
        const di = bi + j;
        w0[di] = b0 ^ w0[ji];
        w1[di] = b1 ^ w1[ji];
        w2[di] = b2 ^ w2[ji];
        w3[di] = b3 ^ w3[ji];
      }
    }
  }
}
function mulBlock(w0, w1, w2, w3, big, s0, s1, s2, s3) {
  let z0 = 0;
  let z1 = 0;
  let z2 = 0;
  let z3 = 0;
  for (let wi = 3; wi >= 0; wi--) {
    let w = wi === 3 ? s3 : wi === 2 ? s2 : wi === 1 ? s1 : s0;
    if (big) {
      if (wi < 3) {
        const a = z3;
        z3 = z2;
        z2 = z1;
        z1 = z0 ^ a << 31 ^ a << 30 ^ a << 25;
        z0 = a ^ a >>> 1 ^ a >>> 2 ^ a >>> 7;
      }
      const i0 = w >>> 24;
      const i1 = (w >>> 16 & 255) + 256;
      const i2 = (w >>> 8 & 255) + 512;
      const i3 = (w & 255) + 768;
      z0 ^= w0[i0] ^ w0[i1] ^ w0[i2] ^ w0[i3];
      z1 ^= w1[i0] ^ w1[i1] ^ w1[i2] ^ w1[i3];
      z2 ^= w2[i0] ^ w2[i1] ^ w2[i2] ^ w2[i3];
      z3 ^= w3[i0] ^ w3[i1] ^ w3[i2] ^ w3[i3];
    } else {
      for (let k = 0; k < 4; k++) {
        const r = R8[z3 & 255];
        z3 = z3 >>> 8 | z2 << 24;
        z2 = z2 >>> 8 | z1 << 24;
        z1 = z1 >>> 8 | z0 << 24;
        z0 = z0 >>> 8 ^ r;
        const hi = w >>> 4 & 15;
        const lo = (w & 15) + 16;
        z0 ^= w0[hi] ^ w0[lo];
        z1 ^= w1[hi] ^ w1[lo];
        z2 ^= w2[hi] ^ w2[lo];
        z3 ^= w3[hi] ^ w3[lo];
        w >>>= 8;
      }
    }
  }
  ST[0] = z0;
  ST[1] = z1;
  ST[2] = z2;
  ST[3] = z3;
}
function qm8ScratchBlocks(data, fullBytes, rev) {
  let s0 = ST[0], s1 = ST[1], s2 = ST[2], s3 = ST[3];
  if (!rev) {
    for (let p = 0; p < fullBytes; p += 16) {
      let i0 = s3 >>> 24 ^ data[p + 12], i1 = ((s3 >>> 16 ^ data[p + 13]) & 255) + 256;
      let i2 = ((s3 >>> 8 ^ data[p + 14]) & 255) + 512, i3 = ((s3 ^ data[p + 15]) & 255) + 768;
      let z0 = W0[i0] ^ W0[i1] ^ W0[i2] ^ W0[i3], z1 = W1[i0] ^ W1[i1] ^ W1[i2] ^ W1[i3];
      let z2 = W2[i0] ^ W2[i1] ^ W2[i2] ^ W2[i3], z3 = W3[i0] ^ W3[i1] ^ W3[i2] ^ W3[i3];
      let a = z3;
      z3 = z2;
      z2 = z1;
      z1 = z0 ^ a << 31 ^ a << 30 ^ a << 25;
      z0 = a ^ a >>> 1 ^ a >>> 2 ^ a >>> 7;
      i0 = s2 >>> 24 ^ data[p + 8];
      i1 = ((s2 >>> 16 ^ data[p + 9]) & 255) + 256;
      i2 = ((s2 >>> 8 ^ data[p + 10]) & 255) + 512;
      i3 = ((s2 ^ data[p + 11]) & 255) + 768;
      z0 ^= W0[i0] ^ W0[i1] ^ W0[i2] ^ W0[i3];
      z1 ^= W1[i0] ^ W1[i1] ^ W1[i2] ^ W1[i3];
      z2 ^= W2[i0] ^ W2[i1] ^ W2[i2] ^ W2[i3];
      z3 ^= W3[i0] ^ W3[i1] ^ W3[i2] ^ W3[i3];
      a = z3;
      z3 = z2;
      z2 = z1;
      z1 = z0 ^ a << 31 ^ a << 30 ^ a << 25;
      z0 = a ^ a >>> 1 ^ a >>> 2 ^ a >>> 7;
      i0 = s1 >>> 24 ^ data[p + 4];
      i1 = ((s1 >>> 16 ^ data[p + 5]) & 255) + 256;
      i2 = ((s1 >>> 8 ^ data[p + 6]) & 255) + 512;
      i3 = ((s1 ^ data[p + 7]) & 255) + 768;
      z0 ^= W0[i0] ^ W0[i1] ^ W0[i2] ^ W0[i3];
      z1 ^= W1[i0] ^ W1[i1] ^ W1[i2] ^ W1[i3];
      z2 ^= W2[i0] ^ W2[i1] ^ W2[i2] ^ W2[i3];
      z3 ^= W3[i0] ^ W3[i1] ^ W3[i2] ^ W3[i3];
      a = z3;
      z3 = z2;
      z2 = z1;
      z1 = z0 ^ a << 31 ^ a << 30 ^ a << 25;
      z0 = a ^ a >>> 1 ^ a >>> 2 ^ a >>> 7;
      i0 = s0 >>> 24 ^ data[p];
      i1 = ((s0 >>> 16 ^ data[p + 1]) & 255) + 256;
      i2 = ((s0 >>> 8 ^ data[p + 2]) & 255) + 512;
      i3 = ((s0 ^ data[p + 3]) & 255) + 768;
      s0 = z0 ^ W0[i0] ^ W0[i1] ^ W0[i2] ^ W0[i3];
      s1 = z1 ^ W1[i0] ^ W1[i1] ^ W1[i2] ^ W1[i3];
      s2 = z2 ^ W2[i0] ^ W2[i1] ^ W2[i2] ^ W2[i3];
      s3 = z3 ^ W3[i0] ^ W3[i1] ^ W3[i2] ^ W3[i3];
    }
  } else {
    for (let p = 0; p < fullBytes; p += 16) {
      let i0 = s3 >>> 24 ^ data[p + 3], i1 = ((s3 >>> 16 ^ data[p + 2]) & 255) + 256;
      let i2 = ((s3 >>> 8 ^ data[p + 1]) & 255) + 512, i3 = ((s3 ^ data[p]) & 255) + 768;
      let z0 = W0[i0] ^ W0[i1] ^ W0[i2] ^ W0[i3], z1 = W1[i0] ^ W1[i1] ^ W1[i2] ^ W1[i3];
      let z2 = W2[i0] ^ W2[i1] ^ W2[i2] ^ W2[i3], z3 = W3[i0] ^ W3[i1] ^ W3[i2] ^ W3[i3];
      let a = z3;
      z3 = z2;
      z2 = z1;
      z1 = z0 ^ a << 31 ^ a << 30 ^ a << 25;
      z0 = a ^ a >>> 1 ^ a >>> 2 ^ a >>> 7;
      i0 = s2 >>> 24 ^ data[p + 7];
      i1 = ((s2 >>> 16 ^ data[p + 6]) & 255) + 256;
      i2 = ((s2 >>> 8 ^ data[p + 5]) & 255) + 512;
      i3 = ((s2 ^ data[p + 4]) & 255) + 768;
      z0 ^= W0[i0] ^ W0[i1] ^ W0[i2] ^ W0[i3];
      z1 ^= W1[i0] ^ W1[i1] ^ W1[i2] ^ W1[i3];
      z2 ^= W2[i0] ^ W2[i1] ^ W2[i2] ^ W2[i3];
      z3 ^= W3[i0] ^ W3[i1] ^ W3[i2] ^ W3[i3];
      a = z3;
      z3 = z2;
      z2 = z1;
      z1 = z0 ^ a << 31 ^ a << 30 ^ a << 25;
      z0 = a ^ a >>> 1 ^ a >>> 2 ^ a >>> 7;
      i0 = s1 >>> 24 ^ data[p + 11];
      i1 = ((s1 >>> 16 ^ data[p + 10]) & 255) + 256;
      i2 = ((s1 >>> 8 ^ data[p + 9]) & 255) + 512;
      i3 = ((s1 ^ data[p + 8]) & 255) + 768;
      z0 ^= W0[i0] ^ W0[i1] ^ W0[i2] ^ W0[i3];
      z1 ^= W1[i0] ^ W1[i1] ^ W1[i2] ^ W1[i3];
      z2 ^= W2[i0] ^ W2[i1] ^ W2[i2] ^ W2[i3];
      z3 ^= W3[i0] ^ W3[i1] ^ W3[i2] ^ W3[i3];
      a = z3;
      z3 = z2;
      z2 = z1;
      z1 = z0 ^ a << 31 ^ a << 30 ^ a << 25;
      z0 = a ^ a >>> 1 ^ a >>> 2 ^ a >>> 7;
      i0 = s0 >>> 24 ^ data[p + 15];
      i1 = ((s0 >>> 16 ^ data[p + 14]) & 255) + 256;
      i2 = ((s0 >>> 8 ^ data[p + 13]) & 255) + 512;
      i3 = ((s0 ^ data[p + 12]) & 255) + 768;
      s0 = z0 ^ W0[i0] ^ W0[i1] ^ W0[i2] ^ W0[i3];
      s1 = z1 ^ W1[i0] ^ W1[i1] ^ W1[i2] ^ W1[i3];
      s2 = z2 ^ W2[i0] ^ W2[i1] ^ W2[i2] ^ W2[i3];
      s3 = z3 ^ W3[i0] ^ W3[i1] ^ W3[i2] ^ W3[i3];
    }
  }
  ST[0] = s0;
  ST[1] = s1;
  ST[2] = s2;
  ST[3] = s3;
}
function _ghashScratchInit(h0, h1, h2, h3, totalLen) {
  ST[0] = 0;
  ST[1] = 0;
  ST[2] = 0;
  ST[3] = 0;
  const big = totalLen > BIG_THRESHOLD;
  fillTables(W0, W1, W2, W3, big ? 4 : 2, big ? 8 : 4, h0, h1, h2, h3);
  return big ? 1024 : 32;
}
function _ghashScratchReset() {
  ST[0] = 0;
  ST[1] = 0;
  ST[2] = 0;
  ST[3] = 0;
}
function _ghashScratchUpdate(wipeLen, data, rev) {
  const len = data.length;
  const full = len - len % BLOCK_SIZE;
  if (full > 0) {
    if (wipeLen === 1024) {
      qm8ScratchBlocks(data, full, rev);
    } else {
      for (let p = 0; p < full; p += BLOCK_SIZE) {
        if (!rev) {
          mulBlock(W0, W1, W2, W3, false, ST[0] ^ be32(data, p), ST[1] ^ be32(data, p + 4), ST[2] ^ be32(data, p + 8), ST[3] ^ be32(data, p + 12));
        } else {
          mulBlock(W0, W1, W2, W3, false, ST[0] ^ rbe32(data, p + 12), ST[1] ^ rbe32(data, p + 8), ST[2] ^ rbe32(data, p + 4), ST[3] ^ rbe32(data, p));
        }
      }
    }
  }
  if (full < len) {
    PAD.fill(0);
    PAD.set(data.subarray(full));
    try {
      if (wipeLen === 1024)
        qm8ScratchBlocks(PAD, BLOCK_SIZE, rev);
      else if (!rev)
        mulBlock(W0, W1, W2, W3, false, ST[0] ^ be32(PAD, 0), ST[1] ^ be32(PAD, 4), ST[2] ^ be32(PAD, 8), ST[3] ^ be32(PAD, 12));
      else
        mulBlock(W0, W1, W2, W3, false, ST[0] ^ rbe32(PAD, 12), ST[1] ^ rbe32(PAD, 8), ST[2] ^ rbe32(PAD, 4), ST[3] ^ rbe32(PAD, 0));
    } finally {
      PAD.fill(0);
    }
  }
}
function _ghashScratchWord(wipeLen, w0, w1, w2, w3) {
  mulBlock(W0, W1, W2, W3, wipeLen === 1024, ST[0] ^ w0, ST[1] ^ w1, ST[2] ^ w2, ST[3] ^ w3);
}
function _ghashScratchState() {
  return ST;
}
function _ghashScratchDigest(out, off, m0, m1, m2, m3, rev) {
  putBE32(out, off, ST[0] ^ m0);
  putBE32(out, off + 4, ST[1] ^ m1);
  putBE32(out, off + 8, ST[2] ^ m2);
  putBE32(out, off + 12, ST[3] ^ m3);
  if (rev)
    out.subarray(off, off + BLOCK_SIZE).reverse();
}
function _ghashScratchWipe(wipeLen) {
  ST.fill(0);
  PAD.fill(0);
  W0.fill(0, 0, wipeLen);
  W1.fill(0, 0, wipeLen);
  W2.fill(0, 0, wipeLen);
  W3.fill(0, 0, wipeLen);
}

// node_modules/@noble/ciphers/aes.js
var BLOCK_SIZE2 = 16;
var POLY = 283;
function validateKeyLength(key) {
  if (![16, 24, 32].includes(key.length))
    throw new Error('"aes key" expected Uint8Array of length 16/24/32, got length=' + key.length);
}
function mul2(n) {
  return n << 1 ^ POLY & -(n >> 7);
}
function mul(a, b) {
  let res = 0;
  for (; b > 0; b >>= 1) {
    res ^= a & -(b & 1);
    a = mul2(a);
  }
  return res;
}
var sbox = /* @__PURE__ */ (() => {
  const t = new Uint8Array(256);
  for (let i = 0, x = 1; i < 256; i++, x ^= mul2(x))
    t[i] = x;
  const box = new Uint8Array(256);
  box[0] = 99;
  for (let i = 0; i < 255; i++) {
    let x = t[255 - i];
    x |= x << 8;
    box[t[i]] = (x ^ x >> 4 ^ x >> 5 ^ x >> 6 ^ x >> 7 ^ 99) & 255;
  }
  clean(t);
  return box;
})();
var rotr32_8 = (n) => n << 24 | n >>> 8;
var rotl32_8 = (n) => n << 8 | n >>> 24;
var genEncT = (shift) => {
  const t = new Int32Array(256);
  for (let i = 0; i < 256; i++) {
    const s = sbox[i];
    let v = mul(s, 3) << 24 | s << 16 | s << 8 | mul(s, 2);
    for (let k = 0; k < shift; k++)
      v = rotl32_8(v);
    t[i] = v;
  }
  return t;
};
var TE0 = /* @__PURE__ */ genEncT(0);
var TE1 = /* @__PURE__ */ genEncT(1);
var TE2 = /* @__PURE__ */ genEncT(2);
var TE3 = /* @__PURE__ */ genEncT(3);
var xPowers = /* @__PURE__ */ (() => {
  const p = new Uint8Array(16);
  for (let i = 0, x = 1; i < 16; i++, x = mul2(x))
    p[i] = x;
  return p;
})();
var XK = /* @__PURE__ */ new Int32Array(60);
var BLK = /* @__PURE__ */ new Int32Array(4);
var IO_CHUNK = /* @__PURE__ */ new Int32Array(1024);
var CTR_TAIL = /* @__PURE__ */ new Uint8Array(BLOCK_SIZE2);
var AEAD_TAG = /* @__PURE__ */ new Uint8Array(BLOCK_SIZE2);
var le32 = (b, i) => b[i] | b[i + 1] << 8 | b[i + 2] << 16 | b[i + 3] << 24;
var putLE32 = (o, i, v) => {
  o[i] = v;
  o[i + 1] = v >>> 8;
  o[i + 2] = v >>> 16;
  o[i + 3] = v >>> 24;
};
var subWord = (w) => sbox[w & 255] | sbox[w >>> 8 & 255] << 8 | sbox[w >>> 16 & 255] << 16 | sbox[w >>> 24] << 24;
function expandKeyInto(key, out) {
  abytes(key, void 0, "aes key");
  validateKeyLength(key);
  const len = key.length;
  const nk = len >>> 2;
  const totalWords = len + 28;
  for (let i = 0, p = 0; i < nk; i++, p += 4)
    out[i] = le32(key, p);
  for (let i = nk; i < totalWords; i++) {
    let t = out[i - 1];
    if (i % nk === 0)
      t = subWord(rotr32_8(t)) ^ xPowers[i / nk - 1];
    else if (nk > 6 && (i & 7) === 4)
      t = subWord(t);
    out[i] = out[i - nk] ^ t;
  }
  return totalWords;
}
function aesEncBlockXK(s0, s1, s2, s3, totalWords) {
  const rkEnd = totalWords - 4;
  s0 ^= XK[0];
  s1 ^= XK[1];
  s2 ^= XK[2];
  s3 ^= XK[3];
  let t0 = 0, t1 = 0, t2 = 0, t3 = 0;
  for (let k = 4; k < rkEnd - 4; k += 8) {
    t0 = TE0[s0 & 255] ^ TE1[s1 >>> 8 & 255] ^ TE2[s2 >>> 16 & 255] ^ TE3[s3 >>> 24] ^ XK[k];
    t1 = TE0[s1 & 255] ^ TE1[s2 >>> 8 & 255] ^ TE2[s3 >>> 16 & 255] ^ TE3[s0 >>> 24] ^ XK[k + 1];
    t2 = TE0[s2 & 255] ^ TE1[s3 >>> 8 & 255] ^ TE2[s0 >>> 16 & 255] ^ TE3[s1 >>> 24] ^ XK[k + 2];
    t3 = TE0[s3 & 255] ^ TE1[s0 >>> 8 & 255] ^ TE2[s1 >>> 16 & 255] ^ TE3[s2 >>> 24] ^ XK[k + 3];
    s0 = TE0[t0 & 255] ^ TE1[t1 >>> 8 & 255] ^ TE2[t2 >>> 16 & 255] ^ TE3[t3 >>> 24] ^ XK[k + 4];
    s1 = TE0[t1 & 255] ^ TE1[t2 >>> 8 & 255] ^ TE2[t3 >>> 16 & 255] ^ TE3[t0 >>> 24] ^ XK[k + 5];
    s2 = TE0[t2 & 255] ^ TE1[t3 >>> 8 & 255] ^ TE2[t0 >>> 16 & 255] ^ TE3[t1 >>> 24] ^ XK[k + 6];
    s3 = TE0[t3 & 255] ^ TE1[t0 >>> 8 & 255] ^ TE2[t1 >>> 16 & 255] ^ TE3[t2 >>> 24] ^ XK[k + 7];
  }
  t0 = TE0[s0 & 255] ^ TE1[s1 >>> 8 & 255] ^ TE2[s2 >>> 16 & 255] ^ TE3[s3 >>> 24] ^ XK[rkEnd - 4];
  t1 = TE0[s1 & 255] ^ TE1[s2 >>> 8 & 255] ^ TE2[s3 >>> 16 & 255] ^ TE3[s0 >>> 24] ^ XK[rkEnd - 3];
  t2 = TE0[s2 & 255] ^ TE1[s3 >>> 8 & 255] ^ TE2[s0 >>> 16 & 255] ^ TE3[s1 >>> 24] ^ XK[rkEnd - 2];
  t3 = TE0[s3 & 255] ^ TE1[s0 >>> 8 & 255] ^ TE2[s1 >>> 16 & 255] ^ TE3[s2 >>> 24] ^ XK[rkEnd - 1];
  BLK[0] = (sbox[t0 & 255] | sbox[t1 >>> 8 & 255] << 8 | sbox[t2 >>> 16 & 255] << 16 | sbox[t3 >>> 24] << 24) ^ XK[rkEnd];
  BLK[1] = (sbox[t1 & 255] | sbox[t2 >>> 8 & 255] << 8 | sbox[t3 >>> 16 & 255] << 16 | sbox[t0 >>> 24] << 24) ^ XK[rkEnd + 1];
  BLK[2] = (sbox[t2 & 255] | sbox[t3 >>> 8 & 255] << 8 | sbox[t0 >>> 16 & 255] << 16 | sbox[t1 >>> 24] << 24) ^ XK[rkEnd + 2];
  BLK[3] = (sbox[t3 & 255] | sbox[t0 >>> 8 & 255] << 8 | sbox[t1 >>> 16 & 255] << 16 | sbox[t2 >>> 24] << 24) ^ XK[rkEnd + 3];
}
function ctrChunkR12Univ(r1_t0_base, u0_base, u1_base, u2_base, u3_base, lo, kb, isCtrLE, src32, dst32, p, end, o) {
  const m0 = XK[o], m1 = XK[o + 1], m2 = XK[o + 2], m3 = XK[o + 3];
  const m4 = XK[o + 4], m5 = XK[o + 5], m6 = XK[o + 6], m7 = XK[o + 7];
  const m8 = XK[o + 8], m9 = XK[o + 9], m10 = XK[o + 10], m11 = XK[o + 11];
  const m12 = XK[o + 12], m13 = XK[o + 13], m14 = XK[o + 14], m15 = XK[o + 15];
  const m16 = XK[o + 16], m17 = XK[o + 17], m18 = XK[o + 18], m19 = XK[o + 19];
  const m20 = XK[o + 20], m21 = XK[o + 21], m22 = XK[o + 22], m23 = XK[o + 23];
  const m24 = XK[o + 24], m25 = XK[o + 25], m26 = XK[o + 26], m27 = XK[o + 27];
  const m28 = XK[o + 28], m29 = XK[o + 29], m30 = XK[o + 30], m31 = XK[o + 31];
  const k12 = XK[12], k13 = XK[13], k14 = XK[14], k15 = XK[15];
  const k16 = XK[16], k17 = XK[17], k18 = XK[18], k19 = XK[19];
  const k20 = XK[20], k21 = XK[21], k22 = XK[22], k23 = XK[23];
  const k24 = XK[24], k25 = XK[25], k26 = XK[26], k27 = XK[27];
  for (; p < end; p += 4, lo++) {
    const rt0 = r1_t0_base ^ (isCtrLE ? TE0[lo ^ kb] : TE3[lo ^ kb]);
    let s0 = u0_base ^ TE0[rt0 & 255];
    let s1 = u1_base ^ TE3[rt0 >>> 24];
    let s2 = u2_base ^ TE2[rt0 >>> 16 & 255];
    let s3 = u3_base ^ TE1[rt0 >>> 8 & 255];
    let t0 = 0, t1 = 0, t2 = 0, t3 = 0;
    if (o > 12) {
      t0 = TE0[s0 & 255] ^ TE1[s1 >>> 8 & 255] ^ TE2[s2 >>> 16 & 255] ^ TE3[s3 >>> 24] ^ k12;
      t1 = TE0[s1 & 255] ^ TE1[s2 >>> 8 & 255] ^ TE2[s3 >>> 16 & 255] ^ TE3[s0 >>> 24] ^ k13;
      t2 = TE0[s2 & 255] ^ TE1[s3 >>> 8 & 255] ^ TE2[s0 >>> 16 & 255] ^ TE3[s1 >>> 24] ^ k14;
      t3 = TE0[s3 & 255] ^ TE1[s0 >>> 8 & 255] ^ TE2[s1 >>> 16 & 255] ^ TE3[s2 >>> 24] ^ k15;
      s0 = TE0[t0 & 255] ^ TE1[t1 >>> 8 & 255] ^ TE2[t2 >>> 16 & 255] ^ TE3[t3 >>> 24] ^ k16;
      s1 = TE0[t1 & 255] ^ TE1[t2 >>> 8 & 255] ^ TE2[t3 >>> 16 & 255] ^ TE3[t0 >>> 24] ^ k17;
      s2 = TE0[t2 & 255] ^ TE1[t3 >>> 8 & 255] ^ TE2[t0 >>> 16 & 255] ^ TE3[t1 >>> 24] ^ k18;
      s3 = TE0[t3 & 255] ^ TE1[t0 >>> 8 & 255] ^ TE2[t1 >>> 16 & 255] ^ TE3[t2 >>> 24] ^ k19;
      if (o > 20) {
        t0 = TE0[s0 & 255] ^ TE1[s1 >>> 8 & 255] ^ TE2[s2 >>> 16 & 255] ^ TE3[s3 >>> 24] ^ k20;
        t1 = TE0[s1 & 255] ^ TE1[s2 >>> 8 & 255] ^ TE2[s3 >>> 16 & 255] ^ TE3[s0 >>> 24] ^ k21;
        t2 = TE0[s2 & 255] ^ TE1[s3 >>> 8 & 255] ^ TE2[s0 >>> 16 & 255] ^ TE3[s1 >>> 24] ^ k22;
        t3 = TE0[s3 & 255] ^ TE1[s0 >>> 8 & 255] ^ TE2[s1 >>> 16 & 255] ^ TE3[s2 >>> 24] ^ k23;
        s0 = TE0[t0 & 255] ^ TE1[t1 >>> 8 & 255] ^ TE2[t2 >>> 16 & 255] ^ TE3[t3 >>> 24] ^ k24;
        s1 = TE0[t1 & 255] ^ TE1[t2 >>> 8 & 255] ^ TE2[t3 >>> 16 & 255] ^ TE3[t0 >>> 24] ^ k25;
        s2 = TE0[t2 & 255] ^ TE1[t3 >>> 8 & 255] ^ TE2[t0 >>> 16 & 255] ^ TE3[t1 >>> 24] ^ k26;
        s3 = TE0[t3 & 255] ^ TE1[t0 >>> 8 & 255] ^ TE2[t1 >>> 16 & 255] ^ TE3[t2 >>> 24] ^ k27;
      }
    }
    t0 = TE0[s0 & 255] ^ TE1[s1 >>> 8 & 255] ^ TE2[s2 >>> 16 & 255] ^ TE3[s3 >>> 24] ^ m0;
    t1 = TE0[s1 & 255] ^ TE1[s2 >>> 8 & 255] ^ TE2[s3 >>> 16 & 255] ^ TE3[s0 >>> 24] ^ m1;
    t2 = TE0[s2 & 255] ^ TE1[s3 >>> 8 & 255] ^ TE2[s0 >>> 16 & 255] ^ TE3[s1 >>> 24] ^ m2;
    t3 = TE0[s3 & 255] ^ TE1[s0 >>> 8 & 255] ^ TE2[s1 >>> 16 & 255] ^ TE3[s2 >>> 24] ^ m3;
    s0 = TE0[t0 & 255] ^ TE1[t1 >>> 8 & 255] ^ TE2[t2 >>> 16 & 255] ^ TE3[t3 >>> 24] ^ m4;
    s1 = TE0[t1 & 255] ^ TE1[t2 >>> 8 & 255] ^ TE2[t3 >>> 16 & 255] ^ TE3[t0 >>> 24] ^ m5;
    s2 = TE0[t2 & 255] ^ TE1[t3 >>> 8 & 255] ^ TE2[t0 >>> 16 & 255] ^ TE3[t1 >>> 24] ^ m6;
    s3 = TE0[t3 & 255] ^ TE1[t0 >>> 8 & 255] ^ TE2[t1 >>> 16 & 255] ^ TE3[t2 >>> 24] ^ m7;
    t0 = TE0[s0 & 255] ^ TE1[s1 >>> 8 & 255] ^ TE2[s2 >>> 16 & 255] ^ TE3[s3 >>> 24] ^ m8;
    t1 = TE0[s1 & 255] ^ TE1[s2 >>> 8 & 255] ^ TE2[s3 >>> 16 & 255] ^ TE3[s0 >>> 24] ^ m9;
    t2 = TE0[s2 & 255] ^ TE1[s3 >>> 8 & 255] ^ TE2[s0 >>> 16 & 255] ^ TE3[s1 >>> 24] ^ m10;
    t3 = TE0[s3 & 255] ^ TE1[s0 >>> 8 & 255] ^ TE2[s1 >>> 16 & 255] ^ TE3[s2 >>> 24] ^ m11;
    s0 = TE0[t0 & 255] ^ TE1[t1 >>> 8 & 255] ^ TE2[t2 >>> 16 & 255] ^ TE3[t3 >>> 24] ^ m12;
    s1 = TE0[t1 & 255] ^ TE1[t2 >>> 8 & 255] ^ TE2[t3 >>> 16 & 255] ^ TE3[t0 >>> 24] ^ m13;
    s2 = TE0[t2 & 255] ^ TE1[t3 >>> 8 & 255] ^ TE2[t0 >>> 16 & 255] ^ TE3[t1 >>> 24] ^ m14;
    s3 = TE0[t3 & 255] ^ TE1[t0 >>> 8 & 255] ^ TE2[t1 >>> 16 & 255] ^ TE3[t2 >>> 24] ^ m15;
    t0 = TE0[s0 & 255] ^ TE1[s1 >>> 8 & 255] ^ TE2[s2 >>> 16 & 255] ^ TE3[s3 >>> 24] ^ m16;
    t1 = TE0[s1 & 255] ^ TE1[s2 >>> 8 & 255] ^ TE2[s3 >>> 16 & 255] ^ TE3[s0 >>> 24] ^ m17;
    t2 = TE0[s2 & 255] ^ TE1[s3 >>> 8 & 255] ^ TE2[s0 >>> 16 & 255] ^ TE3[s1 >>> 24] ^ m18;
    t3 = TE0[s3 & 255] ^ TE1[s0 >>> 8 & 255] ^ TE2[s1 >>> 16 & 255] ^ TE3[s2 >>> 24] ^ m19;
    s0 = TE0[t0 & 255] ^ TE1[t1 >>> 8 & 255] ^ TE2[t2 >>> 16 & 255] ^ TE3[t3 >>> 24] ^ m20;
    s1 = TE0[t1 & 255] ^ TE1[t2 >>> 8 & 255] ^ TE2[t3 >>> 16 & 255] ^ TE3[t0 >>> 24] ^ m21;
    s2 = TE0[t2 & 255] ^ TE1[t3 >>> 8 & 255] ^ TE2[t0 >>> 16 & 255] ^ TE3[t1 >>> 24] ^ m22;
    s3 = TE0[t3 & 255] ^ TE1[t0 >>> 8 & 255] ^ TE2[t1 >>> 16 & 255] ^ TE3[t2 >>> 24] ^ m23;
    t0 = TE0[s0 & 255] ^ TE1[s1 >>> 8 & 255] ^ TE2[s2 >>> 16 & 255] ^ TE3[s3 >>> 24] ^ m24;
    t1 = TE0[s1 & 255] ^ TE1[s2 >>> 8 & 255] ^ TE2[s3 >>> 16 & 255] ^ TE3[s0 >>> 24] ^ m25;
    t2 = TE0[s2 & 255] ^ TE1[s3 >>> 8 & 255] ^ TE2[s0 >>> 16 & 255] ^ TE3[s1 >>> 24] ^ m26;
    t3 = TE0[s3 & 255] ^ TE1[s0 >>> 8 & 255] ^ TE2[s1 >>> 16 & 255] ^ TE3[s2 >>> 24] ^ m27;
    dst32[p] = src32[p] ^ (sbox[t0 & 255] | sbox[t1 >>> 8 & 255] << 8 | sbox[t2 >>> 16 & 255] << 16 | sbox[t3 >>> 24] << 24) ^ m28;
    dst32[p + 1] = src32[p + 1] ^ (sbox[t1 & 255] | sbox[t2 >>> 8 & 255] << 8 | sbox[t3 >>> 16 & 255] << 16 | sbox[t0 >>> 24] << 24) ^ m29;
    dst32[p + 2] = src32[p + 2] ^ (sbox[t2 & 255] | sbox[t3 >>> 8 & 255] << 8 | sbox[t0 >>> 16 & 255] << 16 | sbox[t1 >>> 24] << 24) ^ m30;
    dst32[p + 3] = src32[p + 3] ^ (sbox[t3 & 255] | sbox[t0 >>> 8 & 255] << 8 | sbox[t1 >>> 16 & 255] << 16 | sbox[t2 >>> 24] << 24) ^ m31;
  }
}
function ctrWordsXK(totalWords, isCtrLE, isCtr32, c0, c1, c2, c3, src32, dst32, n32) {
  let ctrNum = (isCtrLE ? c0 : byteSwap(c3)) >>> 0;
  if (n32 <= 8) {
    for (let p2 = 0; p2 < n32; p2 += 4) {
      if (isCtrLE)
        c0 = ctrNum;
      else
        c3 = byteSwap(ctrNum);
      aesEncBlockXK(c0, c1, c2, c3, totalWords);
      dst32[p2] = src32[p2] ^ BLK[0];
      dst32[p2 + 1] = src32[p2 + 1] ^ BLK[1];
      dst32[p2 + 2] = src32[p2 + 2] ^ BLK[2];
      dst32[p2 + 3] = src32[p2 + 3] ^ BLK[3];
      ctrNum = ctrNum + 1 >>> 0;
      if (!isCtr32 && !isCtrLE && ctrNum === 0) {
        const w2 = byteSwap(c2) + 1 >>> 0;
        c2 = byteSwap(w2);
        if (w2 === 0) {
          const w1 = byteSwap(c1) + 1 >>> 0;
          c1 = byteSwap(w1);
          if (w1 === 0)
            c0 = byteSwap(byteSwap(c0) + 1 >>> 0);
        }
      }
    }
    if (isCtrLE)
      c0 = ctrNum;
    else
      c3 = byteSwap(ctrNum);
    BLK[0] = c0;
    BLK[1] = c1;
    BLK[2] = c2;
    BLK[3] = c3;
    return;
  }
  const k0 = XK[0], k1 = XK[1], k2 = XK[2], k3 = XK[3];
  const k4 = XK[4], k5 = XK[5], k6 = XK[6], k7 = XK[7];
  const k8 = XK[8], k9 = XK[9], k10 = XK[10], k11 = XK[11];
  const o = totalWords - 32;
  const kb = isCtrLE ? k0 & 255 : k3 >>> 24;
  let r1_t0_base, r1_t1_part, r1_t2_part, r1_t3_part;
  if (isCtrLE) {
    const s1c = c1 ^ k1, s2c = c2 ^ k2, s3c = c3 ^ k3;
    r1_t0_base = TE1[s1c >>> 8 & 255] ^ TE2[s2c >>> 16 & 255] ^ TE3[s3c >>> 24] ^ k4;
    r1_t1_part = TE0[s1c & 255] ^ TE1[s2c >>> 8 & 255] ^ TE2[s3c >>> 16 & 255] ^ k5;
    r1_t2_part = TE0[s2c & 255] ^ TE1[s3c >>> 8 & 255] ^ TE3[s1c >>> 24] ^ k6;
    r1_t3_part = TE0[s3c & 255] ^ TE2[s1c >>> 16 & 255] ^ TE3[s2c >>> 24] ^ k7;
  } else {
    const s0c = c0 ^ k0, s1c = c1 ^ k1, s2c = c2 ^ k2;
    r1_t0_base = TE0[s0c & 255] ^ TE1[s1c >>> 8 & 255] ^ TE2[s2c >>> 16 & 255] ^ k4;
    r1_t1_part = TE0[s1c & 255] ^ TE1[s2c >>> 8 & 255] ^ TE3[s0c >>> 24] ^ k5;
    r1_t2_part = TE0[s2c & 255] ^ TE2[s0c >>> 16 & 255] ^ TE3[s1c >>> 24] ^ k6;
    r1_t3_part = TE1[s0c >>> 8 & 255] ^ TE2[s1c >>> 16 & 255] ^ TE3[s2c >>> 24] ^ k7;
  }
  let p = 0;
  while (p < n32) {
    const lo = ctrNum & 255;
    const remWords = 256 - lo << 2;
    const end = p + remWords < n32 ? p + remWords : n32;
    let t1i, t2i, t3i;
    if (isCtrLE) {
      const s0i = ctrNum ^ k0;
      t1i = r1_t1_part ^ TE3[s0i >>> 24];
      t2i = r1_t2_part ^ TE2[s0i >>> 16 & 255];
      t3i = r1_t3_part ^ TE1[s0i >>> 8 & 255];
    } else {
      const s3i = byteSwap(ctrNum) ^ k3;
      t1i = r1_t1_part ^ TE2[s3i >>> 16 & 255];
      t2i = r1_t2_part ^ TE1[s3i >>> 8 & 255];
      t3i = r1_t3_part ^ TE0[s3i & 255];
    }
    const u0_base = TE1[t1i >>> 8 & 255] ^ TE2[t2i >>> 16 & 255] ^ TE3[t3i >>> 24] ^ k8;
    const u1_base = TE0[t1i & 255] ^ TE1[t2i >>> 8 & 255] ^ TE2[t3i >>> 16 & 255] ^ k9;
    const u2_base = TE0[t2i & 255] ^ TE1[t3i >>> 8 & 255] ^ TE3[t1i >>> 24] ^ k10;
    const u3_base = TE0[t3i & 255] ^ TE2[t1i >>> 16 & 255] ^ TE3[t2i >>> 24] ^ k11;
    ctrChunkR12Univ(r1_t0_base, u0_base, u1_base, u2_base, u3_base, lo, kb, isCtrLE, src32, dst32, p, end, o);
    const blocksDone = end - p >>> 2;
    const nextCtr = ctrNum + blocksDone >>> 0;
    if (!isCtr32 && !isCtrLE && nextCtr < ctrNum) {
      const w2 = byteSwap(c2) + 1 >>> 0;
      c2 = byteSwap(w2);
      if (w2 === 0) {
        const w1 = byteSwap(c1) + 1 >>> 0;
        c1 = byteSwap(w1);
        if (w1 === 0)
          c0 = byteSwap(byteSwap(c0) + 1 >>> 0);
      }
      const s0c = c0 ^ k0, s1c = c1 ^ k1, s2c = c2 ^ k2;
      r1_t0_base = TE0[s0c & 255] ^ TE1[s1c >>> 8 & 255] ^ TE2[s2c >>> 16 & 255] ^ k4;
      r1_t1_part = TE0[s1c & 255] ^ TE1[s2c >>> 8 & 255] ^ TE3[s0c >>> 24] ^ k5;
      r1_t2_part = TE0[s2c & 255] ^ TE2[s0c >>> 16 & 255] ^ TE3[s1c >>> 24] ^ k6;
      r1_t3_part = TE1[s0c >>> 8 & 255] ^ TE2[s1c >>> 16 & 255] ^ TE3[s2c >>> 24] ^ k7;
    }
    ctrNum = nextCtr;
    p = end;
  }
  if (isCtrLE)
    c0 = ctrNum;
  else
    c3 = byteSwap(ctrNum);
  BLK[0] = c0;
  BLK[1] = c1;
  BLK[2] = c2;
  BLK[3] = c3;
}
var MAX_ALIGNED_CHUNK = 1073741824;
function ctrCoreXK(totalWords, isCtrLE, isCtr32, c0, c1, c2, c3, src, dst) {
  const len = src.length;
  const full = len - len % BLOCK_SIZE2;
  if (full > 0) {
    if (isLE && ((src.byteOffset | dst.byteOffset) & 3) === 0) {
      let off = 0;
      while (off < full) {
        const chunk = full - off > MAX_ALIGNED_CHUNK ? MAX_ALIGNED_CHUNK : full - off;
        const n32 = chunk >>> 2;
        const s32 = new Int32Array(src.buffer, src.byteOffset + off, n32);
        const d32 = new Int32Array(dst.buffer, dst.byteOffset + off, n32);
        ctrWordsXK(totalWords, isCtrLE, isCtr32, c0, c1, c2, c3, s32, d32, n32);
        c0 = BLK[0];
        c1 = BLK[1];
        c2 = BLK[2];
        c3 = BLK[3];
        off += chunk;
      }
    } else {
      try {
        let off = 0;
        while (off < full) {
          const chunk = full - off > 4096 ? 4096 : full - off;
          const n32 = chunk >>> 2;
          for (let i = 0, p = off; i < n32; i++, p += 4)
            IO_CHUNK[i] = le32(src, p);
          ctrWordsXK(totalWords, isCtrLE, isCtr32, c0, c1, c2, c3, IO_CHUNK, IO_CHUNK, n32);
          c0 = BLK[0];
          c1 = BLK[1];
          c2 = BLK[2];
          c3 = BLK[3];
          for (let i = 0, p = off; i < n32; i++, p += 4)
            putLE32(dst, p, IO_CHUNK[i]);
          off += chunk;
        }
      } finally {
        IO_CHUNK.fill(0);
      }
    }
  }
  if (full < len) {
    aesEncBlockXK(c0, c1, c2, c3, totalWords);
    try {
      putLE32(CTR_TAIL, 0, BLK[0]);
      putLE32(CTR_TAIL, 4, BLK[1]);
      putLE32(CTR_TAIL, 8, BLK[2]);
      putLE32(CTR_TAIL, 12, BLK[3]);
      for (let i = full, pos = 0; i < len; i++, pos++)
        dst[i] = src[i] ^ CTR_TAIL[pos];
    } finally {
      CTR_TAIL.fill(0);
    }
  }
  BLK[0] = c0;
  BLK[1] = c1;
  BLK[2] = c2;
  BLK[3] = c3;
}
function feedAeadLengths(wipeLen, aadLen, dataLen, rev) {
  const aBits = aadLen * 8;
  const dBits = dataLen * 8;
  const ahi = Math.floor(aBits / 4294967296) | 0;
  const alo = aBits | 0;
  const dhi = Math.floor(dBits / 4294967296) | 0;
  const dlo = dBits | 0;
  if (rev)
    _ghashScratchWord(wipeLen, dhi, dlo, ahi, alo);
  else
    _ghashScratchWord(wipeLen, ahi, alo, dhi, dlo);
}
var gcm = /* @__PURE__ */ wrapCipher({ blockSize: 16, nonceLength: 12, tagLength: 16, withAAD: true, varSizeNonce: true }, function aesgcm(key, nonce, AAD, ...extra) {
  _checkExtraAAD(extra, true);
  if (nonce.length < 8)
    throw new Error("aes/gcm: invalid nonce length");
  const tagLength = 16;
  const is96 = nonce.length === 12;
  function initGcm(tw, dataLen) {
    const aadLen = AAD ? AAD.length : 0;
    aesEncBlockXK(0, 0, 0, 0, tw);
    const macLen = is96 ? dataLen + aadLen : dataLen + aadLen + nonce.length;
    const wipeLen = _ghashScratchInit(byteSwap(BLK[0]), byteSwap(BLK[1]), byteSwap(BLK[2]), byteSwap(BLK[3]), macLen);
    let j0;
    let j1;
    let j2;
    let j3;
    if (is96) {
      j0 = le32(nonce, 0);
      j1 = le32(nonce, 4);
      j2 = le32(nonce, 8);
      j3 = 16777216;
    } else {
      _ghashScratchUpdate(wipeLen, nonce, false);
      const nb = nonce.length * 8;
      _ghashScratchWord(wipeLen, 0, 0, Math.floor(nb / 4294967296) | 0, nb | 0);
      const st = _ghashScratchState();
      j0 = byteSwap(st[0]);
      j1 = byteSwap(st[1]);
      j2 = byteSwap(st[2]);
      j3 = byteSwap(st[3]);
      _ghashScratchReset();
    }
    aesEncBlockXK(j0, j1, j2, j3, tw);
    const tm0 = byteSwap(BLK[0]);
    const tm1 = byteSwap(BLK[1]);
    const tm2 = byteSwap(BLK[2]);
    const tm3 = byteSwap(BLK[3]);
    const c3 = byteSwap(byteSwap(j3) + 1 >>> 0);
    return { wipeLen, aadLen, j0, j1, j2, c3, tm0, tm1, tm2, tm3 };
  }
  return {
    encrypt(plaintext) {
      const len = plaintext.length;
      let wipeLen = 0;
      try {
        const tw = expandKeyInto(key, XK);
        const out = new Uint8Array(len + tagLength);
        const g = initGcm(tw, len);
        wipeLen = g.wipeLen;
        const ct = out.subarray(0, len);
        ctrCoreXK(tw, false, true, g.j0, g.j1, g.j2, g.c3, plaintext, ct);
        if (AAD && g.aadLen)
          _ghashScratchUpdate(wipeLen, AAD, false);
        if (len)
          _ghashScratchUpdate(wipeLen, ct, false);
        feedAeadLengths(wipeLen, g.aadLen, len, false);
        _ghashScratchDigest(out, len, g.tm0, g.tm1, g.tm2, g.tm3, false);
        return out;
      } finally {
        XK.fill(0);
        BLK.fill(0);
        if (wipeLen)
          _ghashScratchWipe(wipeLen);
      }
    },
    decrypt(ciphertext) {
      const data = ciphertext.subarray(0, -tagLength);
      const passedTag = ciphertext.subarray(-tagLength);
      const len = data.length;
      let wipeLen = 0;
      try {
        const tw = expandKeyInto(key, XK);
        const g = initGcm(tw, len);
        wipeLen = g.wipeLen;
        if (AAD && g.aadLen)
          _ghashScratchUpdate(wipeLen, AAD, false);
        if (len)
          _ghashScratchUpdate(wipeLen, data, false);
        feedAeadLengths(wipeLen, g.aadLen, len, false);
        _ghashScratchDigest(AEAD_TAG, 0, g.tm0, g.tm1, g.tm2, g.tm3, false);
        if (!equalBytes(AEAD_TAG, passedTag))
          throw new Error("aes-gcm: invalid tag");
        const out = new Uint8Array(len);
        ctrCoreXK(tw, false, true, g.j0, g.j1, g.j2, g.c3, data, out);
        return out;
      } finally {
        XK.fill(0);
        BLK.fill(0);
        AEAD_TAG.fill(0);
        if (wipeLen)
          _ghashScratchWipe(wipeLen);
      }
    }
  };
});

// node_modules/@noble/hashes/utils.js
function isBytes2(a) {
  return a instanceof Uint8Array || ArrayBuffer.isView(a) && a.constructor.name === "Uint8Array" && "BYTES_PER_ELEMENT" in a && a.BYTES_PER_ELEMENT === 1;
}
var atitle2 = (title) => title ? `"${title}" ` : "";
var hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
function anumber2(n, title = "") {
  if (typeof n !== "number")
    throw new TypeError(atitle2(title) + "expected number, got " + typeof n);
  if (!Number.isSafeInteger(n) || n < 0)
    throw new RangeError(atitle2(title) + "expected integer >= 0, got " + n);
  return n;
}
function _checkOutputLength(length, title = "outputLen") {
  anumber2(length, title);
  if (length >= 2 ** 29)
    throw new RangeError(atitle2(title) + "expected fewer than 2^29 bytes");
  return length;
}
function abool2(value, title = "") {
  if (typeof value !== "boolean")
    throw new TypeError(atitle2(title) + "expected boolean, got type=" + typeof value);
  return value;
}
function abytes2(value, length, title = "") {
  if (isBytes2(value) && (length === void 0 || value.length === length))
    return value;
  if (length !== void 0)
    anumber2(length, "length");
  const bytes = isBytes2(value);
  const ofLen = length !== void 0 ? ` of length ${length}` : "";
  const got = bytes ? `length=${value.length}` : `type=${typeof value}`;
  const message = atitle2(title) + "expected Uint8Array" + ofLen + ", got " + got;
  if (!bytes)
    throw new TypeError(message);
  throw new RangeError(message);
}
function ahash(h) {
  if (typeof h !== "function" || typeof h.create !== "function")
    throw new TypeError("expected hash wrapped by utils.createHasher");
  if (Object.prototype.hasOwnProperty.call(h, "tupleMode") && h.tupleMode)
    throw new TypeError("expected a byte-stream hash");
  anumber2(h.outputLen);
  anumber2(h.blockLen);
  if (h.outputLen < 1 || h.blockLen < 1)
    throw new Error("hash blockLen / outputLen must be >= 1");
}
var aobject = (value, label) => {
  if (value === null || typeof value !== "object" || Array.isArray(value) || Object.prototype.toString.call(value) !== "[object Object]")
    throw new TypeError(atitle2(label === "object" ? "" : label) + "expected object, got type=" + typeof value);
};
var aopts = (value, label) => {
  aobject(value, label);
  if (ArrayBuffer.isView(value))
    throw new TypeError(`"${label}" expected object, got ArrayBuffer view`);
  if (hasOwn(value, "__proto__"))
    throw new TypeError(`"${label}.__proto__" is not allowed`);
};
function aexists2(instance, checkFinished = true) {
  if (checkFinished !== true && checkFinished !== false)
    throw new TypeError('"checkFinished" expected boolean, got type=' + typeof checkFinished);
  if (instance.destroyed)
    throw new Error("hash was destroyed");
  if (checkFinished && instance.finished)
    throw new Error("digest() was already called");
}
function aoutput(out, instance) {
  abytes2(out, void 0, "output");
  const min = instance.outputLen;
  if (!(out.length >= min)) {
    throw new RangeError('"output" expected length >= ' + min);
  }
}
function clean2(...arrays) {
  for (let i = 0; i < arrays.length; i++) {
    arrays[i].fill(0);
  }
}
function createView(arr) {
  return new DataView(arr.buffer, arr.byteOffset, arr.byteLength);
}
var hasHexBuiltin = /* @__PURE__ */ (() => (
  // @ts-ignore
  typeof Uint8Array.from([]).toHex === "function" && typeof Uint8Array.fromHex === "function"
))();
var hexes = /* @__PURE__ */ Array.from({ length: 256 }, (_, i) => i.toString(16).padStart(2, "0"));
function bytesToHex(bytes) {
  abytes2(bytes);
  if (hasHexBuiltin)
    return bytes.toHex();
  const batch = [];
  let hex = "";
  for (const byte of bytes) {
    batch.push(hexes[byte]);
    if (batch.length === 4096) {
      hex += batch.join("");
      batch.length = 0;
    }
  }
  return hex + batch.join("");
}
function utf8ToBytes(str) {
  if (typeof str !== "string")
    throw new TypeError("string expected");
  const encoded = new TextEncoder().encode(str);
  try {
    return new Uint8Array(encoded);
  } finally {
    clean2(encoded);
  }
}
function kdfInputToBytes(data, errorTitle = "") {
  if (typeof data === "string")
    return utf8ToBytes(data);
  return abytes2(data, void 0, errorTitle);
}
function checkOpts2(defaults, opts, title = "opts", keys = []) {
  aopts(defaults, "defaults");
  if (opts !== void 0)
    aopts(opts, title);
  const merged = Object.assign(/* @__PURE__ */ Object.create(null), defaults, opts);
  if (opts === void 0)
    return merged;
  const proto = Object.getPrototypeOf(opts);
  if ((proto === Object.prototype || proto === null) && Object.getOwnPropertyNames(opts).length === Object.keys(opts).length)
    return merged;
  for (const k of keys.concat(Object.keys(defaults))) {
    if (hasOwn(opts, k)) {
      if (!Object.prototype.propertyIsEnumerable.call(opts, k))
        merged[k] = opts[k];
    } else if (k in opts) {
      for (let p = proto; p !== null; p = Object.getPrototypeOf(p)) {
        if (!hasOwn(p, k))
          continue;
        if (p === Object.prototype)
          break;
        throw new TypeError(`"${k}" option must be an own property`);
      }
    }
  }
  return merged;
}
function _hashOnce(hash, message) {
  try {
    _checkOutputLength(hash.outputLen);
    return hash.update(message).digest();
  } catch (error) {
    hash.destroy();
    throw error;
  }
}
function _digestOutput(hash) {
  let out;
  try {
    out = new Uint8Array(_checkOutputLength(hash.outputLen));
    hash.digestInto(out);
    return out;
  } catch (error) {
    if (out)
      clean2(out);
    hash.destroy();
    throw error;
  }
}
function _wrapShortHash(stateful, maxLen, direct, onlyDefaultOpts = false) {
  const U8_PROTOTYPE = Uint8Array.prototype;
  const GET_PROTOTYPE = Object.getPrototypeOf;
  const IS_VIEW = ArrayBuffer.isView;
  const HAS_OWN = Object.prototype.hasOwnProperty;
  const GET_TAG = Object.getOwnPropertyDescriptor(GET_PROTOTYPE(U8_PROTOTYPE), Symbol.toStringTag).get;
  const oneShot = (msg, opts) => (
    // These intrinsic checks cannot invoke input-controlled code: Proxies fail isView before
    // getPrototypeOf, while subclasses, Buffer, cross-realm views, and forged metadata stay on the
    // stateful path. Passing all checks guarantees a plain Uint8Array, so abytes(msg) is skipped.
    onlyDefaultOpts && opts !== void 0 || !IS_VIEW(msg) || GET_PROTOTYPE(msg) !== U8_PROTOTYPE || GET_TAG.call(msg) !== "Uint8Array" || HAS_OWN.call(msg, "length") || HAS_OWN.call(msg, "buffer") || HAS_OWN.call(msg, "byteOffset") || HAS_OWN.call(msg, "byteLength") || msg.length > maxLen ? stateful(msg, opts) : direct(msg, msg.length)
  );
  return Object.freeze(Object.assign(oneShot, stateful));
}
function _initHasher(hashC, hashCons, info) {
  const tmp = hashCons(void 0);
  hashC.outputLen = tmp.outputLen;
  hashC.blockLen = tmp.blockLen;
  hashC.canXOF = tmp.canXOF;
  hashC.create = (opts) => hashCons(opts);
  if (info)
    Object.assign(hashC, info);
  return Object.freeze(hashC);
}
function _createHasher(hashCons, info) {
  const hashC = (msg, opts) => {
    const h = hashCons(opts);
    try {
      return h.update(msg).digest();
    } catch (error) {
      h.destroy();
      throw error;
    }
  };
  return _initHasher(hashC, hashCons, info);
}
var oidNist = (suffix) => ({
  // Current NIST hashAlgs suffixes used here fit in one DER subidentifier octet.
  // Larger suffix values would need base-128 OID encoding and a different length byte.
  oid: Uint8Array.from([6, 9, 96, 134, 72, 1, 101, 3, 4, 2, suffix])
});

// node_modules/@noble/hashes/hmac.js
var _HMAC = class {
  constructor(hash, key) {
    __publicField(this, "oHash");
    __publicField(this, "iHash");
    __publicField(this, "blockLen");
    __publicField(this, "outputLen");
    __publicField(this, "canXOF", false);
    __publicField(this, "finished", false);
    __publicField(this, "destroyed", false);
    ahash(hash);
    abytes2(key, void 0, "key");
    this.iHash = hash.create();
    if (typeof this.iHash.update !== "function")
      throw new Error("expected Hash instance");
    this.blockLen = this.iHash.blockLen;
    this.outputLen = this.iHash.outputLen;
    const blockLen = this.blockLen;
    const pad = new Uint8Array(blockLen);
    let hashedKey;
    let oHash;
    try {
      if (key.length > blockLen) {
        const keyHash = hash.create();
        try {
          hashedKey = new Uint8Array(_checkOutputLength(keyHash.outputLen));
          keyHash.update(key).digestInto(hashedKey);
        } finally {
          keyHash.destroy();
        }
      }
      pad.set(hashedKey ?? key);
      for (let i = 0; i < pad.length; i++)
        pad[i] ^= 54;
      this.iHash.update(pad);
      this.oHash = oHash = hash.create();
      for (let i = 0; i < pad.length; i++)
        pad[i] ^= 54 ^ 92;
      oHash.update(pad);
    } catch (error) {
      this.iHash.destroy();
      oHash?.destroy();
      throw error;
    } finally {
      clean2(pad);
      if (hashedKey)
        clean2(hashedKey);
    }
  }
  update(buf) {
    aexists2(this);
    this.iHash.update(buf);
    return this;
  }
  digestInto(out) {
    aexists2(this);
    aoutput(out, this);
    this.finished = true;
    const buf = out.subarray(0, this.outputLen);
    this.iHash.digestInto(buf);
    this.oHash.update(buf);
    this.oHash.digestInto(buf);
    this.destroy();
  }
  digest() {
    aexists2(this);
    return _digestOutput(this);
  }
  _cloneInto(to) {
    const existing = to;
    to || (to = Object.create(Object.getPrototypeOf(this), {}));
    const { oHash, iHash, finished, destroyed, blockLen, outputLen, canXOF } = this;
    to = to;
    to.finished = finished;
    to.destroyed = destroyed;
    to.blockLen = blockLen;
    to.outputLen = outputLen;
    to.canXOF = canXOF;
    to.oHash = oHash._cloneInto(existing?.oHash);
    to.iHash = iHash._cloneInto(existing?.iHash);
    return to;
  }
  clone() {
    return this._cloneInto();
  }
  destroy() {
    this.destroyed = true;
    this.oHash.destroy();
    this.iHash.destroy();
  }
};
var hmac = /* @__PURE__ */ (() => {
  const hmac_ = ((hash, key, message) => _hashOnce(new _HMAC(hash, key), message));
  hmac_.create = (hash, key) => new _HMAC(hash, key);
  return hmac_;
})();

// node_modules/@noble/hashes/pbkdf2.js
function pbkdf2Init(hash, _password, _salt, _opts) {
  ahash(hash);
  const opts = checkOpts2({ dkLen: 32, asyncTick: 10 }, _opts, "opts", ["c"]);
  const { c, dkLen, asyncTick } = opts;
  anumber2(c, "c");
  anumber2(dkLen, "dkLen");
  anumber2(asyncTick, "asyncTick");
  if (c < 1)
    throw new Error('"c" (iterations) must be >= 1');
  if (dkLen < 1)
    throw new RangeError('"dkLen" must be >= 1');
  if (dkLen > (2 ** 32 - 1) * hash.outputLen)
    throw new RangeError("derived key too long");
  _checkOutputLength(dkLen, "dkLen");
  const p = kdfInputToBytes(_password, "password");
  try {
    const s = kdfInputToBytes(_salt, "salt");
    try {
      const DK = new Uint8Array(dkLen);
      const { iHash, oHash, outputLen } = hmac.create(hash, p);
      const u = new Uint8Array(outputLen);
      const eng = pbkdf2Engine(iHash, oHash, s, u);
      return { c, dkLen, asyncTick, DK, outputLen, eng };
    } finally {
      if (typeof _salt === "string")
        clean2(s);
    }
  } finally {
    if (typeof _password === "string")
      clean2(p);
  }
}
function pbkdf2Engine(iHash, oHash, salt, u) {
  const counter = new Uint8Array(4);
  const view = createView(counter);
  const salted = iHash._cloneInto().update(salt);
  const work = oHash._cloneInto();
  const iClone = iHash._cloneInto;
  const oClone = oHash._cloneInto;
  return {
    u1: (ti, Ti) => {
      view.setInt32(0, ti, false);
      salted._cloneInto(work).update(counter).digestInto(u);
      oHash._cloneInto(work).update(u).digestInto(u);
      Ti.set(u.subarray(0, Ti.length));
    },
    // Whole `F` inner loop for the sync variant: one optimized function owns the hot loop.
    rounds: (c, Ti) => {
      for (let ui = 1; ui < c; ui++) {
        iClone.call(iHash, work).update(u).digestInto(u);
        oClone.call(oHash, work).update(u).digestInto(u);
        for (let i = 0; i < Ti.length; i++)
          Ti[i] ^= u[i];
      }
    },
    output: (DK) => {
      iHash.destroy();
      oHash.destroy();
      salted.destroy();
      work.destroy();
      clean2(u);
      return DK;
    }
  };
}
function pbkdf2(hash, password, salt, opts) {
  const { c, dkLen, DK, outputLen, eng } = pbkdf2Init(hash, password, salt, opts);
  for (let ti = 1, pos = 0; pos < dkLen; ti++, pos += outputLen) {
    const Ti = DK.subarray(pos, pos + outputLen);
    eng.u1(ti, Ti);
    eng.rounds(c, Ti);
  }
  return eng.output(DK);
}

// node_modules/@noble/hashes/_u64.js
var fromNumH = (n) => n / 2 ** 32 | 0;
var fromNumL = (n) => n >>> 0;
function setU64FromNum(view, byteOffset, n, isLE2) {
  const h = fromNumH(n);
  const l = fromNumL(n);
  view.setUint32(byteOffset, isLE2 ? l : h, isLE2);
  view.setUint32(byteOffset + 4, isLE2 ? h : l, isLE2);
}

// node_modules/@noble/hashes/_md.js
var HashMD = class {
  constructor(blockLen, outputLen, padOffset, isLE2) {
    __publicField(this, "blockLen");
    __publicField(this, "outputLen");
    __publicField(this, "canXOF", false);
    __publicField(this, "padOffset");
    __publicField(this, "isLE");
    // For partial updates less than block size
    __publicField(this, "buffer");
    __publicField(this, "view");
    __publicField(this, "finished", false);
    __publicField(this, "length", 0);
    __publicField(this, "pos", 0);
    __publicField(this, "destroyed", false);
    anumber2(blockLen, "blockLen");
    anumber2(outputLen, "outputLen");
    anumber2(padOffset, "padOffset");
    abool2(isLE2, "isLE");
    this.blockLen = blockLen;
    this.outputLen = outputLen;
    this.padOffset = padOffset;
    this.isLE = isLE2;
    this.buffer = new Uint8Array(blockLen);
    this.view = createView(this.buffer);
  }
  update(data) {
    aexists2(this);
    abytes2(data);
    const { view, buffer, blockLen } = this;
    const len = data.length;
    let processed = false;
    for (let pos = 0; pos < len; ) {
      const take = Math.min(blockLen - this.pos, len - pos);
      if (take === blockLen) {
        if (len - pos < 2 * blockLen && data.byteLength - pos >= blockLen) {
          buffer.set(len === blockLen ? data : data.subarray(pos, pos + blockLen));
          this.process(view, 0);
          buffer.fill(0);
          pos += blockLen;
          processed = true;
          continue;
        }
        const dataView = createView(data);
        for (; blockLen <= len - pos; pos += blockLen)
          this.process(dataView, pos);
        processed = true;
        continue;
      }
      buffer.set(pos === 0 && take === len ? data : data.subarray(pos, pos + take), this.pos);
      this.pos += take;
      pos += take;
      if (this.pos === blockLen) {
        this.process(view, 0);
        this.pos = 0;
        processed = true;
      }
    }
    this.length += data.length;
    if (processed)
      this.roundClean();
    return this;
  }
  digestInto(out) {
    aexists2(this);
    aoutput(out, this);
    this.finished = true;
    const { buffer, view, blockLen, isLE: isLE2 } = this;
    let { pos } = this;
    buffer[pos++] = 128;
    buffer.fill(0, pos);
    if (this.padOffset > blockLen - pos) {
      this.process(view, 0);
      buffer.fill(0);
    }
    setU64FromNum(view, blockLen - 8, this.length * 8, isLE2);
    this.process(view, 0);
    this.roundClean();
    const len = this.outputLen;
    const outLen = len / 4;
    const state = this.get();
    if (len % 4 || outLen > state.length)
      throw new Error("invalid outputLen");
    for (let i = 0, p = 0; i < outLen; i++, p += 4) {
      const w = state[i];
      if (isLE2) {
        out[p] = w;
        out[p + 1] = w >>> 8;
        out[p + 2] = w >>> 16;
        out[p + 3] = w >>> 24;
      } else {
        out[p] = w >>> 24;
        out[p + 1] = w >>> 16;
        out[p + 2] = w >>> 8;
        out[p + 3] = w;
      }
    }
  }
  digest() {
    const { buffer, outputLen } = this;
    this.digestInto(buffer);
    const res = buffer.slice(0, outputLen);
    this.destroy();
    return res;
  }
  _cloneIntoMeta(to) {
    const { buffer, length, finished, destroyed, pos } = this;
    to.destroyed = destroyed;
    to.finished = finished;
    to.length = length;
    to.pos = pos;
    if (pos)
      to.buffer.set(buffer);
    return to;
  }
  clone() {
    return this._cloneInto();
  }
};
function _primeRoots(out, fn, check) {
  let h = 0;
  for (let p = 2, i = 0; i < out.length; p++) {
    let d = 2;
    while (p % d)
      d++;
    if (d === p) {
      const w = fn(p) % 1 * 2 ** 32 | 0;
      out[i++] = w;
      h = (h << 5) - h + w | 0;
    }
  }
  if (h !== check)
    throw new Error("invalid SHA2 constants");
  return out;
}
var SHA256_IV = /* @__PURE__ */ _primeRoots(
  /* @__PURE__ */ new Uint32Array(8),
  Math.sqrt,
  -1516613119
);

// node_modules/@noble/hashes/sha2.js
var SHA256_K = /* @__PURE__ */ _primeRoots(
  /* @__PURE__ */ new Int32Array(64),
  Math.cbrt,
  -366505483
);
var SHA256_W = /* @__PURE__ */ new Int32Array(/* @__PURE__ */ new ArrayBuffer(64));
var sha256OneShotBusy = false;
function setBig32(out, pos, word) {
  out[pos] = word >>> 24;
  out[pos + 1] = word >>> 16;
  out[pos + 2] = word >>> 8;
  out[pos + 3] = word;
}
var SHA256_S = /* @__PURE__ */ new Int32Array(8);
function sha256Compress(S, W) {
  let A = S[0], B = S[1], C = S[2], D = S[3], E = S[4], F = S[5], G = S[6], H = S[7];
  let T1 = 0, T2 = 0;
  for (let i = 0; i < 64; i += 2) {
    const j = i & 15;
    let w0 = W[j];
    if (i >= 16) {
      const W15 = W[j + 1 & 15], W22 = W[j + 14 & 15];
      w0 = (w0 + ((W15 >>> 7 | W15 << 25) ^ (W15 >>> 18 | W15 << 14) ^ W15 >>> 3) | 0) + (W[j + 9 & 15] + ((W22 >>> 17 | W22 << 15) ^ (W22 >>> 19 | W22 << 13) ^ W22 >>> 10) | 0) | 0;
      W[j] = w0;
    }
    T1 = ((H + SHA256_K[i] | 0) + w0 | 0) + (G ^ E & (F ^ G)) | 0;
    T1 = T1 + ((E >>> 6 | E << 26) ^ (E >>> 11 | E << 21) ^ (E >>> 25 | E << 7)) | 0;
    T2 = ((A >>> 2 | A << 30) ^ (A >>> 13 | A << 19) ^ (A >>> 22 | A << 10)) + (A & B ^ C & (A ^ B)) | 0;
    H = G;
    G = F;
    F = E;
    E = D + T1 | 0;
    D = C;
    C = B;
    B = A;
    A = T1 + T2 | 0;
    const j1 = i + 1 & 15;
    let w1 = W[j1];
    if (i >= 16) {
      const W15 = W[j1 + 1 & 15], W22 = W[j1 + 14 & 15];
      w1 = (w1 + ((W15 >>> 7 | W15 << 25) ^ (W15 >>> 18 | W15 << 14) ^ W15 >>> 3) | 0) + (W[j1 + 9 & 15] + ((W22 >>> 17 | W22 << 15) ^ (W22 >>> 19 | W22 << 13) ^ W22 >>> 10) | 0) | 0;
      W[j1] = w1;
    }
    T1 = ((H + SHA256_K[i + 1] | 0) + w1 | 0) + (G ^ E & (F ^ G)) | 0;
    T1 = T1 + ((E >>> 6 | E << 26) ^ (E >>> 11 | E << 21) ^ (E >>> 25 | E << 7)) | 0;
    T2 = ((A >>> 2 | A << 30) ^ (A >>> 13 | A << 19) ^ (A >>> 22 | A << 10)) + (A & B ^ C & (A ^ B)) | 0;
    H = G;
    G = F;
    F = E;
    E = D + T1 | 0;
    D = C;
    C = B;
    B = A;
    A = T1 + T2 | 0;
  }
  S[0] = A + S[0] | 0;
  S[1] = B + S[1] | 0;
  S[2] = C + S[2] | 0;
  S[3] = D + S[3] | 0;
  S[4] = E + S[4] | 0;
  S[5] = F + S[5] | 0;
  S[6] = G + S[6] | 0;
  S[7] = H + S[7] | 0;
}
function sha256OneShotCore(input, len, IV, outputLen, W, S) {
  S.set(IV);
  for (let start = 0; ; start += 64) {
    const blockLen = Math.min(64, Math.max(0, len - start));
    let pos = 0;
    for (; pos + 4 <= blockLen; pos += 4) {
      const offset = start + pos;
      W[pos >>> 2] = input[offset] << 24 | input[offset + 1] << 16 | input[offset + 2] << 8 | input[offset + 3];
    }
    for (let i = pos >>> 2; i < 16; i++)
      W[i] = 0;
    let word = 0;
    let shift = 24;
    for (; pos < blockLen; pos++, shift -= 8)
      word |= input[start + pos] << shift;
    if (len >= start && blockLen < 64)
      W[pos >>> 2] = word | 128 << shift;
    const last = len - start < 56;
    if (last)
      W[15] = len * 8;
    sha256Compress(S, W);
    if (last)
      break;
  }
  const out = new Uint8Array(outputLen);
  for (let pos = 0; pos < outputLen; pos += 4)
    setBig32(out, pos, S[pos >>> 2]);
  return out;
}
function sha256HashOneShot(input, len, IV, outputLen) {
  const shared = !sha256OneShotBusy;
  const W = shared ? SHA256_W : new Int32Array(16);
  const S = shared ? SHA256_S : new Int32Array(8);
  if (shared)
    sha256OneShotBusy = true;
  try {
    return sha256OneShotCore(input, len, IV, outputLen, W, S);
  } finally {
    for (let i = 0; i < 16; i++)
      W[i] = 0;
    for (let i = 0; i < 8; i++)
      S[i] = 0;
    if (shared)
      sha256OneShotBusy = false;
  }
}
function sha256Wrap(stateful, IV) {
  const outputLen = stateful.outputLen;
  return _wrapShortHash(stateful, 119, (input, len) => sha256HashOneShot(input, len, IV, outputLen));
}
var SHA2_32B = class extends HashMD {
  constructor(outputLen, IV) {
    super(64, outputLen, 8, false);
    // Chaining value in one Int32Array(8), updated in place by the shared sha256Compress().
    __publicField(this, "S");
    const S = new Int32Array(8);
    S.set(IV);
    this.S = S;
  }
  get() {
    return this.S;
  }
  _cloneInto(to) {
    (to || (to = new this.constructor())).S.set(this.S);
    return this._cloneIntoMeta(to);
  }
  process(view, offset) {
    for (let i = 0; i < 16; i++, offset += 4)
      SHA256_W[i] = view.getInt32(offset, false);
    sha256Compress(this.S, SHA256_W);
  }
  roundClean() {
    for (let i = 0; i < 16; i++)
      SHA256_W[i] = 0;
  }
  destroy() {
    this.destroyed = true;
    this.buffer.fill(0);
    for (let i = 0; i < 8; i++)
      this.S[i] = 0;
  }
};
var _SHA256 = class extends SHA2_32B {
  constructor() {
    super(32, SHA256_IV);
  }
};
var sha256 = /* @__PURE__ */ sha256Wrap(
  /* @__PURE__ */ _createHasher(() => new _SHA256(), /* @__PURE__ */ oidNist(1)),
  SHA256_IV
);

// sync-crypto.entry.mjs
var ITERATIONS = 1e5;
var AAD_TEXT = "tingji-sync-v1";
var SALT_PREFIX = "tingji-sync-v1:";
var B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
function saltFor(username) {
  return utf8ToBytes(SALT_PREFIX + username);
}
function deriveSyncKey(username, password) {
  if (typeof username !== "string" || username.length === 0) {
    throw new Error("\u7F3A\u5C11\u7528\u6237\u540D");
  }
  if (typeof password !== "string" || password.length === 0) {
    throw new Error("\u7F3A\u5C11\u5BC6\u7801");
  }
  return pbkdf2(sha256, utf8ToBytes(password), saltFor(username), {
    c: ITERATIONS,
    dkLen: 32
  });
}
function bytesToBase64(bytes) {
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i];
    const b = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const c = i + 2 < bytes.length ? bytes[i + 2] : 0;
    const triple = a << 16 | b << 8 | c;
    out += B64[triple >> 18 & 63];
    out += B64[triple >> 12 & 63];
    out += i + 1 < bytes.length ? B64[triple >> 6 & 63] : "=";
    out += i + 2 < bytes.length ? B64[triple & 63] : "=";
  }
  return out;
}
function base64ToBytes(b64) {
  if (typeof b64 !== "string") {
    throw new Error("\u914D\u7F6E\u6570\u636E\u4E0D\u662F\u5408\u6CD5\u7684 Base64");
  }
  const clean3 = b64.replace(/\s/g, "");
  if (clean3.length === 0 || clean3.length % 4 !== 0) {
    throw new Error("\u914D\u7F6E\u6570\u636E\u4E0D\u662F\u5408\u6CD5\u7684 Base64");
  }
  const pad = clean3.endsWith("==") ? 2 : clean3.endsWith("=") ? 1 : 0;
  const out = new Uint8Array(clean3.length / 4 * 3 - pad);
  let j = 0;
  for (let i = 0; i < clean3.length; i += 4) {
    const c0 = B64.indexOf(clean3[i]);
    const c1 = B64.indexOf(clean3[i + 1]);
    const c2 = clean3[i + 2] === "=" ? 0 : B64.indexOf(clean3[i + 2]);
    const c3 = clean3[i + 3] === "=" ? 0 : B64.indexOf(clean3[i + 3]);
    if (c0 < 0 || c1 < 0 || c2 < 0 || c3 < 0) {
      throw new Error("\u914D\u7F6E\u6570\u636E\u4E0D\u662F\u5408\u6CD5\u7684 Base64");
    }
    const n = c0 << 18 | c1 << 12 | c2 << 6 | c3;
    out[j++] = n >> 16 & 255;
    if (clean3[i + 2] !== "=") out[j++] = n >> 8 & 255;
    if (clean3[i + 3] !== "=") out[j++] = n & 255;
  }
  return out;
}
function encryptSyncPayloadWithIv(username, password, payloadObject, ivBytes) {
  const key = deriveSyncKey(username, password);
  const iv = ivBytes instanceof Uint8Array ? ivBytes : new Uint8Array(ivBytes);
  if (iv.length !== 12) {
    throw new Error("IV \u5FC5\u987B\u662F 12 \u5B57\u8282");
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
            reject(new Error("\u968F\u673A\u6570\u957F\u5EA6\u4E0D\u6B63\u786E"));
            return;
          }
          resolve(bytes);
        },
        fail(err) {
          reject(err instanceof Error ? err : new Error("\u65E0\u6CD5\u751F\u6210\u968F\u673A\u6570"));
        }
      });
    });
  }
  return Promise.reject(new Error("\u5F53\u524D\u73AF\u5883\u65E0\u6CD5\u751F\u6210\u968F\u673A\u6570"));
}
async function encryptSyncPayload(username, password, payloadObject) {
  const iv = await randomIv();
  return encryptSyncPayloadWithIv(username, password, payloadObject, iv);
}
function decryptSyncPayload(username, password, payloadString) {
  const packed = base64ToBytes(payloadString);
  if (packed.length < 12 + 16) {
    throw new Error("\u914D\u7F6E\u6570\u636E\u635F\u574F");
  }
  const iv = packed.slice(0, 12);
  const sealed = packed.slice(12);
  const key = deriveSyncKey(username, password);
  let plain;
  try {
    plain = gcm(key, iv, utf8ToBytes(AAD_TEXT)).decrypt(sealed);
  } catch {
    throw new Error("\u914D\u7F6E\u65E0\u6CD5\u89E3\u5BC6\uFF0C\u8BF7\u786E\u8BA4\u5BC6\u7801\u662F\u5426\u6B63\u786E");
  }
  const text = new TextDecoder().decode(plain);
  try {
    return JSON.parse(text);
  } catch {
    throw new Error("\u914D\u7F6E\u5185\u5BB9\u4E0D\u662F\u5408\u6CD5\u7684 JSON");
  }
}
