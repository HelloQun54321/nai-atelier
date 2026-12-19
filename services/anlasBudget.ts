import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils.js';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ImageEditOperation, NAIParams } from '../types';
import { api } from './api';
import { applyNaiModelSettings, DEFAULT_NAI_MODEL, getRuntimeNaiModelInfo } from './naiModels';
import { filterEffectiveCharacterReferences } from './preciseReferenceProtocol.mjs';
import { DEFAULT_NAI_RUNTIME, NaiRuntimeConfig } from './naiRuntime';
import { imageEditRequestDimensions } from './imageEdit';
import type { NovelaiSubscriptionInfo, NovelaiUsageState } from './naiUsage';
import { getCachedNovelaiSubscription, NOVELAI_USAGE_REFRESH_EVENT, NOVELAI_USAGE_SNAPSHOT_EVENT } from './naiUsage';
import { getNaiChannelMode, resolveNaiChannelMode } from './naiChannel';
import { estimateNaiBilling } from '../worker/naiBilling.mjs';

export const DEFAULT_ANLAS_BUDGET = 1666;
export const ANLAS_BUDGET_CHANGED_EVENT = 'nai-anlas-budget-changed';

/** 成员网关自身已维护独立个人钱包时，直接返回网关可用点数，不再回退默认 1666 本地预算。 */
export const gatewayManagedAnlasBalance = (info: NovelaiSubscriptionInfo | null | undefined): number | null => {
  if (info?.source !== 'gateway' || info.gatewayManagedWallet !== true) return null;
  const balance = info.trainingStepsLeft;
  if (!balance || !Number.isFinite(balance.fixedTrainingStepsLeft) || balance.fixedTrainingStepsLeft < 0
    || !Number.isFinite(balance.purchasedTrainingSteps) || balance.purchasedTrainingSteps < 0) return null;
  const total = balance.fixedTrainingStepsLeft + balance.purchasedTrainingSteps;
  return Number.isFinite(total) ? total : null;
};

export interface AnlasPersonalUsage {
  /** 本机在该账号上累计花费的 Anlas（估算口径与本地预算扣减一致）。 */
  anlasSpent: number;
  /** 本机在该账号上计入 Opus 免费额度的生成张数（受限模型 + 免费档）。 */
  opusImages: number;
  updatedAt?: number;
}

export interface AnlasBudgetState {
  remaining: number;
  updatedAt?: number;
  /** 按密钥哈希分账号的个人用量统计（仅设置页展示用）。 */
  personal?: Record<string, AnlasPersonalUsage>;
}

const clampBudget = (value: number) => Math.max(0, Math.min(1_000_000_000, Math.floor(Number(value) || 0)));

/** 按 NovelAI Key 计算与网关一致的身份指纹。 */
export const hashNaiApiKey = async (apiKey: string) => {
  const normalized = apiKey.trim();
  // 局域网 HTTP 无 crypto.subtle；与网关 createHash('sha256') 同口径。
  return normalized ? bytesToHex(sha256(utf8ToBytes(normalized))) : '';
};

// 成本估算使用的官方常量由网关自动同步（services/naiRuntime.ts），默认值兜底。
let estimatorRuntime: NaiRuntimeConfig = DEFAULT_NAI_RUNTIME;
export const applyEstimatorRuntime = (config: NaiRuntimeConfig) => { estimatorRuntime = config; };

/**
 * 该模型是否受 Opus 免费生成额度约束（V5 等高于 V4.5 的模型）。
 * 与共享计费函数同源，按网关运行时同步的受限模型清单判断。
 */
export const isOpusUsageLimitedModel = (model?: string): boolean =>
  estimatorRuntime.usageLimitedModels.includes(model || DEFAULT_NAI_MODEL);

/**
 * 生成前判定“Opus 额度是否已透支”：受限模型强制刷新真实额度后再判定，
 * 非受限模型直接复用本地快照。与 ChainEditor 私有实现同源，供角色库/画师库
 * 等批量生成入口共享，避免各处复制同一段刷新逻辑。
 */
export const usageForCostEstimate = async (
  usage: NovelaiUsageState | undefined,
  refreshIfStale: () => Promise<NovelaiSubscriptionInfo | null>,
  model?: string,
): Promise<boolean> => {
  if (!isOpusUsageLimitedModel(model)) return usage?.isNegative === true;
  const fresh = await refreshIfStale();
  return fresh?.usage?.isNegative === true;
};

/** 生成按钮的费用提示：V5 等受限模型的免费档也会消耗 Opus 额度。按次渠道不显示官方估算；可显式传入本页覆盖的 perUse 状态。 */
export const formatGenerationCostLabel = (cost: number, model?: string, perUse?: boolean): string => {
  if (perUse ?? getNaiChannelMode() === 'per-use') return '按渠道计费';
  const usesOpusAllowance = isOpusUsageLimitedModel(model);
  if (cost > 0) return `${cost} Anlas`;
  return usesOpusAllowance ? '消耗 Opus 额度' : '免费';
};

/**
 * 按官方同步规则估算，不将本地预算扣减冒充官方实际结算。
 */
export const estimateV45GenerationCost = (params: NAIParams, opus = true, opusUsageExhausted = false) => {
  params = applyNaiModelSettings(params, estimatorRuntime);
  const model = params.model || DEFAULT_NAI_MODEL;
  const referenceCount = params.characterReferences?.enabled
    ? filterEffectiveCharacterReferences(params.characterReferences.slots, getRuntimeNaiModelInfo(model, estimatorRuntime), false).length
    : 0;
  return estimateNaiBilling({
    width: params.width, height: params.height, steps: params.steps,
    vibeCount: params.vibes?.enabled ? params.vibes.slots.length : 0,
    referenceCount,
  }, model, estimatorRuntime, opus, opusUsageExhausted).cost;
};

export const estimateImageEditCost = (
  params: NAIParams,
  operation: ImageEditOperation,
  strength: number,
  focused: boolean,
  opusTier?: number,
  opusUsageExhausted = false,
  dimensions?: { width: number; height: number; focusedRect?: { x: number; y: number; width: number; height: number } | null; minimumContextArea?: number },
) => {
  params = applyNaiModelSettings(params, estimatorRuntime);
  const model = params.model || DEFAULT_NAI_MODEL;
  const sourceWidth = Math.max(1, Number(dimensions?.width ?? params.width) || 1);
  const sourceHeight = Math.max(1, Number(dimensions?.height ?? params.height) || 1);
  const requestDimensions = imageEditRequestDimensions(sourceWidth, sourceHeight, operation, focused, dimensions?.focusedRect, dimensions?.minimumContextArea);
  const referenceCount = params.characterReferences?.enabled
    ? filterEffectiveCharacterReferences(params.characterReferences.slots, getRuntimeNaiModelInfo(model, estimatorRuntime), operation !== 'image-to-image').length
    : 0;
  return estimateNaiBilling({
    ...requestDimensions, steps: params.steps, strength,
    image: true, mask: operation !== 'image-to-image',
    vibeCount: operation === 'image-to-image' && params.vibes?.enabled ? params.vibes.slots.length : 0,
    referenceCount,
  }, model, estimatorRuntime, typeof opusTier === 'number' && opusTier >= 3, opusUsageExhausted).cost;
};

const broadcastBudget = (state: AnlasBudgetState, keyHash: string) => {
  window.dispatchEvent(new CustomEvent<AnlasBudgetState & { keyHash: string }>(ANLAS_BUDGET_CHANGED_EVENT, { detail: { ...state, keyHash } }));
};

/** 当前激活密钥的哈希（与网关侧 sha256 口径一致）。 */
export const getActiveKeyHash = async () => {
  const apiKey = (sessionStorage.getItem('nai_api_key') || localStorage.getItem('nai_api_key') || '').trim();
  return hashNaiApiKey(apiKey);
};

export const anlasBudgetService = {
  get: async (keyHashOverride?: string): Promise<AnlasBudgetState> => {
    const keyHash = keyHashOverride !== undefined ? keyHashOverride : await getActiveKeyHash();
    return api.get(`/anlas-budget${keyHash ? `?keyHash=${keyHash}` : ''}`);
  },
  set: async (remaining: number): Promise<AnlasBudgetState> => {
    const requestedKeyHash = await getActiveKeyHash();
    const state = await api.put('/anlas-budget', { remaining: clampBudget(remaining), ...(requestedKeyHash ? { keyHash: requestedKeyHash } : {}) });
    if (await getActiveKeyHash() !== requestedKeyHash) return anlasBudgetService.get();
    broadcastBudget(state, requestedKeyHash);
    return state;
  },
  /** 重置当前密钥账号的个人用量统计。 */
  resetPersonal: async (keyHash: string): Promise<AnlasBudgetState> => api.delete('/anlas-budget', { keyHash }),
};

export const useAnlasBudget = (overrideKey?: string, options?: { perUse?: boolean }) => {
  const explicitKey = typeof overrideKey === 'string' ? overrideKey.trim() : '';
  const explicitPerUse = options?.perUse === true;
  const readTargetKey = useCallback(
    () => explicitKey || (sessionStorage.getItem('nai_api_key') || localStorage.getItem('nai_api_key') || '').trim(),
    [explicitKey],
  );
  const getTargetKeyHash = useCallback(() => hashNaiApiKey(readTargetKey()), [readTargetKey]);
  const [state, setState] = useState<AnlasBudgetState>({ remaining: DEFAULT_ANLAS_BUDGET });
  const [personal, setPersonal] = useState<AnlasPersonalUsage | null>(null);
  const [loading, setLoading] = useState(!explicitPerUse);
  const [managedBalance, setManagedBalance] = useState<number | null>(() =>
    explicitPerUse ? null : gatewayManagedAnlasBalance(getCachedNovelaiSubscription(readTargetKey())),
  );
  // 刚收到结算预算时，不要再被同一次消耗触发的官方余额刷新覆盖成旧值。
  const lastBudgetEventRef = useRef<{ keyHash: string; at: number } | null>(null);
  const refresh = useCallback(async () => {
    const requestedKeyHash = await getTargetKeyHash();
    // 按次渠道没有本地预算概念：不读取、不刷新，也不触发预算耗尽确认。
    const isPerUse = explicitKey ? explicitPerUse : (getNaiChannelMode() === 'per-use' || (await resolveNaiChannelMode()) === 'per-use');
    if (isPerUse) {
      setManagedBalance(null);
      setLoading(false);
      return;
    }
    try {
      const next = await anlasBudgetService.get(requestedKeyHash);
      const currentKeyHash = await getTargetKeyHash();
      if (currentKeyHash !== requestedKeyHash) return;
      setState(next);
      setPersonal(requestedKeyHash ? next.personal?.[requestedKeyHash] || null : null);
    } catch {
      // Keep the safe default visible while the local data service is starting.
    } finally {
      if (await getTargetKeyHash() === requestedKeyHash) setLoading(false);
    }
  }, [explicitKey, explicitPerUse, getTargetKeyHash]);

  useEffect(() => {
    lastBudgetEventRef.current = null;
    setState({ remaining: DEFAULT_ANLAS_BUDGET });
    setPersonal(null);
    setManagedBalance(explicitPerUse ? null : gatewayManagedAnlasBalance(getCachedNovelaiSubscription(readTargetKey())));
    setLoading(!explicitPerUse);
    void refresh();
    const update = (event: Event) => {
      const detail = (event as CustomEvent<Partial<AnlasBudgetState> & { keyHash?: string; refreshPersonal?: boolean }>).detail;
      const eventKeyHash = typeof detail?.keyHash === 'string' ? detail.keyHash : null;
      if (eventKeyHash === null) return;
      void getTargetKeyHash().then(currentKeyHash => {
        if (currentKeyHash !== eventKeyHash) return;
        const { keyHash: _keyHash, refreshPersonal: _refreshPersonal, ...stateDetail } = detail;
        if (Number.isFinite(stateDetail.remaining)) lastBudgetEventRef.current = { keyHash: eventKeyHash, at: Date.now() };
        setState(previous => ({ ...previous, ...stateDetail }));
        if (stateDetail.personal !== undefined) {
          setPersonal(eventKeyHash ? stateDetail.personal?.[eventKeyHash] || null : null);
        } else if (detail.refreshPersonal) {
          void refresh();
        }
      });
    };
    const refreshProjectChange = () => void refresh();
    const refreshKeyChange = () => {
      if (explicitKey) return;
      lastBudgetEventRef.current = null;
      setState({ remaining: DEFAULT_ANLAS_BUDGET });
      setPersonal(null);
      setManagedBalance(gatewayManagedAnlasBalance(getCachedNovelaiSubscription(readTargetKey())));
      setLoading(true);
      void refresh();
    };
    const onUsageSnapshot = (event: Event) => {
      if (explicitPerUse) return;
      const detail = (event as CustomEvent<{ apiKey?: string; info?: NovelaiSubscriptionInfo }>).detail;
      if (!detail || detail.apiKey !== readTargetKey()) return;
      setManagedBalance(gatewayManagedAnlasBalance(detail.info));
    };
    // 生图与编码结算都在后台扣减预算，完成后统一派发这个事件；
    // 不在这里重读，侧栏就会一直停在生成前的剩余预算上。
    const refreshAfterSpend = () => {
      // 同一次消耗已经带着权威预算派发过事件，官方余额查询通常更旧；立刻重读会把数字拉回去。
      void getTargetKeyHash().then(currentKeyHash => {
        const settled = lastBudgetEventRef.current;
        if (settled && settled.keyHash === currentKeyHash && Date.now() - settled.at < 1000) return;
        void refresh();
      });
    };
    window.addEventListener(ANLAS_BUDGET_CHANGED_EVENT, update);
    window.addEventListener('nai-project-data-changed', refreshProjectChange);
    window.addEventListener('nai-api-key-changed', refreshKeyChange);
    window.addEventListener(NOVELAI_USAGE_REFRESH_EVENT, refreshAfterSpend);
    window.addEventListener(NOVELAI_USAGE_SNAPSHOT_EVENT, onUsageSnapshot);
    return () => {
      window.removeEventListener(ANLAS_BUDGET_CHANGED_EVENT, update);
      window.removeEventListener('nai-project-data-changed', refreshProjectChange);
      window.removeEventListener('nai-api-key-changed', refreshKeyChange);
      window.removeEventListener(NOVELAI_USAGE_REFRESH_EVENT, refreshAfterSpend);
      window.removeEventListener(NOVELAI_USAGE_SNAPSHOT_EVENT, onUsageSnapshot);
    };
  }, [explicitKey, explicitPerUse, getTargetKeyHash, readTargetKey, refresh]);

  return { ...state, remaining: managedBalance !== null ? managedBalance : state.remaining, managedByGateway: managedBalance !== null, personal, loading, refresh };
};
