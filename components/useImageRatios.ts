import { useCallback, useEffect, useRef, useState } from 'react';
import { readCachedImageRatios, setCachedImageRatio } from '../services/imageRatioCache';

/** 同一帧内图片尺寸合并更新，避免每张图加载都重排整个目录；传入 namespace 时自动读写客户端比例 LRU 缓存。 */
export const useImageRatios = (namespace?: string) => {
  const [ratios, setRatios] = useState<Record<string, number>>(() => (namespace ? readCachedImageRatios(namespace) : {}));
  const pending = useRef<Record<string, number>>({});
  const frame = useRef<number | null>(null);
  const update = useCallback((key: string, width: number, height: number) => {
    const ratio = width / height;
    if (!(width > 0 && height > 0 && Number.isFinite(ratio))) return;
    if (namespace) setCachedImageRatio(`${namespace}:${key}`, width, height);
    pending.current[key] = ratio;
    if (frame.current !== null) return;
    frame.current = requestAnimationFrame(() => {
      frame.current = null;
      const batch = pending.current; pending.current = {};
      setRatios(previous => Object.entries(batch).some(([entryKey, value]) => previous[entryKey] !== value) ? { ...previous, ...batch } : previous);
    });
  }, [namespace]);
  useEffect(() => () => { if (frame.current !== null) cancelAnimationFrame(frame.current); }, []);
  return [ratios, update] as const;
};
