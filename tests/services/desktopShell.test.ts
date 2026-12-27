// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { focusPageSearch, generationProgressValue, installDesktopShell, type DesktopShellCommand } from '../../services/desktopShell';
import { platformShortcutText } from '../../services/i18n';

const series = vi.hoisted(() => ({
  progress: null as { current: number; total: number } | null,
  listeners: new Set<() => void>(),
}));
vi.mock('../../services/generationSeries', () => ({
  getActiveGenerationProgress: () => series.progress,
  subscribeGenerationSeries: (callback: () => void) => {
    series.listeners.add(callback);
    return () => series.listeners.delete(callback);
  },
}));

afterEach(() => {
  delete window.atelierShell;
  series.progress = null;
  series.listeners.clear();
  document.body.replaceChildren();
  document.documentElement.classList.remove('mac-titlebar', 'mac-fullscreen');
});

it('网页无桌面副作用，Windows 保留原窗口布局', () => {
  installDesktopShell()();
  expect(series.listeners.size).toBe(0);
  window.atelierShell = { platform: 'win32', arch: 'x64', setProgress: vi.fn(async () => {}), onCommand: () => () => {} };
  const dispose = installDesktopShell();
  expect(document.documentElement.classList.contains('mac-titlebar')).toBe(false);
  dispose();
  expect(series.listeners.size).toBe(0);
});

it('Mac 菜单沿用现有设置入口，全屏回收标题栏并清理订阅', () => {
  let send!: (command: DesktopShellCommand) => void;
  const off = vi.fn(), preferences = vi.fn(), setProgress = vi.fn(async (_value: number) => {});
  window.atelierShell = {
    platform: 'darwin', arch: 'arm64', setProgress,
    onCommand: callback => { send = callback; return off; },
  };
  window.addEventListener('nai-open-global-settings', preferences, { once: true });
  const dispose = installDesktopShell();
  const root = document.documentElement.classList;
  expect(root.contains('mac-titlebar')).toBe(true);
  send('preferences');
  expect(preferences).toHaveBeenCalledOnce();
  send('fullscreen-enter');
  expect(root.contains('mac-fullscreen')).toBe(true);
  send('fullscreen-leave');
  expect(root.contains('mac-fullscreen')).toBe(false);
  for (const current of [0, 1, 1, null]) {
    series.progress = current === null ? null : { current, total: 4 };
    series.listeners.forEach(callback => callback());
  }
  expect(setProgress.mock.calls.map(([value]) => value)).toEqual([-1, 0.02, 0.25, -1]);
  expect(generationProgressValue({ current: 5, total: 4 })).toBe(1);
  dispose();
  expect(off).toHaveBeenCalledOnce();
  expect(series.listeners.size).toBe(0);
  expect(root.contains('mac-titlebar')).toBe(false);
});

it('⌘F 只选中可用搜索框，弹窗打开时不移走焦点', () => {
  document.body.innerHTML = '<main class="app-workspace"><input placeholder="名称"><input type="search" disabled><div class="toolbar-search-field"><input value="sunset"></div></main>';
  const inputs = document.querySelectorAll('input');
  for (const input of inputs) vi.spyOn(input, 'getClientRects').mockReturnValue([new DOMRect(0, 0, 80, 40)] as unknown as DOMRectList);
  expect(focusPageSearch()).toBe(true);
  expect(document.activeElement).toBe(inputs[2]);
  expect(inputs[2].selectionEnd).toBe(6);
  inputs[0].focus();
  document.body.setAttribute('aria-modal', 'true');
  try { expect(focusPageSearch()).toBe(false); }
  finally { document.body.removeAttribute('aria-modal'); }
  expect(document.activeElement).toBe(inputs[0]);
  expect(platformShortcutText('Ctrl+V', true)).toBe('⌘V');
  expect(platformShortcutText('Ctrl+V', false)).toBe('Ctrl+V');
});
