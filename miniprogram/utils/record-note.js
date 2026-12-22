"use strict";

const { summaryTitle } = require("./format.js");
const { MAX_RECORD_MS } = require("./copy.js");
const { formatDuration } = require("./format.js");
const { audioRelativePath } = require("./paths.js");

function normalizeDuration(reported, elapsed) {
  const elapsedMs = Math.max(0, Math.round(Number(elapsed) || 0));
  const value = Number(reported);
  let ms = elapsedMs;
  if (Number.isFinite(value) && value > 0) {
    if (value <= 120 && elapsedMs > value * 50) ms = Math.round(value * 1000);
    else ms = Math.round(value);
  }
  if (ms > MAX_RECORD_MS) return MAX_RECORD_MS;
  return ms;
}

function recordClock(elapsedMs) {
  const elapsed = Math.max(0, Math.min(MAX_RECORD_MS, Math.round(Number(elapsedMs) || 0)));
  return {
    elapsedText: formatDuration(elapsed),
    remainText: formatDuration(MAX_RECORD_MS - elapsed),
  };
}

function noteFromRecording(input) {
  const createdAt = input.createdAt;
  const transcriptText = typeof input.transcript === "string" ? input.transcript.trim() : "";
  let transcript = "";
  let transcriptStatus = "empty";
  let transcriptError = "";
  if (input.pluginUsed) {
    if (transcriptText) {
      transcript = transcriptText;
      transcriptStatus = "done";
    } else if (input.recognizeError) {
      transcriptStatus = "error";
      transcriptError = input.recognizeError;
    } else {
      transcriptStatus = "error";
      transcriptError = "没有识别到文字";
    }
  }
  return {
    id: input.id,
    title: summaryTitle("", createdAt),
    titleEdited: false,
    remark: "",
    createdAt,
    updatedAt: createdAt,
    durationMs: Math.max(0, Math.round(Number(input.durationMs) || 0)),
    audioFile: audioRelativePath(input.id),
    transcript,
    transcriptStatus,
    transcriptError,
    summary: "",
    summaryStatus: "empty",
    summaryError: "",
    summaryModel: "",
  };
}

module.exports = {
  normalizeDuration,
  noteFromRecording,
  recordClock,
};
