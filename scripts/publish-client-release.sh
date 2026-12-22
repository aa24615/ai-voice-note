#!/bin/sh

# 打包成功后提交该客户端的新版本、推送标签。随后流水线用这个标签创建 Release 并上传安装包。
set -eu

SCRIPT_DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
ROOT=$(CDPATH= cd -- "$SCRIPT_DIR/.." && pwd)
cd "$ROOT"

PLAN="$ROOT/release-plan.json"
test -f "$PLAN"

CLIENT=$(sed -n 's/.*"client":"\([^"]*\)".*/\1/p' "$PLAN")
VERSION=$(sed -n 's/.*"version":"\([^"]*\)".*/\1/p' "$PLAN")
TAG=$(sed -n 's/.*"tag":"\([^"]*\)".*/\1/p' "$PLAN")
test -n "$CLIENT"
test -n "$VERSION"
test -n "$TAG"
test -n "${CNB_TOKEN:-}"
test -n "${CNB_REPO_SLUG_LOWERCASE:-}"

git config --global --add safe.directory "$ROOT"
git config user.name "cnb"
git config user.email "cnb@cnb.cool"

case "$CLIENT" in
    android)
        git add android/version.properties CHANGELOG.md
        ;;
    desktop)
        git add desktop/package.json desktop/package-lock.json desktop/lib/constants.js CHANGELOG.md
        ;;
    miniprogram)
        git add miniprogram/utils/copy.js CHANGELOG.md
        ;;
    *)
        echo "ERROR: 未知客户端 $CLIENT" >&2
        exit 1
        ;;
esac

if git diff --cached --quiet; then
    echo "ERROR: 没有需要提交的版本文件" >&2
    exit 1
fi

git commit -m "chore: release ${CLIENT} v${VERSION}"

# 发版页填写的官方地址只存在工作区，不能挡住版本提交的变基。
git stash push --quiet -- android/official.properties desktop/official-server.js miniprogram/config/official.js || true

REMOTE="https://cnb:${CNB_TOKEN}@cnb.cool/${CNB_REPO_SLUG_LOWERCASE}.git"
BRANCH="${CNB_BRANCH:-main}"
git fetch "$REMOTE" "$BRANCH"
UPSTREAM=$(git rev-parse FETCH_HEAD)
if ! git merge-base --is-ancestor "$UPSTREAM" HEAD; then
    git rebase "$UPSTREAM"
fi

git tag "$TAG"
git push "$REMOTE" "HEAD:refs/heads/${BRANCH}"
git push "$REMOTE" "refs/tags/${TAG}"
git ls-remote --exit-code "$REMOTE" "refs/tags/${TAG}" >/dev/null
echo "已推送标签 ${TAG}，接下来创建 Release 并上传安装包"
echo "https://cnb.cool/${CNB_REPO_SLUG_LOWERCASE}/-/releases"
