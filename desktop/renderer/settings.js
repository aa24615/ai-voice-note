"use strict";

let snapshot;
let profiles = [];
const profileDialog = $("profile-dialog");
let editing = -1;

function renderProfiles() {
  $("profile-count").textContent = profiles.length;
  $("profile-new").disabled = false;
  $("profile-list").replaceChildren(...profiles.map((item, index) => {
    const card = $("profile-template").content.firstElementChild.cloneNode(true);
    card.querySelector("strong").textContent = item.profileName;
    card.querySelector(".badge").hidden = index !== 0;
    let host = "请检查接口地址";
    try { host = new URL(item.baseUrl).host; } catch {}
    card.querySelector(".profile-host").textContent = host + (item.apiKey ? "" : " · 未填写密钥");
    const names = [item.model, ...(item.additionalModels || [])];
    for (const [i, name] of names.entries()) {
      const tag = document.createElement("span");
      tag.textContent = name;
      if (!i) tag.title = "默认模型";
      card.querySelector(".model-tags").append(tag);
    }
    const promote = card.querySelector(".make-default");
    promote.hidden = index === 0;
    promote.onclick = () => saveProfiles([item, ...profiles.filter((p) => p !== item)]);
    const remove = card.querySelector(".remove-profile");
    remove.disabled = profiles.length === 1;
    remove.onclick = () => {
      const hint = index === 0 ? "下一条接口将成为默认接口。" : "";
      if (confirm("删除「" + item.profileName + "」及其全部模型？" + hint)) {
        saveProfiles(profiles.filter((p) => p !== item));
      }
    };
    card.querySelector(".edit-profile").onclick = () => editProfile(index);
    return card;
  }));
}

function modelNames() {
  return Array.from($("model-list").querySelectorAll("input"), (input) => input.value.trim());
}

function renderModels(names, focusIndex) {
  $("model-list").replaceChildren(...names.map((name, index) => {
    const row = $("model-template").content.firstElementChild.cloneNode(true);
    const input = row.querySelector("input");
    input.value = name;
    input.setAttribute("aria-label", index ? "模型 " + (index + 1) : "默认模型");
    const promote = row.querySelector(".model-default");
    promote.disabled = index === 0;
    promote.textContent = index ? "设为默认" : "默认模型";
    promote.onclick = () => {
      const values = modelNames();
      values.unshift(...values.splice(index, 1));
      renderModels(values, 0);
    };
    const remove = row.querySelector(".model-remove");
    remove.disabled = names.length === 1;
    remove.onclick = () => {
      const values = modelNames();
      values.splice(index, 1);
      renderModels(values, Math.min(index, values.length - 1));
    };
    return row;
  }));
  if (focusIndex != null) $("model-list").children[focusIndex].querySelector("input").focus();
}

function editProfile(index) {
  editing = index;
  const item = profiles[index];
  $("profile-title").textContent = item ? "编辑接口" : "新增接口";
  $("profile-name").value = item?.profileName || "";
  $("base-url").value = item?.baseUrl || "";
  $("api-key").value = item?.apiKey || "";
  $("temperature").value = item?.temperature ?? 0.3;
  renderModels([item?.model || "", ...(item?.additionalModels || [])]);
  profileDialog.showModal();
  $("profile-name").focus();
}

$("profile-new").onclick = () => editProfile(-1);
$("profile-cancel").onclick = () => profileDialog.close();
profileDialog.onclose = () => $("api-key").value = "";
$("model-add").onclick = () => {
  const values = modelNames();
  renderModels([...values, ""], values.length);
};
$("profile-form").onsubmit = (event) => {
  event.preventDefault();
  const [model, ...additionalModels] = modelNames();
  const next = profiles.slice();
  const item = {
    ...(profiles[editing] || { profileId: crypto.randomUUID() }),
    profileName: $("profile-name").value.trim(),
    baseUrl: $("base-url").value.trim(),
    apiKey: $("api-key").value.trim(),
    temperature: $("temperature").value,
    model, additionalModels,
  };
  if (editing < 0) next.push(item);
  else next[editing] = item;
  saveProfiles(next);
};

async function saveProfiles(next) {
  if ($("summary").inert) return;
  const draft = $("system-prompt").value;
  const dirty = draft !== snapshot.settings.summary.systemPrompt;
  $("summary").inert = $("profile-form").inert = true;
  profileDialog.oncancel = (event) => event.preventDefault();
  try {
    await runAccount(async (password) => {
      const result = await tingji.saveSettings({ profiles: next }, password);
      if (result.ok || result.savedLocal) profileDialog.close();
      return result;
    });
    if (dirty) $("system-prompt").value = draft;
  } finally {
    $("summary").inert = $("profile-form").inert = false;
    profileDialog.oncancel = null;
  }
}

let authBusy = false;
const preferences = document.querySelector(".preferences");
const categories = document.querySelectorAll("[data-section]");
function selectSection(name) {
  if (![...categories].some((button) => button.dataset.section === name)) return;
  if (authBusy) return;
  if (!$("auth").hidden) {
    resetAuth();
    $("auth").hidden = true;
    preferences.hidden = false;
    history.replaceState(null, "", "#" + name);
    if (name === "account") $(snapshot.loggedIn ? "logout" : "login").focus();
  }
  for (const button of categories) {
    const active = name === button.dataset.section;
    $(button.dataset.section).hidden = !active;
    button.classList.toggle("selected", active);
    if (active) $("section-title").textContent = button.textContent;
  }
  document.querySelector("main").scrollTop = 0;
}
for (const button of categories) button.onclick = () => selectSection(button.dataset.section);
selectSection("storage");
tingji.onSection(selectSection);

async function refresh() {
  snapshot = await tingji.getSnapshot();
  if (!snapshot.settings) return showMessage("无法读取设置");
  $("sync-status").textContent = snapshot.syncStatus;
  $("signed-in").hidden = !snapshot.loggedIn;
  $("account-entry").hidden = snapshot.loggedIn;
  $("account-name").textContent = snapshot.loggedIn ? snapshot.username : "";
  $("version").textContent = "版本 " + snapshot.version;
  const settings = snapshot.settings;
  profiles = snapshot.profiles;
  renderProfiles();
  $("system-prompt").value = settings.summary.systemPrompt;
}

function fillServer(data) {
  $("server-url").value = data.effectiveServerUrl;
  $("auth-server").textContent = "服务器：" + data.effectiveServerUrl;
  $("auth-warning").textContent = data.insecureWarning || "";
  $("insecure-warning").textContent = data.insecureWarning;
  $("insecure-warning").hidden = !data.insecureWarning;
}

async function init() {
  await refresh();
  fillServer(snapshot);
  if (["#login", "#register", "#account"].includes(location.hash)) {
    selectSection("account");
    if (location.hash !== "#account") openAuth(location.hash.slice(1));
  }
  $("stt-model").value = snapshot.sttModel;
  await loadDialogue(true);
  const directory = await tingji.recordingDirectory();
  $("directory").textContent = directory.ok ? directory.path : "无法读取录音目录";
  $("copy-folder").disabled = !directory.ok;
  $("copy-folder").onclick = () => copyText(directory.path);
  $("open-folder").onclick = () => showRecording();
  if (tingji.isMac) $("open-folder").lastChild.textContent = "在访达中打开";
}

const planSelect = $("dialogue-plan");
const sourceSelect = $("dialogue-source");
const countSelect = $("dialogue-count");
const applyDialogue = $("dialogue-apply");
const disableDialogue = $("dialogue-off");
const countLabel = (count) => count === -1 ? "自动识别" : count + " 人";
for (const count of [-1, 2, 3, 4, 5, 6, 7, 8, 9, 10]) countSelect.add(new Option(countLabel(count), count));

let dialogueTimer;
async function loadDialogue(initial) {
  clearTimeout(dialogueTimer);
  const { active, plans, percent } = await tingji.dialogueStatus();
  if (!plans) return;
  const current = plans.find((plan) => plan.id === active?.id);
  $("dialogue-active").textContent = current
    ? "使用中 · " + current.name + " · " + countLabel(active.count)
    : "当前使用普通转写";
  const previous = initial ? active?.id : planSelect.value;
  planSelect.replaceChildren(...plans.map((plan) => new Option(
    plan.name + " · " + Math.ceil(plan.bytes / 1048576) + " MiB" + (plan.installed ? " · 已下载" : ""), plan.id
  )));
  if (previous) planSelect.value = previous;
  if (initial && active) countSelect.value = active.count;
  function updateSources(preferred) {
    const plan = plans.find((item) => item.id === planSelect.value);
    sourceSelect.replaceChildren(...plan.sources.map((source) => new Option(source.name, source.id)));
    if (plan.sources.some((source) => source.id === preferred)) sourceSelect.value = preferred;
    applyDialogue.textContent = percent !== null ? "正在下载 " + percent + "%" : plan.installed ? "启用此组合" : "下载并启用";
  }
  planSelect.onchange = () => updateSources(sourceSelect.value);
  updateSources(initial ? active?.source : sourceSelect.value);
  disableDialogue.hidden = !active;
  $("dialogue-progress").hidden = percent === null;
  $("dialogue-progress").value = percent || 0;
  for (const control of [applyDialogue, disableDialogue, planSelect, sourceSelect, countSelect]) {
    control.disabled = percent !== null;
  }
  if (percent !== null) dialogueTimer = setTimeout(() => loadDialogue(false), 600);
}

async function activateDialogue(choice) {
  applyDialogue.disabled = disableDialogue.disabled = true;
  const pending = tingji.activateDialogue(choice);
  dialogueTimer = setTimeout(() => loadDialogue(false), 300);
  const result = await pending;
  await loadDialogue(result.ok);
  if (!result.ok) return showMessage(result.message);
  flash(choice ? "已启用多人对话" : "已切回普通转写");
}
applyDialogue.onclick = () => activateDialogue({
  id: planSelect.value, source: sourceSelect.value, count: Number(countSelect.value),
});
disableDialogue.onclick = () => activateDialogue(null);

function askPassword() {
  const dialog = $("password-dialog");
  const input = $("password-again");
  input.value = "";
  return new Promise((resolve) => {
    let settled = false;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      dialog.close();
      resolve(value || "");
    };
    $("password-ok").onclick = () => finish(input.value);
    $("password-cancel").onclick = () => finish("");
    dialog.oncancel = (event) => {
      event.preventDefault();
      finish("");
    };
    input.onkeydown = (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        finish(input.value);
      }
    };
    dialog.showModal();
    input.focus();
  });
}

function askConflict() {
  const dialog = $("conflict-dialog");
  return new Promise((resolve) => {
    let settled = false;
    const finish = (choice) => {
      if (settled) return;
      settled = true;
      dialog.close();
      resolve(choice);
    };
    $("use-remote").onclick = () => finish("remote");
    $("use-local").onclick = () => finish("local");
    dialog.oncancel = (event) => {
      event.preventDefault();
      finish("");
    };
    dialog.showModal();
  });
}

async function withPassword(result, retry) {
  if (!result || !result.needPassword) return result;
  const password = await askPassword();
  if (!password) return result;
  return retry(password);
}

async function withConflict(result) {
  if (!result || !result.conflict) return result;
  const choice = await askConflict();
  if (!choice) return result;
  let resolved = await tingji.resolveConflict(choice);
  resolved = await withPassword(resolved, (password) => tingji.resolveConflict(choice, password));
  return resolved;
}

function present(result) {
  if (!result) return;
  if (result.ok && result.message && (result.message.includes("解密") || result.message.includes("失效"))) {
    showMessage(result.message);
    return;
  }
  if (result.ok) {
    flash(result.synced ? "已同步" : (result.message || "操作成功"));
    return;
  }
  if (result.conflict || result.needPassword) {
    if (result.needPassword && result.message) showMessage(result.message);
    return;
  }
  showMessage(result.message || "操作失败");
}

function settingsPatch() {
  return {
    summary: { systemPrompt: $("system-prompt").value },
  };
}

async function runAccount(work) {
  let result = await work();
  result = await withPassword(result, (password) => work(password));
  result = await withConflict(result);
  if (result?.ok || result?.savedLocal || result?.settings || result?.syncStatus) await refresh();
  present(result);
}

function resetAuth() {
  $("login-page").reset();
  $("register-page").reset();
  $("auth-error").textContent = "";
}

function openAuth(kind) {
  if (authBusy || !snapshot || snapshot.loggedIn) return;
  resetAuth();
  history.replaceState(null, "", "#" + kind);
  preferences.hidden = true;
  $("auth").hidden = false;
  $("login-page").hidden = kind !== "login";
  $("register-page").hidden = kind !== "register";
  const form = $(kind + "-page");
  if (kind === "login") form.elements.username.value = snapshot.username || "";
  form.elements.username.select();
}

$("auth-back").onclick = () => selectSection("account");
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !$("auth").hidden) selectSection("account");
});
for (const kind of ["login", "register"]) {
  const form = $(kind + "-page");
  $(kind).onclick = () => openAuth(kind);
  form.querySelector(".switch").onclick = () => openAuth(kind === "login" ? "register" : "login");
  form.oninput = () => { $("auth-error").textContent = ""; };
  form.onsubmit = async (event) => {
    event.preventDefault();
    if (authBusy || form.hidden || $("auth").hidden) return;
    const input = Object.fromEntries(new FormData(form));
    authBusy = true;
    $("auth-error").textContent = "";
    const controls = $("auth").querySelectorAll("input,button");
    for (const control of controls) control.disabled = true;
    const submit = form.querySelector(".primary");
    const label = submit.textContent;
    submit.textContent = "请稍候…";
    let result;
    try {
      result = await tingji[kind](input);
      if (!result.ok) {
        $("auth-error").textContent = result.message || label + "失败";
        return;
      }
      resetAuth();
      await refresh();
    } catch {
      $("auth-error").textContent = result?.ok ? "账号已验证，请重新打开设置" : label + "失败，请重试";
      return;
    } finally {
      authBusy = false;
      for (const control of controls) control.disabled = false;
      submit.textContent = label;
    }
    selectSection("account");
    present(result);
  };
}

$("logout").addEventListener("click", async () => {
  const result = await tingji.logout();
  await refresh();
  present(result);
});

$("upload-config").addEventListener("click", () => runAccount((password) => tingji.uploadConfig(password)));
$("download-config").addEventListener("click", () => runAccount((password) => tingji.downloadConfig(password)));

$("save-settings").addEventListener("click", () => runAccount((password) => tingji.saveSettings(settingsPatch(), password)));

$("restore-prompt").addEventListener("click", async () => {
  $("system-prompt").value = snapshot.defaultSystemPrompt;
  await runAccount((password) => tingji.saveSettings(settingsPatch(), password));
});

$("save-stt").onclick = async () => {
  const result = await tingji.saveSttModel($("stt-model").value);
  if (!result.ok) return showMessage(result.message);
  $("stt-model").value = result.model;
  flash("语音模型已保存在本机");
};

async function saveServer(restore) {
  const result = await (restore ? tingji.restoreOfficialServer() : tingji.setServerUrl($("server-url").value));
  if (!result.ok) return showMessage(result.message);
  fillServer(result);
  flash(restore ? "已恢复官方地址" : "服务器地址已保存");
}
$("github-open").onclick = async () => {
  if (!(await tingji.github("open")).ok) showMessage("无法打开浏览器，请复制 GitHub 地址。");
};
$("github-copy").onclick = async () => {
  flash((await tingji.github("copy")).ok ? "已复制 Git 克隆地址" : "复制失败");
};
$("save-server").onclick = () => saveServer(false);
$("restore-official").onclick = () => saveServer(true);
init().catch(() => showMessage("无法加载设置"));
