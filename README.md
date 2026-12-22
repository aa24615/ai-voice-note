<p align="center"><strong>English</strong>  ·  <a href="README.zh-CN.md">简体中文</a>  ·  <a href="README.zh-Hant.md">繁體中文</a>  ·  <a href="README.ja.md">日本語</a>  ·  <a href="README.es.md">Español</a></p>

<p align="center">
  <img src="docs/brand.svg" width="100%" alt="AI声记 · AI Voice Note">
</p>

<h1 align="center">Turn every discussion into action.</h1>

<p align="center"><a href="https://github.com/aa24615/ai-voice-note/releases/latest"><strong>Download</strong></a>  ·  <a href="server/README.md"><strong>Self-host sync</strong></a>  ·  <a href="docs/PRIVACY.md"><strong>Privacy</strong></a>  ·  <a href="LICENSE"><strong>MIT license</strong></a></p>

**AI声记 (AI Voice Note)** is an open-source meeting notebook for macOS, Windows and Android. Record a conversation, identify speakers and check the transcript against the audio. When you want a summary, turn decisions into tasks with owners and deadlines.

| Choose your setup | Where your data goes |
| --- | --- |
| **No server required** | Skip sign-up and the API key. Once you download a speech model, you can record, import, transcribe, replay and search on your device. |
| **Self-hosted sync** | Run the optional server with Docker or Node.js. Devices sync encrypted settings, including API keys and prompts. The sync server receives no recordings, transcripts or summaries. |
| **Your AI or agent** | Connect a local model, an internal agent or a cloud provider. Choose from multiple endpoints and models. When you request a summary, the app sends the transcript and prompt directly to the selected endpoint. |

> **For sensitive meetings**, transcribe on desktop or Android and skip summaries to keep the content on your device. For local summaries, use an on-device endpoint that never forwards requests. Cloud providers receive text, and the WeChat Mini Program uses WeChat for speech recognition.

![Desktop view of a book fair meeting, with the waveform, venue change and two action items](docs/screenshots/summary.png)

*The screenshots show the macOS app with fictional meeting data. The language links switch the documentation. The app interface is in Simplified Chinese.*

## Host your own settings sync

Skip this step for a single device. To reuse AI settings on your computer and phone, run these commands from the repository root. Docker exposes the port on localhost and stores data in a named volume.

```bash
docker build -t ai-voice-note-sync ./server
docker run -d --name ai-voice-note-sync -p 127.0.0.1:8787:8787 -v ai-voice-note-data:/data ai-voice-note-sync
curl -fsS --retry 5 --retry-connrefused http://127.0.0.1:8787/health
```

After the health check, enter `http://127.0.0.1:8787` in **Settings → Server** (设置 → 服务器) on the same computer. For multiple devices, put the service behind an HTTPS reverse proxy. Enter the same root URL without `/api` on each device, then register or sign in under **账号与同步**. You can also [run it with Node.js 24](server/README.md). The sync server neither hosts models nor proxies summary requests.

## Import an existing recording

Choose **Import recording** (导入录音) or drop a file onto the desktop window. Use **⌘O** on macOS or **Ctrl+O** on Windows. On Android, tap **导入录音** next to the record button. The app creates a local copy, names the note after the file and starts transcription. The original stays intact, even if you delete the note.

Import one recording at a time, up to **60 minutes**. Desktop accepts MP3, WAV, M4A, AAC, FLAC, OGG, Opus and WebM up to 256 MiB. Codec support varies by device. In WeChat, select an MP3, M4A, AAC or WAV file up to 50 MiB from a chat. Play it back and paste or type the transcript before generating a summary.

## Check a decision against the recording

“Are volunteers still arriving at nine?” In this book fair meeting, the team moves check-in to **8:30** but keeps the opening at **9:30**. Search for “春季书展” (Spring Book Fair), then drag the playhead to 00:34 and 00:58 to verify both times.

| Find the meeting | Check who said what |
| --- | --- |
| ![A title and date range narrow the list to three recordings](docs/screenshots/filter.png) | ![Editable transcript with timestamps and speakers A, B and C](docs/screenshots/transcript.png) |
| Combine a date range with title or full-text search. Rename recordings or add private remarks. Remarks stay out of the summary request. | Replay a passage and correct names, numbers or speaker labels. Generating a summary saves your edits first. |

## Transcribe locally, then choose where to summarize

On desktop and Android, open **Settings → Transcription → Multiple speakers** (设置 → 语音转写 → 多人对话). Select a model bundle and download source. Let the app estimate the speaker count or specify 2–10 people. Labels A, B and C follow the order of first appearance within one recording. Overlapping speech can lead to mistakes.

<details>
<summary>See the model and download options</summary>

![Local transcription settings with the recommended Chinese model, ModelScope and GitHub, and three speakers](docs/screenshots/speakers.png)

The recommended Chinese bundle is about 104 MiB and the lighter option is about 93 MiB. Sources vary by [bundle](desktop/lib/dialogue-data/dialogue.json). The selection applies to new recordings. Copy any edits you want to keep before retranscribing an older recording.

</details>

## Connect your own model or AI agent

On desktop, open **Settings → AI summaries** (设置 → 智能总结). On Android, choose **设置 → AI 总结接口**. Add an OpenAI-compatible endpoint, enter its base URL and API key, then add one or more model IDs. Each endpoint has a default model. All endpoints share a summary prompt.

If your team’s agent exposes `https://ai.example.com/v1/chat/completions`, enter `https://ai.example.com/v1` and the model ID your team provides. The app appends `/chat/completions`. Try a prompt like “List decisions, owners and deadlines in a table. Mark missing details as unconfirmed.”

| Manage endpoints | Add models to an endpoint |
| --- | --- |
| ![Team and personal endpoints with a check mark beside each default model](docs/screenshots/models.png) | ![An endpoint editor with three model IDs and a masked key](docs/screenshots/model-editor.png) |

The **This summary** (本次总结) selector overrides the default for one recording. When you generate a summary, the app sends the edited transcript to the selected endpoint. Long transcripts use the same model for every section and the final merge. A failure never triggers a retry with a different provider. The default prompt requests Simplified Chinese. Edit it to get summaries in another language.

## Choose a client

| Platform | Transcription | Practical details |
| --- | --- | --- |
| [macOS / Windows](desktop/README.md) | Whisper or local speaker diarization and transcription | ⌘R / Ctrl+R starts or stops recording. ⌘F / Ctrl+F opens search. |
| [Android](android/README.md) | Vosk or local speaker diarization and transcription | Keep the app in the foreground. Each recording can last up to 60 minutes. |
| [WeChat Mini Program](miniprogram/README.md) | WeChat processes speech through its recognition plugin | Up to 60 seconds per recording. Paste a transcript if the plugin is unavailable. |

Download the speech model before the first transcription. Standard Whisper transcription on desktop also requires Node.js 24 on your system. Signing in is optional and syncs encrypted endpoint settings, API keys and the prompt. The [sync server](server/README.md) receives no recordings, transcripts or summaries. Accounts on the same device share the local notebook. See [privacy details](docs/PRIVACY.md).

## Run the desktop app

Install Git and Node.js 24, then run the following commands.

```bash
git clone https://github.com/aa24615/ai-voice-note.git
cd ai-voice-note/desktop
npm ci
npm start
```

Allow microphone access, click **开始录音** to record a short sample, then stop. You can transcribe without an AI endpoint. For cross-device settings sync, deploy the [server](server/README.md) and replace the placeholder URL in Settings.

## Development and distribution

[Product scope](docs/SPEC.md) · [Development](docs/DEVELOPMENT.md) · [Client behavior](docs/CLIENT.md) · [API](docs/API.md) · [Encryption](docs/CRYPTO.md) · [Build and release](docs/PACKAGING.md)

The macOS and Windows apps share an Electron codebase. Android uses Kotlin and Jetpack Compose. The WeChat Mini Program is native, and the optional sync server runs on Node.js.

Run the contract and version checks from the repository root.

```bash
node --test shared/contract.test.js scripts/official-files.test.js scripts/apply-client-version.test.mjs
sh scripts/test-next-version.sh
```

To bundle your sync server URL, replace the example domain below with your own.

```bash
node scripts/set-official-server.mjs https://api.your-domain.example
```

Each push to `main` runs [AI声记 CI](https://github.com/aa24615/ai-voice-note/actions/workflows/ci.yml) once. macOS ARM64, Windows x64 and Android share a version number and appear in [one GitHub Release](https://github.com/aa24615/ai-voice-note/releases) after all three builds succeed. Configure the Android signing secrets before pushing. The WeChat Mini Program remains a manual release.

The [MIT license](LICENSE) allows commercial use, modification and redistribution. Retain the copyright and license notices when distributing the software or substantial portions of it. [Third-party components, speech models and services](docs/OPEN_SOURCE.md) have their own terms. See [how to contribute](CONTRIBUTING.md).
