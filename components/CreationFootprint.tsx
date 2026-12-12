import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Download, Footprints } from 'lucide-react';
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
import { useKeepAliveScrollRestore } from './useKeepAliveScrollRestore';
import { getLanguage, t, useLanguage } from '../services/i18n';
import { getUsageStats, type UsageRange, type UsageStats } from '../services/usageStats';
import { FootprintHeatmap, type HeatmapGranularity } from './footprint/FootprintHeatmap';
import { FootprintSpotlightCard } from './footprint/FootprintSpotlightCard';
import { FootprintRankingCard, type FootprintRankingItem } from './footprint/FootprintRankingCard';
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

const startOfDay = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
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

const useIsCompactViewport = () => {
  const [compact, setCompact] = useState(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(max-width: 1023px)').matches
      : false,
  );
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(max-width: 1023px)');
    const sync = () => setCompact(mq.matches);
    sync();
    mq.addEventListener?.('change', sync);
    return () => mq.removeEventListener?.('change', sync);
  }, []);
  return compact;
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
  const isCompactViewport = useIsCompactViewport();

  const [granularity, setGranularity] = useState<HeatmapGranularity>('year');
  const [selectedYear, setSelectedYear] = useState(() => String(new Date().getFullYear()));
  const [selectedMonth, setSelectedMonth] = useState(currentMonthKey);
  const [selectedWeekStart, setSelectedWeekStart] = useState(() => startOfWeek(new Date()));
  const [stats, setStats] = useState<UsageStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadToken, setReloadToken] = useState(0);
  const [pinnedDay, setPinnedDay] = useState<string | null>(null);
  const [hoveredDay, setHoveredDay] = useState<string | null>(null);
  const [mobileDayOverlay, setMobileDayOverlay] = useState<string | null>(null);

  const wasActiveRef = useRef(active);
  useEffect(() => {
    if (active && !wasActiveRef.current) setReloadToken(value => value + 1);
    wasActiveRef.current = active;
  }, [active]);

  useEffect(() => {
    setPinnedDay(null);
    setHoveredDay(null);
    setMobileDayOverlay(null);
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

  const handleTogglePinDay = useCallback((dayKey: string) => {
    if (isCompactViewport) {
      setMobileDayOverlay(dayKey);
      return;
    }
    setPinnedDay(current => (current === dayKey ? null : dayKey));
  }, [isCompactViewport]);

  const handleSelectHighlightDay = useCallback((dayKey: string) => {
    if (isCompactViewport) {
      setMobileDayOverlay(dayKey);
      return;
    }
    setPinnedDay(dayKey);
  }, [isCompactViewport]);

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

  const artistItems = useMemo<FootprintRankingItem[]>(() => (
    (stats?.artists || []).slice(0, 10).map(artist => ({
      id: artist.name,
      label: artist.name,
      images: artist.images,
      cover: stats?.covers?.artists[artist.name],
    }))
  ), [stats]);

  const chainItems = useMemo<FootprintRankingItem[]>(() => (
    (stats?.chains || []).slice(0, 10).map(chain => {
      const matched = chainById.get(chain.id);
      return {
        id: chain.id,
        label: chain.name || matched?.name || chain.id,
        images: chain.images,
        cover: stats?.covers?.chains[chain.id] || matched?.previewImage,
      };
    })
  ), [stats, chainById]);

  const highlights = useMemo(() => (stats?.highlights || []).slice(0, 6), [stats?.highlights]);
  const hasContent = Boolean(stats && stats.totals.images > 0);
  const spotlightDay = hoveredDay || pinnedDay;
  const showSpotlight = Boolean(spotlightDay || highlights.length > 0);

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
          <div className="mx-auto max-w-[1520px] space-y-4">
            {/* 第一层：全宽热力图 + 右侧实时联动画框（扫过日期即时出图，零白洞） */}
            <div className={showSpotlight ? 'footprint-stage-grid' : 'grid grid-cols-1'}>
              <FootprintHeatmap
                granularity={granularity}
                activeYear={selectedYear}
                selectedMonth={selectedMonth}
                weekStart={selectedWeekStart}
                totals={stats.totals}
                daily={stats.daily}
                dailyCovers={stats.dailyCovers || {}}
                dailyFavorites={stats.dailyFavorites || {}}
                pinnedDay={pinnedDay}
                hoveredDay={hoveredDay}
                onHoverDay={setHoveredDay}
                onTogglePinDay={handleTogglePinDay}
                onSelectMonth={handleSelectMonth}
              />

              {showSpotlight && (
                <FootprintSpotlightCard
                  activeDay={spotlightDay}
                  isPinned={Boolean(pinnedDay && spotlightDay === pinnedDay)}
                  dayCount={spotlightDay ? (dailyCounts.get(spotlightDay) || 0) : 0}
                  dayFavorites={spotlightDay ? (stats.dailyFavorites?.[spotlightDay] || 0) : 0}
                  dayCover={spotlightDay ? stats.dailyCovers?.[spotlightDay] : undefined}
                  highlights={highlights}
                  reloadToken={reloadToken}
                  onSelectHighlightDay={handleSelectHighlightDay}
                  onClearPin={() => setPinnedDay(null)}
                  onOpenDayHistory={handleOpenDayHistory}
                />
              )}
            </div>

            {/* 第二层：左右并排 常用画师 / 常用风格串 Top 10 图文占比榜 */}
            {(artistItems.length > 0 || chainItems.length > 0) && (
              <div className="footprint-rankings-grid">
                <FootprintRankingCard
                  title={t('常用画师')}
                  totalUnique={stats.uniqueArtists}
                  totalUnit={t('位')}
                  totalImages={stats.totals.images}
                  items={artistItems}
                  onSelect={item => onOpenHistory({ search: `artist:${item.label}`, sort: 'newest' })}
                />
                <FootprintRankingCard
                  title={t('常用风格串')}
                  totalUnique={stats.uniqueChains}
                  totalUnit={t('套')}
                  totalImages={stats.totals.images}
                  items={chainItems}
                  onSelect={item => onOpenHistory({ search: item.label, sort: 'newest' })}
                />
              </div>
            )}
          </div>
        )}
      </div>

      {/* 手机/窄屏点击日期时弹出全站共用的全屏当日详情覆盖层 */}
      {isCompactViewport && (
        <FootprintDayPanel
          dayKey={mobileDayOverlay}
          dayCount={mobileDayOverlay ? (dailyCounts.get(mobileDayOverlay) || 0) : 0}
          dayFavorites={mobileDayOverlay ? (stats?.dailyFavorites?.[mobileDayOverlay] || 0) : 0}
          dayCover={mobileDayOverlay ? stats?.dailyCovers?.[mobileDayOverlay] : undefined}
          reloadToken={reloadToken}
          onClose={() => setMobileDayOverlay(null)}
          onOpenDayHistory={handleOpenDayHistory}
        />
      )}
    </div>
  );
};
