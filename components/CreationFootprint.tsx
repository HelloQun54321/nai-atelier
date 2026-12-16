import React, { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { CalendarDays, Download, FlaskConical, Footprints, LayoutDashboard, Palette, Wrench } from 'lucide-react';
import { BackButton, EmptyState, PageSpinner, SegmentedControl, ToolbarButton, ToolbarSelect, WorkspaceChrome, WorkspaceToolbar } from './DesignSystem';
import { MobileOverflowMenu } from './MobileUI';
import { useKeepAliveScrollRestore } from './useKeepAliveScrollRestore';
import { collectionRevision, collectionSnapshot, ensureCollection, subscribeCollection } from '../services/collectionFavorites';
import { getNaiModelDisplayLabel } from '../services/naiModels';
import { t, useLanguage } from '../services/i18n';
import { getFootprintGallery, getUsageAssets, getUsageStats, type FootprintGallery, type UsageAssets, type UsageChainRow, type UsageRange, type UsageStats } from '../services/usageStats';
import { getUsageEventStats, type UsageEventStats } from '../services/usageEvents';
import { KeyUsageSection } from './KeyUsageSection';
import { promptAgentService, type PromptAgentSession } from '../services/promptAgent';
import { getCollectionBoardIds, sourceLabel } from '../services/inspirationUtils';
import { beginExportTarget } from '../services/exportLocation';
import { downloadFile } from '../services/fileDownload';
import type { PromptChain } from '../types';
import type { HistoryBrowseQuery } from '../services/historyBrowse';
import type { InspirationSourceType } from '../types';
import { FootprintOverview, type TrendPoint } from './footprint/FootprintOverview';
import { FootprintCalendar } from './footprint/FootprintCalendar';
import { FootprintRecipes } from './footprint/FootprintRecipes';
import { FootprintWorkshop, OPERATION_LABELS, type WorkshopData } from './footprint/FootprintWorkshop';
import {
  currentMonthKey, dayBounds, dayKey, dayKeyToTime, endOfWeek, formatDay, formatMonth, formatYearMonth, startOfWeek, useWideViewport,
} from './footprint/footprintShared';
import './footprint/footprint.css';

interface CreationFootprintProps {
  active?: boolean;
  chains: PromptChain[];
  chainsLoading?: boolean;
  chainsError?: string;
  onRetryChains?: () => void;
  onOpenHistory: (query?: HistoryBrowseQuery) => void;
  onOpenCollection: () => void;
  onOpenLab: () => void;
  onOpenRoll: () => void;
}

type Granularity = 'week' | 'month' | 'year';
type FootprintTab = 'overview' | 'calendar' | 'recipes' | 'workshop';
const GRANULARITIES: { id: Granularity; label: string }[] = [
  { id: 'week', label: '周' },
  { id: 'month', label: '月' },
  { id: 'year', label: '年' },
];
const TABS: { id: FootprintTab; label: string; icon: React.ReactNode }[] = [
  { id: 'overview', label: '概览', icon: <LayoutDashboard /> },
  { id: 'calendar', label: '日历', icon: <CalendarDays /> },
  { id: 'recipes', label: '配方', icon: <Palette /> },
  { id: 'workshop', label: '工坊', icon: <Wrench /> },
];
const TAB_KEY = 'nai_footprint_tab';

export const CreationFootprint: React.FC<CreationFootprintProps> = ({ active = true, chains, chainsLoading, chainsError, onRetryChains, onOpenHistory, onOpenCollection, onOpenLab, onOpenRoll }) => {
  const language = useLanguage();
  const wide = useWideViewport();
  const [tab, setTab] = useState<FootprintTab>(() => {
    const saved = localStorage.getItem(TAB_KEY);
    return TABS.some(item => item.id === saved) ? saved as FootprintTab : 'overview';
  });
  const [granularity, setGranularity] = useState<Granularity>(() => {
    const saved = localStorage.getItem('nai_footprint_granularity_v2');
    return saved === 'week' || saved === 'month' || saved === 'year' ? saved : 'year';
  });
  const [weekStart, setWeekStart] = useState(() => startOfWeek(Date.now()));
  const range: UsageRange = granularity === 'week' ? '7' : granularity === 'month' ? 'month' : 'all';
  const [stats, setStats] = useState<UsageStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const [gallery, setGallery] = useState<FootprintGallery | null>(null);
  const [galleryLoading, setGalleryLoading] = useState(true);
  const [galleryError, setGalleryError] = useState('');
  const [galleryReload, setGalleryReload] = useState(0);
  const [assets, setAssets] = useState<UsageAssets & { agent?: PromptAgentSession[] }>({});
  const [assetsLoading, setAssetsLoading] = useState(true);
  const [assetsError, setAssetsError] = useState('');
  const [collectionLoading, setCollectionLoading] = useState(true);
  const [collectionReady, setCollectionReady] = useState(() => Boolean(collectionRevision()));
  const [collectionError, setCollectionError] = useState('');
  const [agentLoading, setAgentLoading] = useState(true);
  const [eventStats, setEventStats] = useState<UsageEventStats | null>(null);
  const [keyUsageFirstAt, setKeyUsageFirstAt] = useState<number | null>(null);
  const [eventsLoading, setEventsLoading] = useState(true);
  const [eventsError, setEventsError] = useState('');
  const [selectedYear, setSelectedYear] = useState(() => {
    const saved = localStorage.getItem('nai_footprint_year');
    const current = String(new Date().getFullYear());
    if (saved === null) return current;
    if (saved === '') return '';
    return /^\d{4}$/.test(saved) && Number(saved) <= Number(current) ? saved : current;
  });
  const [selectedMonth, setSelectedMonth] = useState(() => {
    const saved = localStorage.getItem('nai_footprint_month');
    return saved && /^\d{4}-\d{2}$/.test(saved) && saved <= currentMonthKey() ? saved : currentMonthKey();
  });
  const requestRef = useRef(0);
  const eventsRequestRef = useRef<Promise<void>>(Promise.resolve());
  const scrollRef = useRef<HTMLDivElement>(null);
  const onScrollRestore = useKeepAliveScrollRestore(scrollRef, 'footprint');
  const collectionRevisionValue = useSyncExternalStore(subscribeCollection, collectionRevision, collectionRevision);
  useEffect(() => {
    if (collectionRevisionValue) { setCollectionReady(true); setCollectionError(''); }
  }, [collectionRevisionValue]);

  useEffect(() => { localStorage.setItem('nai_footprint_granularity_v2', granularity); }, [granularity]);
  useEffect(() => { localStorage.setItem('nai_footprint_month', selectedMonth); }, [selectedMonth]);
  useEffect(() => { localStorage.setItem('nai_footprint_year', selectedYear); }, [selectedYear]);
  useEffect(() => { localStorage.setItem(TAB_KEY, tab); }, [tab]);

  const changeTab = (next: FootprintTab) => {
    setTab(next);
    scrollRef.current?.scrollTo?.({ top: 0 });
  };

  const monthBounds = useMemo(() => {
    const [year, month] = selectedMonth.split('-').map(Number);
    return { start: new Date(year, month - 1, 1).getTime(), end: new Date(year, month, 1).getTime() - 1, days: new Date(year, month, 0).getDate() };
  }, [selectedMonth]);
  const yearBounds = useMemo(() => {
    const year = Number(selectedYear) || new Date().getFullYear();
    return { start: new Date(year, 0, 1).getTime(), end: new Date(year, 11, 31, 23, 59, 59, 999).getTime() };
  }, [selectedYear]);
  const rangeStart = range === '7' ? weekStart : range === 'month' ? monthBounds.start : selectedYear ? yearBounds.start : 0;
  const rangeEnd = range === '7' ? endOfWeek(weekStart) : range === 'month' ? monthBounds.end : selectedYear ? yearBounds.end : Date.now();

  // 先交付轻量 Key 用量，避免历史聚合与资产查询占满本地后端后才返回。
  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    setEventsLoading(true); setEventsError(''); setEventStats(null);
    eventsRequestRef.current = getUsageEventStats(range, controller.signal, selectedMonth, range === 'all' ? selectedYear || undefined : undefined, range === '7' ? { start: weekStart, end: endOfWeek(weekStart) } : undefined)
      .then(data => { if (!controller.signal.aborted) { setEventStats(data); setKeyUsageFirstAt(data.keyUsageFirstAt ?? null); } })
      .catch(() => { if (!controller.signal.aborted) setEventsError(t('用量读取失败，请重试')); })
      .finally(() => { if (!controller.signal.aborted) setEventsLoading(false); });
    return () => controller.abort();
  }, [active, range, selectedMonth, selectedYear, weekStart, reload]);

  // 统计数字先到先显示，随后再读图片层；图片失败不影响数字。
  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    const request = ++requestRef.current;
    setLoading(true); setError('');
    setGalleryLoading(true); setGalleryError('');
    const bounds = { start: rangeStart, end: rangeEnd };
    void eventsRequestRef.current.then(() => {
      if (controller.signal.aborted) return;
      return getUsageStats(range, controller.signal, selectedMonth, range === 'all' ? selectedYear || undefined : undefined, range === '7' ? { start: weekStart, end: endOfWeek(weekStart) } : undefined);
    })
      .then(data => {
        if (!data || controller.signal.aborted || request !== requestRef.current) return;
        setStats(data);
        setLoading(false);
        return getFootprintGallery(bounds, controller.signal)
          .then(result => { if (!controller.signal.aborted && request === requestRef.current) setGallery(result); })
          .catch(() => { if (!controller.signal.aborted && request === requestRef.current) { setGallery(null); setGalleryError(t('作品读取失败')); } })
          .finally(() => { if (!controller.signal.aborted && request === requestRef.current) setGalleryLoading(false); });
      })
      .catch(cause => {
        if (request !== requestRef.current || controller.signal.aborted) return;
        setError(cause instanceof Error ? cause.message : t('统计加载失败，请稍后重试'));
        setLoading(false); setGalleryLoading(false);
      });
    return () => controller.abort();
    // rangeStart/rangeEnd 由下列周期状态推导。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, range, selectedMonth, selectedYear, weekStart, reload, galleryReload]);

  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    const controller = new AbortController();
    setAgentLoading(true);
    setAssetsLoading(true); setAssetsError('');
    setCollectionLoading(true); setCollectionError('');
    void eventsRequestRef.current.then(() => {
      if (cancelled) return;
      return Promise.allSettled([
        getUsageAssets(controller.signal).then(summary => {
          if (!cancelled) setAssets(previous => ({ ...summary, agent: previous.agent }));
        }).catch(() => { if (!cancelled) setAssetsError(t('资产读取失败，请重试')); }).finally(() => { if (!cancelled) setAssetsLoading(false); }),
        promptAgentService.listSessions().catch(() => undefined).then(agent => {
          if (!cancelled) setAssets(previous => ({ ...previous, agent }));
        }).finally(() => { if (!cancelled) setAgentLoading(false); }),
        ensureCollection().then(() => { if (!cancelled) setCollectionReady(true); }).catch(() => { if (!cancelled) setCollectionError(t('收藏读取失败，请重试')); }).finally(() => { if (!cancelled) setCollectionLoading(false); }),
      ]);
    });
    return () => { cancelled = true; controller.abort(); };
  }, [active, reload]);

  const inRange = React.useCallback((time?: number) => range === 'all' && !selectedYear ? true : time === undefined || (time >= rangeStart && time <= rangeEnd), [range, selectedYear, rangeStart, rangeEnd]);

  const collectionStats = useMemo(() => {
    const items = collectionSnapshot().filter(item => !item.archived);
    const bySource = new Map<string, number>();
    const boards = new Set<string>();
    for (const item of items) {
      const source = item.sourceType || 'other';
      bySource.set(source, (bySource.get(source) || 0) + 1);
      getCollectionBoardIds(item).forEach(id => boards.add(id));
    }
    return { total: items.length, boards: boards.size, bySource: [...bySource].sort((left, right) => right[1] - left[1]) };
    // 快照由订阅修订号驱动重算。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [collectionRevisionValue, collectionReady, collectionLoading]);

  const chainStats = useMemo(() => ({
    style: chains.filter(chain => chain.type === 'style').length,
    character: chains.filter(chain => chain.type === 'character').length,
  }), [chains]);
  const chainPreviews = useMemo(() => {
    const map = new Map<string, string>();
    for (const chain of chains) {
      if (!chain.previewImage) continue;
      map.set(chain.id, chain.previewImage);
      if (chain.name && !map.has(chain.name)) map.set(chain.name, chain.previewImage);
    }
    return map;
  }, [chains]);

  const rollStats = useMemo(() => {
    const experiments = (assets.roll || []).filter(experiment => !experiment.archived && inRange(experiment.updatedAt));
    const candidates = experiments.flatMap(experiment => experiment.candidates).filter(candidate => inRange(candidate.createdAt));
    const top = experiments.map(experiment => {
      const scoped = experiment.candidates.filter(candidate => inRange(candidate.createdAt));
      return { id: experiment.id, name: experiment.name, candidates: scoped.length, saved: scoped.filter(candidate => candidate.savedChainId).length };
    }).sort((left, right) => right.candidates - left.candidates).slice(0, 5);
    return { experiments: experiments.length, candidates: candidates.length, saved: candidates.filter(candidate => candidate.savedChainId).length, top };
  }, [assets.roll, inRange]);

  const vibeStats = useMemo(() => {
    const vibeAssets = (assets.vibes || []).filter(asset => inRange(asset.createdAt));
    const encodings = vibeAssets.flatMap(asset => asset.encodings).filter(encoding => inRange(encoding.createdAt));
    const models = new Map<string, number>();
    for (const encoding of encodings) models.set(encoding.model, (models.get(encoding.model) || 0) + 1);
    return {
      assets: vibeAssets.length,
      encodings: encodings.length,
      groups: (assets.vibeGroups || []).filter(group => inRange(group.createdAt)).length,
      models: [...models].sort((left, right) => right[1] - left[1]).slice(0, 5),
    };
  }, [assets.vibes, assets.vibeGroups, inRange]);

  const agentStats = useMemo(() => {
    const sessions = (assets.agent || []).filter(session => inRange(session.updatedAt));
    const models = new Map<string, number>();
    for (const session of sessions) if (session.model) models.set(session.model, (models.get(session.model) || 0) + 1);
    return {
      sessions: sessions.length,
      messages: sessions.reduce((sum, session) => sum + (session.messageCount || 0), 0),
      models: [...models].sort((left, right) => right[1] - left[1]).slice(0, 5),
    };
  }, [assets.agent, inRange]);

  const generationOutcomes = useMemo(() => {
    const value = (action: string) => eventStats?.totals.find(row => row.category === 'generation' && row.action === action)?.count || 0;
    return { failed: value('failed'), cancelled: value('cancelled'), blocked: value('blocked') };
  }, [eventStats]);

  const groupedChains = useMemo(() => {
    const map = new Map<string, UsageChainRow>();
    for (const chain of stats?.chains || []) {
      const key = chain.name || chain.id;
      const current = map.get(key);
      if (current) {
        current.images += chain.images;
        current.lastAt = Math.max(current.lastAt, chain.lastAt);
      } else map.set(key, { ...chain });
    }
    return [...map.values()].sort((left, right) => right.images - left.images || right.lastAt - left.lastAt);
  }, [stats?.chains]);

  const availableYears = useMemo(() => [...new Set((stats?.daily || []).map(point => point.date.slice(0, 4)))].filter(year => Number(year) <= new Date().getFullYear()).sort().reverse(), [stats?.daily]);
  const activeYear = selectedYear || availableYears[0] || String(new Date().getFullYear());

  const trend = useMemo<TrendPoint[]>(() => {
    const counts = new Map((stats?.daily || []).map(point => [point.date, point.images]));
    const daily = (start: Date, length: number) => Array.from({ length }, (_, index) => {
      const date = new Date(start);
      date.setDate(date.getDate() + index);
      const key = dayKey(date);
      return { key, count: counts.get(key) || 0, label: formatDay(date.getTime()) };
    });
    if (range === '7') return daily(new Date(weekStart), 7);
    if (range === 'month') {
      const [year, month] = selectedMonth.split('-').map(Number);
      return daily(new Date(year, month - 1, 1), monthBounds.days);
    }
    const year = Number(activeYear);
    const monthly = Array.from({ length: 12 }, () => 0);
    for (const point of stats?.daily || []) if (point.date.startsWith(`${year}-`)) monthly[Number(point.date.slice(5, 7)) - 1] += point.images;
    return monthly.map((count, index) => ({ key: `${year}-${String(index + 1).padStart(2, '0')}`, count, label: formatMonth(new Date(year, index, 1)) }));
    // 语言切换需要重算月份/日期标签。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [range, weekStart, selectedMonth, monthBounds.days, activeYear, stats?.daily, language]);

  const openDay = (key: string) => {
    if (!key) return;
    const bounds = dayBounds(key);
    onOpenHistory({ from: bounds.from, to: bounds.to, sort: 'newest' });
  };
  const openTrend = (key: string) => {
    if (key.length === 7) {
      const [year, month] = key.split('-').map(Number);
      onOpenHistory({ from: new Date(year, month - 1, 1).getTime(), to: new Date(year, month, 1).getTime() - 1, sort: 'newest' });
      return;
    }
    openDay(key);
  };
  const openChain = (chain: UsageChainRow) => onOpenHistory({ ...(chain.name ? { search: chain.name } : { source: chain.id }), sort: 'newest' });
  const openArtist = (name: string) => onOpenHistory({ search: `artist:${name}`, sort: 'newest' });
  const openSearch = (text: string) => onOpenHistory({ search: text, sort: 'newest' });
  const openModel = (model: string) => onOpenHistory({ model, sort: 'newest' });
  const openOperation = (operation: string) => onOpenHistory({ operation, sort: 'newest' });
  const openFavorites = () => onOpenHistory({
    favoriteFilter: 'favorite',
    ...(rangeStart > 0 ? { from: rangeStart, to: rangeEnd } : {}),
    sort: 'newest',
  });
  const chainLabel = (chain: UsageChainRow) => chain.name || (chain.id === 'playground' ? t('生图实验室') : t('已移除的预设'));
  const drillMonth = (monthKey: string) => { setSelectedMonth(monthKey); setGranularity('month'); };

  const weekLabel = `${formatDay(weekStart)}–${formatDay(endOfWeek(weekStart))}`;
  const usagePeriod = granularity === 'week' ? weekLabel : granularity === 'month' ? formatYearMonth(selectedMonth) : selectedYear || t('全部年份');
  const heroLabel = granularity === 'week' ? weekLabel : granularity === 'month' ? formatMonth(new Date(monthBounds.start)) : selectedYear || '∞';
  const hasData = Boolean(stats && stats.totals.images > 0);

  const exportCsv = () => {
    if (!stats) return;
    const rows: string[][] = [['category', 'name', 'count', 'recent']];
    const push = (category: string, name: string, count: number, recent?: number) => rows.push([category, name, String(count), recent ? new Date(recent).toISOString() : '']);
    push('summary', 'works', stats.totals.images, stats.totals.lastAt || undefined);
    push('summary', 'active_days', stats.totals.activeDays);
    push('summary', 'streak', stats.totals.currentStreak);
    push('summary', 'history_favorites', stats.totals.favoriteImages);
    stats.chains.forEach(row => push('style_chain', chainLabel(row), row.images, row.lastAt));
    stats.artists.forEach(row => push('artist', row.name, row.images, row.lastAt));
    stats.characters.forEach(row => push('character', row.name, row.images, row.lastAt));
    stats.tags.forEach(row => push('tag', row.name, row.images));
    stats.models.forEach(row => push('model', getNaiModelDisplayLabel(row.model), row.images));
    stats.sizes.forEach(row => push('size', `${row.width}x${row.height}`, row.images));
    stats.steps.forEach(row => push('steps', String(row.steps), row.images));
    stats.operations.forEach(row => push('operation', t(OPERATION_LABELS[row.operation] || row.operation), row.images));
    collectionStats.bySource.forEach(([source, count]) => push('collection_source', sourceLabel(source as InspirationSourceType), count));
    rollStats.top.forEach(row => push('roll', row.name, row.candidates));
    vibeStats.models.forEach(([model, count]) => push('vibe_model', getNaiModelDisplayLabel(model), count));
    agentStats.models.forEach(([model, count]) => push('agent_model', model, count));
    eventStats?.keys?.forEach((row, index) => {
      const name = row.name || t('历史用量 {0}', [index + 1]);
      if (row.models.length) push('key_images', name, row.images);
      if (row.models.length || row.encodingAnlas > 0) {
        push('key_generation_anlas_estimate', name, row.generationAnlas);
        push('key_encoding_anlas_estimate', name, row.encodingAnlas);
        push('key_opus_images', name, row.opusImages);
        push('key_unknown_billing_images', name, row.unknownBillingImages);
      }
      if (row.lifetime) {
        push('key_cumulative_anlas_estimate', name, row.lifetime.anlasSpent);
        push('key_cumulative_opus_images', name, row.lifetime.opusImages);
      }
      row.models.forEach(model => push('key_model', `${name} · ${model.model}`, model.images));
    });
    rows[0].push('period');
    rows.slice(1).forEach(row => row.push(row[0].startsWith('key_cumulative_') ? t('累计（含旧版）') : row[0].startsWith('key_') ? usagePeriod : ''));
    const csv = '\uFEFF' + rows.map(row => row.map(cell => `"${cell.replaceAll('"', '""')}"`).join(',')).join('\r\n');
    const filename = `creation-footprint-${new Date().toISOString().slice(0, 10)}.csv`;
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const exportTarget = beginExportTarget();
    void downloadFile(blob, filename, exportTarget, { category: 'backups' }).catch(error => {
      if (error instanceof DOMException && error.name === 'AbortError') return;
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = filename;
      anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    });
  };

  const weekOptions = useMemo(() => {
    const current = startOfWeek(Date.now());
    const earliest = stats?.daily?.[0]?.date ? dayKeyToTime(stats.daily[0].date) : current;
    const first = Math.min(startOfWeek(earliest), startOfWeek(keyUsageFirstAt || current), current - 11 * 7 * 86400000);
    const values: number[] = [];
    for (let time = current; time >= first; time -= 7 * 86400000) values.push(time);
    if (weekStart <= current && !values.includes(weekStart)) values.push(weekStart);
    return [...new Set(values)].sort((left, right) => right - left);
  }, [stats?.daily, weekStart, keyUsageFirstAt]);
  const monthOptions = useMemo(() => {
    const now = new Date();
    const current = new Date(now.getFullYear(), now.getMonth(), 1);
    const historyFirst = stats?.daily?.[0]?.date ? dayKeyToTime(stats.daily[0].date) : current.getTime();
    const earliest = new Date(Math.min(historyFirst, keyUsageFirstAt || current.getTime()));
    const fallback = new Date(current.getFullYear(), current.getMonth() - 11, 1);
    const first = new Date(Math.min(new Date(earliest.getFullYear(), earliest.getMonth(), 1).getTime(), fallback.getTime()));
    const values: string[] = [];
    for (const cursor = new Date(current); cursor >= first; cursor.setMonth(cursor.getMonth() - 1)) {
      values.push(`${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, '0')}`);
    }
    if (selectedMonth <= currentMonthKey() && !values.includes(selectedMonth)) values.push(selectedMonth);
    return [...new Set(values)].sort().reverse();
  }, [stats?.daily, selectedMonth, keyUsageFirstAt]);
  const yearOptions = useMemo(() => {
    const current = new Date().getFullYear();
    const years = new Set(availableYears.map(Number));
    years.add(current);
    if (selectedYear) years.add(Number(selectedYear));
    if (keyUsageFirstAt) for (let year = new Date(keyUsageFirstAt).getFullYear(); year <= current; year++) years.add(year);
    return [...years].filter(year => year <= current).sort((left, right) => right - left);
  }, [availableYears, selectedYear, keyUsageFirstAt]);

  const periodPicker = granularity === 'week'
    ? <ToolbarSelect label="选择周" icon={<CalendarDays />} value={String(weekStart)} onChange={event => setWeekStart(Number(event.target.value))}>
      {weekOptions.map(time => <option key={time} value={time}>{formatDay(time)}–{formatDay(endOfWeek(time))}</option>)}
    </ToolbarSelect>
    : granularity === 'month'
      ? <ToolbarSelect label="选择月份" icon={<CalendarDays />} value={selectedMonth} onChange={event => { if (event.target.value) setSelectedMonth(event.target.value); }}>
        {monthOptions.map(month => <option key={month} value={month}>{formatYearMonth(month)}</option>)}
      </ToolbarSelect>
      : <ToolbarSelect label="选择年份" icon={<CalendarDays />} value={selectedYear} onChange={event => setSelectedYear(event.target.value)}>
        <option value="">{t('全部年份')}</option>
        {yearOptions.map(year => <option key={year} value={year}>{year}</option>)}
      </ToolbarSelect>;
  const periodControls = <>
    <SegmentedControl mode="buttons" className="fp-topbar-granularity" ariaLabel={t('统计粒度')} value={granularity} onChange={setGranularity} options={GRANULARITIES.map(item => ({ value: item.id, label: item.label }))} />
    {periodPicker}
  </>;

  const keyUsage = <KeyUsageSection rows={eventStats?.keys || []} period={usagePeriod} includeLifetime={range === 'all' && !selectedYear} loading={eventsLoading} error={eventsError} onRetry={() => setReload(value => value + 1)} />;
  const retry = () => setReload(value => value + 1);
  const assetAlerts = <>
    {assetsError && <p role="alert" className="mb-3 text-sm text-red-500">{assetsError} <button type="button" onClick={retry} className="underline">{t('重试')}</button></p>}
    {collectionError && <p role="alert" className="mb-3 text-sm text-red-500">{collectionError} <button type="button" onClick={retry} className="underline">{t('重试')}</button></p>}
    {chainsError && <p role="alert" className="mb-3 text-sm text-red-500">{t(chainsError)} {onRetryChains && <button type="button" onClick={onRetryChains} className="underline">{t('重试')}</button>}</p>}
  </>;
  const chainsKnown = !chainsLoading && !chainsError;
  const workshopData: WorkshopData = {
    chainStyle: chainsKnown ? chainStats.style : null,
    chainCharacter: chainsKnown ? chainStats.character : null,
    vibeAssets: assets.vibes ? vibeStats.assets : null,
    vibeEncodings: assets.vibes ? vibeStats.encodings : null,
    vibeGroups: assets.vibeGroups ? vibeStats.groups : null,
    rollExperiments: assets.roll ? rollStats.experiments : null,
    rollCandidates: assets.roll ? rollStats.candidates : null,
    rollSaved: assets.roll ? rollStats.saved : null,
    collectionTotal: collectionReady ? collectionStats.total : null,
    collectionBoards: collectionReady ? collectionStats.boards : null,
    agentSessions: assets.agent ? agentStats.sessions : null,
    agentMessages: assets.agent ? agentStats.messages : null,
    agentModels: agentStats.models,
    outcomes: eventsLoading || eventsError ? null : generationOutcomes,
    rollTop: assets.roll ? rollStats.top : null,
    rollLoading: assetsLoading,
    collectionSources: collectionReady ? collectionStats.bySource : null,
    collectionLoading,
    agentLoading,
  };

  const errorBanner = error && !loading && <div role="alert" className="mb-4 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300">
    <div className="flex flex-wrap items-center gap-3"><span className="min-w-0 flex-1">{error}</span><button type="button" onClick={retry} className="mobile-touch rounded-lg border border-current px-3 py-1 text-xs font-semibold">{t('重试')}</button></div>
  </div>;
  const emptyState = <div className="appearance-group rounded-2xl border border-gray-200 bg-white py-14 dark:border-gray-800 dark:bg-gray-850">
    <EmptyState icon={<Footprints className="h-8 w-8" />} title={t('还没有创作记录')} action={<div className="flex flex-wrap items-center justify-center gap-2"><ToolbarButton tone="primary" onClick={onOpenLab}><FlaskConical />{t('去实验室创作')}</ToolbarButton><ToolbarButton onClick={() => onOpenHistory({ sort: 'newest' })}>{t('打开历史')}</ToolbarButton></div>} />
  </div>;

  const historyPanel = (render: (data: UsageStats) => React.ReactNode) => {
    if (!stats) return error ? null : <PageSpinner label="正在读取创作记录…" fill={false} className="py-24" />;
    if (!hasData) return <div className="grid gap-4">{emptyState}{tab === 'overview' && keyUsage}</div>;
    return render(stats);
  };

  const panel = tab === 'workshop'
    ? <FootprintWorkshop keyUsage={keyUsage} stats={hasData ? stats : null} statsLoading={!stats && !error} data={workshopData} alerts={assetAlerts} onOpenModel={openModel} onOpenOperation={openOperation} onOpenRoll={onOpenRoll} onOpenCollection={onOpenCollection} />
    : tab === 'calendar'
      ? historyPanel(data => <FootprintCalendar granularity={granularity} stats={data} gallery={gallery} weekStart={weekStart} selectedMonth={selectedMonth} activeYear={activeYear} onOpenDay={openDay} onDrillMonth={drillMonth} />)
      : tab === 'recipes'
        ? historyPanel(data => <FootprintRecipes stats={data} gallery={gallery} chains={groupedChains} chainPreviews={chainPreviews} chainLabel={chainLabel} onOpenChain={openChain} onOpenArtist={openArtist} onOpenSearch={openSearch} />)
        : historyPanel(data => <FootprintOverview stats={data} gallery={gallery} galleryLoading={galleryLoading} galleryError={galleryError} onRetryGallery={() => setGalleryReload(value => value + 1)} periodLabel={heroLabel} trend={trend} onOpenDay={openDay} onOpenTrend={openTrend} onOpenFavorites={openFavorites} />);

  return (
    <div className="workspace-canvas flex h-full min-h-0 flex-1 flex-col overflow-hidden bg-gray-50 dark:bg-gray-900">
      <WorkspaceChrome>
        <WorkspaceToolbar>
          <BackButton label="返回生成历史" onClick={() => onOpenHistory({ sort: 'newest' })} className="mobile-touch md:hidden" />
          <SegmentedControl
            className="fp-topbar-seg"
            ariaLabel={t('创作足迹')}
            value={tab}
            onChange={changeTab}
            options={TABS.map(item => ({ value: item.id, title: t(item.label), label: <span className="inline-flex items-center gap-1.5"><span aria-hidden="true" className="inline-flex [&>svg]:h-3.5 [&>svg]:w-3.5">{item.icon}</span><span className="max-sm:sr-only">{t(item.label)}</span></span> }))}
          />
          <div className="ml-auto flex flex-none items-center gap-2">
            {wide && periodControls}
            <ToolbarButton aria-label={t('导出 CSV')} title={t('导出 CSV')} onClick={exportCsv} disabled={!stats || eventsLoading || Boolean(eventsError)} className="max-md:hidden !px-2.5">
              <Download /><span className="toolbar-responsive-label hidden 2xl:inline">CSV</span>
            </ToolbarButton>
            <ToolbarButton aria-label={t('打开历史')} title={t('打开历史')} onClick={() => onOpenHistory({ sort: 'newest' })} className="max-md:hidden !px-2.5">
              <Footprints /><span className="toolbar-responsive-label hidden xl:inline">{t('打开历史')}</span>
            </ToolbarButton>
            <MobileOverflowMenu className="md:hidden" items={[
              { label: '导出 CSV', icon: <Download />, disabled: !stats || eventsLoading || Boolean(eventsError), onClick: exportCsv },
              { label: '打开历史', icon: <Footprints />, onClick: () => onOpenHistory({ sort: 'newest' }) },
            ]} />
          </div>
        </WorkspaceToolbar>
      </WorkspaceChrome>
      <div ref={scrollRef} onScroll={onScrollRestore} className="workspace-scroll-viewport min-h-0 flex-1 overflow-y-scroll overscroll-contain px-3 pb-28 pt-3 md:px-6 md:pb-10 md:pt-5 2xl:px-10">
        <div className="mx-auto w-full max-w-[1920px]">
          {!wide && <div className="mb-3 flex items-center gap-2 [&>span:last-child]:min-w-0 [&>span:last-child]:flex-1">{periodControls}</div>}
          {errorBanner}
          <div key={tab} className="fp-panel-enter">{panel}</div>
        </div>
      </div>
    </div>
  );
};
