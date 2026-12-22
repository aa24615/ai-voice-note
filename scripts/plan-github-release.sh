#!/usr/bin/env bash
# 从完整检出的发布标签计算版本。标签提交的父提交就是本次推送的源码。
set -euo pipefail
cd "$(dirname "$0")/.."
[[ "$GITHUB_REF" == refs/heads/main && "$(git rev-parse HEAD)" == "$GITHUB_SHA" ]]
if [[ -n "$(git ls-files 'android/signing/*.jks' 'android/signing/*.keystore' 'android/signing/keystore.properties')" ]]; then
  echo "不能发布包含 Android 签名材料的源码" >&2
  exit 1
fi

code=""
case "$CLIENT" in
  all)
    prefix=v
    desktop=$(node -p 'require("./desktop/package.json").version')
    android=$(sed -n 's/^VERSION_NAME=//p' android/version.properties)
    base=$(printf '%s\n' "$desktop" "$android" | sort -V | tail -1)
    code=$(sed -n 's/^VERSION_CODE=//p' android/version.properties)
    [[ "$code" =~ ^[0-9]+$ ]]
    ;;
  miniprogram)
    prefix=miniprogram-v
    base=$(sed -n 's/^const VERSION = "\([0-9.]*\)";/\1/p' miniprogram/utils/copy.js)
    ;;
  *) echo "未知发布类型" >&2; exit 1 ;;
esac

latest=""
existing=""
while read -r tag parent; do
  [[ "$tag" =~ ^${prefix}[0-9]+\.[0-9]+\.[0-9]+$ ]] || continue
  if [[ -z "$latest" ]]; then latest=$tag; fi
  if [[ "$parent" == "$GITHUB_SHA" ]]; then
    existing=$tag
    break
  fi
done < <(git for-each-ref --sort=-version:refname --format='%(refname:strip=2) %(parent)' "refs/tags/$prefix*")

if [[ -n "$existing" ]]; then
  version=${existing#"$prefix"}
  if [[ "$CLIENT" == all ]]; then
    code=$(git show "$existing:android/version.properties" | sed -n 's/^VERSION_CODE=//p')
  fi
else
  if [[ -n "$latest" ]]; then
    base=$(printf '%s\n' "$base" "${latest#"$prefix"}" | sort -V | tail -1)
    if [[ "$CLIENT" == all ]]; then
      previous=$(git show "$latest:android/version.properties" | sed -n 's/^VERSION_CODE=//p')
      [[ "$previous" =~ ^[0-9]+$ ]]
      if (( previous > code )); then code=$previous; fi
    fi
  fi
  version=$(sh scripts/next-version.sh "$base" "$RELEASE_TYPE")
  if [[ "$CLIENT" == all ]]; then code=$((code + 1)); fi
fi

if [[ "$CLIENT" == all ]]; then
  [[ "$code" =~ ^[0-9]+$ ]]
  (( code > 0 && code <= 2100000000 ))
fi
printf 'version=%s\ncode=%s\n' "$version" "$code" >> "$GITHUB_OUTPUT"
echo "本次发布 $prefix$version"
