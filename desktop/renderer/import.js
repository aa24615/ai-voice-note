"use strict";

const audioPicker = $("audio-file");
const importProgress = $("import-progress");
const maxSeconds = 60 * 60;

async function checkDuration(file) {
  const audio = new Audio();
  const url = URL.createObjectURL(file);
  try {
    audio.preload = "metadata";
    await new Promise((resolve, reject) => {
      const timer = setTimeout(reject, 15000);
      audio.onloadedmetadata = () => { clearTimeout(timer); resolve(); };
      audio.onerror = () => { clearTimeout(timer); reject(); };
      audio.src = url;
    });
    return audio.duration;
  } finally {
    audio.removeAttribute("src");
    audio.load();
    URL.revokeObjectURL(url);
  }
}

async function decodeRecording(file) {
  if (!file.size) throw new Error("文件为空，请选择有声音的录音。");
  if (file.size > 256 * 1024 * 1024) throw new Error("文件超过 256 MiB，请分段后再导入。");
  const extension = "." + file.name.split(".").pop().toLowerCase();
  if (!audioPicker.accept.split(",").includes(extension)) {
    throw new Error("请选择 MP3、WAV、M4A、AAC、FLAC、OGG、Opus 或 WebM 音频。");
  }
  const tooLong = new Error("录音超过 60 分钟，请分段后再导入。");
  const invalid = new Error("无法解码这段录音，请检查文件是否完整，或转为 MP3、WAV 后重试。");
  const duration = await checkDuration(file).catch(() => { throw invalid; });
  if (Number.isFinite(duration) && duration > maxSeconds) throw tooLong;
  // decodeAudioData 按目标上下文的采样率重采样，但仍保留原始声道数。
  const context = new OfflineAudioContext(1, 1, 16000);
  const decoded = await context.decodeAudioData(await file.arrayBuffer()).catch(() => { throw invalid; });
  if (!decoded.length || !decoded.numberOfChannels) throw invalid;
  if (decoded.duration > maxSeconds) throw tooLong;
  const mono = decoded.getChannelData(0);
  for (let channel = 1; channel < decoded.numberOfChannels; channel++) {
    const next = decoded.getChannelData(channel);
    for (let i = 0; i < mono.length; i++) mono[i] += next[i];
  }
  if (decoded.numberOfChannels > 1) {
    for (let i = 0; i < mono.length; i++) mono[i] /= decoded.numberOfChannels;
  }
  return TingjiPcm.floatToPcm16(mono);
}

function canImport() {
  return !recorder && !recordBusy && !document.querySelector("dialog[open]");
}

async function importAudio(file) {
  if (!file || !canImport()) return;
  recordBusy = true;
  importProgress.showModal();
  let saved;
  let failure;
  try {
    const pcm = await decodeRecording(file);
    saved = await tingji.saveRecording({ pcm, importName: file.name });
    if (!saved.ok) throw new Error(saved.message || "无法保存录音，请检查本机存储空间。");
  } catch (error) {
    failure = error instanceof DOMException ? "无法读取文件，请重新选择。" : error.message || "导入失败，请重试。";
  } finally {
    recordBusy = false;
    importProgress.close();
  }
  if (failure) return showMessage(failure);
  openRecording(saved.note);
}

importProgress.oncancel = (event) => event.preventDefault();
$("import-audio").onclick = () => { if (canImport()) audioPicker.click(); };
window.addEventListener("keydown", (event) => {
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "o") {
    event.preventDefault();
    $("import-audio").click();
  }
});
audioPicker.onchange = () => {
  const file = audioPicker.files[0];
  audioPicker.value = "";
  importAudio(file);
};
window.addEventListener("dragover", (event) => {
  if (!event.dataTransfer.types.includes("Files")) return;
  event.preventDefault();
  const enabled = canImport();
  event.dataTransfer.dropEffect = enabled ? "copy" : "none";
  document.body.classList.toggle("dragging", enabled);
});
window.addEventListener("dragleave", (event) => {
  if (!event.relatedTarget) document.body.classList.remove("dragging");
});
window.addEventListener("drop", (event) => {
  document.body.classList.remove("dragging");
  const files = event.dataTransfer.files;
  if (!files.length) return;
  event.preventDefault();
  if (!canImport()) return;
  if (files.length !== 1) return showMessage("请每次导入一条录音。");
  importAudio(files[0]);
});
