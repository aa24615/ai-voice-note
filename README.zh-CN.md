<p align="center"><img src="desktop/renderer/mark.svg" width="76" alt="AI声记"></p>

# AI声记

[English](README.md) · **简体中文** · [繁體中文](README.zh-Hant.md) · [日本語](README.ja.md) · [Español](README.es.md)

**让每一句讨论，都转化为行动。**

AI声记是一款免费开源的录音笔记工具。录完一场会议，你可以回听原声、按发言人校对文字，再选一个 AI 模型，整理出决定、负责人和截止时间。**录音和笔记保存在本机，无需注册即可使用。**

[桌面端](desktop/README.md) · [Android](android/README.md) · [微信小程序](miniprogram/README.md) · [自托管同步](server/README.md) · [隐私说明](docs/PRIVACY.md) · [MIT 许可证](LICENSE)

![AI声记桌面端显示春季书展筹备会的录音波形、场地调整决定和两项待办](docs/screenshots/summary.png)

*以下示例取自 macOS 客户端，使用虚构的书展会议数据。语言切换仅针对文档，应用界面为简体中文。*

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

**总结使用你选择的接口。** 在「设置 → 智能总结」新增 OpenAI 兼容接口，填写地址和 API Key，再逐个添加模型 ID。每条接口可指定默认模型，所有接口共用总结提示词。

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

首次使用本地转写需要联网下载模型。登录仅用于跨设备同步接口、密钥和提示词。客户端先加密配置，[账号服务器](server/README.md)不接收录音、转写或总结。同一设备上的笔记不按账号隔离。详见[隐私说明](docs/PRIVACY.md)。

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

在 [GitHub Actions](https://github.com/aa24615/ai-voice-note/actions/workflows/release.yml) 选择「打包并发布 AI声记 → Run workflow」，按客户端独立发版。选择 `client=desktop` 后，可用 `desktop_target` 单独发布 Windows x64、macOS ARM64 或同时发布两端。只需安装包时，运行[打包 Windows 和 macOS](https://github.com/aa24615/ai-voice-note/actions/workflows/desktop.yml)，在 **Artifacts** 中下载。[CNB](https://cnb.cool/zyan2026/ai-tingji) 的 `main` 分支也提供 Android、桌面端和小程序各自的打包按钮。每条流水线独立递增版本。请先阅读[发布前检查](docs/PACKAGING.md#公开发布前检查)，避免公开原始签名材料及其历史。

## 开源与贡献

项目采用 [MIT 许可证](LICENSE)，允许商用、修改和再分发。复制或分发软件的全部或实质性部分时，请保留版权和许可声明。第三方组件、语音模型和在线服务各有自己的条款，详见[开源与使用说明](docs/OPEN_SOURCE.md)。欢迎按[贡献指南](CONTRIBUTING.md)提交改进。
