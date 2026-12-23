# AI声记桌面端

macOS 和 Windows 共用 Electron 客户端。无需登录或搭建服务端即可录音、导入和本机转写。点击「生成总结」才会把转写文字和提示词发给你选择的 OpenAI 兼容接口或 Agent。需要跨设备同步加密配置时，可以[自建服务端](../server/README.md)。 [了解数据流向](../docs/PRIVACY.md)

## 导入录音

点右上角「导入录音」、按 ⌘O / Ctrl+O 或把文件拖到主窗口。支持 MP3、WAV、M4A、AAC、FLAC、OGG、Opus、WebM，每次一条，最长 60 分钟，最大 256 MiB。部分编码可能无法解码，可先转为标准 PCM WAV。导入和录音不能同时进行。

导入时在本机转换为 16 kHz 单声道 WAV，按文件名创建笔记，清除列表筛选并开始转写。删除笔记只删除应用内副本。运行 `env -u ELECTRON_RUN_AS_NODE ./node_modules/.bin/electron test/import-smoke.cjs` 可测试真实解码和模拟转写。

## 多个 AI 接口

打开「设置 → 智能总结」，从列表选择「编辑」或点「新增接口」。每条接口填写一次地址、API Key 和温度，点「添加模型」可继续填写模型 ID。接口和模型分别支持「设为默认」，每条接口中带 ✓ 的是默认模型。旧配置里的单个模型会保留。编辑完成后点「保存接口」。提示词单独保存。

在录音详情的「本次总结」里可以临时选择「接口名 · 模型名」，不会更改默认项。分段和合并使用同一套配置，失败后不会自动转发给其他服务。提示词由所有接口共用。登录后，所有接口和密钥随配置一起加密同步。

## 环境

需要 Node.js 24。在仓库的 `desktop` 目录安装依赖：

```bash
cd desktop
npm install
```

## 开发运行

```bash
npm start
```

窗口标题是「AI声记」。普通转写从终端启动时可以找到本机的 `node`。首次普通转写会从 Hugging Face 下载默认模型 `Xenova/whisper-small`，缓存到应用数据目录的 `models/`。下载失败时录音仍会保留，可以稍后点「重新转写」，也可以直接在文字框里修改或粘贴。

## 多人对话

进入「设置 → 语音转写 → 多人对话」，选择组合、下载源和人数，点「下载并启用」。已有录音在详情中点「重新转写」，先保存一份需要保留的旧文本。新录音会自动应用选择。切回普通转写后已下载的模型仍保留。

推荐从 104 MiB 的中文组合开始。它使用 Zipformer Small 识别文字，使用 pyannote 和 ERes2Net 区分发言人。轻量中文改用 CAM++，约 93 MiB。另有两款 Paraformer、较大的 Zipformer 和多语种 SenseVoice。清单 [dialogue.json](lib/dialogue-data/dialogue.json) 也供 Android 打包使用。选「魔搭 + GitHub」时，转写、词表和语音分段来自魔搭，说话人特征模型来自 GitHub。其余选项可全用 Hugging Face，或仅从 GitHub 下载说话人特征模型。

模型按 SHA-256 复用，保存在 `models/dialogue/`。下载安装时核对文件大小和摘要，完整后在本机 `dialogue.json` 记录选择。识别用 Electron 自带运行时的独立子进程。分段按人转写，输出如 `[00:07] B：下午三点开会`。标签只在当前录音内有效，重叠发言、短句或相似声音可能分错。人数可选自动或 2 至 10 人，原文可以直接编辑。生成总结时会将编辑后的文字发给所选总结服务。

`Ctrl+R`（macOS 为 `Cmd+R`）开始或停止录音，不再刷新页面。

麦克风权限由系统询问。macOS 需要在「系统设置 → 隐私与安全性 → 麦克风」里允许AI声记。打包后的用途说明是：「AI声记需要使用麦克风录制你的语音，录音只保存在本机。」

不想下载模型时，可以用固定转写启动：

```bash
TINGJI_STT_MOCK=1 npm start
```

这时转写结果固定为「这是一段测试转写。」

## 窗口与操作

- 左下角的「设置」或 `⌘,`（Windows 为 `Ctrl+,`）打开独立设置窗口。再次打开会聚焦已有窗口。调整语音模型时单独点「保存模型」，只写入本机。
- 主窗口右上角「录音目录」直接打开文件夹。「设置 → 录音与存储」显示实际目录并可复制路径。「录音详情 → 文件信息」显示单个 WAV 的路径、大小和格式，可在访达或文件资源管理器中定位。请保留原文件名和目录。
- `⌘F` 或 `Ctrl+F` 聚焦搜索框。默认搜名称，切换为「全文」可同时搜索名称、日期、备注、转写和总结。时间菜单支持今天、昨天、近 7 天、近 30 天、本月或自定义起止日期。日期和关键词可同时使用，点「重置」恢复全部录音。
- 录音时可暂停和继续，暂停期间的声音不写入文件。最小化、切换应用或熄屏后仍可录音。程序会请求阻止自动休眠，请避免合盖、手动睡眠或退出应用。
- 录音持续写入本机，每小时约 115 MB，不设总时长上限。每 30 分钟自动换一个文件，停止后逐段保存和转写，每段独立显示在录音列表。进程意外退出后，重新启动会尝试恢复已写入的音频。
- 回听时可拖动波形定位，点倍速按钮循环切换 1、1.25、1.5、2 和 0.75 倍速。
- 切换录音会在窗口中保留未保存的原文。`⌘S` 或 `Ctrl+S` 保存当前转写。点「生成总结」会先保存当前编辑，再按接口设置发送文字。

## 数据放在哪里

全新安装时的应用数据目录如下。升级时如果已存在旧版「听记」目录，会继续使用原目录，录音、笔记、模型和设置无需搬迁。

- macOS：`~/Library/Application Support/AI声记`
- Windows：`%APPDATA%\AI声记`

其中 `recordings/` 是 16000 Hz 单声道 WAV，`notes.json` 是笔记，`profiles/` 按用户名保存解密后的接口配置，`models/` 是语音模型缓存。笔记不上传。

## 服务器地址

不要手改 `official-server.js`。发布前在仓库根目录写入官方地址：

```bash
node scripts/set-official-server.mjs https://your-server.example
```

设置里把地址留空，或点「恢复官方地址」，会回到这次打包写进去的地址。本机开发可以填 `http://127.0.0.1:8787`。如果地址是 `http` 且主机不是 `localhost`、`127.0.0.1` 或 `10.0.2.2`，设置页会提示密码可能被窃听，但仍然允许保存。

## 测试

```bash
npm test
```

测试使用本机临时目录和本地假 HTTP，不访问 OpenAI，也不下载 Whisper 模型。`TINGJI_STT_MOCK=1` 时转写直接返回「这是一段测试转写。」

## 打包

`electron-builder` 的 `appId` 是 `app.tingji`，产品名是「AI声记」，可执行文件名是 `AI声记`。同时配置了 macOS dmg 和 Windows NSIS。安装包不使用 asar，以便转写子进程能读取语音库。

```bash
npm run dist:mac
npm run dist:win
npm run dist
```

`npm run dist` 只打当前系统对应的安装包。配置里把 macOS 签名设成 `identity: null`，这样没有 Apple 证书也能打出 dmg。正式分发需要自己的 Developer ID，去掉这项后再签名。未签名的应用会被 Gatekeeper 拦截，可以在 Finder 里按住 Control 点按应用图标，选择「打开」。Windows 安装包同样没有签名证书。macOS 和 Windows 共用声波气泡图标，源图为 `renderer/mark.svg`。macOS 使用 `build/tingji.icns`。Windows 应用、主窗口、设置窗口、安装程序和卸载程序共用 `renderer/tingji.ico`，桌面和开始菜单快捷方式使用应用 EXE 中的图标。

安装包文件名：

- `dist/AI声记-desktop-0.1.0-mac-arm64.dmg`
- `dist/AI声记-desktop-0.1.0-win-x64.exe`
- 未打包目录里的可执行文件是 `AI声记`（macOS）和 `AI声记.exe`（Windows）

每次推送到 `main`，[AI声记 CI](https://github.com/aa24615/ai-voice-note/actions/workflows/ci.yml) 会并行构建 macOS ARM64、Windows x64 和 Android，并以相同版本号发布到[同一个 GitHub Release](https://github.com/aa24615/ai-voice-note/releases)。首次推送前请按[打包指南](../docs/PACKAGING.md)配置 Android 签名。

CNB 的「打包桌面端」生成 Windows 安装包。

显示名称是「AI声记」。麦克风用途说明已写进 macOS 应用的 Info.plist。

普通转写依赖 `@huggingface/transformers` 和 `onnxruntime-node`，在系统 Node.js 24 子进程中运行。多人对话依赖 `sherpa-onnx-node` 的平台原生库。请在目标平台安装依赖。如从其他平台交叉打包 Windows x64，请在独立构建目录执行 `npm ci --os=win32 --cpu=x64 --ignore-scripts`，再执行 `npm run dist:win -- --x64`。
