import { t, useLanguage } from '../services/i18n';
import React, { ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  Brush,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CircleUserRound,
  Clock3,
  Dice5,
  Library,
  FlaskConical,
  FolderOpen,
  Footprints,
  Heart,
  Images,
  Layers,
  LayoutGrid,
  Palette,
  Settings,
  ShieldCheck,
  Sparkles,
  Tag,
  X,
  XCircle,
} from 'lucide-react';
import { useAnlasBudget } from '../services/anlasBudget';
import { useNovelaiUsage } from '../services/naiUsage';
import { AnlasBalanceBar } from './AnlasBalanceBar';
import { useNaiChannelMode } from '../services/naiChannel';
import { AppearancePreferences, ThemeMode } from '../services/appearancePreferences';
import { OpusUsageBar } from './OpusUsageBar';
import { DanbooruIcon, PixivIcon } from './PlatformIcons';
import { InteractionPopover } from './InteractionPopover';
import { ImagePreviewPortal } from './ImagePreviewPortal';
import { useMobileHistoryLayer } from './MobileUI';
import { isTopmostModal, useModalA11y } from './useModalA11y';
import { beginSidebarTransition, endSidebarTransition } from '../services/sidebarTransition';
import { useAppUpdateNotice } from '../services/appUpdateNotifier';

const loadGlobalSettings = () => import('./GlobalSettings');
const GlobalSettings = React.lazy(() => loadGlobalSettings().then(module => ({ default: module.GlobalSettings })));
let settingsPrefetched = false;
const prefetchGlobalSettings = () => {
  if (settingsPrefetched) return;
  settingsPrefetched = true;
  void loadGlobalSettings().catch(() => { settingsPrefetched = false; });
};

const MobileNavButton: React.FC<{ label: string; active: boolean; icon: React.ElementType; badgeDot?: boolean; onClick: () => void }> = ({ label, active, icon: Icon, badgeDot = false, onClick }) => (
  <button onClick={onClick} className={`relative flex min-h-14 flex-1 flex-col items-center justify-center gap-1 ${active ? 'text-indigo-600 dark:text-indigo-400' : 'text-gray-500 dark:text-gray-500'}`}>
    {active && <span className="absolute top-0 h-0.5 w-8 rounded-full bg-indigo-500" />}
    <span className="relative flex h-6 w-6 items-center justify-center">
      <Icon aria-hidden="true" className="h-[19px] w-[19px]" strokeWidth={1.8} />
      {badgeDot && <span aria-hidden="true" className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-indigo-500 ring-2 ring-white dark:ring-gray-950" />}
    </span>
    <span className="text-micro font-medium">{t(label)}</span>
  </button>
);

type AppView = 'list' | 'characters' | 'content-library' | 'edit' | 'library' | 'aitag' | 'danbooru' | 'pixiv' | 'codex' | 'inspiration' | 'history' | 'footprint' | 'playground' | 'comic' | 'roll' | 'prompts' | 'content-roll' | 'content-roll-library';
type SettingsSection = 'home' | 'appearance' | 'generation' | 'privacy' | 'novelai' | 'agent' | 'resources' | 'connections' | 'storage' | 'about' | 'maintenance';

export interface ToastAction {
  label: string;
  onClick: () => void | Promise<void>;
}

export interface NotifyOptions {
  action?: ToastAction;
  durationMs?: number;
}

export type NotifyFn = (message: string, type?: 'success' | 'error', options?: NotifyOptions) => void;

export interface ToastState {
  message: string;
  type: 'success' | 'error';
  action?: ToastAction;
}

interface LayoutProps {
  children: ReactNode;
  topBar?: ReactNode;
  onNavigate: (view: AppView, id?: string) => void;
  currentView: string;
  activeView?: string;
  isDark: boolean;
  themeMode: ThemeMode;
  setThemeMode: (mode: ThemeMode) => void;
  appearancePreferences: AppearancePreferences;
  setAppearancePreferences: React.Dispatch<React.SetStateAction<AppearancePreferences>>;
  safeMode: boolean;
  safeModeStartup: boolean;
  safeModeHideTitles: boolean;
  setSafeModeStartup: React.Dispatch<React.SetStateAction<boolean>>;
  setSafeModeHideTitles: React.Dispatch<React.SetStateAction<boolean>>;
  toggleSafeMode: () => void;
  toast?: ToastState | null;
  onToastPause?: () => void;
  onToastResume?: () => void;
  onToastDismiss?: () => void;
  hideNav?: boolean;
  notify: NotifyFn;
  onOpenAgent: () => void;
  onPrefetchView?: (view: AppView) => void;
  onPrefetchAgent?: () => void;
}

const icons = {
  list: Layers,
  character: CircleUserRound,
  artist: Brush,
  tag: Tag,
  codex: BookOpen,
  danbooru: DanbooruIcon,
  pixiv: PixivIcon,
  resources: FolderOpen,
  lab: FlaskConical,
  inspiration: Heart,
  history: Clock3,
  footprint: Footprints,
  safe: ShieldCheck,
  settings: Settings,
};

const SIDEBAR_COLLAPSED_WIDTH = 68;
/** 默认就取最小值：导航文字最长 4 个字，底部 Anlas／Opus 行约需 195px，192 是能塞下的最窄一档。 */
const SIDEBAR_MIN_WIDTH = 192;
const SIDEBAR_DEFAULT_WIDTH = SIDEBAR_MIN_WIDTH;
const SIDEBAR_LEGACY_DEFAULT_WIDTH = 216;
const SIDEBAR_MAX_WIDTH = 320;
const SIDEBAR_COLLAPSE_SNAP = 112;
const clampSidebarWidth = (value: number) => Math.min(SIDEBAR_MAX_WIDTH, Math.max(SIDEBAR_MIN_WIDTH, value));
type MobileAgentDock = { side: 'left' | 'right'; y: number };
type StoredMobileAgentDock = MobileAgentDock & { version?: number };
const MOBILE_AGENT_DOCK_VERSION = 2;
const ARTIST_INTRO_SEEN = 'nai_comic_assistant_intro_seen';

const ComicArtistIcon = ({ intro }: { intro: boolean }) => (
  <>
    <svg viewBox="0 0 24 24" className="h-5 w-5 flex-none" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 3H4.8A1.8 1.8 0 0 0 3 4.8v14.4A1.8 1.8 0 0 0 4.8 21h14.4a1.8 1.8 0 0 0 1.8-1.8V12M3 13l18-2M11 12.2V21" />
      <path d="M18.2 1.3c.8 3.3 1.5 4 4.4 4.6-2.9.7-3.6 1.4-4.4 4.4-.6-3-1.5-3.7-4.4-4.4 2.9-.6 3.8-1.3 4.4-4.6Z" fill="currentColor" strokeWidth=".8" />
    </svg>
    {intro && (
      <svg className="comic-artist-intro pointer-events-none absolute inset-0 h-full w-full" aria-hidden="true">
        <rect x="1.5" y="1.5" rx="10" pathLength="100" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
      </svg>
    )}
  </>
);

// 实验室页（hideNav）底部右侧常驻生成 FAB（bottom ~16px + 48px 高），
// 上限 0.78 保证悬浮球即使拖到最底也不会压住生成按钮；普通页上限 0.86 让出底部导航。
const clampMobileAgentY = (value: number, hideNav: boolean) => Math.min(hideNav ? 0.78 : 0.86, Math.max(0.1, value));
const readMobileAgentDock = (): MobileAgentDock => {
  try {
    const stored = JSON.parse(localStorage.getItem('nai_mobile_agent_dock') || '{}') as Partial<StoredMobileAgentDock>;
    if (stored.version === MOBILE_AGENT_DOCK_VERSION && (stored.side === 'left' || stored.side === 'right') && Number.isFinite(stored.y)) {
      return { side: stored.side, y: Math.min(0.92, Math.max(0.1, Number(stored.y))) };
    }
  } catch {
    // Ignore malformed local preferences and restore the default position.
  }
  return { side: 'left', y: 0.82 };
};

export const Layout: React.FC<LayoutProps> = ({ children, topBar, onNavigate, currentView, activeView = currentView, isDark, themeMode, setThemeMode, appearancePreferences, setAppearancePreferences, safeMode, safeModeStartup, safeModeHideTitles, setSafeModeStartup, setSafeModeHideTitles, toggleSafeMode, toast, onToastPause, onToastResume, onToastDismiss, hideNav, notify, onOpenAgent, onPrefetchView, onPrefetchAgent }) => {
  useLanguage();
  const anlasBudget = useAnlasBudget();
  const novelaiSubscription = useNovelaiUsage();
  const updateNotice = useAppUpdateNotice();
  // 按次渠道不提供点数与额度：侧栏不渲染这两行，底部容器变矮后助手按钮随之下移。
  const naiChannelMode = useNaiChannelMode();
  const [showSettings, setShowSettings] = useState(false);
  const [settingsSection, setSettingsSection] = useState<SettingsSection>('home');
  const [showResources, setShowResources] = useState(false);
  // 资源库面板分两层：第一层是本地素材库，第二层是素材浏览里的外部图源。
  const [resourceLevel, setResourceLevel] = useState<'root' | 'external'>('root');
  const resourceMenuRef = useModalA11y<HTMLDivElement>(showResources && !hideNav);
  const requestResourcesClose = useMobileHistoryLayer(showResources && !hideNav, () => setShowResources(false), 'resources');
  const resourcesClosingRef = useRef(false);
  useEffect(() => { resourcesClosingRef.current = false; }, [showResources]);
  useEffect(() => { if (!showResources) setResourceLevel('root'); }, [showResources]);
  useEffect(() => {
    if (!showResources || hideNav) return;
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || !isTopmostModal(resourceMenuRef.current)) return;
      event.preventDefault(); event.stopPropagation();
      if (!resourcesClosingRef.current) {
        resourcesClosingRef.current = true;
        requestResourcesClose();
      }
    };
    window.addEventListener('keydown', escape, true);
    return () => window.removeEventListener('keydown', escape, true);
  }, [showResources, hideNav, resourceMenuRef, requestResourcesClose]);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => localStorage.getItem('nai_sidebar_collapsed') === 'true');
  const isComic = activeView === 'comic';
  const assistantLabel = isComic ? t('漫画家助手') : t('创作助手');
  const [showArtistIntro, setShowArtistIntro] = useState(false);
  useEffect(() => {
    if (!isComic) {
      setShowArtistIntro(false);
      return;
    }
    if (localStorage.getItem(ARTIST_INTRO_SEEN)) return;
    // 首次到访才提示，已经展开助手时无需打断看稿。
    localStorage.setItem(ARTIST_INTRO_SEEN, '1');
    if (!document.documentElement.classList.contains('agent-panel-docked')) setShowArtistIntro(true);
  }, [isComic]);
  useEffect(() => {
    if (!showArtistIntro) return;
    const timer = window.setTimeout(() => setShowArtistIntro(false), 1650);
    return () => window.clearTimeout(timer);
  }, [showArtistIntro]);
  const openAssistant = () => {
    setShowArtistIntro(false);
    onOpenAgent();
  };
  const [externalBrowseExpanded, setExternalBrowseExpanded] = useState(() => localStorage.getItem('nai_sidebar_external_gallery_expanded') === 'true');
  const [showExternalBrowsePopover, setShowExternalBrowsePopover] = useState(false);
  const externalBrowseTriggerRef = useRef<HTMLButtonElement>(null);
  const [sidebarWidth, setSidebarWidth] = useState(() => {
    const stored = Number(localStorage.getItem('nai_sidebar_width'));
    // 旧默认 216 视为「没选过」，跟着新默认一起收窄；只有真正拖到别的宽度才沿用。
    return clampSidebarWidth(Number.isFinite(stored) && stored > 0 && stored !== SIDEBAR_LEGACY_DEFAULT_WIDTH ? stored : SIDEBAR_DEFAULT_WIDTH);
  });
  const [isSidebarResizing, setIsSidebarResizing] = useState(false);
  const [mobileAgentDock, setMobileAgentDock] = useState<MobileAgentDock>(readMobileAgentDock);
  const [mobileAgentDrag, setMobileAgentDrag] = useState<{ left: number; y: number } | null>(null);
  const mobileAgentDragRef = useRef<{ pointerId: number; target: HTMLButtonElement; startX: number; startY: number; offsetX: number; offsetY: number; width: number; height: number; moved: boolean } | null>(null);
  const sidebarResizeFrameRef = useRef<number | null>(null);
  const mobileDragFrameRef = useRef<number | null>(null);
  const pendingSidebarRef = useRef<{ collapsed: boolean; width: number } | null>(null);
  const pendingMobileDragRef = useRef<{ left: number; y: number } | null>(null);
  const workspaceRef = useRef<HTMLElement | null>(null);
  const externalItems = [
    { id: 'aitag', label: 'AITag', icon: icons.tag },
    { id: 'codex', label: '所长法典', icon: icons.codex },
    { id: 'danbooru', label: 'Danbooru', icon: icons.danbooru },
    { id: 'pixiv', label: 'Pixiv', icon: icons.pixiv },
  ] as const;
  const externalActiveItem = externalItems.find(item => item.id === activeView);
  const desktopGroups = [
    { label: '工作区', items: [
      { id: 'list', label: '风格串', icon: icons.list },
      { id: 'playground', label: '实验室', icon: icons.lab },
      { id: 'comic', label: '漫画', icon: LayoutGrid },
      { id: 'roll', label: 'Roll 串', icon: Dice5 },
    ] },
    { label: '资源库', items: [
      { id: 'library', label: '画师库', icon: icons.artist },
      { id: 'characters', label: '角色库', icon: icons.character },
      { id: 'content-library', label: '提示词库', icon: Library },
      { id: 'inspiration', label: '收藏库', icon: icons.inspiration },
      { id: 'external-browse', label: '素材浏览', icon: Images },
    ] },
    { label: '记录', items: [
      { id: 'history', label: '历史', icon: icons.history },
      { id: 'footprint', label: '创作足迹', icon: icons.footprint },
    ] },
  ];

  useEffect(() => {
    const openSettings = (event: Event) => {
      const section = (event as CustomEvent<{ section?: SettingsSection }>).detail?.section;
      if (section && ['appearance', 'generation', 'privacy', 'novelai', 'agent', 'resources', 'connections', 'storage', 'about', 'maintenance'].includes(section)) setSettingsSection(section);
      else setSettingsSection('home');
      setShowSettings(true);
    };
    window.addEventListener('nai-open-global-settings', openSettings);
    return () => window.removeEventListener('nai-open-global-settings', openSettings);
  }, []);

  useLayoutEffect(() => {
    const workspace = workspaceRef.current;
    if (!workspace) return;
    const syncEditorLayout = () => {
      const agentDocked = document.documentElement.classList.contains('agent-panel-docked');
      if (!agentDocked) {
        workspace.classList.remove('workspace-editor-compact');
        return;
      }
      // 编辑与预览各保留至少 280px；不能因打开助手就把常规桌面降成上下长页。
      workspace.classList.toggle('workspace-editor-compact', workspace.clientWidth < 560);
    };
    syncEditorLayout();
    const observer = new ResizeObserver(syncEditorLayout);
    observer.observe(workspace);
    const frame = window.requestAnimationFrame(syncEditorLayout);
    return () => {
      observer.disconnect();
      window.cancelAnimationFrame(frame);
    };
  }, [currentView]);
  // Roll 串挂在风格串页的骰子入口上，不再占资源库面板与桌面工作区分组。
  const resourceLibraryItems = [
    { id: 'library', label: '画师库', icon: icons.artist },
    { id: 'characters', label: '角色库', icon: icons.character },
    { id: 'content-library', label: '提示词库', icon: Library },
    { id: 'inspiration', label: '收藏库', icon: icons.inspiration },
  ];
  const externalBrowseItem = { id: 'external-browse', label: '素材浏览', icon: Images };
  const resourceItems = [...resourceLibraryItems, ...externalItems];
  const resourceActive = resourceItems.some(item => item.id === activeView);
  const navigateMobile = (id: string) => {
    setShowResources(false);
    onNavigate(id as AppView);
  };

  const setSidebarCollapsedAnimated = (next: boolean) => {
    setSidebarCollapsed(current => {
      if (current === next) return current;
      beginSidebarTransition();
      return next;
    });
  };
  useEffect(() => () => endSidebarTransition(), []);

  useEffect(() => {
    localStorage.setItem('nai_sidebar_collapsed', String(sidebarCollapsed));
  }, [sidebarCollapsed]);

  useEffect(() => {
    if (!sidebarCollapsed) setShowExternalBrowsePopover(false);
  }, [sidebarCollapsed]);

  useEffect(() => {
    const closeForMobile = () => { if (window.innerWidth < 768) setShowExternalBrowsePopover(false); };
    window.addEventListener('resize', closeForMobile);
    closeForMobile();
    return () => window.removeEventListener('resize', closeForMobile);
  }, []);

  const toggleExternalBrowseExpanded = () => setExternalBrowseExpanded(current => {
    const next = !current;
    localStorage.setItem('nai_sidebar_external_gallery_expanded', String(next));
    return next;
  });
  const navigateFromExternalPopover = (view: string) => {
    setShowExternalBrowsePopover(false);
    window.setTimeout(() => onNavigate(view as AppView), 0);
  };

  const startSidebarResize = (event: React.PointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    endSidebarTransition();
    const startX = event.clientX;
    const startWidth = sidebarCollapsed ? SIDEBAR_COLLAPSED_WIDTH : sidebarWidth;
    setIsSidebarResizing(true);
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';

    const handleMove = (moveEvent: PointerEvent) => {
      const rawWidth = startWidth + moveEvent.clientX - startX;
      pendingSidebarRef.current = rawWidth <= SIDEBAR_COLLAPSE_SNAP
        ? { collapsed: true, width: sidebarWidth }
        : { collapsed: false, width: clampSidebarWidth(rawWidth) };
      if (sidebarResizeFrameRef.current !== null) return;
      sidebarResizeFrameRef.current = window.requestAnimationFrame(() => {
        sidebarResizeFrameRef.current = null;
        const next = pendingSidebarRef.current;
        if (!next) return;
        setSidebarCollapsed(next.collapsed);
        if (!next.collapsed) setSidebarWidth(next.width);
      });
    };
    const handleEnd = () => {
      if (sidebarResizeFrameRef.current !== null) window.cancelAnimationFrame(sidebarResizeFrameRef.current);
      sidebarResizeFrameRef.current = null;
      const next = pendingSidebarRef.current;
      pendingSidebarRef.current = null;
      if (next) {
        setSidebarCollapsed(next.collapsed);
        if (!next.collapsed) {
          setSidebarWidth(next.width);
          localStorage.setItem('nai_sidebar_width', String(Math.round(next.width)));
        }
      }
      setIsSidebarResizing(false);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleEnd);
      window.removeEventListener('pointercancel', handleEnd);
    };
    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleEnd);
    window.addEventListener('pointercancel', handleEnd);
  };

  const startMobileAgentDrag = (event: React.PointerEvent<HTMLButtonElement>) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    event.preventDefault();
    const rect = event.currentTarget.getBoundingClientRect();
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Older mobile browsers can still use the window-level fallback below.
    }
    mobileAgentDragRef.current = {
      pointerId: event.pointerId,
      target: event.currentTarget,
      startX: event.clientX,
      startY: event.clientY,
      offsetX: event.clientX - rect.left,
      offsetY: event.clientY - rect.top,
      width: rect.width,
      height: rect.height,
      moved: false,
    };
    setMobileAgentDrag({ left: rect.left, y: clampMobileAgentY((rect.top + rect.height / 2) / window.innerHeight, Boolean(hideNav)) });

    const handleMove = (moveEvent: PointerEvent) => {
      const drag = mobileAgentDragRef.current;
      if (!drag || moveEvent.pointerId !== drag.pointerId) return;
      if (!drag.moved && Math.hypot(moveEvent.clientX - drag.startX, moveEvent.clientY - drag.startY) < 5) return;
      drag.moved = true;
      moveEvent.preventDefault();
      const left = Math.min(window.innerWidth - drag.width, Math.max(0, moveEvent.clientX - drag.offsetX));
      const centerY = moveEvent.clientY - drag.offsetY + drag.height / 2;
      pendingMobileDragRef.current = { left, y: clampMobileAgentY(centerY / window.innerHeight, Boolean(hideNav)) };
      if (mobileDragFrameRef.current !== null) return;
      mobileDragFrameRef.current = window.requestAnimationFrame(() => {
        mobileDragFrameRef.current = null;
        if (pendingMobileDragRef.current) setMobileAgentDrag(pendingMobileDragRef.current);
      });
    };
    const finishDrag = (endEvent: PointerEvent, cancelled = false) => {
      const drag = mobileAgentDragRef.current;
      if (!drag || endEvent.pointerId !== drag.pointerId) return;
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleEnd);
      window.removeEventListener('pointercancel', handleCancel);
      try {
        if (drag.target.hasPointerCapture(drag.pointerId)) drag.target.releasePointerCapture(drag.pointerId);
      } catch {
        // The browser may already have released capture after a cancelled gesture.
      }
      mobileAgentDragRef.current = null;
      if (mobileDragFrameRef.current !== null) window.cancelAnimationFrame(mobileDragFrameRef.current);
      mobileDragFrameRef.current = null;
      pendingMobileDragRef.current = null;
      if (drag.moved && !cancelled) {
        const centerY = endEvent.clientY - drag.offsetY + drag.height / 2;
        const next: MobileAgentDock = {
          side: endEvent.clientX < window.innerWidth / 2 ? 'left' : 'right',
          y: clampMobileAgentY(centerY / window.innerHeight, Boolean(hideNav)),
        };
        setMobileAgentDock(next);
        localStorage.setItem('nai_mobile_agent_dock', JSON.stringify({ ...next, version: MOBILE_AGENT_DOCK_VERSION }));
      }
      setMobileAgentDrag(null);
      if (!drag.moved && !cancelled) openAssistant();
    };
    const handleEnd = (endEvent: PointerEvent) => finishDrag(endEvent);
    const handleCancel = (cancelEvent: PointerEvent) => finishDrag(cancelEvent, true);
    window.addEventListener('pointermove', handleMove, { passive: false });
    window.addEventListener('pointerup', handleEnd);
    window.addEventListener('pointercancel', handleCancel);
  };

  return (
    <div className="workspace-canvas relative flex h-[100dvh] bg-gray-50 font-sans text-gray-900 transition-colors duration-300 dark:bg-gray-900 dark:text-gray-100">
      <aside
        data-collapsed={sidebarCollapsed}
        data-resizing={isSidebarResizing}
        onTransitionEnd={event => {
          if (event.target === event.currentTarget && event.propertyName === 'width') endSidebarTransition();
        }}
        style={{ width: sidebarCollapsed ? SIDEBAR_COLLAPSED_WIDTH : sidebarWidth }}
        className={`app-sidebar relative z-40 hidden flex-shrink-0 flex-col border-r border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-950 md:flex ${isSidebarResizing ? '' : 'transition-[width] duration-200 ease-out'}`}
      >
        <div className="relative flex h-14 flex-none items-center pl-[18px] pr-3">
          {sidebarCollapsed ? (
            <>
              <button
                type="button"
                onClick={() => setSidebarCollapsedAnimated(false)}
                className="flex h-8 w-8 flex-none cursor-pointer items-center justify-center rounded-xl border border-[var(--nai-accent)]/20 bg-[var(--nai-accent)]/15 text-[var(--nai-accent)] shadow-xs outline-none transition hover:scale-105 hover:bg-[var(--nai-accent)]/25 focus-visible:ring-2 focus-visible:ring-indigo-500"
                data-safe-mode-ignore="true"
                aria-label={t("展开侧边栏")}
                title={t("NAI Atelier（点击展开侧边栏）")}
              >
                <Palette className="h-4.5 w-4.5" strokeWidth={2.2} />
              </button>
              <button
                type="button"
                onClick={() => setSidebarCollapsedAnimated(false)}
                className="appearance-group absolute -right-3 top-1/2 z-50 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full border border-gray-200 bg-white text-gray-600 shadow-sm outline-none transition hover:border-indigo-400 hover:bg-indigo-50 hover:text-indigo-600 focus-visible:ring-2 focus-visible:ring-indigo-500 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300 dark:hover:border-indigo-500 dark:hover:bg-gray-800 dark:hover:text-indigo-400"
                aria-label={t("展开侧边栏")}
                title={t("展开侧边栏")}
              >
                <ChevronRight className="h-3.5 w-3.5" strokeWidth={2.5} />
              </button>
            </>
          ) : (
            <>
              <div className="flex h-8 w-8 flex-none items-center justify-center rounded-xl border border-[var(--nai-accent)]/20 bg-[var(--nai-accent)]/15 text-[var(--nai-accent)] shadow-xs transition-colors" data-safe-mode-ignore="true" aria-hidden="true">
                <Palette className="h-4.5 w-4.5" strokeWidth={2.2} />
              </div>
              <span className="app-sidebar-label ml-2.5 min-w-0 flex-1 truncate whitespace-nowrap text-sm font-bold tracking-wide text-gray-800 dark:text-gray-200">NAI Atelier</span>
              <button
                type="button"
                onClick={() => setSidebarCollapsedAnimated(true)}
                className="flex h-7 w-7 flex-none items-center justify-center rounded-lg text-gray-400 outline-none transition hover:bg-gray-100 hover:text-indigo-600 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-indigo-500 dark:hover:bg-gray-800"
                aria-label={t("折叠侧边栏")}
                title={t("折叠侧边栏")}
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
            </>
          )}
        </div>

        <nav className="app-sidebar-nav min-h-0 flex-1 overflow-x-hidden overflow-y-auto px-2.5 py-2">
          {desktopGroups.map((group, groupIndex) => <div key={group.label} className={groupIndex ? 'mt-2 border-t border-gray-100 pt-2 dark:border-gray-800' : ''}>
            <div aria-hidden={sidebarCollapsed} className="app-sidebar-group-label mb-1 overflow-hidden whitespace-nowrap px-3 text-micro font-bold uppercase tracking-[0.16em] text-gray-500 dark:text-gray-400">{t(group.label)}</div>
            <div className="space-y-1">{group.items.map(item => {
              if (item.id === 'external-browse') {
                const active = Boolean(externalActiveItem);
                const browseLabel = externalActiveItem ? t('素材浏览：{0}', [t(externalActiveItem.label)]) : t('素材浏览');
                return <React.Fragment key={item.id}>
                  <button
                    ref={sidebarCollapsed ? externalBrowseTriggerRef : undefined}
                    type="button"
                    title={sidebarCollapsed ? browseLabel : undefined}
                    aria-label={browseLabel}
                    aria-current={active ? 'location' : undefined}
                    aria-expanded={sidebarCollapsed ? showExternalBrowsePopover : externalBrowseExpanded}
                    aria-controls={sidebarCollapsed ? showExternalBrowsePopover ? 'external-gallery-popover' : undefined : 'external-gallery-links'}
                    aria-haspopup={sidebarCollapsed ? 'dialog' : undefined}
                    onClick={() => sidebarCollapsed ? setShowExternalBrowsePopover(value => !value) : toggleExternalBrowseExpanded()}
                    className={`app-sidebar-nav-item relative flex h-11 w-full items-center overflow-hidden rounded-xl pl-[15px] pr-2.5 outline-none transition-colors focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-indigo-500 ${active ? 'bg-indigo-50 font-bold text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300' : 'font-medium text-gray-600 hover:bg-gray-100 hover:text-gray-900 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-gray-100'}`}
                  >
                    {active && <span className="absolute left-0 top-2 bottom-2 w-0.5 rounded-full bg-indigo-500" />}
                    <item.icon aria-hidden="true" className="h-[18px] w-[18px] flex-none" strokeWidth={1.85} />
                    <span aria-hidden={sidebarCollapsed} className="app-sidebar-label ml-2.5 flex min-w-0 flex-1 flex-col justify-center overflow-hidden whitespace-nowrap text-left text-[13px] leading-[1.15]">
                      <span className="truncate">{t(item.label)}</span>
                      {!externalBrowseExpanded && externalActiveItem && <span className={`truncate text-micro font-normal ${active ? 'text-current opacity-80' : 'text-gray-400'}`}>{t(externalActiveItem.label)}</span>}
                    </span>
                    <ChevronRight aria-hidden="true" className={`app-sidebar-label ml-auto h-3.5 w-3.5 flex-none transition-[transform,opacity] ${externalBrowseExpanded ? 'rotate-90' : ''}`} />
                  </button>
                  <div id="external-gallery-links" hidden={!externalBrowseExpanded} inert={sidebarCollapsed} aria-hidden={sidebarCollapsed} className="app-sidebar-sources"><div className="min-h-0 space-y-1 overflow-hidden pl-3">
                    {externalItems.map(source => {
                      const sourceActive = activeView === source.id;
                      return <button key={source.id} type="button" aria-current={sourceActive ? 'page' : undefined} onMouseEnter={() => onPrefetchView?.(source.id as AppView)} onFocus={() => onPrefetchView?.(source.id as AppView)} onClick={() => onNavigate(source.id as AppView)} className={`relative flex h-11 w-full items-center overflow-hidden rounded-xl px-3 text-left outline-none transition-colors focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-indigo-500 ${sourceActive ? 'bg-indigo-50 font-bold text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300' : 'font-medium text-gray-600 hover:bg-gray-100 hover:text-gray-900 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-gray-100'}`}>
                        {sourceActive && <span className="absolute left-0 top-2 bottom-2 w-0.5 rounded-full bg-indigo-500" />}
                        <source.icon aria-hidden="true" className="h-4 w-4 flex-none" strokeWidth={1.85} />
                        <span className="ml-2.5 min-w-0 truncate whitespace-nowrap text-[13px]">{t(source.label)}</span>
                      </button>;
                    })}
                  </div></div>
                  {sidebarCollapsed && showExternalBrowsePopover && <ImagePreviewPortal><InteractionPopover id="external-gallery-popover" label="素材浏览" anchorRef={externalBrowseTriggerRef} onClose={() => setShowExternalBrowsePopover(false)} width={176} placement="right" className="p-1">
                    <div>
                      {externalItems.map(source => {
                        const sourceActive = activeView === source.id;
                        return <button key={source.id} type="button" aria-current={sourceActive ? 'page' : undefined} onMouseEnter={() => onPrefetchView?.(source.id as AppView)} onFocus={() => onPrefetchView?.(source.id as AppView)} onClick={() => navigateFromExternalPopover(source.id)} className={`flex h-8 min-h-8 [@media(pointer:coarse)]:min-h-11 w-full items-center gap-2 rounded-lg px-2 text-left text-[13px] outline-none transition-colors focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-indigo-500 ${sourceActive ? 'bg-indigo-50 font-bold text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300' : 'font-medium text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-800'}`}>
                          <source.icon aria-hidden="true" className="h-4 w-4 flex-none" strokeWidth={1.85} /><span className="min-w-0 truncate">{t(source.label)}</span>
                        </button>;
                      })}
                    </div>
                  </InteractionPopover></ImagePreviewPortal>}
                </React.Fragment>;
              }
              const active = activeView === item.id;
              return <button key={item.id} type="button" title={sidebarCollapsed ? t(item.label) : undefined} aria-label={t(item.label)} aria-current={active ? 'page' : undefined} onMouseEnter={() => onPrefetchView?.(item.id as AppView)} onFocus={() => onPrefetchView?.(item.id as AppView)} onClick={() => onNavigate(item.id as AppView)} className={`app-sidebar-nav-item relative flex h-11 w-full items-center overflow-hidden rounded-xl pl-[15px] pr-2.5 outline-none transition-colors focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-indigo-500 ${active ? 'bg-indigo-50 font-bold text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300' : 'font-medium text-gray-600 hover:bg-gray-100 hover:text-gray-900 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-gray-100'}`}>
                {active && <span className="absolute left-0 top-2 bottom-2 w-0.5 rounded-full bg-indigo-500" />}
                <item.icon aria-hidden="true" className="h-[18px] w-[18px] flex-none" strokeWidth={1.85} />
                <span aria-hidden={sidebarCollapsed} className="app-sidebar-label ml-2.5 min-w-0 truncate whitespace-nowrap text-[13px]">{t(item.label)}</span>
              </button>;
            })}</div>
          </div>)}
        </nav>

        <div className="app-sidebar-nav relative flex flex-none flex-col gap-2 border-t border-gray-200 px-2.5 py-2 dark:border-gray-800">
          <button
            type="button"
            onMouseEnter={onPrefetchAgent}
            onFocus={onPrefetchAgent}
            onClick={openAssistant}
            title={sidebarCollapsed ? assistantLabel : undefined}
            aria-label={assistantLabel}
            className="relative app-sidebar-nav-item flex h-11 w-full items-center overflow-hidden rounded-xl bg-indigo-700 pl-[14px] pr-3 text-white shadow-md shadow-indigo-500/15 outline-none transition-colors hover:bg-indigo-600 focus-visible:ring-2 focus-visible:ring-indigo-400 dark:border dark:border-indigo-400/25 dark:bg-gradient-to-r dark:from-indigo-600/90 dark:to-violet-700/90 dark:shadow-lg dark:shadow-indigo-950/40 dark:hover:from-indigo-500 dark:hover:to-violet-600"
          >
            {isComic ? <ComicArtistIcon intro={showArtistIntro} /> : <Sparkles className="h-5 w-5 flex-none" />}
            <span aria-hidden={sidebarCollapsed} className="app-sidebar-label ml-2.5 truncate whitespace-nowrap text-sm font-bold">{assistantLabel}</span>
          </button>
          {isComic && sidebarCollapsed && showArtistIntro && (
            <span aria-hidden="true" className="pointer-events-none absolute left-full top-3 z-10 ml-1 whitespace-nowrap rounded-lg border border-gray-200 bg-white px-2.5 py-2 text-xs font-medium text-gray-800 shadow-md dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100">
              {assistantLabel}
            </span>
          )}
          <div className="appearance-group overflow-hidden rounded-xl border border-gray-200 bg-gray-50/70 dark:border-gray-800/80 dark:bg-gray-900/80">
            {naiChannelMode !== 'per-use' && <>
              <AnlasBalanceBar collapsed={sidebarCollapsed} budget={anlasBudget} subscription={novelaiSubscription} />
              <OpusUsageBar collapsed={sidebarCollapsed} />
            </>}
            <button type="button" onClick={toggleSafeMode} title={sidebarCollapsed ? t("安全模式：{0}", [safeMode ? t('开') : t('关')]) : undefined} aria-label={t("安全模式：{0}", [safeMode ? t('开') : t('关')])} aria-pressed={safeMode} className="app-sidebar-nav-item relative flex h-11 w-full items-center overflow-hidden border-b border-gray-200 pl-[13px] pr-3 text-gray-600 outline-none transition-colors hover:bg-gray-100 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald-500 dark:border-gray-800/80 dark:text-gray-300 dark:hover:bg-gray-800/70"><span className="flex min-w-0 flex-1 items-center"><span className="relative flex-none"><ShieldCheck className={`h-5 w-5 ${safeMode ? 'text-emerald-700 dark:text-emerald-400' : ''}`} />{sidebarCollapsed && safeMode && <span className="absolute -right-1 -top-1 h-2 w-2 rounded-full border border-white bg-emerald-500 dark:border-gray-900" />}</span><span aria-hidden={sidebarCollapsed} className="app-sidebar-label ml-2 truncate whitespace-nowrap text-xs font-medium">{t("安全模式")}</span></span><span aria-hidden={sidebarCollapsed} className={`app-sidebar-label relative ml-2 h-6 w-11 flex-none rounded-full transition-[background-color,opacity] ${safeMode ? 'bg-emerald-500' : 'bg-gray-300 dark:bg-gray-700'}`}><span className={`absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow-sm transition-transform duration-200 ${safeMode ? 'translate-x-5' : 'translate-x-0'}`} /></span></button>
            <button type="button" onMouseEnter={prefetchGlobalSettings} onFocus={prefetchGlobalSettings} onClick={() => { setSettingsSection('home'); setShowSettings(true); }} title={sidebarCollapsed ? (updateNotice.hasUnreadUpdate ? t("全局设置（发现新版本 v{0}）", [updateNotice.latestVersion]) : t("全局设置")) : undefined} aria-label={updateNotice.hasUnreadUpdate ? t("全局设置（发现新版本 v{0}）", [updateNotice.latestVersion]) : t("全局设置")} className="app-sidebar-nav-item flex h-11 w-full items-center overflow-hidden pl-[13px] pr-3 text-gray-600 outline-none transition-colors hover:bg-gray-100 hover:text-gray-900 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-indigo-500 dark:text-gray-300 dark:hover:bg-gray-800/70 dark:hover:text-white"><span className="relative flex-none"><Settings className="h-5 w-5" />{sidebarCollapsed && updateNotice.hasUnreadUpdate && <span aria-hidden="true" className="absolute -right-1 -top-1 h-2 w-2 rounded-full border border-white bg-indigo-500 dark:border-gray-900" />}</span><span aria-hidden={sidebarCollapsed} className="app-sidebar-label ml-2 min-w-0 flex-1 truncate whitespace-nowrap text-left text-xs font-medium">{t("全局设置")}</span>{updateNotice.hasUnreadUpdate && <span aria-hidden={sidebarCollapsed} className="app-sidebar-label ml-1.5 flex-none rounded-full bg-indigo-600 px-1.5 py-0.5 text-[9px] font-bold leading-none tracking-wider text-white dark:bg-indigo-500">NEW</span>}</button>
          </div>
        </div>

        {!sidebarCollapsed && <button type="button" aria-label={t("调整侧边栏宽度")} title={t("拖动调整宽度；双击恢复默认")} onPointerDown={startSidebarResize} onDoubleClick={() => { setSidebarCollapsed(false); setSidebarWidth(SIDEBAR_DEFAULT_WIDTH); localStorage.setItem('nai_sidebar_width', String(SIDEBAR_DEFAULT_WIDTH)); }} className="group absolute -right-1 top-0 bottom-0 z-30 hidden w-2 cursor-col-resize outline-none md:block"><span className={`absolute inset-y-0 left-1/2 w-px -translate-x-1/2 transition-colors ${isSidebarResizing ? 'bg-indigo-500' : 'bg-transparent group-hover:bg-indigo-400'}`} /></button>}
      </aside>

      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {topBar}
        <main ref={workspaceRef} className={`app-workspace workspace-container relative isolate flex min-w-0 flex-1 flex-col overflow-hidden bg-white transition-colors duration-300 dark:bg-gray-900 ${hideNav ? 'pb-0' : 'pb-[calc(4.25rem+env(safe-area-inset-bottom))]'} md:pb-0`}>
        {children}</main>
      </div>

      {/* 提示置于 <main> 的 isolate 层叠上下文之外，确保压在 ImagePreviewPortal 弹窗（z-[1250]）之上，同时仍相对除去侧边栏的工作区居中。 */}
      {toast && <div role={toast.type === "error" ? "alert" : "status"} style={{ '--nai-toast-left': `${sidebarCollapsed ? SIDEBAR_COLLAPSED_WIDTH : sidebarWidth}px` } as React.CSSProperties} className={`app-workspace-toast pointer-events-none absolute inset-x-0 z-[2300] flex justify-center px-4 md:left-[var(--nai-toast-left)] ${activeView === 'comic' ? 'top-14 md:top-20' : 'top-4 md:top-12'}`}><div onMouseEnter={onToastPause} onMouseLeave={onToastResume} onFocus={onToastPause} onBlur={onToastResume} className={`pointer-events-auto flex max-w-full items-center justify-center gap-2.5 rounded-xl px-5 py-3 text-center shadow-xl ${toast.type === 'error' ? 'bg-red-500 text-white' : 'appearance-contrast bg-gray-800 text-white dark:bg-white dark:text-gray-900'}`}>{toast.type === 'error' ? <XCircle className="h-4 w-4 flex-none" /> : <CheckCircle2 className="h-4 w-4 flex-none" />}<span className="min-w-0 break-words text-sm font-medium">{t(toast.message)}</span>{toast.action && <button type="button" onClick={() => { const action = toast.action; onToastDismiss?.(); void action?.onClick(); }} className={`ml-1 inline-flex shrink-0 items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold transition ${toast.type === 'error' ? 'bg-white/20 text-white hover:bg-white/30' : 'bg-white/15 text-white hover:bg-white/25 dark:bg-gray-900/10 dark:text-gray-900 dark:hover:bg-gray-900/20'}`}>{t(toast.action.label)}</button>}</div></div>}

      {!showResources && !showSettings && <button
        type="button"
        onPointerDown={startMobileAgentDrag}
        onClick={event => { if (event.detail === 0) openAssistant(); }}
        aria-label={isComic ? t('打开漫画家助手') : t('打开创作助手')}
        title={isComic ? t('漫画家助手（可拖动）') : t('创作助手（可拖动）')}
        style={mobileAgentDrag
          ? { left: mobileAgentDrag.left, right: 'auto', top: `${clampMobileAgentY(mobileAgentDrag.y, Boolean(hideNav)) * 100}dvh` }
          : { left: mobileAgentDock.side === 'left' ? 0 : 'auto', right: mobileAgentDock.side === 'right' ? 0 : 'auto', top: `${clampMobileAgentY(mobileAgentDock.y, Boolean(hideNav)) * 100}dvh` }}
        className={`fixed z-[950] flex h-11 w-11 touch-none select-none items-center justify-center border border-indigo-300/70 bg-gradient-to-br from-indigo-500 to-violet-600 text-white shadow-md shadow-indigo-950/20 outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 focus-visible:ring-offset-2 dark:border-indigo-400/40 dark:from-indigo-600 dark:to-violet-700 md:hidden ${mobileAgentDrag ? 'cursor-grabbing rounded-xl transition-none' : `cursor-grab transition-all duration-200 hover:from-indigo-400 hover:to-violet-500 ${mobileAgentDock.side === 'left' ? 'rounded-r-xl border-l-0' : 'rounded-l-xl border-r-0'}`} -translate-y-1/2`}
      >
        {isComic ? <ComicArtistIcon intro={showArtistIntro && !mobileAgentDrag} /> : <Sparkles className="h-4 w-4" aria-hidden="true" />}
      </button>}

      {!hideNav && <>
        {showResources && <div className="fixed inset-0 z-[950] bg-black/35 backdrop-blur-[2px] md:hidden" onClick={requestResourcesClose}><div ref={resourceMenuRef} role="dialog" aria-modal="true" aria-label={t("资源库菜单")} className="appearance-panel appearance-overlay absolute bottom-[calc(var(--mobile-bottom-inset)+0.5rem)] left-3 right-3 rounded-3xl border border-gray-200 bg-white p-3 shadow-2xl dark:border-gray-800 dark:bg-gray-900" onClick={event => event.stopPropagation()}><div className="mx-auto mb-2 h-1.5 w-12 rounded-full bg-gray-300 dark:bg-gray-600" /><div className="mb-2 flex items-center justify-between gap-2 px-2"><div className="flex min-w-0 items-center gap-1.5">{resourceLevel === 'external' && <button type="button" onClick={() => setResourceLevel('root')} className="appearance-group mobile-touch flex items-center justify-center rounded-full bg-gray-100 dark:bg-gray-800" aria-label={t("返回资源库")}><ChevronLeft className="h-[18px] w-[18px]" /></button>}<span className="min-w-0 truncate text-sm font-bold">{t(resourceLevel === 'external' ? "素材浏览" : "资源库")}</span></div><button onClick={requestResourcesClose} className="appearance-group mobile-touch flex items-center justify-center rounded-full bg-gray-100 dark:bg-gray-800" aria-label={t("关闭资源库菜单")}><X className="h-[18px] w-[18px]" /></button></div><div className={`grid gap-2 ${resourceLevel === 'external' ? 'grid-cols-2' : 'grid-cols-3'}`}>{(resourceLevel === 'external' ? externalItems : [...resourceLibraryItems, externalBrowseItem]).map(item => { const ResourceIcon = item.icon; const external = item.id === 'external-browse'; const active = external ? Boolean(externalActiveItem) : activeView === item.id; return <button key={item.id} onClick={() => external ? setResourceLevel('external') : navigateMobile(item.id)} className={`flex min-h-16 flex-col items-center justify-center gap-1.5 rounded-2xl px-1 ${active ? 'bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-300' : 'appearance-group bg-gray-50 text-gray-600 dark:bg-gray-800 dark:text-gray-300'}`}><span className="flex h-6 w-6 items-center justify-center"><ResourceIcon className="h-[18px] w-[18px]" strokeWidth={1.8} /></span><span className="max-w-full truncate text-meta font-medium leading-none">{t(item.label)}</span></button>; })}</div></div></div>}
        <div className="app-mobile-nav fixed bottom-0 left-0 right-0 z-50 flex h-[calc(4.25rem+env(safe-area-inset-bottom))] items-start border-t border-gray-200 bg-white/95 px-1 pt-1.5 pb-[env(safe-area-inset-bottom)] backdrop-blur dark:border-gray-800 dark:bg-gray-950/95 md:hidden">
          <MobileNavButton label={t("风格串")} active={activeView === 'list' || activeView === 'roll'} icon={icons.list} onClick={() => navigateMobile('list')} />
          <MobileNavButton label={t("资源库")} active={resourceActive || showResources} icon={icons.resources} onClick={() => { if (showResources) requestResourcesClose(); else setShowResources(true); }} />
          <MobileNavButton label={t("实验室")} active={activeView === 'playground' || activeView === 'comic'} icon={icons.lab} onClick={() => navigateMobile('playground')} />
          <MobileNavButton label={t("历史")} active={activeView === 'history' || activeView === 'footprint'} icon={icons.history} onClick={() => navigateMobile('history')} />
          <MobileNavButton label={t("设置")} active={showSettings} icon={icons.settings} badgeDot={updateNotice.hasUnreadUpdate} onClick={() => { setSettingsSection('home'); setShowSettings(true); }} />
        </div>
      </>}

      {showSettings && <React.Suspense fallback={null}><GlobalSettings open onClose={() => setShowSettings(false)} initialSection={settingsSection} notify={notify} isDark={isDark} themeMode={themeMode} setThemeMode={setThemeMode} appearancePreferences={appearancePreferences} setAppearancePreferences={setAppearancePreferences} safeMode={safeMode} safeModeStartup={safeModeStartup} safeModeHideTitles={safeModeHideTitles} setSafeModeStartup={setSafeModeStartup} setSafeModeHideTitles={setSafeModeHideTitles} toggleSafeMode={toggleSafeMode} /></React.Suspense>}
    </div>
  );
};
