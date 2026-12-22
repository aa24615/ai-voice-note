import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const rootDefault = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const TYPE_LABELS = {
  major: "版本升级",
  minor: "特性更新",
  patch: "修复补丁",
};

const CLIENTS = {
  android: {
    heading: "Android",
    title: (version) => `AI声记 Android ${version}`,
  },
  desktop: {
    heading: "桌面端",
    title: (version) => `AI声记桌面端 ${version}`,
  },
  miniprogram: {
    heading: "小程序",
    title: (version) => `AI声记小程序 ${version}`,
  },
};

function replaceOnce(text, oldVersion, newVersion, label) {
  const needle = `"version": "${oldVersion}"`;
  const index = text.indexOf(needle);
  if (index < 0) {
    throw new Error(`${label} 没有找到版本 ${oldVersion}`);
  }
  return {
    text: text.slice(0, index) + `"version": "${newVersion}"` + text.slice(index + needle.length),
    index,
  };
}

function readDeclaredVersion(text, name, file) {
  const match = text.match(new RegExp(`const ${name} = "(\\d+\\.\\d+\\.\\d+)";`));
  if (!match) {
    throw new Error(`${file} 缺少 ${name}`);
  }
  return match[1];
}

function writeChangelog(projectRoot, heading, version, typeLabel, extraLines) {
  const section = [
    `## ${heading} ${version}`,
    "",
    `- 更新类型：${typeLabel}`,
    ...extraLines,
    "",
  ].join("\n");
  const changelogPath = path.join(projectRoot, "CHANGELOG.md");
  const changelog = fs.readFileSync(changelogPath, "utf8");
  const title = "# 更新记录\n";
  if (!changelog.startsWith(title)) {
    throw new Error("CHANGELOG.md 必须以「# 更新记录」开头");
  }
  const body = changelog.slice(title.length).replace(/^\n/, "");
  fs.writeFileSync(changelogPath, `${title}\n${section}${body}`);
  fs.writeFileSync(path.join(projectRoot, "release-notes.md"), section);
  return section;
}

function updateAndroid(projectRoot, version, versionCode) {
  fs.writeFileSync(
    path.join(projectRoot, "android/version.properties"),
    [
      "# 最近一次成功发版的 Android 版本；Android 发版流水线会按按钮选择递增。",
      `VERSION_CODE=${versionCode}`,
      `VERSION_NAME=${version}`,
      "",
    ].join("\n"),
  );
}

function updateDesktop(projectRoot, version) {
  const packagePath = path.join(projectRoot, "desktop/package.json");
  const packageText = fs.readFileSync(packagePath, "utf8");
  const packageJson = JSON.parse(packageText);
  const oldVersion = packageJson.version;
  if (typeof oldVersion !== "string" || !/^\d+\.\d+\.\d+$/.test(oldVersion)) {
    throw new Error("desktop/package.json 的 version 必须是 x.y.z");
  }
  fs.writeFileSync(packagePath, replaceOnce(packageText, oldVersion, version, "desktop/package.json").text);

  const lockPath = path.join(projectRoot, "desktop/package-lock.json");
  const lockText = fs.readFileSync(lockPath, "utf8");
  const first = replaceOnce(lockText, oldVersion, version, "desktop/package-lock.json");
  if (first.index > 120) {
    throw new Error("desktop/package-lock.json 的根版本不在文件开头");
  }
  const second = replaceOnce(first.text, oldVersion, version, "desktop/package-lock.json 的 packages 版本");
  if (second.index > 800) {
    throw new Error("desktop/package-lock.json 的 packages 版本不在文件开头");
  }
  fs.writeFileSync(lockPath, second.text);

  const constantsPath = path.join(projectRoot, "desktop/lib/constants.js");
  const constants = fs.readFileSync(constantsPath, "utf8");
  const declared = readDeclaredVersion(constants, "APP_VERSION", "desktop/lib/constants.js");
  if (declared !== oldVersion) {
    throw new Error("desktop/lib/constants.js 的版本和 package.json 不一致");
  }
  const needle = `const APP_VERSION = "${oldVersion}";`;
  fs.writeFileSync(constantsPath, constants.replace(needle, `const APP_VERSION = "${version}";`));
}

function updateMiniprogram(projectRoot, version) {
  const copyPath = path.join(projectRoot, "miniprogram/utils/copy.js");
  const text = fs.readFileSync(copyPath, "utf8");
  const oldVersion = readDeclaredVersion(text, "VERSION", "miniprogram/utils/copy.js");
  const aboutNeedle = `版本 ${oldVersion}。`;
  if (!text.includes(aboutNeedle)) {
    throw new Error("miniprogram/utils/copy.js 的关于文案没有当前版本");
  }
  const next = text
    .replace(`const VERSION = "${oldVersion}";`, `const VERSION = "${version}";`)
    .replace(aboutNeedle, `版本 ${version}。`);
  fs.writeFileSync(copyPath, next);
}

export function applyClientVersion(projectRoot, { client, version, versionCode, releaseType, desktopTarget }) {
  const clientInfo = CLIENTS[client];
  if (!clientInfo) {
    throw new Error("客户端只能是 android、desktop 或 miniprogram");
  }
  if (!/^\d+\.\d+\.\d+$/.test(version)) {
    throw new Error("版本必须为 x.y.z");
  }
  const typeLabel = TYPE_LABELS[releaseType];
  if (!typeLabel) {
    throw new Error("更新类型只能是 major、minor 或 patch");
  }

  const extraLines = [];
  if (client === "android") {
    if (!Number.isInteger(versionCode) || versionCode < 1) {
      throw new Error("VERSION_CODE 无效");
    }
    updateAndroid(projectRoot, version, versionCode);
    extraLines.push(`- versionCode：${versionCode}`);
  } else if (versionCode != null) {
    throw new Error("只有 Android 使用 versionCode");
  } else if (client === "desktop") {
    // CNB 的桌面流水线只打 Windows，GitHub 显式传入本次需要的平台。
    const platforms = { windows: "Windows x64", macos: "macOS ARM64", both: "Windows x64、macOS ARM64" };
    if (desktopTarget != null && !Object.hasOwn(platforms, desktopTarget)) {
      throw new Error("桌面平台只能是 both、windows 或 macos");
    }
    updateDesktop(projectRoot, version);
    extraLines.push("- 安装包：" + (desktopTarget == null ? "Windows" : platforms[desktopTarget]));
  } else {
    updateMiniprogram(projectRoot, version);
    extraLines.push("- 安装包：微信小程序源码压缩包");
  }

  writeChangelog(projectRoot, clientInfo.heading, version, typeLabel, extraLines);
  const plan = {
    client,
    version,
    versionCode: client === "android" ? String(versionCode) : "",
    tag: `${client}-v${version}`,
    title: clientInfo.title(version),
  };
  fs.writeFileSync(path.join(projectRoot, "release-plan.json"), `${JSON.stringify(plan)}\n`);
  return plan;
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isMain) {
  const [client, version, releaseType, codeText] = process.argv.slice(2);
  if (!client || !version || !releaseType) {
    console.error("用法: node scripts/apply-client-version.mjs <android|desktop|miniprogram> 0.1.1 patch [versionCode]");
    process.exit(1);
  }
  try {
    const versionCode = codeText == null ? undefined : Number(codeText);
    const plan = applyClientVersion(rootDefault, {
      client, version, versionCode, releaseType, desktopTarget: process.env.DESKTOP_TARGET,
    });
    console.log(`已写入 ${plan.title}，标签 ${plan.tag}`);
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  }
}
