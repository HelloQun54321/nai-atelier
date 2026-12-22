import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { mkdtemp, rm, readFile, mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import {
  DEFAULT_LAUNCHER_THEME,
  LAUNCHER_THEME_PRESETS,
  PALETTE,
  SUPPORTED_LAUNCHER_LANGUAGES,
  createLauncherPalette,
  createLauncherTui,
  createQrMatrix,
  detectLauncherLanguage,
  displayWidth,
  getLauncherMessages,
  loadLauncherTheme,
  mapLocaleToLanguage,
  nextLauncherTheme,
  normalizeLauncherTheme,
  renderLauncherFrame,
  renderQrHalfBlocks,
  resolveLauncherHotkeyAction,
  saveLauncherTheme,
  shouldEnableLauncherTui,
  stripAnsi,
} from '../../scripts/launcher-tui.mjs';
import {
  WT_PROFILE_NAME,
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

  test('createLauncherPalette 派生六套预设与自定义 Hex，非法值回退默认蓝', () => {
    assert.deepEqual(LAUNCHER_THEME_PRESETS.map(item => item.id), ['blue', 'orange', 'amber', 'crimson', 'emerald', 'violet']);
    assert.equal(DEFAULT_LAUNCHER_THEME, 'blue');
    assert.equal(PALETTE.theme, 'blue');
    assert.equal(PALETTE.accent, '\x1b[38;2;13;139;242m');
    assert.deepEqual(PALETTE.brandGradient, [[13, 139, 242], [110, 185, 247]]);

    const expectedRgb = {
      blue: [13, 139, 242],
      orange: [249, 115, 22],
      amber: [245, 158, 11],
      crimson: [244, 63, 94],
      emerald: [16, 185, 129],
      violet: [168, 85, 247],
    };
    const accents = new Set();
    for (const preset of LAUNCHER_THEME_PRESETS) {
      const palette = createLauncherPalette(preset.id);
      const [r, g, b] = expectedRgb[preset.id];
      assert.equal(palette.theme, preset.id);
      assert.equal(palette.accent, `\x1b[38;2;${r};${g};${b}m`);
      assert.equal(palette.borderAccent, palette.accent);
      assert.match(palette.accentLight, /^\x1b\[38;2;\d+;\d+;\d+m$/);
      assert.match(palette.accentSoft, /^\x1b\[38;2;\d+;\d+;\d+m$/);
      assert.ok(palette.pillPin.includes('\x1b[1m'));
      assert.match(palette.keyCap, /^\x1b\[48;2;\d+;\d+;\d+m\x1b\[38;2;\d+;\d+;\d+m$/);
      assert.equal(palette.green, PALETTE.green);
      assert.equal(palette.red, PALETTE.red);
      assert.equal(palette.pillGreen, PALETTE.pillGreen);
      assert.equal(palette.border, PALETTE.border);
      assert.deepEqual(palette.brandGradient[0], [r, g, b]);
      assert.equal(palette.brandGradient[1].length, 3);
      accents.add(palette.accent);
    }
    assert.equal(accents.size, LAUNCHER_THEME_PRESETS.length);

    const custom = createLauncherPalette('#123ABC');
    assert.equal(custom.theme, '#123abc');
    assert.equal(custom.accent, '\x1b[38;2;18;58;188m');
    assert.equal(normalizeLauncherTheme('#f97316'), 'orange');
    assert.equal(normalizeLauncherTheme('not-a-theme'), 'blue');
    assert.equal(createLauncherPalette('not-a-theme').theme, 'blue');
    assert.equal(createLauncherPalette(undefined).accent, PALETTE.accent);
    assert.equal(nextLauncherTheme('blue'), 'orange');
    assert.equal(nextLauncherTheme('violet'), 'blue');
    assert.equal(nextLauncherTheme('#123abc'), 'blue');

    const orangePalette = createLauncherPalette('orange');
    const themedFrame = renderLauncherFrame({
      phase: 'running',
      displayUrl: 'http://localhost:3000',
    }, { columns: 80, palette: orangePalette });
    assert.ok(themedFrame.includes(orangePalette.borderAccent));
    assert.ok(themedFrame.includes(orangePalette.keyCap));
  });

  test('五种语言含 [5] 主题的主界面、启动中与报错帧均严格 76 列对齐', () => {
    const cases = [
      {
        phase: 'running',
        state: {
          elapsedSec: '1.0',
          lanUrls: ['http://10.152.159.228:3000'],
          lanPin: '0000',
          proxyLabel: '127.0.0.1:7897',
          dataPath: 'D:\\NaiPromptManager\\local-data',
          tagSummary: '已就绪 · 34.0 万条',
        },
      },
      {
        phase: 'starting',
        state: {
          statusText: '核心页面服务与图片网关正在并行启动...',
          steps: [
            { id: 'deps', label: '检查依赖与构建产物', status: 'done', detail: '代码未变化' },
            { id: 'worker', label: '启动核心页面服务', status: 'active', detail: '并行启动中...' },
            { id: 'gateway', label: '启动图片与代理网关', status: 'pending', detail: '' },
          ],
        },
      },
      {
        phase: 'error',
        state: { errorMessage: '3000 端口被其他进程占用，请检查原窗口' },
      },
    ];

    for (const language of SUPPORTED_LAUNCHER_LANGUAGES) {
      const msg = getLauncherMessages(language);
      for (const item of cases) {
        const frame = renderLauncherFrame({
          language,
          version: '1.289.75',
          displayUrl: 'http://localhost:3000',
          ...item.state,
          phase: item.phase,
        }, { columns: 80, showHotkeys: true, mode: 'dashboard' });
        const rows = frame.split('\n');
        assert.equal(displayWidth(rows[0]), 76, `${language}/${item.phase} 顶边框应为 76 列`);
        for (const [idx, row] of rows.entries()) {
          assert.equal(displayWidth(row), 76, `${language}/${item.phase} 第 ${idx + 1} 行宽度未对齐`);
        }
        if (item.phase !== 'error') {
          const plain = stripAnsi(frame);
          assert.ok(plain.includes(` 5  ${msg.keyTheme}`), `${language} 快捷栏应包含 5 ${msg.keyTheme}`);
        }
      }
    }
  });

  test('主题配置原子读写、环境变量优先级与切主题回调（仅临时目录）', async () => {
    const tempRoot = mkdtempSync(join(tmpdir(), 'nai-launcher-theme-'));
    const filePath = join(tempRoot, 'local-data', 'launcher-theme.json');
    try {
      assert.equal(loadLauncherTheme({ env: {}, filePath }), 'blue');
      assert.equal(await saveLauncherTheme('orange', { filePath }), true);
      assert.deepEqual(JSON.parse(readFileSync(filePath, 'utf8')), { theme: 'orange' });
      assert.equal(loadLauncherTheme({ env: {}, filePath }), 'orange');
      assert.equal(loadLauncherTheme({ env: { NAI_LAUNCHER_THEME: '#123ABC' }, filePath }), '#123abc');
      assert.equal(loadLauncherTheme({ env: { NAI_LAUNCHER_THEME: 'invalid' }, filePath }), 'orange');
      assert.equal(await saveLauncherTheme('bogus', { filePath }), false);
      assert.equal(loadLauncherTheme({ env: {}, filePath }), 'orange');

      await writeFile(filePath, '{broken json', 'utf8');
      assert.equal(loadLauncherTheme({ env: {}, filePath }), 'blue');

      let pendingSave = null;
      const seenThemes = [];
      const api = createLauncherTui({
        enabled: true,
        theme: 'blue',
        onThemeChange: nextTheme => {
          seenThemes.push(nextTheme);
          pendingSave = saveLauncherTheme(nextTheme, { filePath });
        },
      });
      const origWrite = process.stdout.write;
      process.stdout.write = () => true;
      try {
        assert.equal(api.cycleTheme(), 'orange');
      } finally {
        process.stdout.write = origWrite;
      }
      await pendingSave;
      assert.deepEqual(seenThemes, ['orange']);
      assert.equal(loadLauncherTheme({ env: {}, filePath }), 'orange');

      const customApi = createLauncherTui({ enabled: true, theme: '#123abc' });
      process.stdout.write = () => true;
      try {
        assert.equal(customApi.cycleTheme(), 'blue');
      } finally {
        process.stdout.write = origWrite;
      }
    } finally {
      rmSync(tempRoot, { recursive: true, force: true });
    }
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

  test('resolveLauncherHotkeyAction 支持免切输入法数字键 1-5、主题键、全角、Ctrl 组合与旧字母兼容并忽略中文散字', () => {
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
    assert.equal(resolveLauncherHotkeyAction('5'), 'theme');
    assert.equal(resolveLauncherHotkeyAction('５'), 'theme');
    assert.equal(resolveLauncherHotkeyAction('t'), 'theme');
    assert.equal(resolveLauncherHotkeyAction('T'), 'theme');
    assert.equal(resolveLauncherHotkeyAction('\x14'), 'theme');
    assert.equal(resolveLauncherHotkeyAction('5', { mode: 'logs' }), 'theme');
    // Esc 仅在日志视图返回卡片，仪表盘与中文输入法散字安全忽略
    assert.equal(resolveLauncherHotkeyAction('\x1b', { mode: 'dashboard' }), null);
    assert.equal(resolveLauncherHotkeyAction('\x1b', { mode: 'logs' }), 'logs');
    assert.equal(resolveLauncherHotkeyAction('人'), null);
    assert.equal(resolveLauncherHotkeyAction('哦'), null);
  });

  test('ensureWindowsTerminalFragment 幂等写入隐藏亚克力 Fragment 且不强制覆盖用户配色', async () => {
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
      assert.equal(built.profiles[0].font.face, 'Cascadia Mono');
      assert.equal('colorScheme' in built.profiles[0], false);
      assert.equal('tabColor' in built.profiles[0], false);
      assert.equal('schemes' in built, false);
      assert.equal(built.profiles[0].icon, join(projectDir, 'public', 'nai-atelier.ico'));

      const first = ensureWindowsTerminalFragment({ projectDir, localAppData, os: 'win32' });
      assert.equal(first.updated, true);
      const written = JSON.parse(await readFile(first.path, 'utf8'));
      assert.equal(written.profiles[0].name, WT_PROFILE_NAME);
      assert.equal('colorScheme' in written.profiles[0], false);
      assert.equal('schemes' in written, false);

      const second = ensureWindowsTerminalFragment({ projectDir, localAppData, os: 'win32' });
      assert.equal(second.updated, false);

      const nonWin = ensureWindowsTerminalFragment({ projectDir, localAppData, os: 'linux' });
      assert.equal(nonWin.updated, false);
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });
});
