"use strict";

const player = $("player");
const seek = $("seek");
let audioUrl = "";
let audioNoteId = "";
let peaks = [];
let speed = 1;

function formatElapsed(seconds) {
  const s = Math.max(0, Math.round(seconds) || 0);
  const pad = (value) => String(value).padStart(2, "0");
  return (s >= 3600 ? Math.floor(s / 3600) + ":" : "") + pad(Math.floor(s / 60) % 60) + ":" + pad(s % 60);
}

function drawBars(canvas, values, progress, active, inactive) {
  const ctx = canvas.getContext("2d");
  const { width, height } = canvas;
  ctx.clearRect(0, 0, width, height);
  const step = width / values.length;
  values.forEach((v, i) => {
    const h = Math.max(5, Math.min(1, Math.sqrt(v) * 1.5) * height);
    ctx.fillStyle = i / values.length < progress ? active : inactive;
    ctx.beginPath();
    ctx.roundRect(i * step, (height - h) / 2, step * 0.58, h, 4);
    ctx.fill();
  });
}

function renderProgress() {
  const duration = player.duration || 0;
  const time = player.currentTime || 0;
  $("elapsed").textContent = formatElapsed(time) + " / " + formatElapsed(duration);
  seek.max = duration;
  seek.value = time;
  seek.setAttribute("aria-valuetext", $("elapsed").textContent);
  drawBars($("waveform"), peaks, time / duration, "#0F6E56", "#88b8a7");
}

function resetAudio() {
  player.pause();
  player.removeAttribute("src");
  player.load();
  if (audioUrl) URL.revokeObjectURL(audioUrl);
  audioUrl = "";
  audioNoteId = "";
  peaks = [];
  renderProgress();
}

async function loadAudio(id) {
  resetAudio();
  audioNoteId = id;
  $("file-panel").hidden = true;
  $("file-info").setAttribute("aria-expanded", "false");
  const controls = [$("play"), seek, $("speed"), $("reveal"), $("copy-path")];
  controls.forEach((el) => { el.disabled = true; });
  $("file-path").textContent = "";
  $("file-format").textContent = "正在读取录音…";
  const result = await tingji.readAudio(id);
  if (audioNoteId !== id) return;
  if (!result.ok) {
    $("file-format").textContent = $("elapsed").textContent = result.message || "无法读取录音";
    return;
  }
  const bytes = result.audio;
  $("file-path").textContent = result.path;
  if (bytes.length < 44 || String.fromCharCode(...bytes.subarray(0, 4)) !== "RIFF" ||
      String.fromCharCode(...bytes.subarray(8, 12)) !== "WAVE") {
    $("file-format").textContent = $("elapsed").textContent = "录音格式无法识别";
    $("reveal").disabled = $("copy-path").disabled = false;
    return;
  }
  const size = bytes.length / 1024;
  $("file-format").textContent = "WAV · 16 kHz · 单声道 · " +
    (size < 1024 ? size.toFixed(1) + " KB" : (size / 1024).toFixed(2) + " MB");
  // AI声记写入固定的 44 字节 WAV 头，按区间采样得到概览。
  const samples = new Int16Array(bytes.buffer, bytes.byteOffset + 44, (bytes.length - 44) / 2);
  const bin = samples.length / 120;
  peaks = Array.from({ length: 120 }, (_, i) => {
    let peak = 0;
    for (let j = Math.floor(bin * i); j < Math.floor(bin * (i + 1)); j += Math.max(1, Math.floor(bin / 500))) {
      peak = Math.max(peak, Math.abs(samples[j]));
    }
    return peak / 32768;
  });
  audioUrl = URL.createObjectURL(new Blob([bytes], { type: "audio/wav" }));
  player.src = audioUrl;
  player.playbackRate = speed;
  controls.forEach((el) => { el.disabled = false; });
}

player.ontimeupdate = player.onloadedmetadata = renderProgress;
player.onplay = player.onpause = () => {
  $("play").replaceChildren(icon(player.paused ? "play" : "pause"));
  $("play").setAttribute("aria-label", player.paused ? "播放" : "暂停");
};
$("play").onclick = () => {
  if (player.paused) player.play().catch(() => showMessage("无法播放这条录音"));
  else player.pause();
};
seek.oninput = () => { player.currentTime = Number(seek.value); };
$("speed").onclick = () => {
  const speeds = [1, 1.25, 1.5, 2, 0.75];
  speed = speeds[(speeds.indexOf(speed) + 1) % speeds.length];
  player.playbackRate = speed;
  $("speed").textContent = speed + "×";
};
$("file-info").onclick = () => {
  $("file-panel").hidden = !$("file-panel").hidden;
  $("file-info").setAttribute("aria-expanded", String(!$("file-panel").hidden));
};
$("reveal").append(tingji.isMac ? "在访达中显示" : "在文件夹中显示");
$("reveal").onclick = () => showRecording(audioNoteId);
$("copy-path").onclick = () => copyText($("file-path").textContent);
