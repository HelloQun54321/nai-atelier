import { createUuid } from './id';

export type WorkspaceSyncTopic =
  | 'chains'
  | 'chain-folders'
  | 'prompt-library-dirs'
  | 'inspirations'
  | 'collection'
  | 'character-references'
  | 'vibes'
  | 'reference-folders'
  | 'artist-samples'
  | 'style-roll'
  | 'roll-blocklist';

export interface WorkspaceSyncMessage {
  topic: WorkspaceSyncTopic;
  detail?: Record<string, unknown>;
  originWindowId: string;
  timestamp: number;
}

export interface WorkspaceSyncEvent extends WorkspaceSyncMessage {
  /** 是否来自另一个浏览器窗口/标签页（非当前 JS 运行时）。 */
  external: boolean;
}

type SyncListener = {
  topic: WorkspaceSyncTopic;
  includeSelf: boolean;
  handler: (event: WorkspaceSyncEvent) => void;
};

const CHANNEL_NAME = 'nai-atelier-sync-v1';
const STORAGE_FALLBACK_KEY = 'nai_workspace_sync_signal_v1';
// 惰性初始化：Cloudflare Workers 严禁在模块顶层全局作用域调用随机数生成。
let windowId: string | null = null;
const getWindowId = (): string => {
  if (!windowId) windowId = createUuid();
  return windowId;
};

const listeners = new Set<SyncListener>();
let channel: BroadcastChannel | null = null;
let initialized = false;

const dispatchToListeners = (message: WorkspaceSyncMessage, external: boolean) => {
  const event: WorkspaceSyncEvent = { ...message, external };
  for (const entry of listeners) {
    if (entry.topic !== message.topic) continue;
    if (!external && !entry.includeSelf) continue;
    try {
      entry.handler(event);
    } catch (error) {
      console.warn('[workspaceSync] 同步回调执行失败:', error);
    }
  }
};

const isValidMessage = (value: unknown): value is WorkspaceSyncMessage => {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<WorkspaceSyncMessage>;
  return typeof candidate.topic === 'string'
    && typeof candidate.originWindowId === 'string'
    && typeof candidate.timestamp === 'number';
};

const ensureTransport = () => {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;

  if (typeof BroadcastChannel !== 'undefined') {
    try {
      channel = new BroadcastChannel(CHANNEL_NAME);
      channel.onmessage = (event: MessageEvent<unknown>) => {
        if (!isValidMessage(event.data)) return;
        if (event.data.originWindowId === getWindowId()) return;
        dispatchToListeners(event.data, true);
      };
      return;
    } catch {
      channel = null;
    }
  }

  // 兜底：若当前环境不支持 BroadcastChannel，通过 storage 事件实现跨窗口同步。
  window.addEventListener('storage', (event: StorageEvent) => {
    if (event.key !== STORAGE_FALLBACK_KEY || !event.newValue) return;
    try {
      const parsed = JSON.parse(event.newValue) as unknown;
      if (!isValidMessage(parsed) || parsed.originWindowId === getWindowId()) return;
      dispatchToListeners(parsed, true);
    } catch {
      // 忽略无效同步载荷
    }
  });
};

/** 广播业务域变更：同步通知同窗口内的多标签实例，并跨窗口通知其他 localhost:3000 窗口。 */
export const publishWorkspaceSync = (
  topic: WorkspaceSyncTopic,
  detail?: Record<string, unknown>,
): void => {
  ensureTransport();
  const message: WorkspaceSyncMessage = {
    topic,
    ...(detail ? { detail } : {}),
    originWindowId: getWindowId(),
    timestamp: Date.now(),
  };
  dispatchToListeners(message, false);
  if (channel) {
    try {
      channel.postMessage(message);
      return;
    } catch {
      // BroadcastChannel 失效时降级到 storage 事件
    }
  }
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(STORAGE_FALLBACK_KEY, JSON.stringify(message));
    } catch {
      // 隐私模式或配额不足时不影响主流程
    }
  }
};

/**
 * 订阅业务域同步事件。
 * - 默认 `includeSelf: false`：仅接收来自其他浏览器窗口的变更（适合顶层单事实源状态如 App.tsx）。
 * - `includeSelf: true`：同时接收同窗口其他保活标签与跨窗口变更（适合各标签各自持列表缓存的面板）。
 */
export const subscribeWorkspaceSync = (
  topic: WorkspaceSyncTopic,
  handler: (event: WorkspaceSyncEvent) => void,
  options?: { includeSelf?: boolean },
): (() => void) => {
  ensureTransport();
  const entry: SyncListener = {
    topic,
    includeSelf: Boolean(options?.includeSelf),
    handler,
  };
  listeners.add(entry);
  return () => {
    listeners.delete(entry);
  };
};
