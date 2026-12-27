import React, { useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import { t, useLanguage } from '../services/i18n';
import { SmartImage } from './SmartImage';
import './previewFilmstrip.css';

export interface PreviewFilmstripItem {
  id: string;
  imageUrl: string;
  label?: string;
  width?: number;
  height?: number;
  createdAt?: number;
}

interface PreviewFilmstripProps {
  items: PreviewFilmstripItem[];
  activeId?: string | null;
  onSelect: (index: number) => void;
  /** 手机编辑区没有常驻大图，单张也要保留入口。 */
  showSingle?: boolean;
}

const clampThumbRatio = (width?: number, height?: number): number => {
  if (!width || !height || width <= 0 || height <= 0) return 0.72;
  return Math.min(1.65, Math.max(0.58, width / height));
};

/** 实验室/风格串预览区底部横向胶片条：滚动浏览最近生成，当前大图对应项自动居中放大高亮。 */
export const PreviewFilmstrip: React.FC<PreviewFilmstripProps> = ({
  items,
  activeId,
  onSelect,
  showSingle = false,
}) => {
  useLanguage();
  const trackRef = useRef<HTMLDivElement>(null);
  const itemRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
  const hasAlignedRef = useRef(false);
  const visible = items.length >= (showSingle ? 1 : 2);

  const centerActiveItem = useCallback((smooth: boolean) => {
    const track = trackRef.current;
    if (!track || !activeId) return;
    const activeEl = itemRefs.current.get(activeId);
    if (!activeEl) return;
    const targetLeft = activeEl.offsetLeft - (track.clientWidth - activeEl.offsetWidth) / 2;
    const clampedLeft = Math.max(0, Math.min(track.scrollWidth - track.clientWidth, targetLeft));
    const reducedMotion = typeof window !== 'undefined'
      && typeof window.matchMedia === 'function'
      && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (typeof track.scrollTo === 'function') {
      track.scrollTo({ left: clampedLeft, behavior: smooth && !reducedMotion ? 'smooth' : 'auto' });
    } else {
      track.scrollLeft = clampedLeft;
    }
  }, [activeId]);

  useLayoutEffect(() => {
    if (!visible || !activeId) {
      hasAlignedRef.current = false;
      return;
    }
    const smooth = hasAlignedRef.current;
    hasAlignedRef.current = true;
    centerActiveItem(smooth);
  }, [activeId, items.length, centerActiveItem, visible]);

  useEffect(() => {
    const track = trackRef.current;
    if (!track || typeof ResizeObserver === 'undefined' || !visible) return;
    const observer = new ResizeObserver(() => {
      centerActiveItem(false);
    });
    observer.observe(track);
    return () => observer.disconnect();
  }, [centerActiveItem, visible]);

  if (!visible) return null;

  const handleWheel = (event: React.WheelEvent<HTMLDivElement>) => {
    const track = trackRef.current;
    if (!track || track.scrollWidth <= track.clientWidth) return;
    if (Math.abs(event.deltaY) > Math.abs(event.deltaX)) {
      track.scrollLeft += event.deltaY;
    }
  };

  return (
    <div
      className="preview-filmstrip"
      role="listbox"
      aria-label={t('最近生成历史')}
      aria-orientation="horizontal"
    >
      <div
        ref={trackRef}
        className="preview-filmstrip-track"
        onWheel={handleWheel}
      >
        {items.map((item, index) => {
          const isActive = Boolean(activeId && item.id === activeId);
          const ratio = clampThumbRatio(item.width, item.height);
          return (
            <button
              key={item.id}
              ref={node => {
                if (node) itemRefs.current.set(item.id, node);
                else itemRefs.current.delete(item.id);
              }}
              type="button"
              role="option"
              aria-selected={isActive}
              aria-label={item.label ? t(item.label) : t('历史生成 {0} / {1}', [index + 1, items.length])}
              data-active={isActive}
              style={{ '--thumb-ratio': String(ratio) } as React.CSSProperties}
              onClick={() => onSelect(index)}
              className="preview-filmstrip-item"
            >
              <SmartImage
                src={item.imageUrl}
                alt=""
                className="h-full w-full object-cover pointer-events-none"
              />
            </button>
          );
        })}
      </div>
    </div>
  );
};
