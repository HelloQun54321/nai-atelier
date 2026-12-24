import React from 'react';
import { Copy, Trash2 } from 'lucide-react';
import { t } from '../../services/i18n';
import type {
  ComicBubbleItem,
  ComicDialogueMode,
} from '../../services/comic/comicTypes';

export type FloatingBubbleTarget = {
  id: string;
  x: number;
  y: number;
  height: number;
  writingMode: ComicBubbleItem['writingMode'];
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
}> = ({
  fb,
  dialogueMode,
  onUpdateBubble,
  onDuplicateBubble,
  onDeleteBubble,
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
  // AI 出气泡模式下历史矢量气泡仅保留文字相关编辑，隐藏复制
  const hideVectorCopy = dialogueMode === 'ai-bubble';

  const toggleWritingMode = () => {
    const next = fb.writingMode === 'vertical' ? 'horizontal' : 'vertical';
    onUpdateBubble?.(fb.id, cur => ({ ...cur, writingMode: next }), true);
  };

  const adjustFontSize = (delta: number) => {
    const next = Math.max(12, Math.min(56, fb.fontSize + delta));
    onUpdateBubble?.(fb.id, cur => ({ ...cur, fontSize: next }), true);
  };

  const handleDelete = () => {
    onDeleteBubble?.(fb.id);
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

      {!hideVectorCopy && onDuplicateBubble && (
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
