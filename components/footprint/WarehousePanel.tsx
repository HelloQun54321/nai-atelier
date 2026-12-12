import React from 'react';
import { ArrowUpRight } from 'lucide-react';
import { InlineSpinner } from '../DesignSystem';
import { getLanguage, t, useLanguage } from '../../services/i18n';
import { sourceLabel } from '../../services/inspirationUtils';
import type { UsageAssets } from '../../services/usageStats';
import type { PromptAgentSession } from '../../services/promptAgent';
import type { InspirationSourceType } from '../../types';

interface CollectionStats {
  total: number;
  chains: number;
  artists: number;
  boards: number;
  bySource: [string, number][];
}

interface RollStats {
  experiments: number;
  candidates: number;
  saved: number;
  archived: number;
  rounds: number;
  top: { id: string; name: string; candidates: number; saved: number }[];
}

interface VibeStats {
  assets: number;
  encodings: number;
  groups: number;
  models: [string, number][];
}

interface AgentStats {
  sessions: number;
  messages: number;
  models: [string, number][];
}

interface WarehousePanelProps {
  assets: UsageAssets & { agent?: PromptAgentSession[] };
  assetsLoading: boolean;
  assetsError: string;
  chainsLoading?: boolean;
  chainsError?: string;
  onRetryChains?: () => void;
  onRetryAll: () => void;
  chainStats: { style: number; character: number };
  collectionStats: CollectionStats;
  collectionReady: boolean;
  collectionLoading: boolean;
  collectionError: string;
  rollStats: RollStats;
  vibeStats: VibeStats;
  agentStats: AgentStats;
  agentLoading: boolean;
  onOpenCollection: () => void;
  onOpenRoll: () => void;
}

const formatNumber = (value: number) => value.toLocaleString(getLanguage());

const VaultMetric: React.FC<{ label: string; value: React.ReactNode; detail?: React.ReactNode }> = ({ label, value, detail }) => (
  <div className="rounded-xl bg-gray-50/90 p-3 dark:bg-gray-900/45">
    <span className="block text-xs text-gray-500 dark:text-gray-400">{label}</span>
    <span className="mt-1 block text-xl font-bold tabular-nums text-gray-900 dark:text-white">{value}</span>
    {detail && <span className="mt-0.5 block truncate text-xs text-gray-400 dark:text-gray-500">{detail}</span>}
  </div>
);

export const WarehousePanel: React.FC<WarehousePanelProps> = ({
  assets,
  assetsLoading,
  assetsError,
  chainsLoading,
  chainsError,
  onRetryChains,
  onRetryAll,
  chainStats,
  collectionStats,
  collectionReady,
  collectionLoading,
  collectionError,
  rollStats,
  vibeStats,
  agentStats,
  agentLoading,
  onOpenCollection,
  onOpenRoll,
}) => {
  useLanguage();
  const maxSourceCount = collectionStats.bySource[0]?.[1] || 1;
  const maxRollCount = rollStats.top[0]?.candidates || 1;

  return (
    <div className="space-y-4">
      {/* 1. 本地创作资产总盘点 */}
      <section className="appearance-card appearance-group rounded-2xl border border-gray-200/80 bg-white p-4 md:p-5 dark:border-gray-800 dark:bg-gray-850">
        <div className="mb-4 flex items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold tracking-tight text-gray-900 dark:text-white">{t('创作资产')}</h2>
            <p className="mt-0.5 text-xs text-gray-400 dark:text-gray-500">{t('风格串、角色、氛围参考、Roll 实验与本地收藏仓库总览')}</p>
          </div>
          <button
            type="button"
            onClick={onOpenRoll}
            className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:underline dark:text-indigo-300"
          >
            {t('打开 Roll 串')}
            <ArrowUpRight className="h-3.5 w-3.5" />
          </button>
        </div>

        {(assetsLoading || chainsLoading) && <InlineSpinner label={t('加载中…')} className="mb-3" />}
        {assetsError && (
          <p role="alert" className="mb-3 text-sm text-red-500">
            {assetsError}{' '}
            <button type="button" onClick={onRetryAll} className="underline">{t('重试')}</button>
          </p>
        )}
        {chainsError && (
          <p role="alert" className="mb-3 text-sm text-red-500">
            {t(chainsError)}{' '}
            {onRetryChains && <button type="button" onClick={onRetryChains} className="underline">{t('重试')}</button>}
          </p>
        )}

        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <VaultMetric label={t('风格串')} value={chainsLoading || chainsError ? '—' : formatNumber(chainStats.style)} />
          <VaultMetric label={t('角色库')} value={chainsLoading || chainsError ? '—' : formatNumber(chainStats.character)} />
          <VaultMetric
            label={t('氛围参考资产')}
            value={assets.vibes ? formatNumber(vibeStats.assets) : '—'}
            detail={assets.vibes ? t('编码 {0}', [formatNumber(vibeStats.encodings)]) : undefined}
          />
          <VaultMetric label={t('氛围参考分组')} value={assets.vibeGroups ? formatNumber(vibeStats.groups) : '—'} />
          <VaultMetric label={t('Roll 实验')} value={assets.roll ? formatNumber(rollStats.experiments) : '—'} />
          <VaultMetric label={t('Roll 候选')} value={assets.roll ? formatNumber(rollStats.candidates) : '—'} />
          <VaultMetric
            label={t('已保存组合')}
            value={assets.roll ? formatNumber(rollStats.saved) : '—'}
            detail={assets.roll && rollStats.candidates > 0 ? t('留存率 {0}%', [Math.round((rollStats.saved / rollStats.candidates) * 100)]) : undefined}
          />
          <VaultMetric
            label={t('收藏夹')}
            value={collectionReady ? formatNumber(collectionStats.boards) : '—'}
            detail={t('收藏 {0}', [collectionReady ? formatNumber(collectionStats.total) : '—'])}
          />
        </div>
      </section>

      {/* 2. 收藏概览 & 素材来源分布 */}
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="appearance-card appearance-group rounded-2xl border border-gray-200/80 bg-white p-4 md:p-5 dark:border-gray-800 dark:bg-gray-850">
          <div className="mb-3 flex items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold tracking-tight text-gray-900 dark:text-white">{t('收藏概览')}</h2>
              <p className="mt-0.5 text-xs text-gray-400 dark:text-gray-500">{t('全部收藏与素材来源占比')}</p>
            </div>
            <button
              type="button"
              onClick={onOpenCollection}
              className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:underline dark:text-indigo-300"
            >
              {t('打开收藏库')}
              <ArrowUpRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {collectionLoading && collectionStats.bySource.length > 0 && <p role="status" className="sr-only">{t('正在读取收藏库…')}</p>}
          {collectionError && (
            <p role="alert" className="mb-3 text-sm text-red-500">
              {collectionError}{' '}
              <button type="button" onClick={onRetryAll} className="underline">{t('重试')}</button>
            </p>
          )}

          <div className="grid grid-cols-3 gap-2.5">
            <button type="button" onClick={onOpenCollection} className="mobile-touch rounded-xl bg-gray-50/90 p-3 text-left transition-colors hover:bg-gray-100 dark:bg-gray-900/45 dark:hover:bg-gray-800/70">
              <span className="block text-xl font-bold tabular-nums text-gray-900 dark:text-white">{collectionReady ? formatNumber(collectionStats.chains) : '—'}</span>
              <span className="mt-0.5 block text-xs text-gray-500 dark:text-gray-400">{t('收藏的风格串')}</span>
            </button>
            <button type="button" onClick={onOpenCollection} className="mobile-touch rounded-xl bg-gray-50/90 p-3 text-left transition-colors hover:bg-gray-100 dark:bg-gray-900/45 dark:hover:bg-gray-800/70">
              <span className="block text-xl font-bold tabular-nums text-gray-900 dark:text-white">{collectionReady ? formatNumber(collectionStats.artists) : '—'}</span>
              <span className="mt-0.5 block text-xs text-gray-500 dark:text-gray-400">{t('收藏的画师')}</span>
            </button>
            <button type="button" onClick={onOpenCollection} className="mobile-touch rounded-xl bg-gray-50/90 p-3 text-left transition-colors hover:bg-gray-100 dark:bg-gray-900/45 dark:hover:bg-gray-800/70">
              <span className="block text-xl font-bold tabular-nums text-gray-900 dark:text-white">{collectionReady ? formatNumber(collectionStats.total) : '—'}</span>
              <span className="mt-0.5 block text-xs text-gray-500 dark:text-gray-400">{t('收藏的图片')}</span>
            </button>
          </div>

          <div className="mt-4 border-t pt-4" style={{ borderColor: 'var(--fp-hairline)' }}>
            <p className="mb-2.5 text-xs font-semibold text-gray-500 dark:text-gray-400">{t('素材与收藏来源')}</p>
            {collectionStats.bySource.length ? (
              <div className="space-y-2">
                {collectionStats.bySource.slice(0, 6).map(([source, count]) => (
                  <div key={source}>
                    <div className="flex items-baseline justify-between gap-2 text-xs">
                      <span className="truncate font-medium text-gray-700 dark:text-gray-200">{sourceLabel(source as InspirationSourceType)}</span>
                      <span className="shrink-0 tabular-nums text-gray-400">{formatNumber(count)}</span>
                    </div>
                    <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-gray-100 dark:bg-gray-800">
                      <div className="h-full rounded-full" style={{ width: `${Math.max(4, Math.round((count / maxSourceCount) * 100))}%`, backgroundColor: 'var(--fp-accent)' }} />
                    </div>
                  </div>
                ))}
              </div>
            ) : collectionReady ? (
              <p className="py-4 text-center text-sm text-gray-400">{t('暂无')}</p>
            ) : collectionLoading ? (
              <InlineSpinner label={t('正在读取收藏库…')} className="py-4" />
            ) : (
              <p className="py-4 text-center text-sm text-gray-400">—</p>
            )}
          </div>
        </section>

        {/* 3. Roll 实验排行 + 创作助手 */}
        <div className="space-y-4">
          <section className="appearance-card appearance-group rounded-2xl border border-gray-200/80 bg-white p-4 md:p-5 dark:border-gray-800 dark:bg-gray-850">
            <h2 className="mb-3 text-base font-bold tracking-tight text-gray-900 dark:text-white">{t('Roll 实验排行')}</h2>
            {rollStats.top.length ? (
              <div className="space-y-1.5">
                {rollStats.top.map(row => (
                  <button
                    key={row.id}
                    type="button"
                    onClick={onOpenRoll}
                    className="fp-rank-row mobile-touch flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-left"
                  >
                    <span className="fp-rank-fill" style={{ width: `${Math.max(6, Math.round((row.candidates / maxRollCount) * 100))}%` }} aria-hidden="true" />
                    <span className="relative z-10 min-w-0 flex-1 truncate text-sm font-medium text-gray-800 dark:text-gray-100">{row.name}</span>
                    <span className="relative z-10 shrink-0 text-xs tabular-nums text-gray-500 dark:text-gray-400">
                      {t('{0} 候选 · {1} 保存', [formatNumber(row.candidates), formatNumber(row.saved)])}
                    </span>
                  </button>
                ))}
              </div>
            ) : assets.roll ? (
              <p className="py-5 text-center text-sm text-gray-400">{t('暂无')}</p>
            ) : assetsLoading ? (
              <InlineSpinner label={t('加载中…')} className="py-5" />
            ) : (
              <p className="py-5 text-center text-sm text-gray-400">—</p>
            )}
          </section>

          <section className="appearance-card appearance-group rounded-2xl border border-gray-200/80 bg-white p-4 md:p-5 dark:border-gray-800 dark:bg-gray-850">
            <h2 className="mb-3 text-base font-bold tracking-tight text-gray-900 dark:text-white">{t('创作助手')}</h2>
            {agentLoading && !assets.agent ? (
              <InlineSpinner label={t('正在读取…')} className="py-5" />
            ) : !assets.agent ? (
              <p className="py-5 text-center text-sm text-gray-400">{t('助手服务未连接')}</p>
            ) : (
              <div className="grid grid-cols-2 gap-2.5">
                <VaultMetric label={t('会话')} value={formatNumber(agentStats.sessions)} />
                <VaultMetric label={t('消息')} value={formatNumber(agentStats.messages)} />
              </div>
            )}
            {agentStats.models.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-gray-500 dark:text-gray-400">
                {agentStats.models.map(([model, count]) => (
                  <span key={model} className="tabular-nums">
                    <strong className="font-semibold text-gray-700 dark:text-gray-200">{model}</strong> · {formatNumber(count)}
                  </span>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};
