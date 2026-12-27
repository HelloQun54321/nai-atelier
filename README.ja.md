<div align="center">
  <img src="./public/app-icon.png" width="96" alt="NAI Atelier アイコン" />

  # NAI Atelier

  **NovelAI 向けローカル個人創作工房**

  **[简体中文](./README.md) · [繁體中文](./README.zh-TW.md) · [English](./README.en.md) · [日本語](./README.ja.md) · [한국어](./README.ko.md)**

  **[ソースから起動](#クイックスタート)** · [ソースバージョン](./package.json) · [更新履歴](./CHANGELOG.md) · [AGPL-3.0 ライセンス](./LICENSE)
</div>

---

## 概要

NAI Atelier は Windows、macOS（テスト版）、Android スマートフォンで動作する NovelAI 向けローカル創作工房です。「素材探し → プロンプト組み立て → ライブプレビュー付き生成 → 部分再描画・拡張で微調整 → 再利用可能な資産として保存」という日常の制作サイクルをひとつにつなぎます。

スタイルチェーン、キャラクター、プロンプト断片、永続 Vibe エンコード、コレクション、生成履歴の無劣化原画像はすべて手元の端末に保存されます。通常の探索は **Opus** の無料サイズ・ステップ範囲を基準とし、**Anlas** を消費する操作では事前に見積もりと確認を表示します。[kirafishy/NaiPromptManager](https://github.com/kirafishy/NaiPromptManager) をベースに独自開発・保守しています。

## スクリーンショット

<div align="center">
  <img src="./docs/screenshots/desktop-presets-gallery.webp" width="860" alt="スタイルチェーンとプリセット管理" />
  <p><em>スタイルチェーンとプリセット管理（セーフモードのぼかし適用中）</em></p>
  <img src="./docs/screenshots/desktop-lab-workbench.webp" width="860" alt="4モード生成ラボ" />
  <p><em>4モード生成ワークベンチ</em></p>
  <img src="./docs/screenshots/mobile-presets-gallery.webp" width="300" alt="家庭内LANモバイル操作画面" />
  <p><em>家庭内 Wi-Fi 経由のスマートフォン操作画面</em></p>
</div>

## クイックスタート

### ソースから起動する（推奨）

Windows、macOS、Linux では、`main` ブランチのソースから直接起動できます。新機能や修正はまず `main` に反映し、動作が安定してからデスクトップ版のインストーラーを更新します。

初回は Git と Node.js（24.x 推奨）をインストールし、ターミナルで次のコマンドを順に実行します。

```bash
git clone https://github.com/HelloQun54321/nai-atelier.git
cd nai-atelier
npm ci
npm run dev:local
```

起動が完了したら、ブラウザーで [http://localhost:3000](http://localhost:3000) を開きます。次回からは `nai-atelier` フォルダーで `npm run dev:local` を実行するだけです。Windows ではデスクトップの `NAI Atelier` ショートカットも使えます。

更新するにはサーバーを停止します。プロジェクトのルートで、Windows では `更新 NAI Atelier.bat` をダブルクリックし、macOS と Linux では `sh scripts/update-local.sh` を実行します。

ソースから起動すると、作品と設定は既定でプロジェクト内の `local-data/` に保存されます。インストーラー版とは保存先が異なるため、切り替える前にバックアップしてください。

### その他の利用方法

| 利用形態 | 動作要件 | 始め方 |
| --- | --- | --- |
| **Windows インストーラー版（旧版）** | Windows 10/11 x64（Node.js / Git 不要） | [Releases](https://github.com/HelloQun54321/nai-atelier/releases) から `NAI-Atelier-Setup-*.exe` をダウンロードして実行 |
| **macOS デスクトップ版（テスト中）** | Apple Silicon（M シリーズ） | [ビルドと動作確認の手順（中国語）](./docs/MACOS_DESKTOP.md) |
| **Docker Compose** | Docker Engine、Docker Compose v2、Git | ソースからコンテナをビルドして起動 |
| **独立 Android APK** | Android 8.0+（ARM64） | ビルド済み APK をインストール（詳細は [Android ガイド](./docs/ANDROID_STANDALONE.md)） |

<details>
<summary>Windows 版のインストールと更新</summary>

1. インストーラーを実行して保存先を選択します（Microsoft VC++ x64 ランタイムが未導入の場合は案内が表示されます）。
2. **NAI Atelier** を起動し、「**全体設定 → NovelAI と Anlas**」で公式 `pst-` Key（または共有ゲートウェイ／従量課金 Key）を追加し、「**データとメンテナンス → Tag 補完辞書**」で辞書を更新します。
3. ウィンドウを閉じてもシステムトレイに常駐し、LAN 接続を維持します。完全に終了するにはトレイメニューで「**工房を終了**」を選択します。「アプリの更新」で公開済みのバージョンを確認できます。

</details>

### Docker Compose（ソースからビルド）

NAS や Linux サーバー向けです。ホストに Node.js は不要です。初回の導入時も更新時も、リポジトリのルートで次のコマンドを実行します。

```bash
mkdir -p -m 700 local-data local-cache backups
docker compose up -d --build
```

ホストでは [http://localhost:3000](http://localhost:3000) を、ほかの端末では NAS の LAN 内アドレス（例 `http://192.168.1.20:3000`）を開きます。初回接続時に 4 桁の PIN を求められたら、NAS で `docker compose logs atelier` を実行して確認してください。PIN を含むログは公開しないでください。

**信頼できる LAN 内でのみご利用ください。** 既定ではホストのすべてのネットワークインターフェースでポート 3000 が開きます。インターネットには直接公開しないでください。

作品と設定は `local-data/`、キャッシュとタグ辞書は `local-cache/`、バックアップは `backups/` に保存されます。コンテナユーザー（既定の UID/GID は `1000:1000`）に 3 つのディレクトリへの書き込み権限が必要です。別の一般ユーザーが所有している場合は、リポジトリ直下の `.env` で `ATELIER_UID` と `ATELIER_GID` にそのユーザーの数値 ID を設定し、再ビルドしてください。アプリでバックアップ先を変更した場合は、`compose.override.yaml` で変更先もマウントしてください。

更新時は Git でソースを更新し、`docker compose up -d --build` を実行します。

### 多言語対応とスマートフォン連携
- **5言語切り替え**：「外観とギャラリー → 言語」から簡体字・繁体字・英語・日本語・韓国語へ即座に切り替え可能。内蔵「創作アシスタント」も選択言語で応答しつつ、英語の生成 Tag や資産名は原文を保ちます。
- **家庭内 LAN スマホ操作**：PC と同じ Wi-Fi に接続し、「データとメンテナンス → LAN アクセス」の URL と 4 桁 PIN を入力するだけで全機能をタッチ操作できます（PC 側の通信・プロキシをそのまま利用。カード長押しで下部アクションパネルを表示）。

## 主な機能

- **スタイルチェーン・共有パック・収集ウィンドウ**：画風プロンプト、モジュール、複数キャラクター、パラメータを一括保存。階層フォルダー整理、`.naia` 共有パック（画像プレビュー選択および Vibe・精密参照の同梱対応）、ローカル類似レシピ検出、コピーした画像・ファイル・URL・テキストを自動収録する Windows フローティング収集ウィンドウを搭載。
- **Style Roll（絵師ランダム抽選）**：全絵師辞書または選択したスタイルチェーンからランダムに組み合わせを抽選・生成。固定タグ、ブロック、お気に入り倍率・最低枠、12色ウェイト比率バー、画師ライブラリー共通プリセットに対応。
- **4モード生成ラボ**：**テキストから画像・画像から画像・部分再描画（フォーカス再描画既定オン）・拡張描画（32px 境界なじませ）**を統合。全文／カテゴリ別編集の切り替え、プロンプト整理・ローカル Tag 校正、複数キャラクター座標配置、永続 Vibe・精密参照管理、リアルタイム経過秒数とバッチ待機列を備えています。 ラボの「制作履歴」で分岐をたどり、画像と設定の違いを確認できます。「ここから続ける」を選ぶまで、編集中の内容は変わりません。
- **プロンプトライブラリと二言語 Tag カプセル**：自由なフォルダー階層と 16 種の固定用途タグを分離管理。`@名前` 補完、カスタムキャラクターとの双方向連携、AI 抽出・組み合わせ生成に対応。括弧／数値ウェイト相互変換、隙間クリック挿入、ダブルクリック編集、非破壊の削除・ミュートモードを搭載。
- **絵師・キャラ辞書、外部ギャラリー、ローカル WD Tagger**：V4.5 および 7 分割 V5 絵師サンプルパック（54,880 名対応、カード別切替・その場でストリーミング補完生成）、衣装差分の折りたたみ表示に対応。**AITag・法典・Pixiv・Danbooru** と統合 **コレクション**、CPU で動作するオフライン **WD Tagger** 画像タグ推定を内蔵（私用 HTTPS リバースプロキシ利用時は設定画面または `/api/lan/tagger-remote-access` で許可オリジンを登録可能）。
- **内蔵「創作アシスタント」**：DeepSeek、OpenAI、Anthropic、Gemini など 30 社以上の API に接続。6 種のディレクトリ操作、会話ごとの履歴保護と赤緑差分カードによる安全なプロンプト編集、未登録 Tag の自動中国語訳補完、待機列制御や連続 Roll 実行に対応（読み取り専用／標準／フルアクセスの3段階権限）。
- **マルチ Key 保管庫・Key プール・Liquid Glass テーマ**：公式直結・共有ゲートウェイ（ストリーミング途中表示・個人枠リング・回復予測時間対応）・従量課金チャネルを管理し、満タン率優先で自動ローテーションする **Key プール**に対応。セーフモードぼかし、共有時メタデータ消去、**Liquid Glass** テーマを備えています。

## ローカルデータとバックアップ

| 利用形態 | データ保存先 | バックアップ方法 |
| --- | --- | --- |
| **ソースから起動** | `<プロジェクトルート>/local-data/` | 設定画面の一括バックアップ、またはサーバー停止後に `local-data/` をコピー |
| **Windows インストーラー版** | `%LOCALAPPDATA%\NAI Atelier\workspace\local-data` | 設定画面の「重要データのバックアップ」、またはトレイから終了後に `local-data` を丸ごとコピー |
| **macOS テスト版** | `~/Library/Application Support/NAI Atelier/workspace/local-data` | 設定からバックアップするか、`⌘Q` で終了してから `local-data` をコピー |
| **Docker Compose** | ホストの `./local-data/` | 一括バックアップは既定でホストの `./backups/` に保存され、コンテナの再作成後も残ります。別のドライブにもコピーを保管してください。 |
| **独立 Android** | アプリ専用領域（PC とは独立） | **アンインストールすると専用データが消去されます**。事前に設定画面からパスワード付き `.naiatelier` バックアップを書き出してください |

> ⚠️ `wrangler.toml` 内の `database_id`・`database_name`・`bucket_name` はローカル DB の識別キーです。変更すると空の新しい DB が読み込まれるため書き換えないでください。

## 連携と謝辞

- SillyTavern 拡張 [st-chatu8](https://github.com/damoshen123/st-chatu8) とのスタイルチェーン・Vibe・履歴ゼロコピー同期および `st-chatu` 共有待機列に対応（詳細は [ブリッジガイド](./docs/SILLYTAVERN_BRIDGE.md)）。
- [kirafishy/NaiPromptManager](https://github.com/kirafishy/NaiPromptManager)（MIT）、[@ffdkj](https://github.com/ffdkj)、[@AgIzT/NovelAI-Tag](https://github.com/AgIzT/NovelAI-Tag)（法典図鑑のオンライン読み取り専用連携は [AgIzT/NovelAI-Tag#53](https://github.com/AgIzT/NovelAI-Tag/issues/53) にて許諾取得済み・原作者／貢献者表記と出典リンクを保持）、[@Aaalice233/Aaalice_NAI_Launcher](https://github.com/Aaalice233/Aaalice_NAI_Launcher)、[@damoshen123/st-chatu8](https://github.com/damoshen123/st-chatu8)、[@baibai-git/ST-BaiBai-Image](https://github.com/baibai-git/ST-BaiBai-Image)、[@sdnwls/nai-style-lab](https://github.com/sdnwls/nai-style-lab)、[@yexi-by/dsh-unrestricted](https://github.com/yexi-by/dsh-unrestricted)、[@clanso](https://github.com/clanso)、[@jonigata/FramePlanner2](https://github.com/jonigata/FramePlanner2)（MIT）、[@YILING0013/novelai_local_web](https://github.com/YILING0013/novelai_local_web)（GNU AGPL-3.0：折れ線コマ分割・辺ドラッグ・等間隔スマートスナップ・重ねコマ枠の幾何設計および制作履歴の分岐・設定比較の着想）、[@new-sankaku/manga-editor-desu](https://github.com/new-sankaku/manga-editor-desu)（GPL-3.0）、[SmilingWolf WD Tagger](https://huggingface.co/SmilingWolf/wd-vit-tagger-v3) に感謝いたします。
