import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowUpRight, Heart, X } from 'lucide-react';
import { SmartImage } from '../SmartImage';
import { getLanguage, t, useLanguage } from '../../services/i18n';
import {
  getUsageDayPreview,
  type UsageDayPreview,
  type UsageHighlightItem,
} from '../../services/usageStats';

interface FootprintSpotlightCardProps {
  /** 当前悬停或固定的日期；为空时自动展示当期精选作品轮播 */
  activeDay: string | null;
  isPinned: boolean;
  dayCount: number;
  dayFavorites: number;
  dayCover?: string;
  highlights: UsageHighlightItem[];
  reloadToken: number;
  onSelectHighlightDay: (dayKey: string) => void;
  onClearPin: () => void;
  onOpenDayHistory: (dayKey: string) => void;
}

const dayKeyToDate = (key: string) => {
  const [year, month, day] = key.split('-').map(Number);
  return new Date(year, month - 1, day);
};

const dayBounds = (key: string) => {
  const start = dayKeyToDate(key);
  const from = start.getTime();
  const to = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 1).getTime() - 1;
  return { from, to };
};

const dayKeyFromTimestamp = (timestamp: number) => {
  const date = new Date(timestamp);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
};

const formatNumber = (value: number) => value.toLocaleString(getLanguage());
const formatDateTitle = (key: string) =>
  new Intl.DateTimeFormat(getLanguage(), { month: 'short', day: 'numeric', weekday: 'short' }).format(dayKeyToDate(key));
const formatShortDate = (timestamp: number) =>
  new Intl.DateTimeFormat(getLanguage(), { month: 'short', day: 'numeric' }).format(new Date(timestamp));

/**
 * 热力图右侧实时联动画框：
 * - 鼠标扫过/点选热力图任意活跃日时，0ms 切出当日封面并异步补齐当日多图缩略条；
 * - 未聚焦具体日期时，以精选作品胶片轮播呈现当前周期的代表瞬间。
 */
export const FootprintSpotlightCard: React.FC<FootprintSpotlightCardProps> = ({
  activeDay,
  isPinned,
  dayCount,
  dayFavorites,
  dayCover,
  highlights,
  reloadToken,
  onSelectHighlightDay,
  onClearPin,
  onOpenDayHistory,
}) => {
  useLanguage();
  const cacheRef = useRef<Map<string, UsageDayPreview>>(new Map());
  const [preview, setPreview] = useState<UsageDayPreview | null>(null);
  const [activeThumbIdx, setActiveThumbIdx] = useState(0);
  const [highlightIdx, setHighlightIdx] = useState(0);

  useEffect(() => {
    cacheRef.current.clear();
  }, [reloadToken]);

  useEffect(() => {
    setActiveThumbIdx(0);
  }, [activeDay]);

  useEffect(() => {
    if (highlightIdx >= highlights.length) setHighlightIdx(0);
  }, [highlights.length, highlightIdx]);

  useEffect(() => {
    if (!activeDay) {
      setPreview(null);
      return;
    }

    const cached = cacheRef.current.get(activeDay);
    if (cached) {
      setPreview(cached);
      return;
    }

    // 悬停期间加 80ms 轻量防抖，固定选中时立即拉取当日作品组。
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      const { from, to } = dayBounds(activeDay);
      getUsageDayPreview(from, to, 6, controller.signal)
        .then(data => {
          if (controller.signal.aborted) return;
          cacheRef.current.set(activeDay, data);
          setPreview(data);
        })
        .catch(() => { /* 失败时静默保留当日主封面 */ });
    }, isPinned ? 0 : 80);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [activeDay, isPinned, reloadToken]);

  const dayItems = useMemo(() => {
    if (!activeDay) return [];
    if (preview?.items.length) return preview.items.slice(0, 5);
    if (dayCover) {
      return [{
        id: `cover-${activeDay}`,
        imageUrl: dayCover,
        isFavorite: dayFavorites > 0,
        createdAt: 0,
        chainName: '',
        model: '',
        width: 0,
        height: 0,
      }];
    }
    return [];
  }, [activeDay, preview, dayCover, dayFavorites]);

  const featuredHighlights = useMemo(() => highlights.slice(0, 6), [highlights]);

  // 1) 当日实时预览态
  if (activeDay) {
    const hero = dayItems[activeThumbIdx] || dayItems[0];
    const total = preview ? Math.max(preview.total, dayCount) : dayCount;
    const favCount = preview ? preview.favoriteCount : dayFavorites;
    const topChain = preview?.topChainName || hero?.chainName || '';

    return (
      <aside
        aria-label={t('当日作品预览')}
        className="appearance-card appearance-group footprint-spotlight flex min-w-0 flex-col overflow-hidden rounded-2xl border border-gray-200/80 bg-white dark:border-gray-800 dark:bg-gray-900"
      >
        <div className="relative h-[260px] overflow-hidden bg-gray-100 dark:bg-gray-800 lg:h-auto lg:min-h-[240px] lg:flex-1">
          {hero ? (
            <button
              type="button"
              onClick={() => onOpenDayHistory(activeDay)}
              aria-label={t('查看当日全部历史')}
              className="group absolute inset-0 block h-full w-full cursor-pointer text-left outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-indigo-500"
            >
              <SmartImage src={hero.imageUrl} alt={formatDateTitle(activeDay)} className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]" />
              <span className="footprint-card-scrim footprint-card-scrim--strong" aria-hidden="true" />
            </button>
          ) : (
            <div className="footprint-monogram absolute inset-0 flex h-full w-full items-center justify-center text-3xl font-black tabular-nums">
              {formatNumber(total)}
            </div>
          )}

          {/* 顶部操作角标 */}
          <div className="pointer-events-none absolute inset-x-3 top-3 flex items-center justify-between gap-2">
            {hero?.isFavorite ? (
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-black/45 text-rose-500">
                <Heart className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
              </span>
            ) : <span />}

            <div className="pointer-events-auto flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => onOpenDayHistory(activeDay)}
                className="inline-flex h-7 items-center gap-1 rounded-lg bg-black/55 px-2.5 text-xs font-semibold text-white transition-colors hover:bg-black/75 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
              >
                <span>{t('查看历史')}</span>
                <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              {isPinned && (
                <button
                  type="button"
                  onClick={onClearPin}
                  aria-label={t('取消选中日期')}
                  className="flex h-7 w-7 items-center justify-center rounded-lg bg-black/55 text-white transition-colors hover:bg-black/75 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>

          {/* 底部日期与产出摘要 */}
          <div className="pointer-events-none absolute inset-x-3 bottom-3 text-white">
            <div className="flex items-baseline justify-between gap-2">
              <span className="truncate text-base font-bold drop-shadow-xs">{formatDateTitle(activeDay)}</span>
              <span className="shrink-0 text-xs font-bold tabular-nums text-white/95 drop-shadow-xs">
                {t('{0} 张', [formatNumber(total)])}
              </span>
            </div>
            {(favCount > 0 || topChain) && (
              <div className="mt-0.5 flex items-center gap-2 truncate text-micro text-white/85">
                {favCount > 0 && <span className="tabular-nums">{t('{0} 收藏', [formatNumber(favCount)])}</span>}
                {favCount > 0 && topChain && <span aria-hidden="true">·</span>}
                {topChain && <span className="truncate">{topChain}</span>}
              </div>
            )}
          </div>
        </div>

        {/* 底部当日缩略条 */}
        {dayItems.length > 1 && (
          <div className="grid grid-cols-5 gap-1.5 border-t border-gray-100 p-2 dark:border-gray-800">
            {dayItems.map((item, idx) => {
              const active = idx === activeThumbIdx;
              return (
                <button
                  key={item.id}
                  type="button"
                  onMouseEnter={() => setActiveThumbIdx(idx)}
                  onClick={() => setActiveThumbIdx(idx)}
                  aria-label={`${formatDateTitle(activeDay)} #${idx + 1}`}
                  className={`relative aspect-square overflow-hidden rounded-lg bg-gray-100 outline-none transition dark:bg-gray-800 ${
                    active ? 'ring-2 ring-indigo-500 ring-offset-1 dark:ring-offset-gray-900' : 'opacity-75 hover:opacity-100'
                  }`}
                >
                  <SmartImage src={item.imageUrl} alt="" className="h-full w-full object-cover" />
                </button>
              );
            })}
          </div>
        )}
      </aside>
    );
  }

  // 2) 默认周期精选画框
  const current = featuredHighlights[highlightIdx] || featuredHighlights[0];
  if (!current) return null;
  const currentDay = dayKeyFromTimestamp(current.createdAt);

  return (
    <aside
      aria-label={t('精选作品')}
      className="appearance-card appearance-group footprint-spotlight flex min-w-0 flex-col overflow-hidden rounded-2xl border border-gray-200/80 bg-white dark:border-gray-800 dark:bg-gray-900"
    >
      <div className="relative h-[260px] overflow-hidden bg-gray-100 dark:bg-gray-800 lg:h-auto lg:min-h-[240px] lg:flex-1">
        <button
          type="button"
          onClick={() => onSelectHighlightDay(currentDay)}
          aria-label={`${formatShortDate(current.createdAt)}${current.chainName ? ` · ${current.chainName}` : ''}`}
          className="group absolute inset-0 block h-full w-full cursor-pointer text-left outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-indigo-500"
        >
          <SmartImage
            src={current.imageUrl}
            alt={current.chainName || formatShortDate(current.createdAt)}
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
          />
          <span className="footprint-card-scrim footprint-card-scrim--strong" aria-hidden="true" />
        </button>

        <div className="pointer-events-none absolute inset-x-3 top-3 flex items-center justify-between">
          <span className="rounded-md bg-black/45 px-2 py-0.5 text-micro font-semibold text-white">
            {t('精选')}
          </span>
          {current.isFavorite && (
            <span className="flex h-6 w-6 items-center justify-center rounded-full bg-black/45 text-rose-500">
              <Heart className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
            </span>
          )}
        </div>

        <div className="pointer-events-none absolute inset-x-3 bottom-3 flex items-end justify-between gap-2 text-white">
          <div className="min-w-0">
            <div className="truncate text-sm font-bold drop-shadow-xs">{formatShortDate(current.createdAt)}</div>
            {current.chainName && <div className="truncate text-micro text-white/85">{current.chainName}</div>}
          </div>
          <button
            type="button"
            onClick={() => onOpenDayHistory(currentDay)}
            aria-label={t('查看历史')}
            className="pointer-events-auto inline-flex h-7 shrink-0 items-center gap-1 rounded-lg bg-black/50 px-2 text-micro font-semibold text-white transition-colors hover:bg-black/75"
          >
            <span>{t('历史')}</span>
            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {featuredHighlights.length > 1 && (
        <div className="grid grid-cols-6 gap-1.5 border-t border-gray-100 p-2 dark:border-gray-800">
          {featuredHighlights.map((item, idx) => {
            const active = idx === highlightIdx;
            const itemDay = dayKeyFromTimestamp(item.createdAt);
            return (
              <button
                key={item.id}
                type="button"
                onMouseEnter={() => setHighlightIdx(idx)}
                onClick={() => {
                  setHighlightIdx(idx);
                  onSelectHighlightDay(itemDay);
                }}
                aria-label={`${formatShortDate(item.createdAt)}${item.chainName ? ` · ${item.chainName}` : ''}`}
                className={`relative aspect-square overflow-hidden rounded-lg bg-gray-100 outline-none transition dark:bg-gray-800 ${
                  active ? 'ring-2 ring-indigo-500 ring-offset-1 dark:ring-offset-gray-900' : 'opacity-75 hover:opacity-100'
                }`}
              >
                <SmartImage src={item.imageUrl} alt="" className="h-full w-full object-cover" />
              </button>
            );
          })}
        </div>
      )}
    </aside>
  );
};
