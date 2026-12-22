#!/usr/bin/env bash
# 在独立、干净的发布任务中运行，构建机写入的临时配置不参与提交。
set -euo pipefail
cd "$(dirname "$0")/.."
[[ "$GITHUB_REF" == refs/heads/main && "$(git rev-parse HEAD)" == "$GITHUB_SHA" ]] || exit 1
: "${GH_TOKEN:?缺少 GitHub 发布令牌}"

case "$CLIENT" in
  android)
    files=(android/version.properties)
    assets=("dist/AI声记-v${VERSION}-${VERSION_CODE}.apk")
    ;;
  desktop)
    files=(desktop/package.json desktop/package-lock.json desktop/lib/constants.js)
    export DESKTOP_TARGET="${DESKTOP_TARGET:-both}"
    win="dist/AI声记-desktop-${VERSION}-win-x64.exe"
    mac="dist/AI声记-desktop-${VERSION}-mac-arm64.dmg"
    case "$DESKTOP_TARGET" in
      both) assets=("$win" "$mac") ;;
      windows) assets=("$win") ;;
      macos) assets=("$mac") ;;
      *) echo "未知桌面平台" >&2; exit 1 ;;
    esac
    ;;
  miniprogram)
    files=(miniprogram/utils/copy.js)
    assets=("dist/AI声记-miniprogram-v${VERSION}.zip")
    ;;
  *) echo "未知客户端" >&2; exit 1 ;;
esac

for file in "${assets[@]}" LICENSE; do
  if [[ ! -s "$file" ]]; then
    echo "缺少发布附件 $file" >&2
    exit 1
  fi
done

node scripts/apply-client-version.mjs "$CLIENT" "$VERSION" "$RELEASE_TYPE" ${VERSION_CODE:+"$VERSION_CODE"}
tag=$(node -p 'require("./release-plan.json").tag')
title=$(node -p 'require("./release-plan.json").title')
git add -- "${files[@]}" CHANGELOG.md
git fetch origin --tags --no-recurse-submodules

if git show-ref --verify --quiet "refs/tags/$tag"; then
  # 标签已推送但附件上传中断时，允许 GitHub 重跑同一次发布任务。
  if [[ "$(git rev-parse "$tag^")" != "$GITHUB_SHA" ]] || ! git diff --cached --quiet "$tag"; then
    echo "标签 $tag 已存在且与本次发版不符" >&2
    exit 1
  fi
else
  git -c user.name='github-actions[bot]' -c user.email='41898282+github-actions[bot]@users.noreply.github.com' \
    commit -m "chore: release $CLIENT v$VERSION"
  git tag "$tag"
  # main 前进时整次推送失败，避免把旧构建挂到新代码上。
  git push --atomic origin HEAD:refs/heads/main "refs/tags/$tag"
fi

if draft=$(gh release view "$tag" --json isDraft --jq .isDraft); then
  if [[ "$draft" != true ]]; then
    echo "$tag 已发布，不覆盖现有附件"
    exit 0
  fi
else
  gh release create "$tag" --verify-tag --draft --title "$title" --notes-file release-notes.md
fi
gh release upload "$tag" "${assets[@]}" LICENSE --clobber
gh release edit "$tag" --draft=false
