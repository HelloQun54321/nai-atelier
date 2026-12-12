import React, { useEffect, useId, useMemo, useState } from 'react';
import { Activity, CalendarDays, Crown, Flag, Flame, Heart, History, Image as ImageIcon, Sparkles } from 'lucide-react';
import { InlineSpinner } from '../DesignSystem';
import { t } from '../../services/i18n';
import type { FootprintGallery, FootprintShot, UsageStats } from '../../services/usageStats';
import { CountUp, MILESTONES, Panel, PanelTitle, ShotImage, dayKey, dayKeyToTime, formatFullDate, formatNumber, motionLevel, smoothPath } from './footprintShared';

export interface TrendPoint { key: string; count: number; label: string }

interface Props {
  stats: UsageStats;
  gallery: FootprintGallery | null;
  galleryLoading: boolean;
  galleryError: string;
  onRetryGallery: () => void;
  periodLabel: string;
  trend: TrendPoint[];
  onOpenDay: (key: string) => void;
  onOpenTrend: (key: string) => void;
}

/** 精选墙按张数换版式，7 张起为完整拼贴；首格大图慢速轮换其余收藏。 */
const WALL_LAYOUTS: Record<number, { columns: string; rows: string; areas: string }> = {
  1: { columns: '1fr', rows: '1fr', areas: '"a"' },
  2: { columns: '3fr 2fr', rows: '1fr', areas: '"a b"' },
  3: { columns: '3fr 2fr', rows: '1fr 1fr', areas: '"a b" "a c"' },
  4: { columns: '3fr 1fr 1fr', rows: '1fr 1fr', areas: '"a b b" "a c d"' },
  5: { columns: '3fr 1fr 1fr', rows: '1fr 1fr', areas: '"a b c" "a d e"' },
  6: { columns: 'repeat(6, minmax(0, 1fr))', rows: 'repeat(4, minmax(0, 1fr))', areas: '"a a a b b c" "a a a b b c" "a a a d e f" "a a a d e f"' },
  7: { columns: 'repeat(6, minmax(0, 1fr))', rows: 'repeat(4, minmax(0, 1fr))', areas: '"a a a b b c" "a a a b b d" "a a a e f f" "a a a g f f"' },
};
const AREAS = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];

const openShotDay = (shot: FootprintShot, onOpenDay: (key: string) => void) => onOpenDay(dayKey(new Date(shot.createdAt)));

const WallTile: React.FC<{ shot: FootprintShot; area: string; index: number; onOpenDay: (key: string) => void }> = ({ shot, area, index, onOpenDay }) => (
  <button
    type="button"
    style={{ gridArea: area, '--fp-i': index } as React.CSSProperties}
    onClick={() => openShotDay(shot, onOpenDay)}
    aria-label={t('打开 {0} 的作品', [formatFullDate(shot.createdAt)])}
    className="fp-tile fp-pop group relative min-h-0 overflow-hidden rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
  >
    <ShotImage shot={shot} eager />
    <span className="pointer-events-none absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-black/55 to-transparent opacity-0 transition-opacity duration-300 group-hover:opacity-100 group-focus-visible:opacity-100" />
    <span className="pointer-events-none absolute bottom-2 left-2.5 text-xs font-semibold text-white opacity-0 transition-opacity duration-300 group-hover:opacity-100 group-focus-visible:opacity-100">{formatFullDate(shot.createdAt)}</span>
    {shot.favorite && <Heart aria-label={t('已收藏')} className="absolute right-2 top-2 h-4 w-4 fill-rose-500 text-rose-500 drop-shadow" />}
  </button>
);

const HeroTile: React.FC<{ pool: FootprintShot[]; periodLabel: string; total: number; onOpenDay: (key: string) => void }> = ({ pool, periodLabel, total, onOpenDay }) => {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  useEffect(() => { setIndex(0); }, [pool]);
  useEffect(() => {
    if (pool.length < 2 || paused || motionLevel() !== 'full') return;
    const timer = window.setInterval(() => { if (document.visibilityState === 'visible') setIndex(value => (value + 1) % pool.length); }, 7000);
    return () => window.clearInterval(timer);
  }, [pool.length, paused]);
  const shot = pool[index % pool.length];
  const visible = new Set([index, (index + 1) % pool.length, (index + pool.length - 1) % pool.length]);
  return (
    <button
      type="button"
      style={{ gridArea: 'a' }}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      onClick={() => openShotDay(shot, onOpenDay)}
      aria-label={t('打开 {0} 的作品', [formatFullDate(shot.createdAt)])}
      className="fp-tile fp-pop group relative min-h-0 overflow-hidden rounded-2xl text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
    >
      {pool.map((item, itemIndex) => visible.has(itemIndex) && (
        <span key={item.id} aria-hidden={itemIndex !== index} className={`absolute inset-0 transition-opacity duration-[1400ms] ease-out ${itemIndex === index ? 'opacity-100' : 'opacity-0'}`}>
          <span className={`block h-full w-full ${itemIndex === index ? 'fp-kenburns' : ''}`}><ShotImage shot={item} eager /></span>
        </span>
      ))}
      <span className="pointer-events-none absolute inset-x-0 bottom-0 h-3/5 bg-gradient-to-t from-black/75 via-black/25 to-transparent" />
      <span className="pointer-events-none absolute bottom-0 left-0 right-0 flex items-end justify-between gap-4 p-5 md:p-7">
        <span className="min-w-0">
          <span className="fp-display block truncate text-5xl font-black leading-[0.9] tracking-tight text-white drop-shadow-lg md:text-7xl">{periodLabel}</span>
          <span className="mt-3 flex items-center gap-1.5 text-sm font-semibold text-white/85"><ImageIcon className="h-4 w-4" /><CountUp value={total} /></span>
        </span>
        {pool.length > 1 && <span aria-hidden="true" className="flex flex-none gap-1 pb-1">
          {pool.map((item, itemIndex) => <span key={item.id} className={`h-1.5 rounded-full bg-white transition-all duration-500 ${itemIndex === index ? 'w-5 opacity-100' : 'w-1.5 opacity-45'}`} />)}
        </span>}
      </span>
      {shot.favorite && <Heart aria-label={t('已收藏')} className="absolute right-3 top-3 h-5 w-5 fill-rose-500 text-rose-500 drop-shadow" />}
    </button>
  );
};

const HighlightWall: React.FC<Pick<Props, 'gallery' | 'galleryLoading' | 'galleryError' | 'onRetryGallery' | 'periodLabel' | 'onOpenDay'> & { total: number; className?: string }> = ({ gallery, galleryLoading, galleryError, onRetryGallery, periodLabel, onOpenDay, total, className = '' }) => {
  const shots = gallery?.highlights || [];
  const count = Math.min(7, shots.length);
  const layout = WALL_LAYOUTS[Math.max(1, count)];
  const pool = useMemo(() => [shots[0], ...shots.slice(7)].filter((shot): shot is FootprintShot => Boolean(shot)), [shots]);
  return (
    <section aria-label={t('精选')} className={`relative h-[min(115vw,520px)] min-w-0 lg:h-full lg:min-h-[560px] ${className}`}>
      {!shots.length ? (
        <div className="appearance-group flex h-full flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-gray-300 bg-gradient-to-br from-indigo-50 via-white to-rose-50 text-gray-400 dark:border-gray-700 dark:from-indigo-950/30 dark:via-gray-900 dark:to-rose-950/20">
          {galleryLoading ? <InlineSpinner label={t('正在读取作品…')} />
            : galleryError ? <><span className="text-sm">{galleryError}</span><button type="button" onClick={onRetryGallery} className="mobile-touch text-sm font-semibold text-indigo-600 dark:text-indigo-300">{t('重试')}</button></>
              : <>
                <span className="fp-display text-6xl font-black tracking-tight text-gray-300 dark:text-gray-700">{periodLabel}</span>
                <Sparkles className="h-6 w-6" />
              </>}
        </div>
      ) : (
        <div className="grid h-full gap-1.5 md:gap-2" style={{ gridTemplateColumns: layout.columns, gridTemplateRows: layout.rows, gridTemplateAreas: layout.areas }}>
          <HeroTile pool={pool} periodLabel={periodLabel} total={total} onOpenDay={onOpenDay} />
          {shots.slice(1, count).map((shot, index) => <WallTile key={shot.id} shot={shot} area={AREAS[index + 1]} index={index + 1} onOpenDay={onOpenDay} />)}
        </div>
      )}
    </section>
  );
};

const StatTile: React.FC<{ icon: React.ReactNode; label: string; value: number; suffix?: string; tone?: 'accent' | 'rose' | 'flame'; index: number; glow?: boolean }> = ({ icon, label, value, suffix, tone = 'accent', index, glow = false }) => (
  <Panel as="div" index={index} className={`flex min-h-[104px] flex-col justify-between overflow-hidden p-4 ${glow ? 'fp-glow' : ''}`}>
    <span className={`flex h-8 w-8 items-center justify-center rounded-xl [&>svg]:h-4 [&>svg]:w-4 ${tone === 'rose' ? 'bg-rose-50 text-rose-500 dark:bg-rose-950/40 dark:text-rose-300' : tone === 'flame' ? `bg-amber-50 text-amber-500 dark:bg-amber-950/40 dark:text-amber-300 ${glow ? 'fp-flicker' : ''}` : 'bg-indigo-50 text-indigo-600 dark:bg-indigo-950/50 dark:text-indigo-300'}`}>{icon}</span>
    <span className="mt-3 block">
      <span className="flex items-baseline gap-1">
        <CountUp value={value} className="text-3xl font-black leading-none tracking-tight text-gray-900 dark:text-white" />
        {suffix && <span className="text-sm font-bold text-gray-400">{suffix}</span>}
      </span>
      <span className="mt-1.5 block truncate text-xs font-medium text-gray-500 dark:text-gray-400">{label}</span>
    </span>
  </Panel>
);

const TrendCard: React.FC<{ points: TrendPoint[]; onOpen: (key: string) => void; average: string; index: number }> = ({ points, onOpen, average, index }) => {
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const [hovered, setHovered] = useState<number | null>(null);
  const max = Math.max(1, ...points.map(point => point.count));
  const width = 400, height = 120, padY = 12;
  const coords = points.map((point, pointIndex) => [
    points.length === 1 ? width / 2 : pointIndex / (points.length - 1) * width,
    height - padY - (point.count / max) * (height - padY * 2),
  ] as [number, number]);
  const line = smoothPath(coords, height);
  const peakIndex = points.findIndex(point => point.count === max && point.count > 0);
  const activePoint = hovered !== null ? points[hovered] : null;
  const dotIndex = hovered !== null ? hovered : peakIndex;
  const midPoint = points.length >= 5 ? points[Math.floor((points.length - 1) / 2)] : null;
  return (
    <Panel index={index} className="flex flex-1 flex-col p-4">
      <PanelTitle
        icon={<Activity />}
        title={t('趋势')}
        action={
          <span className="rounded-full bg-gray-100 px-2.5 py-0.5 text-micro font-semibold tabular-nums text-gray-600 dark:bg-gray-800 dark:text-gray-300">
            {activePoint ? `${activePoint.label} · ${formatNumber(activePoint.count)}` : t('日均 {0}', [average])}
          </span>
        }
      />
      <div className="relative mt-3 h-32 min-h-[120px] flex-1" onMouseLeave={() => setHovered(null)}>
        {/* 用 clip-path 整体从左向右扫入，避免 pathLength + stroke-dasharray 在扁平贝塞尔处断线。 */}
        <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" className="fp-reveal-x absolute inset-0 h-full w-full overflow-visible" role="img" aria-label={t('作品数量走势')}>
          <defs>
            <linearGradient id={`${id}-fill`} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0" style={{ stopColor: 'var(--nai-accent, #6366f1)', stopOpacity: 0.28 }} />
              <stop offset="1" style={{ stopColor: 'var(--nai-accent, #6366f1)', stopOpacity: 0.02 }} />
            </linearGradient>
          </defs>
          {line && <path d={`${line} L ${width} ${height - padY} L 0 ${height - padY} Z`} fill={`url(#${id}-fill)`} />}
          {line && <path d={line} fill="none" vectorEffect="non-scaling-stroke" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" style={{ stroke: 'var(--nai-accent, #6366f1)' }} />}
        </svg>
        {dotIndex >= 0 && coords[dotIndex] && (
          <span
            aria-hidden="true"
            className={`pointer-events-none absolute h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-indigo-500 transition-[left,top] duration-150 dark:border-gray-850 ${hovered === null ? 'fp-pulse' : 'scale-125'}`}
            style={{ left: `${coords[dotIndex][0] / width * 100}%`, top: `${coords[dotIndex][1] / height * 100}%` }}
          />
        )}
        <div className="absolute inset-0 flex">
          {points.map((point, pointIndex) => (
            <button
              key={point.key}
              type="button"
              onMouseEnter={() => setHovered(pointIndex)}
              onFocus={() => setHovered(pointIndex)}
              onBlur={() => setHovered(null)}
              onClick={() => onOpen(point.key)}
              title={t('{0} · {1} 张', [point.label, formatNumber(point.count)])}
              aria-label={t('{0} · {1} 张', [point.label, formatNumber(point.count)])}
              className="group relative h-full min-w-0 flex-1 focus-visible:outline-none"
            >
              <span className={`absolute inset-y-1 left-1/2 w-px -translate-x-1/2 transition-colors ${hovered === pointIndex ? 'bg-indigo-500/35' : 'bg-transparent'}`} />
            </button>
          ))}
        </div>
      </div>
      <div className="mt-2 flex items-center justify-between text-micro text-gray-400 dark:text-gray-500">
        <span>{points[0]?.label}</span>
        {midPoint && <span>{midPoint.label}</span>}
        <span>{points.at(-1)?.label}</span>
      </div>
    </Panel>
  );
};

const PeakCard: React.FC<{ peak: NonNullable<FootprintGallery['peak']>; onOpenDay: (key: string) => void; index: number }> = ({ peak, onOpenDay, index }) => {
  const shown = peak.shots.slice(0, 4);
  const rest = peak.images - shown.length;
  return (
    <Panel index={index} className="flex-none p-4">
      <PanelTitle icon={<Crown />} title={t('最高产的一天')} action={<span className="text-xs font-semibold text-gray-500 dark:text-gray-400">{formatFullDate(dayKeyToTime(peak.date))}</span>} />
      <button type="button" onClick={() => onOpenDay(peak.date)} aria-label={t('打开 {0} 的作品', [formatFullDate(dayKeyToTime(peak.date))])} className="group mt-3 flex w-full items-stretch gap-3 text-left focus-visible:outline-none">
        <span className="flex flex-none flex-col justify-center">
          <CountUp value={peak.images} className="text-4xl font-black leading-none tracking-tight text-gray-900 dark:text-white" />
          <span className="mt-1 text-xs font-medium text-gray-400">{t('张')}</span>
        </span>
        <span className="grid min-w-0 flex-1 grid-cols-4 gap-1.5">
          {shown.map((shot, shotIndex) => (
            <span key={shot.id} className="fp-tile relative aspect-square overflow-hidden rounded-lg ring-indigo-500 group-focus-visible:ring-2">
              <ShotImage shot={shot} eager />
              {shotIndex === shown.length - 1 && rest > 0 && <span className="absolute inset-0 flex items-center justify-center bg-black/50 text-sm font-bold text-white">+{formatNumber(rest)}</span>}
            </span>
          ))}
        </span>
      </button>
    </Panel>
  );
};

const ProgressRing: React.FC<{ value: number }> = ({ value }) => {
  const radius = 24, circumference = 2 * Math.PI * radius;
  return (
    <svg viewBox="0 0 60 60" className="h-16 w-16 -rotate-90" aria-hidden="true">
      <circle cx="30" cy="30" r={radius} fill="none" strokeWidth="5" className="stroke-indigo-100 dark:stroke-indigo-950/80" />
      <circle cx="30" cy="30" r={radius} fill="none" strokeWidth="5" strokeLinecap="round" className="fp-ring" style={{ stroke: 'var(--nai-accent, #6366f1)', strokeDasharray: circumference, '--fp-ring-from': circumference, strokeDashoffset: circumference * (1 - value) } as React.CSSProperties} />
    </svg>
  );
};

const Milestones: React.FC<{ gallery: FootprintGallery; onOpenDay: (key: string) => void; className?: string; index: number }> = ({ gallery, onOpenDay, className = '', index }) => {
  const next = MILESTONES.find(value => value > gallery.total);
  const previous = [...MILESTONES].reverse().find(value => value <= gallery.total) || 0;
  const progress = next ? (gallery.total - previous) / Math.max(1, next - previous) : 1;
  if (!gallery.milestones.length) return null;
  const totalCards = gallery.milestones.length + (next ? 1 : 0);
  // 卡片数 <= 9 时直接自适应等分铺满整行，彻底消除大屏右侧留白；超出再横滚。
  const fitRow = totalCards <= 9;
  const listClass = fitRow
    ? 'mt-3 grid grid-cols-3 gap-2.5 sm:grid-cols-4 md:grid-cols-5 lg:[grid-template-columns:repeat(var(--fp-cols),minmax(0,1fr))]'
    : 'fp-scroll-x mt-3 flex snap-x gap-2.5 overflow-x-auto pb-1';
  const itemClass = fitRow ? 'fp-rise min-w-0' : 'fp-rise w-28 flex-none snap-start md:w-32 2xl:w-36';
  return (
    <Panel index={index} className={`p-4 ${className}`}>
      <PanelTitle icon={<Flag />} title={t('里程碑')} count={formatNumber(gallery.total)} />
      <ol className={listClass} style={fitRow ? { '--fp-cols': Math.max(4, totalCards) } as React.CSSProperties : undefined}>
        {gallery.milestones.map((milestone, milestoneIndex) => (
          <li key={milestone.index} className={itemClass} style={{ '--fp-i': milestoneIndex + 2 } as React.CSSProperties}>
            <button type="button" onClick={() => openShotDay(milestone.shot, onOpenDay)} aria-label={t('第 {0} 张 · {1}', [formatNumber(milestone.index), formatFullDate(milestone.shot.createdAt)])} className="fp-tile group block w-full text-left focus-visible:outline-none">
              <span className="relative block aspect-[3/4] overflow-hidden rounded-xl ring-indigo-500 group-focus-visible:ring-2">
                <ShotImage shot={milestone.shot} eager={milestoneIndex < 9} />
                <span className="absolute left-2 top-2 rounded-full bg-black/60 px-2 py-0.5 text-xs font-black tabular-nums text-white">#{formatNumber(milestone.index)}</span>
              </span>
              <span className="mt-1.5 block truncate text-micro font-medium text-gray-500 dark:text-gray-400">{formatFullDate(milestone.shot.createdAt)}</span>
            </button>
          </li>
        ))}
        {next && <li className={itemClass} style={{ '--fp-i': gallery.milestones.length + 2 } as React.CSSProperties}>
          <div className="fp-persona appearance-group flex aspect-[3/4] flex-col items-center justify-center gap-2 rounded-xl border border-indigo-200/70 p-3 text-center dark:border-indigo-900/60">
            <div className="relative flex items-center justify-center">
              <ProgressRing value={progress} />
              <span className="absolute text-xs font-black tabular-nums text-indigo-600 dark:text-indigo-300">{Math.round(progress * 100)}%</span>
            </div>
            <span className="text-base font-black tabular-nums text-gray-800 dark:text-gray-100">#{formatNumber(next)}</span>
            <span className="text-micro font-semibold tabular-nums text-gray-500 dark:text-gray-400">{t('还差 {0}', [formatNumber(next - gallery.total)])}</span>
          </div>
        </li>}
      </ol>
    </Panel>
  );
};

const MemoryCard: React.FC<{ memory: NonNullable<FootprintGallery['memory']>; onOpenDay: (key: string) => void; className?: string; index: number }> = ({ memory, onOpenDay, className = '', index }) => {
  const cards = memory.shots.slice(0, 3);
  const angles = [[-9, -34], [8, 34], [0, 0]];
  return (
    <Panel index={index} className={`flex flex-col overflow-hidden p-4 ${className}`}>
      <PanelTitle icon={<History />} title={t('{0} 年前的今天', [memory.yearsAgo])} action={<span className="text-xs font-semibold text-gray-500 dark:text-gray-400">{formatFullDate(dayKeyToTime(memory.date))}</span>} />
      <button type="button" onClick={() => onOpenDay(memory.date)} aria-label={t('打开 {0} 的作品', [formatFullDate(dayKeyToTime(memory.date))])} className="fp-fan group relative mt-3 min-h-[200px] w-full flex-1 focus-visible:outline-none">
        {cards.slice().reverse().map((shot, reversedIndex) => {
          const position = cards.length - 1 - reversedIndex;
          const [rotate, shift] = cards.length === 1 ? [0, 0] : angles[position + (3 - cards.length)];
          return <span key={shot.id} className="fp-fan-card absolute left-1/2 top-1/2 aspect-[3/4] h-[88%] overflow-hidden rounded-xl shadow-xl ring-1 ring-black/5 dark:ring-white/10" style={{ '--fp-r': `${rotate}deg`, '--fp-x': `${shift}%` } as React.CSSProperties}>
            <ShotImage shot={shot} eager />
          </span>;
        })}
      </button>
    </Panel>
  );
};

export const FootprintOverview: React.FC<Props> = ({ stats, gallery, galleryLoading, galleryError, onRetryGallery, periodLabel, trend, onOpenDay, onOpenTrend }) => {
  const totals = stats.totals;
  const average = totals.activeDays > 0 ? (totals.images / totals.activeDays).toFixed(1) : '0';
  const memory = gallery?.memory;
  const hasMilestones = Boolean(gallery?.milestones.length);
  return (
    <div className="grid gap-4 lg:grid-cols-12 lg:items-stretch">
      <HighlightWall className="lg:col-span-7 xl:col-span-8" gallery={gallery} galleryLoading={galleryLoading} galleryError={galleryError} onRetryGallery={onRetryGallery} periodLabel={periodLabel} onOpenDay={onOpenDay} total={totals.images} />
      <div className="flex min-w-0 flex-col gap-3.5 lg:col-span-5 xl:col-span-4">
        <div className="grid flex-none grid-cols-2 gap-3">
          <StatTile index={1} icon={<ImageIcon />} label={t('作品总数')} value={totals.images} />
          <StatTile index={2} icon={<CalendarDays />} label={t('活跃天数')} value={totals.activeDays} />
          <StatTile index={3} icon={<Flame />} label={t('连续创作')} value={totals.currentStreak} suffix={t('天')} tone="flame" glow={totals.currentStreak >= 3} />
          <StatTile index={4} icon={<Heart />} label={t('历史收藏')} value={totals.favoriteImages} tone="rose" />
        </div>
        <TrendCard index={5} points={trend} onOpen={onOpenTrend} average={average} />
        {gallery?.peak && <PeakCard index={6} peak={gallery.peak} onOpenDay={onOpenDay} />}
      </div>
      {gallery && hasMilestones && <Milestones index={7} gallery={gallery} onOpenDay={onOpenDay} className={memory ? 'lg:col-span-8' : 'lg:col-span-12'} />}
      {memory && <MemoryCard index={8} memory={memory} onOpenDay={onOpenDay} className={hasMilestones ? 'lg:col-span-4' : 'lg:col-span-12'} />}
    </div>
  );
};
