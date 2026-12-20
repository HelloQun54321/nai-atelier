---
name: parallel-worktree
description: >-
  当需要在 NAI Atelier 中并行开展独立任务、检测到主目录已有他人未提交改动需要隔离开发、
  任务收尾需要扫描其他并行 worktree 待合并状态、或用户确认将并行分支合并回 main 并安全清理 worktree 时自动启用。
---

# NAI Atelier 并行 Worktree 协作与安全合并 SOP

本技能用于多顶层 Agent 对话并行开发时的标准操作流程（单对话拆分子代理做同一任务时，遵循 `AGENTS.md` 中的同目录划界规则，不新建 Git 分支）。

## 1. 创建隔离 Worktree

当主目录 `D:\NaiPromptManager` 已有他人未提交改动，或用户明确需要并行开展独立任务时：

1. 确定简短英文标识 `<slug>`（小写字母、数字与连字符，例如 `fix-topbar-scroll`），统一落位在主目录同级容器目录 `..\NaiPromptManager-wt\<slug>`，分支名为 `wt/<slug>`：
   ```powershell
   git worktree add -b wt/<slug> ..\NaiPromptManager-wt\<slug> main
   ```
2. 在新 worktree 内**独立安装依赖**（`scripts/check-staged.mjs` 提交门禁依赖工作区根目录的 `node_modules`，且 Windows 下严禁对主目录 `node_modules` 建目录链接后递归删除）：
   ```powershell
   cd ..\NaiPromptManager-wt\<slug>
   npm ci
   ```
3. **未入库配置与数据红线**：
   - 严禁复制、移动或挂载主目录的 `local-data/`；
   - 若任务需要 `.dev.vars`、`.env` 或 `public/tag-data/` 等被 `.gitignore` 忽略的文件，仅按需手动复制必要文件。

## 2. 分支内开发、验证与提交

1. **隔离本地预览**：单元测试（`npm test`、`npm run test:node`、`npm run test:gateway`）与 `npm run build` 可直接在 worktree 运行；如需起本地 wrangler 服务验收，必须使用独立 `--persist-to ./.verify-persist` 与空闲端口（避开主目录默认的 `3000` 端口）。
2. **避开公共热点文件**：在 `wt/<slug>` 分支内**只提交业务代码与测试，不要提前跑 `scripts/bump-version.mjs`，也不要修改 `CHANGELOG.md`**，统一留到合并回 `main` 后处理。
3. **精准提交**：使用显式文件路径 `git add <file...>` 并遵守 `scripts/check-commit-msg.mjs` 的英文单行 Conventional Commits 格式（小写开头、无句号），禁止 `git add -A` / `.` / `-a` 与 `--no-verify`。

## 3. 任务收尾只读扫描（每次收尾必查）

每次任务收尾准备向用户汇报前，在当前仓库运行只读巡检脚本（不修改任何文件）：

```powershell
node scripts/worktree-status.mjs
```

根据输出状态处理：
- **`ready_to_merge`（待合并）**：工作区干净且领先 `main` 至少 1 个提交。在汇报末尾用 1 句话告知用户分支名、领先提交数与最近提交摘要，并询问是否顺手合回 `main`；**严禁未经用户确认静默合并**。
- **`in_progress`（开发中）**：工作区存在未提交改动或未跟踪文件。如实标明「仍在开发中」，**严禁触碰或合并**。
- **`synced` / `legacy_external`**：已同步无新增提交，或外部历史目录（默认折叠；仅在用户明确询问全量 worktree 时加 `--all` 查看）。

## 4. 主目录一键合并与安全清理（用户确认后执行）

必须在主目录 `D:\NaiPromptManager`（且当前位于 `main` 分支、工作区干净）执行：

1. **逐个合并**：
   ```powershell
   git merge wt/<slug>
   ```
   - 若无冲突，直接通过；
   - 若出现冲突，阅读两边改动与意图后融合解决；遇到产品策略分歧则暂停向用户确认。
2. **统一验证与发版收口**：
   - 合并全部目标分支后，按 `AGENTS.md` 的分级验证规则运行对应测试与构建；
   - 统一执行 `node scripts/bump-version.mjs <patch|minor|major>` 并按需补充 `CHANGELOG.md` 当日顶部条目（如涉及用户可见改动），精准提交。
3. **安全拆除 worktree（先检链接再删目录）**：
   - 删除前先检查目标 worktree 内是否存在指向主项目 `node_modules` 或 `local-data` 的符号链接/Junction；若存在，必须先用 `fs.unlinkSync` / `cmd /c rmdir` 单独摘除链接并核对主目录完整，绝不递归删除链接；
   - 确认安全后移除 worktree 与分支：
     ```powershell
     git worktree remove ..\NaiPromptManager-wt\<slug>
     git branch -d wt/<slug>
     git worktree prune
     ```
   - 清理结束后确认 `git worktree list` 正常且主目录 `node_modules`、`local-data/` 完好无损。
