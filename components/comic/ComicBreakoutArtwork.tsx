import React, { memo, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Move, RotateCw } from 'lucide-react';
import { t } from '../../services/i18n';
import { renderComicBreakout } from '../../services/comic/comicBreakoutRenderer';
import type { ComicBreakoutLayer, ComicPanel, ComicPoint } from '../../services/comic/comicTypes';
import { COMIC_ACCENT_COLOR } from './ComicCanvasArtwork';

interface ComicBreakoutArtworkProps {
  layer: ComicBreakoutLayer;
  panel: ComicPanel;
  pageW: number;
  pageH: number;
  highlight?: 'danger' | 'regenerate';
  thumbnail?: boolean;
  zoom?: number;
  selected?: boolean;
  interactive?: boolean;
  onSelect?: () => void;
  onChange?: (next: ComicBreakoutLayer) => void;
}

type Gesture = 'move' | 'scale' | 'rotate';
interface Drag {
  kind: Gesture;
  pointer: number;
  start: ComicPoint;
  original: ComicBreakoutLayer;
  next?: ComicBreakoutLayer;
}

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

function pagePoint(event: React.PointerEvent<SVGElement>) {
  const transform = event.currentTarget.ownerSVGElement?.getScreenCTM();
  if (!transform) return;
  return new DOMPoint(event.clientX, event.clientY).matrixTransform(transform.inverse());
}

function transformLayer(drag: Drag, point: ComicPoint, width: number, height: number) {
  const { start, original } = drag;
  const cx = original.x * width, cy = original.y * height;
  if (drag.kind === 'move') return {
    ...original,
    x: clamp(original.x + (point.x - start.x) / width, 0, 1),
    y: clamp(original.y + (point.y - start.y) / height, 0, 1),
  };
  if (drag.kind === 'scale') {
    const ratio = Math.hypot(point.x - cx, point.y - cy) / Math.max(1, Math.hypot(start.x - cx, start.y - cy));
    return { ...original, scale: clamp(original.scale * ratio, 0.1, 5) };
  }
  const delta = Math.atan2(point.y - cy, point.x - cx) - Math.atan2(start.y - cy, start.x - cx);
  const rotation = (original.rotation + delta * 180 / Math.PI + 540) % 360 - 180;
  return { ...original, rotation };
}

export const ComicBreakoutArtwork = memo(function ComicBreakoutArtwork({
  highlight, layer, panel, pageW, pageH, thumbnail = false, zoom = 1, selected = false, interactive = false,
  onSelect, onChange,
}: ComicBreakoutArtworkProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const group = useRef<SVGGElement>(null);
  const drag = useRef<Drag | null>(null);
  const animation = useRef<number | null>(null);
  const [loaded, setLoaded] = useState<{ url: string; image: HTMLImageElement }>();
  const [preview, setPreview] = useState<ComicBreakoutLayer>();
  const [area, setArea] = useState<ReturnType<typeof renderComicBreakout>>();
  const active = preview ?? layer;
  const enabled = interactive && !thumbnail;
  const visible = layer.visible !== false && layer.homePanelId === panel.id;
  const inv = 1 / Math.max(0.1, zoom);
  const longest = Math.max(pageW, pageH);
  const ratio = thumbnail ? Math.min(1, 320 / longest)
    : preview ? Math.min(1, 720 / longest)
      : Math.min(2048 / longest, clamp(zoom * (globalThis.devicePixelRatio || 1), 0.75, 1.5));

  useEffect(() => {
    if (!visible || !layer.imageUrl) return;
    const image = new Image();
    image.crossOrigin = 'anonymous';
    image.onload = () => setLoaded({ url: layer.imageUrl, image });
    image.src = layer.imageUrl;
    return () => { image.onload = null; };
  }, [layer.imageUrl, visible]);

  useEffect(() => () => {
    if (animation.current !== null) cancelAnimationFrame(animation.current);
  }, []);

  useLayoutEffect(() => {
    if (!canvas.current || !loaded || loaded.url !== layer.imageUrl || !visible) {
      setArea(undefined);
      return;
    }
    try {
      setArea(renderComicBreakout(canvas.current, loaded.image, active, panel, pageW, pageH, ratio, (enabled || !!highlight) && !preview));
    } catch {
      // 单个资源解码或画布异常不应中断整页编辑，导出路径单独抛错。
      setArea(undefined);
    }
  }, [loaded, layer.imageUrl, visible, active, panel, pageW, pageH, ratio, enabled, preview, highlight]);

  const start = (kind: Gesture) => (event: React.PointerEvent<SVGElement>) => {
    if (!enabled || event.button !== 0) return;
    if (drag.current || (event.pointerType === 'touch' && !event.isPrimary)) {
      event.stopPropagation();
      return;
    }
    const point = pagePoint(event);
    if (!point) return;
    event.stopPropagation();
    event.preventDefault();
    group.current?.setPointerCapture(event.pointerId);
    drag.current = { kind, pointer: event.pointerId, start: point, original: layer };
    onSelect?.();
  };
  const move = (event: React.PointerEvent<SVGGElement>) => {
    const current = drag.current;
    if (!current || current.pointer !== event.pointerId) return;
    event.stopPropagation();
    const point = pagePoint(event);
    if (!point || !onChange) return;
    if (!current.next && Math.hypot(point.x - current.start.x, point.y - current.start.y) < 2 * inv) return;
    current.next = transformLayer(current, point, pageW, pageH);
    // 手势只更新本地预览，每帧最多合成一次；整次拖动只记一步撤销。
    if (animation.current === null) animation.current = requestAnimationFrame(() => {
      animation.current = null;
      setPreview(drag.current?.next);
    });
  };
  const end = (event: React.PointerEvent<SVGGElement>) => {
    const current = drag.current;
    if (!current || current.pointer !== event.pointerId) return;
    event.stopPropagation();
    drag.current = null;
    if (animation.current !== null) cancelAnimationFrame(animation.current);
    animation.current = null;
    setPreview(undefined);
    if (event.type === 'pointerup' && current.next) onChange?.(current.next);
  };

  if (!visible || !loaded || loaded.url !== layer.imageUrl) return null;
  const accent = COMIC_ACCENT_COLOR;
  return (
    <g ref={group} onPointerMove={move} onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end}>
      <foreignObject
        x={area?.x ?? 0} y={area?.y ?? 0} width={area?.width ?? 0} height={area?.height ?? 0}
        pointerEvents="none"
      >
        <canvas ref={canvas} data-safe-mode-image="true" style={{ display: 'block', width: '100%', height: '100%' }} />
      </foreignObject>
      {highlight && area?.hit && (
        <path d={area.hit} transform={`translate(${area.x} ${area.y}) scale(${1 / ratio})`}
          fill={highlight === 'danger' ? '#e11d48' : accent} fillOpacity={0.18}
          stroke={highlight === 'danger' ? '#e11d48' : accent} strokeWidth={2}
          vectorEffect="non-scaling-stroke" pointerEvents="none" />
      )}
      {enabled && area?.hit && (
        <path
          d={area.hit} transform={`translate(${area.x} ${area.y}) scale(${1 / ratio})`}
          fill="transparent" pointerEvents="fill" className="cursor-move touch-none"
          aria-label={t('破格前景')} onPointerDown={start('move')}
        />
      )}
      {enabled && selected && area && (
        <g
          transform={`translate(${area.cx} ${area.cy}) rotate(${active.rotation})`}
          pointerEvents="none" stroke={accent} strokeWidth={1.5 * inv} fill="white"
        >
          <rect x={-area.w / 2} y={-area.h / 2} width={area.w} height={area.h} fill="none" />
          <line y1={-area.h / 2} y2={-area.h / 2 - 26 * inv} />
          {(['move', 'rotate'] as const).map(kind => (
            <g
              key={kind} transform={`translate(0 ${kind === 'move' ? 0 : -area.h / 2 - 26 * inv}) scale(${inv})`}
              className={kind === 'move' ? 'cursor-move' : 'cursor-grab'}
              onPointerDown={start(kind)} pointerEvents="all"
              aria-label={kind === 'move' ? t('移动') : t('旋转')}
            >
              <circle r={16} fill="transparent" stroke="none" />
              <circle r={10} strokeWidth={1.5} />
              {kind === 'move'
                ? <Move x={-6} y={-6} size={12} color={accent} />
                : <RotateCw x={-6} y={-6} size={12} color={accent} />}
            </g>
          ))}
          {[-1, 1].flatMap(sx => [-1, 1].map(sy => (
            <g
              key={`${sx}/${sy}`}
              transform={`translate(${sx * area.w / 2} ${sy * area.h / 2}) scale(${inv})`}
              className={sx === sy ? 'cursor-nwse-resize' : 'cursor-nesw-resize'}
              onPointerDown={start('scale')} pointerEvents="all" aria-label={t('缩放')}
            >
              <rect x={-14} y={-14} width={28} height={28} fill="transparent" stroke="none" />
              <rect x={-4.5} y={-4.5} width={9} height={9} rx={2} strokeWidth={1.5} />
            </g>
          )))}
        </g>
      )}
    </g>
  );
});
