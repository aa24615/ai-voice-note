import assert from "node:assert/strict";
import crypto from "node:crypto";
import { mkdtempSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { openDatabase } from "../src/db.js";
import { loadEnvFile, readListenConfig } from "../src/env.js";
import { signToken, verifyToken } from "../src/jwt.js";
import { hashPassword, verifyPassword } from "../src/password.js";
import { JWT_SECRET_FILENAME, resolveJwtSecret } from "../src/secret.js";

test("scrypt hash verifies only the same password", () => {
  const hashed = hashPassword("password123");
  assert.match(hashed, /^scrypt\$16384\$8\$1\$[A-Za-z0-9_-]+\$[A-Za-z0-9_-]+$/);
  assert.equal(verifyPassword("password123", hashed), true);
  assert.equal(verifyPassword("password124", hashed), false);
  assert.equal(verifyPassword("password123", "nope"), false);
});

test("jwt uses HS256 and a 30 second expiry skew", () => {
  const secret = "jwt-test-secret";
  const issuedAt = 1_700_000_000;
  const token = signToken(secret, { id: "user-1", username: "Alice" }, issuedAt);
  const [headerPart, payloadPart, signature] = token.split(".");
  assert.equal(token.includes("="), false);
  const header = JSON.parse(Buffer.from(headerPart, "base64url").toString("utf8"));
  const payload = JSON.parse(Buffer.from(payloadPart, "base64url").toString("utf8"));
  assert.deepEqual(Object.keys(header), ["alg", "typ"]);
  assert.deepEqual(header, { alg: "HS256", typ: "JWT" });
  assert.deepEqual(Object.keys(payload), ["sub", "username", "iat", "exp"]);
  assert.equal(payload.sub, "user-1");
  assert.equal(payload.username, "Alice");
  assert.equal(payload.iat, issuedAt);
  assert.equal(payload.exp, issuedAt + 2592000);
  const mac = crypto.createHmac("sha256", Buffer.from(secret, "utf8"))
    .update(`${headerPart}.${payloadPart}`)
    .digest("base64url");
  assert.equal(signature, mac);
  assert.equal(verifyToken(secret, token, payload.iat).sub, "user-1");
  assert.equal(verifyToken(secret, token, payload.exp + 29).sub, "user-1");
  assert.equal(verifyToken(secret, token, payload.exp + 30), null);
  assert.equal(verifyToken("other-secret", token, payload.iat), null);

  const flipped = `${headerPart}.${payloadPart[0] === "A" ? "B" : "A"}${payloadPart.slice(1)}.${signature}`;
  assert.equal(verifyToken(secret, flipped, payload.iat), null);
  const noneHeader = Buffer.from(JSON.stringify({ alg: "none", typ: "JWT" })).toString("base64url");
  assert.equal(verifyToken(secret, `${noneHeader}.${payloadPart}.x`, payload.iat), null);
  const hs384 = Buffer.from(JSON.stringify({ alg: "HS384", typ: "JWT" })).toString("base64url");
  assert.equal(verifyToken(secret, `${hs384}.${payloadPart}.${signature}`, payload.iat), null);
});

test("env file fills missing keys and keeps existing ones", () => {
  const dir = mkdtempSync(join(tmpdir(), "tingji-env-"));
  try {
    const file = join(dir, ".env");
    writeFileSync(file, [
      "\uFEFF# comment",
      "",
      "  # indented",
      "HOST=127.0.0.1",
      "PORT=9000",
      "JWT_SECRET=abc=def",
      "ALREADY=nope",
      "EMPTY=",
      "QUOTED=\"keep\"",
      "SPACED = value",
      "INLINE=127.0.0.1 # comment",
      "BAD LINE",
      "=missing",
      "export SKIP=1",
      "",
    ].join("\n"));
    const env = { ALREADY: "yes" };
    loadEnvFile(file, env);
    assert.equal(env.HOST, "127.0.0.1");
    assert.equal(env.PORT, "9000");
    assert.equal(env.JWT_SECRET, "abc=def");
    assert.equal(env.ALREADY, "yes");
    assert.equal(env.EMPTY, "");
    assert.equal(env.QUOTED, "\"keep\"");
    assert.equal(env.SPACED, " value");
    assert.equal(env.INLINE, "127.0.0.1 # comment");
    assert.equal(env.SKIP, undefined);
    assert.equal(env.export, undefined);
    loadEnvFile(join(dir, "missing.env"), env);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("listen config uses defaults for empty values", () => {
  assert.deepEqual(readListenConfig({}), {
    host: "0.0.0.0",
    port: 8787,
    dataDir: "./data",
  });
  assert.deepEqual(readListenConfig({ HOST: "", PORT: "", DATA_DIR: "" }), {
    host: "0.0.0.0",
    port: 8787,
    dataDir: "./data",
  });
  assert.deepEqual(readListenConfig({ HOST: "127.0.0.1", PORT: "0", DATA_DIR: "/tmp/tingji" }), {
    host: "127.0.0.1",
    port: 0,
    dataDir: "/tmp/tingji",
  });
  assert.throws(() => readListenConfig({ PORT: "65536" }), /PORT/);
  assert.throws(() => readListenConfig({ PORT: "87.0" }), /PORT/);
  assert.throws(() => readListenConfig({ PORT: "-1" }), /PORT/);
});

test("jwt secret file is created once and chmod best-effort", () => {
  const dir = mkdtempSync(join(tmpdir(), "tingji-secret-"));
  try {
    const file = join(dir, JWT_SECRET_FILENAME);
    const logs = [];
    const generated = resolveJwtSecret(dir, {}, (line) => logs.push(line));
    assert.match(generated, /^[0-9a-f]{64}$/);
    assert.deepEqual(logs, ["生产环境应自行设置 JWT_SECRET"]);
    assert.equal(logs.some((line) => line.includes(generated)), false);
    if (process.platform !== "win32") {
      assert.equal(statSync(file).mode & 0o777, 0o600);
    }
    const again = resolveJwtSecret(dir, {}, (line) => logs.push(line));
    assert.equal(again, generated);
    assert.equal(logs.length, 1);

    writeFileSync(file, "  from-file \n", { mode: 0o644 });
    const fromFile = resolveJwtSecret(dir, { JWT_SECRET: "   " }, (line) => logs.push(line));
    assert.equal(fromFile, "from-file");
    if (process.platform !== "win32") {
      assert.equal(statSync(file).mode & 0o777, 0o600);
    }
    assert.equal(resolveJwtSecret(dir, { JWT_SECRET: "env-secret" }), "env-secret");

    writeFileSync(file, " \n");
    const regeneratedLogs = [];
    const regenerated = resolveJwtSecret(dir, {}, (line) => regeneratedLogs.push(line));
    assert.match(regenerated, /^[0-9a-f]{64}$/);
    assert.notEqual(regenerated, "from-file");
    assert.deepEqual(regeneratedLogs, ["生产环境应自行设置 JWT_SECRET"]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("config rows require an existing user", () => {
  const dir = mkdtempSync(join(tmpdir(), "tingji-db-"));
  const store = openDatabase(dir);
  try {
    assert.throws(() => store.saveConfig("missing-user", 0, "abcd"));
    assert.deepEqual(store.readConfig("missing-user"), {
      revision: 0,
      payload: null,
      updatedAt: null,
    });
  } finally {
    store.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
