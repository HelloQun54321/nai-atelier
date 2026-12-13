// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ChainEditorModeHeader } from '../../components/ChainEditorModeHeader';

afterEach(() => cleanup());

describe('ChainEditorModeHeader', () => {
  it.each(['风格串', '自定义角色'] as const)('%s 工作台保留返回与紧凑模式下拉胶囊，可打开菜单切换模式', entityLabel => {
    const onBack = vi.fn();
    const onSelectMode = vi.fn();
    const { container } = render(React.createElement(ChainEditorModeHeader, {
      isLaboratory: false, entityLabel, activeMode: 'inpaint', onSelectMode, onBack,
    }));

    const nav = screen.getByRole('navigation', { name: '生成模式' });
    const trigger = screen.getByRole('button', { name: '局部重绘' });
    expect(trigger.getAttribute('aria-current')).toBe('page');
    fireEvent.click(trigger);
    fireEvent.click(within(screen.getByRole('menu', { name: '生成模式' })).getByRole('menuitemradio', { name: '扩图' }));
    expect(onSelectMode).toHaveBeenCalledWith('outpaint');
    const back = screen.getByRole('button', { name: `返回${entityLabel}列表` });
    expect(back.className).not.toContain('md:hidden');
    expect(back.compareDocumentPosition(nav) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByRole('heading')).toBeNull();
    expect(container.firstElementChild?.className).not.toContain('flex-wrap');
    fireEvent.click(back);
    expect(onBack).toHaveBeenCalledOnce();
  });

  it('实验室保留仅手机端的返回箭头', () => {
    const onBack = vi.fn();
    render(React.createElement(ChainEditorModeHeader, {
      isLaboratory: true, entityLabel: '风格串', activeMode: 'text-to-image',
      onSelectMode: vi.fn(), onBack,
    }));
    const back = screen.getByRole('button', { name: '退出实验室，返回上一页面' });
    expect(back.className).toContain('md:hidden');
    fireEvent.click(back);
    expect(onBack).toHaveBeenCalledOnce();
  });

  it.each([true, false])('生成中禁用模式下拉切换：实验室=%s', isLaboratory => {
    const onSelectMode = vi.fn();
    render(React.createElement(ChainEditorModeHeader, {
      isLaboratory, entityLabel: '风格串', activeMode: 'outpaint', isGenerating: true,
      onSelectMode, onBack: vi.fn(),
    }));
    const trigger = screen.getByRole('button', { name: '扩图' }) as HTMLButtonElement;
    expect(trigger.disabled).toBe(true);
    fireEvent.click(trigger);
    expect(screen.queryByRole('menu', { name: '生成模式' })).toBeNull();
    expect(onSelectMode).not.toHaveBeenCalled();
  });
});
