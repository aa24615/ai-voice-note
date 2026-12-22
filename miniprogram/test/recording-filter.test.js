"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const { createMemoryIo } = require("../utils/memory-io");
const { blankNote, saveNotes } = require("../utils/notes");

test("mini program searches beyond the visible page, preserves filters and resets", async (t) => {
  const io = createMemoryIo();
  const notes = Array.from({ length: 128 }, (_, i) => ({
    ...blankNote(String(i), new Date(2026, 11, 22 - i, 20).toISOString(), 1200),
    title: i === 100 ? "AI 研发组" : "项目讨论 " + i,
    remark: "备注".repeat(100),
    transcript: "不会渲染到列表",
  }));
  await saveNotes(io, notes);
  let page;
  global.getApp = () => ({ io });
  global.Page = (spec) => {
    page = { ...spec, setData(patch) {
      for (const [key, value] of Object.entries(patch)) {
        const match = /^notes\[(\d+)\]$/.exec(key);
        if (match) this.data.notes[Number(match[1])] = value;
        else this.data[key] = value;
      }
    } };
  };
  t.after(() => { delete global.Page; delete global.getApp; });
  require("../pages/index/index");
  await page.reload();
  assert.equal(page.data.total, 128);
  assert.equal(page.data.notes.length, 50);
  assert.equal(page.data.notes[0].transcript, undefined);
  page.onReachBottom();
  assert.equal(page.data.notes.length, 100);
  page.search({ detail: { value: " ai " } });
  assert.equal(page.data.notes[0].id, "100");
  page.selectPeriod({ detail: { value: page.data.periods.indexOf("自定义日期") } });
  const date = (field, value) => page.selectDate({ currentTarget: { dataset: { field } }, detail: { value } });
  date("start", "2026-12-22");
  assert.equal(page.data.total, 0);
  date("end", "2026-09-13");
  assert.ok(page.data.rangeError);
  date("start", "2026-09-13");
  assert.equal(page.data.total, 1);
  await page.reload();
  assert.equal(page.data.total, 1);
  page.editInfo({ currentTarget: { dataset: { id: "100" } } });
  assert.equal(page.data.remarkDraft, "备注".repeat(100));
  page.changeName({ detail: { value: "改名" } });
  await page.saveInfo();
  assert.equal(page.data.total, 0);
  page.resetFilters();
  assert.equal(page.data.total, 128);
  assert.equal(page.data.notes.length, 50);
  assert.equal((await require("../utils/notes").getNote(io, "100")).remark, "备注".repeat(100));
});
