<p align="center"><img src="desktop/renderer/mark.svg" width="76" alt="AI声记"></p>

# AI声记

[English](README.md) · [简体中文](README.zh-CN.md) · **繁體中文** · [日本語](README.ja.md) · [Español](README.es.md)

**讓每一句討論，都轉化為行動。**

AI声记 是一款免費且開放原始碼的錄音筆記工具。會議結束後，你可以重聽錄音、依發言人校對逐字稿，再選擇 AI 模型整理決議、負責人與期限。**錄音和筆記保留在裝置上，免註冊即可使用。**

[桌面版](desktop/README.md) · [Android](android/README.md) · [微信小程式](miniprogram/README.md) · [自架同步服務](server/README.md) · [隱私權說明](docs/PRIVACY.md) · [MIT 授權條款](LICENSE)

![桌面版顯示春季書展籌備會的錄音波形、場地變更與兩項待辦事項](docs/screenshots/summary.png)

*畫面擷取自 macOS 版，會議內容為虛構範例。語言連結只會切換說明文件，應用程式介面為簡體中文。*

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

在「設定 → 智慧摘要」新增相容於 OpenAI 的 API，填入網址和金鑰，再逐一加入模型 ID。每個 API 都能指定預設模型，所有 API 共用摘要提示詞。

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

首次使用裝置端轉錄需連網下載模型。登入後可同步加密的 API 設定、金鑰與提示詞。[同步伺服器](server/README.md)不接收錄音、逐字稿或摘要。同一裝置上的帳號共用本機筆記，詳見[隱私權說明](docs/PRIVACY.md)。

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

[GitHub Actions](https://github.com/aa24615/ai-voice-note/actions/workflows/release.yml) 與 [CNB](https://cnb.cool/zyan2026/ai-tingji) 可分別發佈各用戶端。[桌面打包流程](https://github.com/aa24615/ai-voice-note/actions/workflows/desktop.yml)可分別或同時建置 Windows x64、macOS ARM64 安裝檔，完成後可從 **Artifacts** 下載。正式發佈時選擇 `client=desktop` 並設定 `desktop_target`。請勿公開簽署金鑰或包含金鑰的歷史紀錄。

專案採用 [MIT 授權條款](LICENSE)。散布軟體或其重要部分時，請保留著作權及授權聲明。[第三方元件、語音模型與線上服務](docs/OPEN_SOURCE.md)各有其使用條款。歡迎參閱[貢獻指南](CONTRIBUTING.md)。
