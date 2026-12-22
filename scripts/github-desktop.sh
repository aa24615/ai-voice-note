#!/usr/bin/env bash
# 使用上游任务为三端统一分配的版本。
set -euo pipefail
cd "$(dirname "$0")/.."
node scripts/apply-client-version.mjs all "$VERSION" "$RELEASE_TYPE" "$VERSION_CODE"
if [[ -n "${OFFICIAL_SERVER:-}" ]]; then
  node scripts/set-official-server.mjs "$OFFICIAL_SERVER" desktop
fi

cp LICENSE desktop/LICENSE
mkdir -p dist
cd desktop
version=$(node -p 'require("./package.json").version')
case "$RUNNER_OS" in
  Windows)
    npm run dist:win -- --x64 --publish never
    file="dist/AI声记-desktop-$version-win-x64.exe"
    native="dist/win-unpacked/resources/app/node_modules/sherpa-onnx-win-x64/sherpa-onnx.node"
    [[ "$(head -c 2 "$file")" == MZ ]] || { echo "无效的 Windows 安装包" >&2; exit 1; }
    node test/verify-win-icons.cjs "$file"
    ;;
  macOS)
    npm run dist:mac -- --arm64 --publish never
    file="dist/AI声记-desktop-$version-mac-arm64.dmg"
    native="dist/mac-arm64/AI声记.app/Contents/Resources/app/node_modules/sherpa-onnx-darwin-arm64/sherpa-onnx.node"
    hdiutil verify "$file"
    ;;
  *) echo "不支持的构建平台 $RUNNER_OS" >&2; exit 1 ;;
esac
[[ -s "$native" ]] || { echo "缺少本平台语音库 $native" >&2; exit 1; }
cp "$file" ../dist/
