import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { platform } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const WT_PROFILE_NAME = 'NAI Atelier';
export const WT_SCHEME_NAME = 'NAI Atelier Obsidian';
export const WT_FRAGMENT_RELATIVE = join('Microsoft', 'Windows Terminal', 'Fragments', 'NAI-Atelier', 'launcher.json');

/**
 * 构建 Windows Terminal 官方 JSON Fragment（独立扩展，不修改用户 settings.json）。
 * 隐藏于日常下拉菜单，仅由启动器显式以 -p "NAI Atelier" 调用。
 */
export function buildWindowsTerminalFragment({ projectDir = process.cwd() } = {}) {
  const normRoot = resolve(projectDir);
  const iconCandidate = join(normRoot, 'public', 'nai-atelier.ico');
  const icon = existsSync(iconCandidate) ? iconCandidate : undefined;

  return {
    schemes: [
      {
        name: WT_SCHEME_NAME,
        background: '#0D0F14',
        foreground: '#F0F2F8',
        cursorColor: '#0D8BF2',
        selectionBackground: '#153352',
        black: '#0D0F14',
        red: '#F87171',
        green: '#34D399',
        yellow: '#FBBF24',
        blue: '#0D8BF2',
        purple: '#6EB9F7',
        cyan: '#3DA2F5',
        white: '#CBD5E1',
        brightBlack: '#475569',
        brightRed: '#FCA5A5',
        brightGreen: '#6EE7B7',
        brightYellow: '#FDE047',
        brightBlue: '#3DA2F5',
        brightPurple: '#9ED1FA',
        brightCyan: '#6EB9F7',
        brightWhite: '#F8FAFC',
      },
    ],
    profiles: [
      {
        name: WT_PROFILE_NAME,
        hidden: true,
        colorScheme: WT_SCHEME_NAME,
        useAcrylic: true,
        opacity: 84,
        tabColor: '#101724',
        padding: '10, 8, 10, 8',
        scrollbarState: 'hidden',
        suppressApplicationTitle: false,
        closeOnExit: 'graceful',
        font: {
          face: 'Cascadia Mono',
          size: 11.5,
        },
        ...(icon ? { icon } : {}),
      },
    ],
  };
}

/**
 * 将专属毛玻璃配置写入 Windows Terminal Fragments 目录（幂等，无变化不写盘）。
 */
export function ensureWindowsTerminalFragment({
  projectDir = process.cwd(),
  localAppData = process.env.LOCALAPPDATA || '',
  os = platform(),
} = {}) {
  if (os !== 'win32' || !localAppData) return { updated: false, path: '' };
  const targetPath = join(localAppData, WT_FRAGMENT_RELATIVE);
  const content = `${JSON.stringify(buildWindowsTerminalFragment({ projectDir }), null, 2)}\n`;
  try {
    if (existsSync(targetPath) && readFileSync(targetPath, 'utf8') === content) {
      return { updated: false, path: targetPath };
    }
    mkdirSync(dirname(targetPath), { recursive: true });
    writeFileSync(targetPath, content, 'utf8');
    return { updated: true, path: targetPath };
  } catch {
    return { updated: false, path: targetPath };
  }
}

const CONHOST_DWM_SCRIPT = String.raw`
$ErrorActionPreference = 'SilentlyContinue'
$targetPid = [uint32]$env:NAI_CONSOLE_PID
if ($targetPid -le 0) { exit 0 }
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class NaiConsoleDwm {
  [DllImport("kernel32.dll")] public static extern bool FreeConsole();
  [DllImport("kernel32.dll")] public static extern bool AttachConsole(uint dwProcessId);
  [DllImport("kernel32.dll")] public static extern IntPtr GetConsoleWindow();
  [DllImport("dwmapi.dll")] public static extern int DwmSetWindowAttribute(IntPtr hwnd, int attr, ref int attrValue, int attrSize);
  [DllImport("user32.dll")] public static extern int GetWindowLong(IntPtr hwnd, int index);
  [DllImport("user32.dll")] public static extern int SetWindowLong(IntPtr hwnd, int index, int value);
  [DllImport("user32.dll")] public static extern bool SetLayeredWindowAttributes(IntPtr hwnd, uint crKey, byte bAlpha, uint dwFlags);
  public static void Style(uint pid) {
    FreeConsole();
    if (!AttachConsole(pid)) return;
    IntPtr hwnd = GetConsoleWindow();
    if (hwnd == IntPtr.Zero) return;
    int dark = 1;
    DwmSetWindowAttribute(hwnd, 20, ref dark, 4);
    DwmSetWindowAttribute(hwnd, 19, ref dark, 4);
    int captionBgr = 0x00140F0D; // #0D0F14
    DwmSetWindowAttribute(hwnd, 35, ref captionBgr, 4);
    int borderBgr = 0x00F28B0D; // #0D8BF2 晴空蓝主题细描边
    DwmSetWindowAttribute(hwnd, 34, ref borderBgr, 4);
    int exStyle = GetWindowLong(hwnd, -20);
    SetWindowLong(hwnd, -20, exStyle | 0x80000);
    SetLayeredWindowAttributes(hwnd, 0, 240, 2);
  }
}
"@
[NaiConsoleDwm]::Style($targetPid)
`;

/**
 * 在非 Windows Terminal（原生 conhost.exe）环境下，异步把标题栏改为深空沉浸色并施加轻微半透明。
 * 不阻塞主启动流程，失败静默忽略。
 */
export function enhanceLegacyConsoleWindow({
  env = process.env,
  os = platform(),
  stdout = process.stdout,
} = {}) {
  if (os !== 'win32' || !stdout?.isTTY) return;
  if (env.WT_SESSION || env.TERM_PROGRAM || env.VSCODE_PID || env.CI || env.NAI_PACKAGED === '1' || env.NAI_PLAIN_LOG === '1') return;
  try {
    const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', CONHOST_DWM_SCRIPT], {
      windowsHide: true,
      stdio: 'ignore',
      env: { ...env, NAI_CONSOLE_PID: String(process.pid) },
    });
    child.unref();
  } catch { /* 装饰失败不影响服务启动 */ }
}

const isCliEntry = process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url));
if (isCliEntry && process.argv.includes('--ensure-wt-fragment')) {
  const dirFlagIdx = process.argv.indexOf('--project-dir');
  const projectDir = dirFlagIdx >= 0 && process.argv[dirFlagIdx + 1] ? process.argv[dirFlagIdx + 1] : process.cwd();
  ensureWindowsTerminalFragment({ projectDir });
}
