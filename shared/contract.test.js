"use strict";

const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const format = require("./format.js");
const summary = require("./summary.js");
const syncCrypto = require("./sync-crypto.js");

const root = path.resolve(__dirname, "..");

function readJson(relativePath) {
  return JSON.parse(fs.readFileSync(path.join(root, relativePath), "utf8"));
}

test("sync crypto matches Node AES-256-GCM and the published vectors", () => {
  const vectors = readJson("docs/crypto-test-vectors.json");
  assert.equal(vectors.iterations, syncCrypto.ITERATIONS);
  assert.equal(vectors.aad, syncCrypto.AAD_TEXT);
  for (const item of vectors.cases) {
    const salt = Buffer.from(item.saltUtf8, "utf8");
    const nodeKey = crypto.pbkdf2Sync(item.password, salt, vectors.iterations, vectors.dkLen, "sha256");
    const ourKey = Buffer.from(syncCrypto.deriveSyncKey(item.username, item.password));
    assert.equal(ourKey.equals(nodeKey), true, item.username);
    assert.equal(syncCrypto.bytesToHex(ourKey), item.keyHex);

    const iv = Buffer.from(item.ivHex, "hex");
    const cipher = crypto.createCipheriv("aes-256-gcm", nodeKey, iv);
    cipher.setAAD(Buffer.from(vectors.aad, "utf8"));
    const sealed = Buffer.concat([
      cipher.update(Buffer.from(item.plaintext, "utf8")),
      cipher.final(),
      cipher.getAuthTag(),
    ]);
    const payload = Buffer.concat([iv, sealed]).toString("base64");
    assert.equal(payload, item.payloadBase64);
    assert.deepEqual(syncCrypto.decryptSyncPayload(item.username, item.password, payload), JSON.parse(item.plaintext));
    assert.throws(
      () => syncCrypto.decryptSyncPayload(item.username, `${item.password}x`, payload),
      /配置无法解密/
    );
  }
});

test("summary fixtures stay aligned with the shared planner", () => {
  const fixtures = readJson("docs/summary-fixtures.json");
  for (const item of fixtures.cases) {
    assert.deepEqual(summary.planSummary(item.transcript, fixtures.systemPrompt), item.plan);
    if (item.mergeMessages) {
      assert.deepEqual(
        summary.buildMergeMessages(item.mergeInput, fixtures.systemPrompt),
        item.mergeMessages
      );
    }
  }
  for (const item of fixtures.responses) {
    assert.equal(summary.extractChatContent(item.body), item.expect);
  }
  for (const [input, expected] of fixtures.urls) {
    assert.equal(summary.chatCompletionsUrl(input), expected);
  }
  assert.equal(
    summary.parseChatError(401, JSON.stringify({ error: { message: "bad sk-test-key" } }), ["sk-test-key"]),
    "总结失败（HTTP 401）：bad ***"
  );
});

test("titles, durations, and ids", () => {
  assert.equal(format.formatDuration(65_000), "01:05");
  assert.equal(format.formatDuration(3_661_000), "1:01:01");
  assert.equal(format.summaryTitle("# 项目周会\n正文", "2026-12-11T00:00:00.000Z"), "项目周会");
  assert.equal(format.summaryTitle("", "not-a-date"), "录音");
  const id = format.createId(Uint8Array.from({ length: 16 }, (_, index) => index));
  assert.equal(id, "00010203-0405-4607-8809-0a0b0c0d0e0f");
});

test("client copies of shared JS match byte for byte", () => {
  const files = ["sync-crypto.js", "sync-payload.js", "summary.js", "format.js", "recording-filter.js"];
  for (const file of files) {
    const source = fs.readFileSync(path.join(root, "shared", file));
    for (const dir of ["miniprogram/utils", "desktop/lib"]) {
      const copyPath = path.join(root, dir, file);
      assert.equal(fs.existsSync(copyPath), true, `${dir}/${file} 缺失，先运行 node scripts/copy-shared.js`);
      assert.equal(fs.readFileSync(copyPath).equals(source), true, `${dir}/${file} 与 shared 不一致`);
    }
  }
});

const { dateRange, filterNotes } = require("./recording-filter");

test("calendar ranges include today and cross month, year and leap-day boundaries", () => {
  const now = new Date(2024, 0, 1, 0, 3);
  const range = (period) => dateRange(period, "", "", now);
  assert.deepEqual(range("today"), ["2024-01-01", "2024-01-01"]);
  assert.deepEqual(range("yesterday"), ["2023-12-31", "2023-12-31"]);
  assert.deepEqual(range("week"), ["2023-12-26", "2024-01-01"]);
  assert.deepEqual(range("last30"), ["2023-12-03", "2024-01-01"]);
  assert.deepEqual(dateRange("month", "", "", new Date(2024, 1, 12)), ["2024-02-01", "2024-02-29"]);
});

test("recording search intersects the displayed local day and title, preserving order", () => {
  const iso = (day, h, m, s, ms) => new Date(2026, 2, day, h, m, s, ms).toISOString();
  const notes = [
    { id: 1, title: "AI 周会", createdAt: iso(9, 0, 0, 0, 0) },
    { id: 2, title: "产品 Ai 周会", createdAt: iso(8, 23, 59, 59, 999) },
    { id: 3, title: "访谈", remark: "AI", createdAt: iso(8, 10, 0, 0, 0) },
    { id: 4, title: "AI 培训", createdAt: iso(8, 0, 0, 0, 0) },
    { id: 5, title: "AI 讨论", createdAt: iso(7, 23, 59, 59, 999), updatedAt: iso(8, 1, 0, 0, 0) },
    { id: 6, title: "AI", createdAt: "invalid" },
  ];
  const options = { period: "custom", start: "2026-03-08", end: "2026-03-08", query: " ai " };
  const ids = (o) => filterNotes(notes, o).items.map((n) => n.id);
  assert.deepEqual(ids(options), [2, 4]);
  assert.deepEqual(ids({ ...options, scope: "full" }), [2, 3, 4]);
  assert.deepEqual(ids({ ...options, start: "" }), [2, 4, 5]);
  assert.deepEqual(ids({ ...options, end: "" }), [1, 2, 4]);
  assert.deepEqual(ids({ query: "周会" }), [1, 2]);
  assert.deepEqual(ids({ query: " " }), [1, 2, 3, 4, 5, 6]);
  assert.ok(filterNotes(notes, { ...options, start: "2026-03-09" }).error);
  assert.equal(notes[4].title, "AI 讨论");
});

test("profile models retain the legacy default and resolve only exact interface/model pairs", () => {
  const { aiProfiles, applySettings, prepareProfiles, profileOptions, settingsForProfile } = require("./sync-payload");
  const legacy = aiProfiles(applySettings(null, {}))[0];
  assert.equal(legacy.model, "gpt-4o-mini");
  assert.equal(legacy.additionalModels, undefined);
  const work = {
    profileId: "work", profileName: "公司", baseUrl: "https://internal.example/v1",
    apiKey: "internal-key", model: "fast", additionalModels: ["  gpt-4o-mini ", "provider/large:v2"],
  };
  const settings = applySettings(null, { profiles: [legacy, work] });
  const options = profileOptions(settings);
  assert.deepEqual(options.map(({ id, model }) => [id, model]), [
    ["legacy", "gpt-4o-mini"], ["work", "fast"], ["work", "gpt-4o-mini"], ["work", "provider/large:v2"],
  ]);
  assert.equal(options.filter((o) => o.label.includes("（默认）")).length, 1);
  assert.ok(!JSON.stringify(options).includes(work.apiKey));
  const chosen = settingsForProfile(settings, "work", "gpt-4o-mini");
  assert.equal(chosen.openai.apiKey, work.apiKey);
  assert.equal(chosen.openai.model, legacy.model);
  assert.equal(settingsForProfile(settings, "work").openai.model, "fast");
  assert.equal(settingsForProfile(settings, "legacy", "fast"), null);
  assert.equal(settingsForProfile(settings, "work", "deleted"), null);
  assert.equal(settingsForProfile(settings, null, "fast"), null);
  for (const extra of [["fast "], ["a", " a"], [" "], [1], "not a list"]) {
    assert.equal(prepareProfiles([{ ...work, additionalModels: extra }]).ok, false);
  }
  const only = applySettings(settings, { profiles: [{ ...work, additionalModels: [] }] });
  assert.equal(profileOptions(only).length, 1);
  assert.equal(only.openai.additionalModels, undefined);
  assert.equal(settingsForProfile(only, "work", "gpt-4o-mini"), null);
});
