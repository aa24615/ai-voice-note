#!/usr/bin/env bash
# 仅调整 GitHub Linux 构建机上的临时副本。CNB 和本机继续使用原镜像。
set -euo pipefail
cd "$(dirname "$0")/../android"
[[ "${GITHUB_ACTIONS:-}" == true && "$RUNNER_OS" == Linux ]] || exit 1
sed -i.bak 's|mirrors.cloud.tencent.com/gradle/|services.gradle.org/distributions/|' gradle/wrapper/gradle-wrapper.properties
sed -i.bak -e '/maven.aliyun.com/d' -e '/mirrors.cloud.tencent.com/d' settings.gradle.kts
if [[ ! -x "$ANDROID_HOME/build-tools/35.0.0/apksigner" || ! -f "$ANDROID_HOME/platforms/android-35/android.jar" ]]; then
  sdkmanager "platforms;android-35" "build-tools;35.0.0"
fi
mkdir -p app/src/main/assets
cp ../LICENSE app/src/main/assets/LICENSE
./gradlew "$@" --no-daemon
