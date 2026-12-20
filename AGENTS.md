# AGENTS.md — AI 协作规则

> 改业务前先读 [VIBER_INTENT.md](./VIBER_INTENT.md)；改具体模块前按需读 [docs/PRODUCT_DECISIONS.md](./docs/PRODUCT_DECISIONS.md) 对应节（用户最新指令优先）。常用脚本见 `package.json`，测试环境变量见 [tests/README.md](./tests/README.md)。

## 数据与环境红线

- `local-data/` 是唯一事实源（D1 数据库、R2 原图、密钥与会话），**严禁删除、改名、移动或直接用作测试夹具**；变更内部结构或迁移须先确认。
- `wrangler.toml` 的 D1/R2 定位键由提交前门禁锁死，切勿改动；`local-cache/` 可再生成。
- Windows 临时目录严禁对主项目 `node_modules` 建目录链接后递归删除（必须先解除链接并核对主目录完整）。

## 协作与方案边界

- **改一处、查一片**：修改前主动核查同类入口、实验室四模式、不同模型/Key、桌面与手机断点、明暗主题与安全模式、旧数据兼容；新增或改动任何界面须严守「界面自明、少字无说教」（删掉操作教程、复述下方内容的副标题与重复标签）；目标明确且低风险的一致性问题直接一并修齐。
- **方案未定先问清**：多种产品方案、未指定布局、改变现有工作流、或涉及迁移/删除/密钥/付费请求/公开发布时，先问清再动手。
- **双轨并行协作**：
  - **多顶层对话（不同任务并发）**：开工前先看当前路径、分支与 `git status`；主目录干净且单任务时直接改主目录，若主目录已有他人未提交改动或明确并发开发，按 `parallel-worktree` 技能在 `..\NaiPromptManager-wt\<slug>` 开独立 `git worktree` + `wt/<slug>` 分支（独立 `npm ci`，禁挂载主目录 `local-data/` 与 `3000` 端口）。
  - **单对话多子代理（同一任务拆分）**：严禁子代理建分支、切分支或 `git commit`；主 Agent 先定公共契约并划分互不重叠的文件范围，子代理同目录并行改文件（仅确实会改重或需独立构建时用临时隔离工作区），最后由主 Agent 统一接线、验证与提交。
  - **共用目录防误伤**：严禁触碰任务范围外他人的改动或未跟踪文件（禁 `git checkout --` / `git restore` / `git stash` / `git clean`）；有文件交集先请用户协调。
- **防多图阻塞**：主对话禁止连续 `read_file` 超过 5 张原始大图；批量看图优先派子代理或拼 JPEG 缩略图网格（<1 MB）。

## 验证、文档与提交

- **分级验证**：用户要求「只修改不验证」时立即停止追测。纯 CSS/文档用 `NAI_CHECK_SCOPE=minimal`；样式微调或局部交互用 `-t` 跑最相关单测并用 `NAI_CHECK_SCOPE=code`；网关/计价跑 `npm run test:gateway`（改官方常量同步 5 文件须加 `npm run test:live-sync`）；跨模块重构或类型契约变更跑完整回归与默认 `full`。
- **只测行为与数据边界**：纯皮肤/排版微调不新增 jsdom 测试；撞到锁死旧 DOM/样式的脆弱断言直接删，绝不机械改绿。
- **文档修订原则**：只把已确认决定直接修订进对应节，拒绝堆叠补丁段、免责律师腔与复述代码；用户可见改动记入 `CHANGELOG.md` 当日顶部。
- **提交与版本**：验证通过后用显式路径精准提交（禁 `git add -A`/`.`/`-a`、`--no-verify`，必须带 `-m`），**`git push` 须等用户明确要求**。电脑端每次提交前用 `node scripts/bump-version.mjs <major|minor|patch>` 同步升版（纯 Android 仅升 `android/gradle.properties` 的 `atelierAndroidBuild`）。
- **分支合并与收尾扫描**：`wt/*` 或特性 worktree 分支内只提交业务代码与测试，**不提前升版、不改 `CHANGELOG.md`**，留到合并回 `main` 后统一处理。每次任务收尾汇报前，运行 `node scripts/worktree-status.mjs` 只读扫描其他并行 worktree 状态（区分「已干净提交待合并」与「开发中」，默认折叠外部历史目录），并在汇报末尾附带一句状态提示；**严禁静默合并**，待用户确认后再由主目录 Agent 统一合并、验证、升版并安全清理 worktree。
- **语言**：文档与代码注释用中文，提交信息用英文；沿用现有风格，不做无关重构。
