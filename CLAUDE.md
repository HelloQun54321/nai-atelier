# NAI Atelier - 本地 NovelAI 创作工坊

React 19.2.3 + TypeScript 5.9.3 + Vite 6.4.3 + Wrangler 4.171.0 + Vitest 3.2.7

先读 [AGENTS.md](AGENTS.md) 和 [VIBER_INTENT.md](VIBER_INTENT.md)。模块约束见 [产品决策](docs/PRODUCT_DECISIONS.md)。严禁将 `local-data/` 用作测试夹具。

## 创作助手与漫画工作台

- [scripts/](scripts/CLAUDE.md) 注册域工具。后端执行资料操作，`services/agentCommands.ts` 派发内存草稿与画布命令。
- [components/comic/](components/comic/CLAUDE.md) 持有当前漫画页和撤销栈。
- [services/comic/](services/comic/CLAUDE.md) 定义草稿结构、图层规则、智能排版和渲染逻辑。排版只使用给定的避让框与说话者坐标，不另调视觉模型。
- [tests/](tests/CLAUDE.md) 分别验证草稿变换、页面桥和助手权限。
- `worker/` 提供本地数据接口。`desktop/` 与 `android/` 提供设备入口。

## 配置

- `PROJECT_AGENT.md` 注入创作助手常驻规则。与基础提示词合计不超过 10500 字节。
- `package.json` 定义构建与测试入口。`package-lock.json` 锁定依赖版本。
- `wrangler.toml` 指定 D1 与 R2 绑定。保持存储定位键不变。
