import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowUpRight, CalendarDays, Clock3, Heart, Moon, Sparkles, Sun, Sunrise, Sunset } from 'lucide-react';
import { InlineSpinner } from '../DesignSystem';
import { t } from '../../services/i18n';
import { getFootprintDayShots, type FootprintGallery, type FootprintShot, type UsageStats } from '../../services/usageStats';
import {
  Panel, PanelTitle, ShotImage, dayBounds, dayKey, dayKeyToTime, formatDay, formatFullDate, formatMonth, formatNumber, formatWeekday,
  heatScale, rhythmPersona,
} from './footprintShared';

type Granularity = 'week' | 'month' | 'year';

interface Props {
  granularity: Granularity;
  stats: UsageStats;
  gallery: FootprintGallery | null;
  weekStart: number;
  selectedMonth: string;
  activeYear: string;
  onOpenDay: (key: string) => void;
  onDrillMonth: (monthKey: string) => void;
}

const cellLabel = (key: string, count: number) => t('{0} · {1} 张', [key, formatNumber(count)]);

/** 右侧当日暗房展台：首图大展位 + 其余作品网格，与左侧日历无缝联动。 */
const DayStage: React.FC<{ day: string; count: number; onOpenDay: (key: string) => void; fallback?: FootprintShot[] }> = ({ day, count, onOpenDay, fallback = [] }) => {
  const [shots, setShots] = useState<FootprintShot[] | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    setShots(null);
    const bounds = dayBounds(day);
    getFootprintDayShots({ start: bounds.from, end: bounds.to }, controller.signal)
      .then(items => { if (!controller.signal.aborted) setShots(items); })
      .catch(() => { if (!controller.signal.aborted) setShots(fallback); });
    return () => controller.abort();
    // fallback 只在请求失败时兜底，不随父组件刷新重读。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [day]);
  const date = formatFullDate(dayKeyToTime(day));
  const list = shots || [];
  const lead = list[0];
  const rest = list.slice(1, 7);
  const overflow = Math.max(0, count - (lead ? 1 : 0) - rest.length);
  return (
    <div className="fp-rise flex h-full min-w-0 flex-col" key={day}>
      <div className="flex items-center gap-2">
        <span className="truncate text-sm font-bold text-gray-800 dark:text-gray-100">{date}</span>
        <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-micro font-bold tabular-nums text-indigo-600 dark:bg-indigo-950/50 dark:text-indigo-300">{formatNumber(count)}</span>
        <button type="button" onClick={() => onOpenDay(day)} aria-label={t('在历史中打开 {0}', [date])} title={t('在历史中打开 {0}', [date])}
          className="mobile-touch ml-auto flex h-8 w-8 flex-none items-center justify-center rounded-lg text-gray-500 transition hover:bg-indigo-50 hover:text-indigo-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:text-gray-400 dark:hover:bg-indigo-950/50 dark:hover:text-indigo-300">
          <ArrowUpRight className="h-4 w-4" />
        </button>
      </div>
      {shots === null ? <div className="flex flex-1 items-center justify-center py-12"><InlineSpinner /></div>
        : !lead ? <div className="flex flex-1 items-center justify-center py-12 text-sm text-gray-400">—</div>
          : <div className="mt-3 flex flex-1 flex-col gap-2">
            <button type="button" onClick={() => onOpenDay(day)} aria-label={t('作品 · {0}', [date])}
              className="fp-tile fp-pop group relative aspect-[4/3] w-full overflow-hidden rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500">
              <ShotImage shot={lead} eager />
              {lead.favorite && <Heart aria-label={t('已收藏')} className="absolute right-2 top-2 h-4 w-4 fill-rose-500 text-rose-500 drop-shadow" />}
            </button>
            {rest.length > 0 && <div className="grid grid-cols-3 gap-1.5">
              {rest.map((shot, index) => (
                <button key={shot.id} type="button" onClick={() => onOpenDay(day)} aria-label={t('作品 · {0}', [date])}
                  style={{ '--fp-i': index + 1 } as React.CSSProperties}
                  className="fp-tile fp-pop group relative aspect-square overflow-hidden rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500">
                  <ShotImage shot={shot} eager />
                  {shot.favorite && <Heart aria-label={t('已收藏')} className="absolute right-1 top-1 h-3 w-3 fill-rose-500 text-rose-500 drop-shadow" />}
                  {index === rest.length - 1 && overflow > 0 && (
                    <span className="absolute inset-0 flex items-center justify-center bg-black/55 text-xs font-bold text-white">+{formatNumber(overflow)}</span>
                  )}
                </button>
              ))}
            </div>}
          </div>}
    </div>
  );
};

interface HeatCell { key: string; count: number; hidden: boolean; today: boolean }

/** 上方周产量条形图 + 下方全年 53 周纯色热力图（1:1 严格同列对齐），零裁剪、零横滚、零空白洞。 */
const YearHeatmapWithBars: React.FC<{
  year: number;
  counts: Map<string, number>;
  covers: Map<string, FootprintShot[]>;
  selected: string;
  onSelect: (key: string) => void;
}> = ({ year, counts, covers, selected, onSelect }) => {
  const boxRef = useRef<HTMLDivElement>(null);
  const [peek, setPeek] = useState<{ key: string; x: number; y: number; below: boolean } | null>(null);
  const [hoveredWeek, setHoveredWeek] = useState<number | null>(null);

  const { weeks, weekTotals, maxWeek, labels, level, selectedWeek } = useMemo(() => {
    const start = new Date(year, 0, 1);
    const end = new Date(year, 11, 31);
    const today = new Date();
    const todayKey = dayKey(today);
    const cursor = new Date(start);
    cursor.setDate(cursor.getDate() - ((cursor.getDay() + 6) % 7));
    const result: HeatCell[][] = [];
    let week: HeatCell[] = [];
    for (; cursor <= end; cursor.setDate(cursor.getDate() + 1)) {
      const key = dayKey(cursor);
      const hidden = cursor < start || cursor > today;
      week.push({ key, count: hidden ? 0 : counts.get(key) || 0, hidden, today: key === todayKey });
      if (week.length === 7) { result.push(week); week = []; }
    }
    if (week.length) { while (week.length < 7) week.push({ key: '', count: 0, hidden: true, today: false }); result.push(week); }

    const totals = result.map(days => {
      let sum = 0;
      let peakDay = '';
      let peakCount = 0;
      let firstKey = '';
      let lastKey = '';
      for (const day of days) {
        if (!day.hidden && day.key) {
          if (!firstKey) firstKey = day.key;
          lastKey = day.key;
          sum += day.count;
          if (day.count > peakCount) { peakCount = day.count; peakDay = day.key; }
        }
      }
      return { sum, peakDay, firstKey, lastKey };
    });
    const peak = Math.max(1, ...totals.map(item => item.sum));
    const monthLabels: { label: string; index: number }[] = [];
    result.forEach((days, index) => {
      const first = days.find(day => day.key && day.key.endsWith('-01') && day.key.startsWith(`${year}-`));
      if (first) monthLabels.push({ label: formatMonth(new Date(year, Number(first.key.slice(5, 7)) - 1, 1)), index });
      else if (index === 0) monthLabels.push({ label: formatMonth(new Date(year, 0, 1)), index: 0 });
    });
    const selWeek = selected ? result.findIndex(days => days.some(day => day.key === selected)) : -1;
    return { weeks: result, weekTotals: totals, maxWeek: peak, labels: monthLabels, level: heatScale(result.flat().map(day => day.count)), selectedWeek: selWeek };
  }, [year, counts, selected]);

  const showPeek = (cell: HeatCell, target: HTMLElement) => {
    const box = boxRef.current?.getBoundingClientRect();
    const rect = target.getBoundingClientRect();
    if (!box) return;
    const top = rect.top - box.top;
    // 热力图下方紧接月份画册，优先向上弹出至条形图上方空间，避免遮挡月卡或被下方卡片叠盖。
    const below = top < 140;
    setPeek({ key: cell.key, x: rect.left - box.left + rect.width / 2, y: below ? rect.bottom - box.top : top, below });
  };
  const peekCell = peek ? weeks.flat().find(cell => cell.key === peek.key) : undefined;
  const peekShot = peek ? covers.get(peek.key)?.[0] : undefined;
  const width = boxRef.current?.clientWidth || 0;
  const activeWeekInfo = hoveredWeek !== null ? weekTotals[hoveredWeek] : null;

  return (
    <div ref={boxRef} className="relative flex flex-1 flex-col" onMouseLeave={() => { setPeek(null); setHoveredWeek(null); }}>
      {/* 上区：每周产量条形图，弹性占满高度并与下方 53 列热力图 1:1 严格对齐 */}
      <div className="flex flex-1 gap-2">
        <div aria-hidden="true" className="flex w-7 flex-none flex-col justify-between pb-1 pt-0.5 text-right text-micro tabular-nums text-gray-400 dark:text-gray-500">
          <span>{formatNumber(maxWeek)}</span>
          <span>{formatNumber(Math.round(maxWeek / 2))}</span>
          <span>0</span>
        </div>
        <div className="relative flex min-h-[116px] min-w-0 flex-1 flex-col">
          {/* 柔和横向参考线 */}
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 flex flex-col justify-between pb-1 pt-2">
            <span className="border-t border-dashed border-gray-200/80 dark:border-gray-800" />
            <span className="border-t border-dashed border-gray-200/60 dark:border-gray-800/70" />
            <span className="border-t border-gray-200 dark:border-gray-800" />
          </div>
          {/* 悬停任意周时在右上角轻标出该周日期区间与总张数 */}
          {activeWeekInfo && activeWeekInfo.firstKey && (
            <div aria-hidden="true" className="pointer-events-none absolute right-0 top-0 z-10 rounded-full bg-indigo-50/95 px-2.5 py-0.5 text-micro font-bold tabular-nums text-indigo-600 shadow-xs dark:bg-indigo-950/90 dark:text-indigo-300">
              {formatDay(dayKeyToTime(activeWeekInfo.firstKey))}–{formatDay(dayKeyToTime(activeWeekInfo.lastKey))} · {formatNumber(activeWeekInfo.sum)}
            </div>
          )}
          <div className="relative flex w-full flex-1 items-end gap-[2px] pb-1 pt-2" role="img" aria-label={t('作品数量走势')}>
            {weekTotals.map((info, weekIndex) => {
              const isHighlighted = hoveredWeek === weekIndex || selectedWeek === weekIndex;
              const ratio = info.sum / maxWeek;
              return (
                <button
                  key={weekIndex}
                  type="button"
                  disabled={info.sum === 0}
                  onMouseEnter={() => setHoveredWeek(weekIndex)}
                  onFocus={() => setHoveredWeek(weekIndex)}
                  onClick={() => info.peakDay && onSelect(info.peakDay)}
                  aria-label={info.firstKey ? t('{0} · {1} 张', [`${formatDay(dayKeyToTime(info.firstKey))}–${formatDay(dayKeyToTime(info.lastKey))}`, formatNumber(info.sum)]) : undefined}
                  title={info.firstKey ? t('{0} · {1} 张', [`${formatDay(dayKeyToTime(info.firstKey))}–${formatDay(dayKeyToTime(info.lastKey))}`, formatNumber(info.sum)]) : undefined}
                  className="group flex h-full min-w-0 flex-1 items-end rounded-t focus-visible:outline-none disabled:cursor-default"
                >
                  <span
                    className={`w-full rounded-t-[3px] transition-all duration-150 ${info.sum === 0 ? 'bg-transparent' : isHighlighted ? 'bg-indigo-600 dark:bg-indigo-400' : 'bg-indigo-400/75 group-hover:bg-indigo-500 dark:bg-indigo-500/65'}`}
                    style={{ height: info.sum > 0 ? `${Math.max(4, ratio * 100)}%` : '0%' }}
                  />
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* 月份刻度：紧夹在条形图与热力图之间，同时服务上下两张图 */}
      <div className="mt-1 flex gap-2">
        <span aria-hidden="true" className="w-7 flex-none" />
        <div aria-hidden="true" className="relative h-4 min-w-0 flex-1">
          {labels.map(label => (
            <span key={label.index} className="absolute top-0 text-micro font-medium text-gray-400 dark:text-gray-500" style={{ left: `${label.index / weeks.length * 100}%` }}>{label.label}</span>
          ))}
        </div>
      </div>

      {/* 下区：全年 53 周纯色阶热力图，与上方条形图严格 1:1 同列对齐 */}
      <div className="mt-1 flex gap-2">
        <div aria-hidden="true" className="flex w-7 flex-none flex-col justify-around text-right text-micro text-gray-400 dark:text-gray-500">
          {[0, 2, 4].map(index => <span key={index}>{formatWeekday(index)}</span>)}
        </div>
        <div className="flex min-w-0 flex-1 gap-[2px]" role="grid" aria-label={t('创作活动热力图')}>
          {weeks.map((week, weekIndex) => {
            const weekLit = hoveredWeek === weekIndex;
            return (
              <div key={weekIndex} role="row" className={`flex min-w-0 flex-1 flex-col gap-[2px] rounded-[3px] transition-colors ${weekLit ? 'bg-indigo-500/10' : ''}`}>
                {week.map((cell, dayIndex) => (
                  <button
                    key={dayIndex}
                    type="button"
                    role="gridcell"
                    disabled={cell.hidden}
                    aria-label={cell.hidden ? t('未来') : cellLabel(cell.key, cell.count)}
                    aria-selected={cell.key === selected}
                    onClick={() => cell.count > 0 ? onSelect(cell.key) : undefined}
                    onMouseEnter={event => {
                      setHoveredWeek(weekIndex);
                      if (!cell.hidden) showPeek(cell, event.currentTarget);
                    }}
                    onFocus={event => {
                      setHoveredWeek(weekIndex);
                      if (!cell.hidden) showPeek(cell, event.currentTarget);
                    }}
                    style={{ '--fp-i': weekIndex } as React.CSSProperties}
                    className={`fp-cell mobile-size-locked aspect-square w-full rounded-[3px] fp-heat-${level(cell.count)} transition-[transform,box-shadow] duration-150 disabled:cursor-default disabled:opacity-0 ${cell.count > 0 ? 'hover:z-10 hover:scale-125 hover:shadow-md focus-visible:z-10 focus-visible:scale-125' : 'cursor-default'} ${cell.key === selected ? 'z-10 ring-2 ring-indigo-600 ring-offset-1 ring-offset-white dark:ring-indigo-400 dark:ring-offset-gray-850' : cell.today ? 'ring-1 ring-indigo-400' : ''} focus-visible:outline-none`}
                  />
                ))}
              </div>
            );
          })}
        </div>
      </div>

      {/* 悬停单日作品预览浮卡 */}
      {peek && peekCell && (
        <div aria-hidden="true" className="fp-peek pointer-events-none absolute z-30 w-36 overflow-hidden rounded-xl border border-gray-200 bg-white shadow-2xl dark:border-gray-700 dark:bg-gray-900"
          style={{ left: Math.max(0, Math.min(Math.max(0, width - 144), peek.x - 72)), top: peek.below ? peek.y + 8 : undefined, bottom: peek.below ? undefined : `calc(100% - ${peek.y - 8}px)` }}>
          {peekShot && <div className="aspect-[4/5] w-full"><ShotImage shot={peekShot} eager /></div>}
          <div className="flex items-center justify-between gap-2 px-2 py-1.5 text-xs">
            <span className="truncate font-semibold text-gray-700 dark:text-gray-200">{formatDay(dayKeyToTime(peekCell.key))}</span>
            <span className="flex-none font-bold tabular-nums text-indigo-600 dark:text-indigo-300">{formatNumber(peekCell.count)}</span>
          </div>
        </div>
      )}
    </div>
  );
};

const Legend: React.FC = () => (
  <span aria-hidden="true" className="hidden items-center gap-1 text-micro text-gray-400 sm:flex">
    {t('少')}{[0, 1, 2, 3, 4].map(level => <span key={level} className={`h-2.5 w-2.5 rounded-[3px] fp-heat-${level}`} />)}{t('多')}
  </span>
);

/** 融合在年度画册底部的竖版小画册条：完整展示月份与张数且与右侧暗房展台自然齐平。 */
const MonthRibbon: React.FC<{ year: number; counts: Map<string, number>; covers: Map<string, FootprintShot>; onDrill: (monthKey: string) => void }> = ({ year, counts, covers, onDrill }) => {
  const now = new Date();
  const all = Array.from({ length: 12 }, (_, index) => {
    const monthKey = `${year}-${String(index + 1).padStart(2, '0')}`;
    let total = 0;
    counts.forEach((value, key) => { if (key.startsWith(monthKey)) total += value; });
    return { monthKey, index, total, future: new Date(year, index, 1) > now };
  });
  const firstActive = all.findIndex(month => month.total > 0);
  const months = firstActive > 0 ? all.slice(firstActive) : all;
  const peak = Math.max(1, ...months.map(month => month.total));
  return (
    <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:[grid-template-columns:repeat(var(--fp-months),minmax(0,1fr))]" style={{ '--fp-months': Math.min(7, months.length) } as React.CSSProperties} data-month-overview="true">
      {months.map((month, index) => {
        const cover = covers.get(month.monthKey);
        const label = formatMonth(new Date(year, month.index, 1));
        return (
          <button key={month.monthKey} type="button" disabled={month.future} onClick={() => onDrill(month.monthKey)}
            aria-label={t('查看 {0}', [label])} title={t('{0} · {1} 张', [label, formatNumber(month.total)])}
            style={{ '--fp-i': index } as React.CSSProperties}
            className="fp-tile fp-pop group relative aspect-[4/5] min-w-0 overflow-hidden rounded-xl bg-gray-100 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 disabled:opacity-40 dark:bg-gray-800">
            {cover ? <ShotImage shot={cover} eager /> : <span className="flex h-full w-full items-center justify-center text-sm font-bold text-gray-400">{label}</span>}
            {cover && <span className="pointer-events-none absolute inset-x-0 bottom-0 h-3/5 bg-gradient-to-t from-black/80 via-black/25 to-transparent" />}
            <span className={`absolute bottom-2 left-2 right-2 ${cover ? 'text-white' : 'text-gray-600 dark:text-gray-300'}`}>
              <span className="block truncate text-sm font-black leading-tight drop-shadow">{label}</span>
              <span className="mt-0.5 block text-micro font-semibold tabular-nums opacity-85">{formatNumber(month.total)}</span>
            </span>
            <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-1 bg-black/20">
              <span className="fp-grow-x block h-full origin-left bg-indigo-500" style={{ width: `${month.total ? Math.max(8, month.total / peak * 100) : 0}%` }} />
            </span>
          </button>
        );
      })}
    </div>
  );
};

const MonthCalendar: React.FC<{ monthKey: string; counts: Map<string, number>; covers: Map<string, FootprintShot[]>; selected: string; onSelect: (key: string) => void }> = ({ monthKey, counts, covers, selected, onSelect }) => {
  const [year, month] = monthKey.split('-').map(Number);
  const days = new Date(year, month, 0).getDate();
  const lead = (new Date(year, month - 1, 1).getDay() + 6) % 7;
  const today = new Date(), todayKey = dayKey(today);
  const keys = Array.from({ length: days }, (_, index) => dayKey(new Date(year, month - 1, index + 1)));
  const level = heatScale(keys.map(key => counts.get(key) || 0));
  return (
    <div>
      <div aria-hidden="true" className="mb-2 grid grid-cols-7 gap-1.5 md:gap-2">
        {Array.from({ length: 7 }, (_, index) => <span key={index} className="text-center text-micro font-semibold text-gray-400 dark:text-gray-500">{formatWeekday(index)}</span>)}
      </div>
      <div className="grid grid-cols-7 gap-1.5 md:gap-2" role="grid" aria-label={t('创作活动热力图')}>
        {Array.from({ length: lead }, (_, index) => <span key={`lead-${index}`} aria-hidden="true" />)}
        {keys.map((key, index) => {
          const count = counts.get(key) || 0;
          const cover = covers.get(key)?.[0];
          const future = dayKeyToTime(key) > today.getTime();
          const isSelected = key === selected;
          return (
            <button key={key} type="button" role="gridcell" disabled={future} aria-selected={isSelected}
              aria-label={future ? t('未来') : cellLabel(key, count)} onClick={() => count > 0 && onSelect(key)}
              style={{ '--fp-i': index } as React.CSSProperties}
              className={`fp-tile fp-pop group relative aspect-square overflow-hidden rounded-xl text-left md:aspect-[5/4] focus-visible:outline-none ${count > 0 ? '' : 'cursor-default'} ${future ? 'border border-dashed border-gray-200 bg-transparent dark:border-gray-800' : cover ? '' : `fp-heat-${level(count)}`} ${isSelected ? 'ring-[3px] ring-indigo-500 ring-offset-2 ring-offset-white dark:ring-offset-gray-850' : key === todayKey ? 'ring-2 ring-indigo-300 dark:ring-indigo-700' : ''}`}>
              {cover && <ShotImage shot={cover} eager />}
              {cover && <span className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/45 via-transparent to-black/35" />}
              <span className={`absolute left-2 top-1.5 text-xs font-black tabular-nums md:text-sm ${cover ? 'text-white drop-shadow' : future ? 'text-gray-300 dark:text-gray-700' : 'text-gray-500 dark:text-gray-400'}`}>{index + 1}</span>
              {count > 0 && <span className={`absolute bottom-1.5 right-1.5 rounded-full px-1.5 text-micro font-bold tabular-nums ${cover ? 'bg-black/55 text-white' : 'bg-white/70 text-gray-700 dark:bg-gray-900/60 dark:text-gray-200'}`}>{formatNumber(count)}</span>}
              {cover && <span aria-hidden="true" className={`absolute inset-x-0 bottom-0 h-1 fp-heat-${level(count)}`} />}
            </button>
          );
        })}
      </div>
    </div>
  );
};

const WeekFilm: React.FC<{ weekStart: number; counts: Map<string, number>; covers: Map<string, FootprintShot[]>; onOpenDay: (key: string) => void }> = ({ weekStart, counts, covers, onOpenDay }) => {
  const today = new Date();
  const days = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(weekStart);
    date.setDate(date.getDate() + index);
    const key = dayKey(date);
    return { key, index, date, count: counts.get(key) || 0, shots: covers.get(key) || [], future: date > today, today: key === dayKey(today) };
  });
  const level = heatScale(days.map(day => day.count));
  return (
    <div className="fp-scroll-x -mx-1 flex snap-x gap-3 overflow-x-auto px-1 pb-1 md:mx-0 md:grid md:grid-cols-7 md:overflow-visible md:px-0" role="grid" aria-label={t('创作活动热力图')}>
      {days.map(day => (
        <div key={day.key} role="row" className={`fp-rise flex w-40 flex-none snap-start flex-col gap-2 md:w-auto ${day.future ? 'opacity-40' : ''}`} style={{ '--fp-i': day.index } as React.CSSProperties}>
          <button type="button" role="gridcell" disabled={day.future || day.count === 0} onClick={() => onOpenDay(day.key)} aria-label={day.future ? t('未来') : cellLabel(day.key, day.count)}
            className={`flex items-baseline justify-between gap-2 rounded-xl px-3 py-2 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 fp-heat-${level(day.count)} ${day.today ? 'ring-2 ring-indigo-500' : ''}`}>
            <span>
              <span className="block text-micro font-semibold uppercase opacity-70">{formatWeekday(day.index)}</span>
              <span className="block text-xl font-black leading-tight tabular-nums">{day.date.getDate()}</span>
            </span>
            <span className="text-sm font-bold tabular-nums">{formatNumber(day.count)}</span>
          </button>
          {day.shots[0] ? (
            <button type="button" onClick={() => onOpenDay(day.key)} aria-label={t('打开 {0} 的作品', [formatFullDate(day.date.getTime())])} className="flex flex-col gap-1.5 focus-visible:outline-none">
              <span className="fp-tile relative block aspect-[3/4] overflow-hidden rounded-xl"><ShotImage shot={day.shots[0]} eager />
                {day.shots[0].favorite && <Heart aria-label={t('已收藏')} className="absolute right-1.5 top-1.5 h-3.5 w-3.5 fill-rose-500 text-rose-500 drop-shadow" />}
              </span>
              {day.shots.length > 1 && <span className="grid grid-cols-2 gap-1.5">
                {day.shots.slice(1, 5).map((shot, index, rest) => (
                  <span key={shot.id} className="fp-tile relative aspect-square overflow-hidden rounded-lg"><ShotImage shot={shot} eager />
                    {index === rest.length - 1 && day.count > 5 && <span className="absolute inset-0 flex items-center justify-center bg-black/50 text-xs font-bold text-white">+{formatNumber(day.count - 5)}</span>}
                  </span>
                ))}
              </span>}
            </button>
          ) : <span aria-hidden="true" className="appearance-group aspect-[3/4] rounded-xl border border-dashed border-gray-200 dark:border-gray-800" />}
        </div>
      ))}
    </div>
  );
};

/** 真正的 24 小时环形表盘时钟 + 星期节律，一眼可读。 */
export const RhythmCard: React.FC<{ rhythm: number[][]; average: string; className?: string; index: number }> = ({ rhythm, average, className = '', index }) => {
  const persona = rhythmPersona(rhythm);
  const [activeHour, setActiveHour] = useState<number | null>(null);
  if (!persona.total) return null;
  const maxHour = Math.max(1, ...persona.hours);
  const maxWeekday = Math.max(1, ...persona.weekdays);
  const cx = 130, cy = 130, innerR = 54, maxBar = 46, tickR = 108;
  const shownHour = activeHour ?? persona.peakHour;
  const shownCount = persona.hours[shownHour] || 0;

  return (
    <Panel index={index} className={`p-4 md:p-5 ${className}`}>
      <PanelTitle icon={<Clock3 />} title={t('创作时钟')} />
      <div className="mt-3 grid items-center gap-6 md:grid-cols-12">
        {/* 左侧：24 小时环形表盘时钟 */}
        <div className="flex flex-col items-center justify-center md:col-span-5 xl:col-span-4">
          <div className="relative h-60 w-60 select-none" onMouseLeave={() => setActiveHour(null)}>
            <svg viewBox="0 0 260 260" className="h-full w-full" role="img" aria-label={t('每周各时段的作品数')}>
              {/* 表盘外环与内环刻度圈 */}
              <circle cx={cx} cy={cy} r={innerR + maxBar} fill="none" strokeWidth="1" strokeDasharray="2 4" className="stroke-gray-200 dark:stroke-gray-800" />
              <circle cx={cx} cy={cy} r={innerR} fill="none" strokeWidth="1" className="stroke-gray-200 dark:stroke-gray-700" />
              {/* 24 根每小时放射刻度柱（00 在正上方，顺时针 15°/时） */}
              {persona.hours.map((count, hour) => {
                const rad = ((hour * 15) - 90) * Math.PI / 180;
                const cos = Math.cos(rad), sin = Math.sin(rad);
                const ratio = count / maxHour;
                const len = count > 0 ? 6 + ratio * maxBar : 3;
                const x1 = cx + cos * (innerR + 2), y1 = cy + sin * (innerR + 2);
                const x2 = cx + cos * (innerR + 2 + len), y2 = cy + sin * (innerR + 2 + len);
                const isPeak = hour === persona.peakHour;
                const isHovered = hour === activeHour;
                const stroke = count === 0
                  ? 'color-mix(in srgb, var(--color-gray-400, #9ca3af) 28%, transparent)'
                  : isPeak || isHovered
                    ? 'var(--nai-accent, #6366f1)'
                    : `color-mix(in srgb, var(--nai-accent, #6366f1) ${Math.round(32 + ratio * 60)}%, transparent)`;
                return (
                  <g key={hour} onMouseEnter={() => setActiveHour(hour)} className="cursor-pointer">
                    {/* 隐形宽热区，方便鼠标悬停 */}
                    <line x1={cx + cos * innerR} y1={cy + sin * innerR} x2={cx + cos * (innerR + maxBar + 8)} y2={cy + sin * (innerR + maxBar + 8)} stroke="transparent" strokeWidth={12} />
                    <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={stroke} strokeWidth={isPeak || isHovered ? 7 : 5.5} strokeLinecap="round" className="transition-all duration-150" />
                  </g>
                );
              })}
              {/* 4 个主方位时刻文字 + 4 个半点小圆点 */}
              {[0, 3, 6, 9, 12, 15, 18, 21].map(hour => {
                const rad = ((hour * 15) - 90) * Math.PI / 180;
                const tx = cx + Math.cos(rad) * (hour % 6 === 0 ? tickR + 10 : tickR + 4);
                const ty = cy + Math.sin(rad) * (hour % 6 === 0 ? tickR + 10 : tickR + 4);
                if (hour % 6 !== 0) return <circle key={hour} cx={tx} cy={ty} r={1.8} className="fill-gray-300 dark:fill-gray-600" />;
                return (
                  <text key={hour} x={tx} y={ty} textAnchor="middle" dominantBaseline="central" className="fill-gray-400 text-[11px] font-bold tabular-nums dark:fill-gray-500">
                    {String(hour).padStart(2, '0')}
                  </text>
                );
              })}
            </svg>
            {/* 四方位昼夜微图标 */}
            <Moon aria-hidden="true" className="pointer-events-none absolute left-1/2 top-[22px] h-3 w-3 -translate-x-1/2 text-indigo-400/70" />
            <Sunrise aria-hidden="true" className="pointer-events-none absolute right-[22px] top-1/2 h-3 w-3 -translate-y-1/2 text-amber-400/80" />
            <Sun aria-hidden="true" className="pointer-events-none absolute bottom-[22px] left-1/2 h-3 w-3 -translate-x-1/2 text-amber-500/80" />
            <Sunset aria-hidden="true" className="pointer-events-none absolute left-[22px] top-1/2 h-3 w-3 -translate-y-1/2 text-rose-400/80" />
            {/* 表盘圆心：黄金时刻与实时悬停读数 */}
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
              <span className="text-2xl font-black leading-none tabular-nums text-gray-900 dark:text-white">{String(shownHour).padStart(2, '0')}:00</span>
              <span className="mt-1 text-xs font-bold text-indigo-600 dark:text-indigo-300">{activeHour !== null ? t('{0} 张', [formatNumber(shownCount)]) : persona.label}</span>
            </div>
          </div>
        </div>

        {/* 右侧：周一至周日节律条 + 三枚核心节律徽章 */}
        <div className="flex min-w-0 flex-col gap-4 md:col-span-7 xl:col-span-8">
          <div className="grid grid-cols-3 gap-2.5">
            <div className="fp-persona appearance-group flex items-center gap-3 rounded-xl px-3.5 py-3">
              <span aria-hidden="true" className="flex h-9 w-9 flex-none items-center justify-center rounded-xl bg-white/75 text-indigo-600 shadow-sm dark:bg-gray-900/50 dark:text-indigo-300 [&>svg]:h-4 [&>svg]:w-4">{persona.icon}</span>
              <span className="min-w-0">
                <span className="block truncate text-base font-black leading-tight text-gray-900 dark:text-white">{persona.label}</span>
                <span className="block text-micro font-bold tabular-nums text-indigo-600 dark:text-indigo-300">{String(persona.peakHour).padStart(2, '0')}:00</span>
              </span>
            </div>
            <div className="appearance-group flex items-center gap-3 rounded-xl bg-gray-50 px-3.5 py-3 dark:bg-gray-800/60">
              <span aria-hidden="true" className="flex h-9 w-9 flex-none items-center justify-center rounded-xl bg-white text-indigo-600 shadow-sm dark:bg-gray-900/60 dark:text-indigo-300"><CalendarDays className="h-4 w-4" /></span>
              <span className="min-w-0">
                <span className="block truncate text-base font-black leading-tight text-gray-900 dark:text-white">{formatWeekday(persona.peakWeekday)}</span>
                <span className="block truncate text-micro text-gray-400">{t('最常创作的日子')}</span>
              </span>
            </div>
            <div className="appearance-group flex items-center gap-3 rounded-xl bg-gray-50 px-3.5 py-3 dark:bg-gray-800/60">
              <span aria-hidden="true" className="flex h-9 w-9 flex-none items-center justify-center rounded-xl bg-white text-indigo-600 shadow-sm dark:bg-gray-900/60 dark:text-indigo-300"><Sparkles className="h-4 w-4" /></span>
              <span className="min-w-0">
                <span className="block truncate text-base font-black leading-tight tabular-nums text-gray-900 dark:text-white">{t('日均 {0}', [average])}</span>
                <span className="block truncate text-micro tabular-nums text-gray-400">{t('{0} 张', [formatNumber(persona.total)])}</span>
              </span>
            </div>
          </div>

          <div className="grid gap-2">
            {persona.weekdays.map((value, weekday) => {
              const isPeak = weekday === persona.peakWeekday && value > 0;
              return (
                <div key={weekday} className="flex items-center gap-3">
                  <span className={`w-9 flex-none text-xs font-semibold ${isPeak ? 'text-indigo-600 dark:text-indigo-300' : 'text-gray-500 dark:text-gray-400'}`}>{formatWeekday(weekday)}</span>
                  <span className="h-2.5 min-w-0 flex-1 overflow-hidden rounded-full bg-gray-100 dark:bg-gray-800">
                    <span className="fp-grow-x block h-full origin-left rounded-full" style={{ width: `${value ? Math.max(2, value / maxWeekday * 100) : 0}%`, background: isPeak ? 'var(--nai-accent, #6366f1)' : 'color-mix(in srgb, var(--nai-accent, #6366f1) 48%, transparent)' }} />
                  </span>
                  <span className={`w-12 flex-none text-right text-xs font-bold tabular-nums ${isPeak ? 'text-indigo-600 dark:text-indigo-300' : 'text-gray-400 dark:text-gray-500'}`}>{formatNumber(value)}</span>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </Panel>
  );
};

export const FootprintCalendar: React.FC<Props> = ({ granularity, stats, gallery, weekStart, selectedMonth, activeYear, onOpenDay, onDrillMonth }) => {
  const counts = useMemo(() => new Map(stats.daily.map(point => [point.date, point.images])), [stats.daily]);
  const covers = useMemo(() => new Map((gallery?.days || []).map(day => [day.date, day.shots])), [gallery?.days]);
  const monthCovers = useMemo(() => new Map((gallery?.months || []).map(month => [month.month, month.cover])), [gallery?.months]);
  const average = stats.totals.activeDays > 0 ? (stats.totals.images / stats.totals.activeDays).toFixed(1) : '0';
  const year = Number(activeYear) || new Date().getFullYear();
  const scopePrefix = granularity === 'month' ? selectedMonth : granularity === 'year' ? `${year}-` : '';
  const latestActive = useMemo(() => {
    if (!scopePrefix) return '';
    const todayKey = dayKey(new Date());
    return [...counts.keys()].filter(key => key.startsWith(scopePrefix) && key <= todayKey && (counts.get(key) || 0) > 0).sort().at(-1) || '';
  }, [counts, scopePrefix]);
  const [selected, setSelected] = useState(latestActive);
  useEffect(() => { setSelected(latestActive); }, [latestActive]);
  const rhythm = gallery?.rhythm || [];

  if (granularity === 'week') {
    return (
      <div className="grid gap-4">
        <Panel index={0} className="p-3 md:p-4"><WeekFilm weekStart={weekStart} counts={counts} covers={covers} onOpenDay={onOpenDay} /></Panel>
        {rhythm.length === 7 && <RhythmCard index={1} rhythm={rhythm} average={average} />}
      </div>
    );
  }

  if (granularity === 'month') {
    return (
      <div className="grid gap-4 lg:grid-cols-12">
        <Panel index={0} className="p-3 md:p-4 lg:col-span-8"><MonthCalendar monthKey={selectedMonth} counts={counts} covers={covers} selected={selected} onSelect={setSelected} /></Panel>
        <Panel index={1} className="p-4 lg:col-span-4">
          {selected ? <DayStage day={selected} count={counts.get(selected) || 0} onOpenDay={onOpenDay} fallback={covers.get(selected)} />
            : <div className="flex h-full min-h-40 items-center justify-center text-gray-300 dark:text-gray-700"><CalendarDays className="h-10 w-10" /></div>}
        </Panel>
        {rhythm.length === 7 && <RhythmCard index={2} rhythm={rhythm} average={average} className="lg:col-span-12" />}
      </div>
    );
  }

  const yearTotal = [...counts].reduce((sum, [key, value]) => key.startsWith(`${year}-`) ? sum + value : sum, 0);

  return (
    <div className="grid gap-4 lg:grid-cols-12">
      <Panel index={0} className="flex flex-col gap-4 p-4 md:p-5 lg:col-span-8">
        <PanelTitle icon={<CalendarDays />} title={String(year)} count={formatNumber(yearTotal)} action={<Legend />} />
        <div className="hidden min-h-0 flex-1 flex-col md:flex">
          <YearHeatmapWithBars year={year} counts={counts} covers={covers} selected={selected} onSelect={setSelected} />
        </div>
        <div className="flex-none border-t border-gray-100 pt-3.5 dark:border-gray-800">
          <MonthRibbon year={year} counts={counts} covers={monthCovers} onDrill={onDrillMonth} />
        </div>
      </Panel>
      <Panel index={1} className="p-4 md:p-5 lg:col-span-4">
        {selected ? <DayStage day={selected} count={counts.get(selected) || 0} onOpenDay={onOpenDay} fallback={covers.get(selected)} />
          : <div className="flex h-full min-h-48 items-center justify-center text-gray-300 dark:text-gray-700"><CalendarDays className="h-10 w-10" /></div>}
      </Panel>
      {rhythm.length === 7 && <RhythmCard index={2} rhythm={rhythm} average={average} className="lg:col-span-12" />}
    </div>
  );
};
