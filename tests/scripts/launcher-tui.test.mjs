import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, readFile, mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import {
  SUPPORTED_LAUNCHER_LANGUAGES,
  createQrMatrix,
  detectLauncherLanguage,
  displayWidth,
  mapLocaleToLanguage,
  renderLauncherFrame,
  renderQrHalfBlocks,
  resolveLauncherHotkeyAction,
  shouldEnableLauncherTui,
  stripAnsi,
} from '../../scripts/launcher-tui.mjs';
import {
  WT_PROFILE_NAME,
  WT_SCHEME_NAME,
  buildWindowsTerminalFragment,
  ensureWindowsTerminalFragment,
} from '../../scripts/launcher-shell.mjs';

describe('launcher-tui and launcher-shell', () => {
  test('renderQrHalfBlocks 生成等宽半块二维码并在超长输入时安全降级', () => {
    const qr = renderQrHalfBlocks('http://10.152.159.228:3000');
    assert.ok(qr, '应生成有效二维码');
    assert.equal(qr.width, 27); // Version 2 (25) + quiet(1)*2
    assert.equal(qr.lines.length, 14); // ceil(27 / 2)
    for (const line of qr.lines) {
      assert.equal(displayWidth(line), qr.width);
    }
    // 校验两份 ISO/IEC 18004 格式信息位完全一致且左下暗模块为 1
    const m = createQrMatrix('http://10.152.159.228:3000');
    const n = m.length;
    const copy1 = [
      m[8][0], m[8][1], m[8][2], m[8][3], m[8][4], m[8][5], m[8][7], m[8][8],
      m[7][8], m[5][8], m[4][8], m[3][8], m[2][8], m[1][8], m[0][8],
    ];
    const copy2 = [
      m[n - 1][8], m[n - 2][8], m[n - 3][8], m[n - 4][8], m[n - 5][8], m[n - 6][8], m[n - 7][8],
      m[8][n - 8], m[8][n - 7], m[8][n - 6], m[8][n - 5], m[8][n - 4], m[8][n - 3], m[8][n - 2], m[8][n - 1],
    ];
    assert.deepEqual(copy1, copy2);
    assert.equal(m[n - 8][8], 1);
    assert.equal(renderQrHalfBlocks('x'.repeat(300)), null);
  });

  test('shouldEnableLauncherTui 在打包、CI、纯日志与非 TTY 模式下自动禁用', () => {
    assert.equal(shouldEnableLauncherTui({ stdout: { isTTY: true }, env: {}, packaged: false }), true);
    assert.equal(shouldEnableLauncherTui({ stdout: { isTTY: true }, env: {}, packaged: true }), false);
    assert.equal(shouldEnableLauncherTui({ stdout: { isTTY: true }, env: { CI: 'true' }, packaged: false }), false);
    assert.equal(shouldEnableLauncherTui({ stdout: { isTTY: true }, env: { NAI_PLAIN_LOG: '1' }, packaged: false }), false);
    assert.equal(shouldEnableLauncherTui({ stdout: { isTTY: false }, env: {}, packaged: false }), false);
  });

  test('mapLocaleToLanguage 与 detectLauncherLanguage 正确识别五语与覆盖优先级', () => {
    assert.equal(mapLocaleToLanguage('zh-CN'), 'zh-CN');
    assert.equal(mapLocaleToLanguage('zh_SG.UTF-8'), 'zh-CN');
    assert.equal(mapLocaleToLanguage('zh-TW'), 'zh-TW');
    assert.equal(mapLocaleToLanguage('zh-HK'), 'zh-TW');
    assert.equal(mapLocaleToLanguage('zh-Hant-MO'), 'zh-TW');
    assert.equal(mapLocaleToLanguage('ja-JP'), 'ja');
    assert.equal(mapLocaleToLanguage('ko_KR.UTF-8'), 'ko');
    assert.equal(mapLocaleToLanguage('en-US'), 'en');
    assert.equal(mapLocaleToLanguage('fr-FR'), 'en');
    assert.equal(mapLocaleToLanguage('C.UTF-8'), '');

    assert.equal(detectLauncherLanguage({ env: { NAI_LANG: 'ja', LANG: 'zh_CN.UTF-8' }, intlLocale: 'en-US' }), 'ja');
    assert.equal(detectLauncherLanguage({ env: { LANG: 'ko_KR.UTF-8' }, intlLocale: 'zh-CN' }), 'ko');
    assert.equal(detectLauncherLanguage({ env: { LANG: 'C.UTF-8' }, intlLocale: 'zh-HK' }), 'zh-TW');
    assert.equal(detectLauncherLanguage({ env: {}, intlLocale: 'en-GB' }), 'en');
  });

  test('五种语言（zh-CN / zh-TW / en / ja / ko）渲染双栏二维码卡片均严格对齐', () => {
    for (const language of SUPPORTED_LAUNCHER_LANGUAGES) {
      const frame = renderLauncherFrame({
        language,
        version: '1.285.2',
        phase: 'running',
        elapsedSec: '1.0',
        displayUrl: 'http://localhost:3000',
        lanUrls: ['http://10.152.159.228:3000'],
        lanPin: '0000',
        proxyLabel: '127.0.0.1:7897',
        dataPath: 'D:\\NaiPromptManager\\local-data',
        tagInstalled: true,
        tagCount: 339773,
      }, { columns: 80, showHotkeys: true, mode: 'dashboard', logs: [{ level: 'warn', text: 'test' }] });
      const rows = frame.split('\n');
      const expectedWidth = displayWidth(rows[0]);
      assert.equal(expectedWidth, 76, `${language} 顶边框应为 76 列`);
      for (const [idx, row] of rows.entries()) {
        assert.equal(displayWidth(row), expectedWidth, `${language} 第 ${idx + 1} 行对齐失败: ${stripAnsi(row)}`);
      }
    }
  });

  test('各状态帧（启动中、双栏二维码、单栏无局域网、日志、报错）每行宽度严格对齐', () => {
    const cases = [
      {
        name: 'starting',
        state: {
          version: '1.285.2',
          phase: 'starting',
          displayUrl: 'http://localhost:3000',
          statusText: '核心页面服务与图片网关正在并行启动...',
          steps: [
            { id: 'deps', label: '检查依赖与构建产物', status: 'done', detail: '代码未变化' },
            { id: 'worker', label: '启动核心页面服务', status: 'active', detail: '并行启动中...' },
            { id: 'gateway', label: '启动图片与代理网关', status: 'pending', detail: '' },
          ],
        },
        options: { columns: 80, spinnerIndex: 2, showHotkeys: true, mode: 'dashboard' },
      },
      {
        name: 'running-dual-qr',
        state: {
          version: '1.285.2',
          phase: 'running',
          elapsedSec: '1.0',
          displayUrl: 'http://localhost:3000',
          lanUrls: ['http://10.152.159.228:3000'],
          lanPin: '0000',
          proxyLabel: '127.0.0.1:7897',
          dataPath: 'D:\\NaiPromptManager\\local-data',
          tagSummary: '已就绪 · 34.0 万条',
          toast: '已唤起浏览器：http://localhost:3000',
        },
        options: {
          columns: 80,
          showHotkeys: true,
          mode: 'dashboard',
          logs: [{ level: 'warn', text: '测试告警徽标对齐' }],
        },
      },
      {
        name: 'running-single-no-lan',
        state: {
          version: '1.285.2',
          phase: 'running',
          elapsedSec: '1.2',
          displayUrl: 'http://localhost:3000',
          lanUrls: [],
          lanPin: '',
          proxyLabel: '',
          dataPath: 'D:\\NaiPromptManager\\local-data',
          tagSummary: '',
        },
        options: { columns: 80, showHotkeys: true, mode: 'dashboard' },
      },
      {
        name: 'logs-mode',
        state: {
          version: '1.285.2',
          phase: 'running',
          elapsedSec: '1.0',
          displayUrl: 'http://localhost:3000',
        },
        options: {
          columns: 80,
          showHotkeys: true,
          mode: 'logs',
          logs: [
            { level: 'info', text: '⚡ Done in 56ms' },
            { level: 'info', text: 'Tag 更新服务: http://127.0.0.1:3002' },
            { level: 'warn', text: '未检测到 Tag 词库数据' },
            { level: 'error', text: '模拟错误日志输出测试' },
          ],
        },
      },
      {
        name: 'error',
        state: {
          version: '1.285.2',
          phase: 'error',
          errorMessage: '3000 端口被其他进程占用，请检查原窗口',
        },
        options: { columns: 80, showHotkeys: true, mode: 'dashboard' },
      },
    ];

    for (const item of cases) {
      const frame = renderLauncherFrame(item.state, item.options);
      const rows = frame.split('\n');
      assert.ok(rows.length >= 6, `${item.name} 应渲染完整卡片`);
      const expectedWidth = displayWidth(rows[0]);
      assert.equal(expectedWidth, 76, `${item.name} 顶边框应为 76 列`);
      for (const [idx, row] of rows.entries()) {
        assert.equal(
          displayWidth(row),
          expectedWidth,
          `${item.name} 第 ${idx + 1} 行宽度未对齐：${stripAnsi(row)}`
        );
      }
    }
  });

  test('resolveLauncherHotkeyAction 支持免切输入法数字键 1-4、全角、Ctrl 组合与旧字母兼容并忽略中文散字', () => {
    assert.equal(resolveLauncherHotkeyAction('1'), 'open');
    assert.equal(resolveLauncherHotkeyAction('2'), 'restart');
    assert.equal(resolveLauncherHotkeyAction('3'), 'logs');
    assert.equal(resolveLauncherHotkeyAction('4'), 'quit');
    // 全角数字与全角字母
    assert.equal(resolveLauncherHotkeyAction('１'), 'open');
    assert.equal(resolveLauncherHotkeyAction('２'), 'restart');
    assert.equal(resolveLauncherHotkeyAction('３'), 'logs');
    assert.equal(resolveLauncherHotkeyAction('４'), 'quit');
    assert.equal(resolveLauncherHotkeyAction('ｒ'), 'restart');
    // 英文原字母与 Ctrl 组合
    assert.equal(resolveLauncherHotkeyAction('o'), 'open');
    assert.equal(resolveLauncherHotkeyAction('R'), 'restart');
    assert.equal(resolveLauncherHotkeyAction('l'), 'logs');
    assert.equal(resolveLauncherHotkeyAction('Q'), 'quit');
    assert.equal(resolveLauncherHotkeyAction('\x0f'), 'open');
    assert.equal(resolveLauncherHotkeyAction('\x12'), 'restart');
    assert.equal(resolveLauncherHotkeyAction('\x0c'), 'logs');
    assert.equal(resolveLauncherHotkeyAction('\x11'), 'quit');
    assert.equal(resolveLauncherHotkeyAction('\x03'), 'quit');
    // Esc 仅在日志视图返回卡片，仪表盘与中文输入法散字安全忽略
    assert.equal(resolveLauncherHotkeyAction('\x1b', { mode: 'dashboard' }), null);
    assert.equal(resolveLauncherHotkeyAction('\x1b', { mode: 'logs' }), 'logs');
    assert.equal(resolveLauncherHotkeyAction('人'), null);
    assert.equal(resolveLauncherHotkeyAction('哦'), null);
  });

  test('ensureWindowsTerminalFragment 幂等写入隐藏亚克力 Fragment 且不触碰用户设置', async () => {
    const tempDir = await mkdtemp(join(tmpdir(), 'nai-wt-frag-'));
    try {
      const projectDir = join(tempDir, 'project');
      const localAppData = join(tempDir, 'localappdata');
      await mkdir(join(projectDir, 'public'), { recursive: true });
      await writeFile(join(projectDir, 'public', 'nai-atelier.ico'), 'ico');

      const built = buildWindowsTerminalFragment({ projectDir });
      assert.equal(built.profiles[0].name, WT_PROFILE_NAME);
      assert.equal(built.profiles[0].hidden, true);
      assert.equal(built.profiles[0].useAcrylic, true);
      assert.equal(built.profiles[0].colorScheme, WT_SCHEME_NAME);
      assert.equal(built.profiles[0].icon, join(projectDir, 'public', 'nai-atelier.ico'));

      const first = ensureWindowsTerminalFragment({ projectDir, localAppData, os: 'win32' });
      assert.equal(first.updated, true);
      const written = JSON.parse(await readFile(first.path, 'utf8'));
      assert.equal(written.profiles[0].name, WT_PROFILE_NAME);

      const second = ensureWindowsTerminalFragment({ projectDir, localAppData, os: 'win32' });
      assert.equal(second.updated, false);

      const nonWin = ensureWindowsTerminalFragment({ projectDir, localAppData, os: 'linux' });
      assert.equal(nonWin.updated, false);
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });
});
