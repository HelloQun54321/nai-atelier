# 测试运行补充

常用命令见 `package.json`（`test` / `test:gateway` / `test:node` / `test:live-sync` / `test:android`）。

- `tests/run.mjs` 自动通过 `tests/support/node-environment.mjs` 把 Node 测试隔离到 `tests/.tmp/`，绝不触碰主项目 `local-data/`。需要读写文件的测试统一用 `createWorkspace()` / `removeWorkspace()`。
- 可通过绝对路径环境变量 `NAI_TEST_TEMP_ROOT` 与 `NAI_TEST_LOG_ROOT` 将临时目录和日志移出仓库。
- 联网检查所长法典：`$env:CODEX_LIVE_TEST='1'; npm run test -- tests/live/codex-live.test.ts`；Android 隔离模拟器回归：`$env:ANDROID_SERIAL='emulator-5556'; npm run test:android`（勿连真机）。
