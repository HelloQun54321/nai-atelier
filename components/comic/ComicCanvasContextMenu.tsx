import React, { useLayoutEffect, useRef } from 'react';
import { ComicPanelActions, type ComicPanelActionsProps } from './ComicPanelActions';
import { Copy, Image as ImageIcon, Layers, Maximize2, MessageCircle, RotateCcw, Scissors, Trash2, Upload } from 'lucide-react';
import { t } from '../../services/i18n';
import type { ComicDialogueMode, ComicPanel, ComicTool } from '../../services/comic/comicTypes';

/** 轻量化右键快捷菜单：围绕选定画格与高频画布操作提供就手动作。 */
export const ComicCanvasContextMenu: React.FC<ComicPanelActionsProps & {
  pageW?: number;
  pageH?: number;
  contextMenu: { x: number; y: number };
  selectedPanel?: ComicPanel;
  dialogueMode?: ComicDialogueMode;
  isAiFreeLayout?: boolean;
  canUndo?: boolean;
  canRedo?: boolean;
  onClose: () => void;
  onTriggerPanelUpload?: (panelId: string) => void;
  onOpenPanelHistoryPicker?: (panelId: string) => void;
  onTogglePanelOverlay?: (panelId: string) => void;
  onTogglePanelBorderless?: (panelId: string) => void;
  onSelectTool?: (tool: ComicTool) => void;
  onBringPanelOrder?: (panelId: string, mode: 'front' | 'back') => void;
  onDuplicatePanel?: (panelId: string) => void;
  onDeletePanel?: (panelId: string) => void;
  onZoomFit: () => void;
  onZoomChange: (nextZoom: number) => void;
  onUndo?: () => void;
  onRedo?: () => void;
}> = ({
  contextMenu,
  pageW = 832,
  pageH = 1216,
  onAddBreakout,
  onSetPanelBleed,
  selectedPanel,
  dialogueMode,
  isAiFreeLayout,
  canUndo,
  canRedo,
  onClose,
  onTriggerPanelUpload,
  onOpenPanelHistoryPicker,
  onTogglePanelOverlay,
  onTogglePanelBorderless,
  onSelectTool,
  onBringPanelOrder,
  onDuplicatePanel,
  onDeletePanel,
  onZoomFit,
  onZoomChange,
  onUndo,
  onRedo,
}) => {
  const menuRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const menu = menuRef.current;
    if (!menu) return;
    const position = () => {
      // 弹出动画会缩放外框，用布局尺寸避免菜单贴近视口右下角时被截断。
      const { offsetWidth: width, offsetHeight: height } = menu;
      menu.style.left = Math.max(8, Math.min(contextMenu.x, window.innerWidth - width - 8)) + 'px';
      menu.style.top = Math.max(8, Math.min(contextMenu.y, window.innerHeight - height - 8)) + 'px';
    };
    position();
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(position) : undefined;
    observer?.observe(menu);
    window.addEventListener('resize', position);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', position);
    };
  }, [contextMenu]);
  return (
    <div
      ref={menuRef}
      role="menu"
      aria-label={t('画布快捷菜单')}
      onPointerDown={e => e.stopPropagation()}
      onContextMenu={e => e.preventDefault()}
      className="appearance-panel appearance-popover fixed z-[2101] max-h-[calc(100dvh-16px)] w-56 max-w-[calc(100vw-16px)] overflow-y-auto overscroll-contain rounded-xl border border-gray-200 bg-white p-1.5 text-xs shadow-xl dark:border-gray-800 dark:bg-gray-900"
    >
      {selectedPanel && (
        <>
          <div className="truncate px-2 py-1 text-micro font-semibold text-gray-400">
            {selectedPanel.name}
          </div>
          <ComicPanelActions
            menu
            panel={selectedPanel}
            pageW={pageW}
            pageH={pageH}
            onSetPanelBleed={isAiFreeLayout ? undefined : onSetPanelBleed}
            onAddBreakout={onAddBreakout && (id => {
              onClose();
              onAddBreakout(id);
            })}
          />
          {onTriggerPanelUpload && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onTriggerPanelUpload(selectedPanel.id);
                onClose();
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-gray-700 hover:bg-indigo-50 hover:text-indigo-700 dark:text-gray-200 dark:hover:bg-indigo-950/40 dark:hover:text-indigo-300"
            >
              <Upload className="h-3.5 w-3.5 text-indigo-500" />
              <span>{t('上传图片填入该格')}</span>
            </button>
          )}
          {onOpenPanelHistoryPicker && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onOpenPanelHistoryPicker(selectedPanel.id);
                onClose();
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-gray-700 hover:bg-indigo-50 hover:text-indigo-700 dark:text-gray-200 dark:hover:bg-indigo-950/40 dark:hover:text-indigo-300"
            >
              <ImageIcon className="h-3.5 w-3.5 text-indigo-500" />
              <span>{t('从历史选图填入该格')}</span>
            </button>
          )}
          {onTogglePanelOverlay && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onTogglePanelOverlay(selectedPanel.id);
                onClose();
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-gray-700 hover:bg-indigo-50 hover:text-indigo-700 dark:text-gray-200 dark:hover:bg-indigo-950/40 dark:hover:text-indigo-300"
            >
              <Layers className="h-3.5 w-3.5 text-amber-500" />
              <span>{selectedPanel.inset ? t('取消叠框') : t('叠框')}</span>
            </button>
          )}
          {onTogglePanelBorderless && !isAiFreeLayout && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onTogglePanelBorderless(selectedPanel.id);
                onClose();
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-gray-700 hover:bg-indigo-50 hover:text-indigo-700 dark:text-gray-200 dark:hover:bg-indigo-950/40 dark:hover:text-indigo-300"
            >
              <Maximize2 className="h-3.5 w-3.5 text-indigo-500" />
              <span>{selectedPanel.borderWidth === 0 ? t('恢复边框') : t('无边框')}</span>
            </button>
          )}
          {onSelectTool && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onSelectTool('slice');
                onClose();
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-gray-700 hover:bg-indigo-50 hover:text-indigo-700 dark:text-gray-200 dark:hover:bg-indigo-950/40 dark:hover:text-indigo-300"
            >
              <Scissors className="h-3.5 w-3.5 text-indigo-500" />
              <span>{t('切分分镜格')}</span>
            </button>
          )}
          {onBringPanelOrder && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onBringPanelOrder(selectedPanel.id, 'front');
                onClose();
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-gray-700 hover:bg-indigo-50 hover:text-indigo-700 dark:text-gray-200 dark:hover:bg-indigo-950/40 dark:hover:text-indigo-300"
            >
              <Layers className="h-3.5 w-3.5 text-gray-500" />
              <span>{t('置于顶层')}</span>
            </button>
          )}
          {onDuplicatePanel && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onDuplicatePanel(selectedPanel.id);
                onClose();
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-gray-700 hover:bg-indigo-50 hover:text-indigo-700 dark:text-gray-200 dark:hover:bg-indigo-950/40 dark:hover:text-indigo-300"
            >
              <Copy className="h-3.5 w-3.5 text-gray-500" />
              <span>{t('复制分镜格')}</span>
            </button>
          )}
          {onDeletePanel && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onDeletePanel(selectedPanel.id);
                onClose();
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/40"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>{t('删除分镜格')}</span>
            </button>
          )}
          <div className="my-1 border-t border-gray-200/80 dark:border-gray-800/80" />
        </>
      )}

      {onSelectTool && dialogueMode !== 'ai-bubble' && (
        <button
          type="button"
          role="menuitem"
          onClick={() => {
            onSelectTool('bubble');
            onClose();
          }}
          className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-gray-700 hover:bg-indigo-50 hover:text-indigo-700 dark:text-gray-200 dark:hover:bg-indigo-950/40 dark:hover:text-indigo-300"
        >
          <MessageCircle className="h-3.5 w-3.5 text-indigo-500" />
          <span>{t('添加气泡')}</span>
        </button>
      )}
      <button
        type="button"
        role="menuitem"
        onClick={() => {
          onZoomFit();
          onClose();
        }}
        className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-gray-700 hover:bg-indigo-50 hover:text-indigo-700 dark:text-gray-200 dark:hover:bg-indigo-950/40 dark:hover:text-indigo-300"
      >
        <Maximize2 className="h-3.5 w-3.5 text-gray-500" />
        <span>{t('适应屏幕')}</span>
      </button>
      <button
        type="button"
        role="menuitem"
        onClick={() => {
          onZoomChange(1);
          onClose();
        }}
        className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-gray-700 hover:bg-indigo-50 hover:text-indigo-700 dark:text-gray-200 dark:hover:bg-indigo-950/40 dark:hover:text-indigo-300"
      >
        <RotateCcw className="h-3.5 w-3.5 text-gray-500" />
        <span>{t('重置 100% 缩放')}</span>
      </button>
      {(onUndo || onRedo) && (
        <div className="mt-1 grid grid-cols-2 gap-1 border-t border-gray-200/80 pt-1 dark:border-gray-800/80">
          {onUndo && (
            <button
              type="button"
              role="menuitem"
              disabled={!canUndo}
              onClick={() => {
                onUndo();
                onClose();
              }}
              className="rounded-lg px-2 py-1.5 text-center font-medium text-gray-700 hover:bg-gray-100 disabled:opacity-40 dark:text-gray-200 dark:hover:bg-gray-800"
            >
              {t('撤销')}
            </button>
          )}
          {onRedo && (
            <button
              type="button"
              role="menuitem"
              disabled={!canRedo}
              onClick={() => {
                onRedo();
                onClose();
              }}
              className="rounded-lg px-2 py-1.5 text-center font-medium text-gray-700 hover:bg-gray-100 disabled:opacity-40 dark:text-gray-200 dark:hover:bg-gray-800"
            >
              {t('重做')}
            </button>
          )}
        </div>
      )}
    </div>
  );
};
