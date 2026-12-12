import React, { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import {
  ArrowRight, CalendarDays, ChevronDown, Download, Footprints, KeyRound, Layers, Sparkles,
} from 'lucide-react';
import { BackButton, EmptyState, InlineSpinner, SegmentedControl, ToolbarButton, WorkspaceChrome, WorkspaceToolbar } from './DesignSystem';
import { MobileOverflowMenu } from './MobileUI';
import { useKeepAliveScrollRestore } from './useKeepAliveScrollRestore';
import { collectionRevision, collectionSnapshot, ensureCollection, subscribeCollection } from '../services/collectionFavorites';
import { getNaiModelDisplayLabel } from '../services/naiModels';
import { getLanguage, t, useLanguage } from '../services/i18n';
import { getUsageAssets, getUsageStats, type UsageAssets, type UsageChainRow, type UsageRange, type UsageStats } from '../services/usageStats';
import { getUsageEventStats, type UsageEventStats } from '../services/usageEvents';
import { KeyUsageSection } from './KeyUsageSection';
import { ChronicleMasthead } from './footprint/ChronicleMasthead';
import { LivingHeatmapStudio } from './footprint/LivingHeatmapStudio';
import { AestheticHallOfFame } from './footprint/AestheticHallOfFame';
import { WarehousePanel } from './footprint/WarehousePanel';
import { promptAgentService, type PromptAgentSession } from '../services/promptAgent';
import { getCollectionBoardIds, sourceLabel } from '../services/inspirationUtils';
import type { InspirationSourceType, PromptChain } from '../types';
import type { HistoryBrowseQuery } from '../services/historyBrowse';
import './footprint/creationFootprint.css';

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
type FootprintTab = 'chronicle' | 'billing' | 'warehouse';

const GRANULARITIES: { id: Granularity; label: string }[] = [
  { id: 'week', label: '周' },
  { id: 'month', label: '月' },
  { id: 'year', label: '年' },
];

const OPERATION_LABELS: Record<string, string> = {
  'text-to-image': '文生图',
  'image-to-image': '图生图',
  img2img: '图生图',
  inpaint: '局部重绘',
  outpaint: '扩图',
};

const startOfDay = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
const formatDay = (timestamp: number) => {
  if (!timestamp) return t('暂无');
  return new Intl.DateTimeFormat(getLanguage(), { month: 'short', day: 'numeric' }).format(new Date(timestamp));
};
const formatNumber = (value: number) => value.toLocaleString(getLanguage());
const formatYearMonth = (value: string) => {
  const [year, month] = value.split('-').map(Number);
  return new Intl.DateTimeFormat(getLanguage(), { year: 'numeric', month: 'long' }).format(new Date(year, month - 1, 1));
};
const currentMonthKey = () => {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
};
const startOfWeek = (time: number) => {
  const date = new Date(time);
  date.setHours(0, 0, 0, 0);
  date.setDate(date.getDate() - ((date.getDay() + 6) % 7));
  return date.getTime();
};
const endOfWeek = (time: number) => startOfDay(new Date(startOfWeek(time) + 6 * 86400000)) + 86400000 - 1;
const dayKeyToTime = (key: string) => {
  const [year, month, day] = key.split('-').map(Number);
  return new Date(year, month - 1, day).getTime();
};

export const CreationFootprint: React.FC<CreationFootprintProps> = ({
  active = true,
  chains,
  chainsLoading,
  chainsError,
  onRetryChains,
  onOpenHistory,
  onOpenCollection,
  onOpenLab,
  onOpenRoll,
}) => {
  useLanguage();
  const [activeTab, setActiveTab] = useState<FootprintTab>('chronicle');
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

  // 先交付轻量 Key 用量，避免历史聚合与资产查询占满本地后端后才返回。
  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    setEventsLoading(true); setEventsError(''); setEventStats(null);
    eventsRequestRef.current = getUsageEventStats(
      range,
      controller.signal,
      selectedMonth,
      range === 'all' ? selectedYear || undefined : undefined,
      range === '7' ? { start: weekStart, end: endOfWeek(weekStart) } : undefined,
    )
      .then(data => { if (!controller.signal.aborted) { setEventStats(data); setKeyUsageFirstAt(data.keyUsageFirstAt ?? null); } })
      .catch(() => { if (!controller.signal.aborted) setEventsError(t('用量读取失败，请重试')); })
      .finally(() => { if (!controller.signal.aborted) setEventsLoading(false); });
    return () => controller.abort();
  }, [active, range, selectedMonth, selectedYear, weekStart, reload]);

  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    const request = ++requestRef.current;
    setLoading(true); setError('');
    void eventsRequestRef.current.then(() => {
      if (controller.signal.aborted) return;
      return getUsageStats(
        range,
        controller.signal,
        selectedMonth,
        range === 'all' ? selectedYear || undefined : undefined,
        range === '7' ? { start: weekStart, end: endOfWeek(weekStart) } : undefined,
      );
    })
      .then(data => { if (data && !controller.signal.aborted && request === requestRef.current) setStats(data); })
      .catch(cause => {
        if (request !== requestRef.current || controller.signal.aborted) return;
        setError(cause instanceof Error ? cause.message : t('统计加载失败，请稍后重试'));
      })
      .finally(() => { if (!controller.signal.aborted && request === requestRef.current) setLoading(false); });
    return () => controller.abort();
  }, [active, range, selectedMonth, selectedYear, weekStart, reload]);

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

  const monthBounds = useMemo(() => {
    const [year, month] = selectedMonth.split('-').map(Number);
    return {
      start: new Date(year, month - 1, 1).getTime(),
      end: new Date(year, month, 1).getTime() - 1,
      days: new Date(year, month, 0).getDate(),
    };
  }, [selectedMonth]);

  const yearBounds = useMemo(() => {
    const year = Number(selectedYear) || new Date().getFullYear();
    return {
      start: new Date(year, 0, 1).getTime(),
      end: new Date(year, 11, 31, 23, 59, 59, 999).getTime(),
    };
  }, [selectedYear]);

  const rangeStart = range === '7'
    ? weekStart
    : range === 'month' ? monthBounds.start : selectedYear ? yearBounds.start : 0;
  const rangeEnd = range === '7'
    ? endOfWeek(weekStart)
    : range === 'month' ? monthBounds.end : selectedYear ? yearBounds.end : Date.now();
  const inRange = React.useCallback(
    (time?: number) => (range === 'all' && !selectedYear) ? true : time === undefined || (time >= rangeStart && time <= rangeEnd),
    [range, selectedYear, rangeStart, rangeEnd],
  );

  const collectionStats = useMemo(() => {
    const items = collectionSnapshot().filter(item => !item.archived);
    const bySource = new Map<string, number>();
    const boards = new Set<string>();
    for (const item of items) {
      const source = item.sourceType || 'other';
      bySource.set(source, (bySource.get(source) || 0) + 1);
      getCollectionBoardIds(item).forEach(id => boards.add(id));
    }
    return {
      total: items.length,
      chains: items.filter(item => item.sourceType === 'chain').length,
      artists: items.filter(item => item.sourceType === 'artist').length,
      boards: boards.size,
      bySource: [...bySource].sort((left, right) => right[1] - left[1]),
    };
  }, [collectionRevisionValue, collectionReady, collectionLoading]);

  const chainStats = useMemo(() => ({
    style: chains.filter(chain => chain.type === 'style').length,
    character: chains.filter(chain => chain.type === 'character').length,
  }), [chains]);

  const chainCoverMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const chain of chains) {
      if (!chain.previewImage || chain.previewImage.startsWith('blob:')) continue;
      map.set(chain.id, chain.previewImage);
      if (chain.name && !map.has(`name:${chain.name}`)) map.set(`name:${chain.name}`, chain.previewImage);
    }
    return map;
  }, [chains]);

  const rollStats = useMemo(() => {
    const experiments = (assets.roll || []).filter(experiment => !experiment.archived && inRange(experiment.updatedAt));
    const candidates = experiments.flatMap(experiment => experiment.candidates).filter(candidate => inRange(candidate.createdAt));
    const rounds = experiments.flatMap(experiment => experiment.rounds).filter(round => inRange(round.createdAt));
    const top = experiments.map(experiment => {
      const scoped = experiment.candidates.filter(candidate => inRange(candidate.createdAt));
      return { id: experiment.id, name: experiment.name, candidates: scoped.length, saved: scoped.filter(candidate => candidate.savedChainId).length };
    }).sort((left, right) => right.candidates - left.candidates).slice(0, 5);
    return {
      experiments: experiments.length,
      candidates: candidates.length,
      saved: candidates.filter(candidate => candidate.savedChainId).length,
      archived: candidates.filter(candidate => candidate.archived).length,
      rounds: rounds.length,
      top,
    };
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

  const keySummary = useMemo(() => {
    const rows = eventStats?.keys || [];
    const activeCount = rows.filter(row => row.images > 0 || row.encodingAnlas > 0).length;
    const totalImages = rows.reduce((sum, row) => sum + row.images, 0);
    const totalAnlas = rows.reduce((sum, row) => sum + row.generationAnlas + row.encodingAnlas, 0);
    const totalOpus = rows.reduce((sum, row) => sum + row.opusImages, 0);
    return { count: rows.length, activeCount, totalImages, totalAnlas, totalOpus };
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

  const availableYears = useMemo(
    () => [...new Set((stats?.daily || []).map(point => point.date.slice(0, 4)))].filter(year => Number(year) <= new Date().getFullYear()).sort().reverse(),
    [stats?.daily],
  );
  const activeYear = selectedYear || availableYears[0] || String(new Date().getFullYear());

  const openDay = (key: string) => {
    if (!key) return;
    const [year, month, day] = key.split('-').map(Number);
    const from = new Date(year, month - 1, day).getTime();
    onOpenHistory({ from, to: startOfDay(new Date(year, month - 1, day + 1)) - 1, sort: 'newest' });
  };
  const openDayTimestamp = (timestamp: number) => {
    if (!timestamp) { onOpenHistory({ sort: 'newest' }); return; }
    const date = new Date(timestamp);
    const from = startOfDay(date);
    onOpenHistory({ from, to: from + 86400000 - 1, sort: 'newest' });
  };
  const openChain = (chain: UsageChainRow) => onOpenHistory({ ...(chain.name ? { search: chain.name } : { source: chain.id }), sort: 'newest' });
  const openArtist = (name: string) => onOpenHistory({ search: `artist:${name}`, sort: 'newest' });
  const openModel = (model: string) => onOpenHistory({ model, sort: 'newest' });
  const openOperation = (operation: string) => onOpenHistory({ operation, sort: 'newest' });
  const chainLabel = (chain: UsageChainRow) => chain.name || (chain.id === 'playground' ? t('生图实验室') : t('已移除的预设'));

  const totals = stats?.totals;
  const topChain = groupedChains[0];
  const topArtist = stats?.artists[0];
  const topChainCover = topChain
    ? (chainCoverMap.get(topChain.id) || (topChain.name ? chainCoverMap.get(`name:${topChain.name}`) : undefined) || stats?.covers?.chains?.[topChain.id])
    : undefined;
  const topArtistCover = topArtist ? stats?.covers?.artists?.[topArtist.name] : undefined;
  const averagePerActiveDay = totals && totals.activeDays > 0 ? (totals.images / totals.activeDays).toFixed(1) : '0';
  const hasData = Boolean(totals && totals.images > 0);

  const weekLabel = `${formatDay(weekStart)}–${formatDay(endOfWeek(weekStart))}`;
  const usagePeriod = granularity === 'week' ? weekLabel : granularity === 'month' ? formatYearMonth(selectedMonth) : selectedYear || t('全部年份');
  const periodTitle = granularity === 'week'
    ? t('创作脉搏 · {0}', [weekLabel])
    : granularity === 'month'
      ? t('创作脉搏 · {0}', [formatYearMonth(selectedMonth)])
      : t('创作脉搏 · {0}', [selectedYear || t('全部年份')]);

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
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `creation-footprint-${new Date().toISOString().slice(0, 10)}.csv`;
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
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
    if (keyUsageFirstAt) {
      for (let year = new Date(keyUsageFirstAt).getFullYear(); year <= current; year++) years.add(year);
    }
    return [...years].filter(year => year <= current).sort((left, right) => right - left);
  }, [availableYears, selectedYear, keyUsageFirstAt]);

  const pickerClassName = 'fp-period-select max-w-[152px] appearance-none rounded-xl border border-gray-200 bg-white pl-3 pr-7 text-xs font-semibold text-gray-700 outline-none focus:border-indigo-400 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200';
  const periodPicker = (
    <div className="relative inline-flex h-11 flex-none items-center md:h-9">
      {granularity === 'week'
        ? (
          <select aria-label={t('选择周')} value={String(weekStart)} onChange={event => setWeekStart(Number(event.target.value))} className={pickerClassName}>
            {weekOptions.map(time => <option key={time} value={time}>{formatDay(time)}–{formatDay(endOfWeek(time))}</option>)}
          </select>
        )
        : granularity === 'month'
          ? (
            <select aria-label={t('选择月份')} value={selectedMonth} onChange={event => { if (event.target.value) setSelectedMonth(event.target.value); }} className={pickerClassName}>
              {monthOptions.map(month => <option key={month} value={month}>{formatYearMonth(month)}</option>)}
            </select>
          )
          : (
            <select aria-label={t('选择年份')} value={selectedYear} onChange={event => setSelectedYear(event.target.value)} className={pickerClassName}>
              <option value="">{t('全部年份')}</option>
              {yearOptions.map(year => <option key={year} value={year}>{year}</option>)}
            </select>
          )}
      <ChevronDown aria-hidden="true" className="pointer-events-none absolute right-2 h-3.5 w-3.5 text-gray-400" />
    </div>
  );

  const keyUsageElement = (
    <KeyUsageSection
      rows={eventStats?.keys || []}
      period={usagePeriod}
      includeLifetime={range === 'all' && !selectedYear}
      loading={eventsLoading}
      error={eventsError}
      onRetry={() => setReload(value => value + 1)}
    />
  );

  const failedTotal = generationOutcomes.failed + generationOutcomes.cancelled + generationOutcomes.blocked;
  const successBase = (totals?.images || 0) + failedTotal;
  const successRate = successBase > 0 ? Math.round(((totals?.images || 0) / successBase) * 100) : null;

  return (
    <div className="workspace-canvas footprint-surface flex h-full min-h-0 flex-1 flex-col overflow-hidden bg-gray-50 dark:bg-gray-900">
      <WorkspaceChrome>
        <WorkspaceToolbar>
          <BackButton label="返回生成历史" onClick={() => onOpenHistory({ sort: 'newest' })} className="mobile-touch md:hidden" />
          <SegmentedControl
            mode="buttons"
            ariaLabel={t('统计粒度')}
            value={granularity}
            onChange={setGranularity}
            options={GRANULARITIES.map(item => ({ value: item.id, label: item.label }))}
          />
          {periodPicker}
          <div className="ml-auto flex flex-none items-center gap-2">
            <ToolbarButton aria-label={t('导出 CSV')} title={t('导出 CSV')} onClick={exportCsv} disabled={!stats || eventsLoading || Boolean(eventsError)} className="max-md:hidden !px-2.5">
              <Download /><span className="toolbar-responsive-label hidden xl:inline">CSV</span>
            </ToolbarButton>
            <ToolbarButton aria-label={t('打开历史')} title={t('打开历史')} onClick={() => onOpenHistory({ sort: 'newest' })} className="max-md:hidden !px-2.5">
              <CalendarDays /><span className="toolbar-responsive-label hidden md:inline">{t('打开历史')}</span>
            </ToolbarButton>
            <MobileOverflowMenu className="md:hidden" items={[
              { label: '导出 CSV', icon: <Download />, disabled: !stats || eventsLoading || Boolean(eventsError), onClick: exportCsv },
              { label: '打开历史', icon: <CalendarDays />, onClick: () => onOpenHistory({ sort: 'newest' }) },
            ]} />
          </div>
        </WorkspaceToolbar>
      </WorkspaceChrome>

      <div ref={scrollRef} onScroll={onScrollRestore} className="workspace-scroll-viewport min-h-0 flex-1 overflow-x-hidden overflow-y-scroll overscroll-contain p-4 pb-28 md:p-6 md:pb-10">
        <div className="mx-auto w-full min-w-0 max-w-6xl space-y-4">
          {/* 顶部三视角切换栏：让年鉴、Key 账单、创作仓库各守其位，主屏回归清爽 1.5~2 屏 */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div
              role="tablist"
              aria-label={t('足迹视角')}
              className="appearance-group inline-flex w-full items-center gap-1 rounded-xl border border-gray-200/80 bg-white/85 p-1 sm:w-auto dark:border-gray-800 dark:bg-gray-850/90"
            >
              {([
                { id: 'chronicle' as const, label: t('创作年鉴'), icon: <Sparkles className="h-3.5 w-3.5" /> },
                { id: 'billing' as const, label: t('用量与账单'), icon: <KeyRound className="h-3.5 w-3.5" />, badge: keySummary.activeCount > 0 ? String(keySummary.activeCount) : undefined },
                { id: 'warehouse' as const, label: t('创作仓库'), icon: <Layers className="h-3.5 w-3.5" /> },
              ]).map(tab => {
                const selected = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    onClick={() => setActiveTab(tab.id)}
                    className={`mobile-touch inline-flex flex-1 items-center justify-center gap-1 whitespace-nowrap rounded-lg px-2 py-1.5 text-[11px] font-semibold transition-colors sm:flex-none sm:gap-1.5 sm:px-3.5 sm:text-xs ${
                      selected
                        ? 'bg-indigo-500 text-white'
                        : 'text-gray-600 hover:bg-gray-100/80 hover:text-gray-900 dark:text-gray-300 dark:hover:bg-gray-800/70 dark:hover:text-white'
                    }`}
                  >
                    {tab.icon}
                    <span>{tab.label}</span>
                    {tab.badge && (
                      <span className={`hidden rounded-full px-1.5 py-0.2 text-[10px] tabular-nums sm:inline ${selected ? 'bg-white/20 text-white' : 'bg-gray-100 text-gray-500 dark:bg-gray-800 dark:text-gray-400'}`}>
                        {tab.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            <span className="hidden text-xs text-gray-400 sm:inline dark:text-gray-500">
              {t('统计周期：{0}', [usagePeriod])}
            </span>
          </div>

          {error && !loading && (
            <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300">
              <div className="flex flex-wrap items-center gap-3">
                <span className="min-w-0 flex-1">{error}</span>
                <button type="button" onClick={() => setReload(value => value + 1)} className="mobile-touch rounded-lg border border-current px-3 py-1 text-xs font-semibold">{t('重试')}</button>
                <button type="button" onClick={() => onOpenHistory({ sort: 'newest' })} className="mobile-touch text-xs font-semibold underline">{t('打开历史')}</button>
              </div>
            </div>
          )}

          {/* 视角 1：创作年鉴（默认主视图，黄金 1.5~2 屏） */}
          {activeTab === 'chronicle' && (
            <>
              {/* 统计尚未返回时：铺出同构首屏骨架，并在下方先行呈现已返回的轻量 Key 用量，避免空等 */}
              {!error && !stats && (
                <>
                  <div aria-hidden="true" className="grid gap-4 lg:grid-cols-[1.35fr_1fr]">
                    <div className="h-[228px] animate-pulse rounded-2xl border border-gray-200/80 bg-white dark:border-gray-800 dark:bg-gray-850" />
                    <div className="grid grid-cols-2 gap-3">
                      <div className="h-[228px] animate-pulse rounded-2xl border border-gray-200/80 bg-white dark:border-gray-800 dark:bg-gray-850" />
                      <div className="h-[228px] animate-pulse rounded-2xl border border-gray-200/80 bg-white dark:border-gray-800 dark:bg-gray-850" />
                    </div>
                  </div>
                  <div className="appearance-group rounded-2xl border border-gray-200/80 bg-white p-4 dark:border-gray-800 dark:bg-gray-850">
                    <div className="flex h-[240px] items-center justify-center"><InlineSpinner label={t('正在读取创作记录…')} /></div>
                  </div>
                  {keyUsageElement}
                </>
              )}

              {!error && !loading && !hasData && (
                <>
                  <div className="appearance-group rounded-2xl border border-gray-200/80 bg-white py-14 dark:border-gray-800 dark:bg-gray-850">
                    <EmptyState
                      icon={<Footprints className="h-8 w-8" />}
                      title={t('还没有创作记录')}
                      hint={t('生成并保存作品后，这里会记录你的创作节奏、常用画师与风格串。')}
                      action={(
                        <div className="flex flex-wrap items-center justify-center gap-2">
                          <ToolbarButton tone="primary" onClick={onOpenLab}>{t('去实验室创作')}</ToolbarButton>
                          <ToolbarButton onClick={() => onOpenHistory({ sort: 'newest' })}>{t('打开历史')}</ToolbarButton>
                        </div>
                      )}
                    />
                  </div>
                  {keyUsageElement}
                </>
              )}

              {hasData && totals && stats && (
                <>
                  <ChronicleMasthead
                    totals={totals}
                    averagePerActiveDay={averagePerActiveDay}
                    highlights={stats.highlights || []}
                    topChain={topChain}
                    topChainLabel={topChain ? chainLabel(topChain) : t('暂无')}
                    topChainCover={topChainCover}
                    topArtist={topArtist}
                    topArtistCover={topArtistCover}
                    onOpenDayTimestamp={openDayTimestamp}
                    onOpenFavorites={() => onOpenHistory({ favoriteFilter: 'favorite', sort: 'newest' })}
                    onOpenTopChain={() => topChain && openChain(topChain)}
                    onOpenTopArtist={() => topArtist && openArtist(topArtist.name)}
                  />

                  <LivingHeatmapStudio
                    granularity={granularity}
                    periodTitle={periodTitle}
                    activeYear={activeYear}
                    selectedYear={selectedYear}
                    selectedMonth={selectedMonth}
                    weekStart={weekStart}
                    daily={stats.daily}
                    dailyCovers={stats.dailyCovers || {}}
                    dailyFavorites={stats.dailyFavorites || {}}
                    rhythm={stats.rhythm}
                    reloadToken={reload}
                    onOpenDayHistory={openDay}
                    onSelectMonth={monthKey => {
                      setSelectedMonth(monthKey);
                      setGranularity('month');
                    }}
                  />

                  <AestheticHallOfFame
                    stats={stats}
                    groupedChains={groupedChains}
                    chains={chains}
                    chainCoverMap={chainCoverMap}
                    chainLabel={chainLabel}
                    onOpenChain={openChain}
                    onOpenArtist={openArtist}
                    onOpenCharacter={rawName => onOpenHistory({ search: rawName, sort: 'newest' })}
                    onOpenTag={tag => onOpenHistory({ search: tag, sort: 'newest' })}
                    onOpenModel={openModel}
                    onOpenOperation={openOperation}
                    onOpenHistory={() => onOpenHistory({ sort: 'newest' })}
                  />

                  {/* 底部轻盈工坊摘要条：一键直达「用量与账单」或「创作仓库」，不占主屏滚动高度 */}
                  <div className="appearance-card appearance-group grid gap-2 rounded-2xl border border-gray-200/80 bg-white p-3 sm:grid-cols-2 dark:border-gray-800 dark:bg-gray-850">
                    <div className="flex items-center justify-between gap-3 rounded-xl px-3 py-2 transition-colors hover:bg-gray-50 dark:hover:bg-gray-800/60">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-gray-800 dark:text-gray-100">
                          <KeyRound className="h-3.5 w-3.5 text-indigo-500 dark:text-indigo-300" />
                          <span>{t('Key 用量速览')}</span>
                        </div>
                        <p className="mt-0.5 truncate text-xs tabular-nums text-gray-500 dark:text-gray-400">
                          {eventsLoading
                            ? t('正在读取 Key 用量…')
                            : eventsError
                              ? eventsError
                              : keySummary.count === 0
                                ? t('暂无 Key 用量记录')
                                : t('{0} 把 Key · 记录 {1} 张 · 估耗 {2} Anlas · {3} 张 Opus', [
                                  formatNumber(keySummary.count),
                                  formatNumber(keySummary.totalImages),
                                  formatNumber(keySummary.totalAnlas),
                                  formatNumber(keySummary.totalOpus),
                                ])}
                        </p>
                      </div>
                      {eventsError ? (
                        <button type="button" onClick={() => setReload(value => value + 1)} className="mobile-touch shrink-0 text-xs font-semibold text-indigo-600 underline dark:text-indigo-300">
                          {t('重试')}
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setActiveTab('billing')}
                          className="mobile-touch inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-indigo-600 hover:underline dark:text-indigo-300"
                        >
                          {t('明细')}
                          <ArrowRight className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-3 rounded-xl px-3 py-2 transition-colors hover:bg-gray-50 dark:hover:bg-gray-800/60">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-gray-800 dark:text-gray-100">
                          <Layers className="h-3.5 w-3.5 text-indigo-500 dark:text-indigo-300" />
                          <span>{t('创作仓库')}</span>
                        </div>
                        <p className="mt-0.5 truncate text-xs tabular-nums text-gray-500 dark:text-gray-400">
                          {t('{0} 风格串 · {1} 收藏 · {2} Roll 实验', [
                            chainsLoading || chainsError ? '—' : formatNumber(chainStats.style),
                            collectionReady ? formatNumber(collectionStats.total) : '—',
                            assets.roll ? formatNumber(rollStats.experiments) : '—',
                          ])}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setActiveTab('warehouse')}
                        className="mobile-touch inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-indigo-600 hover:underline dark:text-indigo-300"
                      >
                        {t('盘点')}
                        <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </>
              )}
            </>
          )}

          {/* 视角 2：用量与账单（Key 使用量 + 生成健康度） */}
          {activeTab === 'billing' && (
            <div className="space-y-4">
              {keyUsageElement}

              <section className="appearance-card appearance-group rounded-2xl border border-gray-200/80 bg-white p-4 md:p-5 dark:border-gray-800 dark:bg-gray-850">
                <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
                  <div>
                    <h2 className="text-base font-bold tracking-tight text-gray-900 dark:text-white">{t('生成结果')}</h2>
                    <p className="mt-0.5 text-xs text-gray-400 dark:text-gray-500">{t('统计周期内未落盘的生成事件记录')}</p>
                  </div>
                  {successRate !== null && !eventsLoading && !eventsError && (
                    <span className="text-xs font-semibold tabular-nums text-gray-600 dark:text-gray-300">
                      {t('成图率约 {0}%', [successRate])}
                    </span>
                  )}
                </div>

                {successRate !== null && !eventsLoading && !eventsError && (
                  <div className="mb-4 h-2 w-full overflow-hidden rounded-full bg-gray-100 dark:bg-gray-800">
                    <div className="h-full rounded-full" style={{ width: `${successRate}%`, backgroundColor: 'var(--fp-accent)' }} />
                  </div>
                )}

                <div className="grid grid-cols-3 gap-2.5">
                  <div className="rounded-xl bg-gray-50/90 p-3 dark:bg-gray-900/45">
                    <span className="block text-xs text-gray-500 dark:text-gray-400">{t('失败')}</span>
                    <span className="mt-1 block text-xl font-bold tabular-nums text-gray-900 dark:text-white">
                      {eventsLoading || eventsError ? '—' : formatNumber(generationOutcomes.failed)}
                    </span>
                  </div>
                  <div className="rounded-xl bg-gray-50/90 p-3 dark:bg-gray-900/45">
                    <span className="block text-xs text-gray-500 dark:text-gray-400">{t('取消')}</span>
                    <span className="mt-1 block text-xl font-bold tabular-nums text-gray-900 dark:text-white">
                      {eventsLoading || eventsError ? '—' : formatNumber(generationOutcomes.cancelled)}
                    </span>
                  </div>
                  <div className="rounded-xl bg-gray-50/90 p-3 dark:bg-gray-900/45">
                    <span className="block text-xs text-gray-500 dark:text-gray-400">{t('受阻')}</span>
                    <span className="mt-1 block text-xl font-bold tabular-nums text-gray-900 dark:text-white">
                      {eventsLoading || eventsError ? '—' : formatNumber(generationOutcomes.blocked)}
                    </span>
                  </div>
                </div>
              </section>
            </div>
          )}

          {/* 视角 3：创作仓库（本地资产与收藏统一盘点） */}
          {activeTab === 'warehouse' && (
            <WarehousePanel
              assets={assets}
              assetsLoading={assetsLoading}
              assetsError={assetsError}
              chainsLoading={chainsLoading}
              chainsError={chainsError}
              onRetryChains={onRetryChains}
              onRetryAll={() => setReload(value => value + 1)}
              chainStats={chainStats}
              collectionStats={collectionStats}
              collectionReady={collectionReady}
              collectionLoading={collectionLoading}
              collectionError={collectionError}
              rollStats={rollStats}
              vibeStats={vibeStats}
              agentStats={agentStats}
              agentLoading={agentLoading}
              onOpenCollection={onOpenCollection}
              onOpenRoll={onOpenRoll}
            />
          )}
        </div>
      </div>
    </div>
  );
};
