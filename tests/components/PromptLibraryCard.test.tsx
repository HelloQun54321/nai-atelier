// @vitest-environment jsdom
import React from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { PromptLibraryCard } from '../../components/PromptLibraryCard';
import { ToolbarButton } from '../../components/DesignSystem';
import { createCombinationData, promptLibraryEntryLabel } from '../../services/promptLibraryEntries';
import type { PromptChain } from '../../types';

vi.mock('../../components/SmartImage', () => ({ SmartImage: (props: React.ImgHTMLAttributes<HTMLImageElement> & { containerClassName?: string; thumbnailVariant?: string }) => {
  const { containerClassName, thumbnailVariant: _variant, ...image } = props;
  return <div className={containerClassName}><img {...image} /></div>;
} }));
vi.mock('../../components/ImageShareActions', () => ({ IMAGE_CARD_ACTION_CLASS: 'image-action', IMAGE_CARD_ACTION_TONE: { save: '', delete: '', primary: '' }, ImageShareActions: () => <button data-card-action>收藏</button> }));
const confirm = vi.fn(async () => true);
vi.mock('../../components/ConfirmDialog', () => ({ useConfirmDialog: () => confirm }));
afterEach(() => { cleanup(); confirm.mockReset(); confirm.mockResolvedValue(true); });
const chain = { id: 'fragment', name: '柔光', type: 'preset', basePrompt: 'soft light', previewImage: '/synthetic/landscape.png', tags: [], params: { _promptLibraryDirectoryIds: ['light'] } } as unknown as PromptChain;

it('按封面真实比例显示，换图不会沿用旧图片比例', () => {
  const props = { chain, label: '光照', onOpen: vi.fn(), notify: vi.fn() };
  const view = render(<PromptLibraryCard {...props} />);
  const img = screen.getByRole('img');
  Object.defineProperties(img, { naturalWidth: { configurable: true, value: 1200 }, naturalHeight: { configurable: true, value: 600 } });
  fireEvent.load(img);
  const frame = img.closest<HTMLElement>('.mobile-gallery-frame')!;
  expect(frame.style.getPropertyValue('--mobile-image-ratio')).toBe('2');
  view.rerender(<PromptLibraryCard {...props} chain={{ ...chain, previewImage: '/synthetic/portrait.png' }} />);
  expect(frame.style.getPropertyValue('--mobile-image-ratio')).toBe(String(2 / 3));
  Object.defineProperties(img, { naturalWidth: { configurable: true, value: 600 }, naturalHeight: { configurable: true, value: 1200 } });
  fireEvent.load(img);
  expect(frame.style.getPropertyValue('--mobile-image-ratio')).toBe('0.5');
});

it('片段卡片保留选中与变暗状态，封面不展示使用', () => {
  const open = vi.fn();
  const props = { chain, label: '光照', onOpen: open, notify: vi.fn() };
  const view = render(<PromptLibraryCard {...props} selected />);
  const card = screen.getByRole('button', { name: '查看柔光' });
  expect(card.getAttribute('aria-pressed')).toBe('true');
  expect(card.classList.contains('ring-2')).toBe(true);
  expect(screen.queryByRole('button', { name: '使用' })).toBeNull();
  expect(screen.queryByRole('button', { name: '送到实验室' })).toBeNull();
  expect(open).not.toHaveBeenCalled();
  view.rerender(<PromptLibraryCard {...props} dimmed />);
  expect(card.getAttribute('aria-pressed')).toBe('false');
  expect(card.classList.contains('brightness-[.7]')).toBe(true);
  view.rerender(<PromptLibraryCard {...props} />);
  expect(card.classList.contains('brightness-[.7]')).toBe(false);
});

it('组合卡片封面也不展示送到实验室，点击卡片才打开详情', () => {
  const open = vi.fn();
  const combination = { ...chain, ...createCombinationData('夜景组合', { scene: { kind: 'scene', text: 'night sky', filled: true } }) } as PromptChain;
  render(<PromptLibraryCard chain={combination} label="组合" onOpen={open} notify={vi.fn()} />);
  expect(screen.queryByRole('button', { name: '送到实验室' })).toBeNull();
  expect(screen.queryByRole('button', { name: '使用' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: '查看夜景组合' }));
  expect(open).toHaveBeenCalledOnce();
});

it('当前目录显示真实路径与多归属，未归类和旧类型分别回退', () => {
  const directories = { revision: 1, nodes: [{ id: 'root', name: '光照与色彩', parentId: null }, { id: 'light', name: '光源与明暗', parentId: 'root' }, { id: 'other', name: '其他', parentId: null }] };
  expect(promptLibraryEntryLabel(chain, directories)).toBe('光照与色彩 / 光源与明暗');
  expect(promptLibraryEntryLabel({ ...chain, params: { ...chain.params, _promptLibraryDirectoryIds: ['light', 'other'] } } as PromptChain, directories)).toBe('光照与色彩 / 光源与明暗、其他');
  expect(promptLibraryEntryLabel({ ...chain, params: { ...chain.params, _promptLibraryDirectoryIds: [] } } as PromptChain, directories)).toBe('未归类');
  expect(promptLibraryEntryLabel({ ...chain, type: 'wardrobe' })).toBe('服饰');
});

it('卡片信息栏名称贴在标签上方，不展示目录路径', () => {
  render(<PromptLibraryCard chain={chain} label="光照与色彩 / 光源与明暗" summary="soft light" tagContent={<span>光照</span>} onOpen={vi.fn()} notify={vi.fn()} />);
  const caption = document.querySelector('.gallery-card-caption') as HTMLElement;
  expect(caption.textContent).not.toContain('光照与色彩');
  expect(caption.textContent).not.toContain('光源与明暗');
  expect(caption.querySelector('h3')?.textContent).toBe('柔光');
  expect(caption.querySelector('.gallery-card-meta')?.textContent).toBe('光照');
  expect(caption.textContent).toMatch(/柔光.*光照/);
});

it('保存按钮具有独立语义，使用操作继续采用主题色', () => {
  render(<><ToolbarButton tone="save">保存</ToolbarButton><ToolbarButton tone="primary">使用</ToolbarButton></>);
  expect(screen.getByRole('button', { name: '保存' }).getAttribute('data-tone')).toBe('save');
  expect(screen.getByRole('button', { name: '保存' }).classList.contains('bg-emerald-700')).toBe(true);
  expect(screen.getByRole('button', { name: '使用' }).getAttribute('data-tone')).toBe('primary');
});

it('有封面卡片左上角仅保留删除整条，不再堆叠删除封面按钮防误触', () => {
  const clear = vi.fn(async () => {});
  render(<PromptLibraryCard chain={chain} onOpen={vi.fn()} onDelete={vi.fn()} onClearCover={clear} notify={vi.fn()} />);
  expect(screen.getByRole('button', { name: '删除「柔光」' })).toBeTruthy();
  expect(screen.queryByRole('button', { name: '删除当前封面' })).toBeNull();
});

it('徽章统一使用 data-badge-tone 中性胶囊，purposeStatus 仅在异常时展示微点', () => {
  const badges = [
    { key: 'dir:light', label: '光照', kind: 'folder' as const },
    { key: 'neg', label: '负面', kind: 'negative' as const },
    { key: 'char', label: '自定义角色', kind: 'character' as const },
    { key: 'tag:a', label: '夜色', kind: 'tag' as const },
  ];
  const view = render(<PromptLibraryCard chain={chain} badges={badges} onOpen={vi.fn()} notify={vi.fn()} />);
  for (const kind of ['folder', 'negative', 'character', 'tag']) {
    const badge = document.querySelector(`[data-badge-tone="${kind}"]`);
    expect(badge).not.toBeNull();
    expect(badge?.className).toContain('gallery-card-badge');
    expect(badge?.className).not.toMatch(/bg-(indigo|emerald|amber)-50/);
  }
  expect(document.querySelector('[data-purpose-status]')).toBeNull();

  view.rerender(<PromptLibraryCard chain={chain} badges={badges} purposeStatus="unmarked" onOpen={vi.fn()} notify={vi.fn()} />);
  const unmarkedDot = document.querySelector('[data-purpose-status="unmarked"]');
  expect(unmarkedDot?.getAttribute('title')).toBe('未标记用途');

  view.rerender(<PromptLibraryCard chain={{ ...chain, previewImage: undefined }} badges={badges} purposeStatus="mixed" onOpen={vi.fn()} notify={vi.fn()} />);
  const mixedDot = document.querySelector('[data-purpose-status="mixed"]');
  expect(mixedDot?.getAttribute('title')).toBe('混合用途');
});

it('无图卡片与有图卡统一采用 2:3 比例：画幅区显示英文正文、底栏显示中文备注与标题', () => {
  const textChain = { ...chain, previewImage: undefined } as PromptChain;
  const comboChain = { ...textChain, ...createCombinationData('夜景组合', { scene: { kind: 'scene', text: 'night sky', filled: true } }) } as PromptChain;
  const view = render(
    <PromptLibraryCard
      chain={textChain}
      summary="柔和光线摘要"
      bookmarked
      onToggleBookmark={vi.fn()}
      onDelete={vi.fn()}
      onOpen={vi.fn()}
      notify={vi.fn()}
    />,
  );
  const article = document.querySelector('[data-prompt-library-entry]') as HTMLElement;
  expect(article.getAttribute('data-prompt-card-variant')).toBe('fragment');
  expect(article.className).toContain('gallery-image-card');
  const stage = article.querySelector('[data-prompt-card-text-stage]') as HTMLElement;
  expect(stage).not.toBeNull();
  expect(stage.textContent).toContain('soft light');
  expect(stage.textContent).not.toContain('柔和光线摘要');
  expect(article.querySelector('.image-card-actions')).not.toBeNull();
  expect(article.querySelector('[data-image-action-left]')).not.toBeNull();
  const bookmarkButton = screen.getByRole('button', { name: '移除书签：柔光' });
  expect(bookmarkButton.className).toContain('!bg-amber-500');
  expect(bookmarkButton.className).not.toContain('hover-reveal-md');
  expect(article.querySelector('.gallery-card-caption')?.textContent).toContain('柔和光线摘要');
  expect(article.querySelector('.gallery-card-caption')?.textContent).toContain('柔光');
  expect(screen.getByText('soft light').className).toContain('font-mono');

  view.rerender(
    <PromptLibraryCard
      chain={comboChain}
      selecting
      checked
      onToggleSelect={vi.fn()}
      onOpen={vi.fn()}
      notify={vi.fn()}
    />,
  );
  const comboArticle = document.querySelector('[data-prompt-library-entry]') as HTMLElement;
  expect(comboArticle.getAttribute('data-prompt-card-variant')).toBe('combination');
  expect(comboArticle.getAttribute('aria-checked')).toBe('true');
});
