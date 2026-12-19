import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Brush,
  CircleUserRound,
  Clock3,
  Dice5,
  FlaskConical,
  Footprints,
  Heart,
  Layers,
  LayoutGrid,
  Library,
  Pencil,
  Plus,
  Tag,
  X,
} from 'lucide-react';
import { t, useLanguage } from '../services/i18n';
import type { PromptChain } from '../types';
import {
  WORKSPACE_VIEW_LABELS,
  type WorkspaceTab,
} from '../services/workspaceTabs';
import { DanbooruIcon, PixivIcon } from './PlatformIcons';
import { ImagePreviewPortal } from './ImagePreviewPortal';
import { useGlassRefraction } from './useGlassRefraction';
import './workspaceTabBar.css';

interface WorkspaceTabBarProps {
  tabs: WorkspaceTab[];
  activeTabId: string;
  chains: PromptChain[];
  dirtyTabIds: ReadonlySet<string>;
  generatingTabIds: ReadonlySet<string>;
  safeMode: boolean;
  /** 液态玻璃下当前页面存在展开顶栏时设为 true，O(1) 控制两栏无缝合体，避免深层 :has() 全树扫描。 */
  joinedWithChrome?: boolean;
  onActivate: (tabId: string) => void;
  onClose: (tabId: string) => void;
  onCloseOthers: (tabId: string) => void;
  onCloseToRight: (tabId: string) => void;
  onCreateDraft: () => void;
  onRenameDraft: (tabId: string, title: string) => void;
  onReorder: (fromTabId: string, toTabId: string) => void;
}

const VIEW_ICON_MAP: Record<string, React.ElementType> = {
  list: Layers,
  characters: CircleUserRound,
  'content-library': Library,
  library: Brush,
  aitag: Tag,
  codex: BookOpen,
  danbooru: DanbooruIcon,
  pixiv: PixivIcon,
  inspiration: Heart,
  history: Clock3,
  footprint: Footprints,
  roll: Dice5,
  comic: LayoutGrid,
  playground: FlaskConical,
  edit: Layers,
};

interface ContextMenuState {
  tabId: string;
  x: number;
  y: number;
}

const WorkspaceTabBarInner: React.FC<WorkspaceTabBarProps> = ({
  tabs,
  activeTabId,
  chains,
  dirtyTabIds,
  generatingTabIds,
  safeMode,
  joinedWithChrome = false,
  onActivate,
  onClose,
  onCloseOthers,
  onCloseToRight,
  onCreateDraft,
  onRenameDraft,
  onReorder,
}) => {
  useLanguage();
  const barRef = useRef<HTMLDivElement>(null);
  useGlassRefraction(barRef, joinedWithChrome ? { edges: { bottom: false } } : undefined);
  const stripRef = useRef<HTMLDivElement>(null);
  const renameInputRef = useRef<HTMLInputElement>(null);
  const [editingTabId, setEditingTabId] = useState<string | null>(null);
  const [editingDraft, setEditingDraft] = useState('');
  const [draggingTabId, setDraggingTabId] = useState<string | null>(null);
  const [dragOverTabId, setDragOverTabId] = useState<string | null>(null);
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [barWidth, setBarWidth] = useState(0);

  // 监测标签栏可用宽度，像 Chrome 一样按均摊宽度平滑切入紧凑/图标态，避免十几个标签就顶掉左侧。
  useEffect(() => {
    const bar = barRef.current;
    if (!bar) return;
    const sync = () => setBarWidth(bar.clientWidth);
    sync();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(sync);
    observer.observe(bar);
    return () => observer.disconnect();
  }, []);

  const availableForTabs = Math.max(0, barWidth - 44);
  const avgTabWidth = tabs.length > 0 && availableForTabs > 0 ? availableForTabs / tabs.length : 168;
  const isCrowded = tabs.length > 1 && avgTabWidth < 76;
  const isIconOnly = tabs.length > 1 && avgTabWidth < 50;

  const chainById = useMemo(
    () => new Map(chains.map(chain => [chain.id, chain])),
    [chains],
  );

  // 仅当激活标签滚出可视横向范围时才平滑滚动，已可见时零额外布局读取与动画。
  useEffect(() => {
    const strip = stripRef.current;
    if (!strip || strip.scrollWidth <= strip.clientWidth) return;
    const activeEl = strip.querySelector<HTMLElement>(`[data-tab-id="${CSS.escape(activeTabId)}"]`);
    if (!activeEl || typeof activeEl.scrollIntoView !== 'function') return;
    const elLeft = activeEl.offsetLeft;
    const elRight = elLeft + activeEl.offsetWidth;
    if (elLeft < strip.scrollLeft || elRight > strip.scrollLeft + strip.clientWidth) {
      activeEl.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
    }
  }, [activeTabId, tabs.length]);

  useEffect(() => {
    if (!editingTabId) return;
    renameInputRef.current?.focus();
    renameInputRef.current?.select();
  }, [editingTabId]);

  useEffect(() => {
    if (!contextMenu) return;
    const close = () => setContextMenu(null);
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
    };
    window.addEventListener('pointerdown', close);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', close);
    return () => {
      window.removeEventListener('pointerdown', close);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', close);
    };
  }, [contextMenu]);

  const resolveTabLabel = (tab: WorkspaceTab): string => {
    if (tab.kind === 'edit' && tab.chainId) {
      const chain = chainById.get(tab.chainId);
      return chain?.name || tab.title || t('风格串');
    }
    if (tab.kind === 'playground') {
      return tab.title?.trim() || t('实验室');
    }
    return t(WORKSPACE_VIEW_LABELS[tab.view] || tab.view);
  };

  const beginRename = (tab: WorkspaceTab) => {
    if (tab.kind !== 'playground') return;
    setEditingTabId(tab.id);
    setEditingDraft(resolveTabLabel(tab));
  };

  const commitRename = () => {
    if (!editingTabId) return;
    const trimmed = editingDraft.trim();
    if (trimmed) {
      onRenameDraft(editingTabId, trimmed);
    }
    setEditingTabId(null);
  };

  const handleWheel = (event: React.WheelEvent<HTMLDivElement>) => {
    const strip = stripRef.current;
    if (!strip || strip.scrollWidth <= strip.clientWidth) return;
    if (Math.abs(event.deltaY) > Math.abs(event.deltaX)) {
      strip.scrollLeft += event.deltaY;
    }
  };

  const contextTab = contextMenu ? tabs.find(tab => tab.id === contextMenu.tabId) || null : null;
  const contextTabIndex = contextTab ? tabs.findIndex(tab => tab.id === contextTab.id) : -1;
  const menuLeft = contextMenu ? Math.min(contextMenu.x, Math.max(8, (typeof window !== 'undefined' ? window.innerWidth : 1280) - 180)) : 0;
  const menuTop = contextMenu ? Math.min(contextMenu.y, Math.max(8, (typeof window !== 'undefined' ? window.innerHeight : 720) - 180)) : 0;

  return (
    <div
      ref={barRef}
      className="workspace-tabbar"
      role="tablist"
      aria-label={t('工作区标签')}
      data-chrome-joined={joinedWithChrome ? 'true' : undefined}
    >
      <div
        ref={stripRef}
        className="workspace-tabbar-strip"
        data-crowded={isCrowded ? 'true' : undefined}
        data-icon-only={isIconOnly ? 'true' : undefined}
        onWheel={handleWheel}
      >
        {tabs.map(tab => {
          const active = tab.id === activeTabId;
          const dirty = dirtyTabIds.has(tab.id);
          const generating = generatingTabIds.has(tab.id);
          const label = resolveTabLabel(tab);
          const chain = tab.kind === 'edit' && tab.chainId ? chainById.get(tab.chainId) : undefined;
          const IconComponent = tab.kind === 'edit' && chain?.type === 'character'
            ? CircleUserRound
            : (VIEW_ICON_MAP[tab.view] || Layers);
          const isEditingThis = editingTabId === tab.id;
          const showThumb = Boolean(tab.kind === 'edit' && chain?.previewImage && !safeMode);

          return (
            <div
              key={tab.id}
              data-tab-id={tab.id}
              data-active={active}
              data-dirty={dirty}
              data-drag-over={dragOverTabId === tab.id && draggingTabId !== tab.id}
              role="tab"
              aria-selected={active}
              tabIndex={active ? 0 : -1}
              draggable={!isEditingThis}
              title={label}
              onPointerDown={event => {
                // 左键按下即切换（对齐 Chrome 原生标签手感，省掉松手 60~100ms 延迟）；
                // 跳过关闭按钮、正在重命名或已激活标签（不干扰双击重命名与右键菜单）。
                if (event.button !== 0 || isEditingThis || active) return;
                if ((event.target as HTMLElement | null)?.closest('.workspace-tab-close')) return;
                onActivate(tab.id);
              }}
              onClick={() => {
                if (!isEditingThis && !active) onActivate(tab.id);
              }}
              onDoubleClick={event => {
                if (tab.kind === 'playground') {
                  event.stopPropagation();
                  beginRename(tab);
                }
              }}
              onMouseDown={event => {
                if (event.button === 1) {
                  event.preventDefault();
                }
              }}
              onAuxClick={event => {
                if (event.button === 1) {
                  event.preventDefault();
                  onClose(tab.id);
                }
              }}
              onContextMenu={event => {
                event.preventDefault();
                setContextMenu({ tabId: tab.id, x: event.clientX, y: event.clientY });
              }}
              onKeyDown={event => {
                if (isEditingThis) return;
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  onActivate(tab.id);
                }
              }}
              onDragStart={event => {
                setDraggingTabId(tab.id);
                event.dataTransfer.effectAllowed = 'move';
                event.dataTransfer.setData('text/plain', tab.id);
              }}
              onDragOver={event => {
                if (!draggingTabId || draggingTabId === tab.id) return;
                event.preventDefault();
                event.dataTransfer.dropEffect = 'move';
                setDragOverTabId(tab.id);
              }}
              onDragLeave={() => {
                setDragOverTabId(current => (current === tab.id ? null : current));
              }}
              onDrop={event => {
                event.preventDefault();
                const sourceId = draggingTabId || event.dataTransfer.getData('text/plain');
                if (sourceId && sourceId !== tab.id) {
                  onReorder(sourceId, tab.id);
                }
                setDraggingTabId(null);
                setDragOverTabId(null);
              }}
              onDragEnd={() => {
                setDraggingTabId(null);
                setDragOverTabId(null);
              }}
              className="workspace-tab"
            >
              {generating ? (
                <span className="relative flex h-3.5 w-3.5 shrink-0 items-center justify-center" aria-label={t('正在生成')}>
                  <span className="absolute inline-flex h-3 w-3 animate-ping rounded-full bg-indigo-400/75" />
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-indigo-500" />
                </span>
              ) : showThumb ? (
                <img
                  src={chain!.previewImage}
                  alt=""
                  className="h-4 w-4 shrink-0 rounded-[4px] object-cover ring-1 ring-black/10 dark:ring-white/15"
                />
              ) : (
                <IconComponent
                  aria-hidden="true"
                  className={`h-3.5 w-3.5 shrink-0 ${active ? 'text-indigo-600 dark:text-indigo-400' : 'opacity-75'}`}
                  strokeWidth={2}
                />
              )}

              {isEditingThis ? (
                <input
                  ref={renameInputRef}
                  type="text"
                  value={editingDraft}
                  onChange={event => setEditingDraft(event.target.value)}
                  onBlur={commitRename}
                  onClick={event => event.stopPropagation()}
                  onKeyDown={event => {
                    if (event.key === 'Enter') {
                      event.preventDefault();
                      commitRename();
                    } else if (event.key === 'Escape') {
                      event.preventDefault();
                      setEditingTabId(null);
                    }
                  }}
                  aria-label={t('重命名草稿')}
                  className="h-5 min-w-0 flex-1 rounded bg-gray-100 px-1 text-xs font-medium text-gray-900 outline-none ring-1 ring-indigo-500 dark:bg-gray-800 dark:text-gray-100"
                />
              ) : (
                <span className="workspace-tab-label min-w-0 flex-1 truncate">{label}</span>
              )}

              <button
                type="button"
                aria-label={t('关闭标签 {0}', [label])}
                title={dirty ? t('有未保存修改，点击关闭') : t('关闭标签')}
                onClick={event => {
                  event.stopPropagation();
                  onClose(tab.id);
                }}
                className="workspace-tab-close"
              >
                {dirty ? (
                  <>
                    <span className="workspace-tab-dirty-dot" aria-hidden="true" />
                    <span className="workspace-tab-close-icon-on-dirty">
                      <X className="h-3 w-3" aria-hidden="true" />
                    </span>
                  </>
                ) : (
                  <X className="h-3 w-3" aria-hidden="true" />
                )}
              </button>
            </div>
          );
        })}
      </div>
      <button
        type="button"
        onClick={onCreateDraft}
        aria-label={t('新建实验室草稿')}
        title={t('新建实验室草稿')}
        className="workspace-tab-add"
      >
        <Plus className="h-4 w-4" strokeWidth={2.2} aria-hidden="true" />
      </button>

      {contextMenu && contextTab && (
        <ImagePreviewPortal>
          <div
            role="menu"
            style={{ left: menuLeft, top: menuTop }}
            onPointerDown={event => event.stopPropagation()}
            className="appearance-panel fixed z-[1400] min-w-[164px] rounded-xl border border-gray-200 bg-white p-1 shadow-xl dark:border-gray-700 dark:bg-gray-900"
          >
            {contextTab.kind === 'playground' && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setContextMenu(null);
                  beginRename(contextTab);
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-gray-700 transition hover:bg-gray-100 dark:text-gray-200 dark:hover:bg-gray-800"
              >
                <Pencil className="h-3.5 w-3.5 opacity-75" aria-hidden="true" />
                <span>{t('重命名草稿')}</span>
              </button>
            )}
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setContextMenu(null);
                onClose(contextTab.id);
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-gray-700 transition hover:bg-gray-100 dark:text-gray-200 dark:hover:bg-gray-800"
            >
              <X className="h-3.5 w-3.5 opacity-75" aria-hidden="true" />
              <span>{t('关闭标签')}</span>
            </button>
            <button
              type="button"
              role="menuitem"
              disabled={tabs.length <= 1}
              onClick={() => {
                setContextMenu(null);
                onCloseOthers(contextTab.id);
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-gray-700 transition hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-40 dark:text-gray-200 dark:hover:bg-gray-800"
            >
              <span>{t('关闭其他标签')}</span>
            </button>
            <button
              type="button"
              role="menuitem"
              disabled={contextTabIndex < 0 || contextTabIndex >= tabs.length - 1}
              onClick={() => {
                setContextMenu(null);
                onCloseToRight(contextTab.id);
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-gray-700 transition hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-40 dark:text-gray-200 dark:hover:bg-gray-800"
            >
              <span>{t('关闭右侧标签')}</span>
            </button>
          </div>
        </ImagePreviewPortal>
      )}
    </div>
  );
};

export const WorkspaceTabBar = React.memo(WorkspaceTabBarInner);
