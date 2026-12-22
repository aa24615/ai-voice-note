<p align="center"><a href="README.md">English</a>  ·  <a href="README.zh-CN.md">简体中文</a>  ·  <strong>繁體中文</strong>  ·  <a href="README.ja.md">日本語</a>  ·  <a href="README.es.md">Español</a></p>

<p align="center">
  <img src="docs/brand.svg" width="100%" alt="AI声记 · AI Voice Note">
</p>

<h1 align="center">讓每一句討論，都轉化為行動。</h1>

<p align="center"><a href="https://github.com/aa24615/ai-voice-note/releases/latest"><strong>下載安裝程式</strong></a>  ·  <a href="server/README.md"><strong>自架同步服務</strong></a>  ·  <a href="docs/PRIVACY.md"><strong>隱私權說明</strong></a>  ·  <a href="LICENSE"><strong>MIT 授權</strong></a></p>

**AI声记** 是適用於 macOS、Windows 和 Android 的開放原始碼會議筆記工具。你可以錄音、區分發言人、重聽並校對逐字稿，再依需要整理決議、負責人與期限。

| 使用方式 | 資料會傳到哪裡 |
| --- | --- |
| **免架伺服器** | 免註冊，也不用填 API 金鑰。下載語音模型後，錄音、匯入、轉錄、播放和搜尋都在裝置上完成。 |
| **自架同步服務** | 使用 Docker 或 Node.js 部署。跨裝置同步加密後的 API 設定、金鑰與提示詞。同步伺服器不接收錄音、逐字稿或摘要。 |
| **自選 AI 或 Agent** | 可連接本機模型、內網 Agent 或雲端服務，支援多組 API 和模型。產生摘要時，應用程式會將逐字稿和提示詞直接傳給選定的服務。 |

> **機密會議**建議在桌面版或 Android 使用裝置端轉錄，略過摘要，讓內容留在裝置上。需要摘要時，請選擇不會對外轉送請求的本機服務。雲端服務會收到文字，微信小程式的語音辨識由微信處理。

![桌面版顯示春季書展籌備會的錄音波形、場地變更與兩項待辦事項](docs/screenshots/summary.png)

*畫面擷取自 macOS 版，會議內容為虛構範例。語言連結只會切換說明文件，應用程式介面為簡體中文。*

## 自架設定同步服務

只用一台裝置可以略過這一步。若要在電腦與手機共用 AI 設定，請在專案根目錄執行以下指令。Docker 只開放本機連接埠，資料保存在具名磁碟區。

```bash
docker build -t ai-voice-note-sync ./server
docker run -d --name ai-voice-note-sync -p 127.0.0.1:8787:8787 -v ai-voice-note-data:/data ai-voice-note-sync
curl -fsS --retry 5 --retry-connrefused http://127.0.0.1:8787/health
```

確認服務正常後，在同一台電腦的「设置 → 服务器」填入 `http://127.0.0.1:8787`。跨裝置使用時，請先透過反向代理提供 HTTPS，在各裝置填入相同的根網址（不加 `/api`），再到「账号与同步」註冊或登入。也可以[使用 Node.js 24 部署](server/README.md)。同步服務不提供模型，也不轉送摘要請求。

## 匯入已有的錄音

桌面版可按右上角的「导入录音」，或直接把檔案拖進視窗。Mac 可按 **⌘O**，Windows 可按 **Ctrl+O**。Android 請點選「开始录音」旁的「导入录音」。應用程式會在裝置上儲存副本，以檔名建立筆記並自動轉錄。刪除筆記不會刪除原始檔案。

每次匯入一筆，最長 **60 分鐘**。桌面版支援 MP3、WAV、M4A、AAC、FLAC、OGG、Opus 和 WebM，最大 256 MiB，實際解碼能力依裝置而異。微信小程式可從聊天中選擇不超過 50 MiB 的 MP3、M4A、AAC 或 WAV 檔案，重聽並手動輸入或貼上逐字稿後即可產生摘要。

## 從錄音確認會議決議

「志工還是九點到嗎？」這場籌備會把集合時間提前到 **8:30**，書展仍在 **9:30** 開始。搜尋「春季书展」，再拖曳波形，重聽 00:34 和 00:58 附近的對話，就能核對這兩個時間。

| 找到會議 | 確認發言內容 |
| --- | --- |
| ![依書展名稱和自訂日期範圍篩出三筆錄音](docs/screenshots/filter.png) | ![逐字稿顯示時間戳記與 A、B、C 三位發言人](docs/screenshots/transcript.png) |
| 可依名稱或全文搜尋，再加上日期範圍。錄音可以重新命名、加上備註。備註不會傳給摘要服務。 | 依時間戳記重聽，直接修正人名、數字或發言人標記。產生摘要前會先儲存編輯內容。 |

## 在裝置上轉錄，依需求產生摘要

桌面版與 Android 可在「設定 → 語音轉錄 → 多人對話」選擇模型組合、下載來源與發言人數。可自動偵測人數，或指定 2 至 10 人。A、B、C 依首次發言順序標記，僅在該筆錄音內有效。多人同時說話時可能標錯，建議重聽確認。

<details>
<summary>查看語音模型與下載來源</summary>

![多人對話設定，選用中文推薦組合、ModelScope 和 GitHub，指定三位發言人](docs/screenshots/speakers.png)

中文推薦組合約 104 MiB，輕量組合約 93 MiB。可用來源依[模型組合](desktop/lib/dialogue-data/dialogue.json)而異。啟用後會套用到新錄音。重新轉錄會覆寫舊逐字稿，請先備份想保留的內容。

</details>

## 使用自己的模型或 AI Agent 產生摘要

在「设置 → 智能总结」新增相容於 OpenAI 的 API，填入網址和金鑰，再逐一加入模型 ID。每個 API 都能指定預設模型，所有 API 共用摘要提示詞。

假設團隊的 Agent 提供 `https://ai.example.com/v1/chat/completions`，只要填入 `https://ai.example.com/v1` 與團隊提供的模型 ID。應用程式會自動加上 `/chat/completions`。提示詞可以寫成「請將決議、負責人與期限整理成表格，未提及的項目標為待確認」。

| 管理 API | 為同一個 API 加入多個模型 |
| --- | --- |
| ![團隊與個人 API 列表，打勾的是預設模型](docs/screenshots/models.png) | ![編輯 API 並加入三個模型，金鑰以圓點遮蔽](docs/screenshots/model-editor.png) |

在錄音詳情的「本次总结」選擇這次要用的 API 和模型，不會改動預設值。產生摘要時，逐字稿只會傳給選定的服務。長文分段與合併均使用同一個模型，失敗時也不會自動轉送給其他服務。若想用繁體中文撰寫摘要，請將共用提示詞中的輸出語言改為繁體中文。

## 選擇平台

| 平台 | 轉錄方式 | 使用提示 |
| --- | --- | --- |
| [macOS / Windows](desktop/README.md) | Whisper 或裝置端多人對話模型 | ⌘R / Ctrl+R 開始或停止錄音，⌘F / Ctrl+F 搜尋。 |
| [Android](android/README.md) | Vosk 或裝置端多人對話模型 | 錄音時請保持應用程式在前景，單筆最長 60 分鐘。 |
| [微信小程式](miniprogram/README.md) | 透過微信同聲傳譯外掛，由微信服務處理語音 | 單筆最長 60 秒。外掛無法使用時可貼上逐字稿。 |

首次使用裝置端轉錄需連網下載模型。桌面版使用 Whisper 轉錄還需在系統上安裝 Node.js 24。登入後可同步加密的 API 設定、金鑰與提示詞。[同步伺服器](server/README.md)不接收錄音、逐字稿或摘要。同一裝置上的帳號共用本機筆記，詳見[隱私權說明](docs/PRIVACY.md)。

## 從原始碼啟動桌面版

安裝 Git 和 Node.js 24 後執行下列指令。

```bash
git clone https://github.com/aa24615/ai-voice-note.git
cd ai-voice-note/desktop
npm ci
npm start
```

允許使用麥克風，點選「开始录音」錄幾句話再停止。只需要逐字稿時，可以略過 AI 設定。若要跨裝置同步設定，請先架設[同步服務](server/README.md)，再將設定中的範例網址換成實際位址。

## 開發與發佈

[產品說明](docs/SPEC.md) · [開發規範](docs/DEVELOPMENT.md) · [用戶端行為](docs/CLIENT.md) · [API](docs/API.md) · [加密協定](docs/CRYPTO.md) · [建置與發佈](docs/PACKAGING.md)

macOS 和 Windows 共用 Electron 程式碼。Android 使用 Kotlin 和 Jetpack Compose，微信小程式採用原生開發，選用的同步伺服器使用 Node.js。

在儲存庫根目錄執行契約和版本測試。

```bash
node --test shared/contract.test.js scripts/official-files.test.js scripts/apply-client-version.test.mjs
sh scripts/test-next-version.sh
```

若要在建置時指定同步伺服器，請將下列範例網域換成自己的服務網址。

```bash
node scripts/set-official-server.mjs https://api.your-domain.example
```

每次推送至 `main`，[AI声记 CI](https://github.com/aa24615/ai-voice-note/actions/workflows/ci.yml) 會為 macOS ARM64、Windows x64 與 Android 遞增一次共用版本號。三端建置成功後，DMG、EXE 和已簽署的 APK 將發佈至[同一個 GitHub Release](https://github.com/aa24615/ai-voice-note/releases)。首次推送前請設定 Android 簽署密鑰。微信小程式仍採手動發佈。

專案採用 [MIT 授權條款](LICENSE)。散布軟體或其重要部分時，請保留著作權及授權聲明。[第三方元件、語音模型與線上服務](docs/OPEN_SOURCE.md)各有其使用條款。歡迎參閱[貢獻指南](CONTRIBUTING.md)。
