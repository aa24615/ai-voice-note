# 客户端契约

小程序、Android 和桌面端行为以本文为准。颜色使用 `shared/design.json`。JavaScript 端调用 `shared/` 里的函数；Android 按同名规则移植，并用 `docs/summary-fixtures.json` 锁定文案和分段结果。

三端都是单机笔记应用。笔记不上传。账号只同步配置。

## 本地目录

所有路径都在应用私有目录内，卸载时随应用删除。

| 端 | 根目录 | 录音 | 模型 |
| --- | --- | --- | --- |
| 小程序 | `wx.env.USER_DATA_PATH` | `recordings/<id>.mp3` | 不下载模型 |
| Android | `context.filesDir` | `recordings/<id>.wav` | `models/vosk-model-small-cn-0.22/` |
| 桌面 | `app.getPath("userData")` | `recordings/<id>.wav` | `models/` 下的 Transformers 缓存 |

另外保存：

- `session.json`：`{ "serverUrl": "", "token": "", "username": "", "revision": 0 }`
- `profiles/<encodeURIComponent(username)>/settings.json`：解密后的配置对象
- `notes.json`：笔记数组
- 录音文件

`serverUrl` 为空表示使用包内官方地址。配置按用户名分开保存，避免在这台设备上登录另一个账号时把前一个账号的 API Key 上传上去。笔记不属于账号，列表始终显示这台设备上的全部笔记。

写 `notes.json` 和设置文件时先写临时文件再替换，避免写到一半损坏。

## 笔记

```json
{
  "id": "uuid",
  "title": "录音 2026-12-11 21:30",
  "titleEdited": false,
  "remark": "",
  "createdAt": "2026-12-11T13:30:00.000Z",
  "updatedAt": "2026-12-11T13:30:00.000Z",
  "durationMs": 12500,
  "audioFile": "recordings/uuid.wav",
  "transcript": "",
  "transcriptStatus": "empty",
  "transcriptError": "",
  "summary": "",
  "summaryStatus": "empty",
  "summaryError": "",
  "summaryModel": ""
}
```

`audioFile` 使用正斜杠，相对应用根目录。`transcriptStatus` 和 `summaryStatus` 只能是 `empty`、`running`、`done`、`error`。

编号使用 UUID v4。JavaScript 使用 `shared/format.js` 的 `createId()`。列表按 `createdAt` 从新到旧。

录音列表按名称进行不区分大小写的部分匹配，忽略查询词首尾空白。桌面端还可切换全文搜索。时间按设备本地时区的 `createdAt` 匹配，包含起止当天，可只选一端。近 7 天和近 30 天都含今天。名称和时间同时设置时需同时匹配，筛选不修改笔记或排序。列表显示匹配数量并提供重置入口。

录音列表提供编辑名称和多行备注的入口。名称最多 120 个字符，备注最多 2000 个字符。旧记录的 `titleEdited` 默认为 false，`remark` 默认为空。手动改名后将 `titleEdited` 设为 true，后续总结保留该名称。仅修改备注不影响命名方式，备注只在本机保存，不发送给总结接口。改名不移动音频文件。

清空名称可恢复自动命名。自动标题在总结成功后用 `summaryTitle(summary, createdAt)` 更新。没有总结时用 `录音 ` 加本地时间 `YYYY-MM-DD HH:mm`。时长用 `formatDuration`。

## 设置对象

默认对象来自 `createEmptyPayload()`。用户可改的字段：

- `openai.baseUrl`
- `openai.apiKey`
- `openai.model`
- `openai.temperature`，默认 `0.3`
- `summary.systemPrompt`

支持多套 OpenAI 兼容接口。默认接口仍写在 `openai`，其余接口按顺序写入 `aiAlternatives` 数组，每项与默认接口同构。每项有稳定的 `profileId` 和显示名称 `profileName`。旧配置未写这两个字段时按 `legacy`、`接口 1` 读取。每条接口至少一个模型，`model` 是默认模型，`additionalModels` 是其余模型名按顺序组成的可选字符串数组。去除首尾空白后，同一接口内不允许空值或重复名称，大小写有别。旧配置只含 `model` 时原样可用。接口内所有模型共用该接口的地址、密钥和温度。提示词共用，所有接口按现有账号配置一起加密同步。旧客户端继续使用默认接口。

保存时调用 `applySettings(existing, patch)`，未知顶层字段保留。切换默认接口时整项替换，不能把原接口的 API Key 或组织标识带入另一个接口。页面提供「恢复默认提示词」。

设置页逐条展示接口及模型，可分别设定默认接口和每条接口的默认模型。详情页可为本次总结选择接口与模型组合，不改变默认项。所有分段及合并请求共用本次选择的配置。选择已失效时停止请求，提示重新选择。禁止自动转发到其他接口。

调用总结前用 `validateSettings`。失败时显示它返回的中文消息，不要发请求。

## 服务器地址与账号

设置页包含：

- 服务器地址输入框，占位或初始显示当前有效地址
- 「恢复官方地址」
- 未登录时分别显示「登录」「注册」入口，已登录时显示当前用户名和「退出登录」
- 同步状态：未登录、已同步、同步失败
- 「上传配置」「下载配置」

有效地址是 `session.serverUrl`，为空则用包内 `OFFICIAL_SERVER_URL`。请求路径直接拼在这个地址后面，例如 `http://127.0.0.1:8787/api/v1/me`。不要再额外加一层 `/api`。

非 HTTPS 且主机不是 `localhost`、`127.0.0.1`、`10.0.2.2` 时显示：「当前服务器没有使用 HTTPS，密码可能被窃听。」

从设置进入独立的登录页或注册页。登录页只填写用户名和密码，注册页另需确认密码。两页可相互切换，切换时清空密码。返回直接回到设置，验证成功后自动返回设置并更新账号与同步状态。

注册时在本地确认两次密码一致，再调用注册接口。注册成功后的令牌与登录相同，接着走下面的同步。登录和注册都使用返回体里的 `user.username` 作为以后的用户名和加密盐，不要继续用输入框里可能只是大小写不同的字符串。

退出登录只清除 `session.token`。保留服务器地址、用户名、该用户的本地配置和全部笔记。

401 时清除令牌，并把状态显示为「登录已失效」。

## 同步

加密使用 `encryptSyncPayload(username, password, settings)`。解密使用 `decryptSyncPayload`。上传字符串放进接口的 `payload` 字段。密码只留在内存里用于这次登录后的加密；不要把密码写进 `session.json`。用户稍后修改设置并上传时，如果内存里已经没有密码，就请用户再输入一次当前密码，只用于派生密钥，不要把它发给聊天接口。

登录成功后的 `GET /api/v1/sync/config`：

1. `payload` 为 null：如果该用户本地已经有配置，就用 revision `0` 上传；还没有本地配置就只保存空配置，不上传。
2. `payload` 有值：用本次密码解密。成功则覆盖该用户本地配置，并保存返回的 revision。失败则显示「云端配置无法用当前密码解密。本机设置已保留。」，不覆盖本地配置。

在已登录状态下保存设置，先写本地，再 `PUT` 当前 revision。成功后更新 revision。

收到 409 时弹出选择，不要静默覆盖：

- 标题：「云端配置已更新」
- 说明：「另一台设备刚刚同步过配置。」
- 「使用云端」：解密 409 正文里的 `config.payload`，成功后覆盖本地配置和 revision
- 「用本机覆盖」：用 409 正文里的 `config.revision` 作为本次 `revision` 再上传本地配置

手动「上传配置」和「下载配置」走同一套规则。未登录时这两个按钮提示先登录，本地保存仍然可用。

## 总结

聊天地址使用 `chatCompletionsUrl(baseUrl)`。请求体使用 `buildChatRequest(messages, settings)`。如果 `openai.organization` 非空，加上 `optionalOrganizationHeader` 返回的头。超时 60 秒。

```http
POST {baseUrl}/chat/completions
Authorization: Bearer {apiKey}
Content-Type: application/json
```

响应正文交给 `extractChatContent`。非 2xx 时把状态码和响应正文交给 `parseChatError(status, body, [apiKey])`，把返回的字符串显示给用户。

`planSummary(transcript, systemPrompt)` 返回要依次发送的消息数组。`mode` 为 `single` 时发一次。`mode` 为 `chunked` 时按顺序逐段发送，界面显示「正在总结 1/3」这种进度；每一段的回复按顺序收集，最后再发送 `buildMergeMessages(chunkSummaries, systemPrompt)`。任一次失败就停止，保留已有转写，把 `summaryStatus` 设为 `error`。

成功后保存总结、所用模型名，并把状态设为 `done`。仅在自动命名时更新标题。

## 界面

产品名「AI声记」，首页和关于区域展示口号「让每一句讨论，都转化为行动。」。

笔记列表、录音、笔记详情、设置、登录、注册各自独立。未登录也可使用本机录音、转写和总结。

列表空状态：「还没有录音。点下面的按钮开始录音，音频只保存在这台设备。」

每条笔记显示名称、本地日期时间和时长，非空备注显示预览。手动名称优先于总结标题。

手动导入每次选择一个音频文件，保留原件，以导入时间创建新笔记，默认使用文件名（去掉扩展名，最多 120 个字符），同名不覆盖。桌面端和 Android 将音频在本机转换为 16 kHz 单声道 16 位 WAV 后自动转写，最长 60 分钟。小程序从微信聊天选择文件，保存可播放的副本，手动输入或粘贴转写。取消或解码失败不创建笔记。导入不上传音频，也不自动请求总结。

桌面端和 Android 的现场录音显示累计采集时间，不设总时长上限。每 30 分钟（57,600,000 字节 PCM）连续换段，麦克风不重启。停止后各段单独建笔记，依次转写。应用异常退出后，下次启动根据实际写入的完整采样修复并收录临时 WAV 文件。

详情页可以播放录音、编辑转写、保存转写、重新转写、生成总结、删除。转写框在识别完成前可以手动输入。保存手动转写时，只要文字非空，就把 `transcriptStatus` 设为 `done`。

重新转写前，如果转写非空，先确认：「重新转写会覆盖当前文字」。删除前确认：「删除后无法恢复，录音文件也会从本机移除。」确认后同时删除笔记和音频文件。

设置页的关于区域写明：版本 `0.1.0`，录音和笔记只在本机，总结发往用户填写的接口，配置同步是加密的。API Key 输入框使用密码样式。

桌面端窗口标题为「AI声记」，默认大约 960×720，最小 800×600。左侧是笔记列表，右侧是详情。`Ctrl+R` 或 `Cmd+R` 在列表和详情里开始或停止录音，不要占用浏览器刷新的默认行为；Electron 里由应用处理这个快捷键。

## 小程序转写

使用微信同声传译插件，`app.json` 里声明：

```json
{
  "plugins": {
    "WechatSI": {
      "version": "0.3.5",
      "provider": "wx069ba97219f66d99"
    }
  }
}
```

录音最长 60 秒，界面显示倒计时。插件 `getRecordRecognitionManager()` 的 `onStop` 同时给出识别文字和临时音频路径。把临时文件保存到 `USER_DATA_PATH/recordings/<id>.mp3`，不要只留在临时目录。

插件不可用时仍然保存 `RecorderManager` 录到的文件，转写框提示：「同声传译插件不可用时，可以在这里修改或粘贴文字，再生成总结。」不要因为插件缺失就让总结功能不可用。

`project.config.json` 使用 `appid` `touristappid`，`urlCheck` 设为 false，便于开发时访问本地 HTTP。README 里说明正式版需要合法域名和真实 AppID，并要在微信公众平台添加同声传译插件。

不要使用 uni-app、Taro、npm 构建或云开发。共享文件放在 `miniprogram/utils/`。页面逻辑里把 `wx` 调用和纯函数分开，让 `node --test miniprogram/test/*.test.js` 能测笔记存储、设置合并和官方地址读取。

## Android 转写

录音使用 `AudioRecord`，16000 Hz、单声道、16-bit PCM，写成标准 WAV。用户在前台开始后由麦克风前台服务持有录音会话及 CPU 唤醒锁，锁屏、退回列表或切换应用后继续采集。可从录音页或通知栏停止。需要 `RECORD_AUDIO`；拒绝授权时说明无法录音。

离线识别使用 Maven 坐标 `com.alphacephei:vosk-android`，优先 `0.3.47`，解析失败再用 Maven Central 上的最新 0.3 稳定版。模型压缩包：

```text
https://alphacephei.com/vosk/models/vosk-model-small-cn-0.22.zip
```

解压后的目录必须同时存在 `am/final.mdl` 和 `graph/HCLG.fst` 才算就绪。未就绪时可以先保存录音，转写状态为 `error`，消息是「语音模型尚未就绪」，并提供下载按钮和进度。下载代码要能工作；单元测试不要访问外网，可以用一个很小的本地 zip 测解压和标记文件判断。

识别时跳过 WAV 头，把 PCM 送给 16000 Hz 的 `Recognizer`，读取最终结果 JSON 的 `text` 字段。

网络需要访问自托管 HTTP，因此允许明文流量，同时按上面的规则在设置页警告。`BuildConfig.OFFICIAL_SERVER_URL` 来自 `android/official.properties` 的 `official.server.url`。将本机 SDK 路径写入 Git 忽略的 `local.properties`。`compileSdk` 使用 35，`minSdk` 使用 26。

Gradle 测试工作目录设为 `android/`，读取 `../docs/crypto-test-vectors.json` 和 `../docs/summary-fixtures.json`。

## 桌面转写

用渲染进程采集麦克风，重采样为 16000 Hz 单声道 PCM，采集期间持续交给主进程写入 WAV，录音时禁止应用自动挂起，允许显示器熄屏。不要依赖 ffmpeg。主进程调用 `@huggingface/transformers` 的自动语音识别，默认模型 `Xenova/whisper-small`，语言中文，任务 `transcribe`。缓存目录是 `userData/models`。模型标识可以在设置里修改，只存在本机，不必放进同步配置。

把转写放进 Worker 或子进程，避免窗口卡死。界面显示「正在转写」。测试设置 `TINGJI_STT_MOCK=1` 时返回固定句子「这是一段测试转写。」，不要下载模型。

`electron-builder` 的 `appId` 为 `app.tingji`，产品名「AI声记」，可执行文件名 `AI声记`。macOS 的麦克风用途说明：「AI声记需要使用麦克风录制你的语音，录音只保存在本机。」同时配置 Windows NSIS 和 macOS dmg。未签名或当前系统打不出安装包时，把原因写进 README，但 `npm test` 必须通过。

渲染进程开启 `contextIsolation`，关闭 `nodeIntegration`。访问AI声记服务器和聊天接口都从主进程发出，再通过 preload 的窄接口返回给界面。

## 各端完成时要能演示

1. 不登录，完成一次录音、看到本机文件、得到转写或在插件不可用时手动输入。
2. 填入一个 OpenAI 兼容地址并生成总结；测试里用假的 HTTP 服务器或假的客户端，不要依赖真正的 OpenAI。
3. 注册、登录、上传配置、在另一个存储目录登录同一账号后能解密出同一把 API Key。
4. 故意用旧 revision 上传，能看到冲突选择。
5. 删除笔记后，列表和音频文件一起消失。
