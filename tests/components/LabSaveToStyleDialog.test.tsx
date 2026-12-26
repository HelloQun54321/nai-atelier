// @vitest-environment jsdom
import { setMobileImageDisplayPreferences } from '../../services/imageDisplayPreferences';
import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { LabSaveToStyleDialog } from '../../components/LabSaveToStyleDialog';
import type { LocalGenItem, PromptChain } from '../../types';

beforeAll(() => {
  if (typeof window.matchMedia !== 'function') {
    window.matchMedia = () => ({
      matches: false,
      media: '',
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    });
  }
});

const makeTrial = (id: string): LocalGenItem => ({
  id,
  prompt: '1girl',
  negativePrompt: '',
  params: { width: 832, height: 1216, steps: 28, scale: 5, sampler: 'k_euler_ancestral' },
  imageUrl: `https://example.com/${id}.png`,
  createdAt: Date.now(),
  sourceChainId: 'playground:d1',
  sourceChainName: '草稿 2',
  sourceChainType: 'playground',
});

const makeStyleChain = (id: string, name: string): PromptChain => ({
  id,
  name,
  description: '',
  userId: 'local-owner',
  basePrompt: 'artist:foo',
  negativePrompt: '',
  modules: [],
  params: { width: 832, height: 1216, steps: 28, scale: 5, sampler: 'k_euler_ancestral' },
  type: 'style',
  tags: ['厚涂'],
  createdAt: 100,
  updatedAt: 200,
});

describe('LabSaveToStyleDialog', () => {
  // jsdom 没有可测量的瀑布流视口，使用工坊的平铺图库完成选择。
  beforeEach(() => setMobileImageDisplayPreferences({ layout: 'portrait', columns: 2, desktopColumns: 4 }));
  afterEach(() => cleanup());

  it('creates a new style chain with selectable trial images', async () => {
    const onConfirm = vi.fn();
    const trials = [makeTrial('img-1'), makeTrial('img-2'), makeTrial('img-3')];

    render(
      <LabSaveToStyleDialog
        open
        defaultName="水彩草稿"
        trialImages={trials}
        defaultSelectedIds={['img-1', 'img-2', 'img-3']}
        coverImageId="img-1"
        chains={[makeStyleChain('c1', '旧画风')]}
        onConfirm={onConfirm}
        onClose={() => {}}
      />,
    );

    const nameInput = screen.getByLabelText('名称') as HTMLInputElement;
    expect(nameInput.value).toBe('水彩草稿');
    fireEvent.change(nameInput, { target: { value: '定稿水彩风' } });

    // Switch selection to only current image
    fireEvent.click(screen.getByRole('button', { name: '仅当前图' }));
    fireEvent.click(screen.getByRole('button', { name: /存为风格串/ }));

    await waitFor(() => {
      expect(onConfirm).toHaveBeenCalledWith({
        mode: 'create',
        name: '定稿水彩风',
        targetChainId: undefined,
        linkImageIds: ['img-1'],
        updateExistingParams: false,
      });
    });
  });

  it('merges selected trial images into an existing style chain with optional param overwrite', async () => {
    const onConfirm = vi.fn();
    const trials = [makeTrial('img-1'), makeTrial('img-2')];

    render(
      <LabSaveToStyleDialog
        open
        defaultName="草稿 2"
        trialImages={trials}
        defaultSelectedIds={['img-1', 'img-2']}
        chains={[makeStyleChain('c1', '旧画风'), makeStyleChain('c2', '赛博厚涂')]}
        onConfirm={onConfirm}
        onClose={() => {}}
      />,
    );

    fireEvent.click(screen.getByRole('tab', { name: '归入已有风格串' }));
    fireEvent.click(screen.getByRole('button', { name: '选择目标风格串' }));
    fireEvent.click(await screen.findByRole('button', { name: /选择风格串：赛博厚涂/ }));
    fireEvent.click(screen.getByLabelText('同时覆盖该风格串的提示词与参数'));
    fireEvent.click(screen.getByRole('button', { name: /归入风格串/ }));

    await waitFor(() => {
      expect(onConfirm).toHaveBeenCalledWith({
        mode: 'merge',
        name: '草稿 2',
        targetChainId: 'c2',
        linkImageIds: ['img-1', 'img-2'],
        updateExistingParams: true,
      });
    });
  });
});
