// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { DetailSidePanel } from '../../components/DetailPanel';

afterEach(cleanup);

it('原帖链接位于固定标题栏关闭钮左侧，正文滚动不带走入口，窄屏保留返回', () => {
  const onClose = vi.fn(), onBack = vi.fn();
  render(<DetailSidePanel open title="很长的作品标题" sourceUrl="https://example.invalid/posts/123" onClose={onClose} onBack={onBack}><p>图片正文</p></DetailSidePanel>);
  const link = screen.getByRole('link', { name: '查看原帖' });
  const close = screen.getByRole('button', { name: '关闭' });
  const header = link.closest('header')!;
  expect(header.contains(close)).toBe(true);
  expect(link.nextElementSibling).toBe(close);
  expect(link.getAttribute('href')).toBe('https://example.invalid/posts/123');
  expect(link.getAttribute('target')).toBe('_blank');
  expect(link.getAttribute('rel')).toBe('noreferrer');
  expect(link.classList.contains('h-10')).toBe(true);
  expect(link.classList.contains('w-10')).toBe(true);
  expect(link.getAttribute('style')).toBeNull();
  expect(header.classList.contains('flex-none')).toBe(true);
  expect(header.contains(screen.getByText('图片正文'))).toBe(false);
  expect(screen.getByText('图片正文').parentElement?.classList.contains('overflow-y-auto')).toBe(true);
  expect(screen.getByText('很长的作品标题').parentElement?.parentElement?.classList.contains('flex-1')).toBe(true);
  expect(close.className).toContain('hidden lg:inline-flex');
  const back = screen.getByRole('button', { name: '返回' });
  expect(back.className).toContain('lg:hidden');
  fireEvent.click(back); expect(onBack).toHaveBeenCalledTimes(1);
  fireEvent.click(close); expect(onClose).toHaveBeenCalledTimes(1);
});

it('未传来源的其他详情仍保留原正文和关闭行为，不出现空来源按钮', () => {
  render(<DetailSidePanel open title="其他图库" onClose={vi.fn()}><p>已有详情</p></DetailSidePanel>);
  expect(screen.queryByRole('link', { name: '查看原帖' })).toBeNull();
  expect(screen.getByText('已有详情')).toBeTruthy();
  expect(screen.getByRole('button', { name: '关闭' })).toBeTruthy();
  expect(screen.queryByRole('button', { name: '批量保存风格串' })).toBeNull();
});

it('可选标题操作紧邻关闭按钮，窄屏不隐藏且不进入滚动正文', () => {
  render(<DetailSidePanel open title="作品" onClose={vi.fn()} headerActions={<button>批量保存风格串</button>}><p>正文</p></DetailSidePanel>);
  const action = screen.getByRole('button', { name: '批量保存风格串' });
  expect(action.nextElementSibling).toBe(screen.getByRole('button', { name: '关闭' }));
  expect(action.closest('header')).toBeTruthy();
  expect(action.parentElement?.className).not.toContain('hidden');
});

it('可选 titleNode 替换默认标题节点，同时保留侧栏 aria-label', () => {
  render(
    <DetailSidePanel open title="原名称" titleNode={<div><span>自定义标题</span><button>编辑名称</button></div>} onClose={vi.fn()}>
      <p>正文</p>
    </DetailSidePanel>,
  );
  expect(screen.getByRole('complementary', { name: '原名称' })).toBeTruthy();
  expect(screen.getByText('自定义标题')).toBeTruthy();
  expect(screen.getByRole('button', { name: '编辑名称' })).toBeTruthy();
  expect(screen.queryByText('原名称')).toBeNull();
});

it('subInfo 使用 div 容器包裹，合法容纳可点击胶囊且头部保持自适应最小高度', () => {
  render(
    <DetailSidePanel
      open
      title="作品标题"
      subInfo={<button type="button">文件夹胶囊</button>}
      onClose={vi.fn()}
    >
      <p>正文</p>
    </DetailSidePanel>,
  );
  const pill = screen.getByRole('button', { name: '文件夹胶囊' });
  expect(pill.closest('p')).toBeNull();
  const header = pill.closest('header')!;
  expect(header).toBeTruthy();
  expect(header.className).toContain('min-h-14');
  expect(header.className).not.toContain('lg:h-14');
});
