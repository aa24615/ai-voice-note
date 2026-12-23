"use strict";

let notes = [];
let selectedId = "";
let recorder = null;
let recordBusy = false;
const drafts = new Map();
const transcribing = new Set();
const summarizing = new Map();
const noteList = $("note-list");
const currentNote = () => notes.find((note) => note.id === selectedId);
const summaryProfile = $("summary-profile");
let optionsVersion = 0;
async function loadProfiles(reset = false) {
  const version = ++optionsVersion;
  const options = await tingji.summaryProfiles();
  if (version !== optionsVersion || !Array.isArray(options)) return;
  const previous = summaryProfile.value;
  const wasDefault = !summaryProfile.options.length || summaryProfile.selectedIndex === 0;
  const choices = options.map(({ id, model, label }) => new Option(label, JSON.stringify([id, model])));
  summaryProfile.replaceChildren(...choices);
  if (!reset && !wasDefault) {
    if (choices.some((o) => o.value === previous)) {
      summaryProfile.value = previous;
    } else {
      const placeholder = new Option("接口或模型已变更，请重新选择", "");
      placeholder.disabled = true;
      summaryProfile.add(placeholder);
      summaryProfile.value = "";
    }
  }
  summaryProfile.disabled = summarizing.has(selectedId);
}
window.addEventListener("focus", () => loadProfiles());
$("manage-profiles").onclick = () => tingji.openSettings("summary");

function showView(name) {
  for (const key of ["placeholder", "record", "detail"]) $("view-" + key).hidden = key !== name;
  $("record-toggle").hidden = name !== "detail";
  $("import-audio").disabled = name === "record";
  $("page-label").lastChild.textContent = name === "detail" ? "录音详情" : "录音";
  noteList.inert = name === "record";
}

const period = $("record-period");
for (const [value, label] of RecordingFilter.periods) period.add(new Option(label, value));
const batchSize = 50;
let matches = [];
let shown = 0;
function renderNotes(reset = false) {
  const query = $("search").value.trim();
  const filtered = Boolean(query || period.value !== "all");
  const result = RecordingFilter.filterNotes(notes, {
    query, scope: $("search-scope").value, period: period.value,
    start: $("date-start").value, end: $("date-end").value,
  });
  matches = result.items;
  $("date-range").hidden = period.value !== "custom";
  $("range-error").textContent = result.error;
  $("range-error").hidden = !result.error;
  $("filter-reset").hidden = !filtered && $("search-scope").value === "title";
  $("list-title").textContent = filtered ? "筛选结果" : "全部录音";
  $("count").textContent = matches.length;
  const limit = reset ? batchSize : Math.max(batchSize, shown);
  const top = reset ? 0 : noteList.scrollTop;
  shown = 0;
  noteList.replaceChildren();
  if (result.error) return;
  if (!matches.length) {
    const empty = document.createElement("div");
    empty.className = "empty";
    empty.append(icon(filtered ? "search" : "note"), filtered ? "没有匹配的录音" : "还没有录音");
    noteList.append(empty);
  }
  appendNotes(limit);
  noteList.scrollTop = top;
}

function appendNotes(limit = batchSize) {
  noteList.querySelector(".more-notes")?.remove();
  const end = Math.min(shown + limit, matches.length);
  for (const note of matches.slice(shown, end)) {
    const button = document.createElement("button");
    button.className = note.id === selectedId ? "note selected" : "note";
    const title = document.createElement("strong");
    title.textContent = note.title;
    const time = document.createElement("span");
    time.textContent = note.createdAtText;
    const duration = document.createElement("span");
    duration.append(icon("wave"), note.durationText);
    button.append(title);
    if (note.remark) {
      const preview = document.createElement("small");
      preview.textContent = note.remark;
      button.append(preview);
    }
    button.append(time, duration);
    button.onclick = () => selectNote(note.id, button);
    const edit = document.createElement("button");
    edit.className = "note-edit";
    edit.title = "编辑名称和备注";
    edit.setAttribute("aria-label", "编辑名称和备注：" + note.title);
    edit.append(icon("edit"));
    edit.onclick = () => editInfo(note);
    const row = document.createElement("div");
    row.className = "note-row";
    row.append(button, edit);
    noteList.append(row);
  }
  shown = end;
  if (shown < matches.length) {
    const more = document.createElement("button");
    more.className = "more-notes";
    more.textContent = "加载更多";
    more.onclick = () => appendNotes();
    noteList.append(more);
  }
}

noteList.onscroll = () => {
  if (shown < matches.length && noteList.scrollTop + noteList.clientHeight >= noteList.scrollHeight - 80) appendNotes();
};

function changeFilters() {
  const hint = $("search-scope").value === "title" ? "搜索录音名称" : "搜索名称、备注和正文";
  $("search").placeholder = hint;
  $("search").setAttribute("aria-label", hint);
  renderNotes(true);
}

function resetFilters() {
  $("search").value = $("date-start").value = $("date-end").value = "";
  $("search-scope").value = "title";
  period.value = "all";
  changeFilters();
}

const infoDialog = $("info-dialog");
let editingNote;
function editInfo(note) {
  if (!note || infoDialog.open) return;
  editingNote = note;
  $("info-title").value = note.title;
  $("info-remark").value = note.remark;
  $("info-remark").oninput();
  $("info-error").textContent = "";
  infoDialog.showModal();
  $("info-title").select();
}
$("edit-note").onclick = () => editInfo(currentNote());
$("info-remark").oninput = () => {
  $("remark-count").textContent = $("info-remark").value.length + " / 2000";
};
$("info-cancel").onclick = () => infoDialog.close();
$("info-form").onsubmit = async (event) => {
  event.preventDefault();
  if ($("info-save").disabled) return;
  const { id, title } = editingNote;
  const value = $("info-title").value.trim();
  $("info-save").disabled = true;
  try {
    const result = await tingji.saveRecordingInfo(id, value === title ? null : value, $("info-remark").value);
    if (!result.ok) {
      $("info-error").textContent = result.message;
      return;
    }
    infoDialog.close();
    await refresh(id);
    flash("录音信息已保存");
  } finally {
    $("info-save").disabled = false;
  }
};

function setTab(summary) {
  $("text-tab").classList.toggle("active", !summary);
  $("summary-tab").classList.toggle("active", summary);
  $("text-pane").hidden = summary;
  $("summary-pane").hidden = !summary;
  $("copy-content").disabled = summary ? !currentNote()?.summary : !$("transcript").value;
}

function updateActions() {
  const note = currentNote();
  if (!note) return;
  const running = transcribing.has(note.id);
  const busy = summarizing.has(note.id);
  const dirty = drafts.has(note.id);
  const size = $("transcript").value.trim().length;
  $("transcript-status").textContent = [
    running ? "正在转写…" : note.transcriptError,
    dirty ? "修改未保存" : "",
    size + " 字",
  ].filter(Boolean).join(" · ");
  $("summary-status").textContent = summarizing.get(note.id) || note.summaryError || note.summaryModel;
  $("save-transcript").disabled = !dirty || busy;
  summaryProfile.disabled = busy || !summaryProfile.options.length;
  $("retranscribe").disabled = $("delete-note").disabled = running || busy;
  $("regenerate").disabled = $("generate-summary").disabled = busy || running || !size;
  $("regenerate").lastChild.textContent = note.summary ? "重新生成" : "生成总结";
  $("copy-content").disabled = $("text-pane").hidden ? !note.summary : !size;
}

function fillDetail(note) {
  $("detail-title").textContent = note.title;
  $("detail-remark").hidden = !note.remark;
  $("detail-remark").textContent = note.remark;
  $("detail-meta").textContent = note.title === "录音 " + note.createdAtText
    ? "时长 " + note.durationText
    : note.createdAtText + " · " + note.durationText;
  const text = drafts.get(note.id) ?? note.transcript;
  if ($("transcript").value !== text) $("transcript").value = text;
  $("summary").textContent = note.summary || "还没有总结。填写总结接口后，使用转写原文生成总结。";
  if (audioNoteId !== note.id) loadAudio(note.id);
  updateActions();
}

function selectNote(id, button) {
  if (recorder) return;
  selectedId = id;
  const note = currentNote();
  showView(note ? "detail" : "placeholder");
  if (note) {
    loadProfiles(true);
    fillDetail(note);
    setTab(false);
    document.querySelector("main").scrollTop = 0;
  }
  if (button) {
    noteList.querySelector(".selected")?.classList.remove("selected");
    button.classList.add("selected");
  } else {
    renderNotes();
  }
}

async function refresh(id) {
  const list = await tingji.listNotes();
  if (!Array.isArray(list)) return showMessage("无法读取录音列表");
  notes = list;
  if (id && selectedId === id && currentNote()) fillDetail(currentNote());
  renderNotes();
}

async function saveTranscript() {
  const id = selectedId;
  if (!drafts.has(id)) return true;
  const value = drafts.get(id);
  const result = await tingji.saveTranscript(id, value);
  if (!result.ok) {
    showMessage(result.message);
    return false;
  }
  if (drafts.get(id) === value) drafts.delete(id);
  await refresh(id);
  return true;
}

async function transcribe(id) {
  transcribing.add(id);
  updateActions();
  const result = await tingji.transcribe(id);
  transcribing.delete(id);
  await refresh(id);
  if (!result.ok && id === selectedId && !recorder) showMessage(result.message);
}

async function summarize() {
  const id = selectedId;
  if (!summaryProfile.value) return showMessage("请先选择接口和模型");
  const [profileId, model] = JSON.parse(summaryProfile.value);
  if (!await saveTranscript() || id !== selectedId || summarizing.has(id)) return;
  setTab(true);
  summarizing.set(id, "正在总结…");
  updateActions();
  const stop = tingji.onSummaryProgress((data) => {
    if (data.id !== id) return;
    summarizing.set(id, data.text);
    if (selectedId === id) updateActions();
  });
  const result = await tingji.summarize(id, profileId, model);
  stop();
  summarizing.delete(id);
  await refresh(id);
  if (!result.ok && id === selectedId && !recorder) showMessage(result.message);
}

$("search").oninput = changeFilters;
$("search-scope").onchange = period.onchange = changeFilters;
$("date-start").onchange = $("date-end").onchange = changeFilters;
$("filter-reset").onclick = resetFilters;
window.addEventListener("focus", () => {
  if (period.value !== "all") renderNotes();
});
$("open-folder").onclick = () => showRecording();
$("open-settings").onclick = () => tingji.openSettings();
$("summary-settings").onclick = () => tingji.openSettings("summary");
$("text-tab").onclick = () => setTab(false);
$("summary-tab").onclick = () => setTab(true);
$("copy-content").onclick = () => copyText($("text-pane").hidden ? currentNote().summary : $("transcript").value);
$("transcript").oninput = () => {
  if ($("transcript").value === currentNote().transcript) drafts.delete(selectedId);
  else drafts.set(selectedId, $("transcript").value);
  updateActions();
};
$("save-transcript").onclick = async () => {
  if (await saveTranscript()) flash("转写已保存");
};
$("retranscribe").onclick = () => {
  if ($("transcript").value.trim() && !window.confirm("重新转写会覆盖当前文字")) return;
  drafts.delete(selectedId);
  transcribe(selectedId);
};
$("generate-summary").onclick = $("regenerate").onclick = summarize;
$("delete-note").onclick = async () => {
  if (!window.confirm("删除后无法恢复，录音文件也会从本机移除。")) return;
  const id = selectedId;
  const result = await tingji.deleteNote(id);
  if (!result.ok) return showMessage(result.message);
  drafts.delete(id);
  resetAudio();
  await refresh();
  selectNote(matches[0]?.id || "");
};

window.addEventListener("keydown", (event) => {
  if (!event.metaKey && !event.ctrlKey) return;
  if (infoDialog.open) {
    if (event.key.toLowerCase() === "s") {
      event.preventDefault();
      $("info-form").requestSubmit();
    }
    return;
  }
  if (event.key.toLowerCase() === "f") {
    event.preventDefault();
    $("search").focus();
    $("search").select();
  }
  if (!tingji.isMac && event.key === ",") tingji.openSettings();
  if (event.key.toLowerCase() === "s" && !$("view-detail").hidden) $("save-transcript").click();
});
window.addEventListener("beforeunload", (event) => {
  if ((recorder || recordBusy || drafts.size) && !window.confirm("还有录音或文字未保存，确定要关闭窗口吗？")) {
    event.returnValue = false;
  }
});

function sendSamples(current, samples) {
  if (!samples.length || current.error) return;
  const pcm = TingjiPcm.floatToPcm16(samples);
  current.samples += samples.length;
  current.pending = current.pending.then(async () => {
    if (!current.error && !await tingji.appendRecording(pcm)) throw new Error();
  }).catch(() => {
    current.error = "录音写入中断，请检查剩余存储空间。";
    if (recorder === current && !recordBusy) toggleRecording();
  });
}

function displayRecording() {
  $("record-status").textContent = recorder.paused ? "录音已暂停" : "正在录音";
  $("pause-record").replaceChildren(icon(recorder.paused ? "play" : "pause"), recorder.paused ? "继续" : "暂停");
}

$("pause-record").onclick = () => {
  if (!recorder) return;
  recorder.paused = !recorder.paused;
  displayRecording();
};

async function startRecording() {
  player.pause();
  showView("record");
  $("record-status").textContent = "正在请求麦克风";
  $("record-timer").textContent = "00:00";
  const levels = Array(96).fill(0);
  const paint = () => drawBars($("live-wave"), levels, 1, "#C2412D");
  paint();
  let stream;
  let context;
  let active = false;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true }, video: false,
    });
    context = new AudioContext();
    await context.resume();
    const source = context.createMediaStreamSource(stream);
    const processor = context.createScriptProcessor(4096, 1, 1);
    const resampler = TingjiPcm.createStreamingResampler(context.sampleRate, 16000);
    const started = await tingji.startRecording();
    if (!started.ok) throw new Error();
    active = true;
    const current = { stream, context, processor, source, resampler, samples: 0, paused: false, pending: Promise.resolve() };
    const track = stream.getAudioTracks()[0];
    track.onended = () => {
      if (recorder !== current) return;
      current.error = "麦克风连接中断，请检查录音设备。";
      toggleRecording();
    };
    track.onmute = () => {
      if (recorder === current) $("record-status").textContent = "麦克风暂时不可用";
    };
    track.onunmute = () => { if (recorder === current) displayRecording(); };
    processor.onaudioprocess = (event) => {
      if (recorder !== current || current.paused) return;
      const input = event.inputBuffer.getChannelData(0);
      let peak = 0;
      for (const sample of input) peak = Math.max(peak, Math.abs(sample));
      levels.shift();
      levels.push(peak);
      sendSamples(current, resampler.push(input));
      if (!document.hidden) paint();
    };
    const mute = context.createGain();
    mute.gain.value = 0;
    source.connect(processor);
    processor.connect(mute);
    mute.connect(context.destination);
    current.timer = setInterval(() => {
      $("record-timer").textContent = formatElapsed(Math.floor(current.samples / 16000));
    }, 200);
    recorder = current;
    displayRecording();
  } catch {
    stream?.getTracks().forEach((track) => track.stop());
    context?.close();
    recorder = null;
    if (active) await tingji.finishRecording();
    showView(selectedId ? "detail" : "placeholder");
    showMessage("无法使用麦克风。请在系统设置中允许AI声记使用麦克风。");
  }
}

async function stopRecording() {
  const current = recorder;
  recorder = null;
  $("record-status").textContent = "正在保存…";
  clearInterval(current.timer);
  current.processor.onaudioprocess = null;
  sendSamples(current, current.resampler.flush());
  current.stream.getTracks().forEach((track) => track.stop());
  current.source.disconnect();
  current.processor.disconnect();
  current.context.close().catch(() => {});
  await current.pending;
  const saved = await tingji.finishRecording();
  if (!saved.ok) {
    showMessage(current.error || saved.message || "录音没有保存");
    showView(selectedId ? "detail" : "placeholder");
    return;
  }
  resetFilters();
  await refresh();
  const ids = saved.notes.map(note => note.id);
  selectNote(ids.at(-1));
  noteList.scrollTop = 0;
  if (saved.message || current.error) showMessage(saved.message || current.error);
  else if (ids.length > 1) flash(`录音已保存为 ${ids.length} 段`);
  // 逐段启动识别，避免同时加载多份语音模型。
  transcribeParts(ids.reverse());
}

async function transcribeParts(ids) {
  for (const id of ids) {
    const note = notes.find(item => item.id === id);
    if (note?.transcriptStatus === "empty" && !drafts.has(id) && !transcribing.has(id)) await transcribe(id);
  }
}

function openRecording(note) {
  resetFilters();
  notes.unshift(note);
  selectNote(note.id);
  noteList.scrollTop = 0;
  transcribe(note.id);
}

async function toggleRecording() {
  // 即使弹窗未关闭，设备断开或写盘失败时也要立即释放麦克风并保存。
  if (recordBusy || (!recorder?.error && document.querySelector("dialog[open]"))) return;
  recordBusy = true;
  $("pause-record").disabled = $("stop-record").disabled = true;
  try {
    if (recorder) await stopRecording();
    else await startRecording();
  } finally {
    recordBusy = false;
    $("pause-record").disabled = $("stop-record").disabled = false;
  }
}
$("record-toggle").onclick = $("start-record").onclick = $("stop-record").onclick = toggleRecording;
tingji.onRecordShortcut(toggleRecording);
refresh().then(() => selectNote(notes[0]?.id || "")).catch(() => showMessage("界面没有连上应用"));
