import React, { useMemo, useState } from 'react';
import { ArrowRight, Sparkles } from 'lucide-react';
import { SmartImage } from '../SmartImage';
import { getLanguage, t, useLanguage } from '../../services/i18n';
import { getNaiModelDisplayLabel } from '../../services/naiModels';
import { aspectFrameBox, filterDistinctiveTags, formatCharacterLabel } from '../../services/footprintInsights';
import type { PromptChain } from '../../types';
import type { UsageChainRow, UsageStats } from '../../services/usageStats';

interface AestheticHallOfFameProps {
  stats: UsageStats;
  groupedChains: UsageChainRow[];
  chains: PromptChain[];
  chainCoverMap: Map<string, string>;
  chainLabel: (chain: UsageChainRow) => string;
  onOpenChain: (chain: UsageChainRow) => void;
  onOpenArtist: (name: string) => void;
  onOpenCharacter: (rawName: string) => void;
  onOpenTag: (tag: string) => void;
  onOpenModel: (model: string) => void;
  onOpenOperation: (operation: string) => void;
  onOpenHistory: () => void;
}

const OPERATION_LABELS: Record<string, string> = {
  'text-to-image': '文生图',
  'image-to-image': '图生图',
  img2img: '图生图',
  inpaint: '局部重绘',
  outpaint: '扩图',
};

const MODEL_SEGMENT_COLORS = [
  'var(--fp-accent)',
  'color-mix(in srgb, var(--fp-accent) 68%, #06b6d4)',
  'color-mix(in srgb, var(--fp-accent) 52%, #ec4899)',
  'color-mix(in srgb, var(--fp-accent) 44%, #f59e0b)',
  'color-mix(in srgb, var(--color-gray-400, #9ca3af) 65%, transparent)',
];

const formatNumber = (value: number) => value.toLocaleString(getLanguage());
const formatDay = (timestamp: number) => {
  if (!timestamp) return t('暂无');
  return new Intl.DateTimeFormat(getLanguage(), { month: 'short', day: 'numeric' }).format(new Date(timestamp));
};

interface VisualRankItemProps {
  rank: number;
  title: string;
  subtitle?: string;
  rawTooltip?: string;
  images: number;
  maxImages: number;
  lastAt: number;
  coverUrl?: string;
  onClick: () => void;
}

const VisualRankItem: React.FC<VisualRankItemProps> = ({
  rank,
  title,
  subtitle,
  rawTooltip,
  images,
  maxImages,
  lastAt,
  coverUrl,
  onClick,
}) => {
  const ratio = maxImages > 0 ? Math.max(5, Math.round((images / maxImages) * 100)) : 0;
  return (
    <button
      type="button"
      onClick={onClick}
      title={rawTooltip || title}
      className="fp-rank-row group flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
    >
      <span className="fp-rank-fill" style={{ width: `${ratio}%` }} aria-hidden="true" />
      <span className={`relative z-10 w-4 shrink-0 text-center text-xs font-bold tabular-nums ${rank === 1 ? 'text-indigo-600 dark:text-indigo-300' : 'text-gray-400 dark:text-gray-500'}`}>
        {rank}
      </span>

      {coverUrl ? (
        <span className="relative z-10 h-10 w-10 shrink-0 overflow-hidden rounded-lg bg-gray-200/70 shadow-xs dark:bg-gray-800">
          <SmartImage
            src={coverUrl}
            alt={title}
            thumbnailVariant="thumb-320"
            className="h-full w-full object-cover"
            containerClassName="h-full w-full"
          />
        </span>
      ) : (
        <span className="relative z-10 flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-gray-100/90 text-xs font-bold text-gray-500 dark:bg-gray-800/80 dark:text-gray-400">
          {title.slice(0, 2).toUpperCase()}
        </span>
      )}

      <span className="relative z-10 min-w-0 flex-1">
        <span className="block truncate text-sm font-semibold text-gray-900 dark:text-gray-100">{title}</span>
        <span className="mt-0.5 block truncate text-xs text-gray-500 dark:text-gray-400">
          {subtitle ? `${subtitle} · ${t('最近 {0}', [formatDay(lastAt)])}` : t('最近 {0}', [formatDay(lastAt)])}
        </span>
      </span>

      <span className="relative z-10 flex shrink-0 items-center gap-1.5">
        <span className="text-sm font-bold tabular-nums text-gray-900 dark:text-white">{formatNumber(images)}</span>
        <ArrowRight className="h-3.5 w-3.5 text-gray-400 opacity-0 transition-opacity duration-150 group-hover:opacity-100 dark:text-gray-500" />
      </span>
    </button>
  );
};

export const AestheticHallOfFame: React.FC<AestheticHallOfFameProps> = ({
  stats,
  groupedChains,
  chains,
  chainCoverMap,
  chainLabel,
  onOpenChain,
  onOpenArtist,
  onOpenCharacter,
  onOpenTag,
  onOpenModel,
  onOpenOperation,
  onOpenHistory,
}) => {
  useLanguage();
  const [showAllTags, setShowAllTags] = useState(false);
  const [expandCharacters, setExpandCharacters] = useState(false);

  const characterChains = useMemo(() => chains.filter(item => item.type === 'character'), [chains]);
  const maxChainImages = groupedChains[0]?.images || 1;
  const maxArtistImages = stats.artists[0]?.images || 1;
  const maxCharacterImages = stats.characters[0]?.images || 1;

  const totalModelImages = useMemo(() => stats.models.reduce((sum, item) => sum + item.images, 0), [stats.models]);
  const totalSizeImages = useMemo(() => stats.sizes.reduce((sum, item) => sum + item.images, 0), [stats.sizes]);
  const totalOpImages = useMemo(() => stats.operations.reduce((sum, item) => sum + item.images, 0), [stats.operations]);
  const topSteps = stats.steps[0];

  const { distinctive, boilerplateCount } = useMemo(() => filterDistinctiveTags(stats.tags), [stats.tags]);
  const canFilterTags = distinctive.length > 0 && boilerplateCount > 0;
  const visibleTags = useMemo(() => {
    const source = showAllTags || !canFilterTags ? stats.tags : distinctive;
    return source.slice(0, 20);
  }, [showAllTags, canFilterTags, stats.tags, distinctive]);
  const maxTagCount = visibleTags[0]?.images || 1;
  const minTagCount = visibleTags[visibleTags.length - 1]?.images || 1;

  const formattedCharacters = useMemo(
    () => stats.characters.slice(0, expandCharacters ? 8 : 5).map(character => {
      const formatted = formatCharacterLabel(character.name, characterChains);
      const coverUrl = formatted.matchedChain?.previewImage || stats.covers?.characters?.[character.name];
      return { character, formatted, coverUrl };
    }),
    [stats.characters, stats.covers?.characters, characterChains, expandCharacters],
  );

  const craftRates = useMemo(() => {
    const base = Math.max(1, stats.totals.images);
    return [
      { label: t('多角色槽'), images: stats.characterUsage.images, slots: stats.characterUsage.slots, pct: Math.min(100, Math.round((stats.characterUsage.images / base) * 100)) },
      { label: t('氛围参考'), images: stats.vibeUsage.images, slots: stats.vibeUsage.slots, pct: Math.min(100, Math.round((stats.vibeUsage.images / base) * 100)) },
      { label: t('精准参考'), images: stats.referenceUsage.images, slots: stats.referenceUsage.slots, pct: Math.min(100, Math.round((stats.referenceUsage.images / base) * 100)) },
    ];
  }, [stats.totals.images, stats.characterUsage, stats.vibeUsage, stats.referenceUsage]);

  return (
    <div className="space-y-4">
      {/* Row 1：风格串画廊榜 & 画师画廊榜 */}
      <div className="grid min-w-0 gap-4 lg:grid-cols-2">
        <section className="appearance-card appearance-group min-w-0 rounded-2xl border border-gray-200/80 bg-white p-4 md:p-5 dark:border-gray-800 dark:bg-gray-850">
          <div className="mb-3 flex items-baseline justify-between gap-3">
            <div className="flex items-baseline gap-2">
              <h2 className="text-base font-bold tracking-tight text-gray-900 dark:text-white">{t('风格串使用排行')}</h2>
              <span className="text-xs tabular-nums text-gray-400 dark:text-gray-500">{formatNumber(stats.uniqueChains)}</span>
            </div>
            <button type="button" onClick={onOpenHistory} className="text-xs font-semibold text-indigo-600 hover:underline dark:text-indigo-300">
              {t('打开历史')}
            </button>
          </div>

          {groupedChains.length ? (
            <div className="space-y-1">
              {groupedChains.slice(0, 7).map((chain, index) => (
                <VisualRankItem
                  key={chain.name || chain.id}
                  rank={index + 1}
                  title={chainLabel(chain)}
                  images={chain.images}
                  maxImages={maxChainImages}
                  lastAt={chain.lastAt}
                  coverUrl={chainCoverMap.get(chain.id) || (chain.name ? chainCoverMap.get(`name:${chain.name}`) : undefined) || stats.covers?.chains?.[chain.id]}
                  onClick={() => onOpenChain(chain)}
                />
              ))}
            </div>
          ) : (
            <p className="py-10 text-center text-sm text-gray-400">{t('暂无')}</p>
          )}
        </section>

        <section className="appearance-card appearance-group min-w-0 rounded-2xl border border-gray-200/80 bg-white p-4 md:p-5 dark:border-gray-800 dark:bg-gray-850">
          <div className="mb-3 flex items-baseline justify-between gap-3">
            <div className="flex items-baseline gap-2">
              <h2 className="text-base font-bold tracking-tight text-gray-900 dark:text-white">{t('画师使用排行')}</h2>
              <span className="text-xs tabular-nums text-gray-400 dark:text-gray-500">{formatNumber(stats.uniqueArtists)}</span>
            </div>
            {stats.artistScan.truncated && (
              <span className="text-xs tabular-nums text-gray-400">{t('近 {0} 张', [formatNumber(stats.artistScan.scanned)])}</span>
            )}
          </div>

          {stats.artists.length ? (
            <div className="space-y-1">
              {stats.artists.slice(0, 7).map((artist, index) => (
                <VisualRankItem
                  key={artist.name}
                  rank={index + 1}
                  title={artist.name}
                  images={artist.images}
                  maxImages={maxArtistImages}
                  lastAt={artist.lastAt}
                  coverUrl={stats.covers?.artists?.[artist.name]}
                  onClick={() => onOpenArtist(artist.name)}
                />
              ))}
            </div>
          ) : (
            <p className="py-10 text-center text-sm text-gray-400">{t('暂无')}</p>
          )}
        </section>
      </div>

      {/* Row 2：创作指纹（Creative DNA） × 角色印象与审美词云 */}
      <div className="grid min-w-0 gap-4 lg:grid-cols-[0.95fr_1.05fr]">
        {/* 左：创作指纹 */}
        <section className="appearance-card appearance-group flex min-w-0 flex-col justify-between gap-5 rounded-2xl border border-gray-200/80 bg-white p-4 md:p-5 dark:border-gray-800 dark:bg-gray-850">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="text-base font-bold tracking-tight text-gray-900 dark:text-white">{t('创作指纹')}</h2>
            {topSteps && (
              <span className="text-xs font-semibold tabular-nums text-gray-500 dark:text-gray-400">
                {t('{0} 步', [topSteps.steps])}
              </span>
            )}
          </div>

          {/* 1) 画幅比例真实画框剪影 */}
          {stats.sizes.length > 0 && (
            <div>
              <div className="mb-2.5 text-xs font-semibold text-gray-500 dark:text-gray-400">{t('常用画幅比例')}</div>
              <div className="grid grid-cols-3 gap-2">
                {stats.sizes.slice(0, 3).map((size, idx) => {
                  const frame = aspectFrameBox(size.width, size.height, 40);
                  const pct = totalSizeImages > 0 ? Math.max(1, Math.round((size.images / totalSizeImages) * 100)) : 0;
                  return (
                    <div
                      key={`${size.width}x${size.height}`}
                      className="flex min-w-0 flex-col items-center justify-between rounded-xl bg-gray-50/80 px-1.5 py-2.5 text-center sm:px-2.5 sm:py-3 dark:bg-gray-900/45"
                    >
                      <div className="flex h-11 items-center justify-center">
                        <div
                          aria-hidden="true"
                          className="rounded-[4px] border-2 transition-colors"
                          style={{
                            width: `${frame.w}px`,
                            height: `${frame.h}px`,
                            borderColor: idx === 0 ? 'var(--fp-accent)' : 'color-mix(in srgb, var(--fp-accent) 45%, var(--color-gray-400, #9ca3af))',
                            backgroundColor: idx === 0 ? 'var(--fp-bar-tint)' : 'transparent',
                          }}
                        />
                      </div>
                      <div className="mt-2 w-full truncate text-[11px] font-bold tabular-nums text-gray-900 sm:text-xs dark:text-gray-100">
                        {size.width}×{size.height}
                      </div>
                      <div className="mt-0.5 w-full truncate text-[11px] tabular-nums text-gray-400 sm:text-xs dark:text-gray-500">
                        {t(frame.label)} · {pct}%
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* 2) 模型占比分段彩条 */}
          {stats.models.length > 0 && (
            <div>
              <div className="mb-2 text-xs font-semibold text-gray-500 dark:text-gray-400">{t('模型占比')}</div>
              <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-gray-100 dark:bg-gray-800" role="img" aria-label={t('模型分布')}>
                {stats.models.slice(0, 5).map((model, index) => {
                  const pct = totalModelImages > 0 ? (model.images / totalModelImages) * 100 : 0;
                  return (
                    <button
                      key={model.model}
                      type="button"
                      onClick={() => onOpenModel(model.model)}
                      title={`${getNaiModelDisplayLabel(model.model)} · ${formatNumber(model.images)} 张 (${Math.round(pct)}%)`}
                      style={{ width: `${Math.max(2, pct)}%`, backgroundColor: MODEL_SEGMENT_COLORS[index % MODEL_SEGMENT_COLORS.length] }}
                      className="h-full transition-opacity hover:opacity-80"
                    />
                  );
                })}
              </div>
              <div className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1.5">
                {stats.models.slice(0, 5).map((model, index) => {
                  const pct = totalModelImages > 0 ? Math.max(1, Math.round((model.images / totalModelImages) * 100)) : 0;
                  return (
                    <button
                      key={model.model}
                      type="button"
                      onClick={() => onOpenModel(model.model)}
                      className="inline-flex items-center gap-1.5 text-xs text-gray-600 transition-colors hover:text-indigo-600 dark:text-gray-300 dark:hover:text-indigo-300"
                    >
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: MODEL_SEGMENT_COLORS[index % MODEL_SEGMENT_COLORS.length] }}
                      />
                      <span className="font-medium">{getNaiModelDisplayLabel(model.model)}</span>
                      <span className="tabular-nums text-gray-400">{pct}%</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* 3) 生成方式与参考技法进度条 */}
          <div className="grid gap-4 border-t pt-4 sm:grid-cols-2" style={{ borderColor: 'var(--fp-hairline)' }}>
            <div className="min-w-0">
              <div className="mb-2 text-xs font-semibold text-gray-500 dark:text-gray-400">{t('生成方式')}</div>
              <div className="space-y-2">
                {stats.operations.map(operation => {
                  const pct = totalOpImages > 0 ? Math.round((operation.images / totalOpImages) * 100) : 0;
                  return (
                    <button
                      key={operation.operation}
                      type="button"
                      onClick={() => onOpenOperation(operation.operation)}
                      className="group block w-full text-left"
                    >
                      <div className="flex items-baseline justify-between gap-2 text-xs">
                        <span className="shrink-0 whitespace-nowrap font-medium text-gray-700 group-hover:text-indigo-600 dark:text-gray-200 dark:group-hover:text-indigo-300">
                          {t(OPERATION_LABELS[operation.operation] || operation.operation)}
                        </span>
                        <span className="shrink-0 whitespace-nowrap tabular-nums text-gray-400">{formatNumber(operation.images)}</span>
                      </div>
                      <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-gray-100 dark:bg-gray-800">
                        <div className="h-full rounded-full" style={{ width: `${Math.max(3, pct)}%`, backgroundColor: 'var(--fp-accent)' }} />
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="min-w-0">
              <div className="mb-2 text-xs font-semibold text-gray-500 dark:text-gray-400">{t('参考与多角色技法')}</div>
              <div className="space-y-2">
                {craftRates.map(item => (
                  <div key={item.label}>
                    <div className="flex items-baseline justify-between gap-2 text-xs">
                      <span className="shrink-0 whitespace-nowrap font-medium text-gray-700 dark:text-gray-200">{item.label}</span>
                      <span className="truncate whitespace-nowrap text-[11px] tabular-nums text-gray-400" title={t('{0} 张 · {1} 槽', [formatNumber(item.images), formatNumber(item.slots)])}>
                        {t('{0} 张 · {1} 槽', [formatNumber(item.images), formatNumber(item.slots)])}
                      </span>
                    </div>
                    <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-gray-100 dark:bg-gray-800">
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${item.images > 0 ? Math.max(3, item.pct) : 0}%`,
                          backgroundColor: 'color-mix(in srgb, var(--fp-accent) 72%, transparent)',
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* 右：角色印象（清洗命名+头像） + 提纯题材词云 */}
        <section className="appearance-card appearance-group flex min-w-0 flex-col justify-between gap-5 rounded-2xl border border-gray-200/80 bg-white p-4 md:p-5 dark:border-gray-800 dark:bg-gray-850">
          {/* 上半部：角色使用排行 */}
          <div>
            <div className="mb-3 flex items-baseline justify-between gap-3">
              <div className="flex items-baseline gap-2">
                <h2 className="text-base font-bold tracking-tight text-gray-900 dark:text-white">{t('角色使用排行')}</h2>
                <span className="text-xs tabular-nums text-gray-400 dark:text-gray-500">{formatNumber(stats.uniqueCharacters)}</span>
              </div>
              {stats.characters.length > 5 && (
                <button
                  type="button"
                  onClick={() => setExpandCharacters(prev => !prev)}
                  className="text-xs font-semibold text-indigo-600 hover:underline dark:text-indigo-300"
                >
                  {expandCharacters ? t('收起') : t('展开')}
                </button>
              )}
            </div>

            {formattedCharacters.length ? (
              <div className="space-y-1">
                {formattedCharacters.map(({ character, formatted, coverUrl }, index) => (
                  <VisualRankItem
                    key={character.id}
                    rank={index + 1}
                    title={formatted.title || t('未命名角色')}
                    subtitle={formatted.subtitle}
                    rawTooltip={character.name}
                    images={character.images}
                    maxImages={maxCharacterImages}
                    lastAt={character.lastAt}
                    coverUrl={coverUrl}
                    onClick={() => onOpenCharacter(character.name)}
                  />
                ))}
              </div>
            ) : (
              <p className="py-6 text-center text-sm text-gray-400">{t('暂无')}</p>
            )}
          </div>

          {/* 下半部：审美词云（默认滤掉画质起手式） */}
          <div className="border-t pt-4" style={{ borderColor: 'var(--fp-hairline)' }}>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <Sparkles className="h-3.5 w-3.5 text-indigo-500 dark:text-indigo-300" />
                <h3 className="text-sm font-bold text-gray-900 dark:text-white">{t('常用标签')}</h3>
              </div>

              {canFilterTags && (
                <div className="inline-flex items-center rounded-lg bg-gray-100/90 p-0.5 text-xs font-medium dark:bg-gray-800/80">
                  <button
                    type="button"
                    aria-pressed={!showAllTags}
                    onClick={() => setShowAllTags(false)}
                    className={`rounded-md px-2 py-0.5 transition-colors ${!showAllTags ? 'bg-white text-gray-900 shadow-xs dark:bg-gray-700 dark:text-white' : 'text-gray-500 hover:text-gray-800 dark:text-gray-400 dark:hover:text-gray-200'}`}
                  >
                    {t('精选')}
                  </button>
                  <button
                    type="button"
                    aria-pressed={showAllTags}
                    onClick={() => setShowAllTags(true)}
                    className={`rounded-md px-2 py-0.5 transition-colors ${showAllTags ? 'bg-white text-gray-900 shadow-xs dark:bg-gray-700 dark:text-white' : 'text-gray-500 hover:text-gray-800 dark:text-gray-400 dark:hover:text-gray-200'}`}
                  >
                    {t('全部')}
                  </button>
                </div>
              )}
            </div>

            {visibleTags.length ? (
              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1.5">
                {visibleTags.map(tag => {
                  const span = Math.max(1, maxTagCount - minTagCount);
                  const weight = (tag.images - minTagCount) / span;
                  const sizeClass = weight >= 0.66
                    ? 'text-base font-bold text-gray-900 dark:text-white'
                    : weight >= 0.3
                      ? 'text-sm font-semibold text-gray-700 dark:text-gray-200'
                      : 'text-xs font-medium text-gray-500 dark:text-gray-400';
                  return (
                    <button
                      key={tag.name}
                      type="button"
                      onClick={() => onOpenTag(tag.name)}
                      title={`${tag.name} · ${formatNumber(tag.images)}`}
                      className={`fp-tag-word mobile-touch inline-flex items-baseline gap-1 rounded-lg px-2 py-1 ${sizeClass}`}
                    >
                      <span>{tag.name}</span>
                      <span className="text-[11px] font-normal tabular-nums opacity-60">{formatNumber(tag.images)}</span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <p className="py-4 text-center text-sm text-gray-400">{t('暂无')}</p>
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
