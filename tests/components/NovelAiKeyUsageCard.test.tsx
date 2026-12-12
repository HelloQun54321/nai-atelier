// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { NovelAiKeyUsageCard } from '../../components/NovelAiKeyUsageCard';

const mocks = vi.hoisted(() => ({
  getEvents: vi.fn(),
}));

vi.mock('../../services/usageEvents', () => ({
  getUsageEventStats: mocks.getEvents,
}));
vi.mock('../../services/anlasBudget', () => ({
  getActiveKeyHash: async () => 'hash-a',
}));

const sampleRow = {
  keyHash: 'hash-a',
  name: '主力 Opus',
  images: 42,
  models: [{ model: 'nai-diffusion-5-full', images: 42 }],
  generationAnlas: 120,
  encodingAnlas: 4,
  opusImages: 38,
  unknownBillingImages: 0,
  lifetime: { anlasSpent: 500, opusImages: 900 },
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getEvents.mockResolvedValue({
    totals: [],
    daily: [],
    keys: [sampleRow],
    keyUsageFirstAt: Date.now(),
    generatedAt: Date.now(),
  });
});
afterEach(cleanup);

it('默认读取近 30 天 Key 用量，支持切换 7 天、今年与全部累计', async () => {
  render(<NovelAiKeyUsageCard />);
  expect(await screen.findByText('主力 Opus')).toBeTruthy();
  expect(mocks.getEvents).toHaveBeenLastCalledWith('30', expect.any(AbortSignal));

  fireEvent.click(screen.getByRole('button', { name: '7天' }));
  await waitFor(() => expect(mocks.getEvents).toHaveBeenLastCalledWith('7', expect.any(AbortSignal)));

  fireEvent.click(screen.getByRole('button', { name: '今年' }));
  await waitFor(() => expect(mocks.getEvents).toHaveBeenLastCalledWith('365', expect.any(AbortSignal), undefined, String(new Date().getFullYear())));

  fireEvent.click(screen.getByRole('button', { name: '全部' }));
  await waitFor(() => expect(mocks.getEvents).toHaveBeenLastCalledWith('all', expect.any(AbortSignal)));
  expect(await screen.findByText('500')).toBeTruthy();
});

it('请求失败时显示重试，并在卸载时取消未完成请求', async () => {
  let pendingSignal: AbortSignal | undefined;
  mocks.getEvents
    .mockRejectedValueOnce(new Error('network'))
    .mockImplementationOnce((_range, signal) => {
      pendingSignal = signal;
      return new Promise(() => {});
    });

  const { unmount } = render(<NovelAiKeyUsageCard />);
  expect(await screen.findByRole('alert')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: '重试' }));
  await waitFor(() => expect(pendingSignal).toBeDefined());
  unmount();
  expect(pendingSignal?.aborted).toBe(true);
});
