import type { NovelaiSubscriptionInfo } from './naiUsage';

export const NAI_BILLING_DRIFT_EVENT = 'nai-billing-drift';

export interface NaiBillingDriftNotice {
  estimated: number;
  actual: number;
  message: string;
  detectedAt: number;
}

interface PendingSpend {
  baselineBalance: number;
  estimatedTotal: number;
  startedAt: number;
}

interface DriftTracker {
  pending: PendingSpend | null;
  consecutiveMismatches: number;
  lastNotifiedAt: number;
}

const PENDING_TTL_MS = 30_000;
const NOTIFY_COOLDOWN_MS = 24 * 60 * 60 * 1000;

const trackers = new Map<string, DriftTracker>();

const readOfficialBalance = (info: NovelaiSubscriptionInfo | null | undefined): number | null => {
  if (!info || info.source === 'gateway') return null;
  const steps = info.trainingStepsLeft;
  if (!steps || !Number.isFinite(steps.fixedTrainingStepsLeft) || steps.fixedTrainingStepsLeft < 0
    || !Number.isFinite(steps.purchasedTrainingSteps) || steps.purchasedTrainingSteps < 0) return null;
  const total = steps.fixedTrainingStepsLeft + steps.purchasedTrainingSteps;
  return Number.isFinite(total) ? total : null;
};

const getTracker = (apiKey: string): DriftTracker => {
  let tracker = trackers.get(apiKey);
  if (!tracker) {
    tracker = { pending: null, consecutiveMismatches: 0, lastNotifiedAt: 0 };
    trackers.set(apiKey, tracker);
  }
  return tracker;
};

/**
 * 生图落盘后记录本次估算消耗与生成前余额快照，等紧随其后的官方订阅刷新回来核对真实扣费差值。
 * 多张连抽尚未完成刷新时累加估算，避免单次刷新误报偏差。
 */
export const recordEstimatedGenerationSpend = (
  apiKey: string,
  estimatedCost: number | undefined,
  currentInfo: NovelaiSubscriptionInfo | null | undefined,
  now = Date.now(),
): void => {
  const key = apiKey.trim();
  if (!key || !Number.isFinite(estimatedCost) || (estimatedCost as number) < 0) return;
  const balance = readOfficialBalance(currentInfo);
  if (balance === null) return;
  const tracker = getTracker(key);
  if (tracker.pending && now - tracker.pending.startedAt <= PENDING_TTL_MS) {
    tracker.pending.estimatedTotal += Math.floor(estimatedCost as number);
    tracker.pending.startedAt = now;
  } else {
    tracker.pending = {
      baselineBalance: balance,
      estimatedTotal: Math.floor(estimatedCost as number),
      startedAt: now,
    };
  }
};

/**
 * 收到官方最新余额快照后与待核对的估算消耗比对：
 * - 余额上涨（充值/月度续费）忽略并归零；
 * - 连续两次不一致（或规则快照失效且预期免费却真实扣费）才派发一次 24 小时冷却的轻提示，
 *   避免拼车他人同时生图引发误报，也绝不打断生图流程。
 */
export const reconcileBillingDrift = (
  apiKey: string,
  nextInfo: NovelaiSubscriptionInfo | null | undefined,
  options: { runtimeUnhealthy?: boolean; now?: number } = {},
): NaiBillingDriftNotice | null => {
  const key = apiKey.trim();
  if (!key) return null;
  const tracker = trackers.get(key);
  if (!tracker?.pending) return null;
  const now = options.now ?? Date.now();
  const pending = tracker.pending;
  tracker.pending = null;
  if (now - pending.startedAt > PENDING_TTL_MS) return null;
  const nextBalance = readOfficialBalance(nextInfo);
  if (nextBalance === null) return null;
  const actualSpent = pending.baselineBalance - nextBalance;
  if (actualSpent < 0) {
    tracker.consecutiveMismatches = 0;
    return null;
  }
  if (actualSpent === pending.estimatedTotal) {
    tracker.consecutiveMismatches = 0;
    return null;
  }
  tracker.consecutiveMismatches += 1;
  const unexpectedChargeWhileFallback = Boolean(options.runtimeUnhealthy && pending.estimatedTotal === 0 && actualSpent > 0);
  if (tracker.consecutiveMismatches < 2 && !unexpectedChargeWhileFallback) return null;
  if (tracker.lastNotifiedAt > 0 && now - tracker.lastNotifiedAt < NOTIFY_COOLDOWN_MS) return null;
  tracker.lastNotifiedAt = now;
  const notice: NaiBillingDriftNotice = {
    estimated: pending.estimatedTotal,
    actual: actualSpent,
    message: `提示：实际扣除 Anlas（${actualSpent} 点）与本地估算（${pending.estimatedTotal} 点）不一致，官方计费规则可能已调整`,
    detectedAt: now,
  };
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent<NaiBillingDriftNotice>(NAI_BILLING_DRIFT_EVENT, { detail: notice }));
  }
  return notice;
};

/** 仅供测试重置模块状态。 */
export const resetBillingDriftState = (): void => {
  trackers.clear();
};
