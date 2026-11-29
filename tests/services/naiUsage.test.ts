// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  getCachedOrPersistedSubscriptionInfo,
  IDLE_SUBSCRIPTION_ACTIVE_TTL_MS,
  IDLE_SUBSCRIPTION_URGENT_TTL_MS,
  isActiveOpusSubscription,
  isIdleSubscriptionRefreshNeeded,
  isNovelaiSubscriptionActive,
  isNovelaiSubscriptionInactive,
  NOVELAI_USAGE_REFRESH_EVENT,
  readPersistedSubscriptionMeta,
  rememberNovelaiSubscriptionSnapshot,
  requestNovelaiSubscription,
  SUBSCRIPTION_EXPIRY_WARNING_MS,
  subscriptionExpiresAtMs,
  subscriptionExpiryStatus,
  usageRefillStatus,
  usageRingPercent,
  useNovelaiUsage,
} from '../../services/naiUsage';

const channelState = vi.hoisted(() => ({ mode: 'official' as 'official' | 'gateway' | 'per-use' }));
vi.mock('../../services/naiChannel', () => ({
  getNaiChannelMode: () => channelState.mode,
  resolveNaiChannelMode: async () => channelState.mode,
}));

const responseFor = (payload: unknown) => ({
  ok: true,
  json: async () => payload,
  text: async () => '',
}) as Response;

const errorResponse = (message: string) => new Response(message, { status: 502 });

describe('订阅健康判定', () => {
  it('余额查询解析网关 JSON 错误，保留业务状态，纯文本错误仍可读', async () => {
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(new Response('{"error":"网关余额查询失败","upstreamStatus":403}', { status: 502 }))
      .mockResolvedValueOnce(new Response('synthetic plain error', { status: 503 })));
    await expect(requestNovelaiSubscription('STA1N-json-error')).rejects.toMatchObject({ message: '网关余额查询失败', status: 502 });
    await expect(requestNovelaiSubscription('pst-plain-error')).rejects.toMatchObject({ message: 'synthetic plain error', status: 503 });
  });
  it('active 仅表示订阅状态，过期不表示 Key 失效，null 保持未知', () => {
    expect(isNovelaiSubscriptionActive({ active: true })).toBe(true);
    expect(isNovelaiSubscriptionActive({ active: false })).toBe(false);
    expect(isNovelaiSubscriptionActive(null)).toBe(false);
    expect(isNovelaiSubscriptionInactive({ active: false })).toBe(true);
    // null / undefined / 缺 active 是「未知」，不是「订阅过期」——加载中不得误判。
    expect(isNovelaiSubscriptionInactive(null)).toBe(false);
    expect(isNovelaiSubscriptionInactive(undefined)).toBe(false);
    expect(isNovelaiSubscriptionInactive({})).toBe(false);
  });

  it('活跃 Opus 判定要求 tier>=3 且 active=true', () => {
    expect(isActiveOpusSubscription({ active: true, tier: 3 })).toBe(true);
    expect(isActiveOpusSubscription({ active: true, tier: 4 })).toBe(true);
    // 过期的 Opus 订阅不再享受免费权益
    expect(isActiveOpusSubscription({ active: false, tier: 3 })).toBe(false);
    // 低档位 active 不是 Opus
    expect(isActiveOpusSubscription({ active: true, tier: 2 })).toBe(false);
    expect(isActiveOpusSubscription(null)).toBe(false);
  });

  it('usageRingPercent 按成员分配上限映射满圈，无上限按 100 计且夹紧到 0–100', () => {
    expect(usageRingPercent({ percent: 25, isNegative: false, timeUntilNextPercent: 0 })).toBe(25);
    expect(usageRingPercent({ percent: 196, isNegative: false, timeUntilNextPercent: 0 })).toBe(100);
    expect(usageRingPercent({ percent: 25, capacity: 25, isNegative: false, timeUntilNextPercent: 0 })).toBe(100);
    expect(usageRingPercent({ percent: 12.5, capacity: 25, isNegative: false, timeUntilNextPercent: 0 })).toBe(50);
    expect(usageRingPercent({ percent: 30, capacity: 25, isNegative: false, timeUntilNextPercent: 0 })).toBe(100);
    expect(usageRingPercent({ percent: 5, capacity: 25, isNegative: true, timeUntilNextPercent: 0 })).toBe(0);
  });

  it('usageRefillStatus 按渠道分别处理官方、拼车成员网关与普通第三方网关', () => {
    // 官方直连：按 100% 与 timeUntilNextPercent 线性估算；满额与超 100% 区分表达。
    expect(usageRefillStatus({ percent: 75, isNegative: false, timeUntilNextPercent: 6048 }, false)).toMatchObject({
      kind: 'recharging', secondsToFull: 25 * 6048,
    });
    expect(usageRefillStatus({ percent: 100, isNegative: false, timeUntilNextPercent: 6048 }, false)).toMatchObject({ kind: 'full', secondsToFull: 0 });
    expect(usageRefillStatus({ percent: 196, isNegative: false, timeUntilNextPercent: 0 }, false)).toEqual({ kind: 'paused_above_full', secondsToFull: 0, refillPerDay: null });
    expect(usageRefillStatus({ percent: 80, isNegative: false, timeUntilNextPercent: 0 }, false)).toEqual({ kind: 'unknown', secondsToFull: null, refillPerDay: null });

    // 拼车成员网关：优先使用网关返回的精确回满秒数、日恢复速率与受限标记。
    expect(usageRefillStatus({ percent: 18.5, capacity: 25, fullRefillSeconds: 100800, refillPerDay: 5.5, isNegative: false, timeUntilNextPercent: 0 }, true)).toEqual({
      kind: 'recharging', secondsToFull: 100800, refillPerDay: 5.5,
    });
    expect(usageRefillStatus({ percent: 25, capacity: 25, fullRefillSeconds: 0, refillPerDay: 0, isNegative: false, timeUntilNextPercent: 0 }, true)).toEqual({
      kind: 'full', secondsToFull: 0, refillPerDay: null,
    });
    expect(usageRefillStatus({ percent: 12, capacity: 25, refillLimited: true, isNegative: false, timeUntilNextPercent: 6048 }, true)).toMatchObject({
      kind: 'limited', secondsToFull: null,
    });

    // 普通第三方网关（无 /api/me/quota 上限与精确回满秒数）：不按 100% 盲猜回满时间。
    expect(usageRefillStatus({ percent: 25, isNegative: false, timeUntilNextPercent: 6048 }, true)).toMatchObject({
      kind: 'unknown', secondsToFull: null,
    });
  });

  it('subscriptionExpiryStatus 准确判定 24 小时临期警告、已过期与缺省边界', () => {
    const now = 1_795_000_000_000;
    expect(subscriptionExpiresAtMs(null)).toBeNull();
    expect(subscriptionExpiresAtMs({ expiresAt: 0 })).toBeNull();
    expect(subscriptionExpiresAtMs({ expiresAt: -10 })).toBeNull();
    expect(subscriptionExpiresAtMs({ expiresAt: 1_795_000_000 })).toBe(now);
    expect(subscriptionExpiresAtMs({ expiresAt: now })).toBe(now);

    // 活跃订阅超过 24 小时：正常态，不触发警告。
    expect(subscriptionExpiryStatus({ active: true, expiresAt: Math.floor((now + SUBSCRIPTION_EXPIRY_WARNING_MS + 60_000) / 1000) }, now)).toEqual({
      kind: 'active',
      expiresAtMs: now + SUBSCRIPTION_EXPIRY_WARNING_MS + 60_000,
      remainingMs: SUBSCRIPTION_EXPIRY_WARNING_MS + 60_000,
    });

    // 活跃订阅刚好 24 小时与 24 小时内：触发临期警告。
    expect(subscriptionExpiryStatus({ active: true, expiresAt: Math.floor((now + SUBSCRIPTION_EXPIRY_WARNING_MS) / 1000) }, now).kind).toBe('expiring_soon');
    expect(subscriptionExpiryStatus({ active: true, expiresAt: Math.floor((now + 3_600_000) / 1000) }, now)).toEqual({
      kind: 'expiring_soon',
      expiresAtMs: now + 3_600_000,
      remainingMs: 3_600_000,
    });

    // 已到点或 active=false：判为 expired，不误报 24h 临期。
    expect(subscriptionExpiryStatus({ active: true, expiresAt: Math.floor(now / 1000) }, now).kind).toBe('expired');
    expect(subscriptionExpiryStatus({ active: false, expiresAt: Math.floor((now + 3_600_000) / 1000) }, now).kind).toBe('expired');

    // 无 expiresAt 或拼车网关归零：返回 none。
    expect(subscriptionExpiryStatus({ active: true }, now)).toEqual({ kind: 'none', expiresAtMs: null, remainingMs: null });
    expect(subscriptionExpiryStatus({ active: false, expiresAt: 0 }, now)).toEqual({ kind: 'none', expiresAtMs: null, remainingMs: null });
  });
});

describe('useNovelaiUsage', () => {
  beforeEach(() => {
    sessionStorage.clear();
    localStorage.clear();
    channelState.mode = 'official';
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    channelState.mode = 'official';
  });

  it('按次渠道不请求官方订阅接口，也不显示同步失败', async () => {
    channelState.mode = 'per-use';
    sessionStorage.setItem('nai_api_key', 'STA1N-per-use');
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const hook = renderHook(() => useNovelaiUsage());
    await waitFor(() => expect(hook.result.current.loading).toBe(false));
    expect(fetchMock).not.toHaveBeenCalled();
    expect(hook.result.current.info).toBeNull();
    expect(hook.result.current.error).toBeNull();
  });

  it('后台直接刷新不依赖已卸载界面，合并在途请求且失败不返回旧额度', async () => {
    const key = 'synthetic-background-key';
    let release!: (value: Response) => void;
    const fetchMock = vi.fn().mockImplementationOnce(() => new Promise<Response>(resolve => { release = resolve; }))
      .mockResolvedValueOnce(errorResponse('synthetic failure'))
      .mockResolvedValueOnce(responseFor({ active: true, tier: 3 }));
    vi.stubGlobal('fetch', fetchMock);
    const first = requestNovelaiSubscription(key), second = requestNovelaiSubscription(key);
    expect(first).toBe(second); expect(fetchMock).toHaveBeenCalledOnce();
    release(responseFor({ active: true, tier: 3, usage: { percent: 50 } }));
    expect(await first).toMatchObject({ usage: { percent: 50 } });
    await expect(requestNovelaiSubscription(key)).rejects.toThrow('synthetic failure');
    expect(await requestNovelaiSubscription(key)).toMatchObject({ tier: 3 });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('新实例从同 Key 缓存显示额度时，生成前校验也能取得该快照', async () => {
    sessionStorage.setItem('nai_api_key', 'cached-usage-test-key');
    const subscription = { tier: 3, active: true, usage: { percent: 64, isNegative: false, timeUntilNextPercent: 1500 } };
    const fetchMock = vi.fn().mockResolvedValue(responseFor(subscription));
    vi.stubGlobal('fetch', fetchMock);
    const first = renderHook(() => useNovelaiUsage());
    await waitFor(() => expect(first.result.current.usage?.percent).toBe(64));
    const second = renderHook(() => useNovelaiUsage());
    try {
      expect(second.result.current.info).toEqual(subscription);
      expect(await second.result.current.refreshIfStale()).toEqual(subscription);
      expect(fetchMock).toHaveBeenCalledTimes(1);
    } finally { first.unmount(); second.unmount(); }
  });

  it('切 Key 的事件尚未到达时，生成前校验不能复用另一 Key 的有效快照', async () => {
    sessionStorage.setItem('nai_api_key', 'before-event-test-key-a');
    const subscriptionA = { tier: 3, active: true, usage: { percent: 64, isNegative: false, timeUntilNextPercent: 1500 } };
    const subscriptionB = { tier: 3, active: true, usage: { percent: 20, isNegative: false, timeUntilNextPercent: 1500 } };
    const fetchMock = vi.fn().mockResolvedValueOnce(responseFor(subscriptionA)).mockResolvedValueOnce(responseFor(subscriptionB));
    vi.stubGlobal('fetch', fetchMock);
    const hook = renderHook(() => useNovelaiUsage());
    await waitFor(() => expect(hook.result.current.info).toEqual(subscriptionA));
    try {
      sessionStorage.setItem('nai_api_key', 'before-event-test-key-b');
      await act(async () => { expect(await hook.result.current.refreshIfStale()).toEqual(subscriptionB); });
      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(hook.result.current.info).toEqual(subscriptionB);
    } finally { hook.unmount(); }
  });

  it('同一把 Key 的多个用量组件只共用一个订阅请求', async () => {
    const apiKey = 'pst-deduplicated-key';
    sessionStorage.setItem('nai_api_key', apiKey);
    let resolveRequest!: (response: Response) => void;
    const pending = new Promise<Response>(resolve => { resolveRequest = resolve; });
    const fetchMock = vi.fn(() => pending);
    vi.stubGlobal('fetch', fetchMock);

    const first = renderHook(() => useNovelaiUsage());
    const second = renderHook(() => useNovelaiUsage());
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));

    const [url, options] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toContain('/api/novelai-subscription?_t=');
    expect(options.cache).toBe('no-store');
    expect(options.headers).toEqual({ Authorization: `Bearer ${apiKey}` });

    await act(async () => {
      resolveRequest(responseFor({ tier: 4, active: true, usage: { percent: 64, isNegative: false, timeUntilNextPercent: 1500 } }));
      await pending;
    });
    await waitFor(() => {
      expect(first.result.current.usage?.percent).toBe(64);
      expect(second.result.current.usage?.percent).toBe(64);
    });
    first.unmount();
    second.unmount();
  });

  it('手动刷新期间会保持 loading 状态，完成后更新额度', async () => {
    sessionStorage.setItem('nai_api_key', 'pst-refresh-key');
    let resolveNext!: (response: Response) => void;
    const nextRequest = new Promise<Response>(resolve => { resolveNext = resolve; });
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(responseFor({ tier: 4, active: true, usage: { percent: 100, isNegative: false, timeUntilNextPercent: 1500 } }))
      .mockReturnValueOnce(nextRequest);
    vi.stubGlobal('fetch', fetchMock);

    const hook = renderHook(() => useNovelaiUsage());
    await waitFor(() => {
      expect(hook.result.current.usage?.percent).toBe(100);
      expect(hook.result.current.loading).toBe(false);
    });

    let refreshPromise!: Promise<unknown>;
    act(() => { refreshPromise = hook.result.current.refresh(); });
    await waitFor(() => expect(hook.result.current.loading).toBe(true));

    await act(async () => {
      resolveNext(responseFor({ tier: 4, active: true, usage: { percent: 72, isNegative: false, timeUntilNextPercent: 1500 } }));
      await refreshPromise;
    });
    await waitFor(() => {
      expect(hook.result.current.usage?.percent).toBe(72);
      expect(hook.result.current.loading).toBe(false);
    });
    hook.unmount();
  });

  it('切换 Key 后订阅请求失败会暴露错误，重试成功后恢复当前 Key 额度', async () => {
    const keyA = 'pst-usage-key-a';
    const keyB = 'pst-usage-key-b';
    sessionStorage.setItem('nai_api_key', keyA);
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(responseFor({ tier: 4, active: true, usage: { percent: 64, isNegative: false, timeUntilNextPercent: 1500 } }))
      .mockResolvedValueOnce(errorResponse('temporary subscription failure'))
      .mockResolvedValueOnce(responseFor({ tier: 4, active: true, usage: { percent: 37, isNegative: false, timeUntilNextPercent: 1500 } }));
    vi.stubGlobal('fetch', fetchMock);

    const hook = renderHook(() => useNovelaiUsage());
    await waitFor(() => expect(hook.result.current.usage?.percent).toBe(64));

    await act(async () => {
      sessionStorage.setItem('nai_api_key', keyB);
      window.dispatchEvent(new CustomEvent('nai-api-key-changed', { detail: keyB }));
    });
    await waitFor(() => {
      expect(hook.result.current.loading).toBe(false);
      expect(hook.result.current.usage).toBeUndefined();
      expect(hook.result.current.error).toContain('temporary subscription failure');
    });

    await act(async () => { await hook.result.current.refresh(); });
    await waitFor(() => {
      expect(hook.result.current.usage?.percent).toBe(37);
      expect(hook.result.current.error).toBeNull();
    });
    hook.unmount();
  });

  it('请求成功但没有 usage 时识别为非 Opus，而不是同步失败', async () => {
    sessionStorage.setItem('nai_api_key', 'pst-tablet-key');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(responseFor({ tier: 2, active: true })));

    const hook = renderHook(() => useNovelaiUsage());
    await waitFor(() => expect(hook.result.current.loading).toBe(false));
    expect(hook.result.current.info?.tier).toBe(2);
    expect(hook.result.current.usage).toBeUndefined();
    expect(hook.result.current.error).toBeNull();
    hook.unmount();
  });

  it('页面隐藏时暂停轮询，恢复可见后立即刷新一次', async () => {
    const apiKey = 'pst-visibility-key';
    sessionStorage.setItem('nai_api_key', apiKey);
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(responseFor({ tier: 4, active: true, usage: { percent: 64, isNegative: false, timeUntilNextPercent: 1500 } }))
      .mockResolvedValue(responseFor({ tier: 4, active: true, usage: { percent: 60, isNegative: false, timeUntilNextPercent: 1500 } }));
    vi.stubGlobal('fetch', fetchMock);
    // jsdom 默认可见
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });

    const hook = renderHook(() => useNovelaiUsage());
    await waitFor(() => expect(hook.result.current.usage?.percent).toBe(64));
    const callsAfterMount = fetchMock.mock.calls.length;

    // 切后台：暂停轮询，此后不产生新请求
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));

    // 切回可见：立即刷新一次（interval 是否重启由驱动保证，这里验证立即刷新）
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
    await waitFor(() => expect(fetchMock.mock.calls.length).toBe(callsAfterMount + 1));
    await waitFor(() => expect(hook.result.current.usage?.percent).toBe(60));
    hook.unmount();
  });

  it('多个实例共享同一驱动：切 Key / 刷新事件只产生一份订阅请求', async () => {
    const apiKey = 'pst-shared-key';
    sessionStorage.setItem('nai_api_key', apiKey);
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(responseFor({ tier: 4, active: true, usage: { percent: 64, isNegative: false, timeUntilNextPercent: 1500 } }))
      .mockResolvedValue(responseFor({ tier: 4, active: true, usage: { percent: 61, isNegative: false, timeUntilNextPercent: 1500 } }));
    vi.stubGlobal('fetch', fetchMock);
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });

    const first = renderHook(() => useNovelaiUsage());
    const second = renderHook(() => useNovelaiUsage());
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1)); // 共享请求（in-flight 去重）
    await waitFor(() => {
      expect(first.result.current.usage?.percent).toBe(64);
      expect(second.result.current.usage?.percent).toBe(64);
    });

    // 生图完成事件驱动刷新：驱动广播给所有订阅实例，仍只发一份请求
    await act(async () => {
      window.dispatchEvent(new CustomEvent(NOVELAI_USAGE_REFRESH_EVENT));
    });
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(first.result.current.usage?.percent).toBe(61);
    expect(second.result.current.usage?.percent).toBe(61);
    first.unmount();
    second.unmount();
  });

  it('闲置密钥到期元数据以 SHA-256 哈希持久化且不存明文 Key，按 24h / 30m 决定是否自动重查', () => {
    const key = 'pst-expiry-test';
    const now = Date.UTC(2026, 10, 29, 12, 0, 0);
    const farExpirySec = Math.floor((now + 10 * 24 * 60 * 60 * 1000) / 1000);
    rememberNovelaiSubscriptionSnapshot(key, { tier: 3, active: true, expiresAt: farExpirySec }, now);

    const rawStorage = localStorage.getItem('nai_subscription_expiry_cache_v1') || '';
    expect(rawStorage).not.toContain(key);
    expect(readPersistedSubscriptionMeta(key)).toMatchObject({ active: true, tier: 3, expiresAt: farExpirySec, fetchedAt: now });
    expect(getCachedOrPersistedSubscriptionInfo(key)).toMatchObject({ active: true, tier: 3, expiresAt: farExpirySec });

    // 距到期 > 24h：24 小时内免自动重查，满 24 小时才重查
    expect(isIdleSubscriptionRefreshNeeded({ active: true, expiresAt: farExpirySec, fetchedAt: now }, now + IDLE_SUBSCRIPTION_ACTIVE_TTL_MS - 1000)).toBe(false);
    expect(isIdleSubscriptionRefreshNeeded({ active: true, expiresAt: farExpirySec, fetchedAt: now }, now + IDLE_SUBSCRIPTION_ACTIVE_TTL_MS)).toBe(true);

    // 24h 内临期或已过期：30 分钟内免重查，满 30 分钟自动重查
    const soonExpirySec = Math.floor((now + 6 * 60 * 60 * 1000) / 1000);
    expect(isIdleSubscriptionRefreshNeeded({ active: true, expiresAt: soonExpirySec, fetchedAt: now }, now + IDLE_SUBSCRIPTION_URGENT_TTL_MS - 1000)).toBe(false);
    expect(isIdleSubscriptionRefreshNeeded({ active: true, expiresAt: soonExpirySec, fetchedAt: now }, now + IDLE_SUBSCRIPTION_URGENT_TTL_MS)).toBe(true);
    expect(isIdleSubscriptionRefreshNeeded({ active: false, expiresAt: now - 60_000, fetchedAt: now }, now + IDLE_SUBSCRIPTION_URGENT_TTL_MS - 1000)).toBe(false);
    expect(isIdleSubscriptionRefreshNeeded({ active: false, expiresAt: now - 60_000, fetchedAt: now }, now + IDLE_SUBSCRIPTION_URGENT_TTL_MS)).toBe(true);
    expect(isIdleSubscriptionRefreshNeeded(null, now)).toBe(true);
  });
});
