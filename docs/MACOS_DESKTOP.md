# macOS 桌面测试版

首批测试面向 Apple Silicon（M 系列）。测试包使用 ad hoc 临时签名，尚未使用 Apple Developer ID 签名或完成公证。Intel Mac 可尝试在本机生成 x64 包，当前自动验收只覆盖 arm64。

## 安装

前往仓库的 [macOS desktop 构建记录](https://github.com/HelloQun54321/nai-atelier/actions/workflows/macos.yml)，选择通过验证的提交，登录 GitHub 后下载页面下方的 `NAI-Atelier-mac-arm64`。测试包保留 7 天。

1. 解压下载的文件，在解压目录运行 `shasum -a 256 -c *.sha256`。确认 DMG 和 ZIP 都显示 `OK`。
2. 打开 DMG，将 **NAI Atelier** 拖入「应用程序」。也可以解压内层 ZIP 安装同一份应用。
3. 如果系统阻止首次打开，先确认仓库、提交和校验结果。确认信任该版本后，在「系统设置 → 隐私与安全性」中查看该应用的打开选项。请保留系统的全局安全设置。

## 使用与更新

| 操作 | macOS 行为 |
| --- | --- |
| `⌘,` 和 `⌘F` | 打开全局设置、聚焦当前页面的搜索框 |
| `⌘W` 或关闭窗口 | 留在程序坞，手机仍可通过局域网访问。点程序坞图标恢复窗口 |
| `⌘Q` | 退出应用并停止本地服务 |
| 批量生成 | 程序坞显示进度，后台任务结束时提醒 |
| 风格串收集 | 手动开启后只收集新复制的图片直链，按钮和程序坞显示进度。暂不支持 Windows 置顶窗的图片、文件及纯文本收集 |
| Pixiv 登录 | 系统将 `pixiv://` 交给工坊时自动回调，也可以手动完成 |
| 系统代理 | 优先使用环境变量，否则读取系统启用的 HTTPS 或 HTTP 代理 |

默认个人数据目录为 `~/Library/Application Support/NAI Atelier/workspace/local-data`，与源码版分开。默认备份保存在「文稿」下的 `NAI Atelier Backups`。第一次试用请先备份已有作品，避免多个实例共用数据目录。

「应用更新」只提示已在 Releases 发布且与当前芯片匹配的版本。测试构建从 Actions 获取。更新前先结束任务并备份，按 `⌘Q` 退出，再用新版应用覆盖旧版，原有数据保留。

## 本机构建与验证

在 Mac 上准备 Node.js 24 和 npm，在仓库根目录执行以下命令。

```bash
npm ci
npm run build:desktop
```

输出位于 `release/`，包含 `NAI-Atelier-<版本>-mac-arm64.dmg`、同名 ZIP 及各自的 SHA-256 校验文件。只需解包目录时运行 `npm run build:desktop:dir`。构建使用对应架构的 Node、workerd、sharp 和 ONNX Runtime。

在 Apple Silicon 上可使用临时合成工作区验证已构建的应用。

```bash
NAI_DESKTOP_TEST_EXE="$PWD/release/mac-arm64/NAI Atelier.app/Contents/MacOS/NAI Atelier" \
  npm run test:node -- tests/integration/desktop-package.test.mjs
```

[自动构建流程](../.github/workflows/macos.yml) 使用模拟的生图服务验证四种模式、Roll 串和 Vibe，再从 DMG 复制应用，检查签名、架构、首屏、窄窗口设置、原图读写、备份和退出重启。正式分发前还需在日常使用的 Mac 上确认系统权限、文件选择、窗口操作和外部登录体验。

感谢 [@kcgoofee-jpg](https://github.com/kcgoofee-jpg) 在 [PR #2](https://github.com/HelloQun54321/nai-atelier/pull/2) 中提供初版 macOS 适配与真机测试。
