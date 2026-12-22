# AI声记服务端接口

基础地址由客户端配置，下面的路径都接在这个地址后面。数据格式是 JSON，字符集 UTF-8。本版没有支付接口。

服务端使用 Node.js 24 内置模块实现，默认监听 `0.0.0.0:8787`。不要解密 `payload`，不要代理 OpenAI，不要接收录音或文本。

## 通用错误

```json
{ "error": { "code": "VALIDATION", "message": "用户可读的简体中文说明" } }
```

| HTTP | code | 何时 |
| --- | --- | --- |
| 400 | `VALIDATION` | 字段不合法 |
| 401 | `INVALID_CREDENTIALS` | 账号或密码不正确。不要透露是哪一个错了 |
| 401 | `UNAUTHORIZED` | 缺少令牌、令牌无效或过期。消息用「登录已失效」 |
| 409 | `USERNAME_TAKEN` | 用户名已存在 |
| 409 | `REVISION_CONFLICT` | 配置 revision 不一致 |
| 413 | `PAYLOAD_TOO_LARGE` | 请求体超过 300 KiB |
| 415 | `VALIDATION` | POST 和 PUT 的 Content-Type 不是 `application/json`。消息用「请使用 JSON」 |
| 429 | `RATE_LIMITED` | 同一 IP 在 60 秒内对注册或登录超过 20 次。消息用「尝试次数过多，请稍后再试」 |
| 404 | `NOT_FOUND` | 路径不存在 |

POST 和 PUT 必须带 `Content-Type: application/json`。未知路径返回 404。JSON 无法解析返回 400。请求体先按字节限制读取，超过 300 KiB 返回 413。

跨域响应加上 `Access-Control-Allow-Origin: *`、`Access-Control-Allow-Headers: Authorization, Content-Type`、`Access-Control-Allow-Methods: GET, POST, PUT, OPTIONS`。`OPTIONS` 返回 204 且没有正文。认证使用 `Authorization` 头，不使用 Cookie。

日志只记方法、路径和状态码。

## 环境

| 变量 | 默认 | 含义 |
| --- | --- | --- |
| `HOST` | `0.0.0.0` | 监听地址 |
| `PORT` | `8787` | 端口 |
| `DATA_DIR` | `./data` | 数据库和密钥文件目录 |
| `JWT_SECRET` | 空 | HMAC 密钥 |

启动时如果没有 `JWT_SECRET`，就在 `DATA_DIR/jwt.secret` 生成 32 字节随机值的十六进制。文件已存在则读取。POSIX 上把该文件设为 `0600`，失败就忽略。生成新文件时向标准输出提示：生产环境应自行设置 `JWT_SECRET`。

可以读取当前工作目录的 `.env`，只支持 `KEY=VALUE`、空行和 `#` 注释，不覆盖已经存在的环境变量，不支持引号转义。不要为此安装依赖。提供 `.env.example`。

## 数据表

```sql
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL,
  username_lower TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS configs (
  user_id TEXT PRIMARY KEY,
  revision INTEGER NOT NULL,
  payload TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id)
);
```

打开数据库后执行 `PRAGMA foreign_keys = ON`。`created_at` 与 `updated_at` 使用 `new Date().toISOString()`。用户 id 使用 `crypto.randomUUID()`。

`username_lower` 是 `username.toLowerCase()` 的结果。查找用户时用输入的 `toLowerCase()` 去比这列。响应里的 `username` 永远返回数据库里的原始写法，客户端用这个原始字符串派生同步密钥。

## 密码哈希

```javascript
import crypto from "node:crypto";

function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const N = 16384;
  const r = 8;
  const p = 1;
  const keylen = 64;
  const hash = crypto.scryptSync(password, salt, keylen, {
    N,
    r,
    p,
    maxmem: 64 * 1024 * 1024,
  });
  return `scrypt$${N}$${r}$${p}$${salt.toString("base64url")}$${hash.toString("base64url")}`;
}
```

校验时解析这一串，用同样参数计算，再用 `crypto.timingSafeEqual` 比较。格式不对或比较失败都视为密码错误。不要降低 `N`。

## 令牌

HS256 JWT，有效期 30 天。头部固定为 `{"alg":"HS256","typ":"JWT"}`。载荷按这个键顺序：

```json
{ "sub": "用户 id", "username": "数据库中的用户名", "iat": 0, "exp": 0 }
```

`iat` 和 `exp` 是秒级 Unix 时间，`exp = iat + 2592000`。签名输入是 `base64url(header) + "." + base64url(payload)`，HMAC-SHA256 的密钥是 `JWT_SECRET` 的 UTF-8 字节。三段都用无填充 base64url。

校验时检查算法就是 HS256、签名用恒定时间比较、`exp` 大于当前时间减 30 秒。不接受其他算法。

客户端把令牌放在 `Authorization: Bearer <token>`。`Bearer` 大小写敏感，后面只有一个空格。

## 用户名和密码规则

用户名去掉首尾空白后计算。密码不去掉空白。

- 用户名：3 到 32 个 Unicode 码点，只允许字母、数字和下划线，正则 `/^[\p{L}\p{N}_]+$/u`
- 密码：8 到 128 个 Unicode 码点

码点用 `Array.from(text).length` 计算。不满足时返回 400，消息说明是用户名还是密码不符合要求。

## `GET /health`

不需要登录。

```json
{ "ok": true, "service": "tingji-server", "version": "0.1.0" }
```

## `POST /api/v1/auth/register`

```json
{ "username": "alice", "password": "password123" }
```

成功返回 201：

```json
{
  "user": { "id": "uuid", "username": "alice", "createdAt": "2026-12-11T00:00:00.000Z" },
  "token": "jwt"
}
```

用户名已存在返回 409。额外字段忽略。

## `POST /api/v1/auth/login`

请求体与注册相同。成功返回 200，正文形状与注册相同，`username` 用数据库中的原始写法。账号不存在或密码错误都返回 401 `INVALID_CREDENTIALS`，消息是「账号或密码不正确」。

## `GET /api/v1/me`

需要登录。成功返回 200：

```json
{ "id": "uuid", "username": "alice", "createdAt": "2026-12-11T00:00:00.000Z" }
```

## `GET /api/v1/sync/config`

需要登录。没有配置时：

```json
{ "revision": 0, "payload": null, "updatedAt": null }
```

有配置时 `payload` 是当时上传的字符串，`revision` 从 1 开始递增。

## `PUT /api/v1/sync/config`

需要登录。

```json
{ "revision": 0, "payload": "base64 密文" }
```

`revision` 必须是大于等于 0 的整数。`payload` 必须是 1 到 262144 个字符的字符串，并且匹配 `/^[A-Za-z0-9+/=\s]+$/`。服务端不解码它的内容。

在 `BEGIN IMMEDIATE` 事务里：

- 没有记录时，客户端的 `revision` 必须是 0，插入后 revision 为 1
- 有记录且等于客户端的 `revision` 时，写成 `revision + 1`
- 其他情况回滚并返回 409

成功返回 200，正文是更新后的 `{ revision, payload, updatedAt }`。

冲突返回 409，正文同时带当前云端配置，方便客户端刷新：

```json
{
  "error": { "code": "REVISION_CONFLICT", "message": "云端配置已更新" },
  "config": { "revision": 4, "payload": "当前密文", "updatedAt": "2026-12-11T00:00:00.000Z" }
}
```

## 进程组织

- `src/app.js` 导出 `createApp({ dataDir, jwtSecret })`，返回 `{ handle, close }`
- `src/server.js` 读取环境、创建应用并监听
- 测试使用 `node:test`，每个用例使用临时目录和 `listen(0)`，结束后关闭服务器和数据库
- 提供 `Dockerfile`，镜像 `node:24-alpine`，数据卷 `/data`，环境变量 `DATA_DIR=/data`
- 提供中文 `server/README.md`，包含本地运行、Docker 和测试命令

`node:sqlite` 目前会打印 ExperimentalWarning。这是预期情况，不要为了消除警告去换一个带原生编译的数据库依赖。
