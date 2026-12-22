"use strict";

(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.TingjiPcm = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  function createStreamingResampler(fromRate, toRate) {
    const sourceRate = Number(fromRate);
    const targetRate = Number(toRate);
    if (!(sourceRate > 0) || !(targetRate > 0)) throw new Error("采样率无效");
    const step = sourceRate / targetRate;
    let pending = [];
    let offset = 0;

    function collect(includeTail) {
      const produced = [];
      while (true) {
        if (!includeTail && offset + 1 >= pending.length) break;
        if (includeTail && offset >= pending.length) break;
        const index = Math.floor(offset);
        const fraction = offset - index;
        const left = pending[Math.min(pending.length - 1, index)];
        const right = pending[Math.min(pending.length - 1, index + 1)];
        produced.push(left * (1 - fraction) + right * fraction);
        offset += step;
      }
      if (includeTail) {
        pending = [];
        offset = 0;
      } else {
        const drop = Math.floor(offset);
        if (drop > 0) {
          const remove = Math.min(drop, pending.length);
          pending = pending.slice(remove);
          offset -= remove;
        }
      }
      return Float32Array.from(produced);
    }

    return {
      push(chunk) {
        const samples = chunk instanceof Float32Array ? chunk : Float32Array.from(chunk || []);
        for (let index = 0; index < samples.length; index += 1) pending.push(samples[index]);
        return collect(false);
      },
      flush() {
        return collect(true);
      },
    };
  }

  function floatToPcm16(samples) {
    const output = new Int16Array(samples.length);
    for (let index = 0; index < samples.length; index += 1) {
      const value = Math.max(-1, Math.min(1, samples[index] || 0));
      output[index] = value < 0 ? Math.round(value * 32768) : Math.round(value * 32767);
    }
    return new Uint8Array(output.buffer, output.byteOffset, output.byteLength);
  }

  function concatBytes(chunks) {
    let total = 0;
    for (const chunk of chunks) total += chunk.length;
    const output = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      output.set(chunk, offset);
      offset += chunk.length;
    }
    return output;
  }

  return {
    concatBytes,
    createStreamingResampler,
    floatToPcm16,
  };
});
