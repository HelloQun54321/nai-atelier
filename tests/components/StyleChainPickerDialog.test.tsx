// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { StyleChainPickerDialog, StyleChainPickerField } from '../../components/StyleChainPickerDialog';
import type { PromptChain } from '../../types';

const { apiGet } = vi.hoisted(() => ({ apiGet: vi.fn() }));

vi.mock('../../services/api', () => ({
  api: { get: apiGet, post: vi.fn(), put: vi.fn() },
}));
vi.mock('../../services/collectionFavorites', () => ({
  ensureCollection: vi.fn(async () => {}),
  collectionSnapshot: () => [],
  readLegacyFavoriteIds: () => new Set(),
  subscribeCollection: () => () => {},
}));
vi.mock('../../services/naiRuntime', () => ({
  useNaiRuntime: () => ({}),
}));
vi.mock('../../components/SmartImage', async importOriginal => ({
  ...(await importOriginal<typeof import('../../components/SmartImage')>()),
  SmartImage: (props: { src: string; alt: string; className?: string; containerClassName?: string }) => (
    <span data-smart-image className={props.containerClassName}>
      <img src={props.src} alt={props.alt} className={props.className} />
    </span>
  ),
}));

class NoopObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

const makeChain = (overrides: Partial<PromptChain> = {}): PromptChain => ({
  id: 'style-1',
  userId: 'owner',
  name: '清透日漫风',
  type: 'style',
  description: '',
  tags: [],
  basePrompt: 'artist:example, anime coloring',
  negativePrompt: '',
  modules: [],
  params: { model: 'nai-diffusion-5-full', width: 832, height: 1216, steps: 23, scale: 5, sampler: 'k_euler_ancestral' },
  createdAt: 1,
  updatedAt: 1,
  ...overrides,
});

const setMobileViewport = (mobile: boolean) => {
  vi.stubGlobal('matchMedia', vi.fn((query: string) => ({
    matches: mobile && query.includes('max-width: 767px'),
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  })));
};

beforeEach(() => {
  localStorage.clear();
  window.history.replaceState(null, '');
  apiGet.mockResolvedValue({
    revision: 0,
    folders: [{ id: 'f1', name: '古风', parentId: null }],
    assignments: {},
  });
  vi.stubGlobal('ResizeObserver', NoopObserver);
  vi.stubGlobal('IntersectionObserver', NoopObserver);
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(800);
  setMobileViewport(false);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('StyleChainPickerDialog', () => {
  it('桌面与手机端打开时文件夹侧栏均默认收起，点击顶部文件夹按钮后可展开并同步状态', async () => {
    const props = {
      open: true,
      chains: [makeChain()],
      onSelect: vi.fn(),
      onClose: vi.fn(),
    };
    const desktop = render(<StyleChainPickerDialog {...props} />);
    expect(screen.getByRole('button', { name: '展开文件夹' }).getAttribute('aria-expanded')).toBe('false');
    expect(document.querySelector('aside[aria-label="文件夹"]')?.getAttribute('data-expanded')).toBe('false');
    await screen.findByText('古风');
    fireEvent.click(screen.getByRole('button', { name: '展开文件夹' }));
    expect(screen.getByRole('button', { name: '收起文件夹' }).getAttribute('aria-expanded')).toBe('true');
    expect(document.querySelector('aside[aria-label="文件夹"]')?.getAttribute('data-expanded')).toBe('true');
    desktop.unmount();

    setMobileViewport(true);
    render(<StyleChainPickerDialog {...props} />);
    expect(screen.getByRole('button', { name: '展开文件夹' }).getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByRole('dialog', { name: '选择目录' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '展开文件夹' }));
    expect(screen.getByRole('button', { name: '收起文件夹' }).getAttribute('aria-expanded')).toBe('true');
    expect(await screen.findByRole('dialog', { name: '选择目录' })).toBeTruthy();
  });

  it('待实测风格串在卡片中渲染不换行的紧凑小眼睛徽章，模型徽章保持同一行', () => {
    render(
      <StyleChainPickerDialog
        open
        chains={[makeChain({ name: '测试待实测串', tags: ['待实测'], previewImage: '/synthetic/cover.png' })]}
        onSelect={vi.fn()}
        onClose={vi.fn()}
      />,
    );
    const card = screen.getByRole('button', { name: '选择风格串：测试待实测串' });
    const badge = within(card).getByLabelText('待实测');
    expect(badge.getAttribute('title')).toBe('待实测');
    expect(badge.textContent).toBe('');
    expect(badge.querySelector('svg')).toBeTruthy();
    expect(badge.className).toContain('shrink-0');
    expect(badge.className).toContain('whitespace-nowrap');
    expect(badge.className).toContain('rounded-full');
    const modelBadge = within(card).getByTitle('生成模型');
    expect(modelBadge.className).toContain('whitespace-nowrap');
    expect(modelBadge.className).toContain('shrink-0');
    expect(modelBadge.textContent).toBe('V5 Full');
  });
});

describe('StyleChainPickerField', () => {
  it('未选中时保持紧凑单行入口，选中后展示与精准参考对齐的大缩略图、名称、模型与清除按钮', () => {
    const onSelect = vi.fn();
    const onClear = vi.fn();
    const selected = makeChain({ previewImage: '/synthetic/style-cover.png' });
    const { container, rerender } = render(
      <StyleChainPickerField selectedChain={null} onSelect={onSelect} onClear={onClear} />,
    );
    expect(screen.getByText('从风格串选择…')).toBeTruthy();
    expect(container.querySelector('[data-smart-image]')).toBeNull();
    expect(container.querySelector('.h-12')).toBeNull();
    expect(screen.queryByRole('button', { name: '清除所选风格串' })).toBeNull();

    rerender(<StyleChainPickerField selectedChain={selected} onSelect={onSelect} onClear={onClear} />);
    const thumb = container.querySelector('[data-smart-image]') as HTMLElement;
    expect(thumb).toBeTruthy();
    expect(thumb.className).toContain('h-12');
    expect(thumb.className).toContain('w-9');
    expect(thumb.className).toContain('rounded-md');
    expect(thumb.querySelector('img')?.getAttribute('src')).toBe('/synthetic/style-cover.png');
    expect(thumb.querySelector('img')?.className).toContain('object-cover');
    expect(container.querySelector('[data-safe-mode-ignore]')).toBeNull();
    expect(screen.getByText('清透日漫风')).toBeTruthy();
    expect(screen.getByText('V5 Full')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '清除所选风格串' }));
    expect(onClear).toHaveBeenCalledOnce();
    expect(screen.queryByRole('dialog', { name: '选择风格串' })).toBeNull();

    rerender(<StyleChainPickerField selectedChain={{ ...selected, previewImage: undefined }} onSelect={onSelect} onClear={onClear} />);
    expect(container.querySelector('[data-smart-image]')).toBeNull();
    const placeholder = screen.getByText('清透日漫风').closest('button')?.querySelector('.h-12.w-9');
    expect(placeholder).toBeTruthy();
    expect(screen.getByText('V5 Full')).toBeTruthy();
  });
});
