import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Moon, MoonStar, Sun, Sunrise, Sunset, CloudSun } from 'lucide-react';
import { SmartImage } from '../SmartImage';
import { getLanguage, t } from '../../services/i18n';
import type { FootprintShot } from '../../services/usageStats';

/** 历史保存时已预热 960 缩略图，足迹沿用同一档，打开即命中缓存。 */
export const FOOTPRINT_THUMB = 'thumb-960' as const;
export const DAY_MS = 86400000;
export const MILESTONES = [1, 100, 500, 1000, 2000, 3000, 5000, 10000, 20000, 30000, 50000, 100000];

export const dayKey = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
export const dayKeyToTime = (key: string) => {
  const [year, month, day] = key.split('-').map(Number);
  return new Date(year, month - 1, day).getTime();
};
export const startOfDay = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
export const startOfWeek = (time: number) => {
  const date = new Date(time);
  date.setHours(0, 0, 0, 0);
  date.setDate(date.getDate() - ((date.getDay() + 6) % 7));
  return date.getTime();
};
export const endOfWeek = (time: number) => startOfDay(new Date(startOfWeek(time) + 6 * DAY_MS)) + DAY_MS - 1;
export const currentMonthKey = () => {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
};
export const dayBounds = (key: string) => {
  const [year, month, day] = key.split('-').map(Number);
  return { from: new Date(year, month - 1, day).getTime(), to: new Date(year, month - 1, day + 1).getTime() - 1 };
};

export const formatNumber = (value: number) => value.toLocaleString(getLanguage());
export const formatDay = (timestamp: number) => timestamp
  ? new Intl.DateTimeFormat(getLanguage(), { month: 'short', day: 'numeric' }).format(new Date(timestamp))
  : t('暂无');
export const formatFullDate = (timestamp: number) => new Intl.DateTimeFormat(getLanguage(), { year: 'numeric', month: 'short', day: 'numeric' }).format(new Date(timestamp));
export const formatMonth = (date: Date) => new Intl.DateTimeFormat(getLanguage(), { month: 'short' }).format(date);
export const formatYearMonth = (value: string) => {
  const [year, month] = value.split('-').map(Number);
  return new Intl.DateTimeFormat(getLanguage(), { year: 'numeric', month: 'long' }).format(new Date(year, month - 1, 1));
};
/** 周一起 0–6。2024-01-01 恰为周一。 */
export const formatWeekday = (index: number, style: 'narrow' | 'short' = 'short') => new Intl.DateTimeFormat(getLanguage(), { weekday: style }).format(new Date(2024, 0, 1 + index));

/** 动效档：跟随外观设置与系统「减少动态效果」，未声明时按关闭处理。 */
export const motionLevel = (): 'full' | 'reduced' | 'off' => {
  if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return 'off';
  const value = typeof document === 'undefined' ? undefined : document.documentElement.dataset.motion;
  return value === 'full' || value === 'reduced' ? value : 'off';
};

const wideQuery = '(min-width: 768px)';
const subscribeWide = (listener: () => void) => {
  const query = window.matchMedia?.(wideQuery);
  query?.addEventListener?.('change', listener);
  return () => query?.removeEventListener?.('change', listener);
};
/** 顶栏放得下周期选择时为 true；缺少 matchMedia 的环境按桌面处理。 */
export const useWideViewport = () => useSyncExternalStore(subscribeWide, () => window.matchMedia?.(wideQuery).matches ?? true, () => true);

/** 数字滚动到位；动效关闭时直接显示终值。 */
export const CountUp: React.FC<{ value: number; className?: string }> = ({ value, className = '' }) => {
  const [shown, setShown] = useState(() => motionLevel() === 'full' ? 0 : value);
  const current = useRef(shown);
  useEffect(() => {
    if (motionLevel() !== 'full' || typeof requestAnimationFrame !== 'function') { current.current = value; setShown(value); return; }
    const from = current.current, started = performance.now(), duration = 900;
    let frame = 0;
    const tick = (now: number) => {
      const progress = Math.min(1, (now - started) / duration);
      const next = Math.round(from + (value - from) * (1 - Math.pow(1 - progress, 3)));
      current.current = next;
      setShown(next);
      if (progress < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value]);
  return <span className={`tabular-nums ${className}`}>{formatNumber(shown)}</span>;
};

export const ShotImage: React.FC<{ shot: FootprintShot; eager?: boolean; className?: string; onError?: () => void }> = ({ shot, eager = false, className = '', onError }) => (
  <SmartImage
    src={shot.imageUrl}
    thumbnailVariant={FOOTPRINT_THUMB}
    eager={eager}
    alt={t('作品 · {0}', [formatFullDate(shot.createdAt)])}
    className={`fp-img h-full w-full object-cover object-[50%_24%] ${className}`}
    containerClassName="relative h-full w-full overflow-hidden bg-gray-100 dark:bg-gray-800"
    onError={onError}
  />
);

/** 浮起卡片面：沿用全站外观预设的卡片材质。 */
export const Panel: React.FC<React.HTMLAttributes<HTMLElement> & { index?: number; as?: 'section' | 'div' }> = ({ index = 0, as = 'section', className = '', style, children, ...props }) => {
  const Element = as;
  return <Element
    {...props}
    style={{ '--fp-i': index, ...style } as React.CSSProperties}
    className={`fp-rise appearance-card appearance-group relative min-w-0 rounded-2xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-850 ${className}`}
  >{children}</Element>;
};

export const PanelTitle: React.FC<{ icon: React.ReactNode; title: string; count?: React.ReactNode; action?: React.ReactNode; className?: string }> = ({ icon, title, count, action, className = '' }) => (
  <div className={`flex min-w-0 items-center gap-2 ${className}`}>
    <span aria-hidden="true" className="flex h-7 w-7 flex-none items-center justify-center rounded-lg bg-indigo-50 text-indigo-600 dark:bg-indigo-950/50 dark:text-indigo-300 [&>svg]:h-3.5 [&>svg]:w-3.5">{icon}</span>
    <h2 className="min-w-0 truncate text-sm font-bold text-gray-800 dark:text-gray-100">{title}</h2>
    {count !== undefined && count !== null && <span className="flex-none text-xs font-semibold tabular-nums text-gray-400 dark:text-gray-500">{count}</span>}
    {action && <span className="ml-auto flex flex-none items-center">{action}</span>}
  </div>
);

/** 按用户自己的活跃日分布分档：生图一天几十上百张，固定阈值会让整张热力图同色。 */
export const heatScale = (counts: number[]) => {
  const active = counts.filter(count => count > 0).sort((left, right) => left - right);
  const at = (ratio: number) => active.length ? active[Math.min(active.length - 1, Math.floor(ratio * (active.length - 1)))] : 0;
  const [first, second, third] = [at(0.25), at(0.5), at(0.8)];
  return (count: number) => count <= 0 ? 0 : count <= first ? 1 : count <= second ? 2 : count <= third ? 3 : 4;
};

export interface RhythmPersona { total: number; peakHour: number; peakWeekday: number; hours: number[]; weekdays: number[]; label: string; icon: React.ReactNode }
export const rhythmPersona = (rhythm: number[][]): RhythmPersona => {
  const hours = Array.from({ length: 24 }, (_, hour) => rhythm.reduce((sum, row) => sum + (row[hour] || 0), 0));
  const weekdays = rhythm.map(row => row.reduce((sum, value) => sum + value, 0));
  const total = weekdays.reduce((sum, value) => sum + value, 0);
  const peakHour = hours.indexOf(Math.max(...hours));
  const peakWeekday = weekdays.indexOf(Math.max(...weekdays));
  const [label, icon] = peakHour < 5 ? [t('深夜'), <Moon key="icon" />]
    : peakHour < 9 ? [t('清晨'), <Sunrise key="icon" />]
      : peakHour < 12 ? [t('上午'), <Sun key="icon" />]
        : peakHour < 18 ? [t('午后'), <CloudSun key="icon" />]
          : peakHour < 21 ? [t('傍晚'), <Sunset key="icon" />]
            : [t('夜晚'), <MoonStar key="icon" />];
  return { total, peakHour, peakWeekday, hours, weekdays, label, icon };
};

/** Fritsch–Carlson 单调三次插值：零段与陡升过渡平滑、绝不过冲或折角。 */
export const smoothPath = (points: [number, number][], height: number) => {
  const n = points.length;
  if (!n) return '';
  if (n === 1) return `M 0 ${points[0][1]} L 400 ${points[0][1]}`;
  const dx: number[] = [];
  const slope: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    const span = Math.max(1e-6, points[i + 1][0] - points[i][0]);
    dx.push(span);
    slope.push((points[i + 1][1] - points[i][1]) / span);
  }
  const tangent = new Array<number>(n).fill(0);
  tangent[0] = slope[0];
  tangent[n - 1] = slope[n - 2];
  for (let i = 1; i < n - 1; i++) {
    if (slope[i - 1] * slope[i] <= 0) tangent[i] = 0;
    else tangent[i] = (slope[i - 1] + slope[i]) / 2;
  }
  for (let i = 0; i < n - 1; i++) {
    if (Math.abs(slope[i]) < 1e-6) {
      tangent[i] = 0;
      tangent[i + 1] = 0;
    } else {
      const a = tangent[i] / slope[i];
      const b = tangent[i + 1] / slope[i];
      const norm = a * a + b * b;
      if (norm > 9) {
        const scale = 3 / Math.sqrt(norm);
        tangent[i] = scale * a * slope[i];
        tangent[i + 1] = scale * b * slope[i];
      }
    }
  }
  const clamp = (value: number) => Math.max(2, Math.min(height - 2, value));
  let path = `M ${points[0][0].toFixed(2)} ${points[0][1].toFixed(2)}`;
  for (let i = 0; i < n - 1; i++) {
    const [x1, y1] = points[i];
    const [x2, y2] = points[i + 1];
    const h = dx[i] / 3;
    const cx1 = x1 + h;
    const cy1 = clamp(y1 + tangent[i] * h);
    const cx2 = x2 - h;
    const cy2 = clamp(y2 - tangent[i + 1] * h);
    path += ` C ${cx1.toFixed(2)} ${cy1.toFixed(2)} ${cx2.toFixed(2)} ${cy2.toFixed(2)} ${x2.toFixed(2)} ${y2.toFixed(2)}`;
  }
  return path;
};
