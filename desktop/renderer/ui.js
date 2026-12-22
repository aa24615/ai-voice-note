"use strict";

const $ = (id) => document.getElementById(id);
document.body.classList.toggle("mac", tingji.isMac);
const glyphs = {
  text: "M4 8V5h16v3M12 5v14m-4 0h8",
  calendar: "M5 5h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V7q0-2 2-2ZM8 3v4m8-4v4M3 10h18M8 15h3",
  edit: "M14 5l5 5M4 16L16.5 3.5a2.1 2.1 0 0 1 3 0l1 1a2.1 2.1 0 0 1 0 3L8 20l-5 1Z",
  search: "M18 10a7.5 7.5 0 1 0-15 0 7.5 7.5 0 1 0 15 0M16 16l5 5",
  folder: "M2 7V5a1 1 0 0 1 1-1h6l2 2h9a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2ZM2 10h20",
  gear: "M9 5l1-3h4l1 3 2 1 3-.5 2 3.5-2 2v2l2 2-2 3.5-3-.5-2 1-1 3h-4l-1-3-2-1-3 .5L2 15l2-2v-2L2 9l2-3.5L7 6Z M15.5 12a3.5 3.5 0 1 0-7 0 3.5 3.5 0 1 0 7 0",
  upload: "M12 16V3m-5 5 5-5 5 5M4 14v5q0 2 2 2h12q2 0 2-2v-5",
  mic: "M8 6a4 4 0 0 1 8 0v6a4 4 0 0 1-8 0ZM5 11v1a7 7 0 0 0 14 0v-1m-7 8v3m-4 0h8",
  wave: "M2 10v4m5-8v12m5-16v20m5-15v10m5-7v4",
  note: "M7 3h10q2 0 2 2v14q0 2-2 2H7q-2 0-2-2V5q0-2 2-2Zm2 5h6m-6 4h6m-6 4h3",
  trash: "M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15m-9 4v7m4-7v7",
  copy: "M10 8h9q2 0 2 2v9q0 2-2 2h-9q-2 0-2-2v-9q0-2 2-2ZM4 16H3V3h13v1",
  lock: "M7 10V7a5 5 0 0 1 10 0v3M6 10h12q2 0 2 2v7q0 2-2 2H6q-2 0-2-2v-7q0-2 2-2Zm6 4v3",
  spark: "M10 4Q11 12 19 13Q11 14 10 22Q9 14 1 13Q9 12 10 4ZM19 2v6m-3-3h6",
  user: "M16 7a4 4 0 1 0-8 0 4 4 0 1 0 8 0M4 21q0-7 8-7t8 7Z",
  server: "M3 3h18v7H3ZM3 14h18v7H3ZM7 6.5h1m-1 11h1",
  info: "M22 12a10 10 0 1 0-20 0 10 10 0 1 0 20 0M12 11v6m0-10v.4",
  retry: "M3 4v6h6M3 10a9 9 0 1 1 1 7",
  play: "M7 4v16l13-8Z",
  pause: "M6 5h3v14H6ZM15 5h3v14h-3Z",
  stop: "M5 5h14v14H5Z",
};
function icon(name) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS(svg.namespaceURI, "path");
  path.setAttribute("d", glyphs[name]);
  if (["play", "pause", "stop"].includes(name)) path.setAttribute("fill", "currentColor");
  svg.append(path);
  return svg;
}
for (const el of document.querySelectorAll("[data-icon]")) el.prepend(icon(el.dataset.icon));
for (const el of document.querySelectorAll("[data-key]")) el.textContent = (tingji.isMac ? "⌘ " : "Ctrl + ") + el.dataset.key;

function showMessage(text) {
  $("message-text").textContent = text || "操作失败";
  if (!$("message-dialog").open) $("message-dialog").showModal();
}
$("message-ok").onclick = () => $("message-dialog").close();

let flashTimer;
function flash(message) {
  $("action-status").textContent = message;
  clearTimeout(flashTimer);
  flashTimer = setTimeout(() => { $("action-status").textContent = ""; }, 2600);
}

async function copyText(value) {
  try {
    await navigator.clipboard.writeText(value);
    flash("已复制");
  } catch {
    showMessage("复制失败，请手动复制。");
  }
}

async function showRecording(id) {
  const result = await tingji.showRecording(id);
  if (!result.ok) showMessage(result.message);
}
