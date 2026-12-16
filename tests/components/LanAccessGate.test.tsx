// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { LanAccessGate } from '../../components/LanAccessGate';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('LanAccessGate 建连超时与自动重试', () => {
  it('首次探针偶发网络失败后自动静默重试并进入应用', async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn()
      .mockRejectedValueOnce(new Error('socket hang up'))
      .mockResolvedValueOnce(new Response(JSON.stringify({ authorized: true }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    render(<LanAccessGate><div>已进入工坊</div></LanAccessGate>);
    expect(screen.getByText('正在连接电脑端…')).toBeTruthy();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(500);
    });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(screen.getByText('已进入工坊')).toBeTruthy();
  });

  it('上游永久挂起不返回时按超时退出转圈并可点击重新连接恢复', async () => {
    vi.useFakeTimers();
    let attempt = 0;
    const fetchMock = vi.fn((_input: unknown, init?: RequestInit) => {
      attempt += 1;
      if (attempt <= 2) {
        return new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), { once: true });
        });
      }
      return Promise.resolve(new Response(JSON.stringify({ authorized: true }), { status: 200 }));
    });
    vi.stubGlobal('fetch', fetchMock);

    render(<LanAccessGate><div>已进入工坊</div></LanAccessGate>);
    expect(screen.getByText('正在连接电脑端…')).toBeTruthy();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(13_000);
    });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(screen.getByText('无法连接电脑端')).toBeTruthy();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: '重新连接' }));
      await vi.advanceTimersByTimeAsync(50);
    });

    expect(screen.getByText('已进入工坊')).toBeTruthy();
  });
});
