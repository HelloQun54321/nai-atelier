import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowUpRight, CalendarDays, Clock, Heart, Sparkles, X } from 'lucide-react';
import { SegmentedControl } from '../DesignSystem';
import { SmartImage } from '../SmartImage';
import { getLanguage, t, useLanguage } from '../../services/i18n';
import { getUsageDayPreview, type UsageDailyPoint, type UsageDayPreview, type UsageRhythm } from '../../services/usageStats';
import { buildHeatScale, summarizeRhythm } from '../../services/footprintInsights';

export type HeatmapGranularity = 'week' | 'month' | 'year';

interface LivingHeatmapStudioProps {
  granularity: HeatmapGranularity;
  periodTitle: string;
  activeYear: string;
  selectedYear: string;
  selectedMonth: string;
  weekStart: number;
  daily: UsageDailyPoint[];
  dailyCovers: Record<string, string>;
  dailyFavorites: Record<string, number>;
  rhythm?: UsageRhythm;
  reloadToken: number;
  onOpenDayHistory: (dayKey: string) => void;
  onSelectMonth: (monthKey: string) => void;
  periodPicker?: React.ReactNode;
}

const dayKey = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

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
const formatMonthShort = (date: Date) => new Intl.DateTimeFormat(getLanguage(), { month: 'short' }).format(date);
const formatFullDate = (key: string) =>
  new Intl.DateTimeFormat(getLanguage(), { month: 'short', day: 'numeric', weekday: 'short' }).format(dayKeyToDate(key));
const formatShortDay = (key: string) =>
  new Intl.DateTimeFormat(getLanguage(), { month: 'short', day: 'numeric' }).format(dayKeyToDate(key));

const WEEKDAY_SHORT = ['一', '二', '三', '四', '五', '六', '日'];
const WEEKDAY_NAMES = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];

interface HeatmapCell {
  key: string;
  monthKey: string;
  count: number;
  favorites: number;
  cover?: string;
  today: boolean;
  future: boolean;
}

export const LivingHeatmapStudio: React.FC<LivingHeatmapStudioProps> = ({
  granularity,
  periodTitle,
  activeYear,
  selectedYear,
  selectedMonth,
  weekStart,
  daily,
  dailyCovers,
  dailyFavorites,
  rhythm,
  reloadToken,
  onOpenDayHistory,
  onSelectMonth,
  periodPicker,
}) => {
  const language = useLanguage();
  const [viewMode, setViewMode] = useState<'calendar' | 'rhythm'>('calendar');
  const [yearWindow, setYearWindow] = useState<'calendar' | 'rolling'>('calendar');
  const [hoveredMonth, setHoveredMonth] = useState<string | null>(null);
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [hoveredCell, setHoveredCell] = useState<{
    key: string;
    count: number;
    favorites: number;
    cover?: string;
    left: number;
    top: number;
    placeBelow: boolean;
  } | null>(null);
  const [hoveredRhythm, setHoveredRhythm] = useState<{ day: number; hour: number; count: number } | null>(null);

  // 每日快览缓存：划过或重选同一天 0 重复请求。
  const previewCacheRef = useRef<Map<string, UsageDayPreview>>(new Map());
  const [previewMap, setPreviewMap] = useState<Record<string, UsageDayPreview>>({});
  const [loadingDay, setLoadingDay] = useState<string | null>(null);
  const hoverTimerRef = useRef<number | null>(null);
  const fetchAbortRef = useRef<AbortController | null>(null);
  const stageRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    previewCacheRef.current.clear();
    setPreviewMap({});
  }, [reloadToken]);

  useEffect(() => {
    setSelectedDay(null);
    setHoveredCell(null);
    setHoveredMonth(null);
  }, [granularity, activeYear, selectedMonth, weekStart, yearWindow]);

  useEffect(() => () => {
    if (hoverTimerRef.current !== null) window.clearTimeout(hoverTimerRef.current);
    fetchAbortRef.current?.abort();
  }, []);

  const loadDayPreview = useCallback((key: string, limit = 8) => {
    if (!key) return;
    const cached = previewCacheRef.current.get(key);
    if (cached && cached.items.length >= Math.min(limit, cached.total)) {
      setPreviewMap(prev => (prev[key] ? prev : { ...prev, [key]: cached }));
      return;
    }
    fetchAbortRef.current?.abort();
    const controller = new AbortController();
    fetchAbortRef.current = controller;
    setLoadingDay(key);
    const { from, to } = dayBounds(key);
    void getUsageDayPreview(from, to, limit, controller.signal)
      .then(data => {
        if (controller.signal.aborted) return;
        previewCacheRef.current.set(key, data);
        setPreviewMap(prev => ({ ...prev, [key]: data }));
      })
      .catch(() => { /* 预览接口失败时保留每日封面底图与计数，不打断浏览 */ })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoadingDay(current => (current === key ? null : current));
        }
      });
  }, []);

  const dailyCounts = useMemo(() => new Map(daily.map(point => [point.date, point.images])), [daily]);
  const today = useMemo(() => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return d;
  }, [reloadToken]);
  const todayKey = useMemo(() => dayKey(today), [today]);

  // 1) 周视图（7 天故事胶片） & 月视图（带图日历墙）数据
  const compactDays = useMemo(() => {
    if (granularity === 'week') {
      return Array.from({ length: 7 }, (_, index) => {
        const date = new Date(weekStart);
        date.setDate(date.getDate() + index);
        const key = dayKey(date);
        return {
          key,
          monthKey: key.slice(0, 7),
          dayOfMonth: date.getDate(),
          weekdayIndex: index,
          count: dailyCounts.get(key) || 0,
          favorites: dailyFavorites[key] || 0,
          cover: dailyCovers[key],
          today: key === todayKey,
          future: date > today,
        };
      });
    }
    if (granularity === 'month') {
      const [year, month] = selectedMonth.split('-').map(Number);
      const totalDays = new Date(year, month, 0).getDate();
      return Array.from({ length: totalDays }, (_, index) => {
        const date = new Date(year, month - 1, index + 1);
        const key = dayKey(date);
        return {
          key,
          monthKey: selectedMonth,
          dayOfMonth: index + 1,
          weekdayIndex: (date.getDay() + 6) % 7,
          count: dailyCounts.get(key) || 0,
          favorites: dailyFavorites[key] || 0,
          cover: dailyCovers[key],
          today: key === todayKey,
          future: date > today,
        };
      });
    }
    return [];
  }, [granularity, weekStart, selectedMonth, dailyCounts, dailyFavorites, dailyCovers, todayKey, today]);

  const monthLeadingBlanks = useMemo(() => {
    if (granularity !== 'month' || !compactDays.length) return 0;
    return compactDays[0].weekdayIndex;
  }, [granularity, compactDays]);

  // 2) 年视图（自然年 / 近 12 月滚动窗）53 周热力矩阵 + 对齐月度趋势轨
  const yearHeatmap = useMemo(() => {
    if (granularity !== 'year') {
      return {
        weeks: [] as HeatmapCell[][],
        months: [] as { monthKey: string; label: string; startWeek: number; span: number; total: number; cover?: string }[],
        startKey: '',
        endKey: '',
        peakDay: null as { key: string; count: number } | null,
      };
    }

    const useRolling = yearWindow === 'rolling' && (!selectedYear || selectedYear === String(today.getFullYear()));
    const end = useRolling ? new Date(today) : new Date(Number(activeYear), 11, 31);
    const start = useRolling
      ? new Date(today.getFullYear(), today.getMonth(), today.getDate() - 364)
      : new Date(Number(activeYear), 0, 1);

    // 周一作为每周第一行（与作息节律和月历对齐）
    const gridStart = new Date(start);
    gridStart.setDate(gridStart.getDate() - ((gridStart.getDay() + 6) % 7));

    const weeks: HeatmapCell[][] = [];
    let week: HeatmapCell[] = [];
    let peakDay: { key: string; count: number } | null = null;
    const monthTotals = new Map<string, number>();
    const monthBestCover = new Map<string, { count: number; cover: string }>();

    for (let cursor = new Date(gridStart); cursor <= end; cursor.setDate(cursor.getDate() + 1)) {
      const date = new Date(cursor);
      const key = dayKey(date);
      const mk = key.slice(0, 7);
      const hidden = date < start || date > today;
      const count = hidden ? 0 : (dailyCounts.get(key) || 0);
      const cover = hidden ? undefined : dailyCovers[key];
      if (!hidden) {
        monthTotals.set(mk, (monthTotals.get(mk) || 0) + count);
        if (count > 0 && (!peakDay || count > peakDay.count)) {
          peakDay = { key, count };
        }
        if (cover) {
          const prev = monthBestCover.get(mk);
          if (!prev || count >= prev.count) monthBestCover.set(mk, { count, cover });
        }
      }
      week.push({
        key,
        monthKey: mk,
        count,
        favorites: hidden ? 0 : (dailyFavorites[key] || 0),
        cover,
        today: key === todayKey,
        future: hidden,
      });
      if (week.length === 7) {
        weeks.push(week);
        week = [];
      }
    }
    if (week.length) {
      while (week.length < 7) {
        week.push({ key: '', monthKey: '', count: 0, favorites: 0, today: false, future: true });
      }
      weeks.push(week);
    }

    // 严格按周列归属划分月度趋势段，确保上方柱轨与下方格子一毫米不差地对齐。
    const rawMonths: { monthKey: string; label: string; startWeek: number; endWeek: number; total: number; cover?: string }[] = [];
    weeks.forEach((days, weekIndex) => {
      const visible = days.filter(day => day.key && !day.future);
      if (!visible.length) return;
      // 取本周中占比最多的月份（或第一个有效日）作为本列月份归属
      const anchor = visible[Math.floor(visible.length / 2)] || visible[0];
      const mk = anchor.monthKey;
      const last = rawMonths[rawMonths.length - 1];
      if (last && last.monthKey === mk) {
        last.endWeek = weekIndex;
      } else {
        const [y, m] = mk.split('-').map(Number);
        rawMonths.push({
          monthKey: mk,
          label: formatMonthShort(new Date(y, m - 1, 1)),
          startWeek: weekIndex,
          endWeek: weekIndex,
          total: monthTotals.get(mk) || 0,
          cover: monthBestCover.get(mk)?.cover,
        });
      }
    });

    const months = rawMonths.map(item => ({
      monthKey: item.monthKey,
      label: item.label,
      startWeek: item.startWeek,
      span: Math.max(1, item.endWeek - item.startWeek + 1),
      total: item.total,
      cover: item.cover,
    }));

    return {
      weeks,
      months,
      startKey: dayKey(start),
      endKey: dayKey(end),
      peakDay,
    };
  }, [granularity, yearWindow, selectedYear, activeYear, dailyCounts, dailyCovers, dailyFavorites, today, todayKey, language]);

  // 手机 12 个月视觉概览卡片数据
  const mobileYearMonths = useMemo(() => {
    const yearPrefix = `${activeYear}-`;
    return Array.from({ length: 12 }, (_, index) => {
      const mk = `${yearPrefix}${String(index + 1).padStart(2, '0')}`;
      let total = 0;
      let bestCount = -1;
      let cover: string | undefined;
      dailyCounts.forEach((count, key) => {
        if (!key.startsWith(mk)) return;
        total += count;
        if (dailyCovers[key] && count >= bestCount) {
          bestCount = count;
          cover = dailyCovers[key];
        }
      });
      return {
        monthKey: mk,
        month: index + 1,
        label: formatMonthShort(new Date(Number(activeYear), index, 1)),
        total,
        cover,
      };
    });
  }, [activeYear, dailyCounts, dailyCovers, language]);

  // 动态分位色阶（自动适应当前视图的所有日产量分布）
  const activeCounts = useMemo(() => {
    if (granularity === 'year') {
      return yearHeatmap.weeks.flatMap(week => week.filter(day => !day.future).map(day => day.count));
    }
    return compactDays.filter(day => !day.future).map(day => day.count);
  }, [granularity, yearHeatmap.weeks, compactDays]);

  const heatScale = useMemo(() => buildHeatScale(activeCounts), [activeCounts]);
  const mobileMonthScale = useMemo(() => buildHeatScale(mobileYearMonths.map(item => item.total)), [mobileYearMonths]);
  const maxMonthTotal = useMemo(() => Math.max(1, ...yearHeatmap.months.map(m => m.total)), [yearHeatmap.months]);
  const maxCompactCount = useMemo(() => Math.max(1, ...compactDays.map(d => d.count)), [compactDays]);

  // 7×24 作息节律数据
  const rhythmSummary = useMemo(() => summarizeRhythm(rhythm), [rhythm]);
  const rhythmScale = useMemo(
    () => buildHeatScale(rhythm?.weekdayHours || []),
    [rhythm],
  );
  const maxHourlyTotal = useMemo(
    () => Math.max(1, ...(rhythmSummary?.hourlyTotals || [0])),
    [rhythmSummary],
  );

  // 悬停格子定位与防抖拉取当日快览
  const handleCellEnter = useCallback((event: React.MouseEvent<HTMLButtonElement>, cell: { key: string; count: number; favorites: number; cover?: string; future: boolean }) => {
    if (cell.future || !cell.key) return;
    const stage = stageRef.current;
    if (!stage) return;
    const stageRect = stage.getBoundingClientRect();
    const cellRect = event.currentTarget.getBoundingClientRect();
    const rawLeft = cellRect.left - stageRect.left + cellRect.width / 2;
    const clampedLeft = Math.max(118, Math.min(stageRect.width - 118, rawLeft));
    const topFromStage = cellRect.top - stageRect.top;
    const placeBelow = topFromStage < 138;
    setHoveredCell({
      key: cell.key,
      count: cell.count,
      favorites: cell.favorites,
      cover: cell.cover,
      left: clampedLeft,
      top: placeBelow ? cellRect.bottom - stageRect.top + 10 : topFromStage - 10,
      placeBelow,
    });
    if (hoverTimerRef.current !== null) window.clearTimeout(hoverTimerRef.current);
    if (cell.count > 0) {
      hoverTimerRef.current = window.setTimeout(() => {
        loadDayPreview(cell.key, 6);
      }, 90);
    }
  }, [loadDayPreview]);

  const handleCellLeave = useCallback(() => {
    if (hoverTimerRef.current !== null) {
      window.clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = null;
    }
    setHoveredCell(null);
  }, []);

  const handleSelectDay = useCallback((key: string, count: number) => {
    if (!key) return;
    if (count <= 0) {
      onOpenDayHistory(key);
      return;
    }
    setSelectedDay(current => {
      const next = current === key ? null : key;
      if (next) loadDayPreview(next, 8);
      return next;
    });
  }, [loadDayPreview, onOpenDayHistory]);

  const selectedDayCount = selectedDay ? (dailyCounts.get(selectedDay) || 0) : 0;
  const selectedDayPreview = selectedDay ? previewMap[selectedDay] : undefined;
  const hoveredPreview = hoveredCell ? previewMap[hoveredCell.key] : undefined;

  const canUseRolling = granularity === 'year' && (!selectedYear || selectedYear === String(today.getFullYear()));
  const subtitle = viewMode === 'rhythm' && rhythmSummary
    ? t('{0} · 高峰 {1} {2}:00（{3} 张）', [
      t(rhythmSummary.archetypeKey),
      t(WEEKDAY_NAMES[rhythmSummary.peakWeekday] || '周一'),
      String(rhythmSummary.peakHour).padStart(2, '0'),
      formatNumber(rhythmSummary.peakCount),
    ])
    : granularity === 'year' && yearHeatmap.peakDay
      ? t('单日峰值 {0} 张（{1}）· 单击格子可就地展开当日画卷', [
        formatNumber(yearHeatmap.peakDay.count),
        formatShortDay(yearHeatmap.peakDay.key),
      ])
      : t('单击任意活跃日期可就地预览当日画卷，双击直达历史');

  return (
    <section
      aria-label={t('创作活动热力图')}
      className="appearance-card appearance-group relative min-w-0 rounded-2xl border border-gray-200/80 bg-white p-4 md:p-5 dark:border-gray-800 dark:bg-gray-850"
    >
      {/* 顶栏：标题 + 一句真洞察 + 模式与视图控制 */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base font-bold tracking-tight text-gray-900 dark:text-white">{periodTitle}</h2>
            {periodPicker && <div className="md:hidden">{periodPicker}</div>}
          </div>
          <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">{subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canUseRolling && viewMode === 'calendar' && (
            <div className="hidden items-center rounded-lg bg-gray-100/90 p-0.5 text-xs font-medium dark:bg-gray-800/80 md:inline-flex">
              <button
                type="button"
                onClick={() => setYearWindow('calendar')}
                className={`rounded-md px-2.5 py-1 transition-colors ${yearWindow === 'calendar' ? 'bg-white text-gray-900 shadow-xs dark:bg-gray-700 dark:text-white' : 'text-gray-500 hover:text-gray-800 dark:text-gray-400 dark:hover:text-gray-200'}`}
              >
                {t('自然年')}
              </button>
              <button
                type="button"
                onClick={() => setYearWindow('rolling')}
                className={`rounded-md px-2.5 py-1 transition-colors ${yearWindow === 'rolling' ? 'bg-white text-gray-900 shadow-xs dark:bg-gray-700 dark:text-white' : 'text-gray-500 hover:text-gray-800 dark:text-gray-400 dark:hover:text-gray-200'}`}
              >
                {t('近 12 月')}
              </button>
            </div>
          )}

          {rhythmSummary && (
            <SegmentedControl
              mode="buttons"
              ariaLabel={t('热力图模式')}
              value={viewMode}
              onChange={setViewMode}
              options={[
                { value: 'calendar', label: <span className="inline-flex items-center gap-1"><CalendarDays className="h-3.5 w-3.5" />{t('日历')}</span> },
                { value: 'rhythm', label: <span className="inline-flex items-center gap-1"><Clock className="h-3.5 w-3.5" />{t('作息')}</span> },
              ]}
            />
          )}

          <div
            aria-label={t('动态热力色阶')}
            title={heatScale.max > 0 ? t('动态分位：1–{0} / {1} / {2} / {3} / {4}+ 张', [
              formatNumber(heatScale.thresholds[0]),
              formatNumber(heatScale.thresholds[1]),
              formatNumber(heatScale.thresholds[2]),
              formatNumber(heatScale.thresholds[3]),
              formatNumber(heatScale.thresholds[3] + 1),
            ]) : undefined}
            className="hidden items-center gap-1 text-xs text-gray-400 sm:flex dark:text-gray-500"
          >
            <span>{t('少')}</span>
            {([0, 1, 2, 3, 4, 5] as const).map(level => (
              <span key={level} data-heat={level} className="fp-heat-cell h-2.5 w-2.5 rounded-[3px]" />
            ))}
            <span>{t('多')}</span>
          </div>
        </div>
      </div>

      {/* 视角 B：7×24 作息节律热力矩阵 */}
      {viewMode === 'rhythm' && rhythmSummary && rhythm ? (
        <div className="space-y-4">
          <div className="overflow-x-auto pb-1">
            <div className="min-w-[620px]">
              {/* 顶部 24 小时汇总微型曲线 */}
              <div className="mb-2 flex items-end gap-1 pl-9" aria-hidden="true">
                {rhythmSummary.hourlyTotals.map((total, hour) => (
                  <div key={hour} className="flex flex-1 flex-col items-center gap-1">
                    <div className="flex h-10 w-full items-end">
                      <span
                        className="fp-month-bar w-full rounded-t-sm"
                        data-empty={total <= 0 ? 'true' : undefined}
                        style={{ height: `${total > 0 ? Math.max(10, (total / maxHourlyTotal) * 100) : 6}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>

              {/* 7 行 × 24 列热力格 */}
              <div className="space-y-1" role="grid" aria-label={t('创作作息节律热力图')}>
                {WEEKDAY_SHORT.map((dayLabel, dayIndex) => (
                  <div key={dayLabel} role="row" className="flex items-center gap-1">
                    <span className="w-8 shrink-0 text-xs font-medium text-gray-400 dark:text-gray-500">{t('周{0}', [dayLabel])}</span>
                    <div className="grid flex-1 grid-cols-24 gap-1" style={{ gridTemplateColumns: 'repeat(24, minmax(0, 1fr))' }}>
                      {Array.from({ length: 24 }, (_, hour) => {
                        const count = rhythm.weekdayHours[dayIndex * 24 + hour] || 0;
                        const level = rhythmScale.levelFor(count);
                        return (
                          <button
                            key={hour}
                            type="button"
                            role="gridcell"
                            data-heat={level}
                            onMouseEnter={() => setHoveredRhythm({ day: dayIndex, hour, count })}
                            onMouseLeave={() => setHoveredRhythm(null)}
                            aria-label={t('{0} {1}:00 · {2} 张', [t(WEEKDAY_NAMES[dayIndex]), String(hour).padStart(2, '0'), formatNumber(count)])}
                            className="fp-heat-cell aspect-square w-full rounded-[3px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                          />
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>

              {/* 小时刻度 */}
              <div className="mt-1.5 flex items-center pl-9 text-xs tabular-nums text-gray-400 dark:text-gray-500">
                {[0, 3, 6, 9, 12, 15, 18, 21, 23].map(hour => (
                  <span key={hour} className="flex-1 first:text-left last:text-right">{String(hour).padStart(2, '0')}:00</span>
                ))}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-xs text-gray-500 dark:text-gray-400" style={{ borderColor: 'var(--fp-hairline)' }}>
            <span>
              {hoveredRhythm
                ? t('{0} {1}:00–{2}:00 · 累计生成 {3} 张', [
                  t(WEEKDAY_NAMES[hoveredRhythm.day]),
                  String(hoveredRhythm.hour).padStart(2, '0'),
                  String((hoveredRhythm.hour + 1) % 24).padStart(2, '0'),
                  formatNumber(hoveredRhythm.count),
                ])
                : t('把鼠标移到任意时段方格，查看具体创作密度')}
            </span>
            <span className="font-medium text-gray-700 dark:text-gray-200">
              {t('最活跃星期：{0}', [t(WEEKDAY_NAMES[rhythmSummary.weekdayTotals.indexOf(Math.max(...rhythmSummary.weekdayTotals))] || '周一')])}
            </span>
          </div>
        </div>
      ) : (
        /* 视角 A：日历活体热力图（年 / 月 / 周） */
        <div ref={stageRef} className="relative">
          {/* 1) 周视图：7 日故事画廊条 */}
          {granularity === 'week' && (
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-7" role="grid" aria-label={t('创作活动热力图')}>
              {compactDays.map(day => {
                const level = heatScale.levelFor(day.count);
                const isSelected = selectedDay === day.key;
                const barRatio = day.count > 0 ? Math.max(12, Math.round((day.count / maxCompactCount) * 100)) : 4;
                return (
                  <button
                    key={day.key}
                    type="button"
                    role="gridcell"
                    disabled={day.future}
                    data-selected={isSelected ? 'true' : undefined}
                    onClick={() => handleSelectDay(day.key, day.count)}
                    onDoubleClick={() => !day.future && onOpenDayHistory(day.key)}
                    aria-label={day.future ? t('未来') : t('{0} · {1} 张', [day.key, formatNumber(day.count)])}
                    className="fp-calendar-tile group relative flex flex-col overflow-hidden rounded-xl border border-gray-200/70 bg-gray-50/70 p-2.5 text-left disabled:cursor-default disabled:opacity-35 dark:border-gray-800 dark:bg-gray-900/40"
                  >
                    <div className="flex items-baseline justify-between gap-1">
                      <span className={`text-xs font-semibold ${day.today ? 'text-indigo-600 dark:text-indigo-300' : 'text-gray-500 dark:text-gray-400'}`}>
                        {t('周{0}', [WEEKDAY_SHORT[day.weekdayIndex]])}
                      </span>
                      <span className="text-xs tabular-nums text-gray-400">{day.dayOfMonth}</span>
                    </div>

                    <div className="relative mt-2 aspect-[4/5] w-full overflow-hidden rounded-lg bg-gray-200/50 dark:bg-gray-800/70">
                      {day.cover ? (
                        <SmartImage
                          src={day.cover}
                          alt={day.key}
                          thumbnailVariant="thumb-320"
                          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                          containerClassName="h-full w-full"
                        />
                      ) : (
                        <div className="flex h-full w-full items-end p-2">
                          <div
                            data-heat={level}
                            className="fp-heat-cell w-full rounded-md"
                            style={{ height: `${barRatio}%` }}
                          />
                        </div>
                      )}
                      {day.cover && (
                        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-black/70 to-transparent" />
                      )}
                      {day.favorites > 0 && (
                        <span className="absolute right-1.5 top-1.5 inline-flex items-center gap-0.5 rounded-full bg-black/55 px-1.5 py-0.5 text-[11px] font-semibold text-white">
                          <Heart className="h-2.5 w-2.5 fill-rose-400 text-rose-400" />
                          {day.favorites}
                        </span>
                      )}
                      <div className={`absolute bottom-1.5 left-2 text-sm font-bold tabular-nums ${day.cover ? 'text-white' : 'text-gray-700 dark:text-gray-200'}`}>
                        {day.count > 0 ? `${formatNumber(day.count)}` : '0'}
                        <span className="ml-0.5 text-[11px] font-normal opacity-80">{t('张')}</span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {/* 2) 月视图：满宽带图日历画廊墙 */}
          {granularity === 'month' && (
            <div>
              <div className="mb-1.5 grid grid-cols-7 gap-1.5 text-center text-xs font-medium text-gray-400 dark:text-gray-500">
                {WEEKDAY_SHORT.map(label => <span key={label}>{t('周{0}', [label])}</span>)}
              </div>
              <div className="grid grid-cols-7 gap-1.5 md:gap-2" role="grid" aria-label={t('创作活动热力图')}>
                {Array.from({ length: monthLeadingBlanks }).map((_, idx) => (
                  <div key={`blank-${idx}`} aria-hidden="true" className="min-h-[60px] rounded-xl md:min-h-[88px]" />
                ))}
                {compactDays.map(day => {
                  const level = heatScale.levelFor(day.count);
                  const isSelected = selectedDay === day.key;
                  return (
                    <button
                      key={day.key}
                      type="button"
                      role="gridcell"
                      disabled={day.future}
                      data-selected={isSelected ? 'true' : undefined}
                      onClick={() => handleSelectDay(day.key, day.count)}
                      onDoubleClick={() => !day.future && onOpenDayHistory(day.key)}
                      aria-label={day.future ? t('未来') : t('{0} · {1} 张', [day.key, formatNumber(day.count)])}
                      className={`fp-calendar-tile group relative flex min-h-[64px] flex-col justify-between overflow-hidden rounded-xl border p-2 text-left disabled:cursor-default disabled:opacity-30 md:min-h-[92px] ${
                        day.cover
                          ? 'border-transparent'
                          : 'border-gray-200/70 bg-gray-50/70 dark:border-gray-800/80 dark:bg-gray-900/40'
                      }`}
                    >
                      {day.cover && (
                        <>
                          <div className="absolute inset-0">
                            <SmartImage
                              src={day.cover}
                              alt={day.key}
                              thumbnailVariant="thumb-320"
                              className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                              containerClassName="h-full w-full"
                            />
                          </div>
                          <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/35 via-black/15 to-black/70" />
                        </>
                      )}

                      <div className="relative z-10 flex items-center justify-between gap-1">
                        <span className={`text-xs font-bold tabular-nums ${
                          day.today
                            ? 'rounded-md bg-indigo-500 px-1.5 py-0.5 text-white'
                            : day.cover
                              ? 'text-white/95 drop-shadow-xs'
                              : 'text-gray-500 dark:text-gray-400'
                        }`}>
                          {day.dayOfMonth}
                        </span>
                        {day.favorites > 0 && (
                          <Heart className="h-3 w-3 fill-rose-400 text-rose-400 drop-shadow-xs" />
                        )}
                      </div>

                      <div className="relative z-10 flex items-end justify-between gap-1">
                        <span className={`text-xs font-bold tabular-nums md:text-sm ${
                          day.cover
                            ? 'text-white'
                            : day.count > 0
                              ? 'text-gray-800 dark:text-gray-100'
                              : 'text-gray-300 dark:text-gray-700'
                        }`}>
                          {day.count > 0 ? formatNumber(day.count) : '·'}
                        </span>
                        {day.count > 0 && (
                          <span data-heat={level} className="fp-heat-cell h-2 w-2 rounded-full" />
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* 3) 年视图：手机 12 个月视觉画廊 + 桌面 53 周联动趋势活体热力图 */}
          {granularity === 'year' && (
            <>
              {/* 手机端：12 个月视觉月卡（带当月精选作品底纹） */}
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:hidden" data-month-overview="true">
                {mobileYearMonths.map(item => {
                  const level = mobileMonthScale.levelFor(item.total);
                  return (
                    <button
                      key={item.monthKey}
                      type="button"
                      onClick={() => onSelectMonth(item.monthKey)}
                      aria-label={t('查看 {0}', [item.label])}
                      title={t('{0} · {1} 张', [item.label, formatNumber(item.total)])}
                      className="mobile-size-locked group relative flex min-h-20 flex-col items-start justify-between overflow-hidden rounded-xl border border-gray-200/70 p-2.5 text-left dark:border-gray-800"
                    >
                      {item.cover ? (
                        <>
                          <div className="absolute inset-0">
                            <SmartImage
                              src={item.cover}
                              alt={item.label}
                              thumbnailVariant="thumb-320"
                              className="h-full w-full object-cover"
                              containerClassName="h-full w-full"
                            />
                          </div>
                          <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/30 to-black/75" />
                        </>
                      ) : (
                        <div data-heat={level} className="fp-heat-cell absolute inset-0 opacity-45" />
                      )}
                      <span className={`relative z-10 text-xs font-semibold ${item.cover ? 'text-white/95' : 'text-gray-700 dark:text-gray-200'}`}>
                        {item.label}
                      </span>
                      <span className={`relative z-10 text-sm font-bold tabular-nums ${item.cover ? 'text-white' : 'text-gray-900 dark:text-white'}`}>
                        {formatNumber(item.total)}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* 桌面端：上方月度联动柱轨 + 下方 53×7 动态分位晶格 */}
              <div className="hidden md:block">
                <div className="overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                  <div className="w-full min-w-[740px]">
                    {/* 融合月度趋势柱轨（严格对齐下方周列） */}
                    {yearHeatmap.months.length > 0 && (
                      <div
                        className="mb-2 grid items-end gap-1 pl-6"
                        style={{ gridTemplateColumns: `repeat(${yearHeatmap.weeks.length}, minmax(0, 1fr))` }}
                      >
                        {yearHeatmap.months.map(month => {
                          const heightPct = month.total > 0 ? Math.max(14, Math.round((month.total / maxMonthTotal) * 100)) : 8;
                          const isHovered = hoveredMonth === month.monthKey;
                          const isDimmed = hoveredMonth !== null && !isHovered;
                          return (
                            <button
                              key={month.monthKey}
                              type="button"
                              data-active={isHovered ? 'true' : undefined}
                              data-dimmed={isDimmed ? 'true' : undefined}
                              onMouseEnter={() => setHoveredMonth(month.monthKey)}
                              onMouseLeave={() => setHoveredMonth(null)}
                              onClick={() => onSelectMonth(month.monthKey)}
                              title={t('{0} · {1} 张（点击进入月历画廊）', [month.label, formatNumber(month.total)])}
                              style={{
                                gridColumnStart: month.startWeek + 1,
                                gridColumnEnd: `span ${month.span}`,
                                gridRowStart: 1,
                              }}
                              className="fp-month-trigger group flex min-w-0 flex-col items-stretch gap-1 rounded-lg px-0.5 pt-0.5 text-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                            >
                              <span
                                className={`h-3.5 truncate text-[10px] leading-none tabular-nums transition-opacity ${
                                  month.total > 0 && (month.span >= 3 || isHovered)
                                    ? isHovered
                                      ? 'font-semibold text-indigo-600 opacity-100 dark:text-indigo-300'
                                      : 'text-gray-400 opacity-80 dark:text-gray-500'
                                    : 'opacity-0'
                                }`}
                              >
                                {month.total > 0 ? formatNumber(month.total) : '0'}
                              </span>
                              <div className="flex h-8 items-end px-0.5">
                                <span
                                  data-empty={month.total <= 0 ? 'true' : undefined}
                                  className="fp-month-bar w-full rounded-t-[4px]"
                                  style={{ height: `${heightPct}%` }}
                                />
                              </div>
                              <span className={`block whitespace-nowrap text-[11px] leading-tight font-medium ${isHovered ? 'text-indigo-600 dark:text-indigo-300' : 'text-gray-500 dark:text-gray-400'}`}>
                                {month.label}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {/* 53×7 晶格主体 */}
                    <div className="flex items-stretch gap-1.5">
                      <div aria-hidden="true" className="grid w-4 shrink-0 grid-rows-7 gap-[3px] text-[10px] text-gray-400 dark:text-gray-500">
                        <span className="flex items-center">一</span>
                        <span />
                        <span className="flex items-center">三</span>
                        <span />
                        <span className="flex items-center">五</span>
                        <span />
                        <span className="flex items-center">日</span>
                      </div>
                      <div className="flex flex-1 gap-[3px]" role="grid" aria-label={t('创作活动热力图')}>
                        {yearHeatmap.weeks.map((week, weekIndex) => (
                          <div key={weekIndex} role="row" className="flex min-w-0 flex-1 flex-col gap-[3px]">
                            {week.map((day, dayIndex) => {
                              const level = day.future ? 0 : heatScale.levelFor(day.count);
                              const isDimmed = hoveredMonth !== null && day.monthKey !== hoveredMonth;
                              const isSelected = selectedDay === day.key;
                              return (
                                <button
                                  key={dayIndex}
                                  type="button"
                                  role="gridcell"
                                  disabled={day.future}
                                  data-heat={level}
                                  data-dimmed={isDimmed ? 'true' : undefined}
                                  data-selected={isSelected ? 'true' : undefined}
                                  data-today={day.today ? 'true' : undefined}
                                  onMouseEnter={event => handleCellEnter(event, day)}
                                  onMouseLeave={handleCellLeave}
                                  onClick={() => handleSelectDay(day.key, day.count)}
                                  onDoubleClick={() => !day.future && onOpenDayHistory(day.key)}
                                  aria-label={day.future ? t('未来') : t('{0} · {1} 张', [day.key, formatNumber(day.count)])}
                                  className="fp-heat-cell mobile-size-locked aspect-square w-full rounded-[3px] disabled:cursor-default disabled:opacity-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                                />
                              );
                            })}
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* 悬停毛玻璃即时预览浮窗（0ms 响应，带当日真实作品缩略图） */}
              {hoveredCell && (
                <div
                  role="tooltip"
                  className="fp-hover-popover absolute z-30 hidden w-[236px] -translate-x-1/2 rounded-2xl border border-gray-200/80 p-3 md:block dark:border-gray-700/80"
                  style={{
                    left: `${hoveredCell.left}px`,
                    top: `${hoveredCell.top}px`,
                    transform: hoveredCell.placeBelow ? 'translate(-50%, 0)' : 'translate(-50%, -100%)',
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-gray-900 dark:text-white">{formatFullDate(hoveredCell.key)}</span>
                    <span className="text-xs font-bold tabular-nums text-indigo-600 dark:text-indigo-300">
                      {t('{0} 张', [formatNumber(hoveredCell.count)])}
                    </span>
                  </div>
                  {(hoveredCell.favorites > 0 || hoveredPreview?.topChainName) && (
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-gray-500 dark:text-gray-400">
                      {hoveredCell.favorites > 0 && (
                        <span className="inline-flex items-center gap-1">
                          <Heart className="h-3 w-3 fill-rose-500 text-rose-500" />
                          {t('{0} 收藏', [formatNumber(hoveredCell.favorites)])}
                        </span>
                      )}
                      {hoveredPreview?.topChainName && (
                        <span className="truncate">{hoveredPreview.topChainName}</span>
                      )}
                    </div>
                  )}
                  {hoveredCell.count > 0 && (
                    <div className="mt-2 grid grid-cols-3 gap-1.5">
                      {(hoveredPreview?.items.length
                        ? hoveredPreview.items.slice(0, 3).map(item => ({ id: item.id, imageUrl: item.imageUrl }))
                        : hoveredCell.cover
                          ? [{ id: hoveredCell.key, imageUrl: hoveredCell.cover }]
                          : []
                      ).map(item => (
                        <div key={item.id} className="aspect-[3/4] overflow-hidden rounded-lg bg-gray-100 dark:bg-gray-800">
                          <SmartImage
                            src={item.imageUrl}
                            alt={hoveredCell.key}
                            eager
                            thumbnailVariant="thumb-320"
                            className="h-full w-full object-cover"
                            containerClassName="h-full w-full"
                          />
                        </div>
                      ))}
                    </div>
                  )}
                  {hoveredCell.count > 0 && (
                    <p className="mt-2 text-[11px] text-gray-400 dark:text-gray-500">{t('单击展开当日画卷 · 双击进历史')}</p>
                  )}
                </div>
              )}
            </>
          )}

          {/* 4) 当日画卷就地展开区（Inline Day Spotlight） */}
          {selectedDay && (
            <div
              data-day-spotlight="true"
              className="fp-spotlight-enter mt-4 border-t pt-4"
              style={{ borderColor: 'var(--fp-hairline)' }}
            >
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2.5">
                  <Sparkles className="h-4 w-4 text-indigo-500 dark:text-indigo-300" />
                  <h3 className="text-sm font-bold text-gray-900 dark:text-white">{formatFullDate(selectedDay)}</h3>
                  <span className="text-xs font-semibold tabular-nums text-gray-500 dark:text-gray-400">
                    {t('{0} 幅作品', [formatNumber(selectedDayPreview?.total || selectedDayCount)])}
                  </span>
                  {(selectedDayPreview?.favoriteCount || dailyFavorites[selectedDay] || 0) > 0 && (
                    <span className="inline-flex items-center gap-1 text-xs text-rose-500 dark:text-rose-300">
                      <Heart className="h-3 w-3 fill-current" />
                      {formatNumber(selectedDayPreview?.favoriteCount || dailyFavorites[selectedDay] || 0)}
                    </span>
                  )}
                  {selectedDayPreview?.topChainName && (
                    <span className="text-xs text-gray-400 dark:text-gray-500">· {selectedDayPreview.topChainName}</span>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onOpenDayHistory(selectedDay)}
                    className="mobile-touch inline-flex items-center gap-1 rounded-lg bg-indigo-500 px-3 py-1.5 text-xs font-semibold text-white transition-opacity hover:opacity-90"
                  >
                    {t('查看当日全部历史')}
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedDay(null)}
                    aria-label={t('收起当日画卷')}
                    className="mobile-touch flex h-7 w-7 items-center justify-center rounded-lg text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-700 dark:hover:bg-gray-800 dark:hover:text-gray-200"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {loadingDay === selectedDay && !selectedDayPreview ? (
                <div className="grid grid-cols-4 gap-2 sm:grid-cols-6 md:grid-cols-8">
                  {Array.from({ length: 6 }).map((_, index) => (
                    <div key={index} className="aspect-[3/4] animate-pulse rounded-xl bg-gray-100 dark:bg-gray-800" />
                  ))}
                </div>
              ) : selectedDayPreview?.items.length ? (
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-6 md:grid-cols-8">
                  {selectedDayPreview.items.map(item => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onOpenDayHistory(selectedDay)}
                      title={item.chainName || formatFullDate(selectedDay)}
                      className="fp-film-tile group relative aspect-[3/4] overflow-hidden rounded-xl bg-gray-100 text-left dark:bg-gray-800"
                    >
                      <SmartImage
                        src={item.imageUrl}
                        alt={item.chainName || selectedDay}
                        eager
                        thumbnailVariant="thumb-320"
                        className="h-full w-full object-cover"
                        containerClassName="h-full w-full"
                      />
                      {item.isFavorite && (
                        <span className="absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-black/55">
                          <Heart className="h-3 w-3 fill-rose-400 text-rose-400" />
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              ) : dailyCovers[selectedDay] ? (
                <div className="grid grid-cols-4 gap-2 sm:grid-cols-8">
                  <button
                    type="button"
                    onClick={() => onOpenDayHistory(selectedDay)}
                    className="fp-film-tile relative aspect-[3/4] overflow-hidden rounded-xl bg-gray-100 dark:bg-gray-800"
                  >
                    <SmartImage
                      src={dailyCovers[selectedDay]}
                      alt={selectedDay}
                      eager
                      thumbnailVariant="thumb-320"
                      className="h-full w-full object-cover"
                      containerClassName="h-full w-full"
                    />
                  </button>
                </div>
              ) : (
                <p className="py-2 text-xs text-gray-400 dark:text-gray-500">
                  {t('当日作品已归档或暂无本地原图预览，点击右上角可查看历史记录')}
                </p>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
};
