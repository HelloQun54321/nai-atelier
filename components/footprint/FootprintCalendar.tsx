import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowUpRight, CalendarDays, Clock3, Heart, Sparkles } from 'lucide-react';
import { InlineSpinner } from '../DesignSystem';
import { t } from '../../services/i18n';
import { getFootprintDayShots, type FootprintGallery, type FootprintShot, type UsageStats } from '../../services/usageStats';
import {
  Panel, PanelTitle, ShotImage, dayBounds, dayKey, dayKeyToTime, formatFullDate, formatMonth, formatNumber, formatWeekday,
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

/** 选中某天后的胶片：横排（年）或网格（月），右上角直达历史。 */
const DayFilm: React.FC<{ day: string; count: number; layout: 'row' | 'grid'; onOpenDay: (key: string) => void; fallback?: FootprintShot[] }> = ({ day, count, layout, onOpenDay, fallback = [] }) => {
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
  return (
    <div className="fp-rise min-w-0" key={day}>
      <div className="flex items-center gap-2">
        <span className="text-sm font-bold text-gray-800 dark:text-gray-100">{date}</span>
        <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-micro font-bold tabular-nums text-indigo-600 dark:bg-indigo-950/50 dark:text-indigo-300">{formatNumber(count)}</span>
        <button type="button" onClick={() => onOpenDay(day)} aria-label={t('在历史中打开 {0}', [date])} title={t('在历史中打开 {0}', [date])}
          className="mobile-touch ml-auto flex h-8 w-8 items-center justify-center rounded-lg text-gray-500 transition hover:bg-indigo-50 hover:text-indigo-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:text-gray-400 dark:hover:bg-indigo-950/50 dark:hover:text-indigo-300">
          <ArrowUpRight className="h-4 w-4" />
        </button>
      </div>
      {shots === null ? <InlineSpinner className="py-8" />
        : !shots.length ? <p className="py-8 text-center text-sm text-gray-400">—</p>
          : <div className={layout === 'row' ? 'fp-scroll-x mt-3 flex gap-2 overflow-x-auto pb-1' : 'mt-3 grid grid-cols-3 gap-1.5'}>
            {shots.map((shot, index) => (
              <button key={shot.id} type="button" onClick={() => onOpenDay(day)} aria-label={t('作品 · {0}', [date])}
                style={{ '--fp-i': index } as React.CSSProperties}
                className={`fp-tile fp-pop group relative overflow-hidden rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${layout === 'row' ? 'h-36 flex-none md:h-44' : 'aspect-[3/4]'}`}>
                <span className={layout === 'row' ? 'block h-full' : 'block h-full w-full'} style={layout === 'row' ? { aspectRatio: shot.width && shot.height ? `${shot.width} / ${shot.height}` : '3 / 4' } : undefined}><ShotImage shot={shot} eager={index < 8} /></span>
                {shot.favorite && <Heart aria-label={t('已收藏')} className="absolute right-1.5 top-1.5 h-3.5 w-3.5 fill-rose-500 text-rose-500 drop-shadow" />}
              </button>
            ))}
          </div>}
    </div>
  );
};

interface HeatCell { key: string; count: number; hidden: boolean; today: boolean }

const YearHeatmap: React.FC<{ year: number; counts: Map<string, number>; covers: Map<string, FootprintShot[]>; selected: string; onSelect: (key: string) => void }> = ({ year, counts, covers, selected, onSelect }) => {
  const boxRef = useRef<HTMLDivElement>(null);
  const [peek, setPeek] = useState<{ key: string; x: number; y: number; below: boolean } | null>(null);
  const { weeks, labels, level } = useMemo(() => {
    const start = new Date(year, 0, 1), end = new Date(year, 11, 31), today = new Date();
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
    const monthLabels: { label: string; index: number }[] = [];
    result.forEach((days, index) => {
      const first = days.find(day => day.key && day.key.endsWith('-01') && day.key.startsWith(`${year}-`));
      if (first || index === 0) monthLabels.push({ label: formatMonth(new Date(year, first ? Number(first.key.slice(5, 7)) - 1 : 0, 1)), index });
    });
    return { weeks: result, labels: monthLabels, level: heatScale(result.flat().map(day => day.count)) };
  }, [year, counts]);

  const showPeek = (cell: HeatCell, target: HTMLElement) => {
    const box = boxRef.current?.getBoundingClientRect();
    const rect = target.getBoundingClientRect();
    if (!box) return;
    const top = rect.top - box.top;
    setPeek({ key: cell.key, x: rect.left - box.left + rect.width / 2, y: top < 210 ? rect.bottom - box.top : top, below: top < 210 });
  };
  const peekCell = peek ? weeks.flat().find(cell => cell.key === peek.key) : undefined;
  const peekShot = peek ? covers.get(peek.key)?.[0] : undefined;
  const width = boxRef.current?.clientWidth || 0;

  return (
    <div ref={boxRef} className="relative" onMouseLeave={() => setPeek(null)}>
      <div className="flex gap-2">
        <div aria-hidden="true" className="flex flex-none flex-col justify-around pt-5 text-micro text-gray-400 dark:text-gray-500">
          {[0, 2, 4].map(index => <span key={index}>{formatWeekday(index)}</span>)}
        </div>
        <div className="min-w-0 flex-1">
          <div aria-hidden="true" className="relative mb-1 h-4">
            {labels.map(label => <span key={label.index} className="absolute top-0 text-micro text-gray-400 dark:text-gray-500" style={{ left: `${label.index / weeks.length * 100}%` }}>{label.label}</span>)}
          </div>
          <div className="flex w-full gap-[3px]" role="grid" aria-label={t('创作活动热力图')}>
            {weeks.map((week, weekIndex) => (
              <div key={weekIndex} role="row" className="flex min-w-0 flex-1 flex-col gap-[3px]">
                {week.map((cell, dayIndex) => (
                  <button key={dayIndex} type="button" role="gridcell" disabled={cell.hidden}
                    aria-label={cell.hidden ? t('未来') : cellLabel(cell.key, cell.count)} aria-selected={cell.key === selected}
                    onClick={() => cell.count > 0 ? onSelect(cell.key) : undefined}
                    onMouseEnter={event => !cell.hidden && showPeek(cell, event.currentTarget)}
                    onFocus={event => !cell.hidden && showPeek(cell, event.currentTarget)}
                    style={{ '--fp-i': weekIndex } as React.CSSProperties}
                    className={`fp-cell mobile-size-locked aspect-square w-full rounded-[3px] fp-heat-${level(cell.count)} transition-[transform,box-shadow] duration-150 disabled:cursor-default disabled:opacity-0 ${cell.count > 0 ? 'hover:scale-125 hover:shadow-md focus-visible:scale-125' : 'cursor-default'} ${cell.key === selected ? 'ring-2 ring-indigo-500 ring-offset-1 ring-offset-white dark:ring-offset-gray-850' : cell.today ? 'ring-1 ring-indigo-400' : ''} focus-visible:outline-none`} />
                ))}
              </div>
            ))}
          </div>
        </div>
      </div>
      {peek && peekCell && (
        <div aria-hidden="true" className="fp-peek pointer-events-none absolute z-20 w-40 overflow-hidden rounded-xl border border-gray-200 bg-white shadow-2xl dark:border-gray-700 dark:bg-gray-900"
          style={{ left: Math.max(0, Math.min(Math.max(0, width - 160), peek.x - 80)), top: peek.below ? peek.y + 8 : undefined, bottom: peek.below ? undefined : `calc(100% - ${peek.y - 8}px)` }}>
          {peekShot && <div className="aspect-[4/5] w-full"><ShotImage shot={peekShot} /></div>}
          <div className="flex items-center justify-between gap-2 px-2.5 py-2 text-xs">
            <span className="font-semibold text-gray-700 dark:text-gray-200">{formatFullDate(dayKeyToTime(peekCell.key))}</span>
            <span className="font-bold tabular-nums text-indigo-600 dark:text-indigo-300">{formatNumber(peekCell.count)}</span>
          </div>
        </div>
      )}
    </div>
  );
};

const Legend: React.FC = () => (
  <span aria-hidden="true" className="flex items-center gap-1 text-micro text-gray-400">
    {t('少')}{[0, 1, 2, 3, 4].map(level => <span key={level} className={`h-2.5 w-2.5 rounded-[3px] fp-heat-${level}`} />)}{t('多')}
  </span>
);

const MonthWall: React.FC<{ year: number; counts: Map<string, number>; covers: Map<string, FootprintShot>; onDrill: (monthKey: string) => void }> = ({ year, counts, covers, onDrill }) => {
  const now = new Date();
  const all = Array.from({ length: 12 }, (_, index) => {
    const monthKey = `${year}-${String(index + 1).padStart(2, '0')}`;
    let total = 0;
    counts.forEach((value, key) => { if (key.startsWith(monthKey)) total += value; });
    return { monthKey, index, total, future: new Date(year, index, 1) > now };
  });
  // 年内第一次创作之前的月份不占位，剩余月份平分整行。
  const firstActive = all.findIndex(month => month.total > 0);
  const months = firstActive > 0 ? all.slice(firstActive) : all;
  const peak = Math.max(1, ...months.map(month => month.total));
  return (
    <div className="grid grid-cols-4 gap-2 md:grid-cols-6 xl:[grid-template-columns:repeat(var(--fp-months),minmax(0,1fr))]" style={{ '--fp-months': months.length } as React.CSSProperties} data-month-overview="true">
      {months.map(month => {
        const cover = covers.get(month.monthKey);
        const label = formatMonth(new Date(year, month.index, 1));
        return (
          <button key={month.monthKey} type="button" disabled={month.future} onClick={() => onDrill(month.monthKey)}
            aria-label={t('查看 {0}', [label])} title={t('{0} · {1} 张', [label, formatNumber(month.total)])}
            style={{ '--fp-i': month.index } as React.CSSProperties}
            className="fp-tile fp-pop group relative aspect-[3/4] overflow-hidden rounded-xl bg-gray-100 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 disabled:opacity-40 dark:bg-gray-800">
            {cover && <ShotImage shot={cover} eager />}
            <span className={`pointer-events-none absolute inset-x-0 bottom-0 ${cover ? 'h-2/3 bg-gradient-to-t from-black/70 to-transparent' : ''}`} />
            <span className={`absolute bottom-2.5 left-2.5 right-2.5 ${cover ? 'text-white' : 'text-gray-500 dark:text-gray-400'}`}>
              <span className="block text-sm font-black leading-none">{label}</span>
              <span className="mt-1 block text-micro font-semibold tabular-nums opacity-80">{formatNumber(month.total)}</span>
            </span>
            <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-1 bg-black/10"><span className="fp-grow-x block h-full origin-left bg-indigo-500" style={{ width: `${month.total / peak * 100}%` }} /></span>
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
              <span className="fp-tile relative block aspect-[3/4] overflow-hidden rounded-xl"><ShotImage shot={day.shots[0]} />
                {day.shots[0].favorite && <Heart aria-label={t('已收藏')} className="absolute right-1.5 top-1.5 h-3.5 w-3.5 fill-rose-500 text-rose-500 drop-shadow" />}
              </span>
              {day.shots.length > 1 && <span className="grid grid-cols-2 gap-1.5">
                {day.shots.slice(1, 5).map((shot, index, rest) => (
                  <span key={shot.id} className="fp-tile relative aspect-square overflow-hidden rounded-lg"><ShotImage shot={shot} />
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

export const RhythmCard: React.FC<{ rhythm: number[][]; average: string; className?: string; index: number }> = ({ rhythm, average, className = '', index }) => {
  const persona = rhythmPersona(rhythm);
  const max = Math.max(1, ...rhythm.flat());
  let peakCell = [-1, -1];
  rhythm.forEach((row, weekday) => row.forEach((value, hour) => { if (value === max && peakCell[0] < 0 && value > 0) peakCell = [weekday, hour]; }));
  if (!persona.total) return null;
  return (
    <Panel index={index} className={`p-4 md:p-5 ${className}`}>
      <div className="flex flex-col gap-5 lg:flex-row lg:items-stretch">
        <div className="min-w-0 flex-1">
          <PanelTitle icon={<Clock3 />} title={t('创作时钟')} />
          <div className="mt-4 grid items-center gap-y-1" style={{ gridTemplateColumns: '2.5rem repeat(24, minmax(0, 1fr))' }} role="img" aria-label={t('每周各时段的作品数')}>
            {rhythm.map((row, weekday) => (
              <React.Fragment key={weekday}>
                <span className="truncate text-micro text-gray-400 dark:text-gray-500">{formatWeekday(weekday)}</span>
                {row.map((value, hour) => {
                  const ratio = value / max;
                  const size = value ? 28 + 72 * Math.sqrt(ratio) : 0;
                  const isPeak = weekday === peakCell[0] && hour === peakCell[1];
                  return (
                    <span key={hour} title={t('{0} {1}:00 · {2} 张', [formatWeekday(weekday), String(hour).padStart(2, '0'), formatNumber(value)])} className="flex aspect-square items-center justify-center">
                      {value ? <span className={`fp-dot block rounded-full ${isPeak ? 'fp-pulse' : ''}`} style={{ width: `${size}%`, height: `${size}%`, background: `color-mix(in srgb, var(--nai-accent, #6366f1) ${Math.round(30 + 70 * ratio)}%, transparent)`, '--fp-i': hour + weekday } as React.CSSProperties} />
                        : <span className="block h-[3px] w-[3px] rounded-full bg-gray-300 dark:bg-gray-700" />}
                    </span>
                  );
                })}
              </React.Fragment>
            ))}
            <span />
            {Array.from({ length: 24 }, (_, hour) => <span key={hour} className="text-center text-micro tabular-nums text-gray-400 dark:text-gray-500">{hour % 6 === 0 ? hour : ''}</span>)}
          </div>
        </div>
        <aside className="grid flex-none grid-cols-2 gap-2 lg:w-64 lg:grid-cols-1 lg:grid-rows-[1fr_auto]">
          <div className="fp-persona col-span-2 flex items-center gap-4 overflow-hidden rounded-2xl p-4 lg:col-span-1">
            <span aria-hidden="true" className="fp-float flex h-14 w-14 flex-none items-center justify-center rounded-2xl bg-white/70 text-indigo-600 shadow-sm dark:bg-gray-900/50 dark:text-indigo-300 [&>svg]:h-7 [&>svg]:w-7">{persona.icon}</span>
            <span className="min-w-0">
              <span className="block text-2xl font-black leading-tight text-gray-900 dark:text-white">{persona.label}</span>
              <span className="mt-0.5 block text-sm font-bold tabular-nums text-indigo-600 dark:text-indigo-300">{String(persona.peakHour).padStart(2, '0')}:00</span>
            </span>
          </div>
          <div className="col-span-2 grid grid-cols-2 gap-2 lg:col-span-1">
            <span className="appearance-group flex items-center gap-2 rounded-xl bg-gray-50 px-3 py-2.5 dark:bg-gray-800/60" title={t('最常创作的日子')}>
              <CalendarDays aria-hidden="true" className="h-4 w-4 flex-none text-gray-400" />
              <span className="truncate text-sm font-bold text-gray-700 dark:text-gray-200">{formatWeekday(persona.peakWeekday)}</span>
            </span>
            <span className="appearance-group flex items-center gap-2 rounded-xl bg-gray-50 px-3 py-2.5 dark:bg-gray-800/60" title={t('日均 {0}', [average])}>
              <Sparkles aria-hidden="true" className="h-4 w-4 flex-none text-gray-400" />
              <span className="truncate text-sm font-bold tabular-nums text-gray-700 dark:text-gray-200">{average}</span>
            </span>
          </div>
        </aside>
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
  // 默认选中范围内最近一个有作品的日子，切换周期时重置。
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
          {selected ? <DayFilm day={selected} count={counts.get(selected) || 0} layout="grid" onOpenDay={onOpenDay} fallback={covers.get(selected)} />
            : <div className="flex h-full min-h-40 items-center justify-center text-gray-300 dark:text-gray-700"><CalendarDays className="h-10 w-10" /></div>}
        </Panel>
        {rhythm.length === 7 && <RhythmCard index={2} rhythm={rhythm} average={average} className="lg:col-span-12" />}
      </div>
    );
  }

  return (
    <div className="grid gap-4">
      <Panel index={0} className="hidden p-4 md:block md:p-5">
        <PanelTitle icon={<CalendarDays />} title={String(year)} count={formatNumber([...counts].reduce((sum, [key, value]) => key.startsWith(`${year}-`) ? sum + value : sum, 0))} action={<Legend />} className="mb-3" />
        <YearHeatmap year={year} counts={counts} covers={covers} selected={selected} onSelect={setSelected} />
        {selected && <div className="mt-4 border-t border-gray-100 pt-4 dark:border-gray-800"><DayFilm day={selected} count={counts.get(selected) || 0} layout="row" onOpenDay={onOpenDay} fallback={covers.get(selected)} /></div>}
      </Panel>
      <MonthWall year={year} counts={counts} covers={monthCovers} onDrill={onDrillMonth} />
      {rhythm.length === 7 && <RhythmCard index={2} rhythm={rhythm} average={average} />}
    </div>
  );
};
