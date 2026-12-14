// @vitest-environment jsdom
import React from 'react';
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { WorkspaceChrome, WorkspaceToolbar } from '../../components/DesignSystem';

let height = 72;
const callbacks = new Set<() => void>();
const disconnect = vi.fn();
beforeEach(() => {
  height = 72;
  callbacks.clear();
  disconnect.mockClear();
  localStorage.clear();
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) {
    return this.classList.contains('workspace-chrome') ? height : 0;
  });
  vi.stubGlobal('ResizeObserver', class {
    constructor(private callback: () => void) { callbacks.add(callback); }
    observe() {}
    disconnect() { callbacks.delete(this.callback); disconnect(); }
  });
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

it('首屏与状态行换行使用同一实际高度，隐藏缓存页不会清空高度，且不渲染多余收起把手', () => {
  const { getByTestId, container } = render(<div data-testid="host"><WorkspaceChrome><header>工具栏</header><p>状态行</p></WorkspaceChrome><main>作品</main></div>);
  const host = getByTestId('host');
  expect(container.querySelector('[data-workspace-topbar-toggle]')).toBeNull();
  expect(host.style.getPropertyValue('--workspace-chrome-height')).toBe('72px');
  height = 116;
  act(() => callbacks.forEach(callback => callback()));
  expect(host.style.getPropertyValue('--workspace-chrome-height')).toBe('116px');
  height = 0;
  act(() => callbacks.forEach(callback => callback()));
  expect(host.style.getPropertyValue('--workspace-chrome-height')).toBe('116px');
  height = 80;
  act(() => callbacks.forEach(callback => callback()));
  expect(host.style.getPropertyValue('--workspace-chrome-height')).toBe('80px');
});

it('卸载清理观察器并恢复宿主已有的高度值', () => {
  const style = { '--workspace-chrome-height': '40px' } as React.CSSProperties;
  const { getByTestId, rerender } = render(<div data-testid="host" style={style}><WorkspaceChrome><header>顶栏</header></WorkspaceChrome></div>);
  const host = getByTestId('host');
  expect(host.style.getPropertyValue('--workspace-chrome-height')).toBe('72px');
  rerender(<div data-testid="host" style={style} />);
  expect(host.style.getPropertyValue('--workspace-chrome-height')).toBe('40px');
  expect(disconnect).toHaveBeenCalledOnce();
});

it('手机顶栏禁用横滑，控件仍在同一排并由 contents 在电脑端还原直属布局', () => {
  const { container } = render(<WorkspaceChrome><WorkspaceToolbar><button type="button">文件夹</button><input type="search" aria-label="搜索" /><button type="button">新建风格串</button></WorkspaceToolbar></WorkspaceChrome>);
  const scroller = container.querySelector<HTMLElement>('header > .workspace-toolbar-scroll')!;
  expect(scroller.className).toContain('md:contents');
  expect(Array.from(scroller.children).map(child => child.textContent || child.getAttribute('aria-label'))).toEqual(['文件夹', '搜索', '新建风格串']);
  expect(scroller.hasAttribute('data-overflow-start')).toBe(false);
  expect(scroller.hasAttribute('data-overflow-end')).toBe(false);
});

it('自带窄屏排布的顶栏可关闭横滑，子元素仍是顶栏的直接子级', () => {
  const { container } = render(<WorkspaceToolbar scrollable={false} className="content-library-toolbar"><div role="tablist">范围</div></WorkspaceToolbar>);
  expect(container.querySelector('.workspace-toolbar-scroll')).toBeNull();
  expect(container.querySelector('header.content-library-toolbar > [role="tablist"]')).not.toBeNull();
});
