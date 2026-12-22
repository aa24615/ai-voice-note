#!/bin/sh

# 发版版本计算失败时，流水线不应继续签名和打包。
set -eu

SCRIPT_DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
CALCULATOR="$SCRIPT_DIR/next-version.sh"

assert_version() {
    CURRENT="$1"
    TYPE="$2"
    EXPECTED="$3"
    ACTUAL=$(sh "$CALCULATOR" "$CURRENT" "$TYPE")
    if [ "$ACTUAL" != "$EXPECTED" ]; then
        echo "FAIL: $CURRENT + $TYPE，期望 $EXPECTED，实际 $ACTUAL" >&2
        exit 1
    fi
    echo "PASS: $CURRENT + $TYPE -> $ACTUAL"
}

assert_rejected() {
    if sh "$CALCULATOR" "$1" "$2" >/dev/null 2>&1; then
        echo "FAIL: 非法参数未被拒绝: $1 / $2" >&2
        exit 1
    fi
    echo "PASS: 已拒绝非法参数 $1 / $2"
}

assert_version "1.0.0" "major" "2.0.0"
assert_version "1.0.0" "minor" "1.1.0"
assert_version "1.0.0" "patch" "1.0.1"
assert_version "12.34.56" "major" "13.0.0"
assert_version "12.34.56" "minor" "12.35.0"
assert_version "12.34.56" "patch" "12.34.57"
assert_version "0.1.0" "patch" "0.1.1"
assert_rejected "1.0" "patch"
assert_rejected "1.0.0" "unknown"

echo "版本递增测试全部通过"
