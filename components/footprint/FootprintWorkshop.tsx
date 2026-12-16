import React from 'react';
import {
  Ban, Bookmark, Bot, Dices, FolderHeart, Heart, Layers, Palette, Ratio, ShieldAlert, Shuffle, SlidersHorizontal, Sparkles,
  UserRound, WandSparkles, XCircle,
} from 'lucide-react';
import { InlineSpinner } from '../DesignSystem';
import { getNaiModelDisplayLabel } from '../../services/naiModels';
import { t } from '../../services/i18n';
import { sourceLabel } from '../../services/inspirationUtils';
import type { InspirationSourceType } from '../../types';
import type { UsageStats } from '../../services/usageStats';
import { Panel, PanelTitle, formatNumber } from './footprintShared';

export const OPERATION_LABELS: Record<string, string> = {
  'text-to-image': '文生图',
  'image-to-image': '图生图',
  img2img: '图生图',
  inpaint: '局部重绘',
  outpaint: '扩图',
};

const SERIES = [
  'var(--nai-accent, #6366f1)',
  'color-mix(in srgb, var(--nai-accent, #6366f1) 55%, white)',
  'var(--color-rose-400, #fb7185)',
  'var(--color-amber-400, #fbbf24)',
  'var(--color-emerald-400, #34d399)',
  'var(--color-sky-400, #38bdf8)',
  'var(--color-gray-400, #9ca3af)',
];

export interface WorkshopData {
  chainStyle: number | null;
  chainCharacter: number | null;
  vibeAssets: number | null;
  vibeEncodings: number | null;
  vibeGroups: number | null;
  rollExperiments: number | null;
  rollCandidates: number | null;
  rollSaved: number | null;
  collectionTotal: number | null;
  collectionBoards: number | null;
  agentSessions: number | null;
  agentMessages: number | null;
  agentModels: [string, number][];
  outcomes: { failed: number; cancelled: number; blocked: number } | null;
  rollTop: { id: string; name: string; candidates: number; saved: number }[] | null;
  rollLoading: boolean;
  collectionSources: [string, number][] | null;
  collectionLoading: boolean;
  agentLoading: boolean;
}

interface Props {
  keyUsage: React.ReactNode;
  stats: UsageStats | null;
  statsLoading: boolean;
  data: WorkshopData;
  alerts: React.ReactNode;
  onOpenModel: (model: string) => void;
  onOpenOperation: (operation: string) => void;
  onOpenRoll: () => void;
  onOpenCollection: () => void;
}

const value = (input: number | null) => input === null ? '—' : formatNumber(input);

const AssetTile: React.FC<{ icon: React.ReactNode; label: string; amount: number | null; detail?: string; index: number; tone?: 'accent' | 'rose' | 'warn'; onClick?: () => void }> = ({ icon, label, amount, detail, index, tone = 'accent', onClick }) => {
  const Element = onClick ? 'button' : 'div';
  return (
    <Element {...(onClick ? { type: 'button' as const, onClick } : {})} style={{ '--fp-i': index } as React.CSSProperties}
      className={`fp-rise appearance-group flex min-w-0 items-center gap-3 rounded-xl bg-gray-50 p-3 text-left dark:bg-gray-800/60 ${onClick ? 'mobile-touch transition hover:bg-indigo-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:hover:bg-indigo-950/30' : ''}`}>
      <span aria-hidden="true" className={`flex h-9 w-9 flex-none items-center justify-center rounded-xl [&>svg]:h-4 [&>svg]:w-4 ${tone === 'rose' ? 'bg-rose-100/70 text-rose-500 dark:bg-rose-950/40 dark:text-rose-300' : tone === 'warn' ? 'bg-amber-100/70 text-amber-600 dark:bg-amber-950/40 dark:text-amber-300' : 'bg-white text-indigo-600 shadow-sm dark:bg-gray-900/60 dark:text-indigo-300'}`}>{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline gap-1.5">
          <span className="text-lg font-black leading-tight tabular-nums text-gray-900 dark:text-white">{value(amount)}</span>
          {detail && <span className="truncate text-micro font-medium tabular-nums text-gray-400 dark:text-gray-500">{detail}</span>}
        </span>
        <span className="block truncate text-micro font-medium text-gray-500 dark:text-gray-400">{label}</span>
      </span>
    </Element>
  );
};

const ModelDonut: React.FC<{ stats: UsageStats; onOpen: (model: string) => void }> = ({ stats, onOpen }) => {
  const rows = stats.models.slice(0, 6);
  const total = Math.max(1, rows.reduce((sum, row) => sum + row.images, 0));
  const radius = 15.9155, circumference = 100;
  let offset = 0;
  const top = rows[0];
  return (
    <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-center">
      <div className="relative h-36 w-36 flex-none">
        <svg viewBox="0 0 42 42" className="h-full w-full -rotate-90" role="img" aria-label={t('模型分布')}>
          <circle cx="21" cy="21" r={radius} fill="none" strokeWidth="5" className="stroke-gray-100 dark:stroke-gray-800" />
          {rows.map((row, index) => {
            const length = row.images / total * circumference;
            const segment = <circle key={row.model} cx="21" cy="21" r={radius} fill="none" strokeWidth="5" className="fp-arc" pathLength={100}
              style={{ stroke: SERIES[index], strokeDasharray: `${Math.max(0, length - 0.6)} ${circumference}`, strokeDashoffset: -offset, '--fp-i': index } as React.CSSProperties} />;
            offset += length;
            return segment;
          })}
        </svg>
        {top && <span className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-2xl font-black tabular-nums text-gray-900 dark:text-white">{Math.round(top.images / total * 100)}%</span>
        </span>}
      </div>
      <ul className="grid w-full min-w-0 gap-1">
        {rows.map((row, index) => (
          <li key={row.model}>
            <button type="button" onClick={() => onOpen(row.model)} className="mobile-touch flex w-full items-center gap-2 rounded-lg px-2 py-1 text-left text-xs transition hover:bg-gray-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:hover:bg-gray-800/70">
              <span aria-hidden="true" className="h-2.5 w-2.5 flex-none rounded-full" style={{ background: SERIES[index] }} />
              <span className="min-w-0 flex-1 truncate font-semibold text-gray-700 dark:text-gray-200">{getNaiModelDisplayLabel(row.model)}</span>
              <span className="flex-none tabular-nums text-gray-400">{formatNumber(row.images)}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
};

const CanvasShapes: React.FC<{ stats: UsageStats }> = ({ stats }) => {
  const rows = stats.sizes.slice(0, 5);
  const largest = Math.max(1, ...rows.flatMap(row => [row.width, row.height]));
  return (
    <div className="flex flex-wrap items-end justify-around gap-x-3 gap-y-3 pt-1">
      {rows.map((row, index) => {
        const scale = 96 / largest;
        return (
          <div key={`${row.width}x${row.height}`} className="fp-pop flex flex-col items-center gap-1.5" style={{ '--fp-i': index } as React.CSSProperties} title={`${row.width} × ${row.height}`}>
            <span className={`block rounded-md border-2 ${index === 0 ? 'border-indigo-500 bg-indigo-500/15' : 'border-gray-300 bg-gray-100 dark:border-gray-600 dark:bg-gray-800'}`} style={{ width: Math.max(18, row.width * scale), height: Math.max(18, row.height * scale) }} />
            <span className={`text-micro font-bold tabular-nums ${index === 0 ? 'text-indigo-600 dark:text-indigo-300' : 'text-gray-500 dark:text-gray-400'}`}>{row.width}×{row.height}</span>
            <span className="-mt-1 text-micro tabular-nums text-gray-400">{formatNumber(row.images)}</span>
          </div>
        );
      })}
    </div>
  );
};

const Modes: React.FC<{ stats: UsageStats; onOpen: (operation: string) => void }> = ({ stats, onOpen }) => {
  const total = Math.max(1, stats.operations.reduce((sum, row) => sum + row.images, 0));
  const references = [
    { label: t('角色'), usage: stats.characterUsage, icon: <UserRound /> },
    { label: t('氛围参考'), usage: stats.vibeUsage, icon: <WandSparkles /> },
    { label: t('精准参考'), usage: stats.referenceUsage, icon: <Sparkles /> },
  ];
  return (
    <div className="flex flex-col gap-4">
      <div aria-hidden="true" className="flex h-3 w-full overflow-hidden rounded-full bg-gray-100 dark:bg-gray-800">
        {stats.operations.map((row, index) => <span key={row.operation} className="fp-grow-x h-full origin-left" style={{ width: `${row.images / total * 100}%`, background: SERIES[index], '--fp-i': index } as React.CSSProperties} />)}
      </div>
      <div className="flex flex-wrap gap-1.5">
        {stats.operations.map((row, index) => (
          <button key={row.operation} type="button" onClick={() => onOpen(row.operation)}
            className="appearance-group mobile-touch inline-flex items-center gap-1.5 rounded-full border border-gray-200 bg-gray-50 px-2.5 py-1 text-xs font-semibold text-gray-600 transition hover:border-indigo-300 hover:text-indigo-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:border-gray-700 dark:bg-gray-800/60 dark:text-gray-300">
            <span aria-hidden="true" className="h-2 w-2 rounded-full" style={{ background: SERIES[index] }} />
            {t(OPERATION_LABELS[row.operation] || row.operation)}<span className="tabular-nums text-gray-400">{formatNumber(row.images)}</span>
          </button>
        ))}
        {stats.steps.slice(0, 3).map(row => <span key={row.steps} className="appearance-group inline-flex items-center gap-1 rounded-full bg-gray-50 px-2.5 py-1 text-xs font-semibold text-gray-500 dark:bg-gray-800/60 dark:text-gray-400">{t('{0} 步', [row.steps])}<span className="tabular-nums text-gray-400">{formatNumber(row.images)}</span></span>)}
      </div>
      <div className="grid grid-cols-3 gap-2">
        {references.map(item => (
          <div key={item.label} className="appearance-group rounded-xl bg-gray-50 p-2.5 dark:bg-gray-800/60" title={t('{0} 张 · {1} 个槽', [formatNumber(item.usage.images), formatNumber(item.usage.slots)])}>
            <span aria-hidden="true" className="text-gray-400 [&>svg]:h-3.5 [&>svg]:w-3.5">{item.icon}</span>
            <span className="mt-1 block text-base font-black tabular-nums text-gray-800 dark:text-gray-100">{formatNumber(item.usage.images)}</span>
            <span className="block truncate text-micro text-gray-500 dark:text-gray-400">{item.label}</span>
          </div>
        ))}
      </div>
    </div>
  );
};

export const FootprintWorkshop: React.FC<Props> = ({ keyUsage, stats, statsLoading, data, alerts, onOpenModel, onOpenOperation, onOpenRoll, onOpenCollection }) => {
  const sourcePeak = Math.max(1, ...(data.collectionSources || []).map(([, amount]) => amount));
  return (
    <div className="grid gap-4 lg:grid-cols-12">
      <div className="fp-rise min-w-0 lg:col-span-12">{keyUsage}</div>

      {stats ? <>
        <Panel index={1} className="p-4 lg:col-span-6 xl:col-span-4"><PanelTitle icon={<Sparkles />} title={t('模型')} className="mb-3" />{stats.models.length ? <ModelDonut stats={stats} onOpen={onOpenModel} /> : <p className="py-8 text-center text-sm text-gray-400">{t('暂无')}</p>}</Panel>
        <Panel index={2} className="p-4 lg:col-span-6 xl:col-span-4"><PanelTitle icon={<Ratio />} title={t('画幅')} className="mb-4" />{stats.sizes.length ? <CanvasShapes stats={stats} /> : <p className="py-8 text-center text-sm text-gray-400">{t('暂无')}</p>}</Panel>
        <Panel index={3} className="p-4 lg:col-span-12 xl:col-span-4"><PanelTitle icon={<SlidersHorizontal />} title={t('创作方式')} className="mb-3" /><Modes stats={stats} onOpen={onOpenOperation} /></Panel>
      </> : statsLoading ? <Panel index={1} className="p-6 lg:col-span-12"><InlineSpinner label={t('正在读取创作记录…')} /></Panel> : null}

      <Panel index={4} aria-label={t('创作资产')} className="p-4 lg:col-span-12">
        <PanelTitle icon={<Layers />} title={t('创作资产')} className="mb-3" />
        {alerts}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          <AssetTile index={0} icon={<Palette />} label={t('风格串')} amount={data.chainStyle} />
          <AssetTile index={1} icon={<UserRound />} label={t('角色库')} amount={data.chainCharacter} />
          <AssetTile index={2} icon={<WandSparkles />} label={t('氛围参考资产')} amount={data.vibeAssets} detail={data.vibeEncodings === null ? undefined : t('编码 {0}', [formatNumber(data.vibeEncodings)])} />
          <AssetTile index={3} icon={<Layers />} label={t('氛围参考分组')} amount={data.vibeGroups} />
          <AssetTile index={4} icon={<Dices />} label={t('Roll 实验')} amount={data.rollExperiments} onClick={onOpenRoll} />
          <AssetTile index={5} icon={<Shuffle />} label={t('Roll 候选')} amount={data.rollCandidates} onClick={onOpenRoll} />
          <AssetTile index={6} icon={<Bookmark />} label={t('已保存组合')} amount={data.rollSaved} onClick={onOpenRoll} />
          <AssetTile index={7} icon={<Heart />} label={t('收藏的图片')} amount={data.collectionTotal} tone="rose" onClick={onOpenCollection} />
          <AssetTile index={8} icon={<FolderHeart />} label={t('收藏夹')} amount={data.collectionBoards} tone="rose" onClick={onOpenCollection} />
          <AssetTile index={9} icon={<Bot />} label={t('助手会话')} amount={data.agentSessions} detail={data.agentMessages === null ? undefined : t('消息 {0}', [formatNumber(data.agentMessages)])} />
        </div>
      </Panel>

      <Panel index={5} aria-label={t('Roll 实验排行')} className="p-4 lg:col-span-6 xl:col-span-4">
        <PanelTitle icon={<Dices />} title={t('Roll 实验排行')} className="mb-2" />
        {data.rollTop === null ? (data.rollLoading ? <InlineSpinner label={t('加载中…')} className="py-6" /> : <p className="py-6 text-center text-sm text-gray-400">—</p>)
          : !data.rollTop.length ? <p className="py-6 text-center text-sm text-gray-400">{t('暂无')}</p>
            : <ol className="grid gap-0.5">{data.rollTop.map((row, index) => (
              <li key={row.id} className="fp-rise" style={{ '--fp-i': index + 6 } as React.CSSProperties}>
                <button type="button" onClick={onOpenRoll} className="mobile-touch flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left transition hover:bg-gray-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:hover:bg-gray-800/70">
                  <span className="w-4 flex-none text-right text-xs font-black tabular-nums text-gray-300 dark:text-gray-600">{index + 1}</span>
                  <span className="min-w-0 flex-1 truncate text-sm font-semibold text-gray-700 dark:text-gray-200">{row.name}</span>
                  <span className="flex-none text-micro tabular-nums text-gray-400">{t('{0} 候选 · {1} 保存', [formatNumber(row.candidates), formatNumber(row.saved)])}</span>
                </button>
              </li>
            ))}</ol>}
      </Panel>

      <Panel index={6} aria-label={t('素材与收藏来源')} className="p-4 lg:col-span-6 xl:col-span-4">
        <PanelTitle icon={<FolderHeart />} title={t('素材与收藏来源')} className="mb-3" />
        {data.collectionSources === null ? (data.collectionLoading ? <InlineSpinner label={t('加载中…')} className="py-6" /> : <p className="py-6 text-center text-sm text-gray-400">—</p>)
          : !data.collectionSources.length ? <p className="py-6 text-center text-sm text-gray-400">{t('暂无')}</p>
            : <ul className="grid gap-2">{data.collectionSources.slice(0, 6).map(([source, amount], index) => (
              <li key={source} className="fp-rise" style={{ '--fp-i': index + 6 } as React.CSSProperties}>
                <div className="flex items-center justify-between gap-3 text-xs"><span className="min-w-0 truncate font-semibold text-gray-600 dark:text-gray-300">{sourceLabel(source as InspirationSourceType)}</span><span className="flex-none tabular-nums text-gray-400">{formatNumber(amount)}</span></div>
                <span aria-hidden="true" className="mt-1 block h-1.5 overflow-hidden rounded-full bg-gray-100 dark:bg-gray-800"><span className="fp-grow-x block h-full origin-left rounded-full bg-rose-400" style={{ width: `${amount / sourcePeak * 100}%` }} /></span>
              </li>
            ))}</ul>}
      </Panel>

      <Panel index={7} aria-label={t('生成结果')} className="flex flex-col gap-3 p-4 lg:col-span-12 xl:col-span-4">
        <PanelTitle icon={<ShieldAlert />} title={t('生成结果')} />
        <div className="grid grid-cols-3 gap-2">
          <AssetTile index={8} icon={<XCircle />} label={t('失败')} amount={data.outcomes?.failed ?? null} tone="warn" />
          <AssetTile index={9} icon={<Ban />} label={t('取消')} amount={data.outcomes?.cancelled ?? null} tone="warn" />
          <AssetTile index={10} icon={<ShieldAlert />} label={t('受阻')} amount={data.outcomes?.blocked ?? null} tone="warn" />
        </div>
        {data.agentLoading && data.agentSessions === null ? <InlineSpinner label={t('正在读取…')} />
          : data.agentModels.length > 0 && <div className="flex flex-wrap gap-1.5">{data.agentModels.map(([model, amount]) => <span key={model} className="appearance-group inline-flex items-center gap-1 rounded-full bg-gray-50 px-2.5 py-1 text-micro font-semibold text-gray-500 dark:bg-gray-800/60 dark:text-gray-400"><Bot aria-hidden="true" className="h-3 w-3" />{model}<span className="tabular-nums text-gray-400">{formatNumber(amount)}</span></span>)}</div>}
      </Panel>
    </div>
  );
};
