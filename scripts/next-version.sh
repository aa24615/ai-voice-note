#!/bin/sh

# 根据 x.y.z 和发版类型计算下一个版本。
set -eu

CURRENT_VERSION="${1:-}"
RELEASE_TYPE="${2:-}"

if ! echo "$CURRENT_VERSION" | grep -Eq '^[0-9]+\.[0-9]+\.[0-9]+$'; then
    echo "ERROR: 当前版本必须为 x.y.z，实际为: $CURRENT_VERSION" >&2
    exit 1
fi

OLD_IFS="$IFS"
IFS='.'
set -- $CURRENT_VERSION
IFS="$OLD_IFS"
MAJOR="$1"
MINOR="$2"
PATCH="$3"

case "$RELEASE_TYPE" in
    major)
        MAJOR=$((MAJOR + 1))
        MINOR=0
        PATCH=0
        ;;
    minor)
        MINOR=$((MINOR + 1))
        PATCH=0
        ;;
    patch)
        PATCH=$((PATCH + 1))
        ;;
    *)
        echo "ERROR: 更新类型只能是 major、minor 或 patch，实际为: $RELEASE_TYPE" >&2
        exit 1
        ;;
esac

printf '%s.%s.%s\n' "$MAJOR" "$MINOR" "$PATCH"
