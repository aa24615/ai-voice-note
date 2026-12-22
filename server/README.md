# AI声记服务端

AI声记服务端只负责三件事：注册、登录，以及在用户自己的设备之间同步已经加密的接口配置。录音、转写、总结和 API Key 明文都留在设备上。配置 `payload` 按客户端提交的字符串原样保存和返回，服务端没有解密密钥。

本版不收费，也没有支付、配额、订单、改密码或注销接口。改密码会使旧密文无法解密，所以没有提供这个入口。

接口契约见 [docs/API.md](../docs/API.md)。下面是本目录自己的运行方式和实现里自行确定的细节。

## 环境

需要 Node.js 24。只使用 Node 内置模块，不需要 `npm install`。

## 本地运行

```bash
cd server
node src/server.js
```

默认监听 `0.0.0.0:8787`。数据写到当前工作目录的 `data/`。

```bash
curl -s http://127.0.0.1:8787/health
```

注册示例：

```bash
curl -s -X POST http://127.0.0.1:8787/api/v1/auth/register \
  -H "Content-Type: application/json" \
  -d '{"username":"alice","password":"password123"}'
```

可选：把 `.env.example` 复制为 `.env` 再改。启动时读取当前工作目录的 `.env`。

## 环境变量

| 变量 | 默认 | 含义 |
| --- | --- | --- |
| `HOST` | `0.0.0.0` | 监听地址 |
| `PORT` | `8787` | 端口，必须是 0 到 65535 的整数 |
| `DATA_DIR` | `./data` | 数据库和密钥文件目录。相对路径相对于启动时的工作目录 |
| `JWT_SECRET` | 空 | HS256 密钥，按 UTF-8 字节使用 |

空字符串视为未设置。`PORT` 不是合法整数时进程直接退出。

没有 `JWT_SECRET` 时，启动会在 `DATA_DIR/jwt.secret` 写入 32 字节随机值的十六进制。文件已存在则读取，并去掉首尾空白；文件是空的就重新生成。生成新文件时向标准输出打印：`生产环境应自行设置 JWT_SECRET`。POSIX 上会把该文件权限设为 `0600`，失败则忽略。环境变量里的密钥按原样使用，只把整段空白视为未设置。

`.env` 只识别 `KEY=VALUE`、空行和以 `#` 开头的注释。不覆盖已经存在的环境变量，不去掉值两端的引号，不支持行尾注释。等号后的内容原样保留，键名只允许字母、数字和下划线。无法识别的行会跳过。文件可以带 UTF-8 BOM。

## Docker

在 `server/` 目录：

```bash
docker build -t tingji-server .
docker run --rm -p 8787:8787 -e JWT_SECRET=换成一段足够长的随机串 -v tingji-data:/data tingji-server
```

镜像是 `node:24-alpine`，工作目录 `/app`，`DATA_DIR=/data`，数据卷是 `/data`。容器以 root 运行，这样挂载的数据卷可以直接写入。卷里有 `tingji.sqlite` 和可能自动生成的 `jwt.secret`。删掉卷会丢掉账号和配置密文。

## 测试

在 `server/` 目录：

```bash
node --test
```

测试使用临时目录和 `listen(0)`，结束时关闭服务器和数据库。`node:sqlite` 的 `ExperimentalWarning` 是预期输出。

仓库根目录的契约测试也要保持通过：

```bash
node --test shared/contract.test.js scripts/official-files.test.js
```

## 目录

| 路径 | 作用 |
| --- | --- |
| `src/server.js` | 读取环境、创建应用并监听。`SIGINT` / `SIGTERM` 时关闭端口和数据库 |
| `src/app.js` | `createApp({ dataDir, jwtSecret })` 返回 `{ handle, close }` |
| `src/db.js` | `node:sqlite` 的 `DatabaseSync`，库文件是 `DATA_DIR/tingji.sqlite` |
| `src/password.js` | scrypt 密码哈希 |
| `src/jwt.js` | HS256 令牌 |
| `src/env.js` | `.env` 和监听配置 |
| `src/secret.js` | `JWT_SECRET` 与 `jwt.secret` |
| `test/` | `node:test` 测试 |

`package.json` 里的 `"type": "module"` 用来让这些 `.js` 文件按 ESM 运行，需要和源码一起放在镜像里。

## 日志

每个请求向标准输出打一行：`方法 路径 状态码`。路径去掉查询串。日志里没有密码、令牌、API Key 和配置密文。

`createApp` 可以额外传入 `log(line)` 替换默认的 `console.log`，方便测试。正常启动不用传。

所有 JSON 响应都带 `Cache-Control: no-store`，避免代理缓存令牌和配置。意外错误返回 500，正文是 `{ "error": { "code": "INTERNAL", "message": "服务器内部错误" } }`。

## 自行确定的行为

这些选择文档没有逐字写死：

- 用户名用 `String.prototype.trim()` 去掉首尾空白，再用 `Array.from(text).length` 数码点。密码不去空白。
- 字段不合法时，消息是「用户名不符合要求」「密码不符合要求」或「用户名和密码不符合要求」。请求体不是 JSON 对象时是「请求体格式不正确」。JSON 无法解析时是「请求体不是有效的 JSON」。
- 用户名已存在时，消息是「用户名已存在」。
- 没有配置记录且客户端 `revision` 不是 0 时，409 的 `config` 为 `{ "revision": 0, "payload": null, "updatedAt": null }`。
- 注册、登录和同步都忽略未定义的额外 JSON 字段。
- `Content-Type` 只比较媒体类型，允许 `charset` 等参数，大小写不敏感。
- `OPTIONS` 对任意路径返回 204 且没有正文。文档没有列出的方法和路径返回 404，消息是「路径不存在」。
- 请求体按字节读取，上限 300 KiB。声明长度比上限再大 64 KiB 以上时立即返回 413 并断开。超出不多时读完再返回 413，超出的部分不放进内存。消息是「请求体超过 300 KiB」。
- 同一 IP 在 60 秒滑动窗口内，注册和登录合计超过 20 次返回 429。计数使用 TCP 连接的对端地址，不读取 `X-Forwarded-For`。直接暴露端口时，这就是客户端地址。请求体超限返回 413，不计入次数；其余到达这两个接口的请求都会计入，包括 Content-Type 不正确、JSON 无法解析、字段不合法和密码错误。计数发生在 scrypt 之前。计数只放在进程内存里，重启后清零。
- 启动时预先计算一次占位 scrypt。登录时如果账号不存在，用这次结果做同样成本的校验。
- `payload` 用 JavaScript 字符串长度计数。合法字符都在 BMP 内，和码点长度一致。服务端不解码、不去掉空白。
- `revision` 必须是 0 到 `Number.MAX_SAFE_INTEGER` 的整数。
