import { useCallback, useEffect, useRef, useState } from 'react';
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex } from '@noble/hashes/utils.js';
import { parseErrorResponse } from './api';
import { getNaiChannelMode, resolveNaiChannelMode } from './naiChannel';
import { reconcileBillingDrift } from './naiBillingDrift';
import { getCachedNaiRuntimeConfig, isNaiRuntimeSyncUnhealthy } from './naiRuntime';

/**
 * NovelAI Opus 免费生成限额（2026-08-21 随 V5 引入）。
 *
 * 免费资格、面积、步数与受限模型来自官方 Web 应用动态同步；
 * 图生图与重绘也按实际请求尺寸判定。受限模型额度透支后按 Anlas 估算，
 * 额度随时间恢复；是否消耗共享额度与是否支付 Anlas 分别统计。
 */
export interface NovelaiUsageState {
  /** 剩余百分比（0–100）。 */
  percent: number;
  /** 是否已透支（受限模型转为 Anlas 计费，直到额度恢复为正）。 */
  isNegative: boolean;
  /** 恢复 1% 额度所需的秒数。 */
  timeUntilNextPercent: number;
  /** 成员网关分配的个人额度上限（如 4 人车为 25）；缺省按 100 计。 */
  capacity?: number;
  /** 成员网关返回的当前日恢复百分比（%/天）。 */
  refillPerDay?: number;
  /** 成员网关返回的精确预计回满剩余秒数（0 表示已满）。 */
  fullRefillSeconds?: number;
  /** 成员网关标记当前恢复受限（例如源账号余额不足或存在待抵扣透支）。 */
  refillLimited?: boolean;
}

export interface NovelaiSubscriptionInfo {
  /** 缺省为官方；成员网关的余额不是上游账号总钱包。 */
  source?: 'gateway';
  /** 成员网关自身维护独立个人钱包（如 /api/me/quota 成员账本），无需本地默认 1666 预算。 */
  gatewayManagedWallet?: boolean;
  /** 订阅等级：0 Paper / 1 Tablet / 2 Scroll / 3 Opus（兼容 1~4 序号）。 */
  tier: number;
  active: boolean;
  /** 订阅到期时间（Unix 秒级时间戳；未返回或为 0 时缺省）。 */
  expiresAt?: number;
  /** 仅 Opus 订阅会返回 usage。 */
  usage?: NovelaiUsageState;
  /** 官方 Anlas 余额快照，只作状态展示，不覆盖本地预算。 */
  trainingStepsLeft?: { fixedTrainingStepsLeft: number; purchasedTrainingSteps: number };
}

/** 侧栏额度图标临期警告窗口：订阅到期前 24 小时。 */
export const SUBSCRIPTION_EXPIRY_WARNING_MS = 24 * 60 * 60 * 1000;

export interface SubscriptionExpiryStatus {
  kind: 'none' | 'expired' | 'expiring_soon' | 'active';
  /** 到期毫秒时间戳；未提供有效到期时间时为 null。 */
  expiresAtMs: number | null;
  /** 距到期的剩余毫秒数（已过期可为 <= 0）；无到期时间时为 null。 */
  remainingMs: number | null;
}

/** 解析订阅到期时间为毫秒时间戳，兼容秒级与毫秒级输入；0 或非法值返回 null。 */
export const subscriptionExpiresAtMs = (info: Pick<NovelaiSubscriptionInfo, 'expiresAt'> | null | undefined): number | null => {
  const raw = info?.expiresAt;
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw <= 0) return null;
  return raw < 1e11 ? Math.floor(raw) * 1000 : Math.floor(raw);
};

/** 判定订阅到期状态；仅活跃订阅且剩余 ≤ 24 小时进入 expiring_soon。 */
export const subscriptionExpiryStatus = (
  info: Pick<NovelaiSubscriptionInfo, 'active' | 'expiresAt'> | null | undefined,
  now = Date.now(),
): SubscriptionExpiryStatus => {
  const expiresAtMs = subscriptionExpiresAtMs(info);
  if (expiresAtMs === null) return { kind: 'none', expiresAtMs: null, remainingMs: null };
  const remainingMs = expiresAtMs - now;
  if (info?.active === false || remainingMs <= 0) return { kind: 'expired', expiresAtMs, remainingMs };
  if (info?.active !== true) return { kind: 'none', expiresAtMs: null, remainingMs: null };
  if (remainingMs <= SUBSCRIPTION_EXPIRY_WARNING_MS) return { kind: 'expiring_soon', expiresAtMs, remainingMs };
  return { kind: 'active', expiresAtMs, remainingMs };
};

/** 格式化可读的订阅到期时间（本地时区，精确到分钟）。 */
export const formatSubscriptionExpiryDate = (expiresAtMs: number, locale: string): string =>
  new Date(expiresAtMs).toLocaleString(locale, {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });

/**
 * 订阅是否活跃。active=false 只表示订阅过期，不表示 Key 撤销；
 * Paid Anlas 可以保留，普通模式允许用户确认付费请求，由官方验证实际权限。
 * 参数接受缺省 active 的对象：运行时 API 可能不完整，未知状态不得误判。
 */
export const isNovelaiSubscriptionActive = (info: { active?: boolean } | null | undefined): boolean =>
  info?.active === true;

/** 显式收到订阅未激活（区别于 null/加载中），不能据此判定 Key 失效。 */
export const isNovelaiSubscriptionInactive = (info: { active?: boolean } | null | undefined): boolean =>
  info?.active === false;

/** 是否为活跃 Opus 订阅（唯一带免费生成额度概念、且额度有效的档位）。 */
export const isActiveOpusSubscription = (info: NovelaiSubscriptionInfo | null | undefined): boolean =>
  info?.active === true && Number(info.tier) >= 3;

// ===== 官方接口字段映射 =====

/**
 * 真实剩余百分比：透支显示 0，其余保留官方原始上限。
 *
 * NovelAI 会通过活动加成让 Opus 额度超过 100%；侧栏必须显示真实返回值，
 * 不能把 196% 截断成 100% 后同时低估剩余可生成张数。
 */
export const usageRemainingPercent = (usage: NovelaiUsageState): number => {
  const percent = Number(usage.percent);
  return usage.isNegative || !Number.isFinite(percent) ? 0 : Math.max(0, percent);
};

/** 圆环填充百分比（0–100）：成员网关返回个人分配上限时以该上限为满圈，其余按 100 计。 */
export const usageRingPercent = (usage: NovelaiUsageState): number => {
  const remaining = usageRemainingPercent(usage);
  const cap = Number(usage.capacity);
  const scale = Number.isFinite(cap) && cap > 0 ? cap : 100;
  return Math.min(100, (remaining / scale) * 100);
};

/** 剩余可生成张数 ≈ 系数 × 官方真实百分比（系数由网关自动同步）。 */
export const usageRemainingImages = (usage: NovelaiUsageState, imagesPerPercent = 17.3): number =>
  Math.round(imagesPerPercent * usageRemainingPercent(usage));

export interface UsageRefillStatus {
  kind: 'full' | 'paused_above_full' | 'recharging' | 'limited' | 'unknown';
  /** 预计回满剩余秒数（recharging 时 > 0，已满为 0，其余为 null）。 */
  secondsToFull: number | null;
  /** 每日恢复百分比（%/天，仅明确大于 0 时返回）。 */
  refillPerDay: number | null;
}

const positiveFinite = (value: unknown): number | null => {
  const num = Number(value);
  return Number.isFinite(num) && num > 0 ? num : null;
};

/**
 * 统一解析 Opus 额度的恢复状态与预计回满时间，按渠道分别处理：
 * - 拼车成员网关（/api/me/quota）：直接使用网关计算的精确 fullRefillSeconds / refillPerDay / refillLimited；
 * - 官方直连：按官方 100% 上限与 timeUntilNextPercent 线性估算，超 100% 时按官方规则暂停恢复；
 * - 普通第三方网关（无 /api/me/quota）：未知个人上限时不猜测回满时间，仅在有速率字段时返回日恢复率。
 */
export const usageRefillStatus = (usage: NovelaiUsageState, gateway = false): UsageRefillStatus => {
  const explicitRate = gateway ? positiveFinite(usage.refillPerDay) : null;
  const fallbackRate = positiveFinite(usage.timeUntilNextPercent)
    ? 86400 / Number(usage.timeUntilNextPercent)
    : null;
  const refillPerDay = explicitRate ?? fallbackRate;
  const remaining = usageRemainingPercent(usage);
  const cap = gateway && positiveFinite(usage.capacity) ? Number(usage.capacity) : 100;

  if (gateway && usage.refillLimited === true) {
    if (typeof usage.fullRefillSeconds === 'number' && Number.isFinite(usage.fullRefillSeconds) && usage.fullRefillSeconds === 0) {
      return { kind: 'full', secondsToFull: 0, refillPerDay };
    }
    return { kind: 'limited', secondsToFull: null, refillPerDay };
  }

  if (gateway && typeof usage.fullRefillSeconds === 'number' && Number.isFinite(usage.fullRefillSeconds) && usage.fullRefillSeconds >= 0) {
    if (usage.fullRefillSeconds <= 0) return { kind: 'full', secondsToFull: 0, refillPerDay };
    return { kind: 'recharging', secondsToFull: Math.ceil(usage.fullRefillSeconds), refillPerDay };
  }

  if (!gateway && !usage.isNegative && remaining > 100) {
    return { kind: 'paused_above_full', secondsToFull: 0, refillPerDay: null };
  }

  if (!usage.isNegative && remaining >= cap - 1e-6) {
    return { kind: 'full', secondsToFull: 0, refillPerDay };
  }

  if (gateway && !positiveFinite(usage.capacity)) {
    return { kind: 'unknown', secondsToFull: null, refillPerDay };
  }

  const secPerPercent = positiveFinite(usage.timeUntilNextPercent);
  if (!secPerPercent) return { kind: 'unknown', secondsToFull: null, refillPerDay };
  const deficit = Math.max(0, cap - (usage.isNegative ? 0 : remaining));
  const secondsToFull = Math.ceil(deficit * secPerPercent);
  return secondsToFull > 0
    ? { kind: 'recharging', secondsToFull, refillPerDay }
    : { kind: 'full', secondsToFull: 0, refillPerDay };
};

export const NOVELAI_USAGE_REFRESH_EVENT = 'nai-novelai-usage-refresh';
export const NOVELAI_USAGE_SNAPSHOT_EVENT = 'nai-novelai-usage-snapshot';

/**
 * 拼车共享账号：其他成员的生图也会消耗同一份额度，轮询需要比单账号更勤，
 * 生成前的关键校验则由调用方显式 await refresh() 获取最新值。
 */
const SUBSCRIPTION_REFRESH_INTERVAL = 60 * 1000;

/** 生图费用判定前，快照超过该时长即视为过期，需要重新拉取。 */
export const USAGE_SNAPSHOT_TTL = 15 * 1000;

/** 闲置密钥订阅到期缓存周期：距到期 > 24 小时按 24 小时复用，临期／过期／缺失到期日按 30 分钟复用。 */
export const IDLE_SUBSCRIPTION_ACTIVE_TTL_MS = 24 * 60 * 60 * 1000;
export const IDLE_SUBSCRIPTION_URGENT_TTL_MS = 30 * 60 * 1000;
const SUBSCRIPTION_EXPIRY_CACHE_KEY = 'nai_subscription_expiry_cache_v1';
const SUBSCRIPTION_EXPIRY_CACHE_MAX_ENTRIES = 64;

export interface PersistedSubscriptionMeta {
  active: boolean;
  tier: number;
  expiresAt?: number;
  source?: 'gateway';
  fetchedAt: number;
}

const hashSubscriptionKey = (apiKey: string): string =>
  bytesToHex(sha256(new TextEncoder().encode(apiKey.trim()))).slice(0, 32);

const readPersistedSubscriptionStore = (): Record<string, PersistedSubscriptionMeta> => {
  if (typeof localStorage === 'undefined') return {};
  try {
    const raw = JSON.parse(localStorage.getItem(SUBSCRIPTION_EXPIRY_CACHE_KEY) || 'null');
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
    return raw as Record<string, PersistedSubscriptionMeta>;
  } catch {
    return {};
  }
};

const persistSubscriptionMeta = (apiKey: string, info: Pick<NovelaiSubscriptionInfo, 'active' | 'tier' | 'expiresAt' | 'source'>, fetchedAt: number) => {
  const normalized = apiKey.trim();
  if (!normalized || typeof localStorage === 'undefined') return;
  try {
    const store = readPersistedSubscriptionStore();
    const keyHash = hashSubscriptionKey(normalized);
    store[keyHash] = {
      active: Boolean(info.active),
      tier: Number(info.tier) || 0,
      ...(typeof info.expiresAt === 'number' && Number.isFinite(info.expiresAt) && info.expiresAt > 0 ? { expiresAt: info.expiresAt } : {}),
      ...(info.source === 'gateway' ? { source: 'gateway' } : {}),
      fetchedAt,
    };
    const entries = Object.entries(store);
    if (entries.length > SUBSCRIPTION_EXPIRY_CACHE_MAX_ENTRIES) {
      entries.sort((a, b) => (b[1]?.fetchedAt || 0) - (a[1]?.fetchedAt || 0));
      const trimmed = Object.fromEntries(entries.slice(0, SUBSCRIPTION_EXPIRY_CACHE_MAX_ENTRIES));
      localStorage.setItem(SUBSCRIPTION_EXPIRY_CACHE_KEY, JSON.stringify(trimmed));
      return;
    }
    localStorage.setItem(SUBSCRIPTION_EXPIRY_CACHE_KEY, JSON.stringify(store));
  } catch {
    // 存储配额不足或禁用时不阻断正常订阅刷新。
  }
};

/** 读取某把密钥持久化在本端的订阅到期元数据（以哈希索引，不存明文密钥）。 */
export const readPersistedSubscriptionMeta = (apiKey: string): PersistedSubscriptionMeta | null => {
  const normalized = apiKey.trim();
  if (!normalized) return null;
  const record = readPersistedSubscriptionStore()[hashSubscriptionKey(normalized)];
  if (!record || typeof record !== 'object' || typeof record.active !== 'boolean' || !Number.isFinite(record.fetchedAt)) {
    return null;
  }
  return record;
};

/** 判断闲置密钥的到期缓存是否需要自动重查：距到期 > 24h 为 24 小时，其余（临期／已过期／无到期日）为 30 分钟。 */
export const isIdleSubscriptionRefreshNeeded = (
  meta: Pick<PersistedSubscriptionMeta, 'active' | 'expiresAt' | 'fetchedAt'> | null | undefined,
  now = Date.now(),
): boolean => {
  if (!meta || !Number.isFinite(meta.fetchedAt)) return true;
  const status = subscriptionExpiryStatus(meta, now);
  const ttl = status.kind === 'active' ? IDLE_SUBSCRIPTION_ACTIVE_TTL_MS : IDLE_SUBSCRIPTION_URGENT_TTL_MS;
  return now - meta.fetchedAt >= ttl;
};

/** 同一把 Key 的并发刷新共用一个请求，避免切换事件与多个组件重复打到订阅接口。 */
const inFlightUsageRequests = new Map<string, Promise<NovelaiSubscriptionInfo>>();
const usageSnapshotCache = new Map<string, { info: NovelaiSubscriptionInfo; fetchedAt: number }>();

/** 读取当前 Key 最近一次拉取到的订阅快照，供本地预算等模块感知网关托管钱包。 */
export const getCachedNovelaiSubscription = (apiKey: string): NovelaiSubscriptionInfo | null =>
  usageSnapshotCache.get(apiKey.trim())?.info || null;

/** 优先读取内存完整快照，刷新页面后平滑回退本端持久化的订阅到期元数据。 */
export const getCachedOrPersistedSubscriptionInfo = (apiKey: string): NovelaiSubscriptionInfo | null => {
  const cached = getCachedNovelaiSubscription(apiKey);
  if (cached) return cached;
  const persisted = readPersistedSubscriptionMeta(apiKey);
  if (!persisted) return null;
  return {
    active: persisted.active,
    tier: persisted.tier,
    ...(persisted.expiresAt !== undefined ? { expiresAt: persisted.expiresAt } : {}),
    ...(persisted.source ? { source: persisted.source } : {}),
  };
};

/** 读取包含同步时间的订阅快照，供 Key 池复用缓存。 */
export const getCachedNovelaiSubscriptionSnapshot = (apiKey: string): { info: NovelaiSubscriptionInfo; fetchedAt: number } | null =>
  usageSnapshotCache.get(apiKey.trim()) || null;

/** 写入并广播某个 Key 的订阅快照，使 Key 池轮询与界面共用同一份缓存。 */
export const rememberNovelaiSubscriptionSnapshot = (apiKey: string, info: NovelaiSubscriptionInfo, fetchedAt = Date.now()) => {
  const normalized = apiKey.trim();
  if (!normalized) return;
  usageSnapshotCache.set(normalized, { info, fetchedAt });
  persistSubscriptionMeta(normalized, info, fetchedAt);
  reconcileBillingDrift(normalized, info, { runtimeUnhealthy: isNaiRuntimeSyncUnhealthy(getCachedNaiRuntimeConfig()) });
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(NOVELAI_USAGE_SNAPSHOT_EVENT, { detail: { apiKey: normalized, info } }));
  }
};

/**
 * 模块级共享订阅驱动：多个 keep-alive 页面各自 useNovelaiUsage 时只维护
 * 一个 interval 与一份事件监听（引用计数：首个订阅启动、末个卸载停止），
 * 并遵循 document.hidden：页面隐藏暂停轮询，恢复可见立即刷新一次再重启。
 */
type UsageSubscriber = { poll: () => void };
const usageSubscribers = new Set<UsageSubscriber>();
let usageDriverAttached = false;
let usagePollTimer: number | null = null;

const usagePollAll = () => {
  usageSubscribers.forEach(subscriber => subscriber.poll());
};

const onUsageVisibilityChange = () => {
  if (document.visibilityState === 'hidden') {
    // 页面隐藏（切后台）：暂停轮询，节省请求；事件驱动的刷新不受影响
    if (usagePollTimer !== null) {
      window.clearInterval(usagePollTimer);
      usagePollTimer = null;
    }
  } else {
    // 恢复可见：立即刷新一次并重启轮询
    usagePollAll();
    startUsagePollTimer();
  }
};

const startUsagePollTimer = () => {
  if (usagePollTimer !== null) return;
  usagePollTimer = window.setInterval(usagePollAll, SUBSCRIPTION_REFRESH_INTERVAL);
};

const startUsageDriver = () => {
  if (usageDriverAttached) return;
  usageDriverAttached = true;
  window.addEventListener(NOVELAI_USAGE_REFRESH_EVENT, usagePollAll);
  window.addEventListener('nai-api-key-changed', usagePollAll);
  window.addEventListener('focus', usagePollAll);
  document.addEventListener('visibilitychange', onUsageVisibilityChange);
  // 后台标签页打开时不空转轮询，等恢复可见再刷新
  if (document.visibilityState === 'hidden') return;
  startUsagePollTimer();
};

const stopUsageDriver = () => {
  if (!usageDriverAttached) return;
  usageDriverAttached = false;
  window.removeEventListener(NOVELAI_USAGE_REFRESH_EVENT, usagePollAll);
  window.removeEventListener('nai-api-key-changed', usagePollAll);
  window.removeEventListener('focus', usagePollAll);
  document.removeEventListener('visibilitychange', onUsageVisibilityChange);
  if (usagePollTimer !== null) {
    window.clearInterval(usagePollTimer);
    usagePollTimer = null;
  }
};

export const requestNovelaiSubscription = (apiKey: string): Promise<NovelaiSubscriptionInfo> => {
  const existing = inFlightUsageRequests.get(apiKey);
  if (existing) return existing;

  const request = fetch(`/api/novelai-subscription?_t=${Date.now()}`, {
    cache: 'no-store',
    headers: { 'Authorization': `Bearer ${apiKey}` },
  }).then(async response => {
    if (!response.ok) throw await parseErrorResponse(response);
    return await response.json() as NovelaiSubscriptionInfo;
  });
  inFlightUsageRequests.set(apiKey, request);
  request.then(
    () => { if (inFlightUsageRequests.get(apiKey) === request) inFlightUsageRequests.delete(apiKey); },
    () => { if (inFlightUsageRequests.get(apiKey) === request) inFlightUsageRequests.delete(apiKey); },
  );
  return request;
};

/** 生图完成后（以及定期）刷新 NovelAI 订阅限额状态；支持可选 overrideKey 独立追踪某把密钥。 */
export const useNovelaiUsage = (overrideKey?: string, options?: { perUse?: boolean }) => {
  const explicitKey = typeof overrideKey === 'string' ? overrideKey.trim() : '';
  const explicitPerUse = options?.perUse === true;
  const resolveKey = useCallback(
    () => explicitKey || (sessionStorage.getItem('nai_api_key') || localStorage.getItem('nai_api_key') || '').trim(),
    [explicitKey],
  );
  const initialKey = resolveKey();
  const initialSnapshot = explicitPerUse ? undefined : usageSnapshotCache.get(initialKey);
  const [info, setInfo] = useState<NovelaiSubscriptionInfo | null>(initialSnapshot?.info || null);
  const [fetchedAt, setFetchedAt] = useState(initialSnapshot?.fetchedAt || 0);
  const [loading, setLoading] = useState(!explicitPerUse && Boolean(initialKey) && !initialSnapshot);
  const [error, setError] = useState<string | null>(null);
  // 展示与生成前校验必须从同一份缓存初始化，否则有效期内会显示额度却返回 null。
  const infoRef = useRef<NovelaiSubscriptionInfo | null>(initialSnapshot?.info || null);
  const fetchedAtRef = useRef(initialSnapshot?.fetchedAt || 0);
  const activeKeyRef = useRef(initialSnapshot ? initialKey : '');

  const refresh = useCallback(async (): Promise<NovelaiSubscriptionInfo | null> => {
    // 与 GlobalSettings 相同的读取顺序，保证设置里改 Key 或本页切 Key 后下一次刷新即生效。
    const apiKey = resolveKey();
    if (activeKeyRef.current !== apiKey) {
      activeKeyRef.current = apiKey;
      const cached = !explicitPerUse && apiKey ? usageSnapshotCache.get(apiKey) : undefined;
      infoRef.current = cached?.info || null;
      fetchedAtRef.current = cached?.fetchedAt || 0;
      setInfo(cached?.info || null);
      setFetchedAt(cached?.fetchedAt || 0);
      setError(null);
    }
    if (!apiKey) {
      infoRef.current = null;
      fetchedAtRef.current = 0;
      setInfo(null);
      setFetchedAt(0);
      setError(null);
      setLoading(false);
      return null;
    }
    // 按次渠道不提供官方订阅/点数数据：不请求、不重试，界面也不显示额度行。
    const isPerUse = explicitKey ? explicitPerUse : (getNaiChannelMode() === 'per-use' || (await resolveNaiChannelMode()) === 'per-use');
    if (isPerUse) {
      infoRef.current = null;
      fetchedAtRef.current = 0;
      setInfo(null);
      setFetchedAt(0);
      setError(null);
      setLoading(false);
      return null;
    }
    setError(null);
    setLoading(true);
    try {
      const next = await requestNovelaiSubscription(apiKey);
      // Key 在请求期间切换时，丢弃旧账号的响应，避免额度短暂串到新账号。
      if (activeKeyRef.current !== apiKey) return null;
      infoRef.current = next;
      fetchedAtRef.current = Date.now();
      usageSnapshotCache.set(apiKey, { info: next, fetchedAt: fetchedAtRef.current });
      persistSubscriptionMeta(apiKey, next, fetchedAtRef.current);
      reconcileBillingDrift(apiKey, next, { runtimeUnhealthy: isNaiRuntimeSyncUnhealthy(getCachedNaiRuntimeConfig()) });
      window.dispatchEvent(new CustomEvent(NOVELAI_USAGE_SNAPSHOT_EVENT, { detail: { apiKey, info: next } }));
      setInfo(next);
      setFetchedAt(fetchedAtRef.current);
      setError(null);
      return next;
    } catch (requestError) {
      // 同一 Key 的旧快照仍保留，但必须显式暴露失败状态；切 Key 后没有旧快照时，
      // 侧栏也应显示红色错误行，而不是把 Opus 限额整行静默隐藏。
      if (activeKeyRef.current === apiKey) {
        const message = requestError instanceof Error ? requestError.message.trim() : '';
        setError(message.slice(0, 300) || 'NovelAI 订阅信息请求失败');
      }
      return activeKeyRef.current === apiKey ? infoRef.current : null;
    } finally {
      if (activeKeyRef.current === apiKey) setLoading(false);
    }
  }, [resolveKey, explicitKey, explicitPerUse]);

  /** 快照仍在有效期内时直接复用，避免生成前无谓等待。 */
  const refreshIfStale = useCallback(async (): Promise<NovelaiSubscriptionInfo | null> => {
    const apiKey = resolveKey();
    if (apiKey === activeKeyRef.current && infoRef.current && Date.now() - fetchedAtRef.current < USAGE_SNAPSHOT_TTL) return infoRef.current;
    return refresh();
  }, [refresh, resolveKey]);

  useEffect(() => {
    void refreshIfStale();
    // 订阅共享驱动：interval、visibilitychange 与全局事件只由驱动维护一份；
    // 驱动 tick 时唤醒各实例刷新（实例各自持有自己的 state/key refs）
    const subscriber: UsageSubscriber = { poll: () => void refresh() };
    usageSubscribers.add(subscriber);
    startUsageDriver();
    return () => {
      usageSubscribers.delete(subscriber);
      if (usageSubscribers.size === 0) stopUsageDriver();
    };
  }, [refreshIfStale]);

  return { info, usage: info?.usage, loading, error, fetchedAt, refresh, refreshIfStale };
};
