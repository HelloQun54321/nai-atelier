import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowUpRight, Heart } from 'lucide-react';
import { DetailSidePanel } from '../DetailPanel';
import { InlineSpinner, ToolbarButton } from '../DesignSystem';
import { SmartImage } from '../SmartImage';
import { getLanguage, t, useLanguage } from '../../services/i18n';
import { getUsageDayPreview, type UsageDayPreview } from '../../services/usageStats';

interface FootprintDayPanelProps {
  dayKey: string | null;
  dayCount: number;
  dayFavorites: number;
  dayCover?: string;
  reloadToken: number;
  onClose: () => void;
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

const formatNumber = (value: number) => value.toLocaleString(getLanguage());
const formatPanelDate = (key: string) =>
  new Intl.DateTimeFormat(getLanguage(), { year: 'numeric', month: 'short', day: 'numeric', weekday: 'short' }).format(dayKeyToDate(key));

export const FootprintDayPanel: React.FC<FootprintDayPanelProps> = ({
  dayKey,
  dayCount,
  dayFavorites,
  dayCover,
  reloadToken,
  onClose,
  onOpenDayHistory,
}) => {
  useLanguage();
  const cacheRef = useRef<Map<string, UsageDayPreview>>(new Map());
  const [preview, setPreview] = useState<UsageDayPreview | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    cacheRef.current.clear();
  }, [reloadToken]);

  useEffect(() => {
    if (!dayKey) {
      setPreview(null);
      setLoading(false);
      return;
    }

    const cached = cacheRef.current.get(dayKey);
    if (cached) {
      setPreview(cached);
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    setPreview(null);
    setLoading(true);
    const { from, to } = dayBounds(dayKey);
    getUsageDayPreview(from, to, 12, controller.signal)
      .then(data => {
        if (controller.signal.aborted) return;
        cacheRef.current.set(dayKey, data);
        setPreview(data);
      })
      .catch(() => { /* 失败时静默回退到当日封面与计数 */ })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [dayKey, reloadToken]);

  const items = useMemo(() => {
    if (preview?.items.length) return preview.items;
    if (dayCover && dayKey) {
      return [{
        id: `cover-${dayKey}`,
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
  }, [preview, dayCover, dayKey, dayFavorites]);

  const total = preview ? Math.max(preview.total, dayCount) : dayCount;
  const favCount = preview ? preview.favoriteCount : dayFavorites;
  const title = dayKey ? formatPanelDate(dayKey) : '';
  const subParts = [
    total > 0 ? t('{0} 张', [formatNumber(total)]) : '',
    favCount > 0 ? t('{0} 收藏', [formatNumber(favCount)]) : '',
    preview?.topChainName || '',
  ].filter(Boolean);

  return (
    <DetailSidePanel
      open={Boolean(dayKey)}
      title={title}
      subInfo={subParts.join(' · ')}
      onClose={onClose}
      onBack={onClose}
      headerActions={dayKey ? (
        <ToolbarButton tone="primary" onClick={() => onOpenDayHistory(dayKey)}>
          <ArrowUpRight className="h-4 w-4" />
          <span>{t('查看历史')}</span>
        </ToolbarButton>
      ) : undefined}
    >
      {dayKey && (
        loading && items.length === 0 ? (
          <InlineSpinner label={t('正在读取…')} className="py-12" />
        ) : items.length > 0 ? (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-2.5">
              {items.map(item => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onOpenDayHistory(dayKey)}
                  aria-label={item.chainName ? `${title} · ${item.chainName}` : title}
                  className="media-card group relative aspect-[3/4] overflow-hidden rounded-xl border border-gray-200/80 bg-gray-100 text-left outline-none transition hover:-translate-y-0.5 focus-visible:ring-2 focus-visible:ring-indigo-500 dark:border-gray-800 dark:bg-gray-800"
                >
                  <SmartImage
                    src={item.imageUrl}
                    alt={item.chainName || title}
                    className="h-full w-full object-cover"
                  />
                  {item.isFavorite && (
                    <span className="absolute right-2 top-2 flex h-6 w-6 items-center justify-center rounded-full bg-black/45 text-rose-500">
                      <Heart className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                    </span>
                  )}
                </button>
              ))}
            </div>

            {total > items.length && (
              <ToolbarButton className="w-full justify-center" onClick={() => onOpenDayHistory(dayKey)}>
                <span>{t('查看当天全部 {0} 张', [formatNumber(total)])}</span>
                <ArrowUpRight className="h-4 w-4" />
              </ToolbarButton>
            )}
          </div>
        ) : (
          <div className="py-10 text-center">
            <ToolbarButton tone="primary" onClick={() => onOpenDayHistory(dayKey)}>
              <span>{t('在历史中查看这一天')}</span>
              <ArrowUpRight className="h-4 w-4" />
            </ToolbarButton>
          </div>
        )
      )}
    </DetailSidePanel>
  );
};
