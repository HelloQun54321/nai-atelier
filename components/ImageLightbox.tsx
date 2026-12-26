import { t, useLanguage } from '../services/i18n';
import React, { lazy, Suspense, useEffect, useState } from 'react';
import { ArrowLeft, ChevronLeft, ChevronRight, Maximize, Minus, Palette, Plus, X } from 'lucide-react';
import { ImagePreviewPortal } from './ImagePreviewPortal';
import { OriginalImage } from './SmartImage';
import { findLoadedDisplayUrl, useNeighborImagePreload } from '../services/imagePreload';
import { ImageShareOverlay, IMAGE_CARD_ACTION_CLASS } from './ImageShareActions';
import { PressRevealSurface } from './PressRevealSurface';
import { useImageViewport } from './useImageViewport';
import { isTopmostModal, useModalA11y } from './useModalA11y';
import { useMobileHistoryLayer } from './MobileUI';
import type { ImageGenerationData } from '../services/imageClipboardContext';
import type { CollectionTarget } from '../services/collectionFavorites';
import { buildMediaUrl, getMobileOriginalUrl, type MediaPreviewTransform } from '../services/mobileImageCache';
import type { NotifyFn } from './Layout';

const ArtistSamples = lazy(() => import('./PromptArtistSamples').then(module => ({ default: module.PromptArtistSamples })));

export const ImageLightbox:React.FC<React.PropsWithChildren<{
  src:string;placeholderSrc?:string;preloadSrcs?:string[];alt?:string;filename?:string;generationData?:ImageGenerationData;favorite?:CollectionTarget;artistSourcePrompt?:string;
  notify?:NotifyFn;
  onClose:()=>void;onSwipe?:(delta:number)=>void;customActions?:boolean;hideShareActions?:boolean;
  pager?: { index: number; count: number; onChange: (index: number) => void };
  zIndex?: number;
}>>=({src,placeholderSrc,preloadSrcs,alt='图片预览',filename='image.png',generationData,favorite,artistSourcePrompt,notify,onClose,onSwipe,customActions=false,hideShareActions=false,pager,children,zIndex})=>{
  useLanguage();
  const dialog=useModalA11y<HTMLDivElement>(true);
  const close=useMobileHistoryLayer(true,onClose,'image-zoom');
  const [failedSrc,setFailedSrc]=useState<string|null>(null);
  const [loadedSrc,setLoadedSrc]=useState<string|null>(null);
  const [retry,setRetry]=useState(0);
  const [artistsOpen,setArtistsOpen]=useState(false);
  useEffect(()=>setArtistsOpen(false),[src]);
  const failed=failedSrc===src;
  const currentKey=`${src}:${retry}`;
  const fullSrc=getMobileOriginalUrl(src);
  const resolvedPlaceholder=placeholderSrc??findLoadedDisplayUrl(src);
  const showPlaceholder=Boolean(resolvedPlaceholder&&resolvedPlaceholder!==fullSrc&&!failed&&loadedSrc!==currentKey);
  useNeighborImagePreload(preloadSrcs,true);
  const navigate=(delta:number)=>{
    if(!pager){onSwipe?.(delta);return;}
    const next=pager.index+delta;
    if(next>=0&&next<pager.count)pager.onChange(next);
  };
  const view=useImageViewport(src,undefined,navigate);
  useEffect(()=>{
    if(customActions)return;
    const key=(event:KeyboardEvent)=>{
      if(event.defaultPrevented||!isTopmostModal(dialog.current))return;
      if(event.key==='Escape'){event.preventDefault();if(artistsOpen)setArtistsOpen(false);else close();return;}
      if(event.isComposing||event.ctrlKey||event.metaKey||event.altKey||(event.target instanceof HTMLElement&&event.target.closest('input,textarea,select,[contenteditable="true"]')))return;
      if(pager&&pager.count>1&&(event.key==='ArrowLeft'||event.key==='ArrowRight')){event.preventDefault();navigate(event.key==='ArrowLeft'?-1:1);}
    };
    window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key);
  });
  return <ImagePreviewPortal><div ref={dialog} role="dialog" aria-modal="true" aria-label={t("图片预览")} style={{ zIndex }} className="fixed inset-0 z-[1500] overflow-hidden bg-black/90 backdrop-blur-sm">
    <PressRevealSurface elementRef={view.stageRef} pressResetKey={src} touchActions="bar" touchBarClassName="touch-action-bar--above-zoom" {...view.handlers} aria-label={t("图片平移与缩放")} className="absolute inset-0 overflow-hidden touch-none" onClick={event=>{if(event.target===event.currentTarget)close();}}>
      {showPlaceholder&&<img src={resolvedPlaceholder!} alt="" aria-hidden="true" draggable={false} style={view.imageStyle} className="pointer-events-none" />}
      <OriginalImage key={currentKey} src={src} alt={alt} draggable={false} loading="eager" className={showPlaceholder?'opacity-0':undefined} style={{...view.imageStyle,visibility:failed?'hidden':undefined}} onLoad={event=>{setLoadedSrc(currentKey);view.onLoad(event);setFailedSrc(null);}} onError={()=>setFailedSrc(src)} data-safe-mode-ignore="true" />
      {failed&&<button type="button" data-card-action="true" className="absolute left-1/2 top-1/2 z-30 -translate-x-1/2 -translate-y-1/2 rounded-xl bg-black/75 px-4 py-3 text-sm text-white" onClick={()=>{setFailedSrc(null);setRetry(value=>value+1);}}>{t('原图加载失败 · 重试')}</button>}
      {!customActions&&<>
        <button type="button" data-card-action="true" aria-label={t("返回图片详情")} className={`${IMAGE_CARD_ACTION_CLASS} absolute left-4 top-4 z-30 flex items-center justify-center`} onClick={close}><ArrowLeft className="h-5 w-5" /></button>
        {!hideShareActions&&<ImageShareOverlay imageUrl={src} filename={filename} generationData={generationData} favorite={favorite} notify={notify} className="!top-4 !right-4" />}
      </>}
      {children}
    </PressRevealSurface>
    {generationData && <button type="button" data-card-action="true" className={`${IMAGE_CARD_ACTION_CLASS} absolute left-16 top-4 z-40 flex items-center justify-center`} aria-label={t('查看画师')} title={t('查看画师')} aria-expanded={artistsOpen} onClick={()=>setArtistsOpen(value=>!value)}><Palette className="h-5 w-5" /></button>}
    {artistsOpen && generationData && <aside aria-label={t('画师样张')} className="appearance-panel absolute bottom-20 right-4 top-20 z-50 w-[min(24rem,calc(100vw-2rem))] overflow-y-auto rounded-2xl border border-gray-200/80 bg-white p-3 text-gray-900 shadow-xl dark:border-white/10 dark:bg-gray-900 dark:text-white" onKeyDown={event=>{if(event.key==='Escape'){event.stopPropagation();setArtistsOpen(false);}else if(event.key==='ArrowLeft'||event.key==='ArrowRight')event.stopPropagation();}}>
      <div className="mb-2 flex items-center justify-between"><span className="text-xs font-semibold text-gray-500 dark:text-gray-400">{t('画师样张')}</span><button type="button" className="mobile-touch inline-flex h-7 w-7 items-center justify-center rounded-lg text-gray-500 hover:bg-gray-100 hover:text-gray-900 dark:text-gray-400 dark:hover:bg-white/10 dark:hover:text-white" aria-label={t('关闭画师样张')} onClick={()=>setArtistsOpen(false)}><X className="h-4 w-4" /></button></div>
      <Suspense fallback={<p role="status" className="text-xs text-gray-500">{t('加载中…')}</p>}><ArtistSamples key={src} prompt={generationData.prompt} params={generationData.params} sourcePrompt={artistSourcePrompt} embedded /></Suspense>
    </aside>}
    <div data-card-action="true" data-image-preview-footer className="absolute inset-x-0 bottom-3 z-40 flex flex-col items-center justify-center gap-2 text-white" onPointerDown={event=>event.stopPropagation()}>
      {pager&&pager.count>1&&<div className="flex items-center gap-3">
        <button type="button" className={IMAGE_CARD_ACTION_CLASS} aria-label={t('上一张图片')} disabled={pager.index<=0} onClick={()=>navigate(-1)}><ChevronLeft className="mx-auto h-4 w-4" /></button>
        <span aria-live="polite" className="min-w-16 rounded-full bg-black/60 px-3 py-1 text-center text-xs tabular-nums">{pager.index+1} / {pager.count}</span>
        <button type="button" className={IMAGE_CARD_ACTION_CLASS} aria-label={t('下一张图片')} disabled={pager.index>=pager.count-1} onClick={()=>navigate(1)}><ChevronRight className="mx-auto h-4 w-4" /></button>
      </div>}
      <div className="flex items-center gap-2">
      <button type="button" className={IMAGE_CARD_ACTION_CLASS} aria-label={t("缩小图片")} disabled={view.zoom<=1} onClick={()=>view.zoomAt(view.zoom/1.25)}><Minus className="mx-auto h-4 w-4" /></button>
      <span className="w-12 text-center text-xs tabular-nums" aria-label={t("图片缩放比例")}>{Math.round(view.fit*view.zoom*100)}%</span>
      <button type="button" className={IMAGE_CARD_ACTION_CLASS} aria-label={t("放大图片")} disabled={view.zoom>=view.maxZoom} onClick={()=>view.zoomAt(view.zoom*1.25)}><Plus className="mx-auto h-4 w-4" /></button>
      <button type="button" className={IMAGE_CARD_ACTION_CLASS} aria-label={t("适应窗口")} onClick={view.reset}><Maximize className="mx-auto h-4 w-4" /></button>
      </div>
    </div>
  </div></ImagePreviewPortal>;
};

export interface ViewableGalleryItem {
  src: string;
  placeholderSrc?: string;
  alt?: string;
  filename?: string;
  generationData?: ImageGenerationData;
  artistSourcePrompt?: string;
  favorite?: CollectionTarget;
}

/** 详情原图点按进入同一大图查看器，原有详情滚动与分享控件仍留在原位。 */
export const ViewableImage:React.FC<React.ImgHTMLAttributes<HTMLImageElement>&{src:string;placeholderSrc?:string;filename?:string;generationData?:ImageGenerationData;artistSourcePrompt?:string;favorite?:CollectionTarget;previewTransform?:MediaPreviewTransform;previewZIndex?:number;notify?:NotifyFn;pager?:{index:number;count:number;onChange:(index:number)=>void};gallery?:ViewableGalleryItem[];galleryIndex?:number}>=({placeholderSrc,filename,generationData,artistSourcePrompt,favorite,previewTransform,previewZIndex,notify,pager,gallery,galleryIndex=0,onClick,onLoad,onError,className,...props})=>{
  useLanguage();
  const [open,setOpen]=useState(false);
  const [activeIndex,setActiveIndex]=useState(galleryIndex);
  const [loadedPreviewSrc,setLoadedPreviewSrc]=useState<string|null>(null);
  const [failedPreviewSrc,setFailedPreviewSrc]=useState<string|null>(null);
  const previewSrc=previewTransform?buildMediaUrl(props.src,'thumb-960',previewTransform):props.src;
  const resolvedPlaceholder=placeholderSrc??findLoadedDisplayUrl(props.src)??undefined;
  const showPlaceholder=Boolean(resolvedPlaceholder&&resolvedPlaceholder!==previewSrc&&loadedPreviewSrc!==previewSrc&&failedPreviewSrc!==previewSrc);
  const safeIndex=gallery&&gallery.length>0?Math.min(Math.max(0,activeIndex),gallery.length-1):0;
  const activeItem=gallery&&gallery.length>0?gallery[safeIndex]:null;
  const resolvedPager=gallery&&gallery.length>1?{index:safeIndex,count:gallery.length,onChange:setActiveIndex}:pager;
  const preloadSrcs=gallery&&gallery.length>1?[safeIndex-1,safeIndex+1].filter(idx=>idx>=0&&idx<gallery.length).map(idx=>getMobileOriginalUrl(gallery[idx].src)):undefined;
  const lightboxPlaceholder=activeItem?.placeholderSrc??(activeIndex===galleryIndex?(resolvedPlaceholder??(loadedPreviewSrc===previewSrc?previewSrc:undefined)):findLoadedDisplayUrl(activeItem?.src??props.src)??undefined);
  const mainImage=<OriginalImage {...props} src={previewSrc} draggable={false} className={showPlaceholder?`${className||''} absolute inset-0 opacity-0 pointer-events-none`:className} onLoad={event=>{setLoadedPreviewSrc(previewSrc);setFailedPreviewSrc(null);onLoad?.(event);}} onError={event=>{setFailedPreviewSrc(previewSrc);onError?.(event);}} onClick={onClick} />;
  return <><button type="button" className="contents [&:focus-visible>img]:outline-2 [&:focus-visible>img]:outline-indigo-500" aria-label={t("放大查看：{0}", [props.alt||'图片'])} onClick={event=>{event.stopPropagation();setActiveIndex(galleryIndex);setOpen(true);}}>{showPlaceholder?<span className="relative block w-full"><img src={resolvedPlaceholder} alt="" aria-hidden="true" draggable={false} className={`${className||''} pointer-events-none`} />{mainImage}</span>:mainImage}</button>
    {open&&<ImageLightbox zIndex={previewZIndex} src={activeItem?.src??props.src} placeholderSrc={lightboxPlaceholder} preloadSrcs={preloadSrcs} alt={activeItem?.alt??props.alt} filename={activeItem?.filename??filename} generationData={activeItem?.generationData??generationData} artistSourcePrompt={activeItem?.artistSourcePrompt??artistSourcePrompt} favorite={activeItem?.favorite??favorite} notify={notify} pager={resolvedPager} onClose={()=>setOpen(false)} />}</>;
};
