import React from 'react';
import { ArrowUpRight } from 'lucide-react';
import { SmartImage } from '../SmartImage';
import { getLanguage, t, useLanguage } from '../../services/i18n';

export interface FootprintRankingItem {
  id: string;
  label: string;
  images: number;
  cover?: string;
}

interface FootprintRankingCardProps {
  title: string;
  totalUnique: number;
  totalUnit: string;
  totalImages: number;
  items: FootprintRankingItem[];
  onSelect: (item: FootprintRankingItem) => void;
}

const formatNumber = (value: number) => value.toLocaleString(getLanguage());

/**
 * 常用画师 / 常用风格串图文占比榜：
 * - Top 3：带真实作品封面的视觉主卡（含排名、张数与占比）；
 * - #4~#10：带 36px 缩略图与相对占比进度条的紧凑排行行，信息密度与视觉辨识兼得。
 */
export const FootprintRankingCard: React.FC<FootprintRankingCardProps> = ({
  title,
  totalUnique,
  totalUnit,
  totalImages,
  items,
  onSelect,
}) => {
  useLanguage();
  if (items.length === 0) return null;

  const topThree = items.slice(0, 3);
  const rest = items.slice(3, 10);
  const leader = Math.max(1, items[0].images);
  const shareText = (images: number) => {
    if (totalImages <= 0) return '';
    const pct = Math.round((images / totalImages) * 100);
    return pct > 0 ? `${pct}%` : '<1%';
  };

  return (
    <section
      aria-label={title}
      className="appearance-card appearance-group flex min-w-0 flex-col rounded-2xl border border-gray-200/80 bg-white p-4 md:p-5 dark:border-gray-800 dark:bg-gray-900"
    >
      <div className="mb-3.5 flex items-baseline justify-between gap-2">
        <h2 className="text-sm font-bold text-gray-900 dark:text-white">{title}</h2>
        {totalUnique > 0 && (
          <span className="text-micro font-medium tabular-nums text-gray-400 dark:text-gray-500">
            {t('共 {0} {1}', [formatNumber(totalUnique), totalUnit])}
          </span>
        )}
      </div>

      {/* Top 3 视觉封面卡 */}
      <div className={`grid gap-2.5 ${topThree.length === 1 ? 'grid-cols-1 max-w-[240px]' : topThree.length === 2 ? 'grid-cols-2' : 'grid-cols-3'}`}>
        {topThree.map((item, idx) => {
          const share = shareText(item.images);
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelect(item)}
              className="media-card footprint-card group relative aspect-[4/5] overflow-hidden rounded-xl border border-gray-200/80 bg-gray-100 text-left outline-none transition hover:-translate-y-0.5 focus-visible:ring-2 focus-visible:ring-indigo-500 dark:border-gray-800 dark:bg-gray-800"
            >
              {item.cover ? (
                <SmartImage src={item.cover} alt={item.label} className="h-full w-full object-cover" />
              ) : (
                <div className="footprint-monogram flex h-full w-full items-center justify-center text-2xl font-black uppercase">
                  {item.label.slice(0, 1)}
                </div>
              )}
              <span className="footprint-card-scrim footprint-card-scrim--strong" aria-hidden="true" />

              <span
                className={`absolute left-2 top-2 inline-flex h-5 min-w-5 items-center justify-center rounded-md px-1 text-micro font-black tabular-nums ${
                  idx === 0
                    ? 'footprint-rank-first text-white shadow-xs'
                    : 'bg-black/50 text-white/95'
                }`}
              >
                {idx + 1}
              </span>

              <div className="absolute inset-x-2.5 bottom-2 min-w-0 text-white">
                <div className="truncate text-xs font-bold leading-snug drop-shadow-xs md:text-sm">{item.label}</div>
                <div className="mt-0.5 flex items-center gap-1.5 text-micro font-medium tabular-nums text-white/85">
                  <span>{t('{0} 张', [formatNumber(item.images)])}</span>
                  {share && <span className="opacity-75">· {share}</span>}
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {/* #4 ~ #10 紧凑图文占比行 */}
      {rest.length > 0 && (
        <div className="mt-3.5 divide-y divide-gray-100 dark:divide-gray-800/70">
          {rest.map((item, idx) => {
            const rank = idx + 4;
            const barWidth = Math.max(6, Math.round((item.images / leader) * 100));
            const share = shareText(item.images);
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelect(item)}
                className="group flex w-full items-center gap-2.5 py-2 text-left outline-none transition-colors hover:bg-gray-50/90 focus-visible:ring-2 focus-visible:ring-indigo-500 dark:hover:bg-gray-800/50 rounded-lg px-1.5 -mx-1.5"
              >
                <span className="w-5 shrink-0 text-center text-xs font-semibold tabular-nums text-gray-400 dark:text-gray-500">
                  {rank}
                </span>

                <span className="relative h-9 w-9 shrink-0 overflow-hidden rounded-lg border border-gray-200/70 bg-gray-100 dark:border-gray-800 dark:bg-gray-800">
                  {item.cover ? (
                    <SmartImage src={item.cover} alt={item.label} className="h-full w-full object-cover" />
                  ) : (
                    <span className="footprint-monogram flex h-full w-full items-center justify-center text-xs font-bold uppercase">
                      {item.label.slice(0, 1)}
                    </span>
                  )}
                </span>

                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="truncate text-sm font-semibold text-gray-800 group-hover:text-indigo-600 dark:text-gray-100 dark:group-hover:text-indigo-300">
                      {item.label}
                    </span>
                    <span className="shrink-0 text-xs font-semibold tabular-nums text-gray-700 dark:text-gray-200">
                      {formatNumber(item.images)}
                      {share && <span className="ml-1.5 text-micro font-normal text-gray-400 dark:text-gray-500">{share}</span>}
                    </span>
                  </div>
                  <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-gray-100 dark:bg-gray-800">
                    <div
                      className="footprint-rank-bar h-full rounded-full transition-all"
                      style={{ width: `${barWidth}%` }}
                    />
                  </div>
                </div>

                <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-gray-300 opacity-0 transition-opacity group-hover:opacity-100 dark:text-gray-600" aria-hidden="true" />
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
};
