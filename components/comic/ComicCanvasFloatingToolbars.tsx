import React from 'react';
import { Copy, MessageCircle, Trash2 } from 'lucide-react';
import { t } from '../../services/i18n';
import type {
  ComicAnchor,
  ComicBubbleItem,
  ComicBubbleShape,
  ComicDialogueMode,
  ComicPanel,
} from '../../services/comic/comicTypes';

export type FloatingBubbleTarget =
  | {
    mode: 'vector';
    id: string;
    x: number;
    y: number;
    width: number;
    height: number;
    shape: ComicBubbleShape;
    writingMode: ComicBubbleItem['writingMode'];
    hasTail: boolean;
    isCustomImage: boolean;
    fontSize: number;
  }
  | {
    mode: 'ai-anchor';
    id: string;
    x: number;
    y: number;
    width: number;
    height: number;
    shape: ComicBubbleShape;
    writingMode: ComicBubbleItem['writingMode'];
    hasTail: boolean;
    fontSize: number;
  }
  | {
    mode: 'panel-anchor';
    panelId: string;
    id: string;
    x: number;
    y: number;
    width: number;
    height: number;
    shape: ComicBubbleShape;
    writingMode: ComicBubbleItem['writingMode'];
    hasTail: boolean;
    fontSize: number;
  };

const CONTROL_PROPS = { 'data-appearance': 'control', 'data-tone': 'neutral' } as const;
const BAR_BTN_CLASS = 'flex h-8 items-center justify-center whitespace-nowrap rounded-[var(--workspace-control-radius,0.5rem)] text-xs font-medium text-gray-600 transition-colors hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-800';

/** PS 上下文悬浮气泡极简微操条：仅保留横竖排、字号、复制与删除，形状与尾巴交由右侧属性区。 */
export const ComicBubbleFloatingBar: React.FC<{
  fb: FloatingBubbleTarget;
  dialogueMode?: ComicDialogueMode;
  onUpdateBubble?: (id: string, updater: (item: ComicBubbleItem) => ComicBubbleItem, commit?: boolean) => void;
  onDuplicateBubble?: (id: string) => void;
  onDeleteBubble?: (id: string) => void;
  onUpdateAiAnchor?: (anchorId: string, updater: (anchor: ComicAnchor) => ComicAnchor, commit?: boolean) => void;
  onDeleteAiAnchor?: (anchorId: string) => void;
  onUpdatePanel: (panelId: string, updater: (panel: ComicPanel) => ComicPanel, commit?: boolean) => void;
  onSelectPanel: (panelId: string) => void;
  onConvertAnchorBubbleToVector?: (source: { kind: 'ai-anchor'; anchorId: string } | { kind: 'panel-anchor'; panelId: string; anchorId: string }) => void;
}> = ({
  fb,
  dialogueMode,
  onUpdateBubble,
  onDuplicateBubble,
  onDeleteBubble,
  onUpdateAiAnchor,
  onDeleteAiAnchor,
  onUpdatePanel,
  onSelectPanel,
  onConvertAnchorBubbleToVector,
}) => {
  const anchorTop = Math.max(0.03, fb.y - fb.height / 2);
  const showBelow = anchorTop < 0.18;
  const barTopPct = showBelow ? Math.min(0.95, fb.y + fb.height / 2) * 100 : anchorTop * 100;
  // 靠画纸左侧时左对齐、靠右侧时右对齐，彻底防止悬浮工具条超出画布左右边界被裁切
  const alignMode = fb.x < 0.36 ? 'left' : fb.x > 0.64 ? 'right' : 'center';
  const translateX = alignMode === 'left' ? '0%' : alignMode === 'right' ? '0%' : '-50%';
  const translateY = showBelow ? '8px' : 'calc(-100% - 8px)';
  const posStyle: React.CSSProperties = {
    top: `${barTopPct}%`,
    ...(alignMode === 'left'
      ? { left: '4px' }
      : alignMode === 'right'
        ? { right: '4px' }
        : { left: `${fb.x * 100}%` }),
    transform: `translate(${translateX}, ${translateY})`,
  };
  const isAiBubble = dialogueMode === 'ai-bubble';
  const isVector = fb.mode === 'vector';
  // AI 出气泡模式下历史矢量气泡仅保留文字相关编辑，隐藏复制
  const hideVectorCopy = isAiBubble && isVector;

  const toggleWritingMode = () => {
    const next = fb.writingMode === 'vertical' ? 'horizontal' : 'vertical';
    if (fb.mode === 'vector') {
      onUpdateBubble?.(fb.id, cur => ({ ...cur, writingMode: next }), true);
    } else if (fb.mode === 'ai-anchor') {
      onUpdateAiAnchor?.(fb.id, cur => ({ ...cur, bubbleWritingMode: next }), true);
    } else {
      onUpdatePanel(fb.panelId, panel => ({
        ...panel,
        anchors: panel.anchors.map(a => a.id === fb.id ? { ...a, bubbleWritingMode: next } : a),
      }), true);
    }
  };

  const adjustFontSize = (delta: number) => {
    const next = Math.max(12, Math.min(56, fb.fontSize + delta));
    if (fb.mode === 'vector') {
      onUpdateBubble?.(fb.id, cur => ({ ...cur, fontSize: next }), true);
    } else if (fb.mode === 'ai-anchor') {
      onUpdateAiAnchor?.(fb.id, cur => ({ ...cur, bubbleFontSize: next }), true);
    } else {
      onUpdatePanel(fb.panelId, panel => ({
        ...panel,
        anchors: panel.anchors.map(a => a.id === fb.id ? { ...a, bubbleFontSize: next } : a),
      }), true);
    }
  };

  const handleDelete = () => {
    if (fb.mode === 'vector') {
      onDeleteBubble?.(fb.id);
    } else if (fb.mode === 'ai-anchor') {
      onDeleteAiAnchor?.(fb.id);
    } else {
      onUpdatePanel(fb.panelId, panel => ({
        ...panel,
        anchors: panel.anchors.filter(a => a.id !== fb.id),
      }), true);
      onSelectPanel(fb.panelId);
    }
  };

  return (
    <div
      role="toolbar"
      aria-label={t('气泡快捷编辑条')}
      style={posStyle}
      onPointerDown={e => e.stopPropagation()}
      className="appearance-panel absolute z-35 flex w-max items-center gap-0.5 whitespace-nowrap rounded-xl border border-gray-200 bg-white p-1 shadow-md! dark:border-gray-700 dark:bg-gray-900"
    >
      <button
        type="button"
        {...CONTROL_PROPS}
        aria-label={t('切换横排竖排')}
        title={t('切换横排竖排')}
        onClick={toggleWritingMode}
        className={`${BAR_BTN_CLASS} flex-none px-2.5`}
      >
        {fb.writingMode === 'vertical' ? t('竖排') : t('横排')}
      </button>

      <button
        type="button"
        {...CONTROL_PROPS}
        aria-label={t('缩小字号')}
        title={t('缩小字号')}
        onClick={() => adjustFontSize(-2)}
        className={`${BAR_BTN_CLASS} w-7 flex-none font-semibold`}
      >
        A-
      </button>
      <button
        type="button"
        {...CONTROL_PROPS}
        aria-label={t('放大字号')}
        title={t('放大字号')}
        onClick={() => adjustFontSize(2)}
        className={`${BAR_BTN_CLASS} w-7 flex-none font-semibold`}
      >
        A+
      </button>

      {isVector && !hideVectorCopy && onDuplicateBubble && (
        <button
          type="button"
          {...CONTROL_PROPS}
          aria-label={t('复制气泡')}
          title={t('复制气泡')}
          onClick={() => onDuplicateBubble(fb.id)}
          className={`${BAR_BTN_CLASS} w-8 flex-none`}
        >
          <Copy className="h-3.5 w-3.5" />
        </button>
      )}

      {!isVector && onConvertAnchorBubbleToVector && (
        <button
          type="button"
          {...CONTROL_PROPS}
          aria-label={isAiBubble ? t('转为后期文字') : t('转为可编辑气泡')}
          title={isAiBubble ? t('转为后期文字，可在后期页调整字号与字体') : t('转为可精细调色与压层的可编辑气泡')}
          onClick={() => onConvertAnchorBubbleToVector(
            fb.mode === 'ai-anchor'
              ? { kind: 'ai-anchor', anchorId: fb.id }
              : { kind: 'panel-anchor', panelId: fb.panelId, anchorId: fb.id },
          )}
          className="flex h-8 flex-none items-center gap-1.5 whitespace-nowrap rounded-[var(--workspace-control-radius,0.5rem)] bg-amber-50 px-2.5 text-xs font-medium text-amber-700 ring-1 ring-amber-200 transition-colors hover:bg-amber-100 dark:bg-amber-950/50 dark:text-amber-300 dark:ring-amber-800/60"
        >
          <MessageCircle className="h-3.5 w-3.5 flex-none" />
          <span>{isAiBubble ? t('转为后期文字') : t('转为可编辑气泡')}</span>
        </button>
      )}

      <button
        type="button"
        {...CONTROL_PROPS}
        aria-label={t('删除气泡')}
        title={t('删除气泡')}
        onClick={handleDelete}
        className="flex h-8 w-8 flex-none items-center justify-center rounded-[var(--workspace-control-radius,0.5rem)] text-gray-500 transition-colors hover:bg-rose-50 hover:text-rose-600 dark:text-gray-400 dark:hover:bg-rose-950/40 dark:hover:text-rose-400"
      >
        <Trash2 className="h-3.5 w-3.5" />
      </button>
    </div>
  );
};
