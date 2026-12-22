# 打包时写入官方服务器

仓库里的默认地址是占位值 `https://api.example.com`。发布自己的安装包之前，在仓库根目录运行：

```bash
node scripts/set-official-server.mjs https://api.your-domain.example
```

脚本会写入：

- `miniprogram/config/official.js`
- `desktop/official-server.js`
- `android/official.properties`

地址必须以 `http://` 或 `https://` 开头，不能以斜杠结尾，也不能带用户名或密码。可以带路径，例如 `https://example.com/tingji`。

写入后再编译对应的端。用户安装后，设置页的服务器地址默认就是这个值。用户可以改成自己的服务器；「恢复官方地址」回到这次打包写进去的值。

本地开发不必改占位地址，在设置里填：

- 电脑和小程序开发者工具：`http://127.0.0.1:8787`
- Android 模拟器访问电脑：`http://10.0.2.2:8787`
- 真机访问同一局域网里的电脑：`http://电脑局域网IP:8787`

微信真机不能使用 `127.0.0.1` 访问开发电脑。正式版小程序还要把域名配进微信公众平台的 request 合法域名，并使用 HTTPS。

服务端本身不内置这个地址。谁部署 `server/`，谁就拥有那台服务器。

## 公开发布前检查

> **不要将原 CNB 仓库直接镜像到 GitHub。** Android 发布密钥库和密码配置已进入原仓库的 Git 历史。GitHub 仓库从独立的源码快照开始，后续同步也须排除签名文件，不要合并原仓库的提交历史或直接推送原标签。只删除当前分支上的文件或补一条忽略规则，旧提交仍可能包含这些文件。

- [ ] **保护签名材料。** 在受控位置备份原签名密钥和密码。保留 [忽略规则](../.gitignore) 中的签名文件保护，改由受保护的发布任务从密钥存储中注入所需文件。验证正常签名和旧版覆盖升级，避免直接更换应用签名密钥。参阅 [Android 应用签名指南](https://developer.android.com/studio/publish/app-signing?hl=zh-cn)。
- [ ] **核对公开范围。** 可从审查过的干净源码快照创建独立公开仓库。若保留历史，需检查拟公开的分支、标签及其全部历史，并核查源码归档、构建日志和附件。若凭据曾泄露，应按凭据类型处理，不能只依赖[清理 Git 历史](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/removing-sensitive-data-from-a-repository)。
- [ ] **检查源码和安装包。** 解包确认每份交付物附有项目 [LICENSE](../LICENSE) 和适用的第三方声明。桌面端与小程序从子目录打包，根目录的许可证不会自动随包复制。Android 构建会过滤部分 `META-INF/LICENSE` 和 `NOTICE` 文件，需另行核对。详见[开源与使用说明](OPEN_SOURCE.md)。
- [ ] **检查演示数据。** 确认没有真实录音、转写、账号配置、API Key、数据库或内部地址。发布说明应写清用户需要自行配置的外部服务。

## GitHub Actions 发版

### 首次配置

1. 使用已按上方清单检查过的源码建立 GitHub 仓库。保留 `.github/workflows/` 和 `scripts/`，将 `main` 设为默认分支，启用 Actions。**不要把带有 Android 签名材料的旧仓库直接镜像到公开仓库。** 自动生成的源码归档也会包含标签指向的文件。
2. [AI声记 CI](../.github/workflows/ci.yml) 是唯一的 GitHub 工作流。向 `main` 提交 PR 时只做测试和 Android 调试构建。合并或直接推送到 `main` 时自动发布三端，包含只改文档的推送。
3. 请在首次推送前配置以下两个 Android 签名 Secrets。只有发布任务申请 `contents: write`，使用内置 `GITHUB_TOKEN`，仓库规则需允许创建版本标签和 Release。仓库变量 `OFFICIAL_SERVER` 可选，填入的服务器地址会随安装包公开。

### Android 签名

在 **Settings → Secrets and variables → Actions → New repository secret** 添加以下值。Base64 仅用于传输，编码后的内容仍须保密。请使用受信任位置保存的签名材料，不要将原文件或编码结果提交到仓库。

| Secret | 值 |
| --- | --- |
| `ANDROID_KEYSTORE_BASE64` | Android 发布密钥库 `tingji-release.jks` 的单行 Base64 |
| `ANDROID_KEYSTORE_PROPERTIES_BASE64` | UTF-8 编码、LF 换行的 `keystore.properties` 文件的单行 Base64 |

配置文件需要 `storeFile=signing/tingji-release.jks`、`storePassword`、`keyAlias` 和 `keyPassword` 四项。维护原应用时要使用原签名密钥。独立发行的分支应使用自己的签名材料。

已安装并登录 GitHub CLI 时，可在受信任的本机用管道设置 Secrets。将仓库名和目录替换为实际值，不要把输出粘贴到聊天或日志里。

```bash
repo="OWNER/REPO"
signing_dir="/path/to/private/signing"
base64 < "$signing_dir/tingji-release.jks" | tr -d '\r\n' | gh secret set ANDROID_KEYSTORE_BASE64 --repo "$repo"
base64 < "$signing_dir/keystore.properties" | tr -d '\r\n' | gh secret set ANDROID_KEYSTORE_PROPERTIES_BASE64 --repo "$repo"
```

### 三端统一发版

每次推送到 `main` 时，[AI声记 CI](https://github.com/aa24615/ai-voice-note/actions/workflows/ci.yml) 按以下顺序工作。

1. 运行测试，读取桌面端、Android 和最新统一标签的版本，取最高版本增加一个补丁号。Android 的 `versionCode` 单独加 1。例如两个客户端都从 `0.1.0` 开始，首次发布为 `v0.1.1`，下次为 `v0.1.2`。
2. 并行构建三个安装包。桌面端使用各自的原生构建机，暂未配置开发者签名。Android 使用原发布证书，校验签名、版本号和更新编号。
3. 确认三个附件均已生成，创建一个版本标签，将下列三个安装包及 `LICENSE` 上传到同一份草稿。上传成功后才会公开到 [Releases](https://github.com/aa24615/ai-voice-note/releases)。

| 平台 | v0.1.1 示例 |
| --- | --- |
| macOS ARM64 | `AI声记-desktop-0.1.1-mac-arm64.dmg` |
| Windows x64 | `AI声记-desktop-0.1.1-win-x64.exe` |
| Android | `AI声记-android-0.1.1-2.apk` |

同一次推送包含多个提交也只发布一次。连续推送排队构建。标签指向以本次推送为父提交的版本快照，包含统一后的版本文件和更新说明。流水线只推送标签，避免回写 `main` 干扰后续提交。查找已发布版本请查看对应标签。

微信小程序保留手动发布。在同一工作流选择 **Run workflow**，分支选 `main`，`client` 选 `miniprogram`，生成独立的 `miniprogram-v*` 和源码 ZIP。它不占用三端版本号。

### 失败重试

- 任一构建失败或缺少附件时不会发布。修复签名或环境问题后在原运行记录选择 **Re-run failed jobs**。
- 若已推送标签但上传中断，重跑会检查标签的父提交及版本文件，只续传该版本草稿。重新执行同一份源码会复用原版本，已公开附件不会被覆盖。
- CNB 仍使用独立客户端版本和标签。不要将含私有签名材料的 CNB 版本历史或标签推送到公开仓库。

本地可运行 `bash scripts/test-github-release.sh` 验证统一版本、缺失附件及重试行为。测试使用临时仓库和模拟的 GitHub CLI。

## CNB 发版

三个客户端在 `main` 分支页面分开打包。按钮在 `.cnb/web_trigger.yml`，流水线在 `.cnb.yml`。每条流水线只递增自己的版本，打自己的标签，并上传自己的 Release。Android 的签名和产物命名与 StuCRM 相同。

| 按钮 | 版本文件 | 标签 | 产物 |
| --- | --- | --- | --- |
| 打包 Android | `android/version.properties` | `android-v*` | `AI声记-v{版本}-{versionCode}.apk` |
| 打包桌面端 | `desktop/package.json` 和 `desktop/lib/constants.js` | `desktop-v*` | `AI声记-desktop-{版本}-win-x64.exe` |
| 打包小程序 | `miniprogram/utils/copy.js` | `miniprogram-v*` | `AI声记-miniprogram-v{版本}.zip` |

已有该端标签时，仓库里的版本必须等于最新标签，然后按按钮上的更新类型递增。Android 还会把 `VERSION_CODE` 加 1。一条流水线不会改另外两端的版本。

发版页可以填写官方服务器地址。填写后只写进这一次的这个客户端，不提交进仓库，因此仓库里的占位地址仍是 `https://api.example.com`。

本机打 Android 正式包（成功后 patch 和 `VERSION_CODE` 各加 1，失败会恢复版本文件）：

```bash
sh scripts/build-android-release.sh
```

产物在 `android/app/build/outputs/distribution/`。不要把这次本地改动的版本文件提交上去；远程版本只由对应的发版流水线提交。

桌面端流水线在 CNB 的 Linux 构建机上打 Windows 安装包。`onnxruntime-node` 的安装包里已经带有 Windows 二进制，转写子进程在用户电脑上的 Node.js 里加载它。macOS 的 dmg 只能在 Mac 上执行 `npm run dist:mac`，因为 electron-builder 不在 Linux 上打 macOS 安装包。

小程序压缩包排除了 `test/` 和 Markdown。用微信开发者工具导入解压后的目录。正式发布到微信还要换成真实 AppID，并配置 HTTPS 合法域名。
