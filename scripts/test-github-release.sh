#!/usr/bin/env bash
# 使用临时 Git 远程仓库和模拟的 gh，绝不访问实际远端或读取签名文件。
set -euo pipefail
cd "$(dirname "$0")/.."
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
export GH_TOKEN=mock GITHUB_REF=refs/heads/main RELEASE_TYPE=patch
export PATH="$tmp:$PATH"
cat > "$tmp/gh" <<'MOCK'
#!/usr/bin/env bash
set -eu
[[ "$1" == release ]] || exit 1
case "$2" in
  view) cat "state-$3" 2>/dev/null ;;
  create)
    git rev-parse --verify "refs/tags/$3" >/dev/null
    [[ "$*" == *--draft* && -s release-notes.md ]] || exit 1
    echo true > "state-$3" ;;
  upload)
    [[ "$(cat "state-$3")" == true && "$*" == *LICENSE* ]] || exit 1
    [[ "${FAIL_UPLOAD:-}" != yes ]] || exit 1
    echo "$*" > "assets-$3" ;;
  edit)
    [[ -s "assets-$3" && "$4" == --draft=false ]] || exit 1
    echo false > "state-$3" ;;
  *) exit 1 ;;
esac
MOCK
chmod +x "$tmp/gh"
git init -q --bare -b main "$tmp/remote.git"
git init -q -b main "$tmp/work"
mkdir -p "$tmp/work"/{android,desktop/lib,miniprogram/utils,scripts,dist}
cp scripts/{apply-client-version.mjs,prepare-client-release.sh,next-version.sh,publish-github-release.sh} "$tmp/work/scripts/"
cp LICENSE CHANGELOG.md "$tmp/work/"
cp android/version.properties "$tmp/work/android/"
cp desktop/{package.json,package-lock.json} "$tmp/work/desktop/"
cp desktop/lib/constants.js "$tmp/work/desktop/lib/"
cp miniprogram/utils/copy.js "$tmp/work/miniprogram/utils/"
cd "$tmp/work"
git remote add origin "$tmp/remote.git"
git add .
git -c user.name=test -c user.email=test@example.com commit -qm baseline
git push -q -u origin main
export CLIENT VERSION VERSION_CODE GITHUB_SHA
for scenario in android desktop windows macos miniprogram; do
  CLIENT=$scenario
  export DESKTOP_TARGET=both
  if [[ "$scenario" == windows || "$scenario" == macos ]]; then
    CLIENT=desktop
    DESKTOP_TARGET=$scenario
  fi
  GITHUB_SHA=$(git rev-parse HEAD)
  release_type=patch sh scripts/prepare-client-release.sh "$CLIENT"
  VERSION=$(node -p 'require("./release-plan.json").version')
  VERSION_CODE=$(node -p 'require("./release-plan.json").versionCode')
  tag="$CLIENT-v$VERSION"
  git restore .
  case "$CLIENT" in
    android) echo apk > "dist/AI声记-v$VERSION-$VERSION_CODE.apk" ;;
    desktop)
      exe="dist/AI声记-desktop-$VERSION-win-x64.exe"
      dmg="dist/AI声记-desktop-$VERSION-mac-arm64.dmg"
      case "$DESKTOP_TARGET" in
        both) echo exe > "$exe" ;;
        windows) echo dmg > "$dmg" ;;
        macos) echo exe > "$exe" ;;
      esac
      if bash scripts/publish-github-release.sh; then exit 1; fi
      [[ "$(git rev-parse HEAD)" == "$GITHUB_SHA" ]] || exit 1
      echo exe > "$exe"
      echo dmg > "$dmg" ;;
    miniprogram) echo zip > "dist/AI声记-miniprogram-v$VERSION.zip" ;;
  esac
  if FAIL_UPLOAD=yes bash scripts/publish-github-release.sh; then exit 1; fi
  [[ "$(cat "state-$tag")" == true ]] || exit 1
  published=$(git rev-parse "$tag")
  [[ "$published" == "$(git --git-dir="$tmp/remote.git" rev-parse main)" ]] || exit 1
  [[ "$published" == "$(git --git-dir="$tmp/remote.git" rev-parse "$tag")" ]] || exit 1
  git checkout -q --detach "$GITHUB_SHA"
  bash scripts/publish-github-release.sh
  [[ "$(cat "state-$tag")" == false && "$(git rev-parse "$tag")" == "$published" ]] || exit 1
  case "$scenario" in
    desktop) label="Windows x64、macOS ARM64"; expected="$exe $dmg" ;;
    windows) label="Windows x64"; expected="$exe" ;;
    macos) label="macOS ARM64"; expected="$dmg" ;;
  esac
  if [[ "$CLIENT" == desktop ]]; then
    grep -Fxq -- "- 安装包：$label" release-notes.md
    [[ "$(cat "assets-$tag")" == "release upload $tag $expected LICENSE --clobber" ]] || exit 1
  fi
  git restore --staged --worktree .
  git checkout -q --detach "$published"
  echo "PASS: $scenario 构建附件、原子推送、草稿重试"
done
