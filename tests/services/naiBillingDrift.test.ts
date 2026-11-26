import { beforeEach, describe, expect, it } from 'vitest';
import type { NovelaiSubscriptionInfo } from '../../services/naiUsage';
import {
  reconcileBillingDrift,
  recordEstimatedGenerationSpend,
  resetBillingDriftState,
} from '../../services/naiBillingDrift';

const makeSub = (fixed: number, purchased = 0, extra: Partial<NovelaiSubscriptionInfo> = {}): NovelaiSubscriptionInfo => ({
  tier: 3,
  active: true,
  trainingStepsLeft: { fixedTrainingStepsLeft: fixed, purchasedTrainingSteps: purchased },
  ...extra,
});

describe('naiBillingDrift 真实余额偏差检测', () => {
  beforeEach(() => {
    resetBillingDriftState();
  });

  it('真实扣费与估算一致时不提示，并清空连续偏差计数', () => {
    const key = 'test-key-match';
    // 先来一次单次偏差（如拼车他人扣费），不提示
    recordEstimatedGenerationSpend(key, 0, makeSub(1000), 1000);
    expect(reconcileBillingDrift(key, makeSub(980), { now: 2000 })).toBeNull();
    // 下一张扣费恢复一致，重置计数
    recordEstimatedGenerationSpend(key, 20, makeSub(980), 3000);
    expect(reconcileBillingDrift(key, makeSub(960), { now: 4000 })).toBeNull();
    // 再次单次偏差仍不会误报
    recordEstimatedGenerationSpend(key, 0, makeSub(960), 5000);
    expect(reconcileBillingDrift(key, makeSub(940), { now: 6000 })).toBeNull();
  });

  it('连续两次扣费与估算不一致时发出轻量提示，且 24 小时内不重复打扰', () => {
    const key = 'test-key-drift';
    recordEstimatedGenerationSpend(key, 20, makeSub(1000), 1000);
    expect(reconcileBillingDrift(key, makeSub(970), { now: 2000 })).toBeNull();

    recordEstimatedGenerationSpend(key, 20, makeSub(970), 3000);
    const notice = reconcileBillingDrift(key, makeSub(940), { now: 4000 });
    expect(notice).toMatchObject({ estimated: 20, actual: 30 });
    expect(notice?.message).toContain('30');
    expect(notice?.message).toContain('20');

    // 冷却期内即使再次不一致也不重复弹窗
    recordEstimatedGenerationSpend(key, 20, makeSub(940), 5000);
    expect(reconcileBillingDrift(key, makeSub(910), { now: 6000 })).toBeNull();

    // 超过 24 小时后允许再次提示
    const nextDay = 4000 + 24 * 60 * 60 * 1000 + 1000;
    recordEstimatedGenerationSpend(key, 20, makeSub(910), nextDay);
    const second = reconcileBillingDrift(key, makeSub(880), { now: nextDay + 1000 });
    expect(second).toMatchObject({ estimated: 20, actual: 30 });
  });

  it('规则快照降级期间若预期免费却实际扣费，立即提示一次', () => {
    const key = 'test-key-fallback-charge';
    recordEstimatedGenerationSpend(key, 0, makeSub(500), 1000);
    const notice = reconcileBillingDrift(key, makeSub(470), { runtimeUnhealthy: true, now: 2000 });
    expect(notice).toMatchObject({ estimated: 0, actual: 30 });
  });

  it('多张连续出图尚未刷新余额时合并估算，余额上涨（充值/续费）与网关托管钱包直接跳过', () => {
    const key = 'test-key-multi';
    recordEstimatedGenerationSpend(key, 15, makeSub(1000), 1000);
    recordEstimatedGenerationSpend(key, 15, makeSub(1000), 2000);
    // 合并后估算 30，实际扣 30 -> 完全一致
    expect(reconcileBillingDrift(key, makeSub(970), { now: 3000 })).toBeNull();

    // 余额上涨（充值或续费）直接忽略
    recordEstimatedGenerationSpend(key, 15, makeSub(970), 4000);
    expect(reconcileBillingDrift(key, makeSub(10000), { runtimeUnhealthy: true, now: 5000 })).toBeNull();

    // 网关托管钱包不参与官方扣费偏差检测
    const gwKey = 'test-key-gateway';
    recordEstimatedGenerationSpend(gwKey, 0, makeSub(500, 0, { source: 'gateway' }), 1000);
    expect(reconcileBillingDrift(gwKey, makeSub(400, 0, { source: 'gateway' }), { runtimeUnhealthy: true, now: 2000 })).toBeNull();
  });
});
