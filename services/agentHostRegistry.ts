import { useSyncExternalStore } from 'react';
import type { PromptAgentDraft, PromptAgentGenerationResult, PromptChain } from '../types';
import type { AgentPromptApplied, AgentPromptBeforeApply } from './promptAgent';
import type { AgentPromptChange } from './agentPromptChanges.mjs';

export interface AgentHostBinding {
  chainId: string;
  labActive: boolean;
  draft: PromptAgentDraft;
  apiKey: string;
  onRunStart: (draft: PromptAgentDraft) => void;
  onFinalDraft: (draft: PromptAgentDraft, reviewOnly?: boolean, onApplied?: AgentPromptApplied, beforeApply?: AgentPromptBeforeApply) => void | Promise<void>;
  onRequestGeneration: (draft: PromptAgentDraft, reason?: string, onApproved?: () => Promise<void>, count?: number, placement?: 'end' | 'next') => Promise<boolean | PromptAgentGenerationResult>;
  onGenerationInterrupted?: () => void;
  onPromptChange: (change: AgentPromptChange, direction: 'undo' | 'redo', beforeApply?: AgentPromptBeforeApply) => void | Promise<void>;
  tagAssistEnabled: boolean;
  splitPromptFields?: boolean;
  promptClassificationEnabled?: boolean;
  characters?: PromptChain[];
}

export interface AgentHostState {
  open: boolean;
  mounted: boolean;
  activeChainId: string | null;
  binding: AgentHostBinding | null;
  hasGlobalHost: boolean;
}

const bindings = new Map<string, AgentHostBinding>();
const listeners = new Set<() => void>();

let open = false;
let mounted = false;
let activeChainId: string | null = null;
let globalHostCount = 0;

const pickActiveChainId = (): string | null => {
  // 1. 永远优先当前屏幕前景激活（labActive === true）的编辑器，彻底杜绝读到后台保活 playground 默认草稿。
  for (const [id, item] of bindings) {
    if (item.labActive) return id;
  }
  // 2. 当前不在编辑页（如在历史/收藏/画师页）时，保留上次活跃且仍挂载的编辑器。
  if (activeChainId && bindings.has(activeChainId)) return activeChainId;
  // 3. 兜底回退到任意已挂载编辑器。
  const first = bindings.keys().next();
  return first.done ? null : first.value;
};

let snapshot: AgentHostState = {
  open: false,
  mounted: false,
  activeChainId: null,
  binding: null,
  hasGlobalHost: false,
};

const draftSignature = (binding: AgentHostBinding | null): string => {
  if (!binding) return '';
  return JSON.stringify([
    binding.chainId,
    binding.labActive,
    binding.apiKey,
    binding.tagAssistEnabled,
    binding.splitPromptFields,
    binding.promptClassificationEnabled,
    binding.characters?.length ?? 0,
    binding.draft,
  ]);
};

let lastPublishedKey = '';

const notify = (force = false) => {
  const nextActiveId = pickActiveChainId();
  activeChainId = nextActiveId;
  const nextBinding = nextActiveId ? bindings.get(nextActiveId) || null : null;
  const nextKey = `${open}|${mounted}|${globalHostCount > 0}|${nextActiveId || ''}|${draftSignature(nextBinding)}`;
  if (!force && nextKey === lastPublishedKey) {
    // 即使外观状态未变，也把最新回调引用原地刷新在 snapshot.binding 里，不触发多余重渲染。
    if (nextBinding && snapshot.binding && snapshot.activeChainId === nextActiveId) {
      snapshot.binding = nextBinding;
    }
    return;
  }
  lastPublishedKey = nextKey;
  snapshot = {
    open,
    mounted,
    activeChainId: nextActiveId,
    binding: nextBinding,
    hasGlobalHost: globalHostCount > 0,
  };
  for (const listener of listeners) listener();
};

export const upsertAgentHostBinding = (binding: AgentHostBinding) => {
  bindings.set(binding.chainId, binding);
  if (binding.labActive) activeChainId = binding.chainId;
  notify();
};

export const removeAgentHostBinding = (chainId: string) => {
  if (!bindings.delete(chainId)) return;
  if (activeChainId === chainId) activeChainId = null;
  notify(true);
};

export const openAgentHost = (preferredChainId?: string) => {
  if (preferredChainId && bindings.has(preferredChainId)) {
    activeChainId = preferredChainId;
  }
  mounted = true;
  open = true;
  notify(true);
};

export const closeAgentHost = () => {
  if (!open) return;
  open = false;
  notify(true);
};

export const mountGlobalAgentHost = () => {
  globalHostCount += 1;
  notify(true);
  return () => {
    globalHostCount = Math.max(0, globalHostCount - 1);
    notify(true);
  };
};

export const subscribeAgentHost = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};

export const getAgentHostSnapshot = (): AgentHostState => snapshot;

export const useAgentHostState = (): AgentHostState =>
  useSyncExternalStore(subscribeAgentHost, getAgentHostSnapshot, getAgentHostSnapshot);
