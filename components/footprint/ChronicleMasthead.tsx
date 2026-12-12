import React from 'react';
import { ArrowUpRight, Brush, CalendarDays, Flame, Heart, Palette } from 'lucide-react';
import { SmartImage } from '../SmartImage';
import { getLanguage, t, useLanguage } from '../../services/i18n';
import type { UsageArtistRow, UsageChainRow, UsageHighlightItem, UsageTotals } from '../../services/usageStats';

interface ChronicleMastheadProps {
  totals: UsageTotals;
  averagePerActiveDay: string;
  highlights: UsageHighlightItem[];
  topChain?: UsageChainRow;
  topChainLabel: string;
  topChainCover?: string;
  topArtist?: UsageArtistRow;
  topArtistCover?: string;
  onOpenDayTimestamp: (timestamp: number) => void;
  onOpenFavorites: () => void;
  onOpenTopChain: () => void;
  onOpenTopArtist: () => void;
}

const formatNumber = (value: number) => value.toLocaleString(getLanguage());
const formatDay = (timestamp: number) => {
  if (!timestamp) return t('暂无');
  return new Intl.DateTimeFormat(getLanguage(), { month: 'short', day: 'numeric' }).format(new Date(timestamp));
};

export const ChronicleMasthead: React.FC<ChronicleMastheadProps> = ({
  totals,
  averagePerActiveDay,
  highlights,
  topChain,
  topChainLabel,
  topChainCover,
  topArtist,
  topArtistCover,
  onOpenDayTimestamp,
  onOpenFavorites,
  onOpenTopChain,
  onOpenTopArtist,
}) => {
  useLanguage();
  const chainShare = topChain && totals.images > 0 ? Math.max(1, Math.round((topChain.images / totals.images) * 100)) : 0;
  const artistShare = topArtist && totals.images > 0 ? Math.max(1, Math.round((topArtist.images / totals.images) * 100)) : 0;

  return (
    <section className="grid gap-4 lg:grid-cols-[1.35fr_1fr]">
      {/* 左侧主舞台：建筑感超大数字 + 一行创作脉搏 + 精选作品胶片带 */}
      <div className="appearance-card appearance-group flex min-w-0 flex-col justify-between gap-4 rounded-2xl border border-gray-200/80 bg-white p-5 md:p-6 dark:border-gray-800 dark:bg-gray-850">
        <div>
          <div className="flex flex-wrap items-baseline justify-between gap-3">
            <div>
              <span className="text-xs font-medium text-gray-500 dark:text-gray-400">{t('作品总数')}</span>
              <div className="mt-1 flex items-baseline gap-2.5">
                <span className="fp-hero-figure font-extrabold text-gray-900 dark:text-white">
                  {formatNumber(totals.images)}
                </span>
                <span className="text-sm font-medium text-gray-400 dark:text-gray-500">{t('幅')}</span>
              </div>
            </div>
            {totals.lastAt ? (
              <span className="text-xs text-gray-400 dark:text-gray-500">
                {t('最近创作 {0}', [formatDay(totals.lastAt)])}
              </span>
            ) : null}
          </div>

          {/* 极简创作脉搏指标行（零嵌套盒子，靠排版层级与分割线呼吸） */}
          <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2.5 border-t pt-3.5" style={{ borderColor: 'var(--fp-hairline)' }}>
            <div className="flex items-center gap-2">
              <CalendarDays className="h-4 w-4 text-indigo-500 dark:text-indigo-300" />
              <div className="text-sm">
                <span className="text-gray-500 dark:text-gray-400">{t('活跃天数')} </span>
                <strong className="font-bold tabular-nums text-gray-900 dark:text-white">{formatNumber(totals.activeDays)}</strong>
                <span className="ml-1.5 text-xs tabular-nums text-gray-400 dark:text-gray-500">
                  {t('日均 {0} 张', [averagePerActiveDay])}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <Flame className={`h-4 w-4 ${totals.currentStreak > 0 ? 'text-amber-500' : 'text-gray-400'}`} />
              <div className="text-sm">
                <span className="text-gray-500 dark:text-gray-400">{t('连续创作')} </span>
                <strong className="font-bold tabular-nums text-gray-900 dark:text-white">
                  {formatNumber(totals.currentStreak)} {t('天')}
                </strong>
              </div>
            </div>

            <button
              type="button"
              onClick={onOpenFavorites}
              className="group flex items-center gap-1.5 text-left text-sm transition-colors hover:text-indigo-600 dark:hover:text-indigo-300"
            >
              <Heart className="h-4 w-4 text-rose-500" />
              <span className="text-gray-500 group-hover:text-inherit dark:text-gray-400">{t('历史收藏')}</span>
              <strong className="font-bold tabular-nums text-gray-900 group-hover:text-inherit dark:text-white">
                {formatNumber(totals.favoriteImages)}
              </strong>
            </button>
          </div>
        </div>

        {/* 精选代表作胶片带（存在活跃本地图时呈现） */}
        {highlights.length > 0 && (
          <div>
            <div className="mb-2 flex items-center justify-between text-xs text-gray-400 dark:text-gray-500">
              <span>{t('当期代表作')}</span>
              <span>{t('点击直达当日历史')}</span>
            </div>
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
              {highlights.slice(0, 6).map(item => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onOpenDayTimestamp(item.createdAt)}
                  title={item.chainName ? `${item.chainName} · ${formatDay(item.createdAt)}` : formatDay(item.createdAt)}
                  className="fp-film-tile group relative aspect-[3/4] overflow-hidden rounded-xl bg-gray-100 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:bg-gray-800"
                >
                  <SmartImage
                    src={item.imageUrl}
                    alt={item.chainName || formatDay(item.createdAt)}
                    eager
                    thumbnailVariant="thumb-320"
                    className="h-full w-full object-cover"
                    containerClassName="h-full w-full"
                  />
                  {item.isFavorite && (
                    <span className="absolute right-1.5 top-1.5 flex h-4.5 w-4.5 items-center justify-center rounded-full bg-black/55">
                      <Heart className="h-2.5 w-2.5 fill-rose-400 text-rose-400" />
                    </span>
                  )}
                  <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/65 via-black/20 to-transparent px-1.5 pb-1 pt-4 opacity-0 transition-opacity duration-200 group-hover:opacity-100">
                    <span className="block truncate text-[10px] font-medium text-white/95">
                      {formatDay(item.createdAt)}
                    </span>
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* 右侧双联本命海报卡：最常用风格串 & 最常用画师 */}
      <div className="grid min-w-0 grid-cols-2 gap-3">
        <button
          type="button"
          disabled={!topChain}
          onClick={onOpenTopChain}
          title={topChain ? topChainLabel : undefined}
          className={`fp-poster-card appearance-card appearance-group group relative flex min-h-[168px] min-w-0 flex-col justify-between overflow-hidden rounded-2xl border p-4 text-left disabled:cursor-default focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 md:min-h-[210px] ${
            topChainCover
              ? 'border-transparent'
              : 'border-gray-200/80 bg-white dark:border-gray-800 dark:bg-gray-850'
          }`}
        >
          {topChainCover ? (
            <>
              <div className="absolute inset-0">
                <SmartImage
                  src={topChainCover}
                  alt={topChainLabel}
                  eager
                  thumbnailVariant="thumb-480"
                  className="h-full w-full object-cover"
                  containerClassName="h-full w-full"
                />
              </div>
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/45 via-black/20 to-black/85" />
            </>
          ) : (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 opacity-60"
              style={{ background: 'radial-gradient(circle at 85% 15%, var(--fp-bar-tint-hover), transparent 65%)' }}
            />
          )}

          <div className="relative z-10 flex items-center justify-between gap-2">
            <span className={`inline-flex items-center gap-1.5 text-xs font-medium ${topChainCover ? 'text-white/90' : 'text-gray-500 dark:text-gray-400'}`}>
              <Palette className="h-3.5 w-3.5" />
              {t('最常用风格串')}
            </span>
            {topChain && (
              <ArrowUpRight className={`h-4 w-4 transition-transform duration-200 group-hover:-translate-y-0.5 group-hover:translate-x-0.5 ${topChainCover ? 'text-white/80' : 'text-gray-400'}`} />
            )}
          </div>

          <div className="relative z-10 mt-auto pt-8">
            <div className={`line-clamp-2 text-lg font-bold leading-snug ${topChainCover ? 'text-white drop-shadow-xs' : 'text-gray-900 dark:text-white'}`}>
              {topChain ? topChainLabel : t('暂无')}
            </div>
            {topChain && (
              <div className={`mt-1 flex items-baseline gap-2 text-xs tabular-nums ${topChainCover ? 'text-white/85' : 'text-gray-500 dark:text-gray-400'}`}>
                <span className="font-semibold">{t('{0} 张', [formatNumber(topChain.images)])}</span>
                {chainShare > 0 && <span className="opacity-75">{chainShare}%</span>}
              </div>
            )}
          </div>
        </button>

        <button
          type="button"
          disabled={!topArtist}
          onClick={onOpenTopArtist}
          title={topArtist?.name}
          className={`fp-poster-card appearance-card appearance-group group relative flex min-h-[168px] min-w-0 flex-col justify-between overflow-hidden rounded-2xl border p-4 text-left disabled:cursor-default focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 md:min-h-[210px] ${
            topArtistCover
              ? 'border-transparent'
              : 'border-gray-200/80 bg-white dark:border-gray-800 dark:bg-gray-850'
          }`}
        >
          {topArtistCover ? (
            <>
              <div className="absolute inset-0">
                <SmartImage
                  src={topArtistCover}
                  alt={topArtist?.name || ''}
                  eager
                  thumbnailVariant="thumb-480"
                  className="h-full w-full object-cover"
                  containerClassName="h-full w-full"
                />
              </div>
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/45 via-black/20 to-black/85" />
            </>
          ) : (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 opacity-60"
              style={{ background: 'radial-gradient(circle at 85% 15%, color-mix(in srgb, #f43f5e 16%, transparent), transparent 65%)' }}
            />
          )}

          <div className="relative z-10 flex items-center justify-between gap-2">
            <span className={`inline-flex items-center gap-1.5 text-xs font-medium ${topArtistCover ? 'text-white/90' : 'text-gray-500 dark:text-gray-400'}`}>
              <Brush className="h-3.5 w-3.5" />
              {t('最常用画师')}
            </span>
            {topArtist && (
              <ArrowUpRight className={`h-4 w-4 transition-transform duration-200 group-hover:-translate-y-0.5 group-hover:translate-x-0.5 ${topArtistCover ? 'text-white/80' : 'text-gray-400'}`} />
            )}
          </div>

          <div className="relative z-10 mt-auto pt-8">
            <div className={`line-clamp-2 text-lg font-bold leading-snug ${topArtistCover ? 'text-white drop-shadow-xs' : 'text-gray-900 dark:text-white'}`}>
              {topArtist ? topArtist.name : t('暂无')}
            </div>
            {topArtist && (
              <div className={`mt-1 flex items-baseline gap-2 text-xs tabular-nums ${topArtistCover ? 'text-white/85' : 'text-gray-500 dark:text-gray-400'}`}>
                <span className="font-semibold">{t('{0} 张', [formatNumber(topArtist.images)])}</span>
                {artistShare > 0 && <span className="opacity-75">{artistShare}%</span>}
              </div>
            )}
          </div>
        </button>
      </div>
    </section>
  );
};
