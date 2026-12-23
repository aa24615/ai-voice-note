# AI声记 Android

Kotlin + Jetpack Compose 原生应用。无需登录或搭建服务端即可录音、导入和本机转写。点击「生成总结」时，转写文字和提示词会直接发给所选 OpenAI 兼容接口或 Agent。[自建同步服务](../server/README.md)只管理账号和加密配置。 [了解数据流向](../docs/PRIVACY.md)

## 导入录音

在录音列表底部点「导入录音」，从系统文件选择器选择一条最长 60 分钟的音频。只读取选中的文件，无需麦克风权限。支持的编码取决于系统解码器，建议使用 MP3、M4A 或 PCM WAV。应用会在本机分段解码、转换为 16 kHz 单声道 WAV，按原文件名创建笔记并自动转写。删除笔记不影响原文件。

## 查找录音

在列表顶部输入名称关键词，按录音创建日期选择今天、昨天、近 7 天、近 30 天、本月或自定义日期。起止日期都包含当天，也可以只选一端。点「重置」清除全部条件。

## 多个 AI 接口

打开「设置 → AI 总结接口」，从列表选择「编辑」或点「新增接口」。每条接口填写一次地址、API Key 和温度，点「添加模型」可继续填写模型 ID。接口和模型分别支持「设为默认」，每条接口中带 ✓ 的是默认模型。旧配置里的单个模型会保留。编辑完成后点「保存设置」。

在录音详情的「本次总结」里可以临时选择「接口名 · 模型名」，不会更改默认项。分段和合并使用同一套配置，失败后不会自动转发给其他服务。提示词由所有接口共用。登录后，所有接口和密钥随配置一起加密同步。

## 环境

- JDK 17
- Android SDK，`compileSdk` 35，`minSdk` 26
- 本机 SDK 路径写在 `local.properties` 的 `sdk.dir`。这个文件已被 Git 忽略

```properties
sdk.dir=/Users/your-name/Library/Android/sdk
```

官方服务器地址来自 `official.properties` 的 `official.server.url`，编译进 `BuildConfig.OFFICIAL_SERVER_URL`。第一行标记 `TINGJI_OFFICIAL_SERVER_URL` 和键名不要改。打包前在仓库根目录运行 `node scripts/set-official-server.mjs https://你的服务器`。

## 编译和安装

在 `android/` 目录：

```bash
./gradlew assembleDebug
```

调试包在 `app/build/outputs/apk/debug/app-debug.apk`。安装到已连接的设备：

```bash
adb install -r app/build/outputs/apk/debug/app-debug.apk
```

应用包名是 `app.tingji`。显示版本和 `versionCode` 在 `version.properties`，当前是 `0.1.0`（`VERSION_CODE=1`）。模拟器访问电脑上的AI声记服务时，服务器地址填 `http://10.0.2.2:8787`。真机填电脑的局域网地址。明文 HTTP 已允许；地址不是 `localhost`、`127.0.0.1`、`10.0.2.2` 时，设置页会提示密码可能被窃听。

## 正式包

发布证书在 `signing/`，说明见 `signing/README.md`。仓库页面的「打包 Android」会递增 `version.properties` 并打出签名 APK，不会改桌面端和小程序的版本。本机在仓库根目录执行：

```bash
sh scripts/build-android-release.sh
```

签名包在 `app/build/outputs/distribution/`。调试包仍用上一节的 `assembleDebug`。有发布证书时，调试包也使用这张证书，这样可以覆盖安装正式包并保留数据。

## 录音和模型

录音是 16 kHz、单声道、16-bit WAV，只写在应用私有目录 `filesDir/recordings/<id>.wav`。在应用内开始后，麦克风前台服务负责采集，锁屏、切换应用和返回列表不会主动停止。建议允许通知，便于在通知栏点「停止并保存」。也可以从录音列表点「返回录音」后停止。

录音不设总时长上限，每小时约占 115 MB。每 30 分钟换一个 WAV 文件，麦克风持续采集。停止后各段分别成为笔记并依次转写。分段之间的说话人编号相互独立。录音期间会保持 CPU 唤醒，长时间录音请留意电量和存储空间。来电抢占麦克风、系统强制终止或空间耗尽可能造成静音或中断。重新打开应用会尝试恢复已写入的录音，不会自行重启麦克风。

在「设置 → 语音转写 · 多人对话」选择模型、来源和人数，点「下载并启用」。建议先选中文推荐和自动识别，已知人数时可指定 2 至 10 人。已有录音在详情中点「重新转写」，结果按发言时间显示，例如 `[00:07] B：下午三点开会`。标签只在当前录音内有效，重叠语音可能分错，可手动修改。

多人对话使用 [sherpa-onnx 1.12.40](https://github.com/k2-fsa/sherpa-onnx/releases/tag/v1.12.40) 的 Android AAR，构建时需能访问 GitHub。Gradle 从仓库的 [模型清单](../desktop/lib/dialogue-data/dialogue.json) 打包下载地址和 SHA-256。模型保存在 `filesDir/models/dialogue/`。中文推荐约 104 MiB，轻量中文约 93 MiB。两者都可选魔搭下载转写与分段文件、GitHub 下载说话人特征模型，也可选 Hugging Face。不同组合会复用相同文件，校验失败时保留原设置。区分说话人需要整段载入，长录音超出内存时请切回普通转写。

普通离线转写使用 Maven 依赖 `com.alphacephei:vosk-android:0.3.47`，不在本仓库编译 Vosk 的 C++。中文小模型在第一次普通转写前从下面的地址下载，解压到：

```text
filesDir/models/vosk-model-small-cn-0.22/
```

下载地址：

```text
https://alphacephei.com/vosk/models/vosk-model-small-cn-0.22.zip
```

目录里同时有 `am/final.mdl` 和 `graph/HCLG.fst` 才算就绪。下载失败时录音仍会留下，详情页可以重试下载，也可以先手写转写再生成总结。模型体积大约几十 MB，不要提交进 Git。

## 测试

在 `android/` 目录：

```bash
./gradlew assembleDebug testDebugUnitTest
```

单元测试的工作目录是 `android/`，会读取 `../docs/crypto-test-vectors.json` 和 `../docs/summary-fixtures.json`。测试覆盖加密向量、总结分段、笔记存储、WAV 头，以及用本地小 zip 判断模型是否就绪。测试不会访问外网下载 Vosk 模型。

仓库根目录还要能通过：

```bash
node --test shared/contract.test.js scripts/official-files.test.js
```

## 数据放在哪里

| 内容 | 位置 |
| --- | --- |
| 录音 | `filesDir/recordings/` |
| 笔记 | `filesDir/notes.json` |
| 登录会话 | `filesDir/session.json`，不含密码 |
| 接口配置 | 未登录时为 `filesDir/settings.json`；登录后为 `filesDir/profiles/<用户名>/settings.json` |
| 语音模型 | `filesDir/models/vosk-model-small-cn-0.22/` |

生成总结时，转写文字只发给设置里填写的 OpenAI 兼容接口，不经过AI声记服务器。
