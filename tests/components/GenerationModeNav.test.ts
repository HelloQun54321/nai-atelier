// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GenerationModeNav } from '../../components/GenerationModeNav';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
beforeEach(() => {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: false,
    media: query,
    addEventListener() {},
    removeEventListener() {},
  }));
});

describe('GenerationModeNav', () => {
  it('电脑端显示当前模式下拉胶囊，点开菜单切换四种模式并关闭菜单', () => {
    const onSelect = vi.fn();
    render(React.createElement(GenerationModeNav, { activeMode: 'inpaint', onSelect }));

    const nav = screen.getByRole('navigation', { name: '生成模式' });
    expect(nav.getAttribute('data-mode-chrome')).toBe('dropdown');
    const trigger = screen.getByRole('button', { name: '局部重绘' });
    expect(trigger.getAttribute('aria-current')).toBe('page');
    expect(trigger.getAttribute('aria-haspopup')).toBe('menu');
    expect(trigger.getAttribute('data-mode-variant')).toBe('edit');
    expect(screen.queryByRole('menu', { name: '生成模式' })).toBeNull();

    fireEvent.click(trigger);
    const menu = screen.getByRole('menu', { name: '生成模式' });
    expect(within(menu).getAllByRole('menuitemradio')).toHaveLength(4);
    expect(within(menu).getByRole('menuitemradio', { name: '局部重绘' }).getAttribute('aria-checked')).toBe('true');

    fireEvent.click(within(menu).getByRole('menuitemradio', { name: '扩图' }));
    expect(onSelect).toHaveBeenCalledWith('outpaint');
    expect(screen.queryByRole('menu', { name: '生成模式' })).toBeNull();
  });

  it('电脑生成进行中禁用模式下拉：不可展开且不触发 onSelect', () => {
    const onSelect = vi.fn();
    render(React.createElement(GenerationModeNav, { activeMode: 'inpaint', onSelect, disabled: true }));

    const trigger = screen.getByRole('button', { name: '局部重绘' }) as HTMLButtonElement;
    expect(trigger.disabled).toBe(true);
    fireEvent.click(trigger);
    expect(screen.queryByRole('menu', { name: '生成模式' })).toBeNull();
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('手机顶栏当前模式是左对齐导航标题，无胶囊底，点开底部面板切换', () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: String(query).includes('max-width: 767px'),
      media: query,
      addEventListener() {},
      removeEventListener() {},
    }));
    const onSelect = vi.fn();
    render(React.createElement(GenerationModeNav, { activeMode: 'text-to-image', onSelect }));

    const nav = screen.getByRole('navigation', { name: '生成模式' });
    expect(nav.getAttribute('data-mode-chrome')).toBe('compact');
    const trigger = screen.getByRole('button', { name: '文生图' });
    expect(trigger.getAttribute('aria-haspopup')).toBe('dialog');
    expect(screen.queryByRole('button', { name: '图生图' })).toBeNull();

    fireEvent.click(trigger);
    const sheet = screen.getByRole('dialog', { name: '生成模式' });
    fireEvent.click(within(sheet).getByRole('option', { name: '局部重绘' }));
    expect(onSelect).toHaveBeenCalledWith('inpaint');
    expect(screen.queryByRole('dialog', { name: '生成模式' })).toBeNull();
  });

  it('手机生成进行中禁用打开模式面板', () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: String(query).includes('max-width: 767px'),
      media: query,
      addEventListener() {},
      removeEventListener() {},
    }));
    const onSelect = vi.fn();
    render(React.createElement(GenerationModeNav, { activeMode: 'inpaint', onSelect, disabled: true }));
    const trigger = screen.getByRole('button', { name: '局部重绘' }) as HTMLButtonElement;
    expect(trigger.disabled).toBe(true);
    fireEvent.click(trigger);
    expect(screen.queryByRole('dialog', { name: '生成模式' })).toBeNull();
    expect(onSelect).not.toHaveBeenCalled();
  });
});
