"use strict";

function formatDialogue(segments, decode) {
  const labels = new Map();
  const lines = [];
  for (const { start, end, speaker } of [...segments].sort((a, b) => a.start - b.start)) {
    const words = [];
    // 控制单次识别的内存，同一段长发言仍然显示为一行。
    for (let t = start; t < end; t += 25) {
      const text = decode(t, Math.min(end, t + 25)).trim();
      if (text) words.push(text);
    }
    if (!words.length) continue;
    if (!labels.has(speaker)) {
      const index = labels.size;
      labels.set(speaker, index < 26 ? String.fromCharCode(65 + index) : String(index + 1));
    }
    const minutes = String(Math.floor(start / 60)).padStart(2, "0");
    const seconds = String(Math.floor(start % 60)).padStart(2, "0");
    lines.push(`[${minutes}:${seconds}] ${labels.get(speaker)}：${words.join(" ")}`);
  }
  return lines.join("\n");
}

function transcribeDialogue(samples, config) {
  const sherpa = require("sherpa-onnx-node");
  const diarizer = new sherpa.OfflineSpeakerDiarization({
    segmentation: { pyannote: { model: config.segmentation, windowShiftRatio: 0.1 } },
    embedding: { model: config.embedding },
    clustering: { numClusters: config.count, threshold: 0.5 },
    minDurationOn: 0.2, minDurationOff: 0.5,
  });
  const segments = diarizer.process(samples);
  const model = { model: config.asr };
  if (config.engine === "senseVoice") Object.assign(model, { language: "auto", useInverseTextNormalization: 1 });
  const recognizer = new sherpa.OfflineRecognizer({
    modelConfig: { [config.engine]: model, tokens: config.tokens, numThreads: 2, provider: "cpu", debug: 0 },
    featConfig: { sampleRate: 16000, featureDim: 80 },
  });
  return formatDialogue(segments, (start, end) => {
    const audio = samples.subarray(Math.max(0, Math.round(start * 16000)), Math.round(end * 16000));
    if (!audio.length) return "";
    const stream = recognizer.createStream();
    stream.acceptWaveform({ samples: audio, sampleRate: 16000 });
    recognizer.decode(stream);
    return recognizer.getResult(stream).text;
  });
}

module.exports = { transcribeDialogue, formatDialogue };
