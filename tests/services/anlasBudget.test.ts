// @vitest-environment jsdom
import { createHash } from 'node:crypto';
import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { afterEach, beforeEach, vi } from 'vitest';
import { ANLAS_BUDGET_CHANGED_EVENT, applyEstimatorRuntime, estimateImageEditCost, estimateV45GenerationCost, formatGenerationCostLabel, gatewayManagedAnlasBalance, hashNaiApiKey, isOpusUsageLimitedModel, usageForCostEstimate, useAnlasBudget } from '../../services/anlasBudget';
import { resolveNaiChannelMode } from '../../services/naiChannel';
import { naiKeyVault } from '../../services/naiKeyVault';
import { DEFAULT_NAI_RUNTIME } from '../../services/naiRuntime';
import { isActiveOpusSubscription, NOVELAI_USAGE_REFRESH_EVENT, NOVELAI_USAGE_SNAPSHOT_EVENT } from '../../services/naiUsage';

const responseFor = (payload: unknown) => ({
  ok: true,
  json: async () => payload,
  text: async () => '',
}) as Response;

describe('useAnlasBudget', () => {
  beforeEach(() => {
    sessionStorage.clear();
    localStorage.clear();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('切换 Key 后忽略迟到的旧预算事件，并刷新当前 Key 的个人统计', async () => {
    const keyA = 'pst-budget-event-a';
    const keyB = 'pst-budget-event-b';
    const keyHashA = await hashNaiApiKey(keyA);
    const keyHashB = await hashNaiApiKey(keyB);
    let currentBPersonal = false;
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const keyHash = new URL(String(input), 'http://local.test').searchParams.get('keyHash');
      if (keyHash === keyHashA) return responseFor({ remaining: 1400, personal: { [keyHashA]: { anlasSpent: 4, opusImages: 1 } } });
      if (keyHash === keyHashB) return responseFor({
        remaining: currentBPersonal ? 799 : 800,
        personal: currentBPersonal ? { [keyHashB]: { anlasSpent: 0, opusImages: 1 } } : {},
      });
      return responseFor({ remaining: 1666, personal: {} });
    }));

    sessionStorage.setItem('nai_api_key', keyA);
    const hook = renderHook(() => useAnlasBudget());
    await waitFor(() => expect(hook.result.current.remaining).toBe(1400));

    await act(async () => {
      sessionStorage.setItem('nai_api_key', keyB);
      window.dispatchEvent(new CustomEvent('nai-api-key-changed', { detail: keyB }));
    });
    await waitFor(() => expect(hook.result.current.remaining).toBe(800));

    await act(async () => {
      window.dispatchEvent(new CustomEvent(ANLAS_BUDGET_CHANGED_EVENT, {
        detail: { remaining: 123, keyHash: keyHashA, refreshPersonal: true },
      }));
      await new Promise(resolve => setTimeout(resolve, 20));
    });
    expect(hook.result.current.remaining).toBe(800);
    expect(hook.result.current.personal).toBeNull();

    currentBPersonal = true;
    await act(async () => {
      window.dispatchEvent(new CustomEvent(NOVELAI_USAGE_REFRESH_EVENT));
    });
    await waitFor(() => {
      expect(hook.result.current.remaining).toBe(799);
      expect(hook.result.current.personal?.opusImages).toBe(1);
    });
    hook.unmount();
  });

  it('生图或编码结算完成后按同一刷新事件重读剩余预算', async () => {
    const key = 'pst-budget-spend';
    let remaining = 2749;
    vi.stubGlobal('fetch', vi.fn(async () => responseFor({ remaining, personal: {} })));
    sessionStorage.setItem('nai_api_key', key);
    const hook = renderHook(() => useAnlasBudget());
    await waitFor(() => expect(hook.result.current.remaining).toBe(2749));
    // 后端在结算时已把 5 Anlas 从剩余预算里扣掉，界面必须重读而不是停在生成前的值。
    remaining = 2744;
    await act(async () => { window.dispatchEvent(new CustomEvent(NOVELAI_USAGE_REFRESH_EVENT)); });
    await waitFor(() => expect(hook.result.current.remaining).toBe(2744));
    hook.unmount();
  });

  it('同一 Key 的权威结算预算不被紧随的旧余额刷新覆盖', async () => {
    const key = 'pst-budget-same-key';
    const keyHash = await hashNaiApiKey(key);
    const fetchBudget = vi.fn(async () => responseFor({ remaining: 800, personal: {} }));
    vi.stubGlobal('fetch', fetchBudget);
    sessionStorage.setItem('nai_api_key', key);
    const hook = renderHook(() => useAnlasBudget());
    await waitFor(() => expect(hook.result.current.remaining).toBe(800));
    const initialRequests = fetchBudget.mock.calls.length;
    await act(async () => {
      window.dispatchEvent(new CustomEvent(ANLAS_BUDGET_CHANGED_EVENT, { detail: { remaining: 795, keyHash } }));
      window.dispatchEvent(new CustomEvent(NOVELAI_USAGE_REFRESH_EVENT));
    });
    expect(hook.result.current.remaining).toBe(795);
    expect(fetchBudget).toHaveBeenCalledTimes(initialRequests);
    hook.unmount();
  });

  it('成员网关托管独立钱包时直接使用网关点数并标记 managedByGateway，切回普通 Key 恢复本地预算', async () => {
    const memberKey = 'STA1N-managed-wallet';
    const officialKey = 'pst-official-wallet';
    vi.stubGlobal('fetch', vi.fn(async () => responseFor({ remaining: 1666, personal: {} })));
    sessionStorage.setItem('nai_api_key', memberKey);
    const hook = renderHook(() => useAnlasBudget());
    await waitFor(() => expect(hook.result.current.remaining).toBe(1666));
    expect(hook.result.current.managedByGateway).toBe(false);

    expect(gatewayManagedAnlasBalance({ source: 'gateway', gatewayManagedWallet: true, active: true, tier: 3, trainingStepsLeft: { fixedTrainingStepsLeft: 2400, purchasedTrainingSteps: 100 } })).toBe(2500);
    expect(gatewayManagedAnlasBalance({ source: 'gateway', active: true, tier: 3, trainingStepsLeft: { fixedTrainingStepsLeft: 2400, purchasedTrainingSteps: 100 } })).toBeNull();
    expect(gatewayManagedAnlasBalance({ gatewayManagedWallet: true, active: true, tier: 3, trainingStepsLeft: { fixedTrainingStepsLeft: 2400, purchasedTrainingSteps: 100 } })).toBeNull();

    await act(async () => {
      window.dispatchEvent(new CustomEvent(NOVELAI_USAGE_SNAPSHOT_EVENT, {
        detail: { apiKey: memberKey, info: { source: 'gateway', gatewayManagedWallet: true, active: true, tier: 3, trainingStepsLeft: { fixedTrainingStepsLeft: 2400, purchasedTrainingSteps: 100 } } },
      }));
    });
    expect(hook.result.current.remaining).toBe(2500);
    expect(hook.result.current.managedByGateway).toBe(true);

    await act(async () => {
      sessionStorage.setItem('nai_api_key', officialKey);
      window.dispatchEvent(new CustomEvent('nai-api-key-changed', { detail: officialKey }));
    });
    await waitFor(() => expect(hook.result.current.managedByGateway).toBe(false));
    expect(hook.result.current.remaining).toBe(1666);
    hook.unmount();
  });
});

describe('hashNaiApiKey', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('与网关 createHash(sha256) 口径一致，且不依赖 crypto.subtle', async () => {
    const key = 'pst-lan-http-key';
    vi.stubGlobal('crypto', { getRandomValues: globalThis.crypto?.getRandomValues?.bind(globalThis.crypto) });
    expect(await hashNaiApiKey(key)).toBe(createHash('sha256').update(key).digest('hex'));
    expect(await hashNaiApiKey(` ${key} `)).toBe(createHash('sha256').update(key).digest('hex'));
    expect(await hashNaiApiKey('')).toBe('');
  });
});

describe('formatGenerationCostLabel', () => {
  it('过期订阅即使保留 Opus 档位也按付费估算，文生图与 Focused 均不显示免费', () => {
    const expired = { active: false, tier: 3 };
    const opus = isActiveOpusSubscription(expired);
    for (const model of ['nai-diffusion-5-full', 'nai-diffusion-4-5-full', 'nai-diffusion-4-full']) {
      const params = { model, width: 832, height: 1216, steps: 28, scale: 5, sampler: 'k_euler_ancestral' };
      const cost = estimateV45GenerationCost(params, opus, false);
      const expected = /^nai-diffusion-5-/.test(model) ? 30 : 20;
      expect(cost).toBe(expected);
      expect(formatGenerationCostLabel(cost, model)).toBe(`${expected} Anlas`);
      const editCost = estimateImageEditCost(params, 'inpaint', 1, true, opus ? expired.tier : 0, false);
      expect(editCost).toBe(expected);
      expect(formatGenerationCostLabel(editCost, model)).toBe(`${expected} Anlas`);
    }
  });
  it('V5 免费档提示会消耗 Opus 额度而不是免费', () => {
    expect(formatGenerationCostLabel(0, 'nai-diffusion-5-full')).toBe('消耗 Opus 额度');
    expect(formatGenerationCostLabel(0, 'nai-diffusion-5-curated')).toBe('消耗 Opus 额度');
  });

  it('V4.5 免费档仍显示免费，超出免费档显示 Anlas 点数', () => {
    expect(formatGenerationCostLabel(0, 'nai-diffusion-4-5-full')).toBe('免费');
    expect(formatGenerationCostLabel(2, 'nai-diffusion-5-full')).toBe('2 Anlas');
  });

  it.each(['nai-diffusion-5-full', 'nai-diffusion-5-curated', 'nai-diffusion-4-5-full', 'nai-diffusion-4-full'])('%s 四模式的零 Anlas 提示同源，受限模型明确消耗 Opus', model => {
    const params = { model, width: 832, height: 1216, steps: 28, scale: 5, sampler: 'k_euler_ancestral' };
    const label = model.startsWith('nai-diffusion-5-') ? '消耗 Opus 额度' : '免费';
    expect(formatGenerationCostLabel(estimateV45GenerationCost(params, true, false), model)).toBe(label);
    for (const operation of ['image-to-image', 'inpaint', 'outpaint'] as const) {
      expect(formatGenerationCostLabel(estimateImageEditCost(params, operation, 1, false, 3, false), model)).toBe(label);
    }
    expect(formatGenerationCostLabel(estimateImageEditCost(params, 'inpaint', 1, true, 3, false), model)).toBe(label);
  });

  it('单页显式覆盖按次或非按次密钥时，费用提示优先遵循本页 perUse 状态', async () => {
    const perUseKey = 'test-per-use-key';
    const officialKey = 'test-official-key';
    const listSpy = vi.spyOn(naiKeyVault, 'list').mockResolvedValue([
      { id: 'k-per-use', name: 'RBQ站', key: perUseKey, gatewayUrl: 'https://relay.example.com', billingMode: 'per-use', createdAt: 1 },
      { id: 'k-official', name: '官方车', key: officialKey, createdAt: 2 },
    ]);
    try {
      sessionStorage.setItem('nai_api_key', officialKey);
      await resolveNaiChannelMode();
      // 全局为官方渠道，本页切到按次渠道：不得误显示 30 Anlas。
      expect(formatGenerationCostLabel(30, 'nai-diffusion-5-full', true)).toBe('按渠道计费');
      expect(formatGenerationCostLabel(0, 'nai-diffusion-5-full', true)).toBe('按渠道计费');

      sessionStorage.setItem('nai_api_key', perUseKey);
      await resolveNaiChannelMode();
      expect(formatGenerationCostLabel(30, 'nai-diffusion-5-full')).toBe('按渠道计费');
      // 全局为按次渠道，本页切回普通渠道：应恢复真实费用/额度提示。
      expect(formatGenerationCostLabel(30, 'nai-diffusion-5-full', false)).toBe('30 Anlas');
      expect(formatGenerationCostLabel(0, 'nai-diffusion-5-full', false)).toBe('消耗 Opus 额度');
      expect(formatGenerationCostLabel(0, 'nai-diffusion-4-5-full', false)).toBe('免费');
    } finally {
      sessionStorage.clear();
      listSpy.mockResolvedValue([]);
      await resolveNaiChannelMode();
      listSpy.mockRestore();
    }
  });
});

describe('useAnlasBudget 单页密钥覆盖', () => {
  beforeEach(() => {
    sessionStorage.clear();
    localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('本页覆盖为按次密钥时跳过预算请求，覆盖为普通密钥时按目标 Key 拉取独立预算', async () => {
    const perUseKey = 'test-tab-per-use';
    const officialKey = 'test-tab-official';
    const officialHash = await hashNaiApiKey(officialKey);
    const listSpy = vi.spyOn(naiKeyVault, 'list').mockResolvedValue([
      { id: 'k-per-use', name: '按次站', key: perUseKey, gatewayUrl: 'https://relay.example.com', billingMode: 'per-use', createdAt: 1 },
      { id: 'k-official', name: '普通站', key: officialKey, createdAt: 2 },
    ]);
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const keyHash = new URL(String(input), 'http://local.test').searchParams.get('keyHash');
      if (keyHash === officialHash) return responseFor({ remaining: 640, personal: {} });
      return responseFor({ remaining: 1666, personal: {} });
    });
    vi.stubGlobal('fetch', fetchMock);
    try {
      sessionStorage.setItem('nai_api_key', officialKey);
      await resolveNaiChannelMode();
      const perUseHook = renderHook(() => useAnlasBudget(perUseKey, { perUse: true }));
      await waitFor(() => expect(perUseHook.result.current.loading).toBe(false));
      expect(fetchMock).not.toHaveBeenCalled();
      perUseHook.unmount();

      sessionStorage.setItem('nai_api_key', perUseKey);
      await resolveNaiChannelMode();
      const officialHook = renderHook(() => useAnlasBudget(officialKey, { perUse: false }));
      await waitFor(() => expect(officialHook.result.current.remaining).toBe(640));
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(String(fetchMock.mock.calls[0]?.[0] || '')).toContain(`keyHash=${officialHash}`);
      officialHook.unmount();
    } finally {
      sessionStorage.clear();
      listSpy.mockResolvedValue([]);
      await resolveNaiChannelMode();
    }
  });
});

describe('image edit cost estimation', () => {
  const params = { model: 'nai-diffusion-5-full', width: 832, height: 1216, steps: 28, scale: 5, sampler: 'k_euler_ancestral' };

  it('Medium 步数系数在向上取整前生效，文生图与图生图／重绘共用动态规则', () => {
    const medium = { ...params, model: 'nai-diffusion-5-full-medium' };
    try {
      applyEstimatorRuntime({ ...DEFAULT_NAI_RUNTIME, // 清空新式 medium 规则，单独验证旧的步数倍率路径仍然生效。
      billing: { ...DEFAULT_NAI_RUNTIME.billing, mediumCostRules: {}, modelStepMultipliers: {
        [medium.model]: 1 / 1.06521739, [`${medium.model}-inpainting`]: 1 / 1.06521739,
      } } });
      expect(estimateV45GenerationCost(medium, false)).toBe(17);
      expect(estimateV45GenerationCost(params, false)).toBe(30);
      expect(estimateImageEditCost(medium, 'image-to-image', 0.7, false, 0, false)).toBe(12);
      expect(estimateImageEditCost(medium, 'inpaint', 0.7, false, 0, false)).toBe(12);
    } finally { applyEstimatorRuntime(DEFAULT_NAI_RUNTIME); }
  });

  it('图生图、普通重绘与扩图按实际请求尺寸享受 Opus 免费档', () => {
    expect(estimateImageEditCost(params, 'image-to-image', 1, false, 4, false)).toBe(0);
    expect(estimateImageEditCost(params, 'inpaint', 1, false, 4, false)).toBe(0);
    expect(estimateImageEditCost(params, 'outpaint', 1, false, 4, false)).toBe(0);
  });

  it('only marks focused inpainting free for a confirmed Opus account', () => {
    expect(estimateImageEditCost(params, 'inpaint', 1, true, 3, false)).toBe(0);
    expect(estimateImageEditCost(params, 'inpaint', 1, true, 4, false)).toBe(0);
    expect(estimateImageEditCost(params, 'inpaint', 1, true, 2, false)).toBeGreaterThan(0);
  });

  it('does not charge retained Vibe slots for operations that do not send Vibe', () => {
    const withFiveVibes = {
      ...params,
      vibes: {
        enabled: true,
        normalizeStrengths: true,
        slots: Array.from({ length: 5 }, (_, index) => ({ vibeId: `v${index}`, encodingId: `e${index}`, informationExtracted: 1, strength: 0.2 })),
      },
    };
    expect(estimateImageEditCost(withFiveVibes, 'image-to-image', 1, false, 4, false)
      - estimateImageEditCost(withFiveVibes, 'inpaint', 1, false, 4, false)).toBe(2);
  });

  it('treats strength 0 as a valid minimum that scales cost to near zero', () => {
    const atFull = estimateImageEditCost(params, 'image-to-image', 1, false, 0, false);
    const atZero = estimateImageEditCost(params, 'image-to-image', 0, false, 0, false);
    expect(atZero).toBeLessThan(atFull);
    expect(atZero).toBeLessThanOrEqual(2);
  });

  it('付费倍率、免费资格与参考附加费跟随动态规则，实际扩图超面积收费', () => {
    expect(estimateImageEditCost(params, 'outpaint', 1, false, 3, false, { width: 1216, height: 960 })).toBe(35);
    expect(estimateImageEditCost(params, 'inpaint', 1, false, 3, true)).toBe(30);
    const referenced = { ...params, characterReferences: { enabled: true, slots: [{ assetId: 'ref', type: 'character' as const, strength: 1, fidelity: 1 }] } };
    expect(estimateV45GenerationCost(referenced, true)).toBe(5);
    expect(estimateImageEditCost(referenced, 'image-to-image', 1, false, 3, false)).toBe(5);
    expect(estimateImageEditCost(referenced, 'inpaint', 1, false, 3, false)).toBe(0);
    const v45Costume = {
      ...params,
      model: 'nai-diffusion-4-5-full',
      characterReferences: {
        enabled: true,
        slots: [
          { assetId: 'ref-a', type: 'character' as const, strength: 1, fidelity: 1 },
          { assetId: 'ref-b', type: 'costume' as const, strength: 1, fidelity: 1 },
        ],
      },
    };
    expect(estimateV45GenerationCost(v45Costume, true)).toBe(5);
    expect(estimateV45GenerationCost({ ...v45Costume, model: 'nai-diffusion-5-full' }, true)).toBe(10);
    try {
      applyEstimatorRuntime({ ...DEFAULT_NAI_RUNTIME, billing: { ...DEFAULT_NAI_RUNTIME.billing,
        modelMultipliers: { v5: 2 }, freeImageToImage: false, characterReferenceCost: 7 } });
      expect(estimateImageEditCost(params, 'image-to-image', 1, false, 3)).toBe(40);
      expect(estimateImageEditCost(params, 'inpaint', 1, false, 3)).toBe(40);
      expect(estimateV45GenerationCost(referenced, true)).toBe(7);
      applyEstimatorRuntime({ ...DEFAULT_NAI_RUNTIME, usageLimitedModels: [] });
      expect(isOpusUsageLimitedModel(params.model)).toBe(false);
      expect(estimateV45GenerationCost(params, true, true)).toBe(0);
    } finally { applyEstimatorRuntime(DEFAULT_NAI_RUNTIME); }
  });
});

describe('Opus 额度判定（角色库/画师库批量生成预检共享逻辑）', () => {
  it('isOpusUsageLimitedModel 只标记 V5 等受限模型', () => {
    expect(isOpusUsageLimitedModel('nai-diffusion-5-full')).toBe(true);
    expect(isOpusUsageLimitedModel('nai-diffusion-5-curated')).toBe(true);
    expect(isOpusUsageLimitedModel('nai-diffusion-4-5-full')).toBe(false);
    expect(isOpusUsageLimitedModel(undefined)).toBe(false);
    expect(isOpusUsageLimitedModel('nai-diffusion-4-full')).toBe(false);
  });

  it('usageForCostEstimate 对非受限模型直接用本地快照、不触发刷新', async () => {
    const refreshIfStale = vi.fn(async () => ({ tier: 4, active: true, usage: { percent: 0, isNegative: true, timeUntilNextPercent: 30 } }));
    expect(await usageForCostEstimate({ isNegative: false, percent: 50, timeUntilNextPercent: 100 }, refreshIfStale, 'nai-diffusion-4-5-full')).toBe(false);
    expect(await usageForCostEstimate({ isNegative: true, percent: 0, timeUntilNextPercent: 30 }, refreshIfStale, 'nai-diffusion-4-5-full')).toBe(true);
    expect(refreshIfStale).not.toHaveBeenCalled();
  });

  it('usageForCostEstimate 对受限模型强制刷新真实额度后再判定', async () => {
    const refreshIfStale = vi.fn(async () => ({ tier: 4, active: true, usage: { percent: 0, isNegative: true, timeUntilNextPercent: 30 } }));
    // 本地快照非透支，但受限模型仍必须刷新：刷新结果透支 → true
    expect(await usageForCostEstimate({ isNegative: false, percent: 50, timeUntilNextPercent: 100 }, refreshIfStale, 'nai-diffusion-5-full')).toBe(true);
    expect(refreshIfStale).toHaveBeenCalledTimes(1);
  });

  it('usageForCostEstimate 刷新返回 null（请求失败）时按未透支处理', async () => {
    const refreshIfStale = vi.fn(async () => null);
    expect(await usageForCostEstimate(undefined, refreshIfStale, 'nai-diffusion-5-full')).toBe(false);
    expect(refreshIfStale).toHaveBeenCalledTimes(1);
  });

  it('免费档受限模型成本在透支前后变化，与 usageForCostEstimate 判定联动', () => {
    const freeParams = { model: 'nai-diffusion-5-full', width: 832, height: 1216, steps: 28, scale: 5, sampler: 'k_euler_ancestral' };
    // 未透支：免费档免费
    expect(estimateV45GenerationCost(freeParams, true, false)).toBe(0);
    // 透支：免费档也要扣费
    expect(estimateV45GenerationCost(freeParams, true, true)).toBeGreaterThan(0);
  });
});
