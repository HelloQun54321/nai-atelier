import { useCallback, useEffect, useRef, useState } from 'react';
import { readCachedImageRatios, setCachedImageRatio } from '../services/imageRatioCache';

/** 同一帧内图片尺寸合并更新，避免每张图加载都重排整个目录；传入 namespace 时自动读写客户端比例 LRU 缓存。
 *  返回 `[ratios, update, getRatio, ratiosRef]`，保留原有前两项解构兼容性；
 *  `getRatio` 引用恒定，供瀑布流 `estimateItemHeight` 读取最新比例而不触发整表重算。 */
export const useImageRatios = (namespace?: string) => {
  const [ratios, setRatios] = useState<Record<string, number>>(() => (namespace ? readCachedImageRatios(namespace) : {}));
  const ratiosRef = useRef<Record<string, number>>(ratios);
  ratiosRef.current = ratios;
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
      setRatios(previous => {
        if (!Object.entries(batch).some(([entryKey, value]) => previous[entryKey] !== value)) return previous;
        const next = { ...previous, ...batch };
        ratiosRef.current = next;
        return next;
      });
    });
  }, [namespace]);
  const getRatio = useCallback((key: string): number | undefined => ratiosRef.current[key], []);
  useEffect(() => () => { if (frame.current !== null) cancelAnimationFrame(frame.current); }, []);
  return [ratios, update, getRatio, ratiosRef] as const;
};
