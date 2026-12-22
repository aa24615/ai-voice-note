# AI声记

**让每一句讨论，都转化为行动。**

AI声记是一款开源录音笔记工具。在自己的设备上录音、转成文字，再用自己的 OpenAI 兼容接口生成总结。

项目采用 [MIT 许可证](LICENSE)，允许商用、修改和再分发。二次开发和打包发布前，请阅读[开源与使用说明](docs/OPEN_SOURCE.md)。

AI声记服务器只做账号注册、登录，以及加密后的接口配置同步。录音、转写和总结不会上传到这台服务器。当前版本不收费。

Android 与微信小程序是各自的原生客户端。Windows 和 macOS 共用 `desktop/` 里的 Electron 应用。每个客户端都可以在设置里改成自己托管的服务器；安装包里的默认地址在打包前写入。

## 仓库

| 路径 | 内容 |
| --- | --- |
| [docs/SPEC.md](docs/SPEC.md) | 产品范围 |
| [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) | 开发规范 |
| [docs/API.md](docs/API.md) | 服务端接口 |
| [docs/CLIENT.md](docs/CLIENT.md) | 三个客户端的共同行为 |
| [docs/CRYPTO.md](docs/CRYPTO.md) | 配置加密 |
| [docs/PACKAGING.md](docs/PACKAGING.md) | 打包时写入官方服务器 |
| [docs/PRIVACY.md](docs/PRIVACY.md) | 隐私说明 |
| `server/` | Node.js 服务端 |
| `miniprogram/` | 微信原生小程序 |
| `android/` | Kotlin / Compose 应用 |
| `desktop/` | Windows 与 macOS 桌面端 |

## 本地契约测试

需要 Node.js 24。

```bash
node --test shared/contract.test.js scripts/official-files.test.js scripts/apply-client-version.test.mjs
sh scripts/test-next-version.sh
```

打包前把官方地址写进三个客户端：

```bash
node scripts/set-official-server.mjs https://api.your-domain.example
```

服务端、小程序、Android 和桌面端的安装与运行方式写在各自目录的 README。

Android、桌面端和小程序在 [cnb.cool/zyan2026/ai-tingji](https://cnb.cool/zyan2026/ai-tingji) 的 `main` 分支页面分别点击「打包 Android」「打包桌面端」「打包小程序」。每条流水线单独递增版本并发布自己的安装包，说明见 [docs/PACKAGING.md](docs/PACKAGING.md)。

GitHub 仓库可在 **Actions → 打包并发布 AI声记 → Run workflow** 选择客户端。桌面端一次发布 Windows x64 和 macOS ARM64 两份安装包。首次配置请先看 [GitHub Actions 发版指南](docs/PACKAGING.md#github-actions-发版)，不要直接公开含签名密钥的 Git 历史。

## 开源与贡献

复制或分发本项目软件的全部或实质性部分时，请保留原版权声明和许可声明。最简单的做法是随源码或安装包附上完整的 [LICENSE](LICENSE)。第三方组件、语音模型和在线服务各有自己的条款，详见[开源与使用说明](docs/OPEN_SOURCE.md)。

欢迎按[贡献指南](CONTRIBUTING.md)提交改进。维护者公开源码或发布安装包前，请先完成[发布前检查](docs/PACKAGING.md#公开发布前检查)，尤其要确认 Android 发布密钥和密码未随源码或历史记录公开。
