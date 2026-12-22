# AI声记开发规范

本文是仓库的工程约定。产品行为以 `docs/SPEC.md` 为准，接口以 `docs/API.md` 为准，客户端行为以 `docs/CLIENT.md` 为准，配置加密以 `docs/CRYPTO.md` 为准。冲突时以这四份契约为准，不要各自发明一套。

## 目录所有权

| 路径 | 谁可以改 |
| --- | --- |
| `server/` | 服务端 |
| `miniprogram/` | 微信小程序。`miniprogram/config/official.js` 与 `miniprogram/utils/` 里的共享副本除外，见下文 |
| `android/` | Android。`android/official.properties` 的键名和标记除外 |
| `desktop/` | 桌面端。`desktop/official-server.js` 与 `desktop/lib/` 里的共享副本除外 |
| `docs/`、`shared/`、`scripts/`、根目录的许可证和说明 | 规范维护，功能开发时不要改 |

并行开发时只写自己的目录。不要格式化、重命名或顺手修复别人的文件。

## 共享代码

`shared/` 是三端要对齐的纯逻辑：

- `sync-crypto.js`：配置加密。它是由 `sync-crypto.entry.mjs` 打包出的浏览器可用脚本，含 `@noble/ciphers` 2.5.0 与 `@noble/hashes` 2.5.0
- `sync-payload.js`：配置结构和默认总结提示词
- `summary.js`：分段总结、聊天请求和响应解析
- `format.js`：时长、标题和编号
- `recording-filter.js`：录音列表的本地日期范围与搜索规则

小程序与桌面端使用副本，而不是运行时去读仓库外面的文件：

```bash
node scripts/copy-shared.js
```

副本位置：

- `miniprogram/utils/`
- `desktop/lib/`

副本必须与 `shared/` 逐字节相同。`node --test shared/contract.test.js` 会检查这一点。需要改行为时先改契约和 `shared/`，不要只改副本。Android 不运行这段 JavaScript，按 `docs/CRYPTO.md` 与 `docs/summary-fixtures.json` 移植，并用同一套夹具做单元测试。

根目录契约测试：

```bash
node --test shared/contract.test.js scripts/official-files.test.js
```

这条测试在各端开发期间都必须保持通过。

## 技术选型

- 服务端：Node.js 24，只使用 Node 内置模块。数据用 `node:sqlite` 的 `DatabaseSync`。密码用 `node:crypto` 的 `scrypt`。不要引入 Express、Fastify、Prisma、dotenv 或其他 npm 依赖。
- 小程序：微信原生，基础库 `3.7.0`，JavaScript。不要引入构建框架。
- Android：Kotlin、Jetpack Compose、minSdk 26、compileSdk 35、Java 17。Gradle 根目录是 `android/`。
- 桌面：Electron，一个代码库打包 Windows NSIS 与 macOS dmg。界面用普通 HTML、CSS 和 JavaScript，不要引入 React。

界面颜色以 `shared/design.json` 为准：纸色背景 `#F6F4EF`，文字 `#1C1915`，强调色 `#0F6E56`，录音 `#C2412D`，卡片白底、边框 `#E6E1D6`、圆角 16。使用系统中文字体。不要换成紫色渐变或其他另一套视觉。

面向用户的文案使用简体中文。代码标识符使用英文。

## 代码风格

- JavaScript 使用 2 空格、双引号、分号、CommonJS。服务端源码使用 ESM。
- Kotlin 使用 4 空格。
- 文件使用 UTF-8 和 LF。
- 不要把密钥、令牌、录音和模型文件提交进仓库。
- 日志里不能出现密码、令牌、API Key 和配置密文。
- 注释只解释非显而易见的业务规则。

## 安全与隐私

- 配置在离开设备前用密码派生的 AES-256-GCM 密钥加密。服务端不解密。
- 密码至少 8 个 Unicode 码点，最多 128 个。服务端只保存 scrypt 哈希。
- 本版不提供修改密码。改密码会使旧密文无法解密。
- 录音、转写和总结只写在应用私有目录。
- 不加入统计、广告、崩溃上报和支付。
- 服务器地址是 `http` 且主机不是 `localhost`、`127.0.0.1`、`10.0.2.2` 时，设置页显示：「当前服务器没有使用 HTTPS，密码可能被窃听。」仍然允许保存，因为局域网自托管需要它。

## 官方地址文件

这三个文件里的标记 `TINGJI_OFFICIAL_SERVER_URL` 必须保留：

- `miniprogram/config/official.js` 导出 `OFFICIAL_SERVER_URL`
- `desktop/official-server.js` 导出 `OFFICIAL_SERVER_URL`
- `android/official.properties` 使用键 `official.server.url`

客户端读取它们作为内置默认地址。打包脚本 `scripts/set-official-server.mjs` 依赖这些键名。

## 完成标准

每个端都要有自己的 `README.md`，说明如何安装、运行和打包。每个端都要有能在本机执行的自动测试：

- 服务端：`node --test`，覆盖注册、登录、错误密码、重复用户名、配置同步和 revision 冲突
- 小程序：把不依赖 `wx` 的逻辑放在可被 Node 引入的文件里，用 `node --test miniprogram/test/*.test.js`
- Android：加密向量、总结夹具、笔记存储的单元测试，以及 `./gradlew assembleDebug testDebugUnitTest`
- 桌面：`npm test`。测试不得下载 Whisper 模型

不要为了“先占位”留下空的页面或未实现的按钮。第一版范围都要能走通。做不到的平台限制写进该端 README，并给出用户能理解的替代路径。

## 版本管理

功能开发时不要执行 `git commit`、`git push` 或修改 git 配置。许可证是 MIT，见根目录 `LICENSE`。
