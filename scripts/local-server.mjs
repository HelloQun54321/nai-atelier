import { spawn, execSync, execFile, spawnSync } from 'child_process';
import { createInterface } from 'node:readline';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'fs';
import { connect as connectNet, createServer as createNetServer } from 'net';
import { randomBytes, randomInt } from 'crypto';
import { platform } from 'os';
import { resolve as resolvePath, dirname, join } from 'node:path';
import { promisify } from 'node:util';
import { resolveStorageDataRoot, getStoragePreferences, storageResourcePaths, launchStorageSwitch, assertStorageNotSwitching, requestDesktopStorageDirectory } from './storage-locations.mjs';
import { requestDesktopArtistSampleFile } from './artist-samples.mjs';
import { getLanUrls, LOCAL_LAUNCHER_PORT, prepareLocalServerLaunch, readMacSystemProxy } from './local-server-runtime.mjs';
import { createLauncherTui, loadLauncherTheme, saveLauncherTheme, shouldEnableLauncherTui } from './launcher-tui.mjs';
import { enhanceLegacyConsoleWindow, ensureWindowsTerminalFragment } from './launcher-shell.mjs';

const RESTART_EXIT_CODE = 42;
let appVersion = '';
try {
  appVersion = JSON.parse(readFileSync(join(process.env.NAI_PACKAGED === '1' ? resolvePath(process.env.NAI_APP_ROOT) : process.cwd(), 'package.json'), 'utf8')).version || '';
} catch { /* ignore */ }

const execFileAsync = promisify(execFile);

const IS_WINDOWS = platform() === 'win32';
const IS_TERMUX = process.env.TERMUX_VERSION || existsSync('/data/data/com.termux');
const PACKAGED = process.env.NAI_PACKAGED === '1';
const APP_ROOT = PACKAGED ? resolvePath(process.env.NAI_APP_ROOT) : process.cwd();
const STORAGE_ANCHOR = PACKAGED ? process.env.NAI_STORAGE_ANCHOR || dirname(process.cwd()) : APP_ROOT;
await assertStorageNotSwitching(STORAGE_ANCHOR);
const DATA_ROOT = PACKAGED ? process.env.NAI_STORAGE_DATA_ROOT || dirname(process.cwd()) : await resolveStorageDataRoot(STORAGE_ANCHOR, APP_ROOT);
if (!PACKAGED) {
  mkdirSync(DATA_ROOT, { recursive: true });
  if (DATA_ROOT !== APP_ROOT) {
    for (const name of ['wrangler.toml', 'package.json']) {
      const target = join(DATA_ROOT, name), expected = readFileSync(join(APP_ROOT, name), 'utf8');
      if (name === 'wrangler.toml' && existsSync(target) && readFileSync(target, 'utf8') !== expected) throw new Error('工坊存储配置不匹配，未启动');
      writeFileSync(target, expected);
    }
  }
  process.chdir(DATA_ROOT);
}
process.env.NAI_STORAGE_ANCHOR = STORAGE_ANCHOR;
process.env.NAI_STORAGE_DATA_ROOT = DATA_ROOT;
process.env.NAI_STORAGE_RUNTIME_ROOT = APP_ROOT;
const resourcePreference = await getStoragePreferences();
const resourcePaths = storageResourcePaths(process.cwd(), resourcePreference.cacheDir || '', resourcePreference.resourceLayout === 'unified');
process.env.NAI_RESOURCE_ROOT = resourcePreference.cacheDir || join(process.cwd(), 'local-cache');
process.env.NAI_TAG_DATA_DIR = resourcePaths.tagData;
const GATEWAY_PORT = Number(process.env.NAI_GATEWAY_PORT || 3000);
const TAG_UPDATE_PORT = Number(process.env.NAI_TAG_UPDATE_PORT || 3002);
const LAUNCHER_PORT = Number(process.env.NAI_LAUNCHER_PORT || LOCAL_LAUNCHER_PORT);
const LOCAL_URL = `http://127.0.0.1:${GATEWAY_PORT}`;
const DISPLAY_URL = `http://localhost:${GATEWAY_PORT}`;
const LAN_CONFIG_FILE = 'local-data/lan-access.json';
const LAUNCHER_THEME_FILE = 'local-data/launcher-theme.json';
const BOOT_T0 = Date.now();
let launcherGuard = null;
let stopPackagedService = () => { process.exit(0); };
let preparePackagedUpdate = () => { throw new Error('工坊仍在启动，请稍后重试'); };
let cancelPackagedUpdate = () => {};
if (PACKAGED) {
  // Electron 被卸载器结束或意外退出时，IPC 断开也会回收本应用的后端子进程。
  process.once('disconnect', () => stopPackagedService());
  process.on('message', message => {
    if (message?.type === 'atelier-shutdown') stopPackagedService();
    if (message?.type === 'atelier-cancel-update') cancelPackagedUpdate();
    if (message?.type === 'atelier-prepare-update') {
      let error;
      try { preparePackagedUpdate(); } catch (cause) { error = cause.message; }
      process.send?.({ type: 'atelier-update-ready', requestId: message.requestId, error });
    }
  });
}

/** 启动至今的秒数，用于各阶段耗时提示。 */
const bootElapsedSec = () => ((Date.now() - BOOT_T0) / 1000).toFixed(1);

function loadLanAccessConfig() {
  try {
    const saved = JSON.parse(readFileSync(LAN_CONFIG_FILE, 'utf8'));
    if (/^\d{4}$/.test(saved.pin) && typeof saved.secret === 'string' && saved.secret.length >= 32) return saved;
  } catch {
    // Generate the local-only config below.
  }
  mkdirSync('local-data', { recursive: true });
  const config = {
    pin: String(randomInt(0, 10_000)).padStart(4, '0'),
    secret: randomBytes(32).toString('base64url'),
  };
  writeFileSync(LAN_CONFIG_FILE, `${JSON.stringify(config, null, 2)}\n`, 'utf8');
  return config;
}

function checkCommand(cmd) {
  try {
    execSync(`${cmd} --version`, { stdio: 'pipe', shell: IS_WINDOWS });
    return true;
  } catch {
    return false;
  }
}

function normalizeProxyUrl(value) {
  const raw = String(value || '').trim();
  if (!raw) return '';
  const entries = Object.fromEntries(raw.split(';').map(part => {
    const separator = part.indexOf('=');
    return separator > 0
      ? [part.slice(0, separator).trim().toLowerCase(), part.slice(separator + 1).trim()]
      : ['default', part.trim()];
  }).filter(([, target]) => target));
  const target = entries.https || entries.http || entries.default || '';
  if (!target) return '';
  return /^[a-z][a-z\d+.-]*:\/\//i.test(target) ? target : `http://${target}`;
}

async function getOutboundProxyUrlAsync() {
  const environmentProxy = process.env.HTTPS_PROXY || process.env.https_proxy || process.env.HTTP_PROXY || process.env.http_proxy;
  if (environmentProxy) return normalizeProxyUrl(environmentProxy);
  if (platform() === 'darwin') return readMacSystemProxy();
  if (!IS_WINDOWS) return '';
  try {
    const key = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings';
    const { stdout: enabled } = await execFileAsync('reg', ['query', key, '/v', 'ProxyEnable'], { encoding: 'utf8', windowsHide: true, timeout: 2000 });
    if (!/ProxyEnable\s+REG_DWORD\s+0x1/i.test(enabled)) return '';
    const { stdout: result } = await execFileAsync('reg', ['query', key, '/v', 'ProxyServer'], { encoding: 'utf8', windowsHide: true, timeout: 2000 });
    return normalizeProxyUrl(result.match(/ProxyServer\s+REG_SZ\s+(.+)/i)?.[1]);
  } catch {
    return '';
  }
}
/** Windows 下异步核对用户系统显示语言（PreferredUILanguages），与代理检测并行执行，不阻塞启动。 */
async function getWindowsUiLanguageAsync() {
  if (!IS_WINDOWS || process.env.NAI_LANG) return '';
  try {
    const key = 'HKCU\\Control Panel\\Desktop';
    const { stdout } = await execFileAsync('reg', ['query', key, '/v', 'PreferredUILanguages'], { encoding: 'utf8', windowsHide: true, timeout: 1500 });
    const match = stdout.match(/PreferredUILanguages\s+REG_MULTI_SZ\s+([^\r\n]+)/i);
    if (!match) return '';
    // REG_MULTI_SZ 多值以 \0 分隔，取首位首选显示语言
    return match[1].split(/\\0|\0/)[0]?.trim() || '';
  } catch {
    return '';
  }
}

/** 常见本机代理软件（Clash Verge / mihomo / v2rayN 等）的混合端口。 */
const LOCAL_PROXY_PORTS = [7897, 7890, 10809, 10808, 2080, 8888, 1080, 6152, 7891, 10801];

/**
 * wrangler 启动期有两类外连可能被网络环境黑洞，导致启动窗口长时间停在“核心页面服务正在启动”：
 * 1. 版本检查等出站请求：Windows 系统代理若指向失效的 TUN 网关（198.18.0.0/15 保留网段，
 *    mihomo/Clash 常见），请求会被黑洞挂起近两分钟。
 * 2. 启动横幅之前的 npm 更新检查（update-check 库）：走原生 https、无视全部代理环境变量，
 *    registry 直连被黑洞时实测阻塞 36 秒起步；失败不写缓存，下次启动继续阻塞——
 *    这是“启动时快时慢”的主要形态。经 rc 库识别的 npm_config_registry 环境变量，
 *    把 registry 一并短路到本地空端口，强制毫秒级失败（wrangler 内部静默吞掉该失败）。
 * 无论代理软件健康与否，本地 pages dev 启动都不应依赖出站网络。
 */
function resolveWranglerStartupEnv() {
  const noProxy = [process.env.NO_PROXY, process.env.no_proxy, '127.0.0.1', 'localhost'].filter(Boolean).join(',');
  // ALL_PROXY 一并注入：覆盖更多客户端解析路径，统一把 wrangler 出站请求短路到本地空端口。
  // wrangler 默认把运行调试日志写到系统盘全局配置目录（如 C:\Users\<用户>\AppData\Roaming\xdg.config\.wrangler\logs），
  // 且从不清零，长期累积实测 7GB 触发 ENOSPC；重定向到项目内 .wrangler-logs（可再生成，已 gitignore），用户显式设置优先。
  const wranglerLogPath = process.env.WRANGLER_LOG_PATH || resolvePath('.wrangler-logs');
  return { HTTPS_PROXY: 'http://127.0.0.1:1', HTTP_PROXY: 'http://127.0.0.1:1', ALL_PROXY: 'http://127.0.0.1:1', all_proxy: 'http://127.0.0.1:1', NO_PROXY: noProxy, npm_config_registry: 'http://127.0.0.1:1', WRANGLER_LOG_PATH: wranglerLogPath };
}

async function findLocalProxyPort() {
  return Promise.any(
    LOCAL_PROXY_PORTS.map(port => new Promise((resolve, reject) => {
      const socket = connectNet({ host: '127.0.0.1', port });
      const timer = setTimeout(() => { socket.destroy(); reject(new Error('timeout')); }, 300);
      socket.once('connect', () => { clearTimeout(timer); socket.destroy(); resolve(port); });
      socket.once('error', () => { clearTimeout(timer); reject(new Error('refused')); });
    }))
  ).catch(() => null);
}

/** 系统代理指向 TUN 网关时优先换用本机真实代理端口，避免网关出站请求被黑洞。 */
async function resolveGatewayProxyUrl(systemProxyUrl) {
  if (!systemProxyUrl || !/^[a-z][a-z\d+.-]*:\/\/(?:198\.1[89]\.)/i.test(systemProxyUrl)) return systemProxyUrl;
  const port = await findLocalProxyPort();
  return port ? `http://127.0.0.1:${port}` : systemProxyUrl;
}

const TRANSIENT_PROCESS_ERROR_CODE = /^(?:ECONNRESET|EPIPE|ECONNABORTED|ETIMEDOUT|ERR_STREAM_PREMATURE_CLOSE|ERR_HTTP_HEADERS_SENT|UND_ERR_)/i;

const isTransientProcessError = error => {
  const name = String(error?.name || '');
  const code = String(error?.code || error?.cause?.code || '');
  return name === 'AbortError' || name === 'TimeoutError' || TRANSIENT_PROCESS_ERROR_CODE.test(code);
};

const recordProcessCrash = (kind, error) => {
  try {
    const logDir = process.env.WRANGLER_LOG_PATH || resolvePath('.wrangler-logs');
    mkdirSync(logDir, { recursive: true });
    const detail = error instanceof Error ? (error.stack || error.message) : String(error);
    writeFileSync(join(logDir, 'last-crash.log'), `[${new Date().toISOString()}] ${kind}\n${detail}\n`, 'utf8');
  } catch { /* 写日志失败不二次抛错 */ }
};

// 兜底进程级未捕获异常：外部图床超时/客户端提前断连等瞬断只记录不退出，致命异常落盘并有序停机。
process.on('unhandledRejection', reason => {
  const message = reason instanceof Error ? reason.message : String(reason);
  if (isTransientProcessError(reason)) {
    console.error(`\x1b[33m[后台网络中断已忽略]\x1b[0m ${message}`);
    return;
  }
  recordProcessCrash('unhandledRejection', reason);
  console.error(`\x1b[31m[未处理异步异常]\x1b[0m ${message}`);
});
process.on('uncaughtException', error => {
  const message = error instanceof Error ? error.message : String(error);
  if (isTransientProcessError(error)) {
    console.error(`\x1b[33m[连接中断已忽略]\x1b[0m ${message}`);
    return;
  }
  recordProcessCrash('uncaughtException', error);
  launcherTui?.stop({ preserveScreen: true });
  console.error(`\x1b[31m[服务致命异常]\x1b[0m ${error?.stack || message}`);
  activeCleanup();
  process.exit(1);
});

const LAUNCHER_TUI_ENABLED = shouldEnableLauncherTui({ packaged: PACKAGED });
let activeCleanup = () => {};
let launcherTui = null;
const requestTuiQuit = () => {
  launcherTui?.stop();
  activeCleanup();
  process.exit(0);
};
const requestTuiRestart = () => {
  launcherTui?.stop();
  activeCleanup();
  if (process.env.NAI_LAUNCHER_LOOP === '1') {
    process.exit(RESTART_EXIT_CODE);
  }
  const child = spawn(process.execPath, [resolvePath(APP_ROOT, 'scripts/local-server.mjs'), '--restart'], {
    cwd: APP_ROOT,
    stdio: 'inherit',
  });
  child.on('exit', code => process.exit(code ?? 0));
};
launcherTui = createLauncherTui({
  version: appVersion,
  displayUrl: DISPLAY_URL,
  enabled: LAUNCHER_TUI_ENABLED,
  theme: loadLauncherTheme({ filePath: LAUNCHER_THEME_FILE }),
  onOpenBrowser: url => openBrowser(url),
  onRestart: requestTuiRestart,
  onQuit: requestTuiQuit,
  onThemeChange: nextTheme => { void saveLauncherTheme(nextTheme, { filePath: LAUNCHER_THEME_FILE }); },
});

// 构建与安装不阻塞启动身份接口，连续点击可以快速识别“启动中”。
const runStartupCommand = command => new Promise((done, reject) => {
  const captureForTui = Boolean(launcherTui?.active);
  const child = spawn(command, {
    cwd: APP_ROOT,
    stdio: captureForTui ? ['ignore', 'pipe', 'pipe'] : 'inherit',
    shell: IS_WINDOWS ? process.env.ComSpec || 'cmd.exe' : '/bin/sh',
    windowsHide: true,
  });
  const tail = [];
  if (captureForTui) {
    // esbuild / npm 会把正常构建汇总（如 "⚡ Done in 56ms"）写到 stderr，按内容区分真正错误与普通信息
    const classifyStderr = line => {
      if (/\b(?:error|failed|err!|exception|fatal|enoent|eacces|syntaxerror|typeerror)\b|失败|错误/i.test(line)) return 'error';
      if (/\bwarn(?:ing)?\b|警告/i.test(line)) return 'warn';
      return 'info';
    };
    const forward = (stream, isStderr) => {
      const rl = createInterface({ input: stream });
      rl.on('line', line => {
        const clean = line.trim();
        if (!clean) return;
        tail.push(clean);
        if (tail.length > 25) tail.shift();
        launcherTui.log(isStderr ? classifyStderr(clean) : 'info', clean);
      });
    };
    if (child.stdout) forward(child.stdout, false);
    if (child.stderr) forward(child.stderr, true);
  }
  child.once('error', reject);
  child.once('exit', (code, signal) => {
    if (code === 0) { done(); return; }
    const detail = tail.length > 0 ? `：${tail[tail.length - 1]}` : '';
    reject(new Error(`启动步骤失败（${signal || code}）${detail}`));
  });
});

async function ensureDependencies() {
  if (PACKAGED) {
    if (!existsSync(resolvePath(APP_ROOT, 'node_modules/wrangler/wrangler-dist/cli.js')) || !existsSync(resolvePath(APP_ROOT, 'dist/_worker.js'))) throw new Error('安装文件不完整，请重新安装工坊；用户数据会保留');
    return;
  }
  if (IS_TERMUX && !process.env.SKIP_TERMUX_SETUP) {
    console.log('\x1b[36m[Termux]\x1b[0m 检测到 Termux 环境');
    if (!checkCommand('node')) {
      console.log('\x1b[33m[Termux]\x1b[0m 正在安装 nodejs-lts...');
      try {
        await runStartupCommand('pkg install nodejs-lts -y');
      } catch {
        console.error('\x1b[31m[Termux]\x1b[0m 安装失败，请手动执行: pkg install nodejs-lts');
        throw new Error('Termux Node.js 安装失败');
      }
    }
  }
  
  const localWrangler = join(APP_ROOT, 'node_modules/wrangler/wrangler-dist/cli.js');
  if (!existsSync(localWrangler)) {
    if (typeof launcherTui !== 'undefined') launcherTui?.setStatusKey?.('statusDepsRestore');
    console.log('\x1b[33m本地运行依赖缺失，正在按项目配置恢复...\x1b[0m');
    await runStartupCommand(existsSync(join(APP_ROOT, 'package-lock.json')) ? 'npm ci' : 'npm install');
  }
}

const BUILD_OUTPUTS = ['dist/index.html', 'dist/_worker.js'];
const BUILD_INPUTS = [
  'App.tsx', 'index.tsx', 'index.html', 'index.css', 'types.ts',
  'package.json', 'package-lock.json', 'tsconfig.json', 'vite.config.ts',
  'components', 'config', 'services', 'worker', 'public'
];
const IGNORED_PUBLIC_ENTRIES = new Set(['tag-data', 'tag-data.staging']);

function getNewestMtime(targetPath, ignoreEntries = null) {
  if (!existsSync(targetPath)) return 0;
  const stats = statSync(targetPath);
  if (!stats.isDirectory()) return stats.mtimeMs;
  // 跳过运行时词库目录时，不计父目录自身 mtime（词库原子替换或删除会刷新 public 时间戳）。
  const initial = ignoreEntries ? 0 : stats.mtimeMs;
  return readdirSync(targetPath, { withFileTypes: true }).reduce((latest, entry) => {
    if (ignoreEntries?.has(entry.name)) return latest;
    return Math.max(latest, getNewestMtime(`${targetPath}/${entry.name}`));
  }, initial);
}

function needsBuild() {
  if (BUILD_OUTPUTS.some(path => !existsSync(join(APP_ROOT, path)))) return true;
  const oldestOutput = Math.min(...BUILD_OUTPUTS.map(path => statSync(join(APP_ROOT, path)).mtimeMs));
  const newestInput = Math.max(...BUILD_INPUTS.map(path => getNewestMtime(join(APP_ROOT, path), path === 'public' ? IGNORED_PUBLIC_ENTRIES : null)));
  return newestInput > oldestOutput;
}

/**
 * 计算当前代码与产物的轻量签名，用于判断运行中实例是否已为最新代码。
 * 若前端/Worker 需要重新构建，直接返回空字符串以触发正常重启构建。
 */
function computeLaunchSignature() {
  if (PACKAGED) return `packaged:${process.env.npm_package_version || ''}`;
  try {
    if (needsBuild()) return '';
    const parts = [
      ...BUILD_OUTPUTS.map(p => Math.trunc(statSync(join(APP_ROOT, p)).mtimeMs)),
      Math.trunc(getNewestMtime(join(APP_ROOT, 'scripts'))),
      Math.trunc(getNewestMtime(join(APP_ROOT, 'wrangler.toml'))),
      Math.trunc(getNewestMtime(join(APP_ROOT, 'package.json'))),
    ];
    return `v1:${parts.join(':')}`;
  } catch {
    return '';
  }
}
/** 清理历史 wrangler pages dev 临时产物：每次 pages dev 都会新建一个 tmp 目录，旧目录不再使用。 */
function cleanupStaleWranglerTmp() {
  const tmpDir = '.wrangler/tmp';
  if (!existsSync(tmpDir)) return;
  const cutoff = Date.now() - 24 * 60 * 60 * 1000;
  for (const entry of readdirSync(tmpDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const dirPath = `${tmpDir}/${entry.name}`;
    try {
      if (statSync(dirPath).mtimeMs < cutoff) rmSync(dirPath, { recursive: true, force: true });
    } catch { /* 清理失败不阻塞启动 */ }
  }
}

/** 清理项目内可再生的历史 wrangler 调试日志：保留最近 10 份正常体积日志，避免长期累积占满磁盘。 */
function cleanupStaleWranglerLogs() {
  if (process.env.WRANGLER_LOG_PATH) return;
  const logDir = '.wrangler-logs';
  if (!existsSync(logDir)) return;
  const cutoff = Date.now() - 7 * 24 * 60 * 60 * 1000;
  const maxFileBytes = 50 * 1024 * 1024;
  const files = [];
  for (const entry of readdirSync(logDir, { withFileTypes: true })) {
    if (!entry.isFile() || !/^wrangler-.*\.log$/i.test(entry.name)) continue;
    const filePath = `${logDir}/${entry.name}`;
    try {
      const stats = statSync(filePath);
      files.push({ filePath, mtimeMs: stats.mtimeMs, size: stats.size });
    } catch { /* 忽略并发删除或权限异常 */ }
  }
  files.sort((a, b) => b.mtimeMs - a.mtimeMs);
  files.forEach((file, index) => {
    if (index >= 10 || file.mtimeMs < cutoff || file.size > maxFileBytes) {
      try { rmSync(file.filePath, { force: true }); } catch { /* 清理失败不阻塞启动 */ }
    }
  });
}

/**
 * 隐藏 wrangler 高频请求日志（[wrangler:info] GET/POST/...）与已知的假代理提示，保留横幅、Ready 与真实错误。
 */
function quietWranglerOutput(stream, target, seen = {}, onReady = null) {
  const rl = createInterface({ input: stream });
  rl.on('line', line => {
    // 看门狗据此判断 wrangler 是否活过启动期：黑洞特征是长时间零输出，
    // 因此任意一行输出（含 Proxy 提示、banner、Ready）都视为进程活着。
    seen.value = true;
    const plain = line.replace(/\x1b\[[0-9;]*m/g, '').trim();
    if (onReady && plain.includes('Ready on http://')) onReady();
    if (/^\[wrangler:info\] (GET|POST|PUT|DELETE|PATCH|OPTIONS|HEAD) /.test(plain)) return;
    if (plain.includes("Proxy environment variables detected. We'll use your proxy for fetch requests.")) return;
    if (launcherTui?.active) {
      launcherTui.log(target === process.stderr ? 'error' : 'info', plain);
      return;
    }
    target.write(`${line}\n`);
  });
}

// NAI_WRANGLER_LOG=all：仍然必须持续消费输出管道并推进看门狗标记，
// 否则 64KB 管道缓冲写满后 wrangler 阻塞假死、看门狗误判后杀掉健康进程。
function fullWranglerLog(stream, target, seen = {}, onReady = null) {
  const rl = createInterface({ input: stream });
  rl.on('line', line => {
    seen.value = true;
    if (onReady && line.includes('Ready on http://')) onReady();
    if (launcherTui?.active) {
      launcherTui.log(target === process.stderr ? 'error' : 'info', line);
      return;
    }
    target.write(`${line}\n`);
  });
}

async function buildLatest() {
  if (PACKAGED) return;
  if (!needsBuild()) {
    launcherTui.setStep('deps', 'done', '', 'stepDepsUnchanged');
    console.log('\x1b[90m代码未变化，跳过构建。\x1b[0m');
    return;
  }
  launcherTui.setStep('deps', 'active', '', 'stepDepsBuilding');
  launcherTui.setStatusKey('statusBuilding');
  console.log('\x1b[33m正在构建最新版本（本地快速构建，跳过类型检查）...\x1b[0m');
  const startedAt = Date.now();
  try {
    await runStartupCommand('npm run build:local');
  } catch {
    launcherTui.setStep('deps', 'error', '', 'stepDepsBuildFailed');
    console.error('\x1b[31m构建失败\x1b[0m');
    throw new Error('构建失败');
  }
  const buildSec = ((Date.now() - startedAt) / 1000).toFixed(1);
  launcherTui.setStep('deps', 'done', '', 'stepDepsBuilt', [buildSec]);
  console.log(`\x1b[90m构建完成，耗时 ${buildSec} 秒。\x1b[0m`);
}

function openBrowser(url) {
  try {
    if (IS_WINDOWS) {
      const child = spawn(process.env.comspec || 'cmd.exe', ['/c', 'start', '', url], {
        detached: true,
        stdio: 'ignore'
      });
      child.unref();
      return;
    }

    const command = IS_TERMUX ? 'termux-open-url' : platform() === 'darwin' ? 'open' : 'xdg-open';
    const child = spawn(command, [url], {
      detached: true,
      stdio: 'ignore'
    });
    child.unref();
  } catch {
    console.log(`Please open manually: ${DISPLAY_URL}`);
  }
}

async function waitForWorker(port, { outputSeen = () => true, onWranglerRestart = null, readySignal = null } = {}) {
  const startedAt = Date.now();
  // A large local R2 store can take longer to recover after an interrupted
  // workerd process. Do not kill a healthy recovery just because the usual
  // fast-start window has elapsed.
  const timeoutMs = 180_000;
  const notices = [8_000, 20_000, 35_000, 60_000, 90_000, 120_000, 150_000];
  let noticeIndex = 0;
  let restartAttempted = false;
  let readyHinted = false;
  readySignal?.then(() => { readyHinted = true; });
  while (Date.now() - startedAt < timeoutMs) {
    try {
      const response = await fetch(`http://127.0.0.1:${port}/api/lan/status`, { cache: 'no-store', signal: AbortSignal.timeout(1500) });
      const payload = await response.json().catch(() => null);
      if (response.ok && typeof payload?.authorized === 'boolean') return;
    } catch {
      // Worker is still starting.
    }
    const elapsed = Date.now() - startedAt;
    // 看门狗：wrangler 启动期被 TUN 代理黑洞时长时间零输出（此前 130s 卡死即此形态）。
    // 25 秒无任何输出视为黑洞，自动杀进程重启一次，避免无限静默。
    if (onWranglerRestart && !restartAttempted && elapsed > 25_000 && !outputSeen()) {
      restartAttempted = true;
      await onWranglerRestart();
      continue;
    }
    if (noticeIndex < notices.length && elapsed >= notices[noticeIndex]) {
      console.log(`\x1b[33m核心页面服务仍在启动（已等待 ${Math.round(elapsed / 1000)} 秒）...\x1b[0m`);
      noticeIndex += 1;
    }
    const waitStep = readyHinted ? 60 : (elapsed < 3000 ? 120 : 400);
    await (readySignal && !readyHinted
      ? Promise.race([readySignal, new Promise(resolve => setTimeout(resolve, waitStep))])
      : new Promise(resolve => setTimeout(resolve, waitStep)));
  }
  throw new Error('核心页面服务启动超过 3 分钟，请关闭此窗口后重新启动；若再次出现，请保留本窗口中的红色错误信息');
}

function terminateProcessTree(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return;
  if (IS_WINDOWS) {
    spawnSync('taskkill.exe', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
    return;
  }
  try { process.kill(pid, 'SIGTERM'); } catch { /* Already stopped. */ }
}

function isPortAvailable(port, host = '127.0.0.1') {
  return new Promise(resolve => {
    const server = createNetServer();
    server.once('error', () => resolve(false));
    server.once('listening', () => {
      server.close(() => resolve(true));
    });
    server.listen(port, host);
  });
}

async function findAvailableWorkerPort(preferredPort = 3001) {
  for (let port = preferredPort; port < preferredPort + 50; port++) {
    if (port === GATEWAY_PORT || port === TAG_UPDATE_PORT || port === LAUNCHER_PORT) continue;
    if (await isPortAvailable(port)) return port;
  }
  return preferredPort;
}

async function startServer() {
  // 并发加载运行时模块与检测系统代理、系统显示语言、可用端口，消除启动前串行等待。
  const [
    { startTagUpdateServer },
    { createMediaGateway },
    { startDirectMiniflareWorker },
    outboundProxyUrl,
    windowsUiLang,
    workerPort,
  ] = await Promise.all([
    import('./tag-update-server.mjs'),
    import('./media-gateway.mjs'),
    import('./miniflare-worker.mjs'),
    getOutboundProxyUrlAsync(),
    getWindowsUiLanguageAsync(),
    findAvailableWorkerPort(Number(process.env.NAI_WORKER_PORT || 3001)),
  ]);
  if (windowsUiLang) launcherTui.setLanguage(windowsUiLang);
  const lanAccess = loadLanAccessConfig();
  const lanUrls = getLanUrls(GATEWAY_PORT);
  const gatewayOutboundProxy = await resolveGatewayProxyUrl(outboundProxyUrl);
  const tagUpdateServer = startTagUpdateServer({ outboundProxyUrl: gatewayOutboundProxy });

  console.log(`\x1b[32m启动本地服务 (端口 ${GATEWAY_PORT})...\x1b[0m`);
  console.log('\x1b[90m数据存储位置: ./local-data/\x1b[0m');
  console.log(`\x1b[90m电脑访问地址: ${DISPLAY_URL}\x1b[0m`);
  if (lanUrls.length > 0) {
    console.log('\x1b[36m手机访问地址:\x1b[0m');
    lanUrls.forEach(url => console.log(`  ${url}`));
    console.log(`\x1b[33m局域网四位密码: ${lanAccess.pin}\x1b[0m`);
  } else {
    console.log('\x1b[33m未检测到可用的家庭网络地址。\x1b[0m');
  }
  console.log('');

  let missingTagNoticeKey = '';
  let tagInstalled = false;
  let tagCount = 0;
  // Tag 数据不再随仓库分发（上游未声明许可）：缺失时提示用户自行安装。
  try {
    const manifestPath = join(resourcePaths.tagData, 'manifest.json');
    if (!existsSync(manifestPath)) {
      missingTagNoticeKey = 'noticeTagsMissing';
      const notice = '\x1b[33m未检测到 Tag 词库数据\x1b[0m\n'
        + (PACKAGED ? '\x1b[33m  请在「设置 → Tag 词库」安装词库。\x1b[0m' : '\x1b[33m  Tag 自动补全、画师/角色目录将不可用。请运行 npm run update:tags 下载并生成（数据来自 ffdkj 的中英 Tag 数据库，仅本地使用）。\x1b[0m');
      console.log(notice);
    } else {
      tagInstalled = true;
      // 只截取 manifest 头部元数据读取总词条数，不解析整个分片索引表
      const head = readFileSync(manifestPath, 'utf8').slice(0, 1024);
      const countMatch = head.match(/"count"\s*:\s*(\d+)/);
      tagCount = countMatch ? Number(countMatch[1]) : 0;
    }
  } catch { /* 检测失败不阻断启动 */ }

  const displayDataPath = join(DATA_ROOT, 'local-data');
  const proxyLabel = gatewayOutboundProxy ? gatewayOutboundProxy.replace(/^https?:\/\//i, '') : '';
  launcherTui.setMeta({
    displayUrl: DISPLAY_URL,
    lanUrls,
    lanPin: lanAccess.pin,
    proxyLabel,
    dataPath: displayDataPath,
    tagInstalled,
    tagCount,
    noticeKey: missingTagNoticeKey,
  });

  const workerBindings = {
    LOCAL_HISTORY_ENABLED: 'true',
    PERSONAL_MODE_ENABLED: 'true',
    LAN_ACCESS_PIN: lanAccess.pin,
    LAN_ACCESS_SECRET: lanAccess.secret,
    AITAG_LOCAL_PROXY_URL: `${LOCAL_URL}/__internal/aitag-fetch`,
    DANBOORU_LOCAL_PROXY_URL: `${LOCAL_URL}/__internal/danbooru-fetch`,
    TAG_DICTIONARY_LOCAL_ORIGIN: LOCAL_URL,
  };

  let child = null;
  let directWorker = null;
  let mediaGateway = null;
  let shuttingDown = false;

  const cleanup = () => {
    if (shuttingDown) return;
    shuttingDown = true;
    launcherGuard?.close();
    mediaGateway?.close();
    tagUpdateServer.stopUpdates();
    tagUpdateServer.close();
    if (directWorker) {
      const workerToClose = directWorker;
      directWorker = null;
      void workerToClose.dispose().catch(() => {});
    }
    if (child?.pid) terminateProcessTree(child.pid);
  };
  activeCleanup = cleanup;
  stopPackagedService = () => { launcherTui.stop(); cleanup(); process.exit(0); };

  process.once('SIGINT', () => { launcherTui.stop(); cleanup(); process.exit(0); });
  process.once('SIGTERM', () => { launcherTui.stop(); cleanup(); process.exit(0); });

  const startWranglerFallback = async () => {
    const args = [
      'pages', 'dev', resolvePath(APP_ROOT, 'dist'),
      '--persist-to', './local-data',
      ...Object.entries(workerBindings).flatMap(([key, value]) => ['--binding', `${key}=${value}`]),
      '--ip', '127.0.0.1',
      '--port', String(workerPort),
      '--compatibility-date', '2024-04-01',
      '--show-interactive-dev-session=false',
    ];
    const wranglerEnv = resolveWranglerStartupEnv();
    console.log(`\x1b[90mWrangler 出站代理: ${wranglerEnv.HTTPS_PROXY}（快速失败，跳过启动期外连检查与 npm 更新检查）\x1b[0m`);
    console.log(`\x1b[90mWrangler 调试日志: ${wranglerEnv.WRANGLER_LOG_PATH}（可通过环境变量 WRANGLER_LOG_PATH 覆盖）\x1b[0m`);
    const wranglerCli = resolvePath(APP_ROOT, 'node_modules/wrangler/wrangler-dist/cli.js');
    console.log('\x1b[36m核心页面服务正在启动（Wrangler 模式），请稍候...\x1b[0m');
    const wranglerSeen = { value: false };
    let resolveReadySignal;
    let readySignal = new Promise(done => { resolveReadySignal = done; });
    const spawnWrangler = () => {
      const proc = spawn(process.execPath, ['--no-warnings', '--experimental-vm-modules', '--require', resolvePath(APP_ROOT, 'scripts/wrangler-local-transport.cjs'), wranglerCli, ...args], { stdio: [launcherTui?.active ? 'ignore' : 'inherit', 'pipe', 'pipe'], shell: false, env: { ...process.env, ...wranglerEnv } });
      if (process.env.NAI_WRANGLER_LOG === 'all') {
        fullWranglerLog(proc.stdout, process.stdout, wranglerSeen, resolveReadySignal);
        fullWranglerLog(proc.stderr, process.stderr, wranglerSeen, resolveReadySignal);
      } else {
        quietWranglerOutput(proc.stdout, process.stdout, wranglerSeen, resolveReadySignal);
        quietWranglerOutput(proc.stderr, process.stderr, wranglerSeen, resolveReadySignal);
      }
      proc.on('error', err => {
        console.error('\x1b[31m启动失败:\x1b[0m', err.message);
        cleanup();
        process.exit(1);
      });
      proc.on('exit', code => {
        if (proc.isRetired) return;
        mediaGateway?.close();
        tagUpdateServer.close();
        launcherGuard?.close();
        if (shuttingDown) return;
        if (code !== 0 && code !== null) {
          console.error(`\x1b[31m服务异常退出，退出码: ${code}\x1b[0m`);
        }
        process.exit(code || 0);
      });
      return proc;
    };
    child = spawnWrangler();
    await waitForWorker(workerPort, {
      outputSeen: () => wranglerSeen.value,
      readySignal,
      onWranglerRestart: async () => {
        console.log('\x1b[33mwrangler 启动 25 秒无输出（疑似代理出口黑洞），自动重启 wrangler 一次...\x1b[0m');
        child.isRetired = true;
        terminateProcessTree(child.pid);
        readySignal = new Promise(done => { resolveReadySignal = done; });
        child = spawnWrangler();
        await new Promise(resolve => setTimeout(resolve, 1500));
      },
    });
  };

  const forceWrangler = process.env.NAI_WORKER_ENGINE === 'wrangler' || process.env.NAI_WRANGLER_INSPECTOR === '1';
  let workerEngineLabel = 'Miniflare 直驱';
  const startWorker = async () => {
    const workerStartedAt = Date.now();
    launcherTui.setStep('worker', 'active', '', 'stepWorkerParallel');
    launcherTui.setStatusKey('statusParallel');
    if (!forceWrangler) {
      try {
        console.log('\x1b[36m核心页面服务与图片网关正在并行启动...\x1b[0m');
        directWorker = await startDirectMiniflareWorker({
          appRoot: APP_ROOT,
          distDir: resolvePath(APP_ROOT, 'dist'),
          persistTo: './local-data',
          port: workerPort,
          bindings: workerBindings,
        });
        const sec = ((Date.now() - workerStartedAt) / 1000).toFixed(1);
        workerEngineLabel = 'Miniflare 直驱';
        launcherTui.setStep('worker', 'done', `Miniflare · ${sec}s`);
        console.log(`\x1b[32m核心页面服务已就绪（耗时 ${sec} 秒，直驱 Miniflare）。\x1b[0m`);
        return;
      } catch (error) {
        console.log(`\x1b[33m直驱 Miniflare 未就绪（${error.message}），自动回退 Wrangler 启动...\x1b[0m`);
      }
    }
    workerEngineLabel = 'Wrangler 模式';
    launcherTui.setStep('worker', 'active', '', 'stepWorkerWrangler');
    await startWranglerFallback();
    const sec = ((Date.now() - workerStartedAt) / 1000).toFixed(1);
    launcherTui.setStep('worker', 'done', `Wrangler · ${sec}s`);
    console.log(`\x1b[32m核心页面服务已就绪（耗时 ${sec} 秒）。\x1b[0m`);
  };

  try {
    let storageSwitchPending = false;
    const requestStorageSwitch = async request => {
      if (storageSwitchPending) throw new Error('已有存储切换正在进行，请等待完成');
      storageSwitchPending = true;
      try {
        tagUpdateServer.prepareUpdate();
        mediaGateway.prepareStorageSwitch();
        if (PACKAGED) {
          if (!process.connected) throw new Error('桌面应用连接中断，未切换数据目录');
          process.send({ type: 'atelier-storage-switch', request });
        } else {
          const waitPids = child?.pid ? [process.pid, child.pid] : [process.pid];
          await launchStorageSwitch({ ...request, anchor: STORAGE_ANCHOR, source: request.kind === 'data' ? DATA_ROOT : process.env.NAI_RESOURCE_ROOT, workspace: process.cwd(), mode: 'source', runtime: APP_ROOT,
            currentCacheDir: resourcePreference.cacheDir || '', currentResourceLayout: resourcePreference.resourceLayout, waitPids,
            restart: { command: process.execPath, args: [join(APP_ROOT, 'scripts', 'local-server.mjs')], cwd: APP_ROOT, env: { ...process.env, NAI_NO_BROWSER: '1' } } });
          setTimeout(stopPackagedService, 500);
        }
        return { restartRequired: true, phase: 'waiting_stop' };
      } catch (error) { storageSwitchPending = false; mediaGateway.cancelUpdate(); tagUpdateServer.cancelUpdate(); throw error; }
    };

    // 核心服务与图片网关真正并行初始化：网关内部先并行完成缓存/Agent/桥接/Pixiv，待 workerReady 后收尾并立刻监听。
    launcherTui.setStep('gateway', 'active', '', 'stepGatewayInit');
    const workerReadyPromise = startWorker();
    const gatewayPromise = Promise.race([
      createMediaGateway({
        port: GATEWAY_PORT,
        workerPort,
        workerReady: workerReadyPromise,
        lanSecret: lanAccess.secret,
        outboundProxyUrl: gatewayOutboundProxy,
        requestStorageSwitch,
        ...(PACKAGED ? { pickDirectory: initialPath => requestDesktopStorageDirectory(process, initialPath), pickArtistFile: initialPath => requestDesktopArtistSampleFile(process, initialPath) } : {}),
      }),
      new Promise((_, reject) => setTimeout(() => reject(new Error('图片网关初始化超过 90 秒（可能为系统繁忙或磁盘异常），请关闭窗口后重试')), 90_000)),
    ]);

    [, mediaGateway] = await Promise.all([workerReadyPromise, gatewayPromise]);
    launcherTui.setStep('gateway', 'done', '', 'stepGatewayPort', [GATEWAY_PORT]);
    preparePackagedUpdate = () => {
      tagUpdateServer.prepareUpdate();
      try { mediaGateway.prepareUpdate(); }
      catch (error) { tagUpdateServer.cancelUpdate(); throw error; }
    };
    cancelPackagedUpdate = () => { storageSwitchPending = false; mediaGateway.cancelUpdate(); tagUpdateServer.cancelUpdate(); };

    launcherGuard.markRunning(computeLaunchSignature());
    const totalSec = bootElapsedSec();
    console.log(`\x1b[32m全部就绪，总耗时 ${totalSec} 秒。\x1b[0m`);
    launcherTui.markRunning({
      elapsedSec: totalSec,
      fallbackNoticeKey: workerEngineLabel === 'Wrangler 模式' ? 'noticeWranglerFallback' : '',
    });
    if (process.env.NAI_NO_BROWSER !== '1') {
      console.log(`Opening browser: ${DISPLAY_URL}`);
      openBrowser(DISPLAY_URL);
    }
    // 桌面快捷方式、Windows Terminal 毛玻璃配置检查与历史日志清理移到后台执行，不阻塞打开浏览器。
    if (IS_WINDOWS && !PACKAGED) {
      setTimeout(() => {
        try { ensureWindowsTerminalFragment({ projectDir: APP_ROOT }); } catch { /* 后台同步忽略 */ }
      }, 800).unref?.();
    }
    if (process.env.NAI_NO_DESKTOP_SHORTCUT !== '1') {
      setTimeout(() => {
        void import('./desktop-launcher.mjs')
          .then(({ ensureDesktopLauncher }) => ensureDesktopLauncher({ projectDir: APP_ROOT }))
          .catch(() => {});
      }, 1000).unref?.();
    }
    setTimeout(() => {
      try { cleanupStaleWranglerTmp(); cleanupStaleWranglerLogs(); } catch { /* 后台清理忽略 */ }
    }, 5000).unref?.();
  } catch (error) {
    launcherTui.markError(error.message);
    launcherTui.stop({ preserveScreen: true });
    console.error(`\x1b[31m本地服务启动失败: ${error.message}\x1b[0m`);
    cleanup();
    process.exit(1);
  }
}

if (!LAUNCHER_TUI_ENABLED) {
  console.log('\x1b[36m=== NAI Atelier 本地部署 ===\x1b[0m');
}

const forceRestart = process.argv.includes('--restart');
const launchSignature = computeLaunchSignature();

// 检查服务的 fetch 尚有异步句柄在收尾，Windows 上强制 process.exit 会触发 libuv 断言。
// 代码未变化且服务已在运行时直接热唤起浏览器（秒开）；代码变化或传 --restart 时自动定向重启构建最新版。
try {
  launcherGuard = await prepareLocalServerLaunch(process.cwd(), {
    port: LAUNCHER_PORT,
    servicePort: GATEWAY_PORT,
    reuseIfUnchanged: !PACKAGED,
    expectedSignature: launchSignature,
    forceRestart,
    onReuse: () => {
      if (process.env.NAI_NO_BROWSER !== '1') {
        console.log(`Opening browser: ${DISPLAY_URL}`);
        openBrowser(DISPLAY_URL);
      }
    },
  });
  if (launcherGuard) {
    launcherTui.start();
    enhanceLegacyConsoleWindow();
    launcherTui.setStep('deps', 'active', '', 'stepDepsCheck');
    await ensureDependencies();
    await buildLatest();
    await startServer();
  }
} catch (error) {
  await launcherGuard?.close();
  launcherTui.markError(error.message);
  launcherTui.stop({ preserveScreen: true });
  console.error(`\x1b[31m重启未完成：${error.message}\x1b[0m`);
  process.exitCode = 1;
}
