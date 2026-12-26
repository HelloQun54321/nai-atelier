/** 漫画工坊向创作助手暴露的实时状态快照；漫画工坊与助手命令共用同一事实源。 */
export interface ComicAgentSnapshot {
  bookId: string;
  bookTitle: string;
  pageId: string;
  pageTitle: string;
  pageNumber: number; // 1-based
  pageCount: number;
  canvas: { width: number; height: number };
  colorPreference?: 'auto' | 'color' | 'monochrome';
  dialogueMode: 'clean-vector' | 'ai-bubble';
  v5Model: string;
  selection: { kind: string; panelId?: string; id?: string } | null;
  panelCount: number;
  hasPageImage?: boolean;
  hasStoryboard?: boolean;
  /** 仅用户主动选中的画格，排除进入页面时的默认选中。 */
  explicitPanelId?: string;
  panels: Array<{ id: string; index: number; hasImage: boolean; anchorCount: number }>;
  bubbleCount: number;
  textCount: number;
  styleChainId?: string;
  styleChainName?: string;
}

type SnapshotProvider = () => ComicAgentSnapshot | null;

let provider: SnapshotProvider | null = null;
const listeners = new Set<() => void>();

/** 漫画工坊挂载期间注册实时快照读取函数；返回注销函数。 */
export const registerComicSnapshotProvider = (next: SnapshotProvider): (() => void) => {
  provider = next;
  return () => {
    if (provider === next) provider = null;
  };
};

export const getComicAgentSnapshot = (): ComicAgentSnapshot | null => provider?.() ?? null;

export const notifyComicAgentSnapshotChanged = (): void => {
  for (const listener of [...listeners]) listener();
};

export const subscribeComicAgentSnapshot = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};
