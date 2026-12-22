#!/bin/sh

# 本机打正式 Android 包。成功后 patch 和 versionCode 各加 1；失败则恢复版本文件。
set -eu

SCRIPT_DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
ROOT=$(CDPATH= cd -- "$SCRIPT_DIR/.." && pwd)
cd "$ROOT"

VERSION_FILE="$ROOT/android/version.properties"
SIGNING_PROPERTIES="$ROOT/android/signing/keystore.properties"
CURRENT_VERSION=$(sed -n 's/^VERSION_NAME=//p' "$VERSION_FILE")
CURRENT_CODE=$(sed -n 's/^VERSION_CODE=//p' "$VERSION_FILE")

case "$CURRENT_CODE" in
    ''|*[!0-9]*)
        echo "ERROR: VERSION_CODE 无效: $CURRENT_CODE" >&2
        exit 1
        ;;
esac

if [ ! -f "$SIGNING_PROPERTIES" ]; then
    echo "ERROR: 缺少 $SIGNING_PROPERTIES" >&2
    exit 1
fi

STORE_FILE=$(sed -n 's/^storeFile=//p' "$SIGNING_PROPERTIES")
if [ -z "$STORE_FILE" ] || [ ! -f "$ROOT/android/$STORE_FILE" ]; then
    echo "ERROR: 缺少发布证书 $STORE_FILE" >&2
    exit 1
fi

for key in storeFile storePassword keyAlias keyPassword; do
    grep -Eq "^${key}=.+" "$SIGNING_PROPERTIES" || {
        echo "ERROR: keystore.properties 缺少非空字段 ${key}" >&2
        exit 1
    }
done

PLANNED=$(sh "$ROOT/scripts/next-version.sh" "$CURRENT_VERSION" patch)
NEXT_CODE=$((CURRENT_CODE + 1))

BACKUP=$(mktemp -d)
cp "$VERSION_FILE" "$BACKUP/version.properties"
cp "$ROOT/CHANGELOG.md" "$BACKUP/CHANGELOG.md"
PACKAGE_CREATED=0

cleanup() {
    if [ "$PACKAGE_CREATED" -eq 0 ]; then
        cp "$BACKUP/version.properties" "$VERSION_FILE"
        cp "$BACKUP/CHANGELOG.md" "$ROOT/CHANGELOG.md"
        rm -f "$ROOT/release-notes.md" "$ROOT/release-plan.json"
    fi
    rm -rf "$BACKUP"
}
trap cleanup EXIT
trap 'exit 1' HUP INT TERM

node "$ROOT/scripts/apply-client-version.mjs" android "$PLANNED" patch "$NEXT_CODE"

cd "$ROOT/android"
chmod +x ./gradlew
./gradlew testDebugUnitTest assembleRelease --no-daemon

SOURCE_APK="$ROOT/android/app/build/outputs/apk/release/app-release.apk"
if [ ! -f "$SOURCE_APK" ]; then
    echo "ERROR: 没有生成 $SOURCE_APK" >&2
    exit 1
fi

SDK_DIR=$(sed -n 's/^sdk.dir=//p' "$ROOT/android/local.properties")
APKSIGNER=$(find "$SDK_DIR/build-tools" -type f -name apksigner | sort | tail -n 1)
if [ -z "$APKSIGNER" ] || ! "$APKSIGNER" verify "$SOURCE_APK"; then
    echo "ERROR: 安装包签名校验失败" >&2
    exit 1
fi

OUTPUT_DIR="$ROOT/android/app/build/outputs/distribution"
mkdir -p "$OUTPUT_DIR"
TARGET_APK="$OUTPUT_DIR/AI声记-v${PLANNED}-${NEXT_CODE}.apk"
cp "$SOURCE_APK" "$TARGET_APK"
PACKAGE_CREATED=1
trap - HUP INT TERM

echo "正式包已生成: $TARGET_APK"
