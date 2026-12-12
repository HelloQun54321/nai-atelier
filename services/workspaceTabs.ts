import { createUuid } from './id';

export type SingletonTabView =
  | 'list'
  | 'characters'
  | 'content-library'
  | 'library'
  | 'aitag'
  | 'danbooru'
  | 'pixiv'
  | 'codex'
  | 'inspiration'
  | 'history'
  | 'footprint'
  | 'roll'
  | 'comic';

export type WorkspaceTabKind = 'view' | 'playground' | 'edit';

export interface WorkspaceTab {
  /** 标签唯一键：`view:<view>`、`playground:<draftId>`、`edit:<chainId>`。 */
  id: string;
  kind: WorkspaceTabKind;
  view: SingletonTabView | 'playground' | 'edit';
  /** `edit` 与 `playground` 对应的链/草稿 ID。 */
  chainId?: string;
  /** 草稿自定义名称，或风格串尚未加载时的兜底标题。 */
  title?: string;
  createdAt: number;
}

export interface WorkspaceTabsState {
  tabs: WorkspaceTab[];
  activeTabId: string;
}

export const WORKSPACE_TABS_STORAGE_KEY = 'nai_workspace_tabs_v1';
export const DEFAULT_PLAYGROUND_ID = 'playground';

export const SINGLETON_TAB_VIEWS = new Set<SingletonTabView>([
  'list',
  'characters',
  'content-library',
  'library',
  'aitag',
  'danbooru',
  'pixiv',
  'codex',
  'inspiration',
  'history',
  'footprint',
  'roll',
  'comic',
]);

export const WORKSPACE_VIEW_LABELS: Record<SingletonTabView | 'playground' | 'edit', string> = {
  list: '风格串',
  characters: '角色库',
  'content-library': '提示词库',
  library: '画师库',
  aitag: 'AITag',
  danbooru: 'Danbooru',
  pixiv: 'Pixiv',
  codex: '所长法典',
  inspiration: '收藏库',
  history: '历史',
  footprint: '创作足迹',
  roll: 'Roll 串',
  comic: '漫画',
  playground: '实验室',
  edit: '风格串',
};

/** 判断是否为实验室或其独立多草稿 ID（`playground` 或 `playground:<id>`）。 */
export const isPlaygroundChainId = (id?: string | null): boolean =>
  id === DEFAULT_PLAYGROUND_ID || Boolean(id && id.startsWith(`${DEFAULT_PLAYGROUND_ID}:`));

export const createPlaygroundDraftId = (): string => `${DEFAULT_PLAYGROUND_ID}:${createUuid()}`;

export const isSingletonTabView = (view: string): view is SingletonTabView =>
  SINGLETON_TAB_VIEWS.has(view as SingletonTabView);

export const makeViewTabId = (view: SingletonTabView) => `view:${view}`;
export const makePlaygroundTabId = (draftId: string) => `playground:${draftId}`;
export const makeEditTabId = (chainId: string) => `edit:${chainId}`;

export const createViewTab = (view: SingletonTabView): WorkspaceTab => ({
  id: makeViewTabId(view),
  kind: 'view',
  view,
  createdAt: Date.now(),
});

export const nextPlaygroundDraftTitle = (existingTabs: WorkspaceTab[]): string => {
  const existingTitles = new Set(
    existingTabs
      .filter(tab => tab.kind === 'playground')
      .map(tab => (tab.title || '').trim()),
  );
  const existingCount = existingTabs.filter(tab => tab.kind === 'playground').length;
  let index = Math.max(2, existingCount + 1);
  while (existingTitles.has(`草稿 ${index}`)) {
    index += 1;
  }
  return `草稿 ${index}`;
};

export const createPlaygroundTab = (options?: {
  draftId?: string;
  title?: string;
  existingTabs?: WorkspaceTab[];
}): WorkspaceTab => {
  const existingTabs = options?.existingTabs || [];
  const hasDefault = existingTabs.some(tab => tab.kind === 'playground' && tab.chainId === DEFAULT_PLAYGROUND_ID);
  const draftId = options?.draftId || (hasDefault ? createPlaygroundDraftId() : DEFAULT_PLAYGROUND_ID);
  const title = options?.title?.trim()
    || (draftId === DEFAULT_PLAYGROUND_ID ? '实验室' : nextPlaygroundDraftTitle(existingTabs));
  return {
    id: makePlaygroundTabId(draftId),
    kind: 'playground',
    view: 'playground',
    chainId: draftId,
    title,
    createdAt: Date.now(),
  };
};

export const createEditTab = (chainId: string, fallbackTitle?: string): WorkspaceTab => ({
  id: makeEditTabId(chainId),
  kind: 'edit',
  view: 'edit',
  chainId,
  title: fallbackTitle?.trim() || undefined,
  createdAt: Date.now(),
});

export const findTabForView = (tabs: WorkspaceTab[], view: SingletonTabView): WorkspaceTab | undefined =>
  tabs.find(tab => tab.kind === 'view' && tab.view === view);

export const findTabForEdit = (tabs: WorkspaceTab[], chainId: string): WorkspaceTab | undefined =>
  tabs.find(tab => tab.kind === 'edit' && tab.chainId === chainId);

export const findTabForPlayground = (tabs: WorkspaceTab[], draftId: string): WorkspaceTab | undefined =>
  tabs.find(tab => tab.kind === 'playground' && tab.chainId === draftId);

export const openOrActivateTab = (
  state: WorkspaceTabsState,
  tab: WorkspaceTab,
  options?: { insertAfterActive?: boolean },
): WorkspaceTabsState => {
  const existing = state.tabs.find(item => item.id === tab.id);
  if (existing) {
    const nextTabs = tab.title && !existing.title
      ? state.tabs.map(item => (item.id === existing.id ? { ...item, title: tab.title } : item))
      : state.tabs;
    return { tabs: nextTabs, activeTabId: existing.id };
  }
  if (options?.insertAfterActive) {
    const activeIndex = state.tabs.findIndex(item => item.id === state.activeTabId);
    if (activeIndex >= 0) {
      const nextTabs = [...state.tabs];
      nextTabs.splice(activeIndex + 1, 0, tab);
      return { tabs: nextTabs, activeTabId: tab.id };
    }
  }
  return { tabs: [...state.tabs, tab], activeTabId: tab.id };
};

export const closeTabInState = (
  state: WorkspaceTabsState,
  tabId: string,
  fallbackView: SingletonTabView = 'list',
): WorkspaceTabsState => {
  const index = state.tabs.findIndex(tab => tab.id === tabId);
  if (index < 0) return state;
  const remaining = state.tabs.filter(tab => tab.id !== tabId);
  if (remaining.length === 0) {
    const fallback = createViewTab(fallbackView);
    return { tabs: [fallback], activeTabId: fallback.id };
  }
  if (state.activeTabId !== tabId) {
    return { tabs: remaining, activeTabId: state.activeTabId };
  }
  const nextIndex = Math.min(index, remaining.length - 1);
  return { tabs: remaining, activeTabId: remaining[nextIndex].id };
};

export const closeOtherTabsInState = (
  state: WorkspaceTabsState,
  keepTabId: string,
): WorkspaceTabsState => {
  const target = state.tabs.find(tab => tab.id === keepTabId);
  if (!target) return state;
  return { tabs: [target], activeTabId: target.id };
};

export const closeTabsToRightInState = (
  state: WorkspaceTabsState,
  anchorTabId: string,
): WorkspaceTabsState => {
  const anchorIndex = state.tabs.findIndex(tab => tab.id === anchorTabId);
  if (anchorIndex < 0) return state;
  const remaining = state.tabs.slice(0, anchorIndex + 1);
  const activeStillExists = remaining.some(tab => tab.id === state.activeTabId);
  return {
    tabs: remaining,
    activeTabId: activeStillExists ? state.activeTabId : anchorTabId,
  };
};

export const reorderTabInState = (
  state: WorkspaceTabsState,
  fromTabId: string,
  toTabId: string,
): WorkspaceTabsState => {
  if (fromTabId === toTabId) return state;
  const fromIndex = state.tabs.findIndex(tab => tab.id === fromTabId);
  const toIndex = state.tabs.findIndex(tab => tab.id === toTabId);
  if (fromIndex < 0 || toIndex < 0) return state;
  const nextTabs = [...state.tabs];
  const [moved] = nextTabs.splice(fromIndex, 1);
  nextTabs.splice(toIndex, 0, moved);
  return { ...state, tabs: nextTabs };
};

export const renameTabInState = (
  state: WorkspaceTabsState,
  tabId: string,
  title: string,
): WorkspaceTabsState => {
  const trimmed = title.trim();
  if (!trimmed) return state;
  return {
    ...state,
    tabs: state.tabs.map(tab => (tab.id === tabId ? { ...tab, title: trimmed } : tab)),
  };
};

/** 原地替换标签（如草稿转正为正式风格串）；若目标标签已打开则激活目标并关闭源标签。 */
export const replaceTabInState = (
  state: WorkspaceTabsState,
  fromTabId: string,
  replacement: WorkspaceTab,
): WorkspaceTabsState => {
  const fromIndex = state.tabs.findIndex(tab => tab.id === fromTabId);
  if (fromIndex < 0) return openOrActivateTab(state, replacement);
  const existingTarget = state.tabs.find(tab => tab.id === replacement.id);
  if (existingTarget && existingTarget.id !== fromTabId) {
    const remaining = state.tabs.filter(tab => tab.id !== fromTabId);
    return { tabs: remaining, activeTabId: existingTarget.id };
  }
  const nextTabs = [...state.tabs];
  nextTabs[fromIndex] = replacement;
  return {
    tabs: nextTabs,
    activeTabId: state.activeTabId === fromTabId ? replacement.id : state.activeTabId,
  };
};

const isValidStoredTab = (item: unknown): item is WorkspaceTab => {
  if (!item || typeof item !== 'object') return false;
  const tab = item as Partial<WorkspaceTab>;
  if (typeof tab.id !== 'string' || !tab.id) return false;
  if (tab.kind === 'view') {
    return typeof tab.view === 'string' && isSingletonTabView(tab.view);
  }
  if (tab.kind === 'playground') {
    return tab.view === 'playground' && typeof tab.chainId === 'string' && isPlaygroundChainId(tab.chainId);
  }
  if (tab.kind === 'edit') {
    return tab.view === 'edit' && typeof tab.chainId === 'string' && tab.chainId.length > 0 && !isPlaygroundChainId(tab.chainId);
  }
  return false;
};

export const loadWorkspaceTabsState = (
  initialView: SingletonTabView | 'playground' = 'list',
): WorkspaceTabsState => {
  const fallbackTab = initialView === 'playground'
    ? createPlaygroundTab({ draftId: DEFAULT_PLAYGROUND_ID })
    : createViewTab(initialView);
  if (typeof window === 'undefined') {
    return { tabs: [fallbackTab], activeTabId: fallbackTab.id };
  }
  try {
    const raw = window.localStorage.getItem(WORKSPACE_TABS_STORAGE_KEY);
    if (!raw) return { tabs: [fallbackTab], activeTabId: fallbackTab.id };
    const parsed = JSON.parse(raw) as Partial<WorkspaceTabsState>;
    const seen = new Set<string>();
    const tabs: WorkspaceTab[] = [];
    for (const candidate of Array.isArray(parsed.tabs) ? parsed.tabs : []) {
      if (!isValidStoredTab(candidate) || seen.has(candidate.id)) continue;
      seen.add(candidate.id);
      tabs.push({
        id: candidate.id,
        kind: candidate.kind,
        view: candidate.view,
        chainId: candidate.chainId,
        title: typeof candidate.title === 'string' ? candidate.title : undefined,
        createdAt: Number.isFinite(candidate.createdAt) ? Number(candidate.createdAt) : Date.now(),
      });
    }
    if (tabs.length === 0) return { tabs: [fallbackTab], activeTabId: fallbackTab.id };
    const activeTabId = typeof parsed.activeTabId === 'string' && seen.has(parsed.activeTabId)
      ? parsed.activeTabId
      : tabs[0].id;
    return { tabs, activeTabId };
  } catch {
    return { tabs: [fallbackTab], activeTabId: fallbackTab.id };
  }
};

export const saveWorkspaceTabsState = (state: WorkspaceTabsState): void => {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(WORKSPACE_TABS_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // 忽略隐私模式或配额不足异常，不影响当前会话交互。
  }
};
