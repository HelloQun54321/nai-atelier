# scripts/ - 创作助手域工具局部索引
> L2 | Parent: [../CLAUDE.md](../CLAUDE.md)

- `prompt-agent.mjs`：组装域工具并校验权限。分镜写回沿用模型超时。取消请求时中止分镜生成。
- `agent-runtime.mjs`：定义工具分组、输出与摘要预算。图片正文仅供模型读取。
- `agent-tools-library.mjs`：`manage_comic_studio` 的 `canvas_command` 仅派发漫画命令。`COMIC_READ_COMMANDS` 限定只读操作。`inspect_comic_canvas` 校验视觉能力并返回原生 JPEG。
- `agent-tools-creative.mjs`：提供编辑草稿、生成和实验室画布工具。
- `agent-tools-system.mjs`：提供设置、维护与工作区导航工具。
- `agent-headless-engines.mjs`：在服务端执行不依赖当前视图的创作任务。
- `agent-ui-bridge.mjs`：按会话和客户端匹配请求。仅画布观察命令放宽回执大小上限。
- `local-server.mjs`：检查构建输入并启动本地部署。

[PROTOCOL]: Update this header on change, then check CLAUDE.md
