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
  width: number;
  rotation: number;
  tail?: { x: number; y: number };
  height: number;
  writingMode: ComicBubbleItem['writingMode'];
  fontSize: number;
};

const CONTROL_PROPS = { 'data-appearance': 'control', 'data-tone': 'neutral' } as const;
const BAR_BTN_CLASS = 'flex h-8 items-center justify-center whitespace-nowrap rounded-[var(--workspace-control-radius,0.5rem)] text-xs font-medium text-gray-600 transition-colors hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-800';

type Box = { left: number; top: number; width: number; height: number };

/** 使用屏幕像素计算，纸张缩放不改变工具栏、旋转柄与尾尖的安全间距。 */
export function placeBubbleBar(fb: FloatingBubbleTarget, w: number, h: number, view: Box, bw: number, bh: number) {
  const angle = fb.rotation * Math.PI / 180;
  const sin = Math.sin(angle), cos = Math.cos(angle);
  const x = fb.x * w, y = fb.y * h;
  const rx = fb.width * w / 2, ry = fb.height * h / 2;
  const dx = Math.abs(rx * cos) + Math.abs(ry * sin);
  const dy = Math.abs(rx * sin) + Math.abs(ry * cos);
  const tail = fb.tail && { x: fb.tail.x * w, y: fb.tail.y * h };
  const handle = { x: x + (ry + 24) * sin, y: y - (ry + 24) * cos };
  const left = view.left + 5, right = view.left + view.width - bw - 5;
  const top = view.top + 5, bottom = view.top + view.height - bh - 5;
  const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
  const middle = x - bw / 2;
  const above = [middle, Math.min(y - dy - 12, handle.y - 12) - bh];
  const below = [middle, Math.max(y + dy + 12, handle.y + 12)];
  const sides = [[x - dx - bw - 12, y - bh / 2], [x + dx + 12, y - bh / 2]];
  if (tail && tail.x < x) sides.reverse();
  const candidates = [
    ...(tail && tail.y < y ? [below, above] : [above, below]), ...sides,
    ...(tail ? [[middle, tail.y + 23], [middle, tail.y - bh - 23]] : []),
    [left, top], [right, top], [left, bottom], [right, bottom],
  ];
  let best = { left, top }, penalty = Infinity;
  for (const [px, py] of candidates) {
    const l = clamp(px, left, right), t = clamp(py, top, bottom);
    const near = (p: { x: number; y: number }, pad: number) =>
      p.x > l - pad && p.x < l + bw + pad && p.y > t - pad && p.y < t + bh + pad;
    const overlaps = l < x + dx + 8 && l + bw > x - dx - 8 && t < y + dy + 8 && t + bh > y - dy - 8;
    const score = (tail && near(tail, 22) ? 100 : 0) + (near(handle, 11) ? 10 : 0) + (overlaps ? 5 : 0);
    if (score < penalty) { best = { left: l, top: t }; penalty = score; }
    if (!penalty) break;
  }
  const outside = x + dx < view.left || x - dx > view.left + view.width
    || y + dy < view.top || y - dy > view.top + view.height;
  // 可用空间极小时优先让尾尖可拖动，滚回画面即恢复。
  return { ...best, hidden: outside || penalty >= 100 };
}
export const ComicBubbleFloatingBar: React.FC<{
  fb: FloatingBubbleTarget;
  viewportRef: React.RefObject<HTMLDivElement | null>;
  pageWidth: number;
  pageHeight: number;
  dialogueMode?: ComicDialogueMode;
  onUpdateBubble?: (id: string, updater: (item: ComicBubbleItem) => ComicBubbleItem, commit?: boolean) => void;
  onDuplicateBubble?: (id: string) => void;
  onDeleteBubble?: (id: string) => void;
}> = ({
  fb, viewportRef, pageWidth, pageHeight,
  dialogueMode,
  onUpdateBubble,
  onDuplicateBubble,
  onDeleteBubble,
}) => {
  const barRef = React.useRef<HTMLDivElement>(null);
  React.useLayoutEffect(() => {
    const bar = barRef.current, viewport = viewportRef.current, stage = bar?.parentElement;
    if (!bar || !viewport || !stage) return;
    const position = () => {
      if (!viewport.clientWidth || !viewport.clientHeight) return;
      const paper = stage.getBoundingClientRect(), bounds = viewport.getBoundingClientRect();
      const pos = placeBubbleBar(fb, pageWidth, pageHeight, {
        left: bounds.left - paper.left, top: bounds.top - paper.top,
        width: viewport.clientWidth, height: viewport.clientHeight,
      }, bar.offsetWidth, bar.offsetHeight);
      bar.style.visibility = pos.hidden ? 'hidden' : 'visible';
      bar.style.left = pos.left + 'px';
      bar.style.top = pos.top + 'px';
    };
    position();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(position);
    observer?.observe(bar);
    observer?.observe(viewport);
    viewport.addEventListener('scroll', position);
    return () => {
      observer?.disconnect();
      viewport.removeEventListener('scroll', position);
    };
  }, [fb, viewportRef, pageWidth, pageHeight]);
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
      ref={barRef}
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
