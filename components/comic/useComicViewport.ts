import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import type { ComicPageDraft } from '../../services/comic/comicTypes';

type Paper = Pick<ComicPageDraft, 'width' | 'height' | 'paperPresetId'>;

interface CanvasBounds {
  width: number;
  height: number;
  centerX: number;
  windowWidth: number;
}

/** 自动适应可小于 25%。此时继续缩小应保持全页，不能反向放大。 */
export function stepComicZoom(zoom: number, direction: 1 | -1) {
  if (direction < 0 && zoom <= 0.25) return zoom;
  return Math.min(3, Math.max(0.25, (Math.round(zoom * 100) + direction * 10) / 100));
}

/** 只分配纸张外的留白。纸张、选区、手柄和顶栏使用同一条水平定位基准。 */
export function comicViewportLayout(paper: Paper, bounds: CanvasBounds, manualZoom: number | null) {
  const { width, height, centerX, windowWidth } = bounds;
  const fit = Math.min(width / paper.width, height / paper.height, 1.25);
  const zoom = manualZoom ?? fit;
  const portrait = paper.width < paper.height && paper.paperPresetId !== 'manga-spread';
  if (windowWidth < 768 || !portrait) return { zoom, offsetX: 0 };

  // 向屏幕中线靠近一半。适应时两边各保留至少三分之一的可用留白。
  const desired = (windowWidth / 2 - centerX) / 2;
  const budget = (width - Math.round(paper.width * fit)) / 6;
  // 手动缩放沿用原来的轴线，直到纸边碰到安全边距。超宽时完全交给原生滚动。
  const room = (width - Math.round(paper.width * zoom)) / 2;
  const limit = Math.max(0, Math.floor(Math.min(budget, room)));
  return { zoom, offsetX: Math.round(Math.max(-limit, Math.min(limit, desired))) };
}

export function useComicViewport(paper: Paper) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const [bounds, setBounds] = useState<CanvasBounds | null>(null);
  const [manualZoom, setManualZoom] = useState<number | null>(null);

  useLayoutEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const measure = () => {
      const rect = viewport.getBoundingClientRect();
      const style = getComputedStyle(viewport);
      const width = Math.floor(viewport.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight));
      const height = Math.floor(viewport.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom));
      if (!(width > 0 && height > 0)) return;
      const centerX = rect.left + viewport.clientWidth / 2;
      const windowWidth = window.innerWidth;
      setBounds(old => old && old.width === width && old.height === height
        && old.centerX === centerX && old.windowWidth === windowWidth
        ? old : { width, height, centerX, windowWidth });
    };
    measure();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    observer?.observe(viewport);
    window.addEventListener('resize', measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, []);

  const fitCanvasToViewport = useCallback(() => {
    setManualZoom(null);
    const viewport = viewportRef.current;
    if (viewport) {
      viewport.scrollLeft = 0;
      viewport.scrollTop = 0;
    }
  }, []);

  const { zoom, offsetX } = bounds
    ? comicViewportLayout(paper, bounds, manualZoom)
    : { zoom: manualZoom ?? 0.62, offsetX: 0 };
  return {
    viewportRef, zoom, offsetX, centerX: bounds ? bounds.centerX + offsetX : undefined,
    fitCanvasToViewport, handleManualZoomChange: setManualZoom,
  };
}
