<div align="center">
  <img src="./public/app-icon.png" width="96" alt="NAI Atelier 工坊图标" />

  # NAI Atelier

  **面向 NovelAI 的个人本地创作工坊**

  **[简体中文](./README.md) · [繁體中文](./README.zh-TW.md) · [English](./README.en.md) · [日本語](./README.ja.md) · [한국어](./README.ko.md)**

  [![Version](https://img.shields.io/badge/version-1.291.10-6366f1?style=flat-square)](./CHANGELOG.md)
  [![NovelAI](https://img.shields.io/badge/NovelAI-V4%20%7C%20V4.5%20%7C%20V5-8b5cf6?style=flat-square)](https://novelai.net/)
  [![Local First](https://img.shields.io/badge/data-local--first-10b981?style=flat-square)](#-本地数据主权与备份)
  [![Mobile](https://img.shields.io/badge/mobile-LAN%20optimized-0ea5e9?style=flat-square)](#-手机局域网创作体验)
  [![License](https://img.shields.io/badge/license-AGPL--3.0-f59e0b?style=flat-square)](./LICENSE)

  **[源码版快速上手](#-快速上手)** · [自行构建安装包](#自行构建安装包) · [项目定位](#-项目定位) · [界面预览](#-界面预览) · [语言](#-界面与助手语言) · [手机创作](#-手机局域网创作体验) · [核心工作流](#-核心创作工作流) · [资源资料库](#-tag-与资源资料库) · [费用与隐私](#-费用密钥与安全守卫) · [数据主权](#-本地数据主权与备份) · [生态互通](#-生态互通与扩展st-chatu8-联动) · [技术架构](#-技术架构) · [更新日志](./CHANGELOG.md)

  > 基于 [kirafishy/NaiPromptManager](https://github.com/kirafishy/NaiPromptManager) 二次开发并独立维护，专注本地单人创作体验。
</div>

---

## 🧭 项目定位

NAI Atelier 是运行在个人电脑或 Android 手机上的 NovelAI 本地创作工坊，把日常生图的各个环节串成顺手的一体化工作流：

> **寻找素材灵感 → 模块化组合 Prompt → 生成与实时预览 → 局部精修扩图 → 沉淀为个人资产 → 电脑与手机随时接力。**

工坊默认贴合 NovelAI **Opus** 订阅的免费面积与步数范围，优先复用本地已有的 Vibe 画风编码；遇到需要消耗 **Anlas** 点数的操作时，提前给出清晰估算并二次确认，让每一分点数都花在明处。

| 核心体验 | 实际便利 |
| :--- | :--- |
| 🎨 **一站式创作闭环** | 从 Pixiv、Danbooru、AITag、法典找参考，拼装提示词，生图或局部重绘，满意作品一键存为可复用配方 |
| 📚 **资产全本地沉淀** | 风格串、角色库、提示词片段、永久 Vibe 编码与全部历史无损原图均保存在你自己的设备上 |
| 📱 **家庭局域网手机搓图** | 电脑跑后台与网络代理，手机连同一 Wi-Fi 输入 4 位 PIN 即可全功能触控操作；亦提供独立 Android APK |
| 🔋 **额度透明、Key 池接力** | 自动换算 Opus 剩余可生图张数与预计回满时间，支持官方／拼车网关／按次渠道及多 Key 满圈率自动轮询 |

---

## 🖼️ 界面预览

> 💡 预览截图均在开启全局「安全模式」（自动模糊画面防窥）下截取，点击图片可查看大图。

### 🖥️ 桌面端：核心功能页面展示

<div align="center">
  <p><strong>🎨 风格串与创作预设资产库</strong></p>
  <a href="./docs/screenshots/desktop-presets-gallery.webp">
    <img src="./docs/screenshots/desktop-presets-gallery.webp" width="860" alt="桌面端风格串与预设资产库" />
  </a>
  <p><em>自适应瀑布流、层级文件夹、Opus 额度实时换算、智绘姬同步与剪贴板收集小窗</em></p>
</div>

<div align="center">
  <p><strong>🧪 生图实验室调参控制台</strong></p>
  <a href="./docs/screenshots/desktop-lab-workbench.webp">
    <img src="./docs/screenshots/desktop-lab-workbench.webp" width="860" alt="生图实验室调参控制台" />
  </a>
  <p><em>四大模式切换、多角色构图定位、Tag 双语胶囊调权与居中生成状态栏</em></p>
</div>

<div align="center">
  <p><strong>🕘 本地原图生成历史画廊</strong></p>
  <a href="./docs/screenshots/desktop-history-gallery.webp">
    <img src="./docs/screenshots/desktop-history-gallery.webp" width="860" alt="本地原图生成历史画廊" />
  </a>
  <p><em>无损原图与完整元数据落盘、回收站防误删保护、沉浸大图与一键回填实验室</em></p>
</div>

<div align="center">
  <p><strong>🗃️ 外部作品索引与参数参考（AITag）</strong></p>
  <a href="./docs/screenshots/desktop-aitag-browser.webp">
    <img src="./docs/screenshots/desktop-aitag-browser.webp" width="860" alt="外部作品索引与参数参考" />
  </a>
  <p><em>公网案例检索、模型与参考筛选、一键保存风格串或完整载入实验室</em></p>
</div>

### 📱 手机端：家庭局域网移动端触控界面

<div align="center">
  <a href="./docs/screenshots/mobile-presets-gallery.webp">
    <img src="./docs/screenshots/mobile-presets-gallery.webp" width="300" alt="手机局域网双列瀑布流" />
  </a>
  &nbsp;&nbsp;&nbsp;&nbsp;
  <a href="./docs/screenshots/mobile-resources-modal.webp">
    <img src="./docs/screenshots/mobile-resources-modal.webp" width="300" alt="手机端资源库一触即达" />
  </a>
  <p><em>44px 舒适触控尺寸、长按唤出统一底部操作面板、单手抽屉导航</em></p>
</div>

---

## 🚀 快速上手

### 直接运行源码版（推荐）

新功能和修复会先合入 `main`，等版本稳定后再更新桌面安装包。Windows、macOS 和 Linux 都可以用下面的命令启动。

**首次使用**时，先安装 Git 和 Node.js（推荐 24.x），然后打开终端。

```bash
git clone https://github.com/HelloQun54321/nai-atelier.git
cd nai-atelier
npm ci
npm run dev:local
```

终端提示就绪后，在浏览器打开 [http://localhost:3000](http://localhost:3000)。

**下次启动**时，只需在 `nai-atelier` 目录运行 `npm run dev:local`，Windows 用户也可以双击桌面的 `NAI Atelier` 快捷方式。获取新版请看[更新工坊](#更新工坊)。

源码版默认将作品和设置保存在项目目录下的 `local-data/`，与安装版的数据目录分开。切换版本前请先备份。

### 自行构建安装包

展开你需要的一项，把第一段指令复制给能操作本机终端的 AI Agent，或按下方命令手动构建。桌面版只针对本机系统和 Node.js 架构打包。

<details>
<summary><strong>Windows 安装版（EXE）</strong></summary>

在 Windows 10/11 x64 上构建，生成可选择安装目录的 EXE 和同名 `.sha256` 校验文件。

**交给 AI Agent**

```text
请只构建 NAI Atelier 的 Windows x64 EXE 安装包。
https://github.com/HelloQun54321/nai-atelier.git
确认本机是 Windows x64，准备 Git、Node.js 24 和 npm。
将这个仓库的 main 分支克隆到新的独立目录，阅读 README.md 和 docs/WINDOWS_DESKTOP.md。
仅在本次终端会话中设置 NAI_NO_DESKTOP_SHORTCUT=1。
在仓库根目录依次运行 npm ci 和 npm run build:desktop。
对照同名 .sha256 校验 release/ 中的安装包，告诉我 EXE 的绝对路径。
遇到错误先排查环境和依赖，不改源码或版本号。
只在本机构建。保留现有数据，不提交代码，不安装、上传或发布应用。
```

**手动构建**

准备 Git、Node.js 24 和 npm，在新建的空目录中打开 PowerShell。

```powershell
git clone --branch main https://github.com/HelloQun54321/nai-atelier.git .
$env:NAI_NO_DESKTOP_SHORTCUT = '1'
npm ci
npm run build:desktop
```

**输出位置** `release/NAI-Atelier-Setup-<版本>-x64.exe`

[Windows 桌面版说明](./docs/WINDOWS_DESKTOP.md)

</details>

<details>
<summary><strong>Windows 免安装版（完整目录）</strong></summary>

在 Windows 10/11 x64 上构建。请保留整个 `win-unpacked` 目录，运行其中的 `NAI Atelier.exe`。单独复制 EXE 无法启动。

**交给 AI Agent**

```text
请只构建 NAI Atelier 的 Windows x64 免安装目录，跳过安装程序。
https://github.com/HelloQun54321/nai-atelier.git
确认本机是 Windows x64，准备 Git、Node.js 24 和 npm。
将这个仓库的 main 分支克隆到新的独立目录，阅读 README.md 和 docs/WINDOWS_DESKTOP.md。
仅在本次终端会话中设置 NAI_NO_DESKTOP_SHORTCUT=1。
在仓库根目录依次运行 npm ci 和 npm run build:desktop:dir。
检查 release/win-unpacked/ 中的 NAI Atelier.exe 和 resources/，告诉我完整目录的绝对路径。
遇到错误先排查环境和依赖，不改源码或版本号。
只在本机构建。保留现有数据，不提交代码，不安装、上传或发布应用。
```

**手动构建**

准备 Git、Node.js 24 和 npm，在新建的空目录中打开 PowerShell。

```powershell
git clone --branch main https://github.com/HelloQun54321/nai-atelier.git .
$env:NAI_NO_DESKTOP_SHORTCUT = '1'
npm ci
npm run build:desktop:dir
```

**输出位置** `release/win-unpacked/`

[Windows 桌面版说明](./docs/WINDOWS_DESKTOP.md)

</details>

<details>
<summary><strong>macOS 安装包（DMG 和 ZIP）</strong></summary>

在 Mac 上构建，同一次构建会生成 DMG 和 ZIP，两者包含相同的应用，任选一种安装即可。

macOS 版仍在测试中，已验证 Apple Silicon，尚未验证 Intel Mac。应用采用临时签名，未经 Apple 公证。

**交给 AI Agent**

```text
请只构建适合这台 Mac 的 NAI Atelier 安装包，脚本会同时生成 DMG 和 ZIP。
https://github.com/HelloQun54321/nai-atelier.git
确认本机是 Mac，准备 Git、npm 和与芯片匹配的 Node.js 24（arm64 或 x64）。
将这个仓库的 main 分支克隆到新的独立目录，阅读 README.md 和 docs/MACOS_DESKTOP.md。
在仓库根目录依次运行 npm ci 和 npm run build:desktop。
对照各自的 .sha256 校验 release/ 中的 DMG 和 ZIP，告诉我两个文件的绝对路径。
遇到错误先排查环境和依赖，不改源码或版本号。
只在本机构建。保留现有数据，不提交代码，不安装、上传或发布应用。
```

**手动构建**

准备 Git、npm 和与芯片匹配的 Node.js 24，在新建的空目录中打开终端。

```bash
git clone --branch main https://github.com/HelloQun54321/nai-atelier.git .
npm ci
npm run build:desktop
```

**输出位置** `release/NAI-Atelier-<版本>-mac-<架构>.dmg` 和同名 `.zip`

[macOS 桌面版说明](./docs/MACOS_DESKTOP.md)

</details>

<details>
<summary><strong>macOS 应用程序（APP）</strong></summary>

在 Mac 上直接生成 `NAI Atelier.app`，跳过 DMG 和 ZIP。可以将整个应用拖到「应用程序」。

macOS 版仍在测试中，已验证 Apple Silicon，尚未验证 Intel Mac。应用采用临时签名，未经 Apple 公证。

**交给 AI Agent**

```text
请只构建适合这台 Mac 的 NAI Atelier.app，跳过 DMG 和 ZIP。
https://github.com/HelloQun54321/nai-atelier.git
确认本机是 Mac，准备 Git、npm 和与芯片匹配的 Node.js 24（arm64 或 x64）。
将这个仓库的 main 分支克隆到新的独立目录，阅读 README.md 和 docs/MACOS_DESKTOP.md。
在仓库根目录依次运行 npm ci 和 npm run build:desktop:dir。
检查 release/ 下 NAI Atelier.app 的签名和可执行文件架构，告诉我应用的绝对路径。
遇到错误先排查环境和依赖，不改源码或版本号。
只在本机构建。保留现有数据，不提交代码，不安装、上传或发布应用。
```

**手动构建**

准备 Git、npm 和与芯片匹配的 Node.js 24，在新建的空目录中打开终端。

```bash
git clone --branch main https://github.com/HelloQun54321/nai-atelier.git .
npm ci
npm run build:desktop:dir
```

**输出位置** Apple Silicon 为 `release/mac-arm64/NAI Atelier.app`，Intel 为 `release/mac/NAI Atelier.app`

[macOS 桌面版说明](./docs/MACOS_DESKTOP.md)

</details>

<details>
<summary><strong>Android 独立版（ARM64 APK，在 Windows 上构建）</strong></summary>

当前脚本在 Windows 上构建，适用于 Android 8.0 及以上的 ARM64 设备。请准备 JDK 21、Android SDK 36 和 Build Tools 36.0.0，设置 `JAVA_HOME` 和 `ANDROID_HOME`。

**请备份签名文件。** 首次构建会生成 `.android-build/atelier-release.jks` 和 `.android-build/signing.properties`，请将两者一起保存在私密位置。签名不同的 APK 无法覆盖安装。

**交给 AI Agent**

```text
请只构建 NAI Atelier 的 Android ARM64 正式版 APK。
https://github.com/HelloQun54321/nai-atelier.git
在 Windows 上准备 Git、Node.js 24、npm、JDK 21、Android SDK 36 和 Build Tools 36.0.0。
检查 JAVA_HOME 和 ANDROID_HOME。
将这个仓库的 main 分支克隆到新的独立目录，阅读 README.md 和 docs/ANDROID_STANDALONE.md。
仅在本次终端会话中设置 NAI_NO_DESKTOP_SHORTCUT=1。
先确认是首次构建还是覆盖升级。首次构建可自动生成签名，提醒我私下备份以下两个文件。
覆盖升级时将原来的 atelier-release.jks 和 signing.properties 放回 .android-build/。
若任一文件缺失或 atelierAndroidBuild 未高于已安装版本的构建号，停止升级，不要生成替代签名。
不要显示或上传签名文件内容。
在仓库根目录依次运行 npm ci 和 npm run build:android。
核验 release/ 下 APK 的签名和 ARM64 架构，告诉我 APK 的绝对路径。
遇到错误先排查环境和依赖，不改源码或版本号。
只在本机构建。保留现有数据，不提交代码，不安装、上传或发布应用。
```

**手动构建**

准备 Git、Node.js 24 和 npm，在新建的空目录中打开 PowerShell。

```powershell
git clone --branch main https://github.com/HelloQun54321/nai-atelier.git .
```

首次构建可直接继续。覆盖升级时，请先将两份原签名文件放回 `.android-build/`，并确认 `android/gradle.properties` 中的 `atelierAndroidBuild` 高于已安装版本的构建号。

```powershell
$env:NAI_NO_DESKTOP_SHORTCUT = '1'
npm ci
npm run build:android
```

**输出位置** `release/NAI-Atelier-<版本>-android-arm64.apk`

[Android 独立版说明](./docs/ANDROID_STANDALONE.md)

</details>

### 其他部署方式

<a name="docker-compose从源码构建"></a>

<details>
<summary><strong>Docker Compose（NAS / Linux）</strong></summary>

准备好 Git、Docker Engine 和 Docker Compose v2。

适用于 NAS 或 Linux 服务器，宿主机无需安装 Node.js。在仓库根目录执行以下命令。初次部署和旧版升级都需要这三个目录。

```bash
mkdir -p -m 700 local-data local-cache backups
docker compose up -d --build
```

在宿主机打开 [http://localhost:3000](http://localhost:3000)，其他设备用 NAS 的局域网地址，如 `http://192.168.1.20:3000`。首次连接需要四位 PIN 时，在 NAS 上运行 `docker compose logs atelier` 查看。请勿公开含 PIN 的日志。

**仅限可信局域网。** 默认端口映射会监听宿主机的所有网络接口，请勿将 3000 端口直接暴露到公网。

`local-data/` 存放作品和设置，`local-cache/` 存放缓存和词库，`backups/` 存放一键备份。三个目录都需要容器用户可写（默认 UID/GID 为 `1000:1000`）。若目录属于其他普通用户，在仓库根目录的 `.env` 中将 `ATELIER_UID` 和 `ATELIER_GID` 设为该用户的数字 ID 后重新构建。若更改工坊内的备份路径，请在 `compose.override.yaml` 中另行挂载对应目录。

</details>

<details>
<summary><strong>历史发布版本（Windows EXE）</strong></summary>

在 [GitHub Releases](https://github.com/HelloQun54321/nai-atelier/releases) 中可以下载以前发布的 `NAI-Atelier-Setup-*.exe`，适用于 Windows 10/11 x64。安装版自带运行环境，无需安装 Node.js 和 Git，功能可能落后于 `main`。[安装、更新与卸载](./docs/WINDOWS_DESKTOP.md)

</details>

### 更新工坊

- 更新**源码版**前先停止服务。Windows 用户双击项目根目录的 `更新 NAI Atelier.bat`，macOS 和 Linux 用户在项目根目录运行 `sh scripts/update-local.sh`，即可从官方 `main` 分支获取更新。
- **Windows EXE 安装版** 通过「应用更新」获取已发布的版本。
- **macOS 测试版** 使用 `⌘Q` 退出工坊，将新版本拖入「应用程序」替换旧版。更新前建议先备份。
- **Docker Compose**：通过 Git 更新源码后，执行 `docker compose up -d --build` 重新构建并更新容器。
- **Android 独立版**：使用同一签名且构建号更高的新版 APK 直接覆盖安装，手机内资料原样保留。

### 🎨 生成第一张图（5 步上手）

1. **配置密钥**：打开「全局设置 → NovelAI 与 Anlas」，添加官方 `pst-` Key（或拼车成员网关／按次渠道 Key）；
2. **下载词库**：在「全局设置 → 数据与维护 → Tag 补全词库」点击「更新词库」（若网络受限，也可手动下载 `tag.sqlite` 后点同行「导入词库」本地生成）；
3. **输入提示词**：进入「实验室 → 文生图」，编写提示词并选择模型、画幅与步数，按钮上会实时显示免费／消耗 Opus 额度或预计 Anlas；
4. **生成与沉淀**：点击「生成」查看流式渲染过程与成图，满意后可点击顶栏一键「保存为风格串」；
5. **连上手机（可选）**：手机连入同一家庭 Wi-Fi，在「数据与维护 → 局域网访问」复制地址并在手机浏览器输入 4 位 PIN 码即可接力操作。

### 🌐 界面与助手语言

在「全局设置 → 外观与画廊 → 语言」可随时切换 **简体中文、繁體中文、English、日本語、한국어** 五种界面语言，Windows 托盘、菜单与收集小窗同步生效。内置「创作助手」从下一轮对话起自动跟随所选交流语言，同时完整保留英文生图 Tag、Prompt 与资产原名不被误翻。

---

## 📱 手机局域网创作体验

```mermaid
flowchart LR
    P["📱 手机浏览器（触控终端）"] -->|家庭 Wi-Fi 局域网| G["💻 电脑媒体网关（默认 :3000）"]
    G --> W["本地 Worker（默认 :3001）"]
    G -->|复用电脑代理环境| N["NovelAI / 网关 API"]
```

- **免配手机代理**：生图与图库代理请求均由电脑后台发出，手机连上家里 Wi-Fi 就能直接生图；首次输入 4 位 PIN 码后 30 天内免输。
- **原生级触控交互**：所有常用按钮满足 44px 触控高度，顶栏单行不溢出；长按图片卡片约 0.45 秒唤出统一的底部操作面板（收藏、下载、复制、编辑等），大图支持双指缩放、双击放大／复原与单指平移，系统返回键逐层收起弹窗并保留原浏览位置。

---

## 🧪 核心创作工作流

### 🎨 风格串：可复用的画风配方

将验证好的一整套画风正负面词、可开关的风格模块、多角色配置与采样参数完整封存，随时调用或微调：

- **层级文件夹与标签管理**：支持无限层级文件夹与多归属拖拽整理，筛选面板旁提供全库「管理标签」（重命名、合并去重、移除）。
- **`.naia` 批量分享包**：顶栏「分享包」支持将整库、筛选结果或勾选条目导出为 `.naia` 文件（封面可选不带、压缩或原图，自动随包携带关联的 Vibe 编码与精准参考，保留作者与出处声明）；导入时提供可视化图库预览，支持看图挑款与指定目标文件夹。
- **本地「查找相似」**：基于本地画师词库与 `::` 权重解析，离线比对全库风格串的画师组合与画风词重合度，多列并排高亮共同词与权重差异，方便清理近似配方。
- **Windows 置顶收集小窗**：开启后悬浮于桌面角落（支持液态玻璃主题同步、折叠与暂停，后台不抢焦点），提供三种收集模式：
  - **风格串／收藏库模式**：在浏览器、聊天软件或资源管理器中复制图片、多选图片文件或复制直链，后台自动提取内嵌 NAI 元数据入库（收藏库模式无元数据也收）；
  - **提示词库模式**：复制任意提示词文本即静默原样收录，自动取首行命名并去重，不打断浏览节奏。

<div align="center">
  <a href="./docs/screenshots/desktop-collection-float.webp">
    <img src="./docs/screenshots/desktop-collection-float.webp" width="360" alt="Windows 置顶收集小窗" />
  </a>
  <p><em>Windows 置顶收集小窗：复制图片、文件、链接或文本，后台自动入库</em></p>
</div>

### 🎲 Roll 串：随机画师组合探索

不想手动凑画师串时，进入「Roll 串」即可按设定范围随机抽卡出图、挑出惊艳组合一键存为风格串：

- **灵活来源与偏好加权**：默认从完整画师词库抽取，也可从本地风格串中手选、随机抽选或汇总全部个人串建立画师池；支持锁定必出画师、全局屏蔽、只抽有样张／只抽收藏画师，以及设置收藏画师的抽中倍率（1～100 倍）与保底人数。
- **直观对比与记录管理**：每张候选卡底部以 12 色无切缝色带直观展示各画师权重占比，详情内点击画师即可查看样张或跳回画师库；左侧提供可收起的记录导航，Roll 与画师库共享整套公共提示词与参数预设。

### 🧪 生图实验室：四大创作模式

实验室将 **文生图、图生图、局部重绘、扩图** 整合在同一工作台，各模式独立保存草稿，自由实验室支持跨重启按需记忆文字与参数：

- **创作轨迹**　在实验室里直接改词、换角色、调参数，每次生成后自动记录变化。随时从顶栏打开「轨迹」，在点阵画布查看分支。同配方抽卡归在一张卡片，点图数可逐张查看。选两张图可并排、滑动或按住切换，核对提示词权重、角色和参数。浏览不改草稿，「从这里继续」载入选中的版本。「新起点」保留当前内容，下次生成另起一条路线。连错的分支可以断开，也能接回原处。
- **四大模式各司其职**：
  1. **文生图**：支持多角色独立提示词与画布构图定位（V4/V4.5 5×5 格点，V5 自由坐标）、V5 透明背景生成与 High／Medium 档位切换；
  2. **图生图**：上传、粘贴或一键取用「文生图最新」作底图（单纯换底图不覆盖当前提示词），输出尺寸可选原尺寸、等比缩至免费像素范围或自定义；
  3. **局部重绘**：默认开启「聚焦重绘」（框选局部裁切放大精修再羽化回贴，符合条件可享 Opus 零点数精修脸部与手部），配备丝滑画笔／橡皮擦与多级撤销；
  4. **扩图**：四向自由延展画布，自动向内重绘 32px 接缝消除拼接痕迹。
- **整段／分类双编辑与提示词工具**：默认整段编辑全局与角色正负词，也可切至「分类编辑」（画风整段锁定，角色与场景分栏拼装，支持按用途随机搭配）；全局正向框外内置魔杖 **「整理提示词」**（本地规则或 AI 按编号提纯画风串／只留画师／去重，可存 4 个快捷按钮）、本地词库 **「校对 Tag」** 与一键 **「样张」** 测试。
- **居中生成栏与后台队列**：蓝色主按钮实时展示当前阶段与 0.1s 跳动秒表（`准备中…` → `生成中…`／`采样 X/Y` → `正在保存…`）及上游出口耗时；右侧「生成选项」支持多张连出、按 Key 请求间隔（默认 2.0s，支持 ±10%～50% 随机浮动）、追加队尾与插到下一张，切页或锁屏不影响后台执行与落盘。
- **永久 Vibe 与精准参考**：在支持参考的模型上集中管理氛围参考（按模型保存编码长期免重算复用，支持 `.naiv4vibe`／`.naiv4vibeBundle` 导入导出，上限 16 张）与精准参考（五种官方类型，支持多层目录整理与引用保护）。

### 🕘 生成历史、回收站与创作足迹

- **两图对比**　多选两张历史图片可直接对比，支持跨页选择。在图片详情或对比窗口点「轨迹」，就能回到实验室查看对应版本，当前草稿保持不变。
- **无损落盘与强制回收站**：每张成图的原始 PNG 与完整参数即时存入本地 D1 + R2。单删、批量删与按时间／数量清理**一律先移入回收站**，已被收藏、提示词库或活动 Roll 候选引用的原图自动受保护跳过，杜绝手滑误删。
- **创作足迹与 Key 用量统计**：顶栏分设「概览 / 日历 / 配方 / 工坊」四分页并联动周／月／年周期，呈现作品精选墙、收藏精选长廊与那年今日、每周条形图与全年纯色热力图 1:1 联动的日历与当日展台、24 小时创作时钟、风格串海报与常驻画师／角色／标签排行（点击直达对应历史筛选），以及模型环形图、真实比例画幅、工坊资产与保管箱各把 Key 的生图张数、估算 Anlas 和 Opus 额度统计，支持导出聚合 CSV。

### ✦ 创作助手：直连工坊业务的 AI 搭档

侧栏或悬浮钮一键唤醒内置创作助手——它不仅能聊灵感、写词，还能直接调用工坊内部服务替你干活：

- **两步接入主流大模型**：内置 DeepSeek、OpenAI、Anthropic、Google Gemini、OpenRouter 等 30 家预设，填入 API Key 自动拉取模型，也支持自定义兼容端点；自带可选的免费／API 联网搜索。
- **直接读写工坊资产**：无需你手动翻页点按钮，助手可直接查询与管理六大目录树、读写提示词库与风格串、控制生图队列、在画布上画蒙版／设扩图、对本地图片跑反推或创建参考，还能按你指定的额度上限在后台自动跑完连续 Roll；输入框输入 `@` 即可直接引用角色库角色。
- **三档权限与安全可逆编辑**：提供「只读」「标准（生图前弹窗确认费用）」「完全访问（直接执行生图）」三档权限；每次改写提示词前自动按会话保存旧稿，在回复下方生成紧凑的**红绿差异卡片**供一键撤回／重做，并顺手在后台静默补齐未收录 Tag 的中文释义。长对话达 80% 容量自动摘要续聊（或手动输入 `/compact`），内置可自由编辑开关的创作向「破限模式」。

<div align="center">
  <a href="./docs/screenshots/desktop-agent-chat.webp">
    <img src="./docs/screenshots/desktop-agent-chat.webp" width="460" alt="创作助手业务联动工作台" />
  </a>
  <p><em>感知工作区状态、红绿差异对照改词、直调工坊工具与三档权限掌控</em></p>
</div>

---

## 📚 Tag 与资源资料库

### 🧩 提示词库：自由目录与 16 类用途搭配

- **收纳目录与用途语义解耦**：提供「片段」与「组合」两大视图（粘贴收录同样支持保存完整原文）。片段预设 5 大根类、12 个二级目录，支持无限层级自由增删改与拖拽移动；同时采用系统固定的 **16 类用途 Tag** 驱动自动搭配与实验室分栏取用，角色库中的自定义角色也会自动双向投影到组合的「角色」夹中。
- **极速检索与 AI 辅助整库**：在任意提示词输入框键入 `@名称` 即可调出个人提示词库补全；支持就地生成条目封面、回查关联生成图，以及主动调用当前助手模型执行 **「AI 提取分类」**（拆分长咒语或看图提取片段）与 **「AI 生成搭配」**。

### 🏷️ 智能 Tag 补全与双语胶囊编辑

- **本地中英词库与资料卡**：整合 Danbooru 中英词表与 NovelAI 专属 Tag，画师与角色词右下角可直接点开样张／封面资料卡。
- **双模精确调权**：支持花括号／方括号（每层 ×/÷1.05）与 `数值::tag::`（±0.1，Shift ±0.01，支持 0 与负权重）一键互转及多词整组连续加减。
- **翻译区就地编辑**：点击胶囊间隙即可插入新词，双击英文或中文译文直接原位改词（上方原文同步高亮对应位置），并提供不拆坏权重组的批量 **「删除模式」** 与琥珀色虚线胶囊原位暂隐的 **「屏蔽模式」**。

### 🎨 画师库与 👤 角色库

- **画师库与 V4.5 / V5 样张图包**：完整合并词库与图包画师名单，支持中英文逗号多词搜索、个人分组、收录串数／生图数统计排序及无放回随机抽卡。可在「设置 → 画师预览图库」按需下载 V4.5（约 2.73 GB）与 V5 七分片图包（约 16.51 GB，覆盖 54,880 位画师，单包校验就绪即用，详见 [V5 图包说明](./docs/ARTIST_SAMPLES_V5_FULL.md)）；卡片上可直接切换 V4.5／V5F 样张、点亮偏好爱心、常驻红底一键屏蔽，或给缺图画师原地流式生成自建样张。
- **角色库与同族服装变体**：自动分列「danbooru」与「自定义」来源，同一角色的多种服装变体默认折叠为一张代表卡（点击展开子卡，支持全族联动收藏与一键入组），并可通过卡片铅笔弹窗直接为词库角色添加个人补充词与封面。

### 🌐 外部素材发现与全局收藏库

侧栏「素材浏览」聚合 **AITag、所长法典、Pixiv、Danbooru** 四大灵感来源：AITag 与法典详情提供统一的「保存到风格串 → 导入实验室 → 用作底图」三色直达按钮（AITag 另支持整组批量存串）；Pixiv 支持系统浏览器登录、榜单游标连拉与站内／本地双收藏区分；所有页面点亮右上角爱心的图片统一汇入 **「收藏库」**，支持按作品组折叠、拖拽排序收藏夹与交叉标签筛选。

### 🔍 本地图片反推 Tag（WD Tagger）

在本地通过 ONNX Runtime CPU 运行 WD ViT / SwinV2 / EVA02-Large V3 模型反推图片 Tag，**无需上传第三方云端、零点数消耗**。在实验室、角色槽、Pixiv／Danbooru 或收藏详情均可直接粘贴／选图反推，一键复制或追加到全局正向／角色栏。

<details>
<summary><strong>附：自用 HTTPS 反向代理下的反推来源配置（按需展开）</strong></summary>

若你通过自己的 HTTPS 域名反向代理访问工坊（反代需保留原始 `Host` 并自行做好访问认证与源站隔离），首次使用反推模型管理需将正式来源加入允许列表（二选一）：

**方式一：SSH 转发本机页面配置**
```sh
ssh -N -o ExitOnForwardFailure=yes -L 127.0.0.1:13000:127.0.0.1:3000 user@server
```
在本地浏览器打开 `http://127.0.0.1:13000`，进入「全局设置 → 数据与维护 → 反推 HTTPS 入口」开启并保存 `https://你的域名` 即可。

**方式二：在服务器本机用命令行配置**
```sh
# 1. 查看现有配置
curl --noproxy '*' -sS -i 'http://127.0.0.1:3000/api/lan/tagger-remote-access'

# 2. 写入完整允许列表（注意检查返回头为 HTTP 200）
curl --noproxy '*' -sS -i -X PUT 'http://127.0.0.1:3000/api/lan/tagger-remote-access' \
  -H 'Origin: http://127.0.0.1:3000' \
  -H 'Content-Type: application/json' \
  --data-raw '{"enabled":true,"origins":["https://atelier.example.com"]}'
```
</details>

---

## 🛡️ 费用、密钥与安全守卫

### 🔋 Opus 额度自动换算与计费同步

- **动态规则同步**：启动及每日自动从 NovelAI 官方前端同步最新免费门槛、模型倍率与参考附加费系数；侧栏实时换算剩余可生成张数与**预计回满时间**（充裕绿、低于 20% 琥珀黄、耗尽标红）。
- **本地预算与幂等记账**：支持按 Key 设定本地安全预算，付费操作生成前弹窗确认，每张成图通过独立凭据原子记账，绝不重复扣减。

### 🗄️ 多密钥保管箱与 Key 池自动轮询

- **三种接入渠道**：支持录入多把密钥并设别名掩码保存——**「NovelAI 官方」**直连、**「生图网关」**（兼容 `novelai-shared-gateway` 拼车成员网关，支持流式预览、个人配额圆环上限、独立钱包余额与精确回满时间）、以及 **「按次渠道」**（第三方按次计费中转，自动隐藏官方额度区）。
- **Key 池自动轮询**：拥有多把非按次密钥时可一键开启 Key 池——采用**单并发顺序出图＋满圈率优先**策略（优先消耗最接近满额的密钥以免回血溢出），发车前复用干净缓存**零阻塞秒起步**，每张成图后在后台静默刷新额度；全池免费额度耗尽或参数需扣付费点数时立即停下提示，绝不静默跨 Key 扣费。

### 🕶️ 沉浸式防窥、分享清洗与个性化主题

- **安全模式与元数据清洗**：一键开启全局图片高强模糊防窥（点击临时窥视，移开或切走窗口自动重锁）；独立提供「图片元数据清洗」与 PNG／生成信息 JSON 下载切换，可在分享导出副本时一键剥离全部生成信息或仅剥离提示词（支持写入自定义签名）。
- **个性主题与液态玻璃材质**：出厂内置 **NAI Atelier 默认** 与 **液态玻璃** 两套主题，开放明暗双版配色、本机字体、圆角密度、全局与实验室编辑面独立不透明度滑条、图库列数（桌面 1～7 列）及卡片磨砂／浮动开关，支持版本 3 JSON 导入导出与同工坊多设备共享。详见 [主题制作说明](./docs/THEMES.md) 与 [AI 主题提示词](./docs/THEME_AI_PROMPT.md)。

<div align="center">
  <a href="./docs/screenshots/desktop-appearance-settings.webp">
    <img src="./docs/screenshots/desktop-appearance-settings.webp" width="560" alt="外观治理与安全防窥配置" />
  </a>
  <p><em>液态玻璃主题细节、图库列数与防窥隐私控制</em></p>
</div>

---

## 💾 本地数据主权与备份

### 运行设备持有自己的事实源

```mermaid
flowchart TD
    A["风格串 / 角色 / 提示词库 / 收藏 / 历史元数据"] --> D["local-data 保护区（本地 D1 SQLite）"]
    B["历史原图 / 收藏原图 / 封面 / Vibe 编码"] --> R["local-data 保护区（本地 R2 对象存储）"]
    R --> T["local-cache 可重建缓存（WebP 缩略图 / 反推模型 / 样张图包）"]
```

> ⚠️ **重要提醒：`local-data` 是核心数据保护区，请勿手工删改内部文件！**
> `wrangler.toml` 中的 `database_id`、`database_name` 与 `bucket_name` 是本地存储定位键，修改它们会导致程序加载全新空库（原数据仍在但界面显示为空）。

### 数据目录与备份方式

| 运行方式 | 数据存储路径 | 推荐备份方式 |
| :--- | :--- | :--- |
| **源码版** | `<项目根目录>/local-data/` | 在设置中一键备份，或停止服务后完整复制 `local-data/` |
| **Windows EXE 安装版** | `%LOCALAPPDATA%\NAI Atelier\workspace\local-data` | 在「全局设置 → 数据与维护 → 重要数据备份」一键完整备份，或在托盘选择「退出工坊」后完整复制 `local-data` |
| **macOS 测试版** | `~/Library/Application Support/NAI Atelier/workspace/local-data` | 在设置中一键备份，或按 `⌘Q` 退出后复制 `local-data` |
| **Docker Compose** | 宿主机的 `./local-data/` | 一键备份默认写入宿主机的 `./backups/`，重建容器后保留。建议另存一份到其他磁盘。 |
| **独立 Android** | 手机应用私有目录（与电脑独立） | **卸载 APK 会清除私有数据**，换机或卸载前务必在「数据与维护」设密码导出 `.naiatelier` 加密备份 |

在 Windows 端的「存储位置」设置中，还可一键将工坊数据目录或缓存资源目录迁移至其他硬盘，并自定义图片与文件的默认导出文件夹。

---

## 🔗 生态互通与扩展（st-chatu8 联动）

- **酒馆双向资产互通（SillyTavern / TauriTavern 联动）**：内置共用酒馆扩展，支持原生 SillyTavern 与 TauriTavern，可将工坊精选的风格串、封面与永久 Vibe 同步至 [st-chatu8（智绘姬）](https://github.com/damoshen123/st-chatu8) 与 [ST-BaiBai-Image（柏宝绘）](https://github.com/baibai-git/ST-BaiBai-Image)，并零拷贝索引酒馆生成的历史原图。详见 [SillyTavern 桥接指南](./docs/SILLYTAVERN_BRIDGE.md)。
- **多人拼车公共队列与生图中转**：支持按 Key 配置 `st-chatu` 协议公共排队（仅用 Key 指纹协调顺序，支持查看前方人数与自定义 15 字个性语，不上传原 Key 与提示词），也支持填入兼容 NovelAI 接口的第三方生图中转地址。

---

## 🛠️ 技术架构

| 层级 | 技术方案 |
| :--- | :--- |
| **前端界面** | React 19、TypeScript、Tailwind CSS 4、Vite |
| **本地后端** | Cloudflare Workers（Wrangler 本地运行时）、Node.js 媒体与任务网关 |
| **持久存储** | 本地 D1（SQLite）数据库、本地 R2 对象存储（Android 为原生 SQLite + Keystore） |
| **图像与推理** | Sharp（WebP 动态缩略图）、ONNX Runtime（本地 WD Tagger 反推） |

### 源码版常用命令

| 命令 | 用途 |
| :--- | :--- |
| `npm run dev:local` | 启动完整本地工坊服务（前端 + Worker + 媒体网关） |
| `npm run update:tags` | 下载并重新编译本地中英 Tag 补全词库 |
| `npm run build:desktop` | 在 Windows x64 上生成 EXE 安装包，在 Mac 上生成 DMG 和 ZIP |
| `npm run build:desktop:dir` | 在 Windows x64 上生成免安装目录，在 Mac 上生成 `.app` |
| `npm run build:android` | 在 Windows 上生成签名的 Android ARM64 APK |
| `npm run test -- <路径>` | 运行前端／服务定向单元测试（Vitest） |
| `npm run test:gateway` | 运行后端网关、桥接与 Worker 回归测试 |
| `npm run test:live-sync` | 联网核验 NovelAI 官方模型与计价规则提取 |

---

## 📄 来源与致谢

- 源自 [kirafishy/NaiPromptManager](https://github.com/kirafishy/NaiPromptManager)（MIT）二次开发并独立维护，现整体采用 [GNU AGPL-3.0 许可证](./LICENSE)（原 MIT 版权与上游声明完整保留于 [NOTICE](./NOTICE)）；
- 感谢 [@ffdkj](https://github.com/ffdkj) 维护的 [Danbooru 中英对照翻译数据库](https://github.com/ffdkj/ffdkj-Danbooru_Tag-Chinese-English-Translation-Table)；
- 感谢 [@AgIzT](https://github.com/AgIzT) 维护的 [法典图鉴（NovelAI-Tag）](https://github.com/AgIzT/NovelAI-Tag) 及各位法典编纂者与贡献者：所长法典与共创广场在线浏览已获授权（[AgIzT/NovelAI-Tag#53](https://github.com/AgIzT/NovelAI-Tag/issues/53)），工坊仅按需只读访问公开数据、不打包镜像，并完整保留原作者、贡献者署名与来源链接（只读接入规范亦参考了 [@Aaalice233](https://github.com/Aaalice233) 的 [Aaalice NAI Launcher](https://github.com/Aaalice233/Aaalice_NAI_Launcher)）；
- 感谢 [@damoshen123](https://github.com/damoshen123) 的 [st-chatu8](https://github.com/damoshen123/st-chatu8)：智绘姬资产互通与拼车公共排队协议深度参考了该项目；
- 感谢 [@baibai-git](https://github.com/baibai-git) 的 [ST-BaiBai-Image（柏宝绘）](https://github.com/baibai-git/ST-BaiBai-Image)：柏宝绘的画师串、Vibe 与生图历史零拷贝联动适配参考了该项目的存储与侧写元数据约定；
- 感谢 [@sdnwls](https://github.com/sdnwls) 的 [nai-style-lab](https://github.com/sdnwls/nai-style-lab)：Roll 串的随机抽卡与画风探索体验受该项目启发并结合工坊独立实现；
- 感谢 [@yexi-by](https://github.com/yexi-by) 的 [dsh-unrestricted](https://github.com/yexi-by/dsh-unrestricted)：创作助手「破限模式」的交付契约设计参考了该项目；
- 感谢 [@clanso](https://github.com/clanso) 在 [#21](https://github.com/HelloQun54321/nai-atelier/pull/21) 中贡献的画师统计解析与收藏状态修复；
- 感谢 [@YILING0013](https://github.com/YILING0013) 的 [novelai_local_web](https://github.com/YILING0013/novelai_local_web)（AGPL-3.0）。其实验室作品蓝图和版本对比启发了 Atelier 的创作轨迹、分支续作与参数差异视图。
- 感谢 [@jonigata](https://github.com/jonigata) 的 [FramePlanner2](https://github.com/jonigata/FramePlanner2)（MIT）、[@YILING0013](https://github.com/YILING0013) 的 [novelai_local_web](https://github.com/YILING0013/novelai_local_web)（AGPL-3.0）与 [@new-sankaku](https://github.com/new-sankaku) 的 [manga-editor-desu](https://github.com/new-sankaku/manga-editor-desu)（GPL-3.0）：漫画模式的日漫气泡引擎、12 款竖版分镜预设模板，以及画格折线拐弯切分、整边拖拉、Figma 级等距格缝／平行四边形对称智能吸附、跨切分图内定位延续、上层叠加画框、不锁框软分镜提示词编译与锚点防越界钳位等设计参考或适配自上述项目；
- 本地反推模型基于 [SmilingWolf WD ViT Tagger V3](https://huggingface.co/SmilingWolf/wd-vit-tagger-v3)（Apache-2.0）。

---

<div align="center">
  <strong>完整迭代记录请查看 <a href="./CHANGELOG.md">CHANGELOG.md</a></strong>
</div>
