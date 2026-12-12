import React, { useMemo, useState } from 'react';
import { Heart } from 'lucide-react';
import { SmartImage } from '../SmartImage';
import { getLanguage, t, useLanguage } from '../../services/i18n';
import type { UsageDailyPoint, UsageTotals } from '../../services/usageStats';
import { buildHeatScale } from '../../services/footprintInsights';

export type HeatmapGranularity = 'week' | 'month' | 'year';

interface FootprintHeatmapProps {
  granularity: HeatmapGranularity;
  activeYear: string;
  selectedMonth: string;
  weekStart: number;
  totals: UsageTotals;
  daily: UsageDailyPoint[];
  dailyCovers: Record<string, string>;
  dailyFavorites: Record<string, number>;
  pinnedDay: string | null;
  hoveredDay: string | null;
  onHoverDay: (dayKey: string | null) => void;
  onTogglePinDay: (dayKey: string) => void;
  onSelectMonth: (monthKey: string) => void;
}

interface HeatmapCell {
  key: string;
  monthKey: string;
  count: number;
  favorites: number;
  cover?: string;
  today: boolean;
  future: boolean;
}

const WEEKDAY_SHORT = ['一', '二', '三', '四', '五', '六', '日'];

const dayKey = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

const dayKeyToDate = (key: string) => {
  const [year, month, day] = key.split('-').map(Number);
  return new Date(year, month - 1, day);
};

const formatNumber = (value: number) => value.toLocaleString(getLanguage());
const formatMonthShort = (date: Date) => new Intl.DateTimeFormat(getLanguage(), { month: 'short' }).format(date);
const formatDayLabel = (key: string) =>
  new Intl.DateTimeFormat(getLanguage(), { month: 'short', day: 'numeric', weekday: 'short' }).format(dayKeyToDate(key));

export const FootprintHeatmap: React.FC<FootprintHeatmapProps> = ({
  granularity,
  activeYear,
  selectedMonth,
  weekStart,
  totals,
  daily,
  dailyCovers,
  dailyFavorites,
  pinnedDay,
  hoveredDay,
  onHoverDay,
  onTogglePinDay,
  onSelectMonth,
}) => {
  const language = useLanguage();
  const [spanMode, setSpanMode] = useState<'active' | 'full'>('active');
  const [hoveredMonth, setHoveredMonth] = useState<string | null>(null);

  const dailyCounts = useMemo(() => new Map(daily.map(point => [point.date, point.images])), [daily]);
  const today = useMemo(() => {
    const date = new Date();
    date.setHours(0, 0, 0, 0);
    return date;
  }, []);
  const todayKey = useMemo(() => dayKey(today), [today]);

  const yearTrimMeta = useMemo(() => {
    const yearNum = Number(activeYear);
    let firstActiveMonth = 0;
    let foundFirst = false;
    let activeMonthCount = 0;
    for (let month = 0; month < 12; month++) {
      const prefix = `${yearNum}-${String(month + 1).padStart(2, '0')}`;
      let sum = 0;
      dailyCounts.forEach((count, key) => {
        if (key.startsWith(prefix)) sum += count;
      });
      if (sum > 0) {
        if (!foundFirst) {
          firstActiveMonth = month;
          foundFirst = true;
        }
        activeMonthCount++;
      }
    }
    const canTrim = foundFirst && firstActiveMonth >= 2 && activeMonthCount >= 2;
    return { firstActiveMonth: canTrim ? firstActiveMonth : 0, canTrim };
  }, [activeYear, dailyCounts]);

  const yearHeatmap = useMemo(() => {
    if (granularity !== 'year') {
      return {
        weeks: [] as HeatmapCell[][],
        months: [] as { monthKey: string; label: string; startWeek: number; span: number; total: number }[],
        peakDay: null as { key: string; count: number } | null,
      };
    }

    const yearNum = Number(activeYear);
    const startMonth = spanMode === 'active' && yearTrimMeta.canTrim ? yearTrimMeta.firstActiveMonth : 0;
    const start = new Date(yearNum, startMonth, 1);
    const end = new Date(yearNum, 11, 31);

    const gridStart = new Date(start);
    gridStart.setDate(gridStart.getDate() - ((gridStart.getDay() + 6) % 7));

    const weeks: HeatmapCell[][] = [];
    let week: HeatmapCell[] = [];
    let peakDay: { key: string; count: number } | null = null;
    const monthTotals = new Map<string, number>();

    for (let cursor = new Date(gridStart); cursor <= end; cursor.setDate(cursor.getDate() + 1)) {
      const date = new Date(cursor);
      const key = dayKey(date);
      const mk = key.slice(0, 7);
      const hidden = date < start || date > today;
      const count = hidden ? 0 : (dailyCounts.get(key) || 0);
      if (!hidden) {
        monthTotals.set(mk, (monthTotals.get(mk) || 0) + count);
        if (count > 0 && (!peakDay || count > peakDay.count)) {
          peakDay = { key, count };
        }
      }
      week.push({
        key,
        monthKey: mk,
        count,
        favorites: hidden ? 0 : (dailyFavorites[key] || 0),
        cover: hidden ? undefined : dailyCovers[key],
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

    const rawMonths: { monthKey: string; label: string; startWeek: number; endWeek: number; total: number }[] = [];
    weeks.forEach((days, weekIndex) => {
      const visible = days.filter(day => day.key && !day.future);
      if (!visible.length) return;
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
        });
      }
    });

    const months = rawMonths.map(item => ({
      monthKey: item.monthKey,
      label: item.label,
      startWeek: item.startWeek,
      span: Math.max(1, item.endWeek - item.startWeek + 1),
      total: item.total,
    }));

    return { weeks, months, peakDay };
  }, [granularity, activeYear, spanMode, yearTrimMeta, dailyCounts, dailyCovers, dailyFavorites, today, todayKey, language]);

  const mobileYearMonths = useMemo(() => {
    if (granularity !== 'year') return [];
    const yearNum = Number(activeYear);
    const all = Array.from({ length: 12 }, (_, index) => {
      const mk = `${yearNum}-${String(index + 1).padStart(2, '0')}`;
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
        label: formatMonthShort(new Date(yearNum, index, 1)),
        total,
        cover,
      };
    });
    return spanMode === 'active' && yearTrimMeta.canTrim ? all.slice(yearTrimMeta.firstActiveMonth) : all;
  }, [granularity, activeYear, spanMode, yearTrimMeta, dailyCounts, dailyCovers, language]);

  const compactDays = useMemo(() => {
    if (granularity === 'week') {
      return Array.from({ length: 7 }, (_, index) => {
        const date = new Date(weekStart);
        date.setDate(date.getDate() + index);
        const key = dayKey(date);
        return {
          key,
          dayOfMonth: date.getDate(),
          monthOfYear: date.getMonth() + 1,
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
          dayOfMonth: index + 1,
          monthOfYear: month,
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
  }, [granularity, weekStart, selectedMonth, dailyCounts, dailyFavorites, dailyCovers, today, todayKey]);

  const monthLeadingBlanks = granularity === 'month' && compactDays.length ? compactDays[0].weekdayIndex : 0;

  const activeCounts = useMemo(() => {
    if (granularity === 'year') {
      return yearHeatmap.weeks.flatMap(week => week.filter(day => !day.future).map(day => day.count));
    }
    return compactDays.filter(day => !day.future).map(day => day.count);
  }, [granularity, yearHeatmap.weeks, compactDays]);

  const heatScale = useMemo(() => buildHeatScale(activeCounts), [activeCounts]);
  const maxMonthTotal = useMemo(() => Math.max(1, ...yearHeatmap.months.map(m => m.total)), [yearHeatmap.months]);
  const avgPerDay = totals.activeDays > 0 ? Math.round(totals.images / totals.activeDays) : 0;

  const focusKey = hoveredDay || pinnedDay;
  const focusCount = focusKey ? (dailyCounts.get(focusKey) || 0) : 0;
  const focusFavs = focusKey ? (dailyFavorites[focusKey] || 0) : 0;
  const denseYear = yearHeatmap.weeks.length > 36;

  return (
    <section
      aria-label={t('创作活动热力图')}
      className="appearance-card appearance-group footprint-heatmap-card flex min-w-0 flex-col justify-between rounded-2xl border border-gray-200/80 bg-white p-4 md:p-5 dark:border-gray-800 dark:bg-gray-900"
    >
      {/* 头部：强层级核心数字 + 活跃段切换与动态色阶 */}
      <div className="mb-4 flex flex-wrap items-start justify-between gap-x-4 gap-y-2.5">
        <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1.5">
          <div className="inline-flex items-baseline gap-1.5">
            <strong className="text-3xl font-black leading-none tabular-nums tracking-tight text-gray-900 dark:text-white">
              {formatNumber(totals.images)}
            </strong>
            <span className="text-xs font-semibold text-gray-500 dark:text-gray-400">{t('幅作品')}</span>
          </div>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-gray-500 dark:text-gray-400">
            <span className="tabular-nums">
              <strong className="font-bold text-gray-800 dark:text-gray-200">{formatNumber(totals.activeDays)}</strong> {t('活跃天')}
            </span>
            {avgPerDay > 0 && (
              <span className="tabular-nums">
                {t('日均')} <strong className="font-bold text-gray-800 dark:text-gray-200">{formatNumber(avgPerDay)}</strong>
              </span>
            )}
            {totals.currentStreak > 0 && (
              <span className="tabular-nums">
                {t('连续')} <strong className="font-bold text-gray-800 dark:text-gray-200">{formatNumber(totals.currentStreak)}</strong> {t('天')}
              </span>
            )}
            {totals.favoriteImages > 0 && (
              <span className="inline-flex items-center gap-1 tabular-nums">
                <Heart className="h-3 w-3 fill-rose-500 text-rose-500" aria-hidden="true" />
                <strong className="font-bold text-gray-800 dark:text-gray-200">{formatNumber(totals.favoriteImages)}</strong>
              </span>
            )}
            {granularity === 'year' && yearHeatmap.peakDay && (
              <button
                type="button"
                onMouseEnter={() => onHoverDay(yearHeatmap.peakDay!.key)}
                onMouseLeave={() => onHoverDay(null)}
                onClick={() => onTogglePinDay(yearHeatmap.peakDay!.key)}
                className="inline-flex items-center gap-1 rounded-md bg-indigo-50 px-2 py-0.5 text-xs font-semibold tabular-nums text-indigo-600 transition-colors hover:bg-indigo-100 dark:bg-indigo-950/50 dark:text-indigo-300 dark:hover:bg-indigo-950/80"
              >
                {t('峰值 {0}', [formatNumber(yearHeatmap.peakDay.count)])}
              </button>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          {granularity === 'year' && yearTrimMeta.canTrim && (
            <div
              role="group"
              aria-label={t('年份范围')}
              className="footprint-span-toggle inline-flex items-center rounded-lg bg-gray-100 p-0.5 text-micro dark:bg-gray-800"
            >
              <button
                type="button"
                aria-pressed={spanMode === 'active'}
                onClick={() => setSpanMode('active')}
                className={`rounded-md px-2.5 py-1 font-medium transition-colors ${spanMode === 'active' ? 'bg-white text-gray-900 shadow-xs dark:bg-gray-700 dark:text-white' : 'text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200'}`}
              >
                {t('活跃段')}
              </button>
              <button
                type="button"
                aria-pressed={spanMode === 'full'}
                onClick={() => setSpanMode('full')}
                className={`rounded-md px-2.5 py-1 font-medium transition-colors ${spanMode === 'full' ? 'bg-white text-gray-900 shadow-xs dark:bg-gray-700 dark:text-white' : 'text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200'}`}
              >
                {t('全年')}
              </button>
            </div>
          )}

          <div aria-hidden="true" className="hidden sm:flex items-center gap-1 text-micro text-gray-400 dark:text-gray-500">
            <span>{t('少')}</span>
            {[0, 1, 2, 3, 4, 5].map(level => (
              <span key={level} className="footprint-legend-dot" data-heat={level} />
            ))}
            <span>{t('多')}</span>
          </div>
        </div>
      </div>

      {/* 年视图：桌面全宽贴边热力矩阵 + 手机月份图块 */}
      {granularity === 'year' && (
        <>
          <div className="hidden md:flex md:flex-1 md:flex-col md:justify-center">
            <div className="footprint-year-scroll overflow-x-auto">
              <div
                className="footprint-year-frame"
                data-dense={denseYear ? 'true' : undefined}
                style={{ '--fp-weeks': yearHeatmap.weeks.length } as React.CSSProperties}
              >
                <div className="footprint-month-rail">
                  {yearHeatmap.months.map(month => {
                    const ratio = month.total > 0 ? Math.max(18, Math.round((month.total / maxMonthTotal) * 100)) : 0;
                    const dimmed = Boolean(hoveredMonth && hoveredMonth !== month.monthKey);
                    return (
                      <button
                        key={month.monthKey}
                        type="button"
                        onClick={() => onSelectMonth(month.monthKey)}
                        onMouseEnter={() => setHoveredMonth(month.monthKey)}
                        onMouseLeave={() => setHoveredMonth(null)}
                        style={{ gridColumn: `${month.startWeek + 1} / span ${month.span}` }}
                        className={`footprint-month-col group flex flex-col justify-end rounded-lg px-0.5 pb-1 pt-0.5 text-left outline-none transition-opacity focus-visible:ring-2 focus-visible:ring-indigo-500 ${dimmed ? 'opacity-40' : ''}`}
                        aria-label={`${month.label} · ${formatNumber(month.total)} ${t('张')}`}
                      >
                        <div className="flex h-9 flex-col justify-end gap-1">
                          {month.total > 0 && (
                            <span className="truncate text-center text-[10px] leading-none font-semibold tabular-nums text-gray-400 group-hover:text-indigo-600 dark:text-gray-500 dark:group-hover:text-indigo-300">
                              {formatNumber(month.total)}
                            </span>
                          )}
                          <div className="flex h-5 items-end">
                            <span
                              className="footprint-month-bar w-full rounded-sm transition-all"
                              data-active={month.total > 0 ? 'true' : 'false'}
                              style={{ height: month.total > 0 ? `${ratio}%` : '2px' }}
                            />
                          </div>
                        </div>
                        <span className="mt-1 whitespace-nowrap text-micro font-semibold leading-none text-gray-600 group-hover:text-gray-900 dark:text-gray-400 dark:group-hover:text-white">
                          {month.label}
                        </span>
                      </button>
                    );
                  })}
                </div>

                <div className="footprint-year-body">
                  <div aria-hidden="true" className="footprint-weekday-axis">
                    <span>{t('一')}</span>
                    <span />
                    <span>{t('三')}</span>
                    <span />
                    <span>{t('五')}</span>
                    <span />
                    <span>{t('日')}</span>
                  </div>
                  <div
                    role="grid"
                    aria-label={t('创作活动热力图')}
                    className="footprint-year-grid"
                    onMouseLeave={() => onHoverDay(null)}
                  >
                    {yearHeatmap.weeks.map((week, weekIndex) => (
                      <div key={weekIndex} role="row" className="footprint-week-col">
                        {week.map((cell, dayIndex) => {
                          if (cell.future || !cell.key) {
                            return <span key={`${weekIndex}-${dayIndex}`} className="footprint-cell footprint-cell--empty" aria-hidden="true" />;
                          }
                          const level = heatScale.levelFor(cell.count);
                          const selected = pinnedDay === cell.key;
                          const hovered = hoveredDay === cell.key;
                          const dimmed = Boolean(hoveredMonth && hoveredMonth !== cell.monthKey);
                          return (
                            <button
                              key={cell.key}
                              type="button"
                              role="gridcell"
                              aria-selected={selected}
                              aria-label={`${cell.key} · ${formatNumber(cell.count)} ${t('张')}`}
                              title={`${cell.key} · ${formatNumber(cell.count)} ${t('张')}`}
                              data-heat={level}
                              data-today={cell.today ? 'true' : undefined}
                              data-selected={selected ? 'true' : undefined}
                              data-hovered={hovered && !selected ? 'true' : undefined}
                              data-fav={cell.favorites > 0 ? 'true' : undefined}
                              data-dimmed={dimmed ? 'true' : undefined}
                              disabled={cell.count === 0}
                              onMouseEnter={() => { if (cell.count > 0) onHoverDay(cell.key); }}
                              onFocus={() => { if (cell.count > 0) onHoverDay(cell.key); }}
                              onClick={() => onTogglePinDay(cell.key)}
                              className="footprint-cell"
                            />
                          );
                        })}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            <div className="mt-3 flex h-5 items-center justify-between text-xs text-gray-500 dark:text-gray-400">
              {focusKey && focusCount > 0 ? (
                <span className="truncate font-semibold tabular-nums text-gray-800 dark:text-gray-200">
                  {formatDayLabel(focusKey)} · {t('{0} 张', [formatNumber(focusCount)])}
                  {focusFavs > 0 ? ` · ${t('{0} 收藏', [formatNumber(focusFavs)])}` : ''}
                </span>
              ) : (
                <span className="truncate text-micro font-medium text-gray-400 dark:text-gray-500">
                  {yearHeatmap.months.length > 1
                    ? `${yearHeatmap.months[0].label} — ${yearHeatmap.months[yearHeatmap.months.length - 1].label}`
                    : activeYear}
                </span>
              )}
              {totals.favoriteImages > 0 && (
                <span aria-hidden="true" className="hidden sm:inline-flex items-center gap-1.5 text-micro text-gray-400 dark:text-gray-500">
                  <span className="inline-block h-1.5 w-1.5 rounded-full bg-rose-500" />
                  <span>{t('含收藏')}</span>
                </span>
              )}
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:hidden">
            {mobileYearMonths.map(month => (
              <button
                key={month.monthKey}
                type="button"
                onClick={() => onSelectMonth(month.monthKey)}
                className="footprint-mobile-month group relative aspect-[4/3] overflow-hidden rounded-xl border border-gray-200/80 bg-gray-100 text-left outline-none transition active:scale-[0.98] focus-visible:ring-2 focus-visible:ring-indigo-500 dark:border-gray-800 dark:bg-gray-800/70"
              >
                {month.cover ? (
                  <>
                    <SmartImage src={month.cover} alt={month.label} className="h-full w-full object-cover" />
                    <span className="footprint-card-scrim" aria-hidden="true" />
                  </>
                ) : (
                  <span
                    className="absolute inset-0 footprint-heat-fill"
                    data-heat={month.total > 0 ? heatScale.levelFor(Math.ceil(month.total / 15)) : 0}
                  />
                )}
                <div className={`absolute inset-x-2 bottom-1.5 flex items-baseline justify-between gap-1 ${month.cover ? 'text-white' : 'text-gray-700 dark:text-gray-200'}`}>
                  <span className="text-xs font-bold">{month.label}</span>
                  <span className="text-micro font-semibold tabular-nums opacity-90">{formatNumber(month.total)}</span>
                </div>
              </button>
            ))}
          </div>
        </>
      )}

      {/* 月视图：7 列作品日历 */}
      {granularity === 'month' && (
        <div className="flex-1" onMouseLeave={() => onHoverDay(null)}>
          <div className="mb-2 grid grid-cols-7 gap-1.5 text-center text-micro font-medium text-gray-400 dark:text-gray-500 md:gap-2">
            {WEEKDAY_SHORT.map(label => <span key={label}>{t(label)}</span>)}
          </div>
          <div role="grid" aria-label={t('创作活动热力图')} className="grid grid-cols-7 gap-1.5 md:gap-2">
            {Array.from({ length: monthLeadingBlanks }).map((_, idx) => (
              <span key={`blank-${idx}`} aria-hidden="true" />
            ))}
            {compactDays.map(day => {
              const selected = pinnedDay === day.key;
              const active = !day.future && day.count > 0;
              return (
                <button
                  key={day.key}
                  type="button"
                  role="gridcell"
                  disabled={!active}
                  aria-selected={selected}
                  aria-label={`${day.key} · ${formatNumber(day.count)} ${t('张')}`}
                  onMouseEnter={() => { if (active) onHoverDay(day.key); }}
                  onFocus={() => { if (active) onHoverDay(day.key); }}
                  onClick={() => onTogglePinDay(day.key)}
                  data-selected={selected ? 'true' : undefined}
                  data-today={day.today ? 'true' : undefined}
                  className={`footprint-cal-tile group relative aspect-square overflow-hidden rounded-xl border text-left outline-none transition md:aspect-[4/3] focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                    active
                      ? 'cursor-pointer border-gray-200/80 bg-gray-100 hover:-translate-y-0.5 dark:border-gray-800 dark:bg-gray-800'
                      : 'cursor-default border-transparent bg-gray-100/60 dark:bg-gray-800/40'
                  } ${selected ? 'ring-2 ring-indigo-500 ring-offset-1 dark:ring-offset-gray-900' : ''}`}
                >
                  {active && day.cover ? (
                    <>
                      <SmartImage src={day.cover} alt={day.key} className="h-full w-full object-cover" />
                      <span className="footprint-card-scrim" aria-hidden="true" />
                    </>
                  ) : active ? (
                    <span className="absolute inset-0 footprint-heat-fill" data-heat={heatScale.levelFor(day.count)} />
                  ) : null}

                  <span
                    className={`absolute left-1.5 top-1 text-micro font-bold tabular-nums leading-none ${
                      active && day.cover
                        ? 'text-white drop-shadow-xs'
                        : day.today
                          ? 'text-indigo-600 dark:text-indigo-300'
                          : 'text-gray-500 dark:text-gray-400'
                    }`}
                  >
                    {day.dayOfMonth}
                  </span>

                  {active && day.favorites > 0 && (
                    <Heart className="absolute right-1.5 top-1.5 h-3 w-3 fill-rose-500 text-rose-500" aria-hidden="true" />
                  )}

                  {active && (
                    <span
                      className={`absolute bottom-1 right-1.5 text-micro font-bold tabular-nums leading-none ${
                        day.cover ? 'text-white drop-shadow-xs' : 'text-gray-800 dark:text-gray-100'
                      }`}
                    >
                      {formatNumber(day.count)}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* 周视图：7 天作品条带 */}
      {granularity === 'week' && (
        <div
          role="grid"
          aria-label={t('创作活动热力图')}
          className="grid flex-1 grid-cols-2 gap-2.5 sm:grid-cols-4 md:grid-cols-7"
          onMouseLeave={() => onHoverDay(null)}
        >
          {compactDays.map(day => {
            const selected = pinnedDay === day.key;
            const active = !day.future && day.count > 0;
            return (
              <button
                key={day.key}
                type="button"
                role="gridcell"
                disabled={!active}
                aria-selected={selected}
                aria-label={`${day.key} · ${formatNumber(day.count)} ${t('张')}`}
                onMouseEnter={() => { if (active) onHoverDay(day.key); }}
                onFocus={() => { if (active) onHoverDay(day.key); }}
                onClick={() => onTogglePinDay(day.key)}
                data-selected={selected ? 'true' : undefined}
                data-today={day.today ? 'true' : undefined}
                className={`footprint-cal-tile group relative aspect-[3/4] overflow-hidden rounded-xl border text-left outline-none transition focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                  active
                    ? 'cursor-pointer border-gray-200/80 bg-gray-100 hover:-translate-y-0.5 dark:border-gray-800 dark:bg-gray-800'
                    : 'cursor-default border-gray-200/60 bg-gray-100/50 dark:border-gray-800/60 dark:bg-gray-800/30'
                } ${selected ? 'ring-2 ring-indigo-500 ring-offset-1 dark:ring-offset-gray-900' : ''}`}
              >
                {active && day.cover ? (
                  <>
                    <SmartImage src={day.cover} alt={day.key} className="h-full w-full object-cover" />
                    <span className="footprint-card-scrim" aria-hidden="true" />
                  </>
                ) : active ? (
                  <span className="absolute inset-0 footprint-heat-fill" data-heat={heatScale.levelFor(day.count)} />
                ) : null}

                <div
                  className={`absolute inset-x-2 top-2 flex items-center justify-between text-micro font-bold ${
                    active && day.cover ? 'text-white drop-shadow-xs' : 'text-gray-500 dark:text-gray-400'
                  }`}
                >
                  <span>{t('周{0}', [t(WEEKDAY_SHORT[day.weekdayIndex])])}</span>
                  <span className="tabular-nums">{day.monthOfYear}/{day.dayOfMonth}</span>
                </div>

                {active && (
                  <div
                    className={`absolute inset-x-2 bottom-2 flex items-center justify-between gap-1 ${
                      day.cover ? 'text-white' : 'text-gray-800 dark:text-gray-100'
                    }`}
                  >
                    <span className="text-sm font-black tabular-nums">{formatNumber(day.count)}</span>
                    {day.favorites > 0 && <Heart className="h-3.5 w-3.5 fill-rose-500 text-rose-500" aria-hidden="true" />}
                  </div>
                )}
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
};
