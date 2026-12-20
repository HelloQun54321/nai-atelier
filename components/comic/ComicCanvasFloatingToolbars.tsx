import React, { useEffect, useRef, useState } from 'react';
import { Copy, Image as ImageIcon, Layers, MessageCircle, Move, Trash2, Upload } from 'lucide-react';
import { t } from '../../services/i18n';
import { getPanelBoundingBox } from '../../services/comic/comicGeometry';
import { COMIC_BUBBLE_SHAPES, getBubbleShapeMeta } from '../../services/comic/comicArtwork';
import { getGuidePanelPolygon } from '../../services/comic/comicLayoutTemplateRenderer';
import { AnchoredToolbarPopover } from '../ToolbarPopover';
import type {
  ComicAiGuidePanel,
  ComicAnchor,
  ComicBubbleItem,
  ComicBubbleShape,
  ComicPanel,
  ComicPoint,
  ComicTool,
} from '../../services/comic/comicTypes';
import { ComicBubbleShapeIcon } from './ComicBubbleShapeIcon';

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

/** 计算选格悬浮条落点：与选区右边缘对齐，放在选区上方 8px；上方可视留白不足才翻到下方，水平夹在可视区域内（留 8px 边距）。 */
const computePanelBarStyle = (
  targetPoly: ComicPoint[],
  canvasW: number,
  canvasH: number,
  barW: number,
  barH: number,
  visibleRect?: { minX: number; maxX: number; minY?: number; maxY?: number } | null,
): React.CSSProperties => {
  const b = getPanelBoundingBox(targetPoly, 1, 1);
  const gap = 8;
  const minGap = 4;
  const targetRight = b.maxX * canvasW;
  const targetTop = b.minY * canvasH;
  const targetBottom = b.maxY * canvasH;

  // 结合滚动容器相对画纸的实际顶部可视留白（minY 为负即代表纸张上方仍有空白），避免误翻盖住邻格
  const visTop = visibleRect?.minY !== undefined ? visibleRect.minY + 4 : -20;
  const topCandidate = Math.max(visTop, targetTop - gap - barH);
  const showBelow = topCandidate + barH > targetTop - minGap;

  // 水平方向优先右对齐选区右边缘，同时夹在画布可视区域内（两侧各留至少 8px 边距）
  const edgePad = 8;
  const visLeft = visibleRect ? visibleRect.minX + edgePad : 0;
  const visRight = visibleRect ? visibleRect.maxX - edgePad : canvasW;
  let barRight = Math.min(targetRight, visRight);
  if (barRight - barW < visLeft) {
    barRight = Math.min(visRight, visLeft + barW);
  }
  const rightOffset = canvasW - barRight;

  if (showBelow) {
    return {
      right: `${Math.round(rightOffset)}px`,
      top: `${Math.round(targetBottom + gap)}px`,
    };
  }
  // 放上方时以底边锚定（translateY(-100%)），避免手机/大字号下工具条增高压住选区顶边与控制点
  const anchorBottom = Math.min(targetTop - gap, topCandidate + barH);
  return {
    right: `${Math.round(rightOffset)}px`,
    top: `${Math.round(anchorBottom)}px`,
    transform: 'translateY(-100%)',
  };
};

/** 选格极简悬浮快捷条（手动格：上传/历史选图/叠框/移图/清图；AI 引导格：叠框/无框/出血/复制/删除）。 */
export const ComicPanelFloatingBar: React.FC<{
  targetManual: ComicPanel | null;
  targetGuide: ComicAiGuidePanel | null;
  siblingPolys?: ComicPoint[][];
  canvasSize?: { width: number; height: number };
  visibleXRange?: { minX: number; maxX: number; minY?: number; maxY?: number } | null;
  getEffectiveManualPoly: (panel: ComicPanel) => ComicPoint[];
  onTriggerPanelUpload: (panelId: string) => void;
  onOpenPanelHistoryPicker?: (panelId: string) => void;
  onTogglePanelOverlay?: (panelId: string) => void;
  onSelectTool?: (tool: ComicTool) => void;
  onUpdatePanel: (panelId: string, updater: (panel: ComicPanel) => ComicPanel, commit?: boolean) => void;
  onToggleGuidePanelFlag?: (guideId: string, flag: 'inset' | 'borderless' | 'bleed') => void;
  onDuplicateGuidePanel?: (guideId: string) => void;
  onDeleteGuidePanel?: (guideId: string) => void;
}> = ({
  targetManual,
  targetGuide,
  canvasSize,
  visibleXRange,
  getEffectiveManualPoly,
  onTriggerPanelUpload,
  onOpenPanelHistoryPicker,
  onTogglePanelOverlay,
  onSelectTool,
  onUpdatePanel,
  onToggleGuidePanelFlag,
  onDuplicateGuidePanel,
  onDeleteGuidePanel,
}) => {
  if (!targetManual && !targetGuide) return null;
  const poly = targetManual ? getEffectiveManualPoly(targetManual) : getGuidePanelPolygon(targetGuide!);
  // 预估工具条宽高，用于上下空间判定与可视区边界防溢出
  const approxBarW = targetManual
    ? (targetManual.image?.url ? 300 : 210)
    : 220;
  const approxBarH = 42;
  const style: React.CSSProperties = canvasSize && canvasSize.width > 0 && canvasSize.height > 0
    ? computePanelBarStyle(poly, canvasSize.width, canvasSize.height, approxBarW, approxBarH, visibleXRange)
    : (() => {
      const b = getPanelBoundingBox(poly, 1, 1);
      const showBelow = b.minY < 0.08;
      return {
        top: `${(showBelow ? Math.min(0.95, b.maxY) : Math.max(0, b.minY)) * 100}%`,
        right: `${Math.max(0, (1 - b.maxX) * 100)}%`,
        transform: `translateY(${showBelow ? '8px' : 'calc(-100% - 8px)'})`,
      };
    })();
  if (targetManual) {
    return (
      <div
        role="toolbar"
        aria-label={t('分镜格快捷操作')}
        style={style}
        onPointerDown={e => e.stopPropagation()}
        className="appearance-panel absolute z-30 flex w-max items-center gap-0.5 whitespace-nowrap rounded-xl border border-gray-200 bg-white p-1 shadow-md! dark:border-gray-700 dark:bg-gray-900"
      >
        <button
          type="button"
          aria-label={t('上传图片填入该格')}
          title={t('上传图片填入该格')}
          onClick={() => onTriggerPanelUpload(targetManual.id)}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-gray-600 transition-colors hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-800"
        >
          <Upload className="h-3.5 w-3.5" />
          <span>{t('上传')}</span>
        </button>
        {onOpenPanelHistoryPicker && (
          <button
            type="button"
            aria-label={t('从历史选图填入该格')}
            title={t('从生成历史选图填入该格')}
            onClick={() => onOpenPanelHistoryPicker(targetManual.id)}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-gray-600 transition-colors hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-800"
          >
            <ImageIcon className="h-3.5 w-3.5" />
            <span>{t('选图')}</span>
          </button>
        )}
        {onTogglePanelOverlay && (
          <button
            type="button"
            aria-label={t('切换叠加画框')}
            aria-pressed={Boolean(targetManual.inset)}
            title={t('切换上层叠加画框（支持透明立绘压在普通框之上）')}
            onClick={() => onTogglePanelOverlay(targetManual.id)}
            className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium transition-colors ${targetManual.inset ? 'bg-amber-50 text-amber-700 ring-1 ring-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:ring-amber-800/60' : 'text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-800'}`}
          >
            <Layers className="h-3.5 w-3.5" />
            <span>{t('叠框')}</span>
          </button>
        )}
        {targetManual.image?.url && onSelectTool && (
          <button
            type="button"
            aria-label={t('格内移图位置')}
            title={t('调整格内构图与缩放 (M)')}
            onClick={() => onSelectTool('frame-image')}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-gray-600 transition-colors hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-800"
          >
            <Move className="h-3.5 w-3.5" />
            <span>{t('移图')}</span>
          </button>
        )}
        {targetManual.image?.url && (
          <button
            type="button"
            aria-label={t('清除当前格图片')}
            title={t('清除当前格图片')}
            onClick={() => onUpdatePanel(targetManual.id, p => ({ ...p, image: undefined }), true)}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-gray-500 transition-colors hover:bg-rose-50 hover:text-rose-600 dark:text-gray-400 dark:hover:bg-rose-950/40 dark:hover:text-rose-400"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
    );
  }
  return (
    <div
      role="toolbar"
      aria-label={t('引导格快捷操作')}
      style={style}
      onPointerDown={e => e.stopPropagation()}
      className="appearance-panel absolute z-30 flex w-max items-center gap-0.5 whitespace-nowrap rounded-xl border border-gray-200 bg-white p-1 shadow-md! dark:border-gray-700 dark:bg-gray-900"
    >
      {onToggleGuidePanelFlag && (
        <>
          <button
            type="button"
            aria-pressed={Boolean(targetGuide!.inset)}
            onClick={() => onToggleGuidePanelFlag(targetGuide!.id, 'inset')}
            className={`inline-flex h-8 items-center rounded-lg px-2.5 text-xs font-medium transition-colors ${targetGuide!.inset ? 'bg-amber-50 text-amber-700 ring-1 ring-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:ring-amber-800/60' : 'text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-800'}`}
          >
            {t('叠框')}
          </button>
          <button
            type="button"
            aria-pressed={Boolean(targetGuide!.borderless)}
            onClick={() => onToggleGuidePanelFlag(targetGuide!.id, 'borderless')}
            className={`inline-flex h-8 items-center rounded-lg px-2.5 text-xs font-medium transition-colors ${targetGuide!.borderless ? 'bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200 dark:bg-indigo-950/40 dark:text-indigo-300 dark:ring-indigo-800/60' : 'text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-800'}`}
          >
            {t('无框')}
          </button>
          <button
            type="button"
            aria-pressed={Boolean(targetGuide!.bleed)}
            onClick={() => onToggleGuidePanelFlag(targetGuide!.id, 'bleed')}
            className={`inline-flex h-8 items-center rounded-lg px-2.5 text-xs font-medium transition-colors ${targetGuide!.bleed ? 'bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200 dark:bg-indigo-950/40 dark:text-indigo-300 dark:ring-indigo-800/60' : 'text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-800'}`}
          >
            {t('出血')}
          </button>
        </>
      )}
      {onDuplicateGuidePanel && (
        <button
          type="button"
          aria-label={t('复制引导格')}
          onClick={() => onDuplicateGuidePanel(targetGuide!.id)}
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-gray-600 transition-colors hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-800"
        >
          <Copy className="h-3.5 w-3.5" />
        </button>
      )}
      {onDeleteGuidePanel && (
        <button
          type="button"
          aria-label={t('删除引导格')}
          onClick={() => onDeleteGuidePanel(targetGuide!.id)}
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-gray-500 transition-colors hover:bg-rose-50 hover:text-rose-600 dark:text-gray-400 dark:hover:bg-rose-950/40 dark:hover:text-rose-400"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
};

/** PS 上下文悬浮气泡迷你工具条：点击气泡立即可切换 12 种日漫框形、横竖排、尾巴、字号、复制、删除。 */
export const ComicBubbleFloatingBar: React.FC<{
  fb: FloatingBubbleTarget;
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
  onUpdateBubble,
  onDuplicateBubble,
  onDeleteBubble,
  onUpdateAiAnchor,
  onDeleteAiAnchor,
  onUpdatePanel,
  onSelectPanel,
  onConvertAnchorBubbleToVector,
}) => {
  const [shapePopoverOpen, setShapePopoverOpen] = useState(false);
  const shapeBtnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    setShapePopoverOpen(false);
  }, [fb.mode, fb.id]);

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
  const shapeMeta = getBubbleShapeMeta(fb.shape);

  const updateShape = (shape: ComicBubbleShape) => {
    if (fb.mode === 'vector') {
      onUpdateBubble?.(fb.id, cur => ({
        ...cur,
        shape,
        customAssetId: undefined,
        customImageUrl: undefined,
      }), true);
    } else if (fb.mode === 'ai-anchor') {
      onUpdateAiAnchor?.(fb.id, cur => ({ ...cur, bubbleShape: shape }), true);
    } else {
      onUpdatePanel(fb.panelId, panel => ({
        ...panel,
        anchors: panel.anchors.map(a => a.id === fb.id ? { ...a, bubbleShape: shape } : a),
      }), true);
    }
    setShapePopoverOpen(false);
  };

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
    const next = Math.max(12, Math.min(54, fb.fontSize + delta));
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
      <div className="relative flex-none">
        <button
          ref={shapeBtnRef}
          type="button"
          aria-label={t('切换气泡样式')}
          aria-haspopup="dialog"
          aria-expanded={shapePopoverOpen}
          onClick={() => setShapePopoverOpen(v => !v)}
          className="flex h-8 flex-none items-center gap-1.5 whitespace-nowrap rounded-lg px-2 text-xs font-medium text-gray-700 transition-colors hover:bg-gray-100 dark:text-gray-200 dark:hover:bg-gray-800"
        >
          <ComicBubbleShapeIcon shape={fb.shape} className="h-4 w-5 flex-none text-gray-800 dark:text-gray-100" />
          <span className="max-w-16 truncate">{t(shapeMeta.label)}</span>
        </button>
        {shapePopoverOpen && (
          <AnchoredToolbarPopover
            anchorRef={shapeBtnRef}
            title={t('选择气泡样式')}
            width={264}
            compact
            allowMobile
            onClose={() => setShapePopoverOpen(false)}
          >
            <div className="grid grid-cols-4 gap-1" onPointerDown={e => e.stopPropagation()}>
              {COMIC_BUBBLE_SHAPES.map(meta => (
                <button
                  key={meta.id}
                  type="button"
                  onClick={() => updateShape(meta.id)}
                  className={`flex flex-col items-center rounded-lg p-1.5 transition-colors ${fb.shape === meta.id ? 'bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200 dark:bg-indigo-950/40 dark:text-indigo-300 dark:ring-indigo-800/60' : 'text-gray-700 hover:bg-gray-100 dark:text-gray-200 dark:hover:bg-gray-800'}`}
                >
                  <ComicBubbleShapeIcon shape={meta.id} className="h-5 w-7" />
                  <span className="mt-0.5 w-full truncate text-center text-micro font-medium">{t(meta.label)}</span>
                </button>
              ))}
            </div>
          </AnchoredToolbarPopover>
        )}
      </div>

      <button
        type="button"
        aria-label={t('切换横排竖排')}
        title={t('切换横排竖排')}
        onClick={toggleWritingMode}
        className="flex h-8 flex-none items-center whitespace-nowrap rounded-lg px-2.5 text-xs font-medium text-gray-600 transition-colors hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-800"
      >
        {fb.writingMode === 'vertical' ? t('竖排') : t('横排')}
      </button>

      {fb.mode === 'vector' && !fb.isCustomImage && (
        <button
          type="button"
          aria-label={t('切换气泡尾巴')}
          title={t('切换气泡尾巴')}
          onClick={() => onUpdateBubble?.(fb.id, cur => ({ ...cur, hasTail: !cur.hasTail }), true)}
          className={`flex h-8 flex-none items-center whitespace-nowrap rounded-lg px-2.5 text-xs font-medium transition-colors ${fb.hasTail ? 'bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200 dark:bg-indigo-950/40 dark:text-indigo-300 dark:ring-indigo-800/60' : 'text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-800'}`}
        >
          {t('尾巴')}
        </button>
      )}

      <div className="flex flex-none items-center rounded-lg border border-gray-200 dark:border-gray-700">
        <button
          type="button"
          aria-label={t('缩小字号')}
          onClick={() => adjustFontSize(-2)}
          className="flex h-8 w-7 items-center justify-center rounded-l-lg text-xs font-semibold text-gray-600 transition-colors hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-800"
        >
          A-
        </button>
        <button
          type="button"
          aria-label={t('放大字号')}
          onClick={() => adjustFontSize(2)}
          className="flex h-8 w-7 items-center justify-center rounded-r-lg border-l border-gray-200 text-xs font-semibold text-gray-600 transition-colors hover:bg-gray-100 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800"
        >
          A+
        </button>
      </div>

      {fb.mode !== 'vector' && onConvertAnchorBubbleToVector && (
        <button
          type="button"
          aria-label={t('转为正式矢量气泡')}
          title={t('转为可精细调色与压层的正式漫画矢量气泡')}
          onClick={() => onConvertAnchorBubbleToVector(
            fb.mode === 'ai-anchor'
              ? { kind: 'ai-anchor', anchorId: fb.id }
              : { kind: 'panel-anchor', panelId: fb.panelId, anchorId: fb.id },
          )}
          className="flex h-8 flex-none items-center gap-1.5 whitespace-nowrap rounded-lg bg-amber-50 px-2.5 text-xs font-medium text-amber-700 ring-1 ring-amber-200 transition-colors hover:bg-amber-100 dark:bg-amber-950/50 dark:text-amber-300 dark:ring-amber-800/60"
        >
          <MessageCircle className="h-3.5 w-3.5 flex-none" />
          <span>{t('转正式气泡')}</span>
        </button>
      )}

      {fb.mode === 'vector' && onDuplicateBubble && (
        <button
          type="button"
          aria-label={t('复制气泡')}
          title={t('复制气泡')}
          onClick={() => onDuplicateBubble(fb.id)}
          className="flex h-8 w-8 items-center justify-center rounded-lg text-gray-600 transition-colors hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-800"
        >
          <Copy className="h-3.5 w-3.5" />
        </button>
      )}

      <button
        type="button"
        aria-label={t('删除气泡')}
        title={t('删除气泡')}
        onClick={handleDelete}
        className="flex h-8 w-8 items-center justify-center rounded-lg text-gray-500 transition-colors hover:bg-rose-50 hover:text-rose-600 dark:text-gray-400 dark:hover:bg-rose-950/40 dark:hover:text-rose-400"
      >
        <Trash2 className="h-3.5 w-3.5" />
      </button>
    </div>
  );
};
