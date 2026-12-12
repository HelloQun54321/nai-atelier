import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Download, Footprints, Heart } from 'lucide-react';
import {
  BackButton,
  EmptyState,
  PageSpinner,
  SegmentedControl,
  ToolbarButton,
  ToolbarSelect,
  WorkspaceChrome,
  WorkspaceToolbar,
} from './DesignSystem';
import { SmartImage } from './SmartImage';
import { useKeepAliveScrollRestore } from './useKeepAliveScrollRestore';
import { getLanguage, t, useLanguage } from '../services/i18n';
import { getUsageStats, type UsageRange, type UsageStats } from '../services/usageStats';
import { FootprintHeatmap, type HeatmapGranularity } from './footprint/FootprintHeatmap';
import { FootprintDayPanel } from './footprint/FootprintDayPanel';
import type { PromptChain } from '../types';
import type { HistoryBrowseQuery } from '../services/historyBrowse';
import './footprint/creationFootprint.css';

interface CreationFootprintProps {
  active?: boolean;
  chains: PromptChain[];
  onBack: () => void;
  onOpenHistory: (query?: HistoryBrowseQuery) => void;
}

const GRANULARITY_OPTIONS: { value: HeatmapGranularity; label: string }[] = [
  { value: 'week', label: '周' },
  { value: 'month', label: '月' },
  { value: 'year', label: '年' },
];

const formatNumber = (value: number) => value.toLocaleString(getLanguage());

const startOfDay = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
const dayKeyFromTimestamp = (timestamp: number) => {
  const date = new Date(timestamp);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
};
const formatShortDate = (timestamp: number) =>
  new Intl.DateTimeFormat(getLanguage(), { month: 'short', day: 'numeric' }).format(new Date(timestamp));

const startOfWeek = (date: Date) => {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d.getTime();
};
const endOfWeek = (weekStart: number) => {
  const d = new Date(weekStart);
  d.setDate(d.getDate() + 7);
  return d.getTime() - 1;
};
const weekLabel = (weekStart: number, offset: number) => {
  const start = new Date(weekStart);
  const end = new Date(endOfWeek(weekStart));
  const span = `${start.getMonth() + 1}/${start.getDate()} - ${end.getMonth() + 1}/${end.getDate()}`;
  if (offset === 0) return `${t('本周')} (${span})`;
  if (offset === 1) return `${t('上周')} (${span})`;
  return span;
};
const currentMonthKey = () => {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
};
const formatYearMonth = (value: string) => {
  const [year, month] = value.split('-').map(Number);
  return new Intl.DateTimeFormat(getLanguage(), { year: 'numeric', month: 'long' }).format(new Date(year, month - 1, 1));
};
const csvCell = (value: unknown) => {
  const text = String(value ?? '');
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
};

export const CreationFootprint: React.FC<CreationFootprintProps> = ({
  active = true,
  chains,
  onBack,
  onOpenHistory,
}) => {
  const language = useLanguage();
  const scrollRef = useRef<HTMLDivElement>(null);
  const onScrollRestore = useKeepAliveScrollRestore(scrollRef, 'footprint');

  const [granularity, setGranularity] = useState<HeatmapGranularity>('year');
  const [selectedYear, setSelectedYear] = useState(() => String(new Date().getFullYear()));
  const [selectedMonth, setSelectedMonth] = useState(currentMonthKey);
  const [selectedWeekStart, setSelectedWeekStart] = useState(() => startOfWeek(new Date()));
  const [stats, setStats] = useState<UsageStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadToken, setReloadToken] = useState(0);
  const [selectedDay, setSelectedDay] = useState<string | null>(null);

  const wasActiveRef = useRef(active);
  useEffect(() => {
    if (active && !wasActiveRef.current) setReloadToken(value => value + 1);
    wasActiveRef.current = active;
  }, [active]);

  useEffect(() => {
    setSelectedDay(null);
  }, [granularity, selectedYear, selectedMonth, selectedWeekStart]);

  const weekOptions = useMemo(() => {
    const base = startOfWeek(new Date());
    const oldest = stats?.totals.firstAt ? startOfWeek(new Date(stats.totals.firstAt)) : base;
    const list: { value: number; label: string }[] = [];
    for (let offset = 0; offset < 52; offset++) {
      const start = startOfDay(new Date(base - offset * 7 * 86400000));
      if (offset > 3 && start < oldest) break;
      list.push({ value: start, label: weekLabel(start, offset) });
    }
    return list;
  }, [stats?.totals.firstAt, language]);

  const monthOptions = useMemo(() => {
    const now = new Date();
    const first = stats?.totals.firstAt ? new Date(stats.totals.firstAt) : now;
    const earliest = new Date(first.getFullYear(), first.getMonth(), 1);
    const list: { value: string; label: string }[] = [];
    for (let cursor = new Date(now.getFullYear(), now.getMonth(), 1); cursor >= earliest && list.length < 36; cursor.setMonth(cursor.getMonth() - 1)) {
      const value = `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, '0')}`;
      list.push({ value, label: formatYearMonth(value) });
    }
    if (!list.some(item => item.value === selectedMonth)) {
      list.unshift({ value: selectedMonth, label: formatYearMonth(selectedMonth) });
    }
    return list;
  }, [stats?.totals.firstAt, selectedMonth, language]);

  const yearOptions = useMemo(() => {
    const nowYear = new Date().getFullYear();
    const firstYear = stats?.totals.firstAt ? new Date(stats.totals.firstAt).getFullYear() : nowYear;
    const startYear = Math.min(nowYear, Math.max(2020, firstYear));
    const list: string[] = [];
    for (let y = nowYear; y >= startYear; y--) list.push(String(y));
    if (!list.includes(selectedYear)) list.push(selectedYear);
    return list;
  }, [stats?.totals.firstAt, selectedYear]);

  const activeRequest = useMemo<{
    range: UsageRange;
    month?: string;
    year?: string;
    bounds?: { start: number; end: number };
    periodLabel: string;
  }>(() => {
    if (granularity === 'week') {
      const bounds = { start: selectedWeekStart, end: endOfWeek(selectedWeekStart) };
      const matched = weekOptions.find(item => item.value === selectedWeekStart);
      return {
        range: '7',
        bounds,
        periodLabel: matched ? matched.label : weekLabel(selectedWeekStart, -1),
      };
    }
    if (granularity === 'month') {
      return {
        range: 'month',
        month: selectedMonth,
        periodLabel: formatYearMonth(selectedMonth),
      };
    }
    return {
      range: '365',
      year: selectedYear,
      periodLabel: selectedYear,
    };
  }, [granularity, selectedWeekStart, selectedMonth, selectedYear, weekOptions]);

  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    setLoading(true);
    setError('');
    getUsageStats(
      activeRequest.range,
      controller.signal,
      activeRequest.month,
      activeRequest.year,
      activeRequest.bounds,
    )
      .then(data => {
        if (!controller.signal.aborted) setStats(data);
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(t('统计加载失败'));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [active, activeRequest, reloadToken]);

  const chainById = useMemo(() => new Map(chains.map(item => [item.id, item])), [chains]);
  const dailyCounts = useMemo(() => new Map((stats?.daily || []).map(point => [point.date, point.images])), [stats?.daily]);

  const handleOpenDayHistory = useCallback((dayKey: string) => {
    const [year, month, day] = dayKey.split('-').map(Number);
    const from = new Date(year, month - 1, day).getTime();
    const to = new Date(year, month - 1, day + 1).getTime() - 1;
    onOpenHistory({ from, to, sort: 'newest' });
  }, [onOpenHistory]);

  const handleSelectDay = useCallback((dayKey: string) => {
    setSelectedDay(current => (current === dayKey ? null : dayKey));
  }, []);

  const handleSelectMonth = useCallback((monthKey: string) => {
    setSelectedMonth(monthKey);
    setGranularity('month');
  }, []);

  const exportCsv = useCallback(() => {
    if (!stats) return;
    const rows: unknown[][] = [
      [t('周期'), activeRequest.periodLabel],
      [t('作品总数'), stats.totals.images],
      [t('活跃天数'), stats.totals.activeDays],
      [t('连续天数'), stats.totals.currentStreak],
      [t('收藏作品'), stats.totals.favoriteImages],
      [],
      [t('日期'), t('作品数')],
      ...stats.daily.map(point => [point.date, point.images]),
      [],
      [t('常用画师'), t('作品数')],
      ...stats.artists.map(row => [row.name, row.images]),
      [],
      [t('常用风格串'), t('作品数')],
      ...stats.chains.map(row => [row.name || chainById.get(row.id)?.name || row.id, row.images]),
    ];
    const csv = '\ufeff' + rows.map(line => line.map(csvCell).join(',')).join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `atelier-footprint-${granularity}-${activeRequest.periodLabel.replace(/[^\w\u4e00-\u9fa5-]+/g, '-')}.csv`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }, [stats, activeRequest.periodLabel, chainById, granularity]);

  const highlights = useMemo(() => (stats?.highlights || []).slice(0, 8), [stats?.highlights]);
  const topArtists = useMemo(() => (stats?.artists || []).slice(0, 6), [stats?.artists]);
  const topChains = useMemo(() => (stats?.chains || []).slice(0, 6), [stats?.chains]);
  const hasContent = Boolean(stats && stats.totals.images > 0);

  return (
    <div className="workspace-canvas flex h-full flex-1 flex-col overflow-hidden bg-gray-50 dark:bg-gray-900">
      <WorkspaceChrome>
        <WorkspaceToolbar scrollable>
          <div className="flex items-center gap-2">
            <BackButton onClick={onBack} label="返回历史" />
            <SegmentedControl
              value={granularity}
              onChange={setGranularity}
              mode="buttons"
              ariaLabel={t('统计周期')}
              options={GRANULARITY_OPTIONS.map(option => ({ value: option.value, label: t(option.label) }))}
            />
            {granularity === 'year' && (
              <ToolbarSelect
                label="选择年份"
                value={selectedYear}
                onChange={event => setSelectedYear(event.target.value)}
                containerClassName="min-w-[88px]"
              >
                {yearOptions.map(year => <option key={year} value={year}>{year}</option>)}
              </ToolbarSelect>
            )}
            {granularity === 'month' && (
              <ToolbarSelect
                label="选择月份"
                value={selectedMonth}
                onChange={event => setSelectedMonth(event.target.value)}
                containerClassName="min-w-[132px]"
              >
                {monthOptions.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}
              </ToolbarSelect>
            )}
            {granularity === 'week' && (
              <ToolbarSelect
                label="选择周次"
                value={String(selectedWeekStart)}
                onChange={event => setSelectedWeekStart(Number(event.target.value))}
                containerClassName="min-w-[160px]"
              >
                {weekOptions.map(item => <option key={item.value} value={String(item.value)}>{item.label}</option>)}
              </ToolbarSelect>
            )}
          </div>

          <div className="ml-auto flex items-center gap-2">
            <ToolbarButton
              onClick={exportCsv}
              disabled={!stats}
              aria-label={t('导出 CSV')}
              title={t('导出 CSV')}
            >
              <Download />
              <span className="hidden sm:inline">CSV</span>
            </ToolbarButton>
          </div>
        </WorkspaceToolbar>
      </WorkspaceChrome>

      <div className={`aitag-split grid min-h-0 flex-1 ${selectedDay ? 'lg:grid-cols-[minmax(0,1fr)_460px]' : 'grid-cols-1'}`}>
        <div
          ref={scrollRef}
          onScroll={onScrollRestore}
          className="workspace-scroll-viewport footprint-canvas min-h-0 flex-1 overflow-y-auto p-3 pb-20 md:p-5"
        >
          {loading && !stats ? (
            <PageSpinner />
          ) : error && !stats ? (
            <div role="alert" className="mx-auto flex max-w-md flex-col items-center gap-3 py-20 text-center text-sm text-gray-500">
              <span>{error}</span>
              <ToolbarButton onClick={() => setReloadToken(value => value + 1)}>{t('重试')}</ToolbarButton>
            </div>
          ) : !hasContent || !stats ? (
            <div className="py-16">
              <EmptyState icon={<Footprints />} title={t('暂无创作记录')} />
            </div>
          ) : (
            <div className="mx-auto max-w-[1520px] space-y-5">
              {/* 1. 紧贴顶栏的创作热力图 */}
              <FootprintHeatmap
                granularity={granularity}
                activeYear={selectedYear}
                selectedMonth={selectedMonth}
                weekStart={selectedWeekStart}
                totals={stats.totals}
                daily={stats.daily}
                dailyCovers={stats.dailyCovers || {}}
                dailyFavorites={stats.dailyFavorites || {}}
                selectedDay={selectedDay}
                onSelectDay={handleSelectDay}
                onSelectMonth={handleSelectMonth}
              />

              {/* 2. 阶段精选（单行回顾，点击定位到当天作品） */}
              {highlights.length > 0 && (
                <section aria-label={t('精选')}>
                  <h2 className="mb-2.5 text-xs font-semibold text-gray-500 dark:text-gray-400">{t('精选')}</h2>
                  <div className="footprint-highlights-grid">
                    {highlights.map(item => {
                      const dateKey = dayKeyFromTimestamp(item.createdAt);
                      const activeItem = selectedDay === dateKey;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => setSelectedDay(dateKey)}
                          aria-label={`${formatShortDate(item.createdAt)}${item.chainName ? ` · ${item.chainName}` : ''}`}
                          className={`media-card footprint-card group relative aspect-[3/4] overflow-hidden rounded-2xl border border-gray-200/80 bg-gray-100 text-left outline-none transition hover:-translate-y-0.5 focus-visible:ring-2 focus-visible:ring-indigo-500 dark:border-gray-800 dark:bg-gray-800 ${
                            activeItem ? 'ring-2 ring-indigo-500 ring-offset-1 dark:ring-offset-gray-900' : ''
                          }`}
                        >
                          <SmartImage
                            src={item.imageUrl}
                            alt={item.chainName || formatShortDate(item.createdAt)}
                            className="h-full w-full object-cover"
                          />
                          <span className="footprint-card-scrim" aria-hidden="true" />
                          {item.isFavorite && (
                            <span className="absolute right-2 top-2 flex h-6 w-6 items-center justify-center rounded-full bg-black/45 text-rose-500">
                              <Heart className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                            </span>
                          )}
                          <span className="absolute inset-x-2.5 bottom-2 truncate text-micro font-semibold text-white/95 drop-shadow-xs">
                            {formatShortDate(item.createdAt)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* 3. 常用画师 */}
              {topArtists.length > 0 && (
                <section aria-label={t('常用画师')}>
                  <h2 className="mb-2.5 text-xs font-semibold text-gray-500 dark:text-gray-400">{t('常用画师')}</h2>
                  <div className="footprint-entity-grid">
                    {topArtists.map(artist => {
                      const cover = stats.covers?.artists[artist.name];
                      return (
                        <button
                          key={artist.name}
                          type="button"
                          onClick={() => onOpenHistory({ search: `artist:${artist.name}`, sort: 'newest' })}
                          className="media-card footprint-card group relative aspect-[4/5] overflow-hidden rounded-2xl border border-gray-200/80 bg-gray-100 text-left outline-none transition hover:-translate-y-0.5 focus-visible:ring-2 focus-visible:ring-indigo-500 dark:border-gray-800 dark:bg-gray-800"
                        >
                          {cover ? (
                            <SmartImage src={cover} alt={artist.name} className="h-full w-full object-cover" />
                          ) : (
                            <div className="footprint-monogram flex h-full w-full items-center justify-center text-3xl font-black uppercase">
                              {artist.name.slice(0, 1)}
                            </div>
                          )}
                          <span className="footprint-card-scrim footprint-card-scrim--strong" aria-hidden="true" />
                          <div className="absolute inset-x-2.5 bottom-2.5 min-w-0 text-white">
                            <div className="truncate text-sm font-bold leading-snug drop-shadow-xs">{artist.name}</div>
                            <div className="text-micro font-medium tabular-nums text-white/85">
                              {t('{0} 张', [formatNumber(artist.images)])}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* 4. 常用风格串 */}
              {topChains.length > 0 && (
                <section aria-label={t('常用风格串')}>
                  <h2 className="mb-2.5 text-xs font-semibold text-gray-500 dark:text-gray-400">{t('常用风格串')}</h2>
                  <div className="footprint-entity-grid">
                    {topChains.map(chain => {
                      const matched = chainById.get(chain.id);
                      const label = chain.name || matched?.name || chain.id;
                      const cover = stats.covers?.chains[chain.id] || matched?.previewImage;
                      return (
                        <button
                          key={chain.id}
                          type="button"
                          onClick={() => onOpenHistory({ search: label, sort: 'newest' })}
                          className="media-card footprint-card group relative aspect-[4/5] overflow-hidden rounded-2xl border border-gray-200/80 bg-gray-100 text-left outline-none transition hover:-translate-y-0.5 focus-visible:ring-2 focus-visible:ring-indigo-500 dark:border-gray-800 dark:bg-gray-800"
                        >
                          {cover ? (
                            <SmartImage src={cover} alt={label} className="h-full w-full object-cover" />
                          ) : (
                            <div className="footprint-monogram flex h-full w-full items-center justify-center text-3xl font-black uppercase">
                              {label.slice(0, 1)}
                            </div>
                          )}
                          <span className="footprint-card-scrim footprint-card-scrim--strong" aria-hidden="true" />
                          <div className="absolute inset-x-2.5 bottom-2.5 min-w-0 text-white">
                            <div className="truncate text-sm font-bold leading-snug drop-shadow-xs">{label}</div>
                            <div className="text-micro font-medium tabular-nums text-white/85">
                              {t('{0} 张', [formatNumber(chain.images)])}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </section>
              )}
            </div>
          )}
        </div>

        <FootprintDayPanel
          dayKey={selectedDay}
          dayCount={selectedDay ? (dailyCounts.get(selectedDay) || 0) : 0}
          dayFavorites={selectedDay ? (stats?.dailyFavorites?.[selectedDay] || 0) : 0}
          dayCover={selectedDay ? stats?.dailyCovers?.[selectedDay] : undefined}
          reloadToken={reloadToken}
          onClose={() => setSelectedDay(null)}
          onOpenDayHistory={handleOpenDayHistory}
        />
      </div>
    </div>
  );
};
