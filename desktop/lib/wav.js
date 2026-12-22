"use strict";

const fs = require("node:fs");
const { writeFileAtomic } = require("./atomic");

const SAMPLE_RATE = 16000;

function toPcmBuffer(pcm) {
  if (Buffer.isBuffer(pcm)) return pcm;
  if (pcm instanceof Uint8Array) return Buffer.from(pcm.buffer, pcm.byteOffset, pcm.byteLength);
  if (pcm instanceof Int16Array) return Buffer.from(pcm.buffer, pcm.byteOffset, pcm.byteLength);
  if (Array.isArray(pcm)) return Buffer.from(pcm);
  return null;
}

function encodeWav(pcm, sampleRate = SAMPLE_RATE) {
  const data = toPcmBuffer(pcm) || Buffer.alloc(0);
  const buffer = Buffer.alloc(44 + data.length);
  buffer.write("RIFF", 0);
  buffer.writeUInt32LE(36 + data.length, 4);
  buffer.write("WAVE", 8);
  buffer.write("fmt ", 12);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(1, 22);
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate * 2, 28);
  buffer.writeUInt16LE(2, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write("data", 36);
  buffer.writeUInt32LE(data.length, 40);
  data.copy(buffer, 44);
  return buffer;
}

function writeWavFile(filePath, pcm, sampleRate = SAMPLE_RATE) {
  writeFileAtomic(filePath, encodeWav(pcm, sampleRate));
}

function decodeWav(input) {
  const buffer = Buffer.isBuffer(input) ? input : Buffer.from(input);
  if (buffer.length < 44 || buffer.toString("ascii", 0, 4) !== "RIFF" || buffer.toString("ascii", 8, 12) !== "WAVE") {
    throw new Error("录音格式无法识别");
  }
  let offset = 12;
  let audioFormat = 0;
  let channels = 0;
  let sampleRate = 0;
  let bitsPerSample = 0;
  let data = null;
  while (offset + 8 <= buffer.length) {
    const id = buffer.toString("ascii", offset, offset + 4);
    const size = buffer.readUInt32LE(offset + 4);
    const start = offset + 8;
    if (start + size > buffer.length) break;
    if (id === "fmt ") {
      audioFormat = buffer.readUInt16LE(start);
      channels = buffer.readUInt16LE(start + 2);
      sampleRate = buffer.readUInt32LE(start + 4);
      bitsPerSample = buffer.readUInt16LE(start + 14);
    } else if (id === "data") {
      data = buffer.subarray(start, start + size);
    }
    offset = start + size + (size % 2);
  }
  if (audioFormat !== 1 || channels !== 1 || bitsPerSample !== 16 || !data) {
    throw new Error("录音格式无法识别");
  }
  const samples = new Float32Array(Math.floor(data.length / 2));
  for (let index = 0; index < samples.length; index += 1) {
    samples[index] = data.readInt16LE(index * 2) / 32768;
  }
  return { sampleRate, samples };
}

function readWavFile(filePath) {
  return decodeWav(fs.readFileSync(filePath));
}

module.exports = {
  SAMPLE_RATE,
  decodeWav,
  encodeWav,
  readWavFile,
  toPcmBuffer,
  writeWavFile,
};
