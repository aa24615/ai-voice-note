"use strict";

// 桌面和开始菜单快捷方式都引用应用 EXE 的首组图标，安装程序有独立的资源表。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { Data, NtExecutable, NtExecutableResource, Resource } = require("resedit");

const iconPath = "renderer/tingji.ico";
const icon = fs.readFileSync(iconPath);
const expected = Data.IconFile.from(icon).icons.map(item => item.data);
const unpacked = "dist/win-unpacked";
assert.ok(icon.equals(fs.readFileSync(path.join(unpacked, "resources/app", iconPath))), "窗口图标未正确打包");

function verify(file) {
  const exe = NtExecutable.from(fs.readFileSync(file), { ignoreCert: true });
  const { entries } = NtExecutableResource.from(exe);
  const [group] = Resource.IconGroupEntry.fromEntries(entries);
  assert.ok(group, `${file} 缺少图标资源`);
  const images = group.getIconItemsFromEntries(entries);
  for (const size of [16, 24, 32, 48, 64, 128, 256]) {
    // Windows 图标目录用 0 表示 256 像素。
    const matchSize = image => (image.width || 256) === size && (image.height || 256) === size;
    const source = expected.find(matchSize);
    const embedded = images.find(matchSize);
    assert.ok(source?.isRaw() && embedded?.isRaw() && Buffer.from(source.bin).equals(Buffer.from(embedded.bin)),
      `${file} 的 ${size}px 图标与 AI声记图标不一致`);
  }
  console.log(`已验证 AI声记图标 ${file}`);
}

verify(path.join(unpacked, "AI声记.exe"));
verify(process.argv[2]);
