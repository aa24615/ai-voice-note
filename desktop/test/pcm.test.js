"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const { concatBytes, createStreamingResampler, floatToPcm16 } = require("../renderer/pcm");

function drain(resampler, chunks) {
  const parts = [];
  for (const chunk of chunks) parts.push(resampler.push(chunk));
  parts.push(resampler.flush());
  const length = parts.reduce((sum, part) => sum + part.length, 0);
  const output = new Float32Array(length);
  let offset = 0;
  for (const part of parts) {
    output.set(part, offset);
    offset += part.length;
  }
  return output;
}

test("resampling keeps a steady tone and the 16-bit frame size", () => {
  const same = createStreamingResampler(16000, 16000);
  const input = Float32Array.from({ length: 8 }, (_value, index) => index / 10);
  const sameOut = drain(same, [input.subarray(0, 3), input.subarray(3)]);
  assert.equal(sameOut.length, input.length);
  for (let index = 0; index < input.length; index += 1) {
    assert.ok(Math.abs(sameOut[index] - input[index]) < 1e-6);
  }

  const tone = new Float32Array(48000);
  tone.fill(0.5);
  const once = drain(createStreamingResampler(48000, 16000), [tone]);
  const chunked = drain(createStreamingResampler(48000, 16000), [tone.subarray(0, 1000), tone.subarray(1000)]);
  assert.equal(once.length, 16000);
  assert.equal(chunked.length, once.length);
  for (let index = 0; index < once.length; index += 1) {
    assert.ok(Math.abs(once[index] - 0.5) < 1e-6);
    assert.ok(Math.abs(chunked[index] - once[index]) < 1e-6);
  }

  const bytes = floatToPcm16(Float32Array.of(0.5, -0.5));
  assert.equal(bytes.length, 4);
  assert.equal(Buffer.from(bytes).readInt16LE(0), 16384);
  assert.equal(Buffer.from(bytes).readInt16LE(2), -16384);
  const joined = concatBytes([bytes.subarray(0, 2), bytes.subarray(2)]);
  assert.equal(Buffer.from(joined).readInt16LE(2), -16384);
});
