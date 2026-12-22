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
cp scripts/{apply-client-version.mjs,plan-github-release.sh,next-version.sh,publish-github-release.sh} "$tmp/work/scripts/"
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
export CLIENT VERSION VERSION_CODE GITHUB_SHA GITHUB_OUTPUT="$tmp/output"
plan() {
  : > "$GITHUB_OUTPUT"
  bash scripts/plan-github-release.sh
  VERSION=$(sed -n 's/^version=//p' "$GITHUB_OUTPUT")
  VERSION_CODE=$(sed -n 's/^code=//p' "$GITHUB_OUTPUT")
}

# 故意让桌面端版本领先，确认第一版从较高者开始，后续按标签递增。
node scripts/apply-client-version.mjs desktop 9.0.0 patch
git add -- desktop CHANGELOG.md
git -c user.name=test -c user.email=test@example.com commit -qm desktop
git push -q origin main
first=$(git rev-parse HEAD)
baseCode=$(sed -n 's/^VERSION_CODE=//p' android/version.properties)
for scenario in first second miniprogram; do
  if [[ "$scenario" == second ]]; then
    git -c user.name=test -c user.email=test@example.com commit --allow-empty -qm "next push"
    git push -q origin main
  fi
  GITHUB_SHA=$(git rev-parse HEAD)
  CLIENT=all
  if [[ "$scenario" == miniprogram ]]; then CLIENT=miniprogram; fi
  plan
  if [[ "$CLIENT" == all ]]; then
    if [[ "$scenario" == first ]]; then n=1; else n=2; fi
    [[ "$VERSION" == "9.0.$n" && "$VERSION_CODE" == "$((baseCode + n))" ]]
    tag="v$VERSION"
    assets=("dist/AI声记-desktop-$VERSION-mac-arm64.dmg"
            "dist/AI声记-desktop-$VERSION-win-x64.exe"
            "dist/AI声记-android-$VERSION-$VERSION_CODE.apk")
  else
    tag="miniprogram-v$VERSION"
    assets=("dist/AI声记-miniprogram-v$VERSION.zip")
  fi

  for asset in "${assets[@]}"; do echo package > "$asset"; done
  for asset in "${assets[@]}"; do
    : > "$asset"
    if bash scripts/publish-github-release.sh; then exit 1; fi
    [[ "$(git rev-parse HEAD)" == "$GITHUB_SHA" && ! -e "state-$tag" ]]
    echo package > "$asset"
  done

  if FAIL_UPLOAD=yes bash scripts/publish-github-release.sh; then exit 1; fi
  [[ "$(cat "state-$tag")" == true ]]
  published=$(git rev-parse "$tag")
  [[ "$(git --git-dir="$tmp/remote.git" rev-parse main)" == "$GITHUB_SHA" ]]
  [[ "$(git --git-dir="$tmp/remote.git" rev-parse "$tag")" == "$published" ]]
  [[ "$(git rev-parse "$tag^")" == "$GITHUB_SHA" ]]
  if [[ "$CLIENT" == all ]]; then
    grep -Fxq "VERSION_NAME=$VERSION" android/version.properties
    grep -Fxq "VERSION_CODE=$VERSION_CODE" android/version.properties
    [[ "$(node -p 'require("./desktop/package.json").version')" == "$VERSION" ]]
    [[ "$(node -p 'require("./desktop/package-lock.json").packages[""].version')" == "$VERSION" ]]
    grep -Fq "APP_VERSION = \"$VERSION\"" desktop/lib/constants.js
    git diff --exit-code "$GITHUB_SHA" "$tag" -- miniprogram
  fi
  git checkout -q -B main "$GITHUB_SHA"
  plan
  bash scripts/publish-github-release.sh
  [[ "$(cat "state-$tag")" == false && "$(git rev-parse "$tag")" == "$published" ]]
  [[ "$(cat "assets-$tag")" == "release upload $tag ${assets[*]} LICENSE --clobber" ]]
  git restore --staged --worktree .
  echo "PASS: $scenario 附件齐全、统一版本、草稿重试、main 未改动"
done

CLIENT=all
GITHUB_SHA=$first
git checkout -q --detach "$first"
plan
[[ "$VERSION" == 9.0.1 && "$VERSION_CODE" == "$((baseCode + 1))" ]]
FAIL_UPLOAD=yes bash scripts/publish-github-release.sh
echo "PASS: 重跑已发布的源码不新增版本"
