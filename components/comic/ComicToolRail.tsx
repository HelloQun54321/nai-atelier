import React, { useEffect, useRef, useState } from 'react';
import {
  Brush,
  Eraser,
  Hand,
  Layers,
  MessageCircle,
  MoreHorizontal,
  MousePointer2,
  Move,
  Scissors,
  Search,
  SlidersHorizontal,
  SquarePlus,
  Sticker,
  Type,
} from 'lucide-react';
import { t, useLanguage } from '../../services/i18n';
import type { ComicTool } from '../../services/comic/comicTypes';

interface ComicToolRailProps {
  activeTool: ComicTool;
  foregroundColor: string;
  layerCount?: number;
  layersDrawerOpen?: boolean;
  inspectorOpen?: boolean;
  onSelectTool: (tool: ComicTool) => void;
  onChangeForegroundColor: (color: string) => void;
  onToggleLayersDrawer?: () => void;
  onOpenInspector?: () => void;
}

interface ToolDef {
  id: ComicTool;
  label: string;
  shortLabel: string;
  shortcut: string;
  tip: string;
  icon: React.ElementType;
}

const PRIMARY_TOOLS: ToolDef[] = [
  { id: 'select', label: '选择与移动', shortLabel: '选择', shortcut: 'V', tip: '选择与移动 (V)：选格、拖移、矩形缩放与共享格缝联动', icon: MousePointer2 },
  { id: 'draw-panel', label: '添加分镜格', shortLabel: '加格', shortcut: 'R', tip: '添加分镜格 (R)：拖拽避缝拉框，单击空白区一键填白', icon: SquarePlus },
  { id: 'slice', label: '切分画格', shortLabel: '切格', shortcut: 'C', tip: '切分画格 (C)：默认正交直切并磁吸等分线（按住 Alt 自由斜切）', icon: Scissors },
  { id: 'bubble', label: '添加气泡', shortLabel: '气泡', shortcut: 'B', tip: '添加气泡 (B)：在工具选项条选框形后点击画布放置', icon: MessageCircle },
  { id: 'text', label: '添加文字', shortLabel: '文字', shortcut: 'T', tip: '添加文字 (T)：点击画布放置拟声词或效果字', icon: Type },
];

const SECONDARY_TOOLS: ToolDef[] = [
  { id: 'frame-image', label: '格内移图', shortLabel: '移图', shortcut: 'M', tip: '格内移图 (M)：直接拖拽调整画格内成图的构图位置', icon: Move },
  { id: 'sticker', label: '添加贴纸', shortLabel: '贴纸', shortcut: 'S', tip: '添加贴纸 (S)：在工具选项条选样式后点击画布放置', icon: Sticker },
  { id: 'brush', label: '画笔', shortLabel: '画笔', shortcut: 'P', tip: '画笔 (P)：在独立手绘层作画（不伤分镜画面）', icon: Brush },
  { id: 'eraser', label: '橡皮擦', shortLabel: '橡皮', shortcut: 'E', tip: '橡皮擦 (E)：擦除独立手绘层笔迹', icon: Eraser },
  { id: 'hand', label: '抓手平移', shortLabel: '抓手', shortcut: 'H', tip: '抓手平移 (H)：左键直接拖动画布视野（日常也可空格拖拽）', icon: Hand },
  { id: 'zoom', label: '缩放镜', shortLabel: '缩放', shortcut: 'Z', tip: '缩放镜 (Z)：点击放大，按住 Alt 点击缩小', icon: Search },
];

/**
 * 画布底部居中悬浮轻工具胶囊：
 * 仅常驻分格与嵌字 5 个高频工具，低频工具（移图、贴纸、画笔、橡皮、抓手、图层叠加）收入「更多」弹层，
 * 彻底告别贴在全局侧栏旁的 PS 第二条竖工具栏。
 */
export const ComicToolRail: React.FC<ComicToolRailProps> = ({
  activeTool,
  foregroundColor,
  layerCount = 2,
  layersDrawerOpen = false,
  inspectorOpen = false,
  onSelectTool,
  onChangeForegroundColor,
  onToggleLayersDrawer,
  onOpenInspector,
}) => {
  useLanguage();
  const [moreOpen, setMoreOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  const activeSecondary = SECONDARY_TOOLS.find(item => item.id === activeTool);

  useEffect(() => {
    if (!moreOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(event.target as Node)) {
        setMoreOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMoreOpen(false);
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [moreOpen]);

  return (
    <div
      ref={wrapRef}
      role="toolbar"
      aria-label={t('漫画画布工具')}
      className="appearance-panel pointer-events-auto relative inline-flex max-w-full flex-none items-center whitespace-nowrap rounded-2xl border border-gray-200 bg-white/95 p-1 shadow-lg dark:border-gray-800 dark:bg-gray-900/95"
    >
      {/* 内层横向滚动区：保证手机窄屏可滑动且隐藏滚动条，同时不裁切外层的「更多」弹层 */}
      <div className="flex min-w-0 items-center gap-0.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden md:overflow-visible">
        {PRIMARY_TOOLS.map(item => {
          const Icon = item.icon;
          const active = activeTool === item.id;
          return (
            <button
              key={item.id}
              type="button"
              aria-label={t(item.label)}
              aria-pressed={active}
              title={t(item.tip)}
              onClick={() => {
                onSelectTool(item.id);
                setMoreOpen(false);
              }}
              className={`inline-flex h-9 w-9 flex-none items-center justify-center whitespace-nowrap rounded-xl text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 @[46rem]:w-auto @[46rem]:gap-1.5 @[46rem]:px-3 ${active ? 'bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200 dark:bg-indigo-950/40 dark:text-indigo-300 dark:ring-indigo-800/60' : 'text-gray-600 hover:bg-gray-100 hover:text-gray-900 dark:text-gray-300 dark:hover:bg-gray-800 dark:hover:text-white'}`}
            >
              <Icon className="h-4 w-4 flex-none" aria-hidden="true" />
              <span className="hidden whitespace-nowrap @[46rem]:inline">{t(item.shortLabel)}</span>
            </button>
          );
        })}

        <span aria-hidden="true" className="mx-1 h-5 w-px flex-none self-center bg-gray-200 dark:bg-gray-700" />

        <button
          type="button"
          aria-label={t('更多画布工具')}
          aria-haspopup="menu"
          aria-expanded={moreOpen}
          title={t('更多工具（移图、贴纸、画笔、图层与叠加图片）')}
          onClick={() => setMoreOpen(open => !open)}
          className={`inline-flex h-9 w-9 flex-none items-center justify-center whitespace-nowrap rounded-xl text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${activeSecondary ? '@[46rem]:w-auto @[46rem]:gap-1.5 @[46rem]:px-2.5' : ''} ${activeSecondary || moreOpen || layersDrawerOpen ? 'bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200 dark:bg-indigo-950/40 dark:text-indigo-300 dark:ring-indigo-800/60' : 'text-gray-500 hover:bg-gray-100 hover:text-gray-800 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-gray-100'}`}
        >
          {activeSecondary ? (
            <>
              <activeSecondary.icon className="h-4 w-4 flex-none" aria-hidden="true" />
              <span className="hidden whitespace-nowrap @[46rem]:inline">{t(activeSecondary.shortLabel)}</span>
            </>
          ) : (
            <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
          )}
        </button>
      </div>

      {onOpenInspector && (
        <span className="inline-flex flex-none items-center md:hidden">
          <span aria-hidden="true" className="mx-1 h-5 w-px flex-none self-center bg-gray-200 dark:bg-gray-700" />
          <button
            type="button"
            aria-label={t('编辑')}
            aria-pressed={inspectorOpen}
            title={t('编辑')}
            onClick={() => {
              setMoreOpen(false);
              onOpenInspector();
            }}
            className={`inline-flex h-9 w-9 flex-none items-center justify-center rounded-xl transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${inspectorOpen ? 'bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200 dark:bg-indigo-950/40 dark:text-indigo-300 dark:ring-indigo-800/60' : 'text-gray-600 hover:bg-gray-100 hover:text-gray-900 dark:text-gray-300 dark:hover:bg-gray-800 dark:hover:text-white'}`}
          >
            <SlidersHorizontal className="h-4 w-4 flex-none" aria-hidden="true" />
          </button>
        </span>
      )}

      {moreOpen && (
        <div
          role="menu"
          aria-label={t('更多画布工具菜单')}
          className="appearance-panel appearance-popover absolute right-0 bottom-full z-[2101] mb-2 w-56 rounded-xl border border-gray-200 bg-white p-2 text-xs shadow-xl dark:border-gray-800 dark:bg-gray-900"
        >
          <div className="grid grid-cols-2 gap-1">
            {SECONDARY_TOOLS.map(item => {
              const Icon = item.icon;
              const active = activeTool === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="menuitem"
                  aria-label={t(item.label)}
                  aria-pressed={active}
                  title={t(item.tip)}
                  onClick={() => {
                    onSelectTool(item.id);
                    setMoreOpen(false);
                  }}
                  className={`flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-left font-medium transition-colors ${active ? 'bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200 dark:bg-indigo-950/40 dark:text-indigo-300 dark:ring-indigo-800/60' : 'text-gray-700 hover:bg-gray-100 dark:text-gray-200 dark:hover:bg-gray-800'}`}
                >
                  <Icon className="h-3.5 w-3.5 flex-none" aria-hidden="true" />
                  <span className="min-w-0 flex-1 truncate">{t(item.shortLabel)}</span>
                  <span className={`text-micro tabular-nums ${active ? 'text-indigo-600/75 dark:text-indigo-300/75' : 'text-gray-400'}`}>{item.shortcut}</span>
                </button>
              );
            })}
          </div>

          <div className="mt-2 flex items-center justify-between gap-2 border-t border-gray-200/80 pt-2 dark:border-gray-800">
            <label className="inline-flex cursor-pointer items-center gap-2 text-meta font-medium text-gray-600 dark:text-gray-300">
              <span
                className="relative flex h-5 w-5 items-center justify-center rounded-md border border-gray-300 shadow-xs dark:border-gray-600"
                style={{ backgroundColor: foregroundColor }}
              >
                <input
                  type="color"
                  aria-label={t('前景色')}
                  value={foregroundColor}
                  onChange={event => onChangeForegroundColor(event.target.value)}
                  className="sr-only"
                />
              </span>
              <span>{t('前景色')}</span>
            </label>

            {onToggleLayersDrawer && (
              <button
                type="button"
                aria-pressed={layersDrawerOpen}
                onClick={() => {
                  onToggleLayersDrawer();
                  setMoreOpen(false);
                }}
                className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-meta font-semibold transition-colors ${layersDrawerOpen ? 'border-indigo-200 bg-indigo-50 text-indigo-700 dark:border-indigo-800 dark:bg-indigo-950/40 dark:text-indigo-300' : 'border-gray-200 bg-gray-50 text-gray-700 hover:border-indigo-300 hover:text-indigo-600 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200'}`}
              >
                <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t('图层与叠图')}</span>
                <span className="rounded-full bg-gray-200/90 px-1.5 text-micro tabular-nums text-gray-600 dark:bg-gray-700 dark:text-gray-300">{layerCount}</span>
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
