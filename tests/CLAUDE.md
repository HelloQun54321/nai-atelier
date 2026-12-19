# tests/ - 漫画助手回归局部索引
> L2 | Parent: [../CLAUDE.md](../CLAUDE.md)

- `run.mjs`：通过 `unit` 和 `node` 分派测试，隔离环境见 [README.md](README.md)。
- `services/comicAgentLayout.test.ts`：验证样式白名单、气泡 ID、图片底图与失败原子性。
- `services/comicSmartLayout.test.ts`：验证排版避让、台词适配、画格边界和无空间拒绝。
- `components/ComicStudio.test.tsx`：通过客户端命令桥验证隐藏嵌字预览、只读拒绝、批量写入和撤销。
- `scripts/agent-runtime.test.mjs`：检查画布观察与普通命令的回执上限。
- `scripts/prompt-agent.test.mjs`：验证漫画域命令、视觉权限、切页回执与上下文预算。
- `scripts/repo-invariants.test.mjs`：检查常驻指令体量和仓库约束。

[PROTOCOL]: Update this header on change, then check CLAUDE.md
