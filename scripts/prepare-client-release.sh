#!/bin/sh

# 按客户端计算下一版本并写入版本文件。需要环境变量 release_type。
set -eu

CLIENT="${1:-}"
case "$CLIENT" in
    android|desktop|miniprogram) ;;
    *)
        echo "ERROR: 客户端只能是 android、desktop 或 miniprogram" >&2
        exit 1
        ;;
esac

case "${release_type:-}" in
    major|minor|patch) ;;
    *)
        echo "ERROR: 更新类型只能是 major、minor 或 patch" >&2
        exit 1
        ;;
esac

SCRIPT_DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
ROOT=$(CDPATH= cd -- "$SCRIPT_DIR/.." && pwd)
cd "$ROOT"

git fetch --tags --no-recurse-submodules

case "$CLIENT" in
    android)
        CURRENT_VERSION=$(sed -n 's/^VERSION_NAME=//p' android/version.properties)
        CURRENT_CODE=$(sed -n 's/^VERSION_CODE=//p' android/version.properties)
        case "$CURRENT_CODE" in
            ''|*[!0-9]*)
                echo "ERROR: version.properties 中 VERSION_CODE 无效" >&2
                exit 1
                ;;
        esac
        ;;
    desktop)
        CURRENT_VERSION=$(node -e "process.stdout.write(require('./desktop/package.json').version)")
        ;;
    miniprogram)
        CURRENT_VERSION=$(sed -n 's/^const VERSION = "\([0-9][0-9.]*\)";/\1/p' miniprogram/utils/copy.js)
        ;;
esac

TAG_PREFIX="${CLIENT}-v"
LATEST_VERSION=$(git tag -l "${TAG_PREFIX}[0-9]*" --sort=-v:refname | head -n 1 | sed "s/^${TAG_PREFIX}//")
if [ -n "$LATEST_VERSION" ]; then
    if [ "$CURRENT_VERSION" != "$LATEST_VERSION" ]; then
        echo "ERROR: 当前版本=$CURRENT_VERSION，与最新标签=$LATEST_VERSION 不一致" >&2
        exit 1
    fi
else
    echo "尚无 ${TAG_PREFIX} 标签，以 $CURRENT_VERSION 为基线"
fi

PLANNED_VERSION=$(sh scripts/next-version.sh "$CURRENT_VERSION" "$release_type")
if [ "$CLIENT" = "android" ]; then
    NEXT_CODE=$((CURRENT_CODE + 1))
    node scripts/apply-client-version.mjs android "$PLANNED_VERSION" "$release_type" "$NEXT_CODE"
    echo "Android 版本: $CURRENT_VERSION ($CURRENT_CODE) -> $PLANNED_VERSION ($NEXT_CODE)"
else
    node scripts/apply-client-version.mjs "$CLIENT" "$PLANNED_VERSION" "$release_type"
    echo "$CLIENT 版本: $CURRENT_VERSION -> $PLANNED_VERSION"
fi
