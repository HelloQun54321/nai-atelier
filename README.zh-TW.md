<div align="center">
  <img src="./public/app-icon.png" width="96" alt="NAI Atelier 工坊圖示" />

  # NAI Atelier

  **面向 NovelAI 的個人本地創作工坊**

  **[简体中文](./README.md) · [繁體中文](./README.zh-TW.md) · [English](./README.en.md) · [日本語](./README.ja.md) · [한국어](./README.ko.md)**

  **[從原始碼啟動](#快速上手)** · [自行建置安裝檔](#自行建置安裝檔) · [原始碼版本](./package.json) · [更新紀錄](./CHANGELOG.md) · [AGPL-3.0 授權](./LICENSE)
</div>

---

## 專案介紹

NAI Atelier 是執行於個人電腦或 Android 手機上的 NovelAI 本地創作工坊，將「尋找參考靈感 → 組合提示詞 → 生成與即時預覽 → 局部精修擴圖 → 沉澱為個人資產」串成順手的一體化流程。

所有風格串、角色、提示詞片段、永久 Vibe 編碼與歷史無損原圖均保存在你自己的裝置上。常規探索預設貼合 **Opus** 訂閱的免費面積與步數範圍；遇到需消耗 **Anlas** 點數的操作時，提前顯示估算並二次確認。本專案基於 [kirafishy/NaiPromptManager](https://github.com/kirafishy/NaiPromptManager) 二次開發並獨立維護。

## 界面預覽

<div align="center">
  <img src="./docs/screenshots/desktop-presets-gallery.webp" width="860" alt="風格串與預設庫" />
  <p><em>風格串與預設庫（展示截圖已開啟安全防窺模糊）</em></p>
  <img src="./docs/screenshots/desktop-lab-workbench.webp" width="860" alt="生圖實驗室" />
  <p><em>四大模式生圖實驗室</em></p>
  <img src="./docs/screenshots/mobile-presets-gallery.webp" width="300" alt="手機區域網路觸控界面" />
  <p><em>手機區域網路雙欄瀑布流</em></p>
</div>

## 快速上手

### 直接執行原始碼（推薦）

Windows、macOS 和 Linux 使用者都可以直接執行原始碼。新功能和修正會先合併到 `main`，等版本穩定後再更新桌面安裝程式。

首次使用請先安裝 Git 和 Node.js（建議 24.x），然後在終端機依序執行以下指令。

```bash
git clone https://github.com/HelloQun54321/nai-atelier.git
cd nai-atelier
npm ci
npm run dev:local
```

終端機顯示就緒後，在瀏覽器開啟 [http://localhost:3000](http://localhost:3000)。之後只需在 `nai-atelier` 目錄執行 `npm run dev:local`。Windows 使用者也可以按兩下桌面的 `NAI Atelier` 捷徑。

更新前請先停止服務。Windows 使用者在專案根目錄按兩下 `更新 NAI Atelier.bat`，macOS 和 Linux 使用者則在同一目錄執行 `sh scripts/update-local.sh`。

原始碼版預設將作品與設定存放在專案目錄下的 `local-data/`，與安裝版分開。切換版本前請先備份。

### 自行建置安裝檔

展開需要的項目，將第一段指令複製給能操作本機終端機的 AI Agent，或依下方指令手動建置。桌面版只會針對本機系統與 Node.js 架構打包。

<details>
<summary><strong>Windows 安裝版（EXE）</strong></summary>

在 Windows 10/11 x64 上建置，會產生可選擇安裝目錄的 EXE 及同名 `.sha256` 校驗檔。

**交給 AI Agent**

```text
請只建置 NAI Atelier 的 Windows x64 EXE 安裝程式。
https://github.com/HelloQun54321/nai-atelier.git
確認本機是 Windows x64，準備 Git、Node.js 24 和 npm。
將這個儲存庫的 main 分支複製到新的獨立目錄，閱讀 README.md 和 docs/WINDOWS_DESKTOP.md。
僅在本次終端機工作階段設定 NAI_NO_DESKTOP_SHORTCUT=1。
在儲存庫根目錄依序執行 npm ci 和 npm run build:desktop。
用同名的 .sha256 校驗 release/ 內的安裝檔，告訴我 EXE 的絕對路徑。
發生錯誤時，請先檢查環境和相依套件，不要修改原始碼或版本號。
只在本機建置。保留既有資料，不提交程式碼，不安裝、上傳或發佈應用程式。
```

**手動建置**

準備 Git、Node.js 24 和 npm，在新的空目錄中開啟 PowerShell。

```powershell
git clone --branch main https://github.com/HelloQun54321/nai-atelier.git .
$env:NAI_NO_DESKTOP_SHORTCUT = '1'
npm ci
npm run build:desktop
```

**輸出位置** `release/NAI-Atelier-Setup-<版本>-x64.exe`

[Windows 桌面版說明](./docs/WINDOWS_DESKTOP.md)

</details>

<details>
<summary><strong>Windows 免安裝版（完整資料夾）</strong></summary>

在 Windows 10/11 x64 上建置。請保留整個 `win-unpacked` 資料夾，執行裡面的 `NAI Atelier.exe`。只複製 EXE 無法啟動。

**交給 AI Agent**

```text
請只建置 NAI Atelier 的 Windows x64 免安裝資料夾，略過安裝程式。
https://github.com/HelloQun54321/nai-atelier.git
確認本機是 Windows x64，準備 Git、Node.js 24 和 npm。
將這個儲存庫的 main 分支複製到新的獨立目錄，閱讀 README.md 和 docs/WINDOWS_DESKTOP.md。
僅在本次終端機工作階段設定 NAI_NO_DESKTOP_SHORTCUT=1。
在儲存庫根目錄依序執行 npm ci 和 npm run build:desktop:dir。
檢查 release/win-unpacked/ 裡的 NAI Atelier.exe 和 resources/，告訴我整個資料夾的絕對路徑。
發生錯誤時，請先檢查環境和相依套件，不要修改原始碼或版本號。
只在本機建置。保留既有資料，不提交程式碼，不安裝、上傳或發佈應用程式。
```

**手動建置**

準備 Git、Node.js 24 和 npm，在新的空目錄中開啟 PowerShell。

```powershell
git clone --branch main https://github.com/HelloQun54321/nai-atelier.git .
$env:NAI_NO_DESKTOP_SHORTCUT = '1'
npm ci
npm run build:desktop:dir
```

**輸出位置** `release/win-unpacked/`

[Windows 桌面版說明](./docs/WINDOWS_DESKTOP.md)

</details>

<details>
<summary><strong>macOS 安裝檔（DMG 和 ZIP）</strong></summary>

在 Mac 上建置，一次產生 DMG 和 ZIP。兩者包含相同的應用程式，擇一安裝即可。

macOS 版仍在測試中，已在 Apple Silicon 上驗證，Intel Mac 尚未驗證。應用程式使用臨時簽章，尚未經過 Apple 公證。

**交給 AI Agent**

```text
請只建置適合本機的 NAI Atelier macOS 安裝檔，指令碼會同時產生 DMG 和 ZIP。
https://github.com/HelloQun54321/nai-atelier.git
確認本機是 Mac，準備 Git、npm 及符合晶片架構的 Node.js 24（arm64 或 x64）。
將這個儲存庫的 main 分支複製到新的獨立目錄，閱讀 README.md 和 docs/MACOS_DESKTOP.md。
在儲存庫根目錄依序執行 npm ci 和 npm run build:desktop。
以各自的 .sha256 校驗 release/ 內的 DMG 和 ZIP，告訴我兩個檔案的絕對路徑。
發生錯誤時，請先檢查環境和相依套件，不要修改原始碼或版本號。
只在本機建置。保留既有資料，不提交程式碼，不安裝、上傳或發佈應用程式。
```

**手動建置**

準備 Git、npm 和符合晶片架構的 Node.js 24，在新的空目錄中開啟終端機。

```bash
git clone --branch main https://github.com/HelloQun54321/nai-atelier.git .
npm ci
npm run build:desktop
```

**輸出位置** `release/NAI-Atelier-<版本>-mac-<架構>.dmg` 和同名 `.zip`

[macOS 桌面版說明](./docs/MACOS_DESKTOP.md)

</details>

<details>
<summary><strong>macOS 應用程式（APP）</strong></summary>

在 Mac 上直接產生 `NAI Atelier.app`，略過 DMG 和 ZIP。可將整個應用程式拖到「應用程式」資料夾。

macOS 版仍在測試中，已在 Apple Silicon 上驗證，Intel Mac 尚未驗證。應用程式使用臨時簽章，尚未經過 Apple 公證。

**交給 AI Agent**

```text
請只為這台 Mac 建置 NAI Atelier.app，略過 DMG 和 ZIP。
https://github.com/HelloQun54321/nai-atelier.git
確認本機是 Mac，準備 Git、npm 及符合晶片架構的 Node.js 24（arm64 或 x64）。
將這個儲存庫的 main 分支複製到新的獨立目錄，閱讀 README.md 和 docs/MACOS_DESKTOP.md。
在儲存庫根目錄依序執行 npm ci 和 npm run build:desktop:dir。
檢查 release/ 內 NAI Atelier.app 的簽章和執行檔架構，告訴我應用程式的絕對路徑。
發生錯誤時，請先檢查環境和相依套件，不要修改原始碼或版本號。
只在本機建置。保留既有資料，不提交程式碼，不安裝、上傳或發佈應用程式。
```

**手動建置**

準備 Git、npm 和符合晶片架構的 Node.js 24，在新的空目錄中開啟終端機。

```bash
git clone --branch main https://github.com/HelloQun54321/nai-atelier.git .
npm ci
npm run build:desktop:dir
```

**輸出位置** Apple Silicon 為 `release/mac-arm64/NAI Atelier.app`，Intel 為 `release/mac/NAI Atelier.app`

[macOS 桌面版說明](./docs/MACOS_DESKTOP.md)

</details>

<details>
<summary><strong>Android 獨立版（ARM64 APK，使用 Windows 建置）</strong></summary>

目前的指令碼使用 Windows 建置，適用於 Android 8.0 以上的 ARM64 裝置。請準備 JDK 21、Android SDK 36 和 Build Tools 36.0.0，並設定 `JAVA_HOME` 和 `ANDROID_HOME`。

**請備份簽章檔案。** 首次建置會產生 `.android-build/atelier-release.jks` 和 `.android-build/signing.properties`，請將兩個檔案一起存放在私人空間。簽章不同的 APK 無法覆蓋安裝。

**交給 AI Agent**

```text
請只建置 NAI Atelier 的 Android ARM64 正式版 APK。
https://github.com/HelloQun54321/nai-atelier.git
在 Windows 上準備 Git、Node.js 24、npm、JDK 21、Android SDK 36 和 Build Tools 36.0.0。
檢查 JAVA_HOME 和 ANDROID_HOME。
將這個儲存庫的 main 分支複製到新的獨立目錄，閱讀 README.md 和 docs/ANDROID_STANDALONE.md。
僅在本次終端機工作階段設定 NAI_NO_DESKTOP_SHORTCUT=1。
請先確認是首次建置還是覆蓋更新。首次建置可自動產生簽章，提醒我妥善備份以下兩個檔案。
覆蓋更新時將原本的 atelier-release.jks 和 signing.properties 放回 .android-build/。
若缺少任一檔案或 atelierAndroidBuild 未高於已安裝版本的建置編號，請停止更新，不要另建簽章。
請勿顯示或上傳簽章檔案內容。
在儲存庫根目錄依序執行 npm ci 和 npm run build:android。
驗證 release/ 內 APK 的簽章和 ARM64 架構，告訴我 APK 的絕對路徑。
發生錯誤時，請先檢查環境和相依套件，不要修改原始碼或版本號。
只在本機建置。保留既有資料，不提交程式碼，不安裝、上傳或發佈應用程式。
```

**手動建置**

準備 Git、Node.js 24 和 npm，在新的空目錄中開啟 PowerShell。

```powershell
git clone --branch main https://github.com/HelloQun54321/nai-atelier.git .
```

首次建置可直接繼續。覆蓋更新時，請先將原本的兩個簽章檔案放回 `.android-build/`，並確認 `android/gradle.properties` 中的 `atelierAndroidBuild` 高於已安裝版本的建置編號。

```powershell
$env:NAI_NO_DESKTOP_SHORTCUT = '1'
npm ci
npm run build:android
```

**輸出位置** `release/NAI-Atelier-<版本>-android-arm64.apk`

[Android 獨立版說明](./docs/ANDROID_STANDALONE.md)

</details>

### 其他部署方式

<a name="docker-compose從原始碼建構"></a>

<details>
<summary><strong>Docker Compose（NAS / Linux）</strong></summary>

請先準備 Git、Docker Engine 和 Docker Compose v2。

適用於 NAS 或 Linux 伺服器，主機無需安裝 Node.js。首次部署和升級舊版時，請在儲存庫根目錄執行以下指令。

```bash
mkdir -p -m 700 local-data local-cache backups
docker compose up -d --build
```

在主機開啟 [http://localhost:3000](http://localhost:3000)，其他裝置請使用 NAS 的區域網路位址，例如 `http://192.168.1.20:3000`。首次連線若需要四位數 PIN，請在 NAS 執行 `docker compose logs atelier` 查看。請勿公開含有 PIN 的記錄。

**僅限可信任的區域網路。** 預設會在主機的所有網路介面開放連接埠 3000，請勿直接對外網開放。

`local-data/` 存放作品和設定，`local-cache/` 存放快取和詞庫，`backups/` 存放一鍵備份。請讓容器使用者（預設 UID/GID 為 `1000:1000`）可寫入這三個目錄。若目錄屬於其他一般使用者，請在儲存庫根目錄的 `.env` 中將 `ATELIER_UID` 和 `ATELIER_GID` 設為該使用者的數字 ID 後重新建構。若變更工坊內的備份路徑，請在 `compose.override.yaml` 另行掛載對應目錄。

透過 Git 更新原始碼後，執行 `docker compose up -d --build` 重新建構並更新容器。

</details>

<details>
<summary><strong>歷史發行版本（Windows EXE）</strong></summary>

可在 [GitHub Releases](https://github.com/HelloQun54321/nai-atelier/releases) 下載先前發佈的 `NAI-Atelier-Setup-*.exe`，適用於 Windows 10/11 x64。安裝版內含執行環境，無須安裝 Node.js 和 Git，功能可能落後於 `main`。

1. 執行安裝程式並選擇安裝目錄（若缺少 Microsoft VC++ x64 執行階段，精靈會引導前往官網安裝）。
2. 從桌面捷徑開啟 **NAI Atelier**，於「**全局設定 → NovelAI 與 Anlas**」新增官方 `pst-` Key（或拼車成員閘道／按次渠道 Key），並於「**資料與維護 → Tag 補全詞庫**」點擊「更新詞庫」。
3. 關閉視窗後，工坊會留在系統匣並繼續提供區域網路服務。要完全結束，請在系統匣選取「**退出工坊**」。可在「應用更新」查看已發佈的版本。

</details>

### 多語言與手機連線
- **五語切換**：「全局設定 → 外觀與畫廊 → 語言」支援簡中、繁中、English、日本語、한국어 即時切換；內建「創作助手」下一輪對話自動跟隨所選語言，並保留英文生圖 Tag 與資產原名。
- **家庭區域網路手機操控**：手機連上與電腦相同的 Wi-Fi，於「資料與維護 → 局域網訪問」複製位址並輸入 4 位 PIN 碼即可全功能操控（生圖直接走電腦網路代理，免配手機代理；長按圖片喚出底部操作面板）。

## 核心功能亮點

- **風格串、分享包與剪貼簿收集**：完整保存畫風正負面詞、風格模組、多角色與採樣參數；支援無限層級資料夾、`.naia` 批次分享包（含看圖挑款預覽與 Vibe／精準參考隨包遷移）、本地畫師與權重「查找相似」，以及 Windows 置頂三模式收集懸浮窗（自動收錄複製的圖片、檔案、連結或提示詞文本）。
- **Roll 串隨機探索**：從完整畫師詞庫或自選本地風格串來源隨機抽卡出圖，支援鎖定必出畫師、全域屏蔽、收藏倍率／保底加權及 12 色權重佔比色帶，與畫師庫共用生成預設。
- **四大生圖實驗室**：整合 **文生圖、圖生圖、局部重繪（預設聚焦重繪）、擴圖（32px 接縫過渡）**，支援整段或分類編輯、一鍵整理提示詞、本地詞庫校對 Tag、多角色構圖定位、永久 Vibe 與精準參考管理，以及支援批次排隊與即時秒表的居中生成列。 在實驗室頂欄開啟「創作軌跡」，可以瀏覽版本分支、比對圖片與參數。選「從這裡繼續」才會載入草稿。
- **提示詞庫與雙語 Tag 膠囊**：5 大根類自由目錄樹搭配系統固定 16 類用途 Tag，支援 `@名稱` 快速補全、角色庫自訂角色雙向投影、AI 提取分類與生成搭配；翻譯區支援括號／數值雙模精確調權、點擊間隙插入、雙擊改詞及不拆權重組的刪除／屏蔽模式。
- **畫師庫、角色庫與外部素材**：支援 V4.5 與 V5 七分片畫師樣張圖包（覆蓋 54,880 位畫師，單卡切版本與原地串流補圖）、角色同族服裝變體折疊與連動收藏；聚合 **AITag、所長法典、Pixiv、Danbooru** 與全局 **收藏庫**，並內建本地 CPU **WD Tagger** 圖片反推（零點數消耗；自用 HTTPS 反代可透過頁面或 `/api/lan/tagger-remote-access` 配置允許來源）。
- **內建創作助手**：支援接入 DeepSeek、OpenAI、Anthropic、Gemini 等 30+ 模型服務，直接讀寫工坊六大目錄樹、修改提示詞（附多版本舊稿保護、紅綠差異撤回與自動靜默補齊中文譯文）、控制隊列與自動執行連續 Roll，提供三檔權限與可編輯破限模式。
- **多密鑰保管箱與 Key 池輪詢**：支援官方直連、拼車成員閘道（支援串流預覽、個人配額圓環與回滿時間）與按次渠道；多把密鑰可開啟 **Key 池自動輪詢**（滿圈率優先、發車零阻塞、出圖後背景靜默刷新，耗盡或需扣點數時立即停下提示）。

## 本地資料與備份

| 執行方式 | 資料目錄 | 備份方式 |
| --- | --- | --- |
| **原始碼版** | `<專案根目錄>/local-data/` | 設定頁一鍵備份，或停止服務後複製 `local-data/` |
| **Windows 安裝版** | `%LOCALAPPDATA%\NAI Atelier\workspace\local-data` | 設定頁「重要資料備份」一鍵備份，或完全退出工坊後複製 `local-data` |
| **macOS 測試版** | `~/Library/Application Support/NAI Atelier/workspace/local-data` | 在設定中一鍵備份，或按 `⌘Q` 結束後複製 `local-data` |
| **Docker Compose** | 主機的 `./local-data/` | 一鍵備份預設寫入主機的 `./backups/`，重建容器後仍會保留。建議另存一份至其他磁碟。 |
| **獨立 Android** | 手機應用私有目錄（與電腦獨立） | **解除安裝會清除私有資料**，請先於「資料與維護」設密碼匯出 `.naiatelier` 加密備份 |

> ⚠️ 請勿修改 `wrangler.toml` 中的 `database_id`、`database_name` 與 `bucket_name` 定位鍵，否則程式會載入全新空資料庫。

## 生態互通與致謝

- 內建 SillyTavern 連接器與 [st-chatu8](https://github.com/damoshen123/st-chatu8) 雙向同步風格串、Vibe 與生圖歷史，並支援 `st-chatu` 拼車公共佇列（詳見 [橋接指南](./docs/SILLYTAVERN_BRIDGE.md)）。
- 感謝 [kirafishy/NaiPromptManager](https://github.com/kirafishy/NaiPromptManager)、[@ffdkj](https://github.com/ffdkj) 中英詞庫、[@AgIzT/NovelAI-Tag](https://github.com/AgIzT/NovelAI-Tag)（所長法典線上唯讀接入已獲授權 [AgIzT/NovelAI-Tag#53](https://github.com/AgIzT/NovelAI-Tag/issues/53)，完整保留原作者／貢獻者署名與來源連結）、[@Aaalice233/Aaalice_NAI_Launcher](https://github.com/Aaalice233/Aaalice_NAI_Launcher)、[@damoshen123/st-chatu8](https://github.com/damoshen123/st-chatu8)、[@baibai-git/ST-BaiBai-Image](https://github.com/baibai-git/ST-BaiBai-Image)、[@sdnwls/nai-style-lab](https://github.com/sdnwls/nai-style-lab)、[@yexi-by/dsh-unrestricted](https://github.com/yexi-by/dsh-unrestricted)、[@clanso](https://github.com/clanso)、[@jonigata/FramePlanner2](https://github.com/jonigata/FramePlanner2)、[@YILING0013/novelai_local_web](https://github.com/YILING0013/novelai_local_web)（GNU AGPL-3.0，漫畫分鏡折線切分／整邊拖曳／智慧格縫吸附／疊加畫框等演算法參考或改編，創作軌跡的版本分支和參數比較亦受其啟發）、[@new-sankaku/manga-editor-desu](https://github.com/new-sankaku/manga-editor-desu) 與 [SmilingWolf WD Tagger](https://huggingface.co/SmilingWolf/wd-vit-tagger-v3)。完整說明與技術文檔見 [簡體中文 README](./README.md)。
