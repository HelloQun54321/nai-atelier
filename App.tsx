import { getEntryPurposes } from './services/promptPurposes.mjs';
import { getCustomChainTags, replaceCustomChainTags } from './services/chainTags';
import { t, useLanguage, setLanguage, type Language } from './services/i18n';

import React, { lazy, Suspense, useState, useEffect, useLayoutEffect, useRef, useMemo, useCallback } from 'react';
import { Layout, type NotifyOptions, type ToastState } from './components/Layout';
import { ChainList } from './components/ChainList';
import { useConfirmDialog } from './components/ConfirmDialog';
import { ImageActivityProvider } from './components/SmartImage';
import { db } from './services/dbService';
import { AGENT_ROLL_FINISHED } from './services/agentRollSession';
import { collectionRevision, collectionSnapshot, subscribeCollection } from './services/collectionFavorites';
import { getPromptTidyState } from './services/promptTidyPresets';
import { api, NAI_ACCOUNTING_ERROR_EVENT } from './services/api';
import { naiKeyPoolService } from './services/naiKeyPool';
import { PROMPT_LIBRARY_COVER_CHANGED } from './services/promptLibraryCoverTemplate';
import { readChainFolders } from './services/chainFolders';
import { saveChainFolders } from './services/useChainFolders';
import { setAgentActiveView, useAgentCommand } from './services/agentCommands';
import { listGenerationSeriesSessions, subscribeGenerationSeries } from './services/generationSeries';
import { isGenerationJobTerminal } from './services/generationJob';
import { localHistory } from './services/localHistory';
import { publishWorkspaceSync, subscribeWorkspaceSync } from './services/workspaceSync';
import { startAppUpdateAutoCheck } from './services/appUpdateNotifier';
import { WorkspaceTabBar } from './components/WorkspaceTabBar';
import {
  closeOtherTabsInState,
  closeTabInState,
  closeTabsToRightInState,
  createEditTab,
  createPlaygroundTab,
  createViewTab,
  DEFAULT_PLAYGROUND_ID,
  findTabForPlayground,
  isPlaygroundChainId,
  isSingletonTabView,
  loadWorkspaceTabsState,
  makeEditTabId,
  makePlaygroundTabId,
  makeViewTabId,
  openOrActivateTab,
  renameTabInState,
  reorderTabInState,
  replaceTabInState,
  saveWorkspaceTabsState,
  type SingletonTabView,
  type WorkspaceTab,
  type WorkspaceTabsState,
} from './services/workspaceTabs';
import { desktopShell } from './services/desktopShell';
import { useCollectorAppearance } from './services/collectorAppearance';
import { createBlankLabCharacter, LAB_DEFAULT_PARAMS, mergePromptSections, resolvePromptSections } from './services/labWorkspace';
import { deleteLabWorkspaceSession, getLabWorkspaceSessionKey, markEditorSessionDiscarded } from './services/labWorkspace';
import type { ChainEditorSaveHandle } from './components/ChainEditor';
import {
  applyAppearancePreferences,
  AppearancePreferences,
  DEFAULT_LAB_PAGE_LAYOUTS,
  loadAppearancePreferences,
  normalizeAppearancePreferences,
  saveAppearancePreferences,
  ThemeMode,
} from './services/appearancePreferences';
import { readSafeModeStartupPreference } from './services/safeModePreferences';
import { PromptChain, User, Inspiration, ChainType, NAIParams, LocalGenItem } from './types';
import { applyContentRollToParams, undoContentRollApply, type ContentRollApplyPlan, type ContentRollEntryTarget } from './services/contentRollApply';
import { contentRead, contentSnapshotOf } from './services/contentRoll';
import { prepareCollectedPrompt } from './services/collectedPrompt';
import { buildExtractedChainPayload } from './services/extractedPromptEntry';
import { stableOperationId } from './services/operationId';
import { createUuid } from './services/id';
import type { HistoryBrowseQuery } from './services/historyBrowse';
import type { ContentLibrarySection } from './components/ContentLibraryPage';
import { LibraryDialog, PromptLibraryContext, PromptLibraryRequestEnabledContext, PromptLibraryUseDialog, type WorkspaceAccess } from './components/PromptLibraryAccess';
import { buildDirectoryMoveUpdates, parsePromptLibraryTags, combinationPicks, createCombinationData, createRawCombinationData, libraryPicksWithSources, librarySectionOf } from './services/promptLibraryEntries';
import { promptLibraryCategoryUpdates } from './services/promptLibraryCategories';
import { getPromptLibraryDirectoryPath, getPromptLibraryEntryDirectoryIds, loadPromptLibraryDirectories, removePromptLibraryDirectory, savePromptLibraryDirectories, PROMPT_LIBRARY_DIRECTORIES_CHANGED, type PromptLibraryTreeState } from './services/promptLibraryDirectories';
import { createPromptLibraryCategory, deletePromptLibraryCategory, emptyPromptLibraryCategoryTree, loadPromptLibraryCategoryTree, projectPromptLibraryCategoryTree, promptLibraryCategoryLabel, updatePromptLibraryCategory, updatePromptLibraryCategoryMemberships, type PromptLibraryCategoryTreeState } from './services/promptLibraryCategoryTree';
import { PromptCaptureDialog } from './components/PromptCaptureDialog';
import { ImagePreviewPortal } from './components/ImagePreviewPortal';
import { InlineSpinner, PageSpinner, ToolbarButton } from './components/DesignSystem';
import { consumePendingChunkReloadView, setActiveViewForChunkRecovery } from './services/chunkReload';
import { GlobalPromptAgentHost } from './components/chain/PresetSourceBadges';

const loadChainEditor = () => import('./components/ChainEditor');
const loadArtistLibrary = () => import('./components/ArtistLibrary');
const loadInspirationGallery = () => import('./components/InspirationGallery');
const loadGenHistory = () => import('./components/GenHistory');
const loadCreationFootprint = () => import('./components/CreationFootprint');
const loadAitagGallery = () => import('./components/AitagGallery');
const loadDanbooruGallery = () => import('./components/DanbooruGallery');
const loadPixivGallery = () => import('./components/PixivGallery');
const loadCodexGallery = () => import('./components/CodexGallery');
const loadCharacterLibrary = () => import('./components/CharacterLibrary');
const loadPromptLibrary = () => import('./components/PromptLibrary');
const loadContentRollWorkspace = () => import('./components/ContentRollWorkspace');
const loadStyleRollPage = () => import('./components/StyleRollPage');
const loadComicStudio = () => import('./components/comic/ComicStudio');
const loadContentLibraryPage = () => import('./components/ContentLibraryPage');
const loadPromptLibraryBrowser = () => import('./components/PromptLibraryBrowser');
const loadPromptLibraryDirectoryDialog = () => import('./components/PromptLibraryDirectoryDialog');
const loadPromptAgentPanel = () => import('./components/PromptAgentPanel');

const ChainEditor = lazy(() => loadChainEditor().then(module => ({ default: module.ChainEditor })));
const ArtistLibrary = lazy(() => loadArtistLibrary().then(module => ({ default: module.ArtistLibrary })));
const InspirationGallery = lazy(() => loadInspirationGallery().then(module => ({ default: module.InspirationGallery })));
const GenHistory = lazy(() => loadGenHistory().then(module => ({ default: module.GenHistory })));
const CreationFootprint = lazy(() => loadCreationFootprint().then(module => ({ default: module.CreationFootprint })));
const AitagGallery = lazy(() => loadAitagGallery().then(module => ({ default: module.AitagGallery })));
const DanbooruGallery = lazy(() => loadDanbooruGallery().then(module => ({ default: module.DanbooruGallery })));
const PixivGallery = lazy(() => loadPixivGallery().then(module => ({ default: module.PixivGallery })));
const CodexGallery = lazy(() => loadCodexGallery().then(module => ({ default: module.CodexGallery })));
const CharacterLibrary = lazy(() => loadCharacterLibrary().then(module => ({ default: module.CharacterLibrary })));
const PromptLibraryEntryEditor = lazy(() => loadPromptLibrary().then(module => ({ default: module.PromptLibraryEntryEditor })));
const ContentRollWorkspace = lazy(() => loadContentRollWorkspace().then(module => ({ default: module.ContentRollWorkspace })));
const StyleRollPage = lazy(() => loadStyleRollPage().then(module => ({ default: module.StyleRollPage })));
const ComicStudio = lazy(() => loadComicStudio().then(module => ({ default: module.ComicStudio })));
const ContentLibraryPage = lazy(() => loadContentLibraryPage().then(module => ({ default: module.ContentLibraryPage })));
const PromptLibraryBrowser = lazy(() => loadPromptLibraryBrowser().then(module => ({ default: module.PromptLibraryBrowser })));
const PromptLibraryDirectoryDialog = lazy(() => loadPromptLibraryDirectoryDialog().then(module => ({ default: module.PromptLibraryDirectoryDialog })));

const prefetchedViews = new Set<string>();
const VIEW_PREFETCHERS: Partial<Record<ViewState, () => Promise<unknown>>> = {
  playground: loadChainEditor,
  edit: loadChainEditor,
  library: loadArtistLibrary,
  inspiration: loadInspirationGallery,
  history: loadGenHistory,
  footprint: loadCreationFootprint,
  aitag: loadAitagGallery,
  danbooru: loadDanbooruGallery,
  pixiv: loadPixivGallery,
  codex: loadCodexGallery,
  characters: loadCharacterLibrary,
  'content-library': () => Promise.all([loadContentLibraryPage(), loadPromptLibraryBrowser()]),
  'content-roll': loadContentRollWorkspace,
  roll: loadStyleRollPage,
  comic: loadComicStudio,
};
const prefetchViewChunk = (target: ViewState) => {
  const loader = VIEW_PREFETCHERS[target];
  if (!loader || prefetchedViews.has(target)) return;
  prefetchedViews.add(target);
  void loader().catch(() => { prefetchedViews.delete(target); });
};
const prefetchAgentChunk = () => {
  if (prefetchedViews.has('agent')) return;
  prefetchedViews.add('agent');
  void loadPromptAgentPanel().catch(() => { prefetchedViews.delete('agent'); });
};

type ViewState = 'list' | 'characters' | 'content-library' | 'edit' | 'library' | 'aitag' | 'danbooru' | 'pixiv' | 'codex' | 'inspiration' | 'history' | 'footprint' | 'playground' | 'comic' | 'roll' | 'prompts' | 'content-roll' | 'content-roll-library';
type KeepAliveView = Exclude<ViewState, 'edit'>;
const RECOVERABLE_VIEWS: ReadonlySet<KeepAliveView> = new Set([
  'list', 'characters', 'content-library', 'library', 'aitag', 'danbooru',
  'pixiv', 'codex', 'inspiration', 'history', 'footprint', 'playground',
  'comic', 'roll', 'prompts', 'content-roll', 'content-roll-library',
]);

// 手机端实验室返回箭头的落点：只记录内容页，编辑器/实验室本身不作为返回落点。
const LAB_ENTRY_VIEWS: ViewState[] = ['list', 'characters', 'content-library', 'library', 'aitag', 'danbooru', 'pixiv', 'codex', 'inspiration', 'history', 'footprint', 'roll', 'prompts', 'content-roll', 'content-roll-library'];
const chainLibraryView = (type?: ChainType): ViewState => type === 'character' ? 'characters'
  : type && ['appearance', 'wardrobe', 'pose', 'expression', 'scene', 'camera'].includes(type) ? 'content-library' : 'list';

const CACHE_TTL = 60 * 60 * 1000; // 1 Hour Cache

const isKeepAliveView = (targetView: ViewState): targetView is KeepAliveView => targetView !== 'edit';

// 缓存的页面事件始终使用最近已提交的状态，废弃的并发渲染不会替换回调。
function useCommittedCallback<Args extends unknown[], Result>(callback: (...args: Args) => Result) {
  const committed = useRef(callback);
  useLayoutEffect(() => { committed.current = callback; });
  return React.useCallback((...args: Args) => committed.current(...args), []);
}

const App = () => {
  const language = useLanguage();
  const confirmAction = useConfirmDialog();
  useAgentCommand({
    name: 'open_settings', label: '打开全局设置', description: '打开全局设置窗口，可定位全部 9 个分区（appearance/generation/novelai/agent/privacy/resources/connections/storage/about，兼容 maintenance）。', parameters: { type: 'object', properties: { section: { enum: ['appearance', 'generation', 'novelai', 'agent', 'privacy', 'resources', 'connections', 'storage', 'about', 'maintenance'] } } }, readOnly: true,
    execute: args => {
      const valid = ['appearance', 'generation', 'novelai', 'agent', 'privacy', 'resources', 'connections', 'storage', 'about', 'maintenance'];
      const section = valid.includes(String(args.section)) ? String(args.section) : undefined;
      window.dispatchEvent(new CustomEvent('nai-open-global-settings', { detail: section ? { section } : {} }));
      return { opened: true, section: section || 'home' };
    },
  });
  useAgentCommand({
    name: 'apply_base_image',
    label: '同步设置实验室底图',
    description: '将后端图片后处理结果同步设为当前实验室图生图底图。',
    parameters: { type: 'object', properties: { imageUrl: { type: 'string' }, source: { type: 'string' } } },
    execute: args => {
      const imageUrl = String(args.imageUrl || '');
      if (!imageUrl) throw new Error('缺少底图数据');
      window.dispatchEvent(new CustomEvent('nai-lab-apply-base-image', { detail: { imageUrl, source: String(args.source || 'director') } }));
      return { ok: true, appliedToBaseImage: true };
    },
  });
  useAgentCommand({
    name: 'run_lab_enhance',
    label: '触发实验室 5 档增强',
    description: '唤起当前实验室的一键增强（Enhance）流程。',
    parameters: { type: 'object', properties: { historyId: { type: 'string' }, level: { type: 'number' } } },
    execute: async args => new Promise<unknown>(resolve => {
      let settled = false;
      const done = (value: unknown) => { if (!settled) { settled = true; resolve(value); } };
      window.dispatchEvent(new CustomEvent('nai-lab-run-enhance', { detail: { imageUrl: typeof args.historyId === 'string' && args.historyId ? `/api/local-history/${encodeURIComponent(args.historyId)}/image` : undefined, level: typeof args.level === 'number' ? args.level : undefined, resolve: done } }));
      window.setTimeout(() => done({ ok: false, error: '当前没有打开实验室编辑器，无法唤起一键增强' }), 1500);
    }),
  });
  useAgentCommand({
    name: 'appearance_preset_command',
    label: '应用共享外观预设',
    description: '按 ID 将外观预设应用到当前设备。',
    parameters: { type: 'object', properties: {} },
    execute: async args => {
      const id = String(args.id || '').trim();
      if (!id) throw new Error('应用外观预设必须提供 id');
      const resp = await fetch('/api/appearance-presets', { cache: 'no-store' });
      if (!resp.ok) throw new Error('读取外观预设失败');
      const data = await resp.json();
      const list = Array.isArray(data?.items) ? data.items : Array.isArray(data) ? data : [];
      const found = list.find((item: { id?: string }) => item?.id === id);
      if (!found) throw new Error('找不到指定的外观预设');
      const values = found.values && typeof found.values === 'object' ? found.values : found;
      setAppearancePreferences(current => normalizeAppearancePreferences({ ...current, ...values, activeAppearancePresetId: id }));
      return { ok: true, appliedPresetId: id, name: found.name || id };
    },
  });
  useAgentCommand({
    name: 'tidy_presets_command',
    label: '读取 AI 整理预设',
    description: '读取本机保存的 AI 提示词整理预设列表与草稿配置。',
    parameters: { type: 'object', properties: {} },
    readOnly: true,
    execute: () => getPromptTidyState(),
  });
  useEffect(() => {
    // 各列表已自行恢复滚动，避免浏览器在 popstate 后再用历史旧值覆盖。
    const previous = window.history.scrollRestoration;
    window.history.scrollRestoration = 'manual';
    // 首屏渲染稳定后空闲预取最高频分包（实验室与生成历史），不阻塞首屏带宽。
    const idleTimer = window.setTimeout(() => {
      const runPrefetch = () => {
        prefetchViewChunk('playground');
        prefetchViewChunk('history');
      };
      if (typeof window.requestIdleCallback === 'function') {
        window.requestIdleCallback(runPrefetch, { timeout: 3000 });
      } else {
        runPrefetch();
      }
    }, 2500);
    return () => {
      window.clearTimeout(idleTimer);
      window.history.scrollRestoration = previous;
    };
  }, []);
  const [desktopTabsEnabled, setDesktopTabsEnabled] = useState(() => (
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(min-width: 768px)').matches
      : true
  ));
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(min-width: 768px)');
    const sync = () => setDesktopTabsEnabled(mq.matches);
    sync();
    mq.addEventListener?.('change', sync);
    return () => mq.removeEventListener?.('change', sync);
  }, []);

  const [tabsState, setTabsState] = useState<WorkspaceTabsState>(() => {
    const restored = consumePendingChunkReloadView();
    const initialView: SingletonTabView | 'playground' = restored && restored === 'playground'
      ? 'playground'
      : restored && isSingletonTabView(restored)
        ? restored
        : 'list';
    return loadWorkspaceTabsState(initialView);
  });
  const tabsStateRef = useRef(tabsState);
  tabsStateRef.current = tabsState;
  // 标签栏状态延后 180ms 写入 localStorage，避免阻塞切页首帧；离开/刷新页面前立即兜底落盘。
  useEffect(() => {
    const timer = window.setTimeout(() => {
      saveWorkspaceTabsState(tabsStateRef.current);
    }, 180);
    return () => window.clearTimeout(timer);
  }, [tabsState]);
  useEffect(() => {
    const flushTabs = () => saveWorkspaceTabsState(tabsStateRef.current);
    window.addEventListener('pagehide', flushTabs);
    return () => {
      window.removeEventListener('pagehide', flushTabs);
      flushTabs();
    };
  }, []);

  const initialActiveTab = tabsState.tabs.find(tab => tab.id === tabsState.activeTabId) || tabsState.tabs[0];
  const [view, setView] = useState<ViewState>(() => (initialActiveTab?.view as ViewState) || 'list');
  useEffect(() => { setAgentActiveView(view); }, [view]);
  if (view !== 'edit') setActiveViewForChunkRecovery(view);
  /* 一键 Roll 填入的撤销快照（只保留最近一次；刷新即失效） */
  const [contentRollUndo, setContentRollUndo] = useState<{ params: NAIParams; subject: string; createdRoleId: string } | null>(null);
  /* 从提示词库「载入到一键 Roll」带过来的那一组（工作区挂载时消费一次） */
  const [contentRollSeed, setContentRollSeed] = useState<{ picks: Record<string, unknown>; seed: string; seeds: Record<string, string>; sourceText?: string; tags?: string[] } | null>(null);
  const [contentRollEditId, setContentRollEditId] = useState('');
  const contentRollSourceRef = useRef<PromptChain | null>(null);
  /* 存为内容的稳定操作标识 → 已创建记录 id：重复点击复用同一条，不产生重复记录 */
  const contentRollSaveIndexRef = useRef<Map<string, string>>(new Map());
  /* 一键 Roll 写入 params 的次数：让实验室按这个版本号重新同步编辑区 */
  const [contentRollRevision, setContentRollRevision] = useState(0);
  /* 实验室随机搭配的固定目标；关闭面板或从提示词库重新打开时清除。 */
  const [contentRollEntryTarget, setContentRollEntryTarget] = useState<ContentRollEntryTarget | null>(null);
  /* 提示词库资源分区与临时搭配面板独立，打开面板不切换原列表。 */
  const [contentLibrarySection, setContentLibrarySection] = useState<ContentLibrarySection>('items');
  const [libraryEntryRequest, setLibraryEntryRequest] = useState<PromptChain | null>(null);
  const [libraryUseEntry, setLibraryUseEntry] = useState<PromptChain | null>(null);
  const [libraryWorkspace, setLibraryWorkspace] = useState<WorkspaceAccess | null>(null);
  const [libraryEditEntry, setLibraryEditEntry] = useState<PromptChain | null>(null);
  const [libraryFocusId, setLibraryFocusId] = useState('');
  const [libraryCategoryNames, setLibraryCategoryNames] = useState<string[] | null>(null);
  const [libraryDirectories, setLibraryDirectories] = useState<PromptLibraryTreeState>();
  const [libraryCategoryTree, setLibraryCategoryTree] = useState<PromptLibraryCategoryTreeState>();
  const [libraryDirectoriesError, setLibraryDirectoriesError] = useState('');
  const [libraryDirectoriesOpen, setLibraryDirectoriesOpen] = useState(false);
  const [libraryDirectoryCreateParent, setLibraryDirectoryCreateParent] = useState<string | null>();
  const [libraryDirectoryEditingId, setLibraryDirectoryEditingId] = useState<string>();
  const directoryLoadRevision = useRef(0);
  const [movingLibraryDirectory, setMovingLibraryDirectory] = useState(false);
  const libraryDirectoryMovePending = useRef(false);
  const [libraryCategoryChange, setLibraryCategoryChange] = useState<{ from: string; to: string; token: number }>();
  const categoryRevisionRef = useRef(0);
  const [categoriesBusy, setCategoriesBusy] = useState(false);
  const categoryActionPending = useRef(false);
  const openLibraryDirectories = React.useCallback((parentId: string | null) => { setLibraryDirectoryEditingId(undefined); setLibraryDirectoryCreateParent(parentId); setLibraryDirectoriesOpen(true); }, []);
  const editLibraryDirectory = React.useCallback((id: string) => { setLibraryDirectoryCreateParent(undefined); setLibraryDirectoryEditingId(id); setLibraryDirectoriesOpen(true); }, []);

  const libraryEditorCloseRef = useRef<(() => void) | null>(null);
  const [contentRollOpen, setContentRollOpen] = useState(false);
  const viewSessionRef = useRef({ view });
  if (viewSessionRef.current.view !== view) viewSessionRef.current = { view };
  useEffect(() => { window.dispatchEvent(new Event('nai-workspace-changed')); }, [view]);
  const [mountedViews, setMountedViews] = useState<KeepAliveView[]>(() => {
    const startView = (initialActiveTab?.view as ViewState) || 'list';
    return isKeepAliveView(startView) ? [startView] : ['list'];
  });
  const [mountedTabIds, setMountedTabIds] = useState<string[]>(() => (initialActiveTab ? [initialActiveTab.id] : []));
  const [selectedId, setSelectedId] = useState<string | undefined>(() => (
    initialActiveTab?.kind === 'edit' ? initialActiveTab.chainId : undefined
  ));
  const [chains, setChains] = useState<PromptChain[]>([]);
  const [loading, setLoading] = useState(true);
  const [chainsError, setChainsError] = useState('');
  const [dbConfigError, setDbConfigError] = useState(false);

  // Playground State（支持实验室多草稿独立运行与保活）
  const lastLabEntryViewRef = useRef<ViewState>('list');
  const [activePlaygroundId, setActivePlaygroundId] = useState<string>(() => (
    initialActiveTab?.kind === 'playground' && initialActiveTab.chainId
      ? initialActiveTab.chainId
      : DEFAULT_PLAYGROUND_ID
  ));
  const [playgroundChains, setPlaygroundChains] = useState<Record<string, PromptChain>>({});
  const playgroundChain = playgroundChains[activePlaygroundId] || playgroundChains[DEFAULT_PLAYGROUND_ID] || null;
  const [playgroundImportTokens, setPlaygroundImportTokens] = useState<Record<string, number>>({});
  const [trajectoryEntry, setTrajectoryEntry] = useState<LocalGenItem>();
  const acknowledgeTrajectory = useCallback(() => setTrajectoryEntry(undefined), []);
  const [playgroundAgentOpenTokens, setPlaygroundAgentOpenTokens] = useState<Record<string, number>>({});
  const [editorAgentOpenToken, setEditorAgentOpenToken] = useState(0);

  // Data Cache State
  const [inspirationsCache, setInspirationsCache] = useState<Inspiration[] | null>(null);
  const [inspirationsError, setInspirationsError] = useState('');
  const [historyEntry, setHistoryEntry] = useState<{ query: HistoryBrowseQuery; token: number } | null>(null);
  const historyEntryTokenRef = useRef(0);
  const [libraryEntry, setLibraryEntry] = useState<{ query: string; token: number } | null>(null);
  const libraryEntryTokenRef = useRef(0);
  const [rollPinnedEntry, setRollPinnedEntry] = useState<{ tags: string[]; token: number } | null>(null);
  const rollPinnedTokenRef = useRef(0);

  // Cache Timestamps
  const [lastChainFetch, setLastChainFetch] = useState(0);
  const [lastInspirationFetch, setLastInspirationFetch] = useState(0);

  // Dirty State for Navigation Guard（按风格串独立记录，桌面切标签不丢、关标签才拦截）
  const [dirtyEditIds, setDirtyEditIds] = useState<Record<string, boolean>>({});
  const editorSaveHandlesRef = useRef<Map<string, ChainEditorSaveHandle | null>>(new Map());
  const dirtyTabIds = useMemo(() => {
    const next = new Set<string>();
    for (const [chainId, isDirty] of Object.entries(dirtyEditIds)) {
      if (isDirty) next.add(makeEditTabId(chainId));
    }
    return next;
  }, [dirtyEditIds]);
  const [generatingTabIds, setGeneratingTabIds] = useState<ReadonlySet<string>>(() => new Set());
  useEffect(() => {
    const syncGenerating = () => {
      const next = new Set<string>();
      for (const { scope, session } of listGenerationSeriesSessions()) {
        if (isGenerationJobTerminal(session.state)) continue;
        if (isPlaygroundChainId(scope)) {
          next.add(makePlaygroundTabId(scope));
        } else if (scope === 'roll' || scope.startsWith('roll:') || scope.startsWith('style-roll:')) {
          next.add(makeViewTabId('roll'));
        } else if (scope) {
          next.add(makeEditTabId(scope));
        }
      }
      // 内容未变时保留原 Set 引用，避免流式预览逐帧广播触发整棵 App 重渲染。
      setGeneratingTabIds(prev => {
        if (prev.size === next.size) {
          let same = true;
          for (const id of next) {
            if (!prev.has(id)) { same = false; break; }
          }
          if (same) return prev;
        }
        return next;
      });
    };
    syncGenerating();
    return subscribeGenerationSeries(syncGenerating);
  }, []);

  // Personal-mode owner loaded from the local service.
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const reloadLibraryDirectories = React.useCallback(async () => {
    if (!currentUser) return;
    const revision = ++directoryLoadRevision.current;
    const categoryRevision = categoryRevisionRef.current;
    try {
      const [state, categoryTree, names] = await Promise.all([loadPromptLibraryDirectories(), loadPromptLibraryCategoryTree(), db.getPromptLibraryTagNames()]);
      if (revision === directoryLoadRevision.current) { setLibraryDirectories(state); setLibraryCategoryTree(categoryTree); if (categoryRevision === categoryRevisionRef.current) setLibraryCategoryNames(names); setLibraryDirectoriesError(''); }
    } catch (error) {
      if (revision === directoryLoadRevision.current) setLibraryDirectoriesError(error instanceof Error ? error.message : String(error));
      throw error;
    }
  }, [currentUser?.id]);
  useEffect(() => {
    if (!currentUser) return;
    void reloadLibraryDirectories().catch(() => {});
    const changed = (event: Event) => {
      ++directoryLoadRevision.current;
      setLibraryDirectories((event as CustomEvent<PromptLibraryTreeState>).detail);
      setLibraryDirectoriesError('');
    };
    const refresh = () => { void reloadLibraryDirectories().catch(() => {}); };
    window.addEventListener(PROMPT_LIBRARY_DIRECTORIES_CHANGED, changed);
    window.addEventListener('nai-project-data-changed', refresh);
    return () => {
      ++directoryLoadRevision.current;
      window.removeEventListener(PROMPT_LIBRARY_DIRECTORIES_CHANGED, changed);
      window.removeEventListener('nai-project-data-changed', refresh);
    };
  }, [currentUser?.id, reloadLibraryDirectories]);

  // 设计主题、明暗模式和个性化覆盖统一由外观偏好管理。
  const [appearancePreferences, setAppearancePreferences] = useState<AppearancePreferences>(loadAppearancePreferences);
  const themeMode = appearancePreferences.themeMode;
  const setThemeMode = (mode: ThemeMode) => setAppearancePreferences(current => ({ ...current, themeMode: mode }));
  const [systemDark, setSystemDark] = useState(() => window.matchMedia('(prefers-color-scheme: dark)').matches);
  const isDark = themeMode === 'dark' || (themeMode === 'system' && systemDark);
  useCollectorAppearance(appearancePreferences, isDark);
  const [safeModeStartup, setSafeModeStartup] = useState(() => readSafeModeStartupPreference());
  // 启动偏好唯一决定启动时的安全模式状态：开关开启则每次启动必定进入安全模式，关闭则必定关闭。
  // 无本地记录时默认关闭。会话中的手动开关只影响当前会话；nai_safe_mode 键继续作为当前状态镜像供 Agent 读取，不参与启动判定。
  const [safeMode, setSafeMode] = useState(() => readSafeModeStartupPreference());
  const [safeModeHideTitles, setSafeModeHideTitles] = useState(() => localStorage.getItem('nai_safe_mode_hide_titles') !== 'false');

  // Toast State
  const [toast, setToast] = useState<ToastState | null>(null);

  // 连续 notify 时旧计时器会把新 toast 提前清掉，先清旧再挂新；带操作按钮时默认延长至 6 秒并支持悬停暂停。
  const toastTimerRef = useRef<number | null>(null);
  const toastDeadlineRef = useRef<number>(0);
  const toastRemainingRef = useRef<number>(0);
  const clearToastTimer = React.useCallback(() => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
  }, []);
  const scheduleToastDismiss = React.useCallback((delayMs: number) => {
    clearToastTimer();
    toastRemainingRef.current = delayMs;
    toastDeadlineRef.current = Date.now() + delayMs;
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
      toastRemainingRef.current = 0;
    }, delayMs);
  }, [clearToastTimer]);
  const dismissToast = React.useCallback(() => {
    clearToastTimer();
    toastRemainingRef.current = 0;
    setToast(null);
  }, [clearToastTimer]);
  const pauseToast = React.useCallback(() => {
    if (toastTimerRef.current === null) return;
    clearToastTimer();
    toastRemainingRef.current = Math.max(1200, toastDeadlineRef.current - Date.now());
  }, [clearToastTimer]);
  const resumeToast = React.useCallback(() => {
    if (toastTimerRef.current !== null || toastRemainingRef.current <= 0) return;
    scheduleToastDismiss(toastRemainingRef.current);
  }, [scheduleToastDismiss]);
  useEffect(() => () => clearToastTimer(), [clearToastTimer]);
  useEffect(() => {
    void naiKeyPoolService.get();
  }, []);
  const accountingWarningUntilRef = useRef(0);
  // useCallback 保持稳定引用：notify 被多处 effect 依赖，每次渲染新建会导致监听反复重挂。
  const notify = React.useCallback((message: string, type: 'success' | 'error' = 'success', options?: NotifyOptions) => {
    if (type === 'success' && Date.now() < accountingWarningUntilRef.current) return;
    setToast({ message, type, action: options?.action });
    const durationMs = options?.durationMs ?? (options?.action ? 6000 : 3000);
    scheduleToastDismiss(durationMs);
  }, [scheduleToastDismiss]);

  useEffect(() => {
    const finish = (event: Event) => {
      const { label, error } = (event as CustomEvent).detail;
      if (error || label) notify(t(error || label), error ? 'error' : 'success');
      window.dispatchEvent(new CustomEvent('nai-project-data-changed', { detail: { resource: 'style_roll', action: 'finish_roll_series' } }));
    };
    window.addEventListener(AGENT_ROLL_FINISHED, finish);
    return () => window.removeEventListener(AGENT_ROLL_FINISHED, finish);
  }, [notify]);

  const saveLibraryDirectoryState = React.useCallback(async (next: PromptLibraryTreeState) => {
    ++directoryLoadRevision.current;
    const saved = await savePromptLibraryDirectories(next);
    ++directoryLoadRevision.current;
    setLibraryDirectories(saved);
    setLibraryDirectoriesError('');
    return saved;
  }, []);
  const moveLibraryDirectory = useCommittedCallback(async (id: string, parentId: string | null) => {
    const node = libraryDirectories?.nodes.find(item => item.id === id);
    if (libraryDirectoryMovePending.current || !libraryDirectories || !node || node.parentId === parentId) return;
    libraryDirectoryMovePending.current = true; setMovingLibraryDirectory(true);
    ++directoryLoadRevision.current;
    try {
      const saved = await savePromptLibraryDirectories({ ...libraryDirectories, nodes: libraryDirectories.nodes.map(item => item.id === id ? { ...item, parentId } : item) });
      ++directoryLoadRevision.current; setLibraryDirectories(saved); setLibraryDirectoriesError('');
      notify(t('已保存'));
    } catch (error) {
      await reloadLibraryDirectories().catch(() => {});
      notify(error instanceof Error ? t(error.message) : t('保存失败，请稍后重试'), 'error');
    } finally { libraryDirectoryMovePending.current = false; setMovingLibraryDirectory(false); }
  });
  const deleteLibraryDirectory = useCommittedCallback(async (id: string) => {
    const node = libraryDirectories?.nodes.find(item => item.id === id);
    if (!libraryDirectories || !node || libraryDirectoryMovePending.current) return;
    libraryDirectoryMovePending.current = true; setMovingLibraryDirectory(true);
    try {
      if (!await confirmAction({ title: t('删除文件夹「{0}」？', [node.name]), message: t('只删除文件夹，子文件夹提升到上级；关联条目会变为未归类。'), confirmLabel: t('删除文件夹'), tone: 'danger' })) return;
      ++directoryLoadRevision.current;
      const saved = await savePromptLibraryDirectories(removePromptLibraryDirectory(libraryDirectories, id));
      ++directoryLoadRevision.current; setLibraryDirectories(saved); setLibraryDirectoriesError('');
      notify(t('已保存'));
    } catch (error) {
      await reloadLibraryDirectories().catch(() => {});
      notify(error instanceof Error ? t(error.message) : t('保存失败，请稍后重试'), 'error');
    } finally { libraryDirectoryMovePending.current = false; setMovingLibraryDirectory(false); }
  });

  useEffect(() => {
    const onAccountingError = (event: Event) => {
      accountingWarningUntilRef.current = Date.now() + 3000;
      notify((event as CustomEvent<{ message: string }>).detail.message, 'error');
    };
    const onBillingDrift = (event: Event) => {
      const message = (event as CustomEvent<{ message?: string }>).detail?.message;
      if (message) notify(message);
    };
    window.addEventListener(NAI_ACCOUNTING_ERROR_EVENT, onAccountingError);
    window.addEventListener('nai-billing-drift', onBillingDrift);
    return () => {
      window.removeEventListener(NAI_ACCOUNTING_ERROR_EVENT, onAccountingError);
      window.removeEventListener('nai-billing-drift', onBillingDrift);
    };
  }, [notify]);

  useEffect(() => startAppUpdateAutoCheck(), []);

  // Personal mode enters directly without a login session.
  useEffect(() => {
    db.getMe().then(user => {
      setCurrentUser(user);
      refreshData();
    }).catch(() => {
      setDbConfigError(true);
      setLoading(false);
    });
  }, []);

  // Agent 事件桥接：导航实现在下方定义，经 ref 接入以保持监听只注册一次。
  const handleNavigateRef = useRef<(view: ViewState, id?: string, options?: { externalImport?: boolean; refreshData?: boolean; skipDirtyGuard?: boolean }) => Promise<void>>(async () => {});
  useEffect(() => {
    const applyPreferences = (event: Event) => {
      const detail = (event as CustomEvent).detail || {};
      if (['light', 'dark', 'system'].includes(detail.themeMode)) setThemeMode(detail.themeMode);
      if (typeof detail.safeMode === 'boolean') setSafeMode(detail.safeMode);
      if (typeof detail.safeModeStartup === 'boolean') setSafeModeStartup(detail.safeModeStartup);
      if (['zh-CN', 'en-US', 'ja-JP'].includes(detail.language)) setLanguage(detail.language as Language);
      const appearancePatch: Record<string, unknown> = {};
      if (typeof detail.appearanceStyle === 'string') appearancePatch.surfaceStyle = detail.appearanceStyle;
      if (typeof detail.accentColor === 'string') appearancePatch.accentColor = detail.accentColor;
      if (typeof detail.density === 'string') appearancePatch.density = detail.density;
      if (typeof detail.radius === 'string') appearancePatch.cornerStyle = detail.radius;
      if (typeof detail.motion === 'string') appearancePatch.motionStyle = detail.motion;
      if (typeof detail.fontScale === 'string') appearancePatch.fontScale = detail.fontScale;
      if (typeof detail.rememberLastGeneration === 'boolean') appearancePatch.rememberGenerationSettings = detail.rememberLastGeneration;
      if (typeof detail.streamPreview === 'boolean') appearancePatch.generationStreamPreview = detail.streamPreview;
      if (typeof detail.continuousGeneration === 'boolean') appearancePatch.continuousGenerationEnabled = detail.continuousGeneration;
      if (typeof detail.stripShareMetadata === 'boolean') appearancePatch.stripShareMetadata = detail.stripShareMetadata;
      if (typeof detail.forceFreeResolution === 'boolean') appearancePatch.forceFreeResolution = detail.forceFreeResolution;
      if (typeof detail.forceEmptySeed === 'boolean') appearancePatch.forceEmptySeed = detail.forceEmptySeed;
      if (Object.keys(appearancePatch).length) {
        setAppearancePreferences(current => normalizeAppearancePreferences({ ...current, ...appearancePatch }));
      }
    };
    const navigate = (event: Event) => {
      const detail = (event as CustomEvent).detail || {};
      if (['list', 'characters', 'content-library', 'prompts', 'content-roll', 'content-roll-library', 'library', 'aitag', 'danbooru', 'pixiv', 'codex', 'inspiration', 'history', 'footprint', 'playground', 'comic', 'roll'].includes(detail.view)) {
        void handleNavigateRef.current(detail.view, detail.id, { externalImport: detail.externalImport === true });
      }
    };
    const navigatePage = (event: Event) => {
      const detail = (event as CustomEvent).detail;
      if (!detail || !['list', 'characters', 'content-library', 'prompts', 'content-roll', 'content-roll-library', 'library', 'aitag', 'danbooru', 'pixiv', 'codex', 'inspiration', 'history', 'footprint', 'playground', 'comic', 'roll'].includes(detail.view)) { detail?.reject?.(new Error('页面不存在')); return; }
      void handleNavigateRef.current(detail.view).then(detail.resolve, detail.reject);
    };
    const handleLabTab = (event: Event) => {
      const detail = (event as CustomEvent<{ action?: string; tabId?: string; resolve?: (v: unknown) => void }>).detail;
      if (!detail) return;
      const labTabs = tabsStateRef.current.tabs.filter(tab => tab.kind === 'playground');
      if (detail.action === 'list') {
        detail.resolve?.({ activeTabId: tabsStateRef.current.activeTabId, tabs: labTabs.map(tab => ({ id: tab.id, chainId: tab.chainId, title: tab.title })) });
        return;
      }
      if (detail.action === 'switch' && detail.tabId) {
        const hit = labTabs.find(tab => tab.id === detail.tabId || tab.chainId === detail.tabId);
        if (!hit) { detail.resolve?.({ ok: false, error: '找不到指定的实验室标签页' }); return; }
        handleActivateTab(hit.id);
        detail.resolve?.({ ok: true, activeTabId: hit.id, title: hit.title });
        return;
      }
      if (detail.action === 'create') {
        handleCreateLabDraft();
        detail.resolve?.({ ok: true, created: true });
        return;
      }
      detail.resolve?.({ ok: false, error: '不支持的实验室标签页操作' });
    };
    window.addEventListener('nai-agent-ui-preferences', applyPreferences);
    window.addEventListener('nai-agent-navigate', navigate);
    window.addEventListener('nai-agent-page-navigate', navigatePage);
    window.addEventListener('nai-agent-lab-tab', handleLabTab);
    return () => {
      window.removeEventListener('nai-agent-ui-preferences', applyPreferences);
      window.removeEventListener('nai-agent-navigate', navigate);
      window.removeEventListener('nai-agent-page-navigate', navigatePage);
      window.removeEventListener('nai-agent-lab-tab', handleLabTab);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // refreshData 并发守卫：创建/删除/Agent 数据变更事件可能同时触发多次刷新，
  // 先完成者的 finally 会提前清掉后者的 loading，响应乱序时还会互相覆盖
  const refreshDataSeqRef = useRef(0);
  const chainCreateRevisionRef = useRef(0);
  const recentCreatedChainsRef = useRef(new Map<string, { chain: PromptChain; revision: number }>());
  const refreshData = useCommittedCallback(async (force = false) => {
    // 加载全部串，供列表过滤和角色库就地引用使用。
    if (!force && chains.length > 0 && Date.now() - lastChainFetch < CACHE_TTL) return;

    const refreshSeq = ++refreshDataSeqRef.current;
    const createRevision = chainCreateRevisionRef.current;
    setLoading(true);
    setChainsError('');
    try {
      const data = await db.getAllChains();
      if (refreshSeq !== refreshDataSeqRef.current) return;
      // 查询期间新建的条目可能不在这个快照里；合并它们，既保留旧资料也不丢新工作台。
      const ids = new Set(data.map(chain => chain.id));
      const additions: PromptChain[] = [];
      for (const [id, entry] of recentCreatedChainsRef.current) {
        if (entry.revision > createRevision && !ids.has(id)) additions.push(entry.chain);
        else recentCreatedChainsRef.current.delete(id);
      }
      setChains([...additions, ...data]);
      setLastChainFetch(Date.now());
      setDbConfigError(false);
      return [...additions, ...data];
    } catch (e: any) {
      if (refreshSeq !== refreshDataSeqRef.current) return;
      setChainsError('风格串列表加载失败，请稍后重试');
      if (e.message && e.message.includes('Database not configured')) {
        setDbConfigError(true);
      } else {
        console.error('加载风格串列表失败', e);
        notify('风格串列表加载失败，请稍后重试', 'error');
      }
    } finally {
      if (refreshSeq === refreshDataSeqRef.current) setLoading(false);
    }
  });

  const retryChains = React.useCallback(() => { void refreshData(true); }, [refreshData]);
  const chainReadState = { chainsLoading: loading, chainsError, onRetryChains: retryChains };
  const inspirationLoadSeqRef = useRef(0);
  const loadInspirations = useCommittedCallback(async (force = false) => {
    if (!force && inspirationsCache && Date.now() - lastInspirationFetch < CACHE_TTL) return;
    const sequence = ++inspirationLoadSeqRef.current;
    setInspirationsError('');
    try {
      const data = await db.getAllInspirations(currentUser || undefined,
        !force && lastChainFetch > 0 && Date.now() - lastChainFetch < CACHE_TTL ? chains : undefined);
      if (sequence !== inspirationLoadSeqRef.current) return;
      setInspirationsCache(data);
      setLastInspirationFetch(Date.now());
    } catch (e) {
      if (sequence !== inspirationLoadSeqRef.current) return;
      setInspirationsError('收藏库加载失败，请稍后重试');
      console.error('加载收藏库失败', e);
      notify('收藏库加载失败，请稍后重试', 'error');
    }
  });

  useEffect(() => {
    if (!currentUser) return;
    const updateCollectionSnapshot = () => {
      setInspirationsCache(collectionSnapshot());
      setInspirationsError('');
      setLastInspirationFetch(Date.now());
    };
    if (collectionRevision()) updateCollectionSnapshot();
    const unsubscribe = subscribeCollection(updateCollectionSnapshot);
    const refreshAgentChanges = (event: Event) => {
      const { resource, action } = (event as CustomEvent).detail || {};
      if (resource === 'roll_blocklist' || action === 'delete_artist') publishWorkspaceSync('roll-blocklist');
      if (resource === 'style_roll' || action === 'delete_roll_experiment') { publishWorkspaceSync('style-roll'); return; }
      if (action === 'run_roll_series' || action === 'run_roll_round' || action === 'generate_roll_pending') return;
      void refreshData(true);
      void loadInspirations(true);
      publishWorkspaceSync('chains', { action: 'agent' });
      publishWorkspaceSync('inspirations', { action: 'agent' });
    };
    window.addEventListener('nai-project-data-changed', refreshAgentChanges);
    // 共享收藏已加载时，同窗口写入已通过 subscribeCollection 更新完整快照；
    // 事件只需同步快照，不能强制重读整库并覆盖刚保存的收藏。
    const refreshCollection = () => {
      if (collectionRevision()) updateCollectionSnapshot();
      else void loadInspirations(true);
    };
    window.addEventListener('nai-collection-changed', refreshCollection);
    const onCoverChanged = (event: Event) => {
      const detail = (event as CustomEvent<{ chainId?: string; previewImage?: string }>).detail;
      if (!detail?.chainId || typeof detail.previewImage !== 'string' || !detail.previewImage) return;
      setChains(current => current.map(chain => chain.id === detail.chainId
        ? { ...chain, previewImage: detail.previewImage, updatedAt: Date.now() }
        : chain));
      publishWorkspaceSync('chains', { action: 'cover', id: detail.chainId });
    };
    window.addEventListener(PROMPT_LIBRARY_COVER_CHANGED, onCoverChanged);

    // 多个 localhost:3000 浏览器窗口/标签页之间实时同步核心数据域（防抖合并突发写操作）。
    let chainsSyncTimer: ReturnType<typeof setTimeout> | null = null;
    let inspirationsSyncTimer: ReturnType<typeof setTimeout> | null = null;
    let dirsSyncTimer: ReturnType<typeof setTimeout> | null = null;
    const unsubChainsSync = subscribeWorkspaceSync('chains', () => {
      if (chainsSyncTimer) clearTimeout(chainsSyncTimer);
      chainsSyncTimer = setTimeout(() => { void refreshData(true); }, 150);
    });
    const scheduleInspirationsRefresh = () => {
      if (inspirationsSyncTimer) clearTimeout(inspirationsSyncTimer);
      inspirationsSyncTimer = setTimeout(() => { void loadInspirations(true); }, 150);
    };
    const unsubInspirationsSync = subscribeWorkspaceSync('inspirations', scheduleInspirationsRefresh);
    const unsubCollectionSync = subscribeWorkspaceSync('collection', scheduleInspirationsRefresh);
    const unsubDirsSync = subscribeWorkspaceSync('prompt-library-dirs', () => {
      if (dirsSyncTimer) clearTimeout(dirsSyncTimer);
      dirsSyncTimer = setTimeout(() => { void reloadLibraryDirectories(); }, 150);
    });

    return () => {
      unsubscribe();
      unsubChainsSync();
      unsubInspirationsSync();
      unsubCollectionSync();
      unsubDirsSync();
      if (chainsSyncTimer) clearTimeout(chainsSyncTimer);
      if (inspirationsSyncTimer) clearTimeout(inspirationsSyncTimer);
      if (dirsSyncTimer) clearTimeout(dirsSyncTimer);
      window.removeEventListener('nai-project-data-changed', refreshAgentChanges);
      window.removeEventListener('nai-collection-changed', refreshCollection);
      window.removeEventListener(PROMPT_LIBRARY_COVER_CHANGED, onCoverChanged);
    };
  }, [currentUser]);

  useEffect(() => {
    const query = window.matchMedia('(prefers-color-scheme: dark)');
    const update = () => setSystemDark(query.matches);
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);

  useLayoutEffect(() => {
    applyAppearancePreferences({ ...appearancePreferences, galleryPointerTilt: false }, isDark);
    saveAppearancePreferences(appearancePreferences);
  }, [appearancePreferences, isDark]);

  // 桌面版原生控件（文件面板、菜单、滚动条）跟随应用内明暗选择，而不只是系统设置。
  useEffect(() => { void desktopShell()?.setTheme?.(themeMode).catch(() => {}); }, [themeMode]);

  useEffect(() => {
    const onTheme = (event: Event) => setThemeMode((event as CustomEvent<'light' | 'dark' | 'system'>).detail);
    const onSafeMode = (event: Event) => setSafeMode(Boolean((event as CustomEvent<boolean>).detail));
    window.addEventListener('nai-agent-theme-change', onTheme);
    window.addEventListener('nai-agent-safe-mode-change', onSafeMode);
    return () => {
      window.removeEventListener('nai-agent-theme-change', onTheme);
      window.removeEventListener('nai-agent-safe-mode-change', onSafeMode);
    };
  }, []);

  const resetSafeModeReveals = () => {
    document.querySelectorAll<HTMLElement>('[data-safe-revealed="true"]').forEach(target => {
      delete target.dataset.safeRevealed;
    });
    document.querySelectorAll<HTMLElement>('[data-safe-title-revealed="true"]').forEach(title => {
      delete title.dataset.safeTitleRevealed;
    });
    document.querySelectorAll<HTMLElement>('[data-safe-work-revealed="true"]').forEach(work => {
      delete work.dataset.safeWorkRevealed;
    });
  };

  const toggleSafeMode = () => {
    resetSafeModeReveals();
    setSafeMode(enabled => !enabled);
  };

  useEffect(() => {
    localStorage.setItem('nai_safe_mode_startup', String(safeModeStartup));
  }, [safeModeStartup]);

  useEffect(() => {
    localStorage.setItem('nai_safe_mode', String(safeMode));
    localStorage.setItem('nai_safe_mode_hide_titles', String(safeModeHideTitles));
    resetSafeModeReveals();

    if (!safeMode) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') resetSafeModeReveals();
    };
    const handleVisibilityChange = () => {
      if (document.hidden) resetSafeModeReveals();
    };
    let pointerFrame: number | null = null;
    let pointerPosition = { x: 0, y: 0 };
    const handlePointerMove = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse') return;
      pointerPosition = { x: event.clientX, y: event.clientY };
      if (pointerFrame !== null) return;
      pointerFrame = window.requestAnimationFrame(() => {
        pointerFrame = null;
        document.querySelectorAll<HTMLElement>('[data-safe-revealed="true"]').forEach(target => {
          const rect = target.getBoundingClientRect();
          const isInsideImage = pointerPosition.x >= rect.left && pointerPosition.x <= rect.right
            && pointerPosition.y >= rect.top && pointerPosition.y <= rect.bottom;
          if (!isInsideImage) {
            delete target.dataset.safeRevealed;
            const work = target.closest<HTMLElement>('[data-safe-mode-work="true"]');
            if (work) delete work.dataset.safeWorkRevealed;
          }
        });
        document.querySelectorAll<HTMLElement>('[data-safe-title-revealed="true"]').forEach(title => {
          const rect = title.getBoundingClientRect();
          const isInsideTitle = pointerPosition.x >= rect.left && pointerPosition.x <= rect.right
            && pointerPosition.y >= rect.top && pointerPosition.y <= rect.bottom;
          if (!isInsideTitle) delete title.dataset.safeTitleRevealed;
        });
      });
    };

    window.addEventListener('blur', resetSafeModeReveals);
    window.addEventListener('keydown', handleKeyDown);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    document.addEventListener('pointermove', handlePointerMove, true);
    return () => {
      if (pointerFrame !== null) window.cancelAnimationFrame(pointerFrame);
      window.removeEventListener('blur', resetSafeModeReveals);
      window.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      document.removeEventListener('pointermove', handlePointerMove, true);
    };
  }, [safeMode, safeModeHideTitles]);

  useEffect(() => {
    if (safeMode) resetSafeModeReveals();
  }, [view, safeMode]);

  const findSafeModeTarget = (target: Element, clientX: number, clientY: number): HTMLElement | null => {
    if (target instanceof HTMLImageElement) return target;

    const canvasTarget = target.closest<HTMLElement>('[data-safe-mode-canvas="true"]');
    if (canvasTarget && !target.closest<HTMLElement>('button, a, input, textarea, select, [role="button"], [contenteditable="true"]')) {
      return canvasTarget;
    }

    // Interactive controls are a hard lookup boundary. Mobile floating actions
    // (for example Generate) can share a wrapper with a preview thumbnail; the
    // old ancestor walk treated that sibling image as the click target and the
    // safe-mode capture handler swallowed the button click before its onClick
    // could run. Images that actually belong to a button/card still work,
    // because the boundary itself is searched before traversal stops.
    const interactiveBoundary = target.closest<HTMLElement>(
      'button, a, input, textarea, select, [role="button"], [contenteditable="true"]',
    );
    let current: HTMLElement | null = target instanceof HTMLElement ? target : target.parentElement;
    for (let depth = 0; current && depth < 6; depth++, current = current.parentElement) {
      const candidates = Array.from(current.querySelectorAll<HTMLImageElement>('img'))
        .filter(image => {
          const rect = image.getBoundingClientRect();
          return clientX >= rect.left && clientX <= rect.right && clientY >= rect.top && clientY <= rect.bottom;
        })
        .sort((a, b) => {
          const aRect = a.getBoundingClientRect();
          const bRect = b.getBoundingClientRect();
          return aRect.width * aRect.height - bRect.width * bRect.height;
        });
      if (candidates[0]) return candidates[0];
      if (current === interactiveBoundary) break;
    }
    return null;
  };

  const handleSafeModeClickCapture = (event: React.MouseEvent<HTMLDivElement>) => {
    if (!safeMode || !(event.target instanceof Element)) return;
    const title = safeModeHideTitles ? event.target.closest<HTMLElement>('[data-safe-mode-title="true"]') : null;
    if (title) {
      const work = title.closest<HTMLElement>('[data-safe-mode-work="true"]');
      if (title.dataset.safeTitleRevealed === 'true' || work?.dataset.safeWorkRevealed === 'true') return;
      event.preventDefault();
      event.stopPropagation();
      resetSafeModeReveals();
      title.dataset.safeTitleRevealed = 'true';
      return;
    }
    const target = findSafeModeTarget(event.target, event.clientX, event.clientY);
    if (!target) {
      resetSafeModeReveals();
      return;
    }
    if (target.dataset.safeModeIgnore === 'true' || target.dataset.safeRevealed === 'true') return;

    event.preventDefault();
    event.stopPropagation();
    resetSafeModeReveals();
    // SmartImage 会在同一容器内渲染主图 + 渐进升级高清叠加图，CSS 对每张 img
    // 独立判断 data-safe-revealed；只标记一张会导致叠加图残留模糊，必须整组解除。
    const targets: HTMLElement[] = [target];
    if (target instanceof HTMLImageElement && target.parentElement) {
      targets.push(...Array.from(target.parentElement.querySelectorAll<HTMLImageElement>('img')));
    }
    for (const candidate of new Set(targets)) {
      if (candidate.dataset.safeModeIgnore === 'true') continue;
      candidate.dataset.safeRevealed = 'true';
    }
    const work = target.closest<HTMLElement>('[data-safe-mode-work="true"]');
    if (work) work.dataset.safeWorkRevealed = 'true';
  };

  // 桌面端由用户自由控制标签开关，不做人为上限裁剪；手机端维持 4 个视图上限兼顾 Safari 内存。
  const keepViewMounted = (targetView: ViewState) => {
    if (!isKeepAliveView(targetView)) return;
    setMountedViews(prev => {
      const withoutTarget = prev.filter(v => v !== targetView);
      const next = [...withoutTarget, targetView];
      if (!window.matchMedia('(max-width: 767px)').matches) return next;
      return next.length > 4 ? next.slice(next.length - 4) : next;
    });
  };

  const markTabMounted = (tabId: string) => {
    setMountedTabIds(prev => (prev.includes(tabId) ? prev : [...prev, tabId]));
  };

  const makeBlankPlaygroundChain = (draftId: string, title?: string): PromptChain => ({
    id: draftId,
    name: title?.trim() || (draftId === DEFAULT_PLAYGROUND_ID ? '生图实验室' : title || '草稿'),
    description: '临时生图实验',
    userId: currentUser?.id || 'local-owner',
    basePrompt: '',
    negativePrompt: '',
    modules: [],
    params: {
      width: 832, height: 1216, steps: 28, scale: 5, sampler: 'k_euler_ancestral', seed: undefined, qualityToggle: true, ucPreset: 4,
      characters: [createBlankLabCharacter()],
    },
    variableValues: { subject: '' },
    type: 'style',
    tags: [],
    createdAt: Date.now(),
    updatedAt: Date.now(),
  });

  const ensurePlayground = (draftId: string = activePlaygroundId || DEFAULT_PLAYGROUND_ID, title?: string) => {
    setPlaygroundChains(previous => (
      previous[draftId]
        ? previous
        : { ...previous, [draftId]: makeBlankPlaygroundChain(draftId, title) }
    ));
  };

  // 启动恢复时自动确保当前激活草稿已初始化
  useEffect(() => {
    if (!currentUser) return;
    const activeTab = tabsState.tabs.find(tab => tab.id === tabsState.activeTabId);
    if (activeTab?.kind === 'playground' && activeTab.chainId) {
      ensurePlayground(activeTab.chainId, activeTab.title);
    }
  }, [currentUser, tabsState.activeTabId]);

  const confirmCloseEditChain = async (chainId: string): Promise<boolean> => {
    if (!dirtyEditIds[chainId]) return true;
    const editor = editorSaveHandlesRef.current.get(chainId);
    let saved = false;
    if (!await confirmAction({
      rememberKey: 'editor.leave',
      rememberScope: { canSave: Boolean(editor?.canSave) },
      title: '有未保存的修改',
      message: editor?.canSave ? '是否保存当前修改后离开？' : '当前修改尚未保存，离开后将会丢失。',
      confirmLabel: '放弃并离开',
      cancelLabel: '继续编辑',
      tone: 'danger',
      onSave: editor?.canSave ? async () => { saved = (await editorSaveHandlesRef.current.get(chainId)?.save()) ?? false; return saved; } : undefined,
    })) {
      return false;
    }
    setDirtyEditIds(prev => {
      if (!prev[chainId]) return prev;
      const next = { ...prev };
      delete next[chainId];
      return next;
    });
    if (!saved) {
      deleteLabWorkspaceSession(getLabWorkspaceSessionKey(chainId));
      markEditorSessionDiscarded(chainId);
    }
    return true;
  };

  const handleOpenAgent = () => {
    // Agent is a tool overlay, not a destination. Opening it must never trigger
    // the editor navigation guard or discard the page underneath it.
    if (view === 'edit' && selectedId) {
      window.dispatchEvent(new CustomEvent('nai-open-prompt-agent', { detail: { chainId: selectedId } }));
      return;
    }
    const targetDraftId = activePlaygroundId || DEFAULT_PLAYGROUND_ID;
    const targetTabId = makePlaygroundTabId(targetDraftId);
    if (playgroundChains[targetDraftId] && (mountedViews.includes('playground') || mountedTabIds.includes(targetTabId))) {
      window.dispatchEvent(new CustomEvent('nai-open-prompt-agent', { detail: { chainId: targetDraftId } }));
      return;
    }
    ensurePlayground(targetDraftId);
    keepViewMounted('playground');
    markTabMounted(targetTabId);
    setPlaygroundAgentOpenTokens(prev => ({ ...prev, [targetDraftId]: (prev[targetDraftId] || 0) + 1 }));
  };

  const activateTabProjection = (tab: WorkspaceTab, options: { refreshData?: boolean } = {}) => {
    markTabMounted(tab.id);
    if (tab.kind === 'edit' && tab.chainId) {
      setSelectedId(tab.chainId);
      setView('edit');
      return;
    }
    if (tab.kind === 'playground' && tab.chainId) {
      ensurePlayground(tab.chainId, tab.title);
      setActivePlaygroundId(tab.chainId);
      setSelectedId(undefined);
      setView('playground');
      keepViewMounted('playground');
      return;
    }
    const nextView = tab.view as SingletonTabView;
    setSelectedId(undefined);
    setView(nextView);
    keepViewMounted(nextView);
    if (['list', 'characters', 'content-library'].includes(nextView) && options.refreshData !== false) refreshData();
    if (nextView === 'inspiration') loadInspirations();
  };

  const handleActivateTab = useCommittedCallback((tabId: string) => {
    const target = tabsStateRef.current.tabs.find(tab => tab.id === tabId);
    if (!target) return;
    setTabsState(prev => (prev.activeTabId === tabId ? prev : { ...prev, activeTabId: tabId }));
    activateTabProjection(target, { refreshData: false });
  });

  const handleCreateLabDraft = useCommittedCallback(() => {
    const nextTab = createPlaygroundTab({ existingTabs: tabsStateRef.current.tabs });
    const draftId = nextTab.chainId || DEFAULT_PLAYGROUND_ID;
    ensurePlayground(draftId, nextTab.title);
    markTabMounted(nextTab.id);
    setTabsState(prev => openOrActivateTab(prev, nextTab));
    setActivePlaygroundId(draftId);
    setSelectedId(undefined);
    setView('playground');
    keepViewMounted('playground');
  });

  const cleanupClosedTabs = (closedTabs: WorkspaceTab[]) => {
    const closedIds = new Set(closedTabs.map(tab => tab.id));
    setMountedTabIds(prev => prev.filter(id => !closedIds.has(id)));
    for (const tab of closedTabs) {
      if (tab.kind === 'edit' && tab.chainId) {
        editorSaveHandlesRef.current.delete(tab.chainId);
        editDirtySettersRef.current.delete(tab.chainId);
        editSaveRefCallbacksRef.current.delete(tab.chainId);
        setDirtyEditIds(prev => {
          if (!prev[tab.chainId!]) return prev;
          const next = { ...prev };
          delete next[tab.chainId!];
          return next;
        });
      } else if (tab.kind === 'playground' && tab.chainId && tab.chainId !== DEFAULT_PLAYGROUND_ID) {
        deleteLabWorkspaceSession(getLabWorkspaceSessionKey(tab.chainId));
        setPlaygroundChains(prev => {
          if (!prev[tab.chainId!]) return prev;
          const next = { ...prev };
          delete next[tab.chainId!];
          return next;
        });
      }
    }
  };

  const handleCloseTab = useCommittedCallback(async (tabId: string) => {
    const target = tabsStateRef.current.tabs.find(tab => tab.id === tabId);
    if (!target) return;
    if (target.kind === 'edit' && target.chainId && dirtyEditIds[target.chainId]) {
      setTabsState(prev => ({ ...prev, activeTabId: target.id }));
      activateTabProjection(target, { refreshData: false });
      const ok = await confirmCloseEditChain(target.chainId);
      if (!ok) return;
    }
    const nextState = closeTabInState(tabsStateRef.current, tabId, 'list');
    cleanupClosedTabs([target]);
    setTabsState(nextState);
    const nextActive = nextState.tabs.find(tab => tab.id === nextState.activeTabId) || nextState.tabs[0];
    if (nextActive) activateTabProjection(nextActive, { refreshData: false });
  });

  const handleCloseOtherTabs = useCommittedCallback(async (keepTabId: string) => {
    const toClose = tabsStateRef.current.tabs.filter(tab => tab.id !== keepTabId);
    for (const tab of toClose) {
      if (tab.kind === 'edit' && tab.chainId && dirtyEditIds[tab.chainId]) {
        setTabsState(prev => ({ ...prev, activeTabId: tab.id }));
        activateTabProjection(tab, { refreshData: false });
        if (!await confirmCloseEditChain(tab.chainId)) return;
      }
    }
    const nextState = closeOtherTabsInState(tabsStateRef.current, keepTabId);
    cleanupClosedTabs(toClose);
    setTabsState(nextState);
    const nextActive = nextState.tabs.find(tab => tab.id === nextState.activeTabId) || nextState.tabs[0];
    if (nextActive) activateTabProjection(nextActive, { refreshData: false });
  });

  const handleCloseTabsToRight = useCommittedCallback(async (anchorTabId: string) => {
    const anchorIndex = tabsStateRef.current.tabs.findIndex(tab => tab.id === anchorTabId);
    if (anchorIndex < 0) return;
    const toClose = tabsStateRef.current.tabs.slice(anchorIndex + 1);
    for (const tab of toClose) {
      if (tab.kind === 'edit' && tab.chainId && dirtyEditIds[tab.chainId]) {
        setTabsState(prev => ({ ...prev, activeTabId: tab.id }));
        activateTabProjection(tab, { refreshData: false });
        if (!await confirmCloseEditChain(tab.chainId)) return;
      }
    }
    const nextState = closeTabsToRightInState(tabsStateRef.current, anchorTabId);
    cleanupClosedTabs(toClose);
    setTabsState(nextState);
    const nextActive = nextState.tabs.find(tab => tab.id === nextState.activeTabId) || nextState.tabs[0];
    if (nextActive) activateTabProjection(nextActive, { refreshData: false });
  });

  const handleRenameLabDraft = useCommittedCallback((tabId: string, title: string) => {
    const target = tabsStateRef.current.tabs.find(tab => tab.id === tabId);
    if (!target || target.kind !== 'playground' || !target.chainId) return;
    setTabsState(prev => renameTabInState(prev, tabId, title));
    setPlaygroundChains(prev => (
      prev[target.chainId!]
        ? { ...prev, [target.chainId!]: { ...prev[target.chainId!], name: title.trim() } }
        : prev
    ));
  });

  const handleReorderTab = useCommittedCallback((fromTabId: string, toTabId: string) => {
    setTabsState(prev => reorderTabInState(prev, fromTabId, toTabId));
  });

  const handleNavigate = useCommittedCallback(async (newView: ViewState, id?: string, options: { externalImport?: boolean; refreshData?: boolean; skipDirtyGuard?: boolean } = {}) => {
    // 手机端没有多标签保活，离开未保存编辑页时仍弹确认；桌面端编辑页保活在顶栏，切页不打断。
    if (!options.skipDirtyGuard && !desktopTabsEnabled && view === 'edit' && selectedId && dirtyEditIds[selectedId]) {
      const ok = await confirmCloseEditChain(selectedId);
      if (!ok) return;
    }

    // 旧入口统一收进「提示词库」；一键 Roll 仍需要实验室参数作为应用目标。
    setContentRollEntryTarget(null);
    setContentRollOpen(newView === 'content-roll');
    if (newView === 'content-roll') { ensurePlayground(activePlaygroundId); keepViewMounted('playground'); }
    if (newView === 'prompts' || newView === 'content-roll' || newView === 'content-roll-library') {
      if (newView !== 'content-roll') setContentLibrarySection(newView === 'prompts' ? 'items' : 'saved');
      newView = 'content-library';
    }

    // 记录进入实验室前的内容页，供手机端返回箭头使用；实验室内部切换不覆盖该记录。
    if (newView === 'playground' && LAB_ENTRY_VIEWS.includes(view)) lastLabEntryViewRef.current = view;

    if (newView === 'edit' && id) {
      const targetChain = chains.find(chain => chain.id === id);
      const editTab = createEditTab(id, targetChain?.name);
      markTabMounted(editTab.id);
      setTabsState(prev => openOrActivateTab(prev, editTab, { insertAfterActive: true }));
      setSelectedId(id);
      setView('edit');
      return;
    }

    if (newView === 'playground') {
      const preferredDraftId = id && isPlaygroundChainId(id)
        ? id
        : (findTabForPlayground(tabsStateRef.current.tabs, activePlaygroundId)?.chainId
          || tabsStateRef.current.tabs.find(tab => tab.kind === 'playground')?.chainId
          || DEFAULT_PLAYGROUND_ID);
      const existingPlaygroundTab = findTabForPlayground(tabsStateRef.current.tabs, preferredDraftId);
      const playgroundTab = existingPlaygroundTab || createPlaygroundTab({ draftId: preferredDraftId, existingTabs: tabsStateRef.current.tabs });
      ensurePlayground(preferredDraftId, playgroundTab.title);
      markTabMounted(playgroundTab.id);
      setTabsState(prev => openOrActivateTab(prev, playgroundTab));
      setActivePlaygroundId(preferredDraftId);
      setSelectedId(undefined);
      setView('playground');
      keepViewMounted('playground');
      if (options.externalImport) {
        setPlaygroundImportTokens(prev => ({ ...prev, [preferredDraftId]: (prev[preferredDraftId] || 0) + 1 }));
      }
      return;
    }

    if (isSingletonTabView(newView)) {
      const viewTab = createViewTab(newView);
      markTabMounted(viewTab.id);
      setTabsState(prev => openOrActivateTab(prev, viewTab));
    }

    setSelectedId(id);
    setView(newView);
    keepViewMounted(newView);

    // Auto-load data based on view, respecting cache
    if (['list', 'characters', 'content-library', 'prompts'].includes(newView) && options.refreshData !== false) refreshData();
    if (newView === 'inspiration') loadInspirations();

  });
  handleNavigateRef.current = handleNavigate;

  // 足迹页的排行与热力图都落到同一份真实历史；打开时带上筛选并复用历史页已有查询能力。
  const openHistory = (query?: HistoryBrowseQuery) => {
    setHistoryEntry({ query: query || { sort: 'newest' }, token: ++historyEntryTokenRef.current });
    void handleNavigate('history');
  };
  const openArtistLibrary = (name?: string) => {
    setLibraryEntry({ query: name || '', token: ++libraryEntryTokenRef.current });
    void handleNavigate('library');
  };
  const openRollWithArtists = (tags: string[]) => {
    setRollPinnedEntry({ tags, token: ++rollPinnedTokenRef.current });
    void handleNavigate('roll');
  };

  const handleUpdatePlaygroundChain = useCallback(async (id: string, updates: Partial<PromptChain>) => {
    setPlaygroundChains(prev => {
      const existing = prev[id];
      if (!existing) return prev;
      return { ...prev, [id]: { ...existing, ...updates } };
    });
  }, []);

  // 按计划更新角色及全局分栏，保留旧正文和撤销快照。
  const handleApplyContentRoll = async (plan: ContentRollApplyPlan): Promise<boolean> => {
    /* 先确保实验室这个伪链存在，并以默认参数为基底 —— 否则「从没进过实验室」时写入的 params 会缺模型/尺寸等字段 */
    const targetDraftId = activePlaygroundId || DEFAULT_PLAYGROUND_ID;
    ensurePlayground(targetDraftId);
    const params = playgroundChain?.params || LAB_DEFAULT_PARAMS;
    const subject = playgroundChain?.variableValues?.subject ?? mergePromptSections(params._promptSections);
    const writesGlobal = Object.keys(plan.globalSections).length > 0;
    const base = writesGlobal ? { ...params, _promptSections: resolvePromptSections(params._promptSections, subject) } : params;
    const result = applyContentRollToParams(base, plan, createUuid);
    setContentRollUndo({ params, subject, createdRoleId: result.createdRoleId });
    /* 分区与「主体正文」必须一起提交：resolvePromptSections 要求两者一致，否则场景/镜头会被判为不匹配而回落到补充栏 */
    const merged = mergePromptSections(result.params._promptSections);
    /* 主体正文在 chain.variableValues.subject 上（分区在 params 上），两者必须一起提交 */
    await handleUpdatePlaygroundChain(targetDraftId, {
      params: result.params,
      variableValues: { ...(playgroundChain?.variableValues || {}), subject: writesGlobal ? merged : subject },
    });
    setContentRollRevision(value => value + 1);
    return true;
  };
  /* 存为 Roll 内容：字段白名单在 contentSnapshotOf 里，始终落成提示词库组合（type: 'preset'），不耦合角色库。 */
  const handleSaveContentRoll = async (name: string, picks: Record<string, unknown>, seed: string, seeds: Record<string, string>, copy = false, tags: string[] = []) => {
    const savedTags = parsePromptLibraryTags(tags.join(','));
    const typedPicks = libraryPicksWithSources(picks as Parameters<typeof libraryPicksWithSources>[0]);
    const snapshot = contentSnapshotOf({ picks: typedPicks, seed, seeds, checks: {}, locked: {} } as never, new Date().toISOString());
    if (!snapshot) throw new Error(t('这一组没有可保存的内容'));
    if (contentRollEditId && !copy) {
      const existing = chains.find(item => item.id === contentRollEditId);
      if (!existing) throw new Error(t('原组合已不存在，请另存为新组合'));
      await handleUpdateChain(existing.id, { name, tags: replaceCustomChainTags(existing.tags, savedTags), params: { ...existing.params, _rollContentSnapshot: snapshot } as NAIParams });
      return existing.id;
    }
    /* 稳定操作标识：重复点击 / 网络重试复用同一条记录，不产生重复 */
    const operationId = stableOperationId('content-roll', { name, seed, picks, tags: savedTags });
    const existingId = contentRollSaveIndexRef.current.get(operationId);
    if (existingId) {
      const existing = chains.find(item => item.id === existingId);
      await handleUpdateChain(existingId, { name, tags: replaceCustomChainTags(existing?.tags, savedTags), params: { ...existing?.params, _rollContentSnapshot: snapshot } as unknown as NAIParams });
      return existingId;
    }
    const source = contentRollSourceRef.current;
    const sourceParams = { ...(source?.params || {}) } as Record<string, unknown>;
    const created = await createLibraryChain(name, source?.description || t('搭配保存的内容组合'), 'preset', {
      tags: replaceCustomChainTags(source?.tags, savedTags),
      previewImage: source?.previewImage,
      params: { ...sourceParams, _rollContentSnapshot: snapshot } as unknown as NAIParams,
    });
    contentRollSaveIndexRef.current.set(operationId, created);
    return created;
  };
  /**
   * 一键 Roll 的内容写进风格串：新建一条，或写进已有串的对应分栏。
   * 写完清掉目标串的编辑器草稿——否则旧草稿会在自动保存时把这些分栏覆盖回「补充」。
   */
  const handleWriteContentRollToChain = async (payload: {
    name: string;
    chain: PromptChain | null;
    params: NAIParams;
    variableValues: Record<string, string>;
  }) => {
    if (payload.chain) {
      await handleUpdateChain(payload.chain.id, { params: payload.params, variableValues: payload.variableValues });
      deleteLabWorkspaceSession(getLabWorkspaceSessionKey(payload.chain.id));
      notify(t('已写入风格串「{0}」，打开该串即可看到分栏', [payload.chain.name]));
      return payload.chain.id;
    }
    const created = await createLibraryChain(payload.name, t('来自一键 Roll 内容'), 'style', {
      params: payload.params,
      variableValues: payload.variableValues,
    });
    notify(t('已新建风格串「{0}」', [payload.name]));
    return created;
  };
  /**
   * 从提示词库载入一组：用**白名单读取**还原（分类负面、约束备注、来源快照都恢复），
   * 而不是只取第一角色的 sections —— 那样会把负面与约束丢掉。
   */
  const handleLoadContentRoll = (chain: PromptChain, selectedRole?: number, options?: { saveAsNew?: boolean }) => {
    contentRollSourceRef.current = chain;
    /* 另存／旧多人组合清空编辑 id。 */
    setContentRollEditId(options?.saveAsNew ? '' : (chain.id || ''));
    if (!chain.id) { setContentRollSeed({ picks: {}, seed: chain.name || t('新组合'), seeds: {}, sourceText: chain.basePrompt, tags: getCustomChainTags(chain.tags) }); void handleNavigate('content-roll'); return; }
    const read = contentRead((chain.params as { _rollContentSnapshot?: unknown } | undefined)?._rollContentSnapshot);
    if (!read.ok) {
      notify(t('这条记录不能按纯内容载入'), 'error');
      return;
    }
    if (read.roles.length > 1 && selectedRole === undefined) { notify(t('请先选择组合中的角色'), 'error'); return; }
    if (read.roles.length > 1 || options?.saveAsNew) setContentRollEditId('');
    const picks = combinationPicks(chain, selectedRole || 0);
    setContentRollSeed({
      picks, seed: chain.name, seeds: {},
      tags: options?.saveAsNew ? [] : getCustomChainTags(chain.tags),
    });
    void handleNavigate('content-roll');
  };

  const handleUseLibraryEntry = useCommittedCallback((entry: PromptChain) => {
    ensurePlayground();
    keepViewMounted('playground');
    setLibraryUseEntry(entry);
  });
  const editLibraryEntry = (entry: PromptChain) => {
    if (librarySectionOf(entry) === 'saved') {
      const read = contentRead((entry.params as { _rollContentSnapshot?: unknown })?._rollContentSnapshot);
      if (read.roles.length <= 1) { handleLoadContentRoll(entry); return; }
    }
    setLibraryEditEntry(entry);
  };

  /* 实验室入口固定落点，面板内只选择参与分类。 */
  const handleContentRollForRole = useCommittedCallback((index: number) => {
    const character = (playgroundChain?.params?.characters || [])[index];
    if (!character) return;
    setContentRollEntryTarget({ mode: 'existing', id: String(character.id) });
    setContentRollOpen(true);
    keepViewMounted('content-library');
    setView('content-library');
  });
  const handleContentRollForGlobal = useCommittedCallback(() => {
    setContentRollEntryTarget({ mode: 'global' });
    setContentRollOpen(true);
    keepViewMounted('content-library');
    setView('content-library');
  });

  const handleUndoContentRoll = async (): Promise<boolean> => {
    if (!contentRollUndo) return false;
    const restored = undoContentRollApply(playgroundChain?.params, contentRollUndo.params, contentRollUndo.createdRoleId);
    /* 正文与分区必须一起回滚：resolvePromptSections 要求两者一致，否则场景/镜头会被判为不匹配而回落。
       注意：应用前的正文可能是**空串**，也要照样写回 —— 用真值判断会漏掉这种情况，留下新正文。 */
    const restoredSubject = contentRollUndo.subject;
    setContentRollUndo(null);
    await handleUpdatePlaygroundChain(activePlaygroundId || DEFAULT_PLAYGROUND_ID, {
      params: restored,
      variableValues: { ...(playgroundChain?.variableValues || {}), subject: restoredSubject },
    });
    setContentRollRevision(value => value + 1);
    return true;
  };

  const prependCreatedChain = useCommittedCallback((saved: PromptChain) => {
    recentCreatedChainsRef.current.set(saved.id, { chain: saved, revision: ++chainCreateRevisionRef.current });
    setChains(current => [saved, ...current.filter(item => item.id !== saved.id)]);
    setLastChainFetch(prev => (prev > 0 ? Date.now() : 0));
  });

  // 按服务端回执或本地已知字段增量更新单条/多条链，避免单次保存触发全量重拉。
  const patchChainsInState = useCommittedCallback((
    patches: Array<{
      id: string;
      updates: Partial<PromptChain>;
      serverMeta?: { updatedAt?: number | null; previewImage?: string | null; coverHistoryId?: string | null; params?: PromptChain['params']; tags?: string[] } | void;
    }>,
  ): boolean => {
    if (!patches.length) return true;
    const byId = new Map(patches.map(patch => [patch.id, patch]));
    const existingIds = new Set(chains.map(chain => chain.id));
    let allFound = true;
    for (const id of byId.keys()) {
      if (!existingIds.has(id)) {
        allFound = false;
        break;
      }
    }
    setChains(current => {
      const updated: PromptChain[] = [];
      const rest: PromptChain[] = [];
      for (const chain of current) {
        const patch = byId.get(chain.id);
        if (!patch) {
          rest.push(chain);
          continue;
        }
        const meta = patch.serverMeta;
        const nextPreview = meta && meta.previewImage !== undefined
          ? (meta.previewImage ?? undefined)
          : patch.updates.previewImage !== undefined
            ? (patch.updates.previewImage && patch.updates.previewImage.startsWith('blob:') ? chain.previewImage : patch.updates.previewImage)
            : chain.previewImage;
        const nextTags = meta && meta.tags !== undefined
          ? meta.tags
          : patch.updates.tags !== undefined
            ? patch.updates.tags
            : chain.tags;
        const nextParams = meta && meta.params !== undefined
          ? meta.params
          : patch.updates.params !== undefined
            ? patch.updates.params
            : chain.params;
        const nextUpdatedAt = meta && meta.updatedAt != null
          ? meta.updatedAt
          : Math.max(Number(chain.updatedAt || 0) + 1, Date.now());
        const next: PromptChain = {
          ...chain,
          ...patch.updates,
          previewImage: nextPreview,
          coverHistoryId: meta && meta.coverHistoryId !== undefined ? meta.coverHistoryId ?? undefined
            : nextPreview === chain.previewImage ? chain.coverHistoryId : patch.updates.coverHistoryId,
          tags: nextTags,
          params: nextParams,
          updatedAt: nextUpdatedAt,
        };
        const recent = recentCreatedChainsRef.current.get(chain.id);
        if (recent) recentCreatedChainsRef.current.set(chain.id, { ...recent, chain: next });
        updated.push(next);
      }
      if (!updated.length) return current;
      updated.sort((a, b) => Number(b.updatedAt || 0) - Number(a.updatedAt || 0));
      return [...updated, ...rest];
    });
    return allFound;
  });

  const handleCreateChain = useCommittedCallback(async (name: string, desc: string, type: ChainType, folderId?: string) => {
    setLoading(true);
    try {
      const saved = await db.createChainWithData(name, desc, undefined, type);
      const newId = saved.id;
      if (type === 'style' && folderId) {
        try {
          const folders = readChainFolders(await api.get('/chain-folders', { cache: 'no-store' }));
          await saveChainFolders({ ...folders, assignments: { ...folders.assignments, [newId]: [folderId] } });
        } catch { notify('风格串已创建，但设置文件夹失败；请在列表中重新设置', 'error'); }
      }
      prependCreatedChain(saved);
      handleNavigate('edit', newId);
    } catch (e) {
      console.error('创建风格串失败', e);
      notify('创建失败，请稍后重试', 'error');
    } finally {
      setLoading(false);
    }
  });

  const createLibraryChain = useCommittedCallback(async (name: string, description: string, type: ChainType, data?: Partial<PromptChain>, creationId?: string) => {
    const saved = creationId
      ? await db.createChainWithData(name, description, data, type, creationId)
      : await db.createChainWithData(name, description, data, type);
    prependCreatedChain(saved);
    return saved.id;
  });

  const handleForkChain = useCommittedCallback(async (
    chain: PromptChain,
    targetType?: ChainType,
    options?: { linkImageIds?: string[]; sourceDraftId?: string },
  ) => {
    const finalType = targetType || chain.type;
    const isFromPlayground = isPlaygroundChainId(chain.id);
    const name = chain.name + (isFromPlayground ? '' : ' (Fork)');
    try {
      const saved = await db.createChainWithData(name, chain.description, chain, finalType); // Persist type on fork
      const newId = saved.id;
      const linkedIds = options?.linkImageIds?.filter(Boolean) || [];
      let linkedCount = 0;
      if (finalType === 'style' && linkedIds.length > 0) {
        try {
          const linked = await localHistory.linkToSourceChain(linkedIds, { id: newId, name });
          linkedCount = linked.updatedCount;
        } catch (linkError) {
          console.warn('归并试跑图到新建风格串失败:', linkError);
        }
      }
      prependCreatedChain(saved);
      if (isFromPlayground && finalType === 'style') {
        const sourceDraftId = options?.sourceDraftId || chain.id;
        const sourceTabId = makePlaygroundTabId(sourceDraftId);
        const newEditTab = createEditTab(newId, name);
        if (sourceDraftId !== DEFAULT_PLAYGROUND_ID) {
          deleteLabWorkspaceSession(getLabWorkspaceSessionKey(sourceDraftId));
          setPlaygroundChains(prev => {
            if (!prev[sourceDraftId]) return prev;
            const next = { ...prev };
            delete next[sourceDraftId];
            return next;
          });
        }
        markTabMounted(newEditTab.id);
        setMountedTabIds(prev => prev.filter(id => id !== sourceTabId));
        setTabsState(prev => replaceTabInState(prev, sourceTabId, newEditTab));
        setSelectedId(newId);
        setView('edit');
        notify(
          linkedCount > 0
            ? t('已存为风格串「{0}」，并带入 {1} 张试跑图', [name, linkedCount])
            : t('已存为风格串「{0}」', [name]),
        );
        return;
      }
      notify(finalType === 'character' ? '已保存到角色库' : '已保存到风格串');
      const targetView = finalType === 'character' ? 'characters' : 'list';
      if (chain.id) {
        setDirtyEditIds(prev => {
          if (!prev[chain.id]) return prev;
          const next = { ...prev };
          delete next[chain.id];
          return next;
        });
      }
      void handleNavigate(targetView, undefined, { refreshData: false, skipDirtyGuard: true });
    } catch (e) {
      console.error('Fork 风格串失败', e);
      throw e;
    }
  });

  const handleMergeToStyleChain = useCommittedCallback(async (
    targetChainId: string,
    options: { linkImageIds: string[]; updateChain?: Partial<PromptChain>; sourceDraftId: string },
  ) => {
    const targetChain = chains.find(item => item.id === targetChainId);
    if (!targetChain) throw new Error(t('目标风格串不存在'));
    let linkedCount = 0;
    if (options.linkImageIds.length > 0) {
      const result = await localHistory.linkToSourceChain(options.linkImageIds, { id: targetChain.id, name: targetChain.name });
      linkedCount = result.updatedCount;
    }
    if (options.updateChain) {
      await handleUpdateChain(targetChain.id, options.updateChain);
    }
    const message = linkedCount > 0
      ? t('已将 {0} 张试跑图归入「{1}」', [linkedCount, targetChain.name])
      : t('已更新风格串「{0}」', [targetChain.name]);
    notify(message, 'success', {
      action: {
        label: t('打开风格串'),
        onClick: () => { void handleNavigate('edit', targetChain.id); },
      },
    });
  });

  const handleSaveCharacterToLibrary = useCommittedCallback(async (chain: PromptChain) => {
    const saved = await db.createChainWithData(chain.name, chain.description, chain, 'character');
    prependCreatedChain(saved);
  });

  const handleUpdateChain = useCommittedCallback(async (id: string, updates: Partial<PromptChain>) => {
    try {
      const existing = chains.find(chain => chain.id === id);
      const renamedCustomCharacter = existing?.type === 'character'
        && !existing.tags?.includes('__character_catalog__')
        && typeof updates.name === 'string'
        && updates.name.trim()
        && updates.name.trim() !== existing.name;
      const serverMeta = await db.updateChain(id, updates);
      const patches: Array<{ id: string; updates: Partial<PromptChain>; serverMeta?: typeof serverMeta }> = [
        { id, updates, serverMeta },
      ];
      if (renamedCustomCharacter) {
        const from = existing!.name;
        const to = updates.name!.trim();
        for (const patch of promptLibraryCategoryUpdates(chains, from, to)) {
          if (patch.id === id) continue;
          const patchMeta = await db.updateChain(patch.id, { tags: patch.tags });
          patches.push({ id: patch.id, updates: { tags: patch.tags }, serverMeta: patchMeta });
        }
        setLibraryCategoryChange(previous => ({ from, to, token: (previous?.token || 0) + 1 }));
      }
      const patchedAll = patchChainsInState(patches);
      // 本地缺少目标条目时回退一次条件刷新，确保列表状态一致。
      if (!patchedAll) await refreshData(true);
    } catch (e) {
      console.error('保存风格串失败', e);
      throw e;
    }
  });

  const handleCreateChainFromAitag = useCommittedCallback(async (chain: PromptChain, options?: { openEditor?: boolean }) => {
    const entrySession = viewSessionRef.current;
    const saved = await db.createChainWithData(chain.name, chain.description, chain, 'style');
    recentCreatedChainsRef.current.set(saved.id, { chain: saved, revision: ++chainCreateRevisionRef.current });
    setChains(current => [saved, ...current.filter(item => item.id !== saved.id)]);
    setLastChainFetch(0);
    // 保存期间主动离开来源页时保留用户的位置；当前页保存则等待实际导航完成。
    if (options?.openEditor !== false && viewSessionRef.current === entrySession) {
      await handleNavigateRef.current('edit', saved.id);
    }
  });

  const closeDeletedEditTabs = (deletedIds: Iterable<string>) => {
    const deletedSet = new Set(deletedIds);
    if (!deletedSet.size) return;
    const removedTabs = tabsStateRef.current.tabs.filter(tab => tab.kind === 'edit' && tab.chainId && deletedSet.has(tab.chainId));
    if (!removedTabs.length) return;
    cleanupClosedTabs(removedTabs);
    let nextState = tabsStateRef.current;
    for (const tab of removedTabs) {
      nextState = closeTabInState(nextState, tab.id, 'list');
    }
    setTabsState(nextState);
    const activeRemoved = removedTabs.some(tab => tab.id === tabsStateRef.current.activeTabId);
    if (activeRemoved) {
      const nextActive = nextState.tabs.find(tab => tab.id === nextState.activeTabId) || nextState.tabs[0];
      if (nextActive) activateTabProjection(nextActive, { refreshData: false });
    }
  };

  const handleDelete = useCommittedCallback(async (id: string) => {
    setLoading(true);
    try {
      await db.deleteChain(id);
      recentCreatedChainsRef.current.delete(id);
      setChains(current => current.filter(item => item.id !== id));
      setLastChainFetch(0);
      closeDeletedEditTabs([id]);
    } catch (e) {
      console.error('删除风格串失败', e);
      throw e;
    } finally {
      // Stay on current list view
      setLoading(false);
    }
  });

  const handleDeleteLibraryEntry = useCommittedCallback(async (chain: PromptChain) => {
    if (!await confirmAction({
      title: t('删除“{0}”？', [chain.name || t('未命名')]),
      message: t('将永久删除这条提示词记录及其封面、参考图引用，其他历史原图保留。此操作无法撤销。'),
      confirmLabel: t('确认删除'),
      tone: 'danger',
    })) return;
    await handleDelete(chain.id);
  });

  const handleBulkDelete = useCommittedCallback(async (ids: string[], onProgress: (completed: number) => void) => {
    if (typeof db.bulkDeleteChains === 'function') {
      let result: { deletedIds: string[]; deniedIds: string[]; errorCount: number } | null = null;
      try {
        result = await db.bulkDeleteChains(ids, onProgress);
      } catch {
        result = null;
      }
      if (result) {
        const deletedSet = new Set(result.deletedIds);
        if (deletedSet.size) {
          for (const id of deletedSet) recentCreatedChainsRef.current.delete(id);
          setChains(current => current.filter(item => !deletedSet.has(item.id)));
          setLastChainFetch(0);
          closeDeletedEditTabs(deletedSet);
        }
        // 无异常时直接按后端确认结果移除本地条目，避免删除后阻塞等待重拉全库。
        if (result.errorCount === 0) {
          return { remainingIds: ids.filter(id => !deletedSet.has(id)), errorCount: 0 };
        }
      }
      // 回执丢失或存在部分清理异常时，回读真实列表核对剩余项。
      const snapshot = await refreshData(true);
      if (!snapshot) throw new Error(t('删除已提交，但列表刷新失败，请刷新后核对结果'));
      const existing = new Set(snapshot.map(chain => chain.id));
      return {
        remainingIds: ids.filter(id => existing.has(id)),
        errorCount: result ? result.errorCount : 1,
      };
    }
    let errorCount = 0;
    for (const [index, id] of ids.entries()) {
      try { await db.deleteChain(id); } catch { errorCount++; }
      onProgress(index + 1);
    }
    // 删除回执丢失或图片清理失败时，条目可能已删除；只按实际回读保留选择。
    const snapshot = await refreshData(true);
    if (!snapshot) throw new Error(t('删除已提交，但列表刷新失败，请刷新后核对结果'));
    const existing = new Set(snapshot.map(chain => chain.id));
    return { remainingIds: ids.filter(id => existing.has(id)), errorCount };
  });

  const handleMoveLibraryEntriesToDirectory = async (ids: string[], targetDirectoryId: string) => {
    if (!libraryDirectories) return;
    const targets = ids
      .map(id => chains.find(chain => chain.id === id))
      .filter((chain): chain is PromptChain => Boolean(chain));
    if (!targets.length) return;
    const patches: Array<{ id: string; updates: Partial<PromptChain>; serverMeta?: Awaited<ReturnType<typeof db.updateChain>> }> = [];
    try {
      for (const chain of targets) {
        const updates = buildDirectoryMoveUpdates(chain, [targetDirectoryId], libraryDirectories);
        const serverMeta = await db.updateChain(chain.id, updates);
        patches.push({ id: chain.id, updates, serverMeta });
      }
      if (!patchChainsInState(patches)) await refreshData(true);
      const folderName = getPromptLibraryDirectoryPath(libraryDirectories, targetDirectoryId).map(node => node.name).join(' / ') || targetDirectoryId;
      notify(t('已移动 {0} 条到「{1}」', [patches.length, folderName]));
    } catch (error) {
      if (patches.length && !patchChainsInState(patches)) await refreshData(true).catch(() => {});
      notify(error instanceof Error ? t(error.message) : t('保存失败，请稍后重试'), 'error');
    }
  };

  const handleBatchUpdateLibraryDirectories = async (ids: string[], changes: Record<string, boolean>) => {
    if (!libraryDirectories || !Object.keys(changes).length) return;
    const targets = ids
      .map(id => chains.find(chain => chain.id === id))
      .filter((chain): chain is PromptChain => Boolean(chain));
    if (!targets.length) return;
    const patches: Array<{ id: string; updates: Partial<PromptChain>; serverMeta?: Awaited<ReturnType<typeof db.updateChain>> }> = [];
    try {
      for (const chain of targets) {
        const next = new Set(getPromptLibraryEntryDirectoryIds(chain, libraryDirectories));
        for (const [dirId, checked] of Object.entries(changes)) {
          if (checked) next.add(dirId);
          else next.delete(dirId);
        }
        const updates = buildDirectoryMoveUpdates(chain, [...next], libraryDirectories);
        const serverMeta = await db.updateChain(chain.id, updates);
        patches.push({ id: chain.id, updates, serverMeta });
      }
      if (!patchChainsInState(patches)) await refreshData(true);
      notify(t('已保存'));
    } catch (error) {
      if (patches.length && !patchChainsInState(patches)) await refreshData(true).catch(() => {});
      throw error;
    }
  };

  const handleBatchUpdateLibraryTags = async (ids: string[], tags: string[]) => {
    const targets = ids
      .map(id => chains.find(chain => chain.id === id))
      .filter((chain): chain is PromptChain => Boolean(chain));
    if (!targets.length) return;
    const patches: Array<{ id: string; updates: Partial<PromptChain>; serverMeta?: Awaited<ReturnType<typeof db.updateChain>> }> = [];
    for (const chain of targets) {
      const updates = { tags: replaceCustomChainTags(chain.tags, tags) };
      const serverMeta = await db.updateChain(chain.id, updates);
      patches.push({ id: chain.id, updates, serverMeta });
    }
    if (!patchChainsInState(patches)) await refreshData(true);
    notify(t('标签已更新'));
  };

  const applyLibraryCategoryTreeState = (tree: PromptLibraryCategoryTreeState) => {
    ++directoryLoadRevision.current;
    ++categoryRevisionRef.current;
    setLibraryCategoryTree(tree);
    setLibraryCategoryNames(tree.nodes.map(node => node.name));
    setLibraryDirectoriesError('');
  };

  const handleCreateLibraryCategory = useCommittedCallback(async (name: string, parentId: string | null) => {
    if (categoryActionPending.current) return;
    categoryActionPending.current = true; setCategoriesBusy(true);
    ++directoryLoadRevision.current;
    ++categoryRevisionRef.current;
    try {
      const result = await createPromptLibraryCategory(name, parentId);
      applyLibraryCategoryTreeState(result.tree);
      if (!result.ok) {
        await reloadLibraryDirectories().catch(() => {});
        throw new Error(result.failedItems[0]?.error || t('保存失败，请稍后重试'));
      }
      notify(t('已保存'));
    } catch (error) {
      await reloadLibraryDirectories().catch(() => {});
      throw error;
    } finally { categoryActionPending.current = false; setCategoriesBusy(false); }
  });

  const handleUpdateLibraryCategory = useCommittedCallback(async (id: string, patch: { name?: string; parentId?: string | null }) => {
    if (categoryActionPending.current) return;
    categoryActionPending.current = true; setCategoriesBusy(true);
    ++directoryLoadRevision.current;
    ++categoryRevisionRef.current;
    try {
      const result = await updatePromptLibraryCategory(id, patch);
      applyLibraryCategoryTreeState(result.tree);
      const nextName = typeof patch.name === 'string' && patch.name.trim() ? patch.name.trim() : id;
      const renamed = nextName !== id;
      if (renamed && result.ok) {
        const patches = promptLibraryCategoryUpdates(chains, id, nextName).map(item => ({ id: item.id, updates: { tags: item.tags } }));
        if ((patches.length && !patchChainsInState(patches)) || (result.completedIds.length && patches.length < result.completedIds.length)) {
          await refreshData(true);
        }
        setLibraryCategoryChange(previous => ({ from: id, to: nextName, token: (previous?.token || 0) + 1 }));
      } else if (renamed || !result.ok) {
        await refreshData(true).catch(() => {});
      }
      if (!result.ok) {
        await reloadLibraryDirectories().catch(() => {});
        throw new Error(result.failedItems[0]?.error || t('保存失败，请稍后重试'));
      }
      notify(t('已保存'));
    } catch (error) {
      await reloadLibraryDirectories().catch(() => {});
      throw error;
    } finally { categoryActionPending.current = false; setCategoriesBusy(false); }
  });

  const handleDeleteLibraryCategory = useCommittedCallback(async (id: string) => {
    if (categoryActionPending.current) return;
    categoryActionPending.current = true; setCategoriesBusy(true);
    ++directoryLoadRevision.current;
    ++categoryRevisionRef.current;
    try {
      const result = await deletePromptLibraryCategory(id);
      applyLibraryCategoryTreeState(result.tree);
      if (result.ok && result.completedIds.length) {
        const completedSet = new Set(result.completedIds);
        const patches = chains
          .filter(chain => completedSet.has(chain.id))
          .map(chain => ({ id: chain.id, updates: { tags: (chain.tags || []).filter(tag => tag.trim() !== id) } }));
        if (patches.length < result.completedIds.length || !patchChainsInState(patches)) await refreshData(true);
      } else if (!result.ok) {
        await refreshData(true).catch(() => {});
        await reloadLibraryDirectories().catch(() => {});
        throw new Error(result.failedItems[0]?.error || t('保存失败，请稍后重试'));
      }
      notify(t('已保存'));
    } catch (error) {
      await reloadLibraryDirectories().catch(() => {});
      throw error;
    } finally { categoryActionPending.current = false; setCategoriesBusy(false); }
  });

  const handleMoveCombinationsToCategory = useCommittedCallback(async (ids: string[], targetCategoryId: string) => {
    const targetIds = [...new Set(ids)];
    if (!targetIds.length || categoryActionPending.current) return;
    categoryActionPending.current = true; setCategoriesBusy(true);
    ++directoryLoadRevision.current;
    ++categoryRevisionRef.current;
    try {
      const result = await updatePromptLibraryCategoryMemberships(targetIds, [targetCategoryId], []);
      applyLibraryCategoryTreeState(result.tree);
      if (result.completedIds.length) {
        const completedSet = new Set(result.completedIds);
        const patches = chains
          .filter(chain => completedSet.has(chain.id))
          .map(chain => ({ id: chain.id, updates: { tags: [...new Set([...(chain.tags || []), targetCategoryId])] } }));
        if (patches.length < result.completedIds.length || !patchChainsInState(patches)) await refreshData(true);
      }
      if (!result.ok) {
        await refreshData(true).catch(() => {});
        await reloadLibraryDirectories().catch(() => {});
        throw new Error(result.failedItems[0]?.error || t('保存失败，请稍后重试'));
      }
      const folderName = promptLibraryCategoryLabel(result.tree, targetCategoryId);
      notify(t('已移动 {0} 条到「{1}」', [result.completedIds.length, folderName]));
    } catch (error) {
      await reloadLibraryDirectories().catch(() => {});
      throw error;
    } finally { categoryActionPending.current = false; setCategoriesBusy(false); }
  });

  const getSelectedChain = () => chains.find(c => c.id === selectedId);
  const handleReturnFromEditor = useCommittedCallback(() => {
    const selectedChain = getSelectedChain();
    // 传 id 作为 returnTargetId：
    // 1. 确保列表渲染批次（visibleCount）包含该卡片及之前的所有卡片，保证容器拥有足够的高度恢复原滚动位置；
    // 2. useKeepAliveScrollRestore 精确恢复离开前的像素级滚动位置；
    // 3. 若目标卡片仍在视口内则不强制居中，若因排序变动离开视口则由 useRestoreListAnchor 兜底滚回可见范围。
    void handleNavigate(chainLibraryView(selectedChain?.type), selectedChain?.id || selectedId, { refreshData: false });
  });

  const handleTagAssistEnabledChange = useCallback((enabled: boolean) => {
    setAppearancePreferences(current => ({ ...current, tagAssistEnabled: enabled }));
  }, []);
  const handleForceEmptySeedChange = useCallback((enabled: boolean) => {
    setAppearancePreferences(current => ({ ...current, forceEmptySeed: enabled }));
  }, []);
  const handleForceFreeResolutionChange = useCallback((enabled: boolean) => {
    setAppearancePreferences(current => ({ ...current, forceFreeResolution: enabled }));
  }, []);
  const handleSectionedPromptChange = useCallback((enabled: boolean) => {
    setAppearancePreferences(current => ({ ...current, labSectionedPrompt: enabled }));
  }, []);
  const handlePlaygroundBack = useCallback(() => {
    void handleNavigate(lastLabEntryViewRef.current);
  }, [handleNavigate]);
  const handleOpenComicFromLab = useCallback(() => {
    void handleNavigate('comic');
  }, [handleNavigate]);
  const noopSetIsDirty = useCallback(() => { }, []);
  const editDirtySettersRef = useRef(new Map<string, (dirty: boolean) => void>());
  const editSaveRefCallbacksRef = useRef(new Map<string, (handle: ChainEditorSaveHandle | null) => void>());
  const getEditDirtySetter = (chainId: string) => {
    let setter = editDirtySettersRef.current.get(chainId);
    if (!setter) {
      setter = (dirty: boolean) => {
        setDirtyEditIds(prev => {
          if (Boolean(prev[chainId]) === dirty) return prev;
          if (!dirty) {
            const next = { ...prev };
            delete next[chainId];
            return next;
          }
          return { ...prev, [chainId]: true };
        });
      };
      editDirtySettersRef.current.set(chainId, setter);
    }
    return setter;
  };
  const getEditSaveRefCallback = (chainId: string) => {
    let callback = editSaveRefCallbacksRef.current.get(chainId);
    if (!callback) {
      callback = (handle: ChainEditorSaveHandle | null) => {
        if (handle) editorSaveHandlesRef.current.set(chainId, handle);
        else editorSaveHandlesRef.current.delete(chainId);
      };
      editSaveRefCallbacksRef.current.set(chainId, callback);
    }
    return callback;
  };

  const renderEditChain = (chainId?: string) => {
    if (!chainId) return null;
    const editChain = chains.find(c => c.id === chainId);
    if (!editChain) {
      if (loading) return <PageSpinner />;
      return (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-sm text-gray-500 dark:text-gray-400">
          <p>{t('该风格串已不存在')}</p>
          <ToolbarButton onClick={() => void handleCloseTab(makeEditTabId(chainId))}>{t('关闭标签')}</ToolbarButton>
        </div>
      );
    }
    const isActiveEdit = view === 'edit' && selectedId === editChain.id;
    return <ChainEditor
      key={editChain.id}
      chain={editChain}
      labActive={isActiveEdit}
      allChains={chains}
      {...chainReadState}
      onUpdateChain={handleUpdateChain}
      onFork={handleForkChain}
      onCreateCharacter={handleSaveCharacterToLibrary}
      setIsDirty={getEditDirtySetter(editChain.id)}
      saveRef={getEditSaveRefCallback(editChain.id)}
      notify={notify}
      agentOpenToken={isActiveEdit ? editorAgentOpenToken : 0}
      tagAssistEnabled={appearancePreferences.tagAssistEnabled}
      onTagAssistEnabledChange={handleTagAssistEnabledChange}
      generationStreamPreview={appearancePreferences.generationStreamPreview}
      rememberGenerationSettings={appearancePreferences.rememberGenerationSettings}
      generationMemory={appearancePreferences.generationMemory}
      forceEmptySeed={appearancePreferences.forceEmptySeed}
      onForceEmptySeedChange={handleForceEmptySeedChange}
      forceFreeResolution={appearancePreferences.forceFreeResolution}
      onForceFreeResolutionChange={handleForceFreeResolutionChange}
      enforceFreeStepLimit={appearancePreferences.enforceFreeStepLimit}
      continuousGenerationEnabled
      labPageLayouts={DEFAULT_LAB_PAGE_LAYOUTS}
      sectionedPrompt={appearancePreferences.labSectionedPrompt}
      onSectionedPromptChange={handleSectionedPromptChange}
      safeMode={safeMode}
      onBack={handleReturnFromEditor}
    />;
  };

  const renderPlaygroundDraft = (draftId: string) => {
    const draftChain = playgroundChains[draftId];
    if (!draftChain) return <PageSpinner />;
    const isActiveDraft = view === 'playground' && activePlaygroundId === draftId;
    return <PromptLibraryRequestEnabledContext.Provider value><ChainEditor
      key={draftId}
      chain={draftChain}
      labActive={isActiveDraft}
      allChains={chains}
      {...chainReadState}
      onUpdateChain={handleUpdatePlaygroundChain}
      onFork={handleForkChain}
      onMergeToStyleChain={handleMergeToStyleChain}
      onCreateCharacter={handleSaveCharacterToLibrary}
      setIsDirty={noopSetIsDirty}
      notify={notify}
      externalImportToken={playgroundImportTokens[draftId] || 0}
      trajectoryEntry={isActiveDraft ? trajectoryEntry : undefined}
      onTrajectoryOpened={acknowledgeTrajectory}
      sectionsRevision={draftId === activePlaygroundId ? contentRollRevision : 0}
      onContentRollForRole={handleContentRollForRole}
      onContentRollForGlobal={handleContentRollForGlobal}
      agentOpenToken={playgroundAgentOpenTokens[draftId] || 0}
      tagAssistEnabled={appearancePreferences.tagAssistEnabled}
      onTagAssistEnabledChange={handleTagAssistEnabledChange}
      generationStreamPreview={appearancePreferences.generationStreamPreview}
      rememberGenerationSettings={appearancePreferences.rememberGenerationSettings}
      generationMemory={appearancePreferences.generationMemory}
      forceEmptySeed={appearancePreferences.forceEmptySeed}
      onForceEmptySeedChange={handleForceEmptySeedChange}
      forceFreeResolution={appearancePreferences.forceFreeResolution}
      onForceFreeResolutionChange={handleForceFreeResolutionChange}
      enforceFreeStepLimit={appearancePreferences.enforceFreeStepLimit}
      continuousGenerationEnabled
      labPageLayouts={DEFAULT_LAB_PAGE_LAYOUTS}
      sectionedPrompt={appearancePreferences.labSectionedPrompt}
      onSectionedPromptChange={handleSectionedPromptChange}
      safeMode={safeMode}
      onBack={handlePlaygroundBack}
      onOpenComic={handleOpenComicFromLab}
    /></PromptLibraryRequestEnabledContext.Provider>;
  };

  const renderViewContent = (targetView: ViewState) => {
    if (!currentUser) return null;
    switch (targetView) {
      case 'list':
        return <ChainList
          chains={chains}
          type="style"
          onCreate={handleCreateChain}
          onSelect={(id) => handleNavigate('edit', id)}
          onDelete={handleDelete}
          onBulkDelete={handleBulkDelete}
          onUpdateChain={handleUpdateChain}
          onNavigateToPlayground={() => handleNavigate('playground', undefined, { externalImport: true })}
          onOpenRoll={() => void handleNavigate('roll')}
          onRefresh={() => refreshData(true)}
          onBundleImported={async () => {
            if (!await refreshData(true)) throw new Error(t('风格串列表加载失败，请稍后重试'));
          }}
          onReloadTags={async () => {
            if (!await refreshData(true)) throw new Error(t('风格串列表加载失败，请稍后重试'));
          }}
          isLoading={loading}
          loadError={chainsError}
          notify={notify}
          isGuest={false}
          returnTargetId={view === 'list' ? selectedId : undefined}
        />;
      case 'content-library':
        if (!libraryDirectories || !libraryCategoryTree) return <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 p-4 text-sm">
          {libraryDirectoriesError ? <><p role="alert">{t('提示词目录加载失败')}</p><p role="alert" className="text-gray-500">{t(libraryDirectoriesError)}</p><ToolbarButton onClick={() => void reloadLibraryDirectories().catch(() => {})}>{t('重试')}</ToolbarButton></> : <PageSpinner />}
        </div>;
        return <ContentLibraryPage
          directories={libraryDirectories}
          combinationFolders={libraryCategoryTree.nodes.map(node => node.id)}
          section={contentLibrarySection}
          onSectionChange={setContentLibrarySection}
          active={view === 'content-library'}
          onCapture={async (text, name, category, tags, directoryIds, purposes) => {
            if (category === 'combination') {
              const data = createRawCombinationData(text, name, tags || []);
              return createLibraryChain(data.name || '新组合', '', 'preset', data);
            }
            const data = prepareCollectedPrompt(text, name, category);
            return createLibraryChain(data.name, '', data.type, { ...data, tags, params: { ...data.params, _promptLibraryPurposes: purposes || [], ...(directoryIds !== undefined ? { _promptLibraryDirectoryIds: directoryIds } : {}) } as NAIParams });
          }}
          onGenerateCreate={createLibraryChain}
          onViewCaptured={setLibraryFocusId}
          browse={(toolbarSlot, actions) => <PromptLibraryBrowser chains={chains} {...chainReadState} selectionFocusEnabled={appearancePreferences.gallerySelectionFocus} tagAssistEnabled={appearancePreferences.tagAssistEnabled} toolbarSlot={toolbarSlot} notify={notify}
            onCapture={actions?.onCapture}
            onExtract={actions?.onExtract}
            onGenerate={actions?.onGenerate}
            onReverseForComposer={actions?.onReverseForComposer}
            composerReverseText={actions?.composerReverseText}
            onSelectingChange={actions?.onSelectingChange} onScopeChange={actions?.onScopeChange} onActiveDirectoryIdsChange={actions?.onActiveDirectoryIdsChange}
            registerCoverSettingsOpener={actions?.registerCoverSettingsOpener} registerDuplicatesOpener={actions?.registerDuplicatesOpener} registerPackageOpener={actions?.registerPackageOpener} registerSelectionStarter={actions?.registerSelectionStarter} registerCombinationComposerOpener={actions?.registerCombinationComposerOpener}
            directories={libraryDirectories} onCreateDirectory={openLibraryDirectories} onRenameDirectory={editLibraryDirectory} onDeleteDirectory={deleteLibraryDirectory} onMoveDirectory={moveLibraryDirectory} directoriesBusy={movingLibraryDirectory}
            categoryNames={libraryCategoryNames || []} categoryTree={libraryCategoryTree} categoryChange={libraryCategoryChange}
            onCreateCategory={handleCreateLibraryCategory}
            onUpdateCategory={handleUpdateLibraryCategory}
            onDeleteCategory={handleDeleteLibraryCategory}
            onMoveCombinationsToCategory={handleMoveCombinationsToCategory}
            categoriesBusy={categoriesBusy}
            onDelete={handleDeleteLibraryEntry}
            onBulkDelete={handleBulkDelete}
            onMoveEntriesToDirectory={handleMoveLibraryEntriesToDirectory}
            onBatchUpdateDirectories={handleBatchUpdateLibraryDirectories}
            onBatchUpdateCombinationDirectories={async (ids, changes) => {
              const targetIds = [...new Set(ids)];
              const addIds = Object.entries(changes).filter(([, checked]) => checked).map(([id]) => id);
              const removeIds = Object.entries(changes).filter(([, checked]) => !checked).map(([id]) => id);
              if (!targetIds.length || (!addIds.length && !removeIds.length)) return;
              const result = await updatePromptLibraryCategoryMemberships(targetIds, addIds, removeIds);
              applyLibraryCategoryTreeState(result.tree);
              if (result.completedIds.length) {
                const completedSet = new Set(result.completedIds);
                const removeSet = new Set(removeIds);
                const patches = chains
                  .filter(chain => completedSet.has(chain.id))
                  .map(chain => {
                    const nextCustom = [...new Set([...getCustomChainTags(chain.tags).filter(tag => !removeSet.has(tag)), ...addIds])];
                    return { id: chain.id, updates: { tags: replaceCustomChainTags(chain.tags, nextCustom) } };
                  });
                if (!patchChainsInState(patches)) await refreshData(true);
              }
              notify(t('文件夹已更新'));
            }}
            onBatchUpdateTags={handleBatchUpdateLibraryTags}
            onClearCover={async chain => { await handleUpdateChain(chain.id, { previewImage: '' }); }}
            onSelectCoverFromHistory={async (chain, previewImage) => { await handleUpdateChain(chain.id, { previewImage }); }}
            onRenameChain={async (chain, nextName) => { await handleUpdateChain(chain.id, { name: nextName }); }}
            onSaveFragment={async (text, name, directoryIds, purposes, negativePrompt, bilingual, description) => {
              const data = prepareCollectedPrompt(text, name, 'general');
              const extraMeta = bilingual?.trim() ? { _promptLibrary: { bilingual: bilingual.trim(), references: [] } } : {};
              return createLibraryChain(data.name, description?.trim() || '', data.type, {
                ...data,
                negativePrompt: negativePrompt?.trim() || '',
                params: { ...data.params, ...extraMeta, _promptLibraryPurposes: purposes || [], _promptLibraryDirectoryIds: directoryIds } as NAIParams,
              });
            }}
            onSaveCombination={async (data, editingId) => {
              if (editingId) {
                const existing = chains.find(item => item.id === editingId);
                if (!existing) throw new Error(t('原组合已不存在，请新建组合'));
                await handleUpdateChain(editingId, {
                  name: data.name || existing.name,
                  description: data.description ?? existing.description,
                  basePrompt: data.basePrompt ?? existing.basePrompt,
                  negativePrompt: data.negativePrompt ?? existing.negativePrompt,
                  tags: replaceCustomChainTags(existing.tags, data.tags || []),
                  params: { ...existing.params, ...data.params } as NAIParams,
                });
                notify(t('已保存组合'));
                return editingId;
              }
              const createdId = await createLibraryChain(data.name || '新组合', '', 'preset', data);
              notify(t('已保存组合'));
              return createdId;
            }}
            renderEntryEditor={(entry, controls) => <Suspense fallback={<PageSpinner fill={false} className="py-16" />}><PromptLibraryEntryEditor entry={entry} chains={chains} panel panelActionsRef={controls.actionsRef}
              tagAssistEnabled={appearancePreferences.tagAssistEnabled}
              onCreate={createLibraryChain} onUpdateChain={handleUpdateChain} onDelete={handleDelete} notify={notify} onClose={controls.onClose} onUse={controls.onUse} /></Suspense>}
            onUse={handleUseLibraryEntry} onOpen={editLibraryEntry} onSaveAs={chain => handleLoadContentRoll(chain, undefined, { saveAsNew: true })} onUpdateTags={async (chain, tags) => { await handleUpdateChain(chain.id, { tags: replaceCustomChainTags((chains.find(item => item.id === chain.id) || chain).tags, tags) }); }} focusEntryId={libraryFocusId} />}
          notify={notify}
          onExtractSave={async draft => {
            const payload = buildExtractedChainPayload(draft);
            // 复用候选身份处理未知结果的重试；创建回执直接更新列表，不逐条整库刷新。
            await createLibraryChain(payload.name, '', payload.type, payload.data, draft.entryId);
          }}
          rollOpen={contentRollOpen}
          rollTitle={contentRollEntryTarget ? '随机搭配' : '搭配'}
          onRollOpenChange={open => {
            if (open) { setContentRollEditId(''); contentRollSourceRef.current = null; }
            setContentRollEntryTarget(null);
            if (open) { ensurePlayground(); keepViewMounted('playground'); }
            setContentRollOpen(open);
          }}
          roll={toolbarSlot => <ContentRollWorkspace directories={libraryDirectories} categoryNames={libraryCategoryNames || []} categoryTree={libraryCategoryTree} active={view === 'content-library' && contentRollOpen} chains={chains} {...chainReadState} notify={notify} toolbarSlot={toolbarSlot}
            editing={!!contentRollEditId}
            playgroundParams={playgroundChain?.params || null}
            playgroundRoles={(playgroundChain?.params?.characters || []).map((item, index) => ({ id: String(item.id), enabled: item.enabled !== false, label: t('角色 {0}', [String(index + 1)]) })).filter(item => item.enabled)}
            canUndo={!!contentRollUndo}
            onApplyRoll={handleApplyContentRoll}
            onUseCombination={contentRollEntryTarget ? undefined : picks => handleUseLibraryEntry({ id: 'current-combination', ...createCombinationData(t('当前组合'), picks) } as PromptChain)}
            onUndoApply={handleUndoContentRoll}
            entryTarget={contentRollEntryTarget}
            onSaveRoll={handleSaveContentRoll}
            onWriteRollToChain={handleWriteContentRollToChain}
            seedRecord={contentRollSeed}
            onSeedConsumed={() => setContentRollSeed(null)}
            embedded />}
        />;
      case 'characters':
        return <CharacterLibrary
          onCreateCatalogOverride={(data, creationId) => createLibraryChain(data.name || '', data.description || '', 'character', data, creationId)}
          onCreateCharacter={data => createLibraryChain(data.name || '', data.description || '', 'character', data)}
          tagAssistEnabled={appearancePreferences.tagAssistEnabled}
          onTagAssistEnabledChange={enabled => setAppearancePreferences(current => ({ ...current, tagAssistEnabled: enabled }))}
          chains={chains}
          {...chainReadState}
          selectionFocusEnabled={appearancePreferences.gallerySelectionFocus}
          onCreate={handleCreateChain}
          onSelect={(id) => handleNavigate('edit', id)}
          onDelete={handleDelete}
          onUpdateChain={handleUpdateChain}
          onPatchChain={handleUpdateChain}
          onNavigateToPlayground={() => handleNavigate('playground', undefined, { externalImport: true })}
          notify={notify}
          returnTargetId={view === 'characters' ? selectedId : undefined}
        />;
      case 'edit':
        return renderEditChain(selectedId);
      case 'library':
        return <ArtistLibrary
          selectionFocusEnabled={appearancePreferences.gallerySelectionFocus}
          enforceFreeStepLimit={appearancePreferences.enforceFreeStepLimit}
          notify={notify}
          onNavigateToPlayground={() => handleNavigate('playground', undefined, { externalImport: true })}
          onOpenRoll={openRollWithArtists}
          initialSearch={libraryEntry}
        />;
      case 'aitag': {
        const entrySession = viewSessionRef.current;
        return <AitagGallery
          active={view === 'aitag'}
          selectionFocusEnabled={appearancePreferences.gallerySelectionFocus}
          currentUser={currentUser}
          notify={notify}
          onNavigateToPlayground={() => handleNavigate('playground', undefined, { externalImport: true })}
          onCreateArtistChain={handleCreateChainFromAitag}
          onNavigateToChains={() => {
            if (viewSessionRef.current === entrySession) void handleNavigate('list');
          }}
          onRefreshInspiration={() => loadInspirations(true)}
          chains={chains}
        />;
      }
      case 'danbooru':
        return <DanbooruGallery
          active={view === 'danbooru'}
          selectionFocusEnabled={appearancePreferences.gallerySelectionFocus}
          currentUser={currentUser}
          notify={notify}
          onNavigateToPlayground={() => handleNavigate('playground', undefined, { externalImport: true })}
          onRefreshInspiration={() => loadInspirations(true)}
        />;
      case 'pixiv': {
        const entrySession = viewSessionRef.current;
        return <PixivGallery
          active={view === 'pixiv'}
          selectionFocusEnabled={appearancePreferences.gallerySelectionFocus}
          currentUser={currentUser}
          notify={notify}
          onNavigateToPlayground={() => handleNavigate('playground', undefined, { externalImport: true })}
          onCreateArtistChain={handleCreateChainFromAitag}
          onNavigateToChains={() => {
            if (viewSessionRef.current === entrySession) void handleNavigate('list');
          }}
          onRefreshInspiration={() => loadInspirations(true)}
        />;
      }
      case 'codex': {
        const entrySession = viewSessionRef.current;
        return <CodexGallery
          active={view === 'codex'}
          selectionFocusEnabled={appearancePreferences.gallerySelectionFocus}
          currentUser={currentUser}
          notify={notify}
          onNavigateToPlayground={() => handleNavigate('playground', undefined, { externalImport: true })}
          onCreateArtistChain={handleCreateChainFromAitag}
          onNavigateToChains={() => {
            if (viewSessionRef.current === entrySession) void handleNavigate('list');
          }}
        />;
      }
      case 'inspiration':
        return <InspirationGallery
          currentUser={currentUser}
          selectionFocusEnabled={appearancePreferences.gallerySelectionFocus}
          inspirationsData={inspirationsCache}
          loadError={inspirationsError}
          onRefresh={() => loadInspirations(true)}
          onImportRefresh={async () => {
            const items = await db.getAllInspirations(currentUser);
            setInspirationsCache(items); setLastInspirationFetch(Date.now());
          }}
          notify={notify}
          onNavigateToPlayground={() => handleNavigate('playground', undefined, { externalImport: true })}
          chains={chains}
          onCreateArtistChain={handleCreateChainFromAitag}
          onSetChainCover={async (chainId, imageUrl) => {
            const updates = { previewImage: imageUrl };
            const serverMeta = await db.updateChain(chainId, updates);
            if (!patchChainsInState([{ id: chainId, updates, serverMeta }])) await refreshData(true);
          }}
        />;
      case 'footprint':
        return <CreationFootprint
          active={view === 'footprint'}
          chains={chains}
          {...chainReadState}
          onOpenHistory={openHistory}
          onOpenCollection={() => void handleNavigate('inspiration')}
          onOpenLab={() => void handleNavigate('playground')}
          onOpenRoll={() => void handleNavigate('roll')}
        />;
      case 'history':
        return <GenHistory currentUser={currentUser} chains={chains} notify={notify} initialQuery={historyEntry}
          onOpenFootprint={() => void handleNavigate('footprint')}
          onNavigateToPlayground={() => handleNavigate('playground', undefined, { externalImport: true })}
          onViewTrajectory={item => { setTrajectoryEntry(item); void handleNavigate('playground'); }}
          onRefreshInspiration={() => loadInspirations(true)} />;
      case 'roll':
        return <StyleRollPage active={view === 'roll'} chains={chains} notify={notify}
          continuousGenerationEnabled
          selectionFocusEnabled={appearancePreferences.gallerySelectionFocus}
          enforceFreeStepLimit={appearancePreferences.enforceFreeStepLimit}
          forceEmptySeed={appearancePreferences.forceEmptySeed}
          onForceEmptySeedChange={enabled => setAppearancePreferences(current => ({ ...current, forceEmptySeed: enabled }))}
          forceFreeResolution={appearancePreferences.forceFreeResolution}
          onForceFreeResolutionChange={handleForceFreeResolutionChange}
          generationStreamPreview={appearancePreferences.generationStreamPreview}
          onNavigateToPlayground={() => handleNavigate('playground', undefined, { externalImport: true })}
          onOpenArtistLibrary={openArtistLibrary}
          initialPinned={rollPinnedEntry}
          onOpenChain={id => { void handleNavigate('edit', id); }}
          onSaveChain={async chain => {
            const saved = await db.createChainWithData(chain.name, chain.description, chain, 'style');
            recentCreatedChainsRef.current.set(saved.id, { chain: saved, revision: ++chainCreateRevisionRef.current });
            setChains(current => [saved, ...current.filter(item => item.id !== saved.id)]);
            setLastChainFetch(0);
            return saved;
          }} />;
      case 'playground':
        return renderPlaygroundDraft(activePlaygroundId);
      case 'comic':
        return <PromptLibraryRequestEnabledContext.Provider value><ComicStudio
          chains={chains}
          notify={notify}
          forceEmptySeed={appearancePreferences.forceEmptySeed}
          onForceEmptySeedChange={handleForceEmptySeedChange}
          generationStreamPreview={appearancePreferences.generationStreamPreview}
        /></PromptLibraryRequestEnabledContext.Provider>;
      default:
        return <div>Unknown View</div>;
    }
  };

  // 每个保活视图单独按实际依赖 memo，切页时只更新离开/进入的两个视图，不联动重渲染其余隐藏页面。
  const listReturnTargetId = view === 'list' ? selectedId : undefined;
  const characterReturnTargetId = view === 'characters' ? selectedId : undefined;
  const isAitagActive = view === 'aitag';
  const isDanbooruActive = view === 'danbooru';
  const isPixivActive = view === 'pixiv';
  const isCodexActive = view === 'codex';
  const isFootprintActive = view === 'footprint';
  const isRollActive = view === 'roll';
  const isContentLibraryActive = view === 'content-library';

  const listView = useMemo(() => renderViewContent('list'), [
    chains, currentUser, loading, chainsError, listReturnTargetId, language,
  ]);
  const charactersView = useMemo(() => renderViewContent('characters'), [
    chains, currentUser, loading, chainsError, characterReturnTargetId, appearancePreferences.tagAssistEnabled, appearancePreferences.gallerySelectionFocus, language,
  ]);
  const libraryView = useMemo(() => renderViewContent('library'), [
    currentUser, appearancePreferences.gallerySelectionFocus, appearancePreferences.enforceFreeStepLimit, libraryEntry, language,
  ]);
  const aitagView = useMemo(() => renderViewContent('aitag'), [
    isAitagActive, currentUser, chains, appearancePreferences.gallerySelectionFocus, language,
  ]);
  const danbooruView = useMemo(() => renderViewContent('danbooru'), [
    isDanbooruActive, currentUser, appearancePreferences.gallerySelectionFocus, language,
  ]);
  const pixivView = useMemo(() => renderViewContent('pixiv'), [
    isPixivActive, currentUser, appearancePreferences.gallerySelectionFocus, language,
  ]);
  const codexView = useMemo(() => renderViewContent('codex'), [
    isCodexActive, currentUser, appearancePreferences.gallerySelectionFocus, language,
  ]);
  const inspirationView = useMemo(() => renderViewContent('inspiration'), [
    currentUser, chains, inspirationsCache, inspirationsError, appearancePreferences.gallerySelectionFocus, language,
  ]);
  const footprintView = useMemo(() => renderViewContent('footprint'), [
    isFootprintActive, chains, currentUser, loading, chainsError, language,
  ]);
  const historyView = useMemo(() => renderViewContent('history'), [
    currentUser, chains, historyEntry, language,
  ]);
  const rollView = useMemo(() => renderViewContent('roll'), [
    isRollActive, chains, currentUser, appearancePreferences.gallerySelectionFocus, appearancePreferences.enforceFreeStepLimit, appearancePreferences.forceEmptySeed, appearancePreferences.forceFreeResolution, appearancePreferences.generationStreamPreview, rollPinnedEntry, language,
  ]);
  const comicView = useMemo(() => renderViewContent('comic'), [
    chains, currentUser, appearancePreferences.forceEmptySeed, appearancePreferences.generationStreamPreview, language,
  ]);
  const cachedViews: Record<string, React.ReactNode> = {
    list: listView,
    characters: charactersView,
    library: libraryView,
    aitag: aitagView,
    danbooru: danbooruView,
    pixiv: pixivView,
    codex: codexView,
    inspiration: inspirationView,
    footprint: footprintView,
    history: historyView,
    roll: rollView,
    comic: comicView,
  };
  const contentLibraryContent = useMemo(() => renderViewContent('content-library'), [
    isContentLibraryActive, chains, loading, chainsError, currentUser, contentLibrarySection, contentRollOpen, contentRollEntryTarget, contentRollEditId,
    playgroundChain, contentRollUndo, contentRollSeed, libraryFocusId, libraryCategoryNames, libraryCategoryChange, libraryCategoryTree, categoriesBusy, libraryDirectories, libraryDirectoriesError, movingLibraryDirectory, appearancePreferences.tagAssistEnabled, appearancePreferences.gallerySelectionFocus, language,
  ]);
  const saveLibraryEntry = useCommittedCallback(async (data: Partial<PromptChain>) => {
    if (data.id) { await handleUpdateChain(data.id, data); return; }
    const id = await createLibraryChain(data.name || '', data.description || '', data.type || 'preset', data);
    if (!id) throw new Error(t('保存失败，请稍后重试'));
    notify(t('已存入提示词库'));
  });
  const clearLibraryRequest = React.useCallback(() => setLibraryEntryRequest(null), []);
  const promptLibrary = useMemo(() => {
    const projectedTree = projectPromptLibraryCategoryTree(
      chains,
      libraryCategoryNames || [],
      libraryCategoryTree || emptyPromptLibraryCategoryTree(),
    );
    return {
      chains, chainsLoading: loading, chainsError, onRetryChains: retryChains, requestedEntry: libraryEntryRequest, clearRequest: clearLibraryRequest,
      directories: libraryDirectories, directoriesError: libraryDirectoriesError, reloadDirectories: reloadLibraryDirectories, onCreateDirectory: openLibraryDirectories, onRenameDirectory: editLibraryDirectory, onDeleteDirectory: deleteLibraryDirectory, onMoveDirectory: moveLibraryDirectory, directoriesBusy: movingLibraryDirectory,
      save: saveLibraryEntry, useEntry: handleUseLibraryEntry, registerWorkspace: setLibraryWorkspace,
      categoryNames: projectedTree.nodes.map(node => node.name),
      categoryTree: projectedTree,
    };
  }, [chains, loading, chainsError, retryChains, libraryEntryRequest, clearLibraryRequest, saveLibraryEntry, handleUseLibraryEntry, libraryCategoryNames, libraryCategoryTree, libraryDirectories, libraryDirectoriesError, reloadLibraryDirectories, openLibraryDirectories, editLibraryDirectory, deleteLibraryDirectory, moveLibraryDirectory, movingLibraryDirectory]);

  if (!currentUser && !dbConfigError) {
    return <div className="workspace-canvas min-h-screen flex items-center justify-center bg-gray-50 dark:bg-gray-900 text-gray-500">{t("正在启动本地应用…")}</div>;
  }

  // --- Database Setup Guide ---
  if (dbConfigError) {
    return (
      <div className="workspace-canvas min-h-screen flex items-center justify-center bg-gray-50 dark:bg-gray-900 p-4 font-sans dark:text-white">
        <div className="text-center">
          <h2 className="text-2xl font-bold mb-2">{t("本地服务未连接")}</h2>
          <p>{t("请启动本地服务")}</p>
          <button onClick={() => window.location.reload()} className="mt-4 px-4 py-2 bg-indigo-600 text-white rounded">{t("刷新")}</button>
        </div>
      </div>
    );
  }

  if (!currentUser) return null;

  const renderContent = () => {
    const singletonViewsToRender = (isKeepAliveView(view) && !mountedViews.includes(view)
      ? [...mountedViews, view]
      : mountedViews
    ).filter(item => item !== 'playground');

    const playgroundDraftIdsToRender = (() => {
      const ids = new Set<string>();
      if (desktopTabsEnabled) {
        for (const tab of tabsState.tabs) {
          if (tab.kind === 'playground' && tab.chainId && mountedTabIds.includes(tab.id)) {
            ids.add(tab.chainId);
          }
        }
      }
      if (view === 'playground') ids.add(activePlaygroundId || DEFAULT_PLAYGROUND_ID);
      if (mountedViews.includes('playground') && playgroundChains[activePlaygroundId || DEFAULT_PLAYGROUND_ID]) {
        ids.add(activePlaygroundId || DEFAULT_PLAYGROUND_ID);
      }
      return Array.from(ids);
    })();

    const editChainIdsToRender = (() => {
      const ids = new Set<string>();
      if (desktopTabsEnabled) {
        for (const tab of tabsState.tabs) {
          if (tab.kind === 'edit' && tab.chainId && mountedTabIds.includes(tab.id)) {
            ids.add(tab.chainId);
          }
        }
      }
      if (view === 'edit' && selectedId) ids.add(selectedId);
      return Array.from(ids);
    })();

    return (
      <div className="relative flex flex-1 min-h-0 flex-col overflow-hidden">
        {singletonViewsToRender.map(mountedView => {
          const active = view === mountedView;
          return (
            /* 保活视图的加载圈（PageSpinner）portal 到这个容器，切走后随 content-visibility 一起隐藏。 */
            <div
              key={mountedView}
              data-keep-alive-view={mountedView}
              data-keep-alive-hidden={active ? undefined : 'true'}
              aria-hidden={active ? undefined : true}
              inert={active ? undefined : true}
              className={active
                ? 'keep-alive-pane relative flex flex-1 min-h-0 flex-col overflow-hidden'
                : 'keep-alive-pane keep-alive-pane--hidden flex flex-1 min-h-0 flex-col overflow-hidden'}
            >
              <ImageActivityProvider active={active}>
                {mountedView === 'content-library' ? contentLibraryContent : cachedViews[mountedView]}
              </ImageActivityProvider>
            </div>
          );
        })}
        {playgroundDraftIdsToRender.map(draftId => {
          const active = view === 'playground' && activePlaygroundId === draftId;
          return (
            <div
              key={`playground:${draftId}`}
              data-keep-alive-view="playground"
              data-playground-id={draftId}
              data-keep-alive-hidden={active ? undefined : 'true'}
              aria-hidden={active ? undefined : true}
              inert={active ? undefined : true}
              className={active
                ? 'keep-alive-pane relative flex flex-1 min-h-0 flex-col overflow-hidden'
                : 'keep-alive-pane keep-alive-pane--hidden flex flex-1 min-h-0 flex-col overflow-hidden'}
            >
              <ImageActivityProvider active={active}>
                <Suspense fallback={<PageSpinner />}>{renderPlaygroundDraft(draftId)}</Suspense>
              </ImageActivityProvider>
            </div>
          );
        })}
        {editChainIdsToRender.map(chainId => {
          const active = view === 'edit' && selectedId === chainId;
          return (
            <div
              key={`edit:${chainId}`}
              data-keep-alive-edit={chainId}
              data-keep-alive-hidden={active ? undefined : 'true'}
              aria-hidden={active ? undefined : true}
              inert={active ? undefined : true}
              className={active
                ? 'keep-alive-pane relative flex flex-1 min-h-0 flex-col overflow-hidden'
                : 'keep-alive-pane keep-alive-pane--hidden flex flex-1 min-h-0 flex-col overflow-hidden'}
            >
              <ImageActivityProvider active={active}>
                <Suspense fallback={<PageSpinner />}>{renderEditChain(chainId)}</Suspense>
              </ImageActivityProvider>
            </div>
          );
        })}
      </div>
    );
  };

  const getActiveView = (): ViewState => {
    if (view === 'edit') {
      return chainLibraryView(getSelectedChain()?.type);
    }
    return view;
  };

  return (
    <div

      className={`agent-stage flex flex-col h-screen ${safeMode ? 'safe-mode' : ''} ${safeMode && safeModeHideTitles ? 'safe-mode-hide-titles' : ''}`}
      onClickCapture={handleSafeModeClickCapture}
    >
      <PromptLibraryContext.Provider value={promptLibrary}>
      <Layout
        onNavigate={handleNavigate}
        currentView={view}
        activeView={getActiveView()}
        isDark={isDark}
        themeMode={themeMode}
        setThemeMode={setThemeMode}
        appearancePreferences={appearancePreferences}
        setAppearancePreferences={setAppearancePreferences}
        safeMode={safeMode}
        safeModeStartup={safeModeStartup}
        safeModeHideTitles={safeModeHideTitles}
        setSafeModeStartup={setSafeModeStartup}
        setSafeModeHideTitles={setSafeModeHideTitles}
        toggleSafeMode={toggleSafeMode}
        toast={toast}
        onToastPause={pauseToast}
        onToastResume={resumeToast}
        onToastDismiss={dismissToast}
        hideNav={view === 'edit' || view === 'playground' || view === 'comic'}
        notify={notify}
        onOpenAgent={handleOpenAgent}
        onPrefetchView={prefetchViewChunk}
        onPrefetchAgent={prefetchAgentChunk}
        topBar={
          <WorkspaceTabBar
            tabs={tabsState.tabs}
            activeTabId={tabsState.activeTabId}
            chains={chains}
            dirtyTabIds={dirtyTabIds}
            generatingTabIds={generatingTabIds}
            safeMode={safeMode}
            joinedWithChrome
            onActivate={handleActivateTab}
            onClose={handleCloseTab}
            onCloseOthers={handleCloseOtherTabs}
            onCloseToRight={handleCloseTabsToRight}
            onCreateDraft={handleCreateLabDraft}
            onRenameDraft={handleRenameLabDraft}
            onReorder={handleReorderTab}
          />
        }
      >
        <Suspense fallback={<PageSpinner />}>
          {renderContent()}
          {libraryUseEntry && (libraryWorkspace ? <PromptLibraryUseDialog entry={libraryUseEntry} state={libraryWorkspace.state}
            onChange={libraryWorkspace.change} onClose={() => setLibraryUseEntry(null)} onApplied={() => { void handleNavigate('playground'); }} />
            : <LibraryDialog title="使用" historyLayer={false} onClose={() => setLibraryUseEntry(null)}><InlineSpinner label={t('正在读取实验室草稿…')} className="text-sm" /></LibraryDialog>)}
          {libraryEditEntry && librarySectionOf(libraryEditEntry) === 'items' && <PromptLibraryEntryEditor entry={libraryEditEntry} chains={chains}
              onCreate={createLibraryChain} onUpdateChain={handleUpdateChain} onDelete={handleDelete} notify={notify}
              requestCloseRef={libraryEditorCloseRef} onClose={() => setLibraryEditEntry(null)} />}
          {libraryEditEntry && librarySectionOf(libraryEditEntry) === 'originals' && <ImagePreviewPortal><PromptCaptureDialog key={libraryEditEntry.id} open editing
            directories={libraryDirectories}
            initialPurposes={getEntryPurposes(libraryEditEntry)} initialText={libraryEditEntry.basePrompt} initialName={libraryEditEntry.name} initialTags={libraryEditEntry.tags?.join(', ')}
            categoryDisabled={(libraryEditEntry.params as unknown as Record<string, unknown>)?._promptLibraryPolarity === 'negative'}
            onClose={() => setLibraryEditEntry(null)} onSave={async (text, name, category, tags, directoryIds, purposes) => {
              if (category && (libraryEditEntry.params as unknown as Record<string, unknown>)?._promptLibraryPolarity === 'negative') throw new Error(t('负面原文请保持原文分类'));
              const data = prepareCollectedPrompt(text, name, category);
              if (category) {
                const id = await createLibraryChain(data.name, libraryEditEntry.description || '', data.type, { ...data, tags, params: { ...data.params, _promptLibraryPurposes: purposes || [], ...(directoryIds !== undefined ? { _promptLibraryDirectoryIds: directoryIds } : {}) } as NAIParams, negativePrompt: libraryEditEntry.negativePrompt, previewImage: libraryEditEntry.previewImage });
                notify(t('已保存片段')); return id;
              }
              await handleUpdateChain(libraryEditEntry.id, { ...data, tags, params: { ...libraryEditEntry.params, ...data.params, _promptLibraryPurposes: purposes || [], ...(directoryIds !== undefined ? { _promptLibraryDirectoryIds: directoryIds } : {}) } });
              notify(t('已保存')); return libraryEditEntry.id;
            }} /></ImagePreviewPortal>}
          {libraryEditEntry && librarySectionOf(libraryEditEntry) === 'saved' && <LibraryDialog title="选择组合中的角色" onClose={() => setLibraryEditEntry(null)}>
            <p className="text-sm text-gray-500">{t('载入后将另存为新组合')}</p>
            <div className="flex flex-wrap gap-2">{contentRead((libraryEditEntry.params as { _rollContentSnapshot?: unknown })?._rollContentSnapshot).roles.map((role, index) =>
              <ToolbarButton key={role.key} onClick={() => { handleLoadContentRoll(libraryEditEntry, index); setLibraryEditEntry(null); }}>{role.name || t('角色 {0}', [String(index + 1)])}</ToolbarButton>)}</div>
          </LibraryDialog>}
          {libraryDirectories && libraryDirectoriesOpen && <PromptLibraryDirectoryDialog key={libraryDirectoryEditingId || 'create'} state={libraryDirectories} editingId={libraryDirectoryEditingId} initialParentId={libraryDirectoryCreateParent} onClose={() => setLibraryDirectoriesOpen(false)} onSave={saveLibraryDirectoryState} onReload={reloadLibraryDirectories} />}
        </Suspense>
      </Layout>
      <GlobalPromptAgentHost />
      </PromptLibraryContext.Provider>
    </div>
  );
};

export default App;
