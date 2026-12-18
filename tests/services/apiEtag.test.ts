// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { api } from '../../services/api';

beforeEach(() => {
  api.clearEtagCache();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

it('getWithEtag 缓存响应并在命中 304 时零字节复用且隔离调用方数组变更', async () => {
  const fetchMock = vi.fn()
    .mockResolvedValueOnce(new Response(JSON.stringify([{ id: '1' }]), {
      status: 200,
      headers: { 'Content-Type': 'application/json', ETag: 'W/"chains-1"' },
    }))
    .mockResolvedValueOnce(new Response(null, {
      status: 304,
      headers: { ETag: 'W/"chains-1"' },
    }))
    .mockResolvedValueOnce(new Response(JSON.stringify([{ id: '1' }, { id: '2' }]), {
      status: 200,
      headers: { 'Content-Type': 'application/json', ETag: 'W/"chains-2"' },
    }));
  vi.stubGlobal('fetch', fetchMock);

  const first = await api.getWithEtag('/chains');
  expect(first).toEqual([{ id: '1' }]);
  first.push({ id: 'mutated' });

  const second = await api.getWithEtag('/chains');
  expect(second).toEqual([{ id: '1' }]);
  expect(fetchMock.mock.calls[1][1].headers['If-None-Match']).toBe('W/"chains-1"');

  const third = await api.getWithEtag('/chains');
  expect(third).toEqual([{ id: '1' }, { id: '2' }]);
  expect(fetchMock.mock.calls[2][1].headers['If-None-Match']).toBe('W/"chains-1"');
});

it('getWithEtag 按 scope 隔离并在 401 或主动清理后失效', async () => {
  const fetchMock = vi.fn()
    .mockResolvedValueOnce(new Response(JSON.stringify([{ id: 'a' }]), {
      status: 200,
      headers: { 'Content-Type': 'application/json', ETag: 'W/"u-a"' },
    }))
    .mockResolvedValueOnce(new Response(JSON.stringify([{ id: 'b' }]), {
      status: 200,
      headers: { 'Content-Type': 'application/json', ETag: 'W/"u-b"' },
    }))
    .mockResolvedValueOnce(new Response(JSON.stringify({ error: 'locked', code: 'LAN_ACCESS_REQUIRED' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' },
    }))
    .mockResolvedValueOnce(new Response(JSON.stringify([{ id: 'a-fresh' }]), {
      status: 200,
      headers: { 'Content-Type': 'application/json', ETag: 'W/"u-a-2"' },
    }));
  vi.stubGlobal('fetch', fetchMock);

  await api.getWithEtag('/inspirations', { scope: 'user-a' });
  await api.getWithEtag('/inspirations', { scope: 'user-b' });
  expect(fetchMock.mock.calls[1][1].headers['If-None-Match']).toBeUndefined();

  await expect(api.getWithEtag('/chains')).rejects.toThrow('locked');
  const afterReset = await api.getWithEtag('/inspirations', { scope: 'user-a' });
  expect(afterReset).toEqual([{ id: 'a-fresh' }]);
  expect(fetchMock.mock.calls[3][1].headers['If-None-Match']).toBeUndefined();
});

it('getWithEtag 在途时若缓存被清空仍收到 304，则自动退回无条件读取', async () => {
  const fetchMock = vi.fn()
    .mockResolvedValueOnce(new Response(JSON.stringify([{ id: 'old' }]), {
      status: 200,
      headers: { 'Content-Type': 'application/json', ETag: 'W/"v1"' },
    }))
    .mockImplementationOnce(async () => {
      api.clearEtagCache('/chains');
      return new Response(null, { status: 304 });
    })
    .mockResolvedValueOnce(new Response(JSON.stringify([{ id: 'fresh' }]), {
      status: 200,
      headers: { 'Content-Type': 'application/json', ETag: 'W/"v2"' },
    }));
  vi.stubGlobal('fetch', fetchMock);

  await api.getWithEtag('/chains');
  const result = await api.getWithEtag('/chains');
  expect(result).toEqual([{ id: 'fresh' }]);
  expect(fetchMock).toHaveBeenCalledTimes(3);
  expect(fetchMock.mock.calls[2][1].headers['If-None-Match']).toBeUndefined();
});
