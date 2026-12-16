import React from 'react';
import { ArrowLeftRight, Ban, Heart, LoaderCircle } from 'lucide-react';
import { t, useLanguage } from '../services/i18n';
import type { ArtistSamplePack } from '../services/artistSamples';
import { ImageCardActions } from './ImageCardActions';
import { IMAGE_CARD_ACTION_TONE } from './ImageShareActions';

/** 画师库与 Roll 共用画师级操作，点击不改变卡片选择。 */
export const ArtistPreferenceActions: React.FC<{
  tag: string; blocked: boolean; preferred: boolean; disabled?: boolean;
  blockPending?: boolean; favoritePending?: boolean;
  onBlock: () => void; onFavorite: () => void;
  pack: ArtistSamplePack; onPackChange: (pack: ArtistSamplePack) => void;
  children?: React.ReactNode;
}> = ({ tag, blocked, preferred, disabled, blockPending = false, favoritePending = false, onBlock, onFavorite, pack, onPackChange, children }) => {
  useLanguage();
  const corner = 'mobile-touch flex h-11 w-11 items-center justify-center rounded-full border border-white/30 bg-black/45 text-white transition hover:bg-black/65 active:scale-95 active:bg-black/80 motion-reduce:active:scale-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white disabled:cursor-wait disabled:opacity-40 md:h-8 md:w-8';
  const nextPack = pack === 'v45' ? 'v5' : 'v45';
  const switchLabel = t('样张版本 {0}，切换为 {1}', [pack === 'v45' ? 'V4.5' : 'V5 Full', nextPack === 'v45' ? 'V4.5' : 'V5 Full']);
  const stop = (event: React.SyntheticEvent) => event.stopPropagation();
  return <>
    <button type="button" data-card-action="true" data-image-action-left="true" aria-label={t(blocked ? '取消屏蔽画师：{0}' : '屏蔽画师：{0}', [tag])} aria-pressed={blocked} aria-busy={blockPending} disabled={disabled || blockPending} onPointerDown={stop} onKeyDown={stop} onClick={event => { stop(event); onBlock(); }} className={`${corner} absolute left-2 top-2 z-20 ${blocked ? IMAGE_CARD_ACTION_TONE.blocked : 'hover-reveal-md'}`}>{blockPending ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Ban className="h-4 w-4" />}</button>
    <ImageCardActions singleColumn className="!gap-1" onClick={stop} onPointerDown={stop} onKeyDown={stop}>
      <button type="button" data-card-action="true" aria-label={t(preferred ? '取消偏好画师：{0}' : '偏好画师：{0}', [tag])} aria-pressed={preferred} aria-busy={favoritePending} disabled={disabled || favoritePending} onPointerDown={stop} onKeyDown={stop} onClick={event => { stop(event); onFavorite(); }} className={`${corner} ${preferred ? '!border-rose-400 !bg-rose-500 !text-white hover:!bg-rose-400' : 'hover-reveal-md'}`}>{favoritePending ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Heart className={`h-4 w-4 ${preferred ? 'fill-current' : ''}`} />}</button>
      {children}
      <button type="button" data-card-action="true" aria-label={switchLabel} title={switchLabel} onPointerDown={stop} onKeyDown={stop} onClick={event => { stop(event); onPackChange(nextPack); }} className={`${corner} hover-reveal-md flex-col gap-0.5`}><span className="text-micro font-bold leading-none">{pack === 'v45' ? 'V4.5' : 'V5F'}</span><ArrowLeftRight className="h-2 w-2" /></button>
    </ImageCardActions>
  </>;
};
