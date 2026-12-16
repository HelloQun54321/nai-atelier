import React from 'react';
import { Brush, Hash, Palette, UserRound } from 'lucide-react';
import { t } from '../../services/i18n';
import type { FootprintGallery, FootprintShot, UsageChainRow, UsageStats } from '../../services/usageStats';
import { Panel, PanelTitle, ShotImage, formatDay, formatNumber } from './footprintShared';

interface Props {
  stats: UsageStats;
  gallery: FootprintGallery | null;
  chains: UsageChainRow[];
  chainPreviews?: Map<string, string>;
  chainLabel: (chain: UsageChainRow) => string;
  onOpenChain: (chain: UsageChainRow) => void;
  onOpenArtist: (name: string) => void;
  onOpenSearch: (text: string) => void;
}

const Empty: React.FC = () => <p className="py-10 text-center text-sm text-gray-400">{t('暂无')}</p>;

const Initial: React.FC<{ name: string; className?: string }> = ({ name, className = '' }) => (
  <span aria-hidden="true" className={`flex h-full w-full items-center justify-center bg-gradient-to-br from-indigo-100 to-rose-100 font-black uppercase text-indigo-500 dark:from-indigo-950 dark:to-rose-950/60 dark:text-indigo-300 ${className}`}>{name.trim().charAt(0) || '·'}</span>
);

const ChainPoster: React.FC<{ chain: UsageChainRow; label: string; rank: number; shots: FootprintShot[]; share: number; size?: 'featured' | 'medium' | 'compact'; onOpen: () => void }> = ({ chain, label, rank, shots, share, size = 'medium', onOpen }) => {
  const featured = size === 'featured';
  const compact = size === 'compact';
  const sizeClass = featured
    ? 'col-span-2 row-span-2 aspect-[4/3] md:aspect-auto'
    : compact
      ? 'aspect-[3/4]'
      : 'aspect-[4/5] md:aspect-auto';
  return (
    <button type="button" onClick={onOpen} aria-label={`${label} · ${t('{0} 张', [formatNumber(chain.images)])}`} title={label}
      style={{ '--fp-i': rank } as React.CSSProperties}
      className={`fp-tile fp-pop group relative min-h-0 overflow-hidden rounded-2xl bg-gray-100 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:bg-gray-800 ${sizeClass}`}>
      {featured && shots.length >= 3 ? (
        <span className="grid h-full grid-cols-3 grid-rows-2 gap-1">
          <span className="col-span-2 row-span-2 overflow-hidden"><ShotImage shot={shots[0]} eager /></span>
          <span className="overflow-hidden"><ShotImage shot={shots[1]} eager /></span>
          <span className="overflow-hidden"><ShotImage shot={shots[2]} eager /></span>
        </span>
      ) : shots[0] ? <ShotImage shot={shots[0]} eager /> : <Initial name={label} className={featured ? 'text-6xl' : compact ? 'text-2xl' : 'text-4xl'} />}
      <span className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/80 via-black/15 to-transparent" />
      <span className={`fp-rank pointer-events-none absolute left-2.5 top-1 font-black leading-none ${featured ? 'text-7xl' : compact ? 'text-2xl' : 'text-4xl'}`}>{String(rank).padStart(2, '0')}</span>
      <span className={`absolute inset-x-0 bottom-0 text-white ${compact ? 'p-2.5' : 'p-3 md:p-4'}`}>
        <span className={`block truncate font-black leading-tight drop-shadow ${featured ? 'text-2xl md:text-3xl' : compact ? 'text-xs' : 'text-sm md:text-base'}`}>{label}</span>
        <span className={`mt-0.5 flex items-center gap-1.5 font-semibold text-white/80 ${compact ? 'text-micro' : 'text-xs'}`}>
          <span className="tabular-nums">{t('{0} 张', [formatNumber(chain.images)])}</span>
          {featured && <span className="tabular-nums">· {formatDay(chain.lastAt)}</span>}
        </span>
        {!compact && <span aria-hidden="true" className="mt-2 block h-1 overflow-hidden rounded-full bg-white/20"><span className="fp-grow-x block h-full origin-left rounded-full bg-white" style={{ width: `${Math.max(4, share * 100)}%` }} /></span>}
      </span>
    </button>
  );
};

export const FootprintRecipes: React.FC<Props> = ({ stats, gallery, chains, chainPreviews, chainLabel, onOpenChain, onOpenArtist, onOpenSearch }) => {
  const chainCovers = new Map((gallery?.chains || []).map(row => [row.key, row.shots]));
  const shotsForChain = (chain: UsageChainRow): FootprintShot[] => {
    const found = chainCovers.get(chain.name || chain.id) || chainCovers.get(chain.id);
    if (found?.length) return found;
    const preview = chainPreviews?.get(chain.id) || (chain.name ? chainPreviews?.get(chain.name) : undefined);
    return preview ? [{ id: `preview-${chain.id}`, imageUrl: preview, createdAt: chain.lastAt, favorite: false }] : [];
  };
  const artistCovers = new Map((gallery?.artists || []).map(row => [row.name, row.shot]));
  const characterCovers = new Map((gallery?.characters || []).map(row => [row.name, row.shot]));
  const tagCovers = new Map((gallery?.tags || []).map(row => [row.name, row.shot]));
  const total = Math.max(1, stats.totals.images);
  const posters = chains.slice(0, 5), rest = chains.slice(5, 10);
  const artistPeak = Math.max(1, stats.artists[0]?.images || 1);
  const tagPeak = Math.max(1, ...stats.tags.map(tag => tag.images));
  const tagFloor = Math.min(...stats.tags.map(tag => tag.images), tagPeak);

  return (
    <div className="grid gap-4 lg:grid-cols-12">
      <Panel index={0} aria-label={t('风格串')} className="p-4 lg:col-span-7">
        <PanelTitle icon={<Palette />} title={t('风格串')} count={formatNumber(stats.uniqueChains)} className="mb-3" />
        {!posters.length ? <Empty /> : <>
          <div className="grid grid-cols-2 gap-2 md:grid-cols-4 md:grid-rows-[repeat(2,minmax(140px,1fr))] md:gap-2.5 xl:h-[min(46vh,380px)] xl:grid-rows-2">
            {posters.map((chain, index) => <ChainPoster key={chain.name || chain.id} chain={chain} label={chainLabel(chain)} rank={index + 1} size={index === 0 ? 'featured' : 'medium'}
              shots={shotsForChain(chain)} share={chain.images / total} onOpen={() => onOpenChain(chain)} />)}
          </div>
          {rest.length > 0 && (
            <div className="mt-2.5 grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-5 md:gap-2.5">
              {rest.map((chain, index) => (
                <ChainPoster
                  key={chain.name || chain.id}
                  chain={chain}
                  label={chainLabel(chain)}
                  rank={index + 6}
                  size="compact"
                  shots={shotsForChain(chain)}
                  share={chain.images / total}
                  onOpen={() => onOpenChain(chain)}
                />
              ))}
            </div>
          )}
        </>}
      </Panel>

      <Panel index={1} aria-label={t('画师')} className="p-4 lg:col-span-5">
        <PanelTitle icon={<Brush />} title={t('画师')} count={formatNumber(stats.uniqueArtists)} className="mb-2" />
        {!stats.artists.length ? <Empty /> : <ol className="grid gap-0.5">
          {stats.artists.slice(0, 10).map((artist, index) => {
            const cover = artistCovers.get(artist.name);
            return <li key={artist.name} className="fp-rise" style={{ '--fp-i': index + 2 } as React.CSSProperties}>
              <button type="button" onClick={() => onOpenArtist(artist.name)} title={artist.name}
                className="mobile-touch group flex w-full items-center gap-3 rounded-xl px-2 py-1.5 text-left transition hover:bg-gray-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:hover:bg-gray-800/70">
                <span className={`w-5 flex-none text-right text-xs font-black tabular-nums ${index < 3 ? 'text-indigo-500' : 'text-gray-300 dark:text-gray-600'}`}>{index + 1}</span>
                <span className={`fp-tile h-11 w-11 flex-none overflow-hidden rounded-full ${index === 0 ? 'ring-2 ring-indigo-500 ring-offset-2 ring-offset-white dark:ring-offset-gray-850' : ''}`}>{cover ? <ShotImage shot={cover} eager /> : <Initial name={artist.name} />}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold text-gray-800 dark:text-gray-100">{artist.name}</span>
                  <span aria-hidden="true" className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-gray-100 dark:bg-gray-800"><span className="fp-grow-x block h-full origin-left rounded-full bg-indigo-500" style={{ width: `${artist.images / artistPeak * 100}%`, opacity: 1 - index * 0.06 }} /></span>
                </span>
                <span className="w-12 flex-none text-right text-xs font-bold tabular-nums text-gray-500 dark:text-gray-400">{formatNumber(artist.images)}</span>
              </button>
            </li>;
          })}
        </ol>}
      </Panel>

      <Panel index={2} aria-label={t('角色')} className="p-4 lg:col-span-7">
        <PanelTitle icon={<UserRound />} title={t('角色')} count={formatNumber(stats.uniqueCharacters)} className="mb-3" />
        {!stats.characters.length ? <Empty /> : <ol className="fp-scroll-x flex snap-x gap-3 overflow-x-auto pb-1">
          {stats.characters.slice(0, 10).map((character, index) => {
            const name = character.name || t('未命名角色');
            const cover = characterCovers.get(character.name);
            return <li key={character.id || name} className="fp-rise w-28 flex-none snap-start md:w-32" style={{ '--fp-i': index + 3 } as React.CSSProperties}>
              <button type="button" onClick={() => onOpenSearch(character.name)} title={name} className="fp-tile group block w-full text-left focus-visible:outline-none">
                <span className="relative block aspect-[3/4] overflow-hidden rounded-xl ring-indigo-500 group-focus-visible:ring-2">
                  {cover ? <ShotImage shot={cover} eager={index < 8} /> : <Initial name={name} className="text-3xl" />}
                  <span className="absolute bottom-1.5 right-1.5 rounded-full bg-black/60 px-1.5 text-micro font-bold tabular-nums text-white">{formatNumber(character.images)}</span>
                </span>
                <span className="mt-1.5 block truncate text-xs font-semibold text-gray-700 dark:text-gray-200">{name}</span>
              </button>
            </li>;
          })}
        </ol>}
      </Panel>

      <Panel index={3} aria-label={t('常用标签')} className="p-4 lg:col-span-5">
        <PanelTitle icon={<Hash />} title={t('常用标签')} className="mb-3" />
        {!stats.tags.length ? <Empty /> : <div className="flex flex-wrap items-center gap-x-2 gap-y-2">
          {stats.tags.map((tag, index) => {
            const weight = tagPeak === tagFloor ? 1 : (Math.sqrt(tag.images) - Math.sqrt(tagFloor)) / (Math.sqrt(tagPeak) - Math.sqrt(tagFloor));
            const cover = index < 3 ? tagCovers.get(tag.name) : undefined;
            return <button key={tag.name} type="button" onClick={() => onOpenSearch(tag.name)} title={t('{0} · {1} 张', [tag.name, formatNumber(tag.images)])}
              style={{ '--fp-i': index + 4, fontSize: `${0.78 + weight * 0.7}rem` } as React.CSSProperties}
              className={`fp-pop appearance-group mobile-touch inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-bold leading-tight transition hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${weight > 0.6 ? 'border-indigo-200 bg-indigo-50 text-indigo-700 dark:border-indigo-900 dark:bg-indigo-950/50 dark:text-indigo-200' : 'border-gray-200 bg-gray-50 text-gray-600 hover:border-indigo-300 hover:text-indigo-600 dark:border-gray-700 dark:bg-gray-800/60 dark:text-gray-300'}`}>
              {cover && <span className="-ml-1.5 h-6 w-6 flex-none overflow-hidden rounded-full"><ShotImage shot={cover} eager /></span>}
              <span>{tag.name}</span>
              <span className="text-[0.7em] font-semibold tabular-nums opacity-60">{formatNumber(tag.images)}</span>
            </button>;
          })}
        </div>}
      </Panel>
    </div>
  );
};
