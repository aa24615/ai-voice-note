<p align="center"><a href="README.md">English</a>  ·  <strong>简体中文</strong>  ·  <a href="README.zh-Hant.md">繁體中文</a>  ·  <a href="README.ja.md">日本語</a>  ·  <a href="README.es.md">Español</a></p>

<p align="center">
  <img src="docs/brand.svg" width="100%" alt="AI声记 · AI Voice Note">
</p>

<h1 align="center">让每一句讨论，都转化为行动。</h1>

<p align="center"><a href="https://github.com/aa24615/ai-voice-note/releases/latest"><strong>下载安装包</strong></a>  ·  <a href="server/README.md"><strong>自建服务端</strong></a>  ·  <a href="docs/PRIVACY.md"><strong>数据与隐私</strong></a>  ·  <a href="LICENSE"><strong>MIT 许可</strong></a></p>

**AI声记** 是一款开源的会议录音笔记工具。用 Mac、Windows 或 Android 录音、区分发言人、校对原话，再按需整理出决定、负责人和截止时间。

| 你想怎么用 | 数据去哪里 |
| --- | --- |
| **无需服务端** | 不用注册，也不用填 API Key。下载语音模型后，录音、导入、转写、回听和搜索都在本机完成。 |
| **自建同步服务** | 用 Docker 或 Node.js 部署到自己的服务器。跨设备同步加密后的接口配置、密钥和提示词，录音、转写和总结不上传到同步服务。 |
| **自选 AI / Agent** | 可接入本机模型、内网 Agent 或云端服务，支持多个接口和模型。点击「生成总结」时，客户端把转写文字和提示词直接发给所选接口。 |

> **敏感会议怎么用？** 在桌面端或 Android 用本地模型转写，跳过总结，会议内容就留在本机。需要总结时，选用不会对外转发的本机接口。云端接口会收到文字，微信小程序的语音识别由微信处理。

![AI声记桌面端显示春季书展筹备会的录音波形、场地调整决定和两项待办](docs/screenshots/summary.png)

*以下示例取自 macOS 客户端，使用虚构的书展会议数据。语言切换仅针对文档，应用界面为简体中文。*

## 自建服务端，跨设备同步 AI 配置

只用一台设备可以跳过这一步。想在电脑和手机上复用同一套 AI 配置时，在仓库根目录运行以下命令。Docker 只向本机开放端口，数据保存在 Docker 卷中。

```bash
docker build -t ai-voice-note-sync ./server
docker run -d --name ai-voice-note-sync -p 127.0.0.1:8787:8787 -v ai-voice-note-data:/data ai-voice-note-sync
curl -fsS --retry 5 --retry-connrefused http://127.0.0.1:8787/health
```

健康检查通过后，在同一台电脑的「设置 → 服务器」填入 `http://127.0.0.1:8787`。跨设备使用时，先通过反向代理提供 HTTPS，再在各端填写同一个服务根地址（不加 `/api`），到「账号与同步」注册或登录。也可以[直接用 Node.js 24 部署](server/README.md)。同步服务不提供模型，也不会代发总结请求。

## 导入已有录音

桌面端点右上角「导入录音」，或直接把文件拖进窗口。Mac 可按 **⌘O**，Windows 可按 **Ctrl+O**。Android 在「开始录音」旁点「导入录音」。应用会在本机保存副本，用文件名创建笔记并自动转写。删除笔记不会删除原文件。

每次导入一条，最长 **60 分钟**。桌面端支持 MP3、WAV、M4A、AAC、FLAC、OGG、Opus 和 WebM，最大 256 MiB，实际解码能力取决于设备。微信小程序可从聊天中选择不超过 50 MiB 的 MP3、M4A、AAC 或 WAV 文件，回听并手动输入或粘贴转写后即可生成总结。

## 从一段讨论找到下一步

「志愿者还是九点到吗？」在这场筹备会上，大家把集合时间改到了 **8:30**，书展仍在 **9:30** 开始。要核实这两个时间，先搜「春季书展」，再拖动波形回听 00:34 和 00:58 附近的发言。

| 找到那场会议 | 核对是谁说的 |
| --- | --- |
| ![按春季书展和自定义日期筛出三条录音](docs/screenshots/filter.png) | ![发言人 A、B、C 的分段转写和时间戳](docs/screenshots/transcript.png) |
| 按名称或全文搜索，叠加日期范围。可以改名、加备注，备注不会发送给总结接口。 | 按时间戳回听，直接修正人名、数字或发言人标签。点击「生成总结」会先保存当前编辑。 |

## 先转写，再按需总结

**桌面端和 Android 在本机转写。** 在「设置 → 语音转写 → 多人对话」里选择模型组合、下载源和人数。人数不确定可选自动识别，已知时可指定 2 至 10 人。A、B、C 按首次发言顺序分配，只在当前录音内有效。多人抢话时请回听确认。

<details>
<summary>查看语音模型和下载源</summary>

![多人对话设置，选择中文推荐组合、魔搭与 GitHub 下载源和三位说话人](docs/screenshots/speakers.png)

中文推荐组合约 104 MiB，轻量组合约 93 MiB。可用来源因组合而异，详见[模型清单](desktop/lib/dialogue-data/dialogue.json)。启用后新录音会使用该组合。重新转写旧录音会覆盖原文，请先保留需要的内容。

</details>

## 用自己的模型或 Agent 生成总结

在桌面端「设置 → 智能总结」或 Android「设置 → AI 总结接口」新增 OpenAI 兼容接口，填写地址和 API Key，再逐个添加模型 ID。每条接口可指定默认模型，所有接口共用总结提示词。

例如，团队 Agent 提供 `https://ai.example.com/v1/chat/completions` 时，接口地址只填 `https://ai.example.com/v1`，模型 ID 填团队提供的名称。应用会自动补上 `/chat/completions`。可以把共用提示词改成「按决定、负责人、截止时间列成表格，原文没提到的填待确认」。

| 管理接口 | 给一条接口添加多个模型 |
| --- | --- |
| ![团队和个人接口各自的模型列表，勾选项为默认模型](docs/screenshots/models.png) | ![编辑团队接口并添加三个模型，密钥以圆点遮挡](docs/screenshots/model-editor.png) |

在录音详情的「本次总结」里临时换用其他接口或模型，不会改动默认设置。只有点「生成总结」才会把转写文字发给选中的接口。长文本分段与合并都使用这一选择，失败时不会自动转发到其他服务。

## 选择客户端

| 平台 | 转写方式 | 使用提示 |
| --- | --- | --- |
| [macOS / Windows](desktop/README.md) | Whisper 或本地多人对话模型 | ⌘R / Ctrl+R 开始或停止录音，⌘F / Ctrl+F 搜索。 |
| [Android](android/README.md) | Vosk 或本地多人对话模型 | 录音时保持应用在前台，单条最长 60 分钟。 |
| [微信小程序](miniprogram/README.md) | 微信同声传译插件，由微信服务处理语音 | 单条最长 60 秒。插件不可用时可粘贴文字。 |

首次使用本地转写需要联网下载模型。桌面端使用 Whisper 普通转写还需在系统中安装 Node.js 24。登录仅用于跨设备同步接口、密钥和提示词。客户端先加密配置，[账号服务器](server/README.md)不接收录音、转写或总结。同一设备上的笔记不按账号隔离。详见[隐私说明](docs/PRIVACY.md)。

## 从源码启动桌面端

安装 Git 和 Node.js 24，然后运行以下命令。

```bash
git clone https://github.com/aa24615/ai-voice-note.git
cd ai-voice-note/desktop
npm ci
npm start
```

允许麦克风访问，点「开始录音」，说几句话后停止。只需要转写时可以跳过 AI 接口配置。要同步设置，请先部署[同步服务](server/README.md)，并在客户端填写实际地址。源码中的默认地址是占位符。

## 开发与发布

[产品说明](docs/SPEC.md) · [开发规范](docs/DEVELOPMENT.md) · [客户端行为](docs/CLIENT.md) · [服务端 API](docs/API.md) · [加密协议](docs/CRYPTO.md) · [打包指南](docs/PACKAGING.md)

macOS 和 Windows 共用 Electron 客户端。Android 使用 Kotlin 和 Jetpack Compose，微信小程序采用原生开发，可选的同步服务使用 Node.js。

在仓库根目录运行契约与版本测试。

```bash
node --test shared/contract.test.js scripts/official-files.test.js scripts/apply-client-version.test.mjs
sh scripts/test-next-version.sh
```

打包前，可将三个客户端的默认同步地址替换为自己的服务地址。

```bash
node scripts/set-official-server.mjs https://api.your-domain.example
```

每次推送到 `main`，[AI声记 CI](https://github.com/aa24615/ai-voice-note/actions/workflows/ci.yml) 自动递增一次版本号，并行打包 macOS ARM64、Windows x64 和 Android。三端全部成功后，DMG、EXE 和签名 APK 一起上传到[同一个 GitHub Release](https://github.com/aa24615/ai-voice-note/releases)。首次推送前请按[打包指南](docs/PACKAGING.md#android-签名)配置 Android 签名。小程序保留手动发版。

## 开源与贡献

项目采用 [MIT 许可证](LICENSE)，允许商用、修改和再分发。复制或分发软件的全部或实质性部分时，请保留版权和许可声明。第三方组件、语音模型和在线服务各有自己的条款，详见[开源与使用说明](docs/OPEN_SOURCE.md)。欢迎按[贡献指南](CONTRIBUTING.md)提交改进。
