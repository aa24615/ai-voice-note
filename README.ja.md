<p align="center"><img src="desktop/renderer/mark.svg" width="76" alt="AI声记"></p>

# AI声记

[English](README.md) · [简体中文](README.zh-CN.md) · [繁體中文](README.zh-Hant.md) · **日本語** · [Español](README.es.md)

**話し合いを、次の行動へ。**

AI声记 は、会議やインタビューを録音して文字に起こせる無料で使えるオープンソースのノートアプリです。音声を聞き直しながら発言内容を修正し、好きな AI モデルで決定事項や担当者、期限をまとめられます。**録音とノートは端末に保存され、アカウント登録は不要です。**

[デスクトップ版](desktop/README.md) · [Android](android/README.md) · [WeChat ミニプログラム](miniprogram/README.md) · [同期サーバー](server/README.md) · [プライバシー](docs/PRIVACY.md) · [MIT ライセンス](LICENSE)

![春のブックフェアの打ち合わせ。音声の波形、会場変更の決定、担当者別の作業が表示されている](docs/screenshots/summary.png)

*画面は macOS 版で、架空の会議を例にしています。言語リンクで切り替わるのはこの説明文です。アプリの表示言語は中国語（簡体字）です。*

## 録音ファイルを取り込む

デスクトップ版では右上の「导入录音」をクリックするか、ファイルをウィンドウにドロップします。Mac では **⌘O**、Windows では **Ctrl+O** も使えます。Android では録音ボタンの横の「导入录音」をタップします。端末にコピーが保存され、ファイル名をタイトルにしたノートが作成されて文字起こしが始まります。ノートを削除しても元のファイルは残ります。

1 回に 1 件、最長 **60 分** です。デスクトップ版は 256 MiB までの MP3、WAV、M4A、AAC、FLAC、OGG、Opus、WebM に対応します。再生できる形式は端末によって異なります。WeChat ミニプログラムではチャットから 50 MiB までの MP3、M4A、AAC、WAV を選べます。要約するには音声を聞いて文字を入力するか、文字起こしを貼り付けてください。

## 録音に戻って決定事項を確かめる

「ボランティアは予定どおり9時集合ですか？」この打ち合わせでは、集合時刻を **8時30分** に早め、開場は **9時30分** のままにしました。「春季书展」で検索し、波形をドラッグして 00:34 と 00:58 付近を聞けば、両方の時刻を確認できます。

| 会議を探す | 発言を確認する |
| --- | --- |
| ![タイトルと日付の範囲で録音を3件に絞り込んだ画面](docs/screenshots/filter.png) | ![タイムスタンプと話者 A、B、C が付いた編集可能な文字起こし](docs/screenshots/transcript.png) |
| タイトル検索や全文検索と日付の絞り込みを併用できます。録音名の変更やメモの追加も可能です。メモは要約サービスに送信されません。 | 時刻を手がかりに音声を聞き直し、人名や数字、話者の誤りを修正します。要約の生成前に編集内容が保存されます。 |

## 端末で文字に起こし、要約先を選ぶ

デスクトップ版と Android 版では「设置 → 语音转写 → 多人对话」でモデルの組み合わせとダウンロード元を選びます。話者数は自動判定のほか、2〜10人の範囲で指定できます。話者記号は録音ごとに発言順で A、B、C と割り当てられます。声が重なる箇所は音声と照らし合わせてください。

<details>
<summary>音声モデルとダウンロード元の設定を見る</summary>

![中国語の推奨モデル、ModelScope と GitHub、話者3人を選んだ設定画面](docs/screenshots/speakers.png)

中国語の推奨セットは約104 MiB、軽量版は約93 MiBです。ダウンロード元は[モデルの組み合わせ](desktop/lib/dialogue-data/dialogue.json)によって異なります。設定は次の録音から有効です。以前の録音を再度文字に起こすと元のテキストが上書きされるため、必要な内容は先にコピーしてください。

</details>

「设置 → 智能总结」で OpenAI 互換の接続先を追加します。ベース URL と API キーを入力し、使いたいモデルの ID を登録します。接続先ごとに既定のモデルを指定できます。要約用のプロンプトは共通です。

| 接続先の一覧 | 同じ接続先に複数のモデルを登録 |
| --- | --- |
| ![チーム用と個人用の接続先。既定のモデルにチェックが付いている](docs/screenshots/models.png) | ![3つのモデル ID と伏せ字の API キーが表示された編集画面](docs/screenshots/model-editor.png) |

録音の詳細画面で「本次总结」から今回使う接続先とモデルを選んでも、既定の設定は変わりません。要約を実行すると、編集済みテキストが選択した接続先に送られます。長文の分割処理と統合には同じモデルを使い、失敗しても別のサービスへ自動転送しません。日本語で要約するには、共通プロンプトの出力言語を日本語に変更してください。

## 対応環境

| 環境 | 文字起こし | 使い方 |
| --- | --- | --- |
| [macOS / Windows](desktop/README.md) | Whisper または端末内での話者分離と音声認識 | ⌘R / Ctrl+R で録音開始・停止、⌘F / Ctrl+F で検索。 |
| [Android](android/README.md) | Vosk または端末内での話者分離と音声認識 | 録音中はアプリを前面に表示してください。1回最長60分です。 |
| [WeChat ミニプログラム](miniprogram/README.md) | プラグイン経由で WeChat が音声を処理 | 1回最長60秒です。プラグインが使えない場合はテキストを貼り付けられます。 |

端末内で使うモデルは初回にダウンロードします。ログインすると接続先の設定、API キー、プロンプトを暗号化して同期できます。[同期サーバー](server/README.md)に録音や文字起こし、要約は送られません。同じ端末ではアカウントを切り替えてもノートは共通です。[プライバシーの詳細](docs/PRIVACY.md)

## ソースから起動する

Git と Node.js 24 をインストールし、次のコマンドを実行します。

```bash
git clone https://github.com/aa24615/ai-voice-note.git
cd ai-voice-note/desktop
npm ci
npm start
```

マイクへのアクセスを許可し、「开始录音」を押して数秒話してから停止します。文字起こしだけなら AI の接続設定は不要です。設定の同期には[サーバー](server/README.md)を用意し、設定画面のサンプル URL を実際の接続先に変更してください。

## 開発と配布

[製品仕様](docs/SPEC.md) · [開発規約](docs/DEVELOPMENT.md) · [クライアント仕様](docs/CLIENT.md) · [API](docs/API.md) · [暗号化](docs/CRYPTO.md) · [ビルドと配布](docs/PACKAGING.md)

macOS 版と Windows 版は Electron のコードを共有しています。Android 版は Kotlin と Jetpack Compose、WeChat ミニプログラムはネイティブ実装です。任意で導入できる同期サーバーは Node.js で動作します。

リポジトリのルートで共通仕様とバージョンのテストを実行します。

```bash
node --test shared/contract.test.js scripts/official-files.test.js scripts/apply-client-version.test.mjs
sh scripts/test-next-version.sh
```

ビルドに同期先を組み込む場合は、下記のドメインを置き換えてください。

```bash
node scripts/set-official-server.mjs https://api.your-domain.example
```

[GitHub Actions](https://github.com/aa24615/ai-voice-note/actions/workflows/release.yml) と [CNB](https://cnb.cool/zyan2026/ai-tingji) でクライアント別にリリースできます。[デスクトップ版のビルド](https://github.com/aa24615/ai-voice-note/actions/workflows/desktop.yml)では Windows x64 と macOS ARM64 を個別または同時に選択し、**Artifacts** からダウンロードできます。公開時は `client=desktop` を選び、`desktop_target` を指定します。署名鍵やそれを含む履歴は公開しないでください。

[MIT ライセンス](LICENSE)で配布しています。ソフトウェアの全部または重要な部分を配布する際は、著作権表示と許諾文を含めてください。[外部ライブラリ、音声モデル、サービス](docs/OPEN_SOURCE.md)にはそれぞれの利用条件があります。[コントリビューションガイド](CONTRIBUTING.md)
