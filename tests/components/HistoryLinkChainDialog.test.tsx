// @vitest-environment jsdom
import { setMobileImageDisplayPreferences } from '../../services/imageDisplayPreferences';
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { HistoryLinkChainDialog } from '../../components/HistoryLinkChainDialog';
import type { PromptChain } from '../../types';

vi.mock('../../components/SmartImage', () => ({
  ImageActivityContext: React.createContext(true),
  SmartImage: ({ src, alt, className }: { src: string; alt: string; className?: string }) => <img src={src} alt={alt} className={className} />,
}));

// jsdom 没有可测量的瀑布流视口，使用工坊的平铺图库完成选择。
beforeEach(() => setMobileImageDisplayPreferences({ layout: 'portrait', columns: 2, desktopColumns: 4 }));
afterEach(() => cleanup());

const sampleChains: PromptChain[] = [
  {
    id: 'playground',
    userId: 'owner',
    type: 'style',
    name: '自由实验室',
    description: '',
    tags: [],
    basePrompt: '',
    negativePrompt: '',
    modules: [],
    params: {} as PromptChain['params'],
    variableValues: {},
    createdAt: 100,
    updatedAt: 100,
  },
  {
    id: 'style-1',
    userId: 'owner',
    type: 'style',
    name: '赛璐璐日光',
    description: '',
    tags: ['anime', 'bright'],
    basePrompt: 'artist:alpha',
    negativePrompt: '',
    modules: [],
    params: {} as PromptChain['params'],
    variableValues: {},
    previewImage: '/api/images/style-1.png',
    createdAt: 200,
    updatedAt: 300,
  },
  {
    id: 'style-2',
    userId: 'owner',
    type: 'style',
    name: '厚涂夜景',
    description: '',
    tags: ['painterly'],
    basePrompt: 'artist:beta',
    negativePrompt: '',
    modules: [],
    params: {} as PromptChain['params'],
    variableValues: {},
    createdAt: 250,
    updatedAt: 250,
  },
  {
    id: 'char-1',
    userId: 'owner',
    type: 'character',
    name: '角色卡不应显示',
    description: '',
    tags: [],
    basePrompt: '',
    negativePrompt: '',
    modules: [],
    params: {} as PromptChain['params'],
    variableValues: {},
    createdAt: 400,
    updatedAt: 400,
  },
];

describe('HistoryLinkChainDialog', () => {
  it('只列出非 playground 的风格串，支持按名称与标签搜索并回传所选风格串', async () => {
    const onSelect = vi.fn();
    render(
      <HistoryLinkChainDialog
        open
        count={3}
        currentChainId="style-1"
        chains={sampleChains}
        onSelect={onSelect}
        onClose={vi.fn()}
      />,
    );

    expect(screen.getByRole('dialog', { name: '将 3 张图片添加到风格串' })).toBeTruthy();
    const current = await screen.findByRole('button', { name: /赛璐璐日光/ });
    expect(screen.getByText('厚涂夜景')).toBeTruthy();
    expect(current.getAttribute('aria-pressed')).toBe('true');
    expect(screen.queryByText('自由实验室')).toBeNull();
    expect(screen.queryByText('角色卡不应显示')).toBeNull();

    fireEvent.change(screen.getByLabelText('搜索风格串'), { target: { value: 'painterly' } });
    expect(screen.queryByText('赛璐璐日光')).toBeNull();
    expect(screen.getByText('厚涂夜景')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /厚涂夜景/ }));
    expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ id: 'style-2', name: '厚涂夜景' }));
  });
});
