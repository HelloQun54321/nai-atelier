<div align="center">
  <img src="./public/app-icon.png" width="96" alt="NAI Atelier icon" />

  # NAI Atelier

  **A local personal creative workshop for NovelAI**

  **[简体中文](./README.md) · [繁體中文](./README.zh-TW.md) · [English](./README.en.md) · [日本語](./README.ja.md) · [한국어](./README.ko.md)**

  **[Run from source](#quick-start)** · [Source version](./package.json) · [Changelog](./CHANGELOG.md) · [AGPL-3.0 License](./LICENSE)
</div>

---

## Overview

NAI Atelier is a local-first NovelAI creative workshop running on Windows, macOS (beta), or Android, connecting the entire daily workflow: **discover references → compose prompts → generate with live preview → refine with inpaint/outpaint → save as reusable personal assets**.

Style chains, characters, prompt snippets, persistent Vibe encodings, collections, and lossless original history images stay on your own device. Everyday exploration defaults to **Opus** free-tier dimensions and step ranges, with clear up-front cost estimates and confirmation whenever **Anlas** would be spent. Built upon and independently maintained from [kirafishy/NaiPromptManager](https://github.com/kirafishy/NaiPromptManager).

## Screenshots

<div align="center">
  <img src="./docs/screenshots/desktop-presets-gallery.webp" width="860" alt="Style chains and presets gallery" />
  <p><em>Style chains and presets gallery (Safe Mode blur enabled for screenshots)</em></p>
  <img src="./docs/screenshots/desktop-lab-workbench.webp" width="860" alt="Four-mode generation lab" />
  <p><em>Four-mode generation workbench</em></p>
  <img src="./docs/screenshots/mobile-presets-gallery.webp" width="300" alt="Mobile LAN touch interface" />
  <p><em>Mobile touch interface over home Wi-Fi</em></p>
</div>

## Quick Start

### Run from source (recommended)

On Windows, macOS, and Linux, run Atelier directly from the `main` branch to get new features and fixes as they land. We update desktop installers once the version is stable.

For the first run, install Git and Node.js (24.x recommended), then run these commands in a terminal.

```bash
git clone https://github.com/HelloQun54321/nai-atelier.git
cd nai-atelier
npm ci
npm run dev:local
```

When the server is ready, open [http://localhost:3000](http://localhost:3000) in your browser. For later sessions, run `npm run dev:local` from the `nai-atelier` folder. On Windows, you can also use the `NAI Atelier` desktop shortcut.

To update, stop the server. From the project folder, double-click `更新 NAI Atelier.bat` on Windows or run `sh scripts/update-local.sh` on macOS or Linux.

The source version saves your work and settings in the project’s `local-data/` folder by default. The desktop app uses a separate folder. Back up your data before switching.

### Other ways to run Atelier

| Edition | Requirements | How to start |
| --- | --- | --- |
| **Windows installer (older release)** | Windows 10/11 x64 (no Node.js or Git needed) | Download `NAI-Atelier-Setup-*.exe` from [Releases](https://github.com/HelloQun54321/nai-atelier/releases) |
| **macOS desktop app (beta)** | Apple Silicon (M series) | [Build and test the desktop app](./docs/MACOS_DESKTOP.md) (in Chinese) |
| **Docker Compose** | Docker Engine, Docker Compose v2, Git | Build and start the container from source |
| **Standalone Android APK** | Android 8.0+ (ARM64) | Install the APK; see the [Android guide (Chinese)](./docs/ANDROID_STANDALONE.md) |

<details>
<summary>Windows installation and updates</summary>

1. Run the setup wizard and choose an installation folder (it checks for the Microsoft VC++ x64 runtime if missing).
2. Open **NAI Atelier**, add your NovelAI `pst-` key (or shared-gateway / pay-per-call key) under **Global Settings → NovelAI & Anlas**, and click **Update dictionary** under **Data & Maintenance → Tag completion dictionary**.
3. Closing the window keeps Atelier running in the system tray for LAN access. To stop it, choose **Quit Atelier** from the tray menu. **App Updates** shows published versions.

</details>

### Docker Compose (Build from Source)

On a NAS or Linux server, run these commands from the repository root for both new deployments and upgrades. The host does not need Node.js.

```bash
mkdir -p -m 700 local-data local-cache backups
docker compose up -d --build
```

Open [http://localhost:3000](http://localhost:3000) on the host. On other devices, use the NAS address on your LAN, such as `http://192.168.1.20:3000`. If prompted for a four-digit PIN, run `docker compose logs atelier` on the NAS. Keep logs containing the PIN private.

**Use a trusted LAN only.** The default mapping publishes port 3000 on all host interfaces. Keep it off the public internet.

The container user (default UID/GID `1000:1000`) needs write access to `local-data/` for your work and settings, `local-cache/` for caches and tag dictionaries, and `backups/` for backups. If another non-root user owns these directories, set `ATELIER_UID` and `ATELIER_GID` to their numeric IDs in the repository’s `.env` and rebuild. If you change the backup path in Atelier, mount that path in `compose.override.yaml` too.

To update, sync the source code with Git and run `docker compose up -d --build`.

### Multi-Language & Mobile Access
- **Five UI Languages**: Switch instantly between Simplified Chinese, Traditional Chinese, English, Japanese, and Korean under **Appearance & Gallery → Language**. The built-in Creative Assistant replies in your chosen language while keeping English generation tags and asset names intact.
- **Phone over Home LAN**: Connect your phone to the same Wi-Fi, copy the LAN URL under **Data & Maintenance → LAN Access**, and enter the 4-digit PIN (requests route through the PC's network/proxy automatically; long-press cards to open the unified bottom action sheet).

## Key Features

- **Style Chains, `.naia` Bundles & Clipboard Collector**: Save complete style prompts, toggleable modules, multi-character setups, and sampling parameters. Organize with nested multi-folder trees, exchange `.naia` bundles (with visual preview picker and bundled Vibe/Precise References), find near-duplicate recipes locally via weighted artist/style similarity, and capture copied images, files, links, or prompt text automatically with the floating Windows Collector window.
- **Style Roll**: Draw random artist mixes from the full dictionary or selected local style chains with pinned tags, blocklists, favorite multipliers/guarantees, a 12-color weight proportion bar, and shared generation presets.
- **Four-Mode Generation Lab**: Unified workbench for **Text-to-Image, Image-to-Image, Inpainting (focused inpaint by default), and Outpainting (32px seam blending)**. Switch between full-text and categorized editing, clean/extract style prompts, proofread tags locally, position multiple characters on canvas, manage persistent Vibes & Precise References, and queue batches with live stage timers. **Creation history** opens inside the Lab. Browse branches and compare images or settings without changing your draft. Choose **Continue from here** to edit a version.
- **Prompt Library & Bilingual Tag Pills**: Customizable folder trees decoupled from 16 fixed semantic purpose tags, `@name` inline autocomplete, two-way projection with custom characters, AI snippet extraction/combination, bracket/numeric weight conversion, click-between insertion, double-click editing, and non-destructive tag muting/deletion.
- **Artist/Character Libraries, External Sources & Local WD Tagger**: Manage V4.5 and 7-part V5 artist sample packs (54,880 artists, per-card version toggle, in-place streaming sample generation) and folded character costume variants. Browse **AITag, Codex, Pixiv, Danbooru**, curate unified **Collections**, and run offline CPU **WD Tagger** inference (for private HTTPS reverse proxies, configure allowed origins in settings or via `PUT http://127.0.0.1:3000/api/lan/tagger-remote-access`).
- **Built-in Creative Assistant**: Connect 30+ LLM providers or custom endpoints to query/organize folders, edit prompts with per-session version history and red/green diff undo cards, silently fill missing Tag translations, manage queues, or run unattended Roll series under Read-Only / Standard / Full-Access permissions.
- **Multi-Key Vault, Key Pool & Liquid Glass Themes**: Manage official keys, `novelai-shared-gateway` member keys (streaming preview, personal quota ring, refill ETA), and pay-per-call relays; enable **Key Pool auto-rotation** (fill-ratio priority, zero-blocking start, background post-gen refresh, instant stop before spending Anlas). Includes Safe Mode blur, export metadata scrubbing, and **Liquid Glass** themes.

## Local Data & Backups

| Edition | Data Directory | Backup Method |
| --- | --- | --- |
| **From source** | `<repo-root>/local-data/` | One-click backup in settings, or stop the server and copy `local-data/` |
| **Windows Installer** | `%LOCALAPPDATA%\NAI Atelier\workspace\local-data` | One-click backup in **Data & Maintenance**, or quit from tray and copy `local-data` |
| **macOS beta** | `~/Library/Application Support/NAI Atelier/workspace/local-data` | Use the backup option in Settings or quit with `⌘Q` before copying `local-data` |
| **Docker Compose** | `./local-data/` on the host | One-click backups default to `./backups/` on the host and survive container recreation. Keep an extra copy on another drive. |
| **Standalone Android** | Private app storage (separate from PC) | **Uninstalling deletes private app data** — export a password-encrypted `.naiatelier` backup first |

> ⚠️ Never modify `database_id`, `database_name`, or `bucket_name` in `wrangler.toml`; they locate your existing local SQLite/R2 storage.

## Ecosystem & Credits

- Includes a SillyTavern extension for two-way style chain, Vibe, and zero-copy history sync with [st-chatu8](https://github.com/damoshen123/st-chatu8), plus `st-chatu` shared public queue support.
- Built on [kirafishy/NaiPromptManager](https://github.com/kirafishy/NaiPromptManager) (MIT), with thanks to [@ffdkj](https://github.com/ffdkj), [@AgIzT/NovelAI-Tag](https://github.com/AgIzT/NovelAI-Tag) (read-only online Codex integration authorized in [AgIzT/NovelAI-Tag#53](https://github.com/AgIzT/NovelAI-Tag/issues/53), preserving full author/contributor attributions and source links), [@Aaalice233/Aaalice_NAI_Launcher](https://github.com/Aaalice233/Aaalice_NAI_Launcher), [@damoshen123/st-chatu8](https://github.com/damoshen123/st-chatu8), [@baibai-git/ST-BaiBai-Image](https://github.com/baibai-git/ST-BaiBai-Image), [@sdnwls/nai-style-lab](https://github.com/sdnwls/nai-style-lab), [@yexi-by/dsh-unrestricted](https://github.com/yexi-by/dsh-unrestricted), [@clanso](https://github.com/clanso), [@jonigata/FramePlanner2](https://github.com/jonigata/FramePlanner2) (MIT), [@YILING0013/novelai_local_web](https://github.com/YILING0013/novelai_local_web) (GNU AGPL-3.0, comic panel polyline cutting, edge/vertex handles, smart equal-gutter/symmetry snapping & overlay frame geometry, and inspiration for the Lab’s version tree and comparison view), [@new-sankaku/manga-editor-desu](https://github.com/new-sankaku/manga-editor-desu) (GPL-3.0), and [SmilingWolf WD Tagger](https://huggingface.co/SmilingWolf/wd-vit-tagger-v3).
