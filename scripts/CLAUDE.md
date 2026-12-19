# scripts/ - 创作助手页面命令局部索引
> L2 | Parent: [../CLAUDE.md](../CLAUDE.md)

- `prompt-agent.mjs`：组装会话工具，向页面桥传递实际权限。
- `agent-runtime.mjs`：定义工具分组与模型预算。工作台命令不重复注册为顶层工具。
- `agent-page-tools.mjs`：用 `operate_current_page` 派发 `style_comic_bubbles` 和 `layout_comic_bubbles`。视觉模型用 `inspect_current_page_image` 传 `comic=true, hideLettering=true` 查看底图。排版命令接收整页归一化的 `avoid` 左上角矩形和 `speakers` 嘴部坐标。
- `agent-ui-bridge.mjs`：在会话与前端之间转发页面请求和回执。
- `agent-tools-extended.mjs`：通过 `manage_comic_studio` 的 `page_command` 复用漫画命令。
- `local-server.mjs`：检查构建输入并启动本地部署。

[PROTOCOL]: Update this header on change, then check CLAUDE.md
