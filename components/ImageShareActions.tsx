import { t, useLanguage } from '../services/i18n';
import React, { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Check, Copy, Download, Heart, LoaderCircle } from 'lucide-react';
import { copySharedImage, downloadSharedImage, useCleanSharedImages, useImageDownloadFormat } from '../services/imageSharing';
import { canOpenExportReceipt, openExportDirectory, type ExportCategory, type ExportReceipt } from '../services/exportLocation';
import { inferExportCategoryFromSource } from '../services/exportOrganization';
import type { ImageGenerationData } from '../services/imageClipboardContext';
import type { NotifyFn } from './Layout';
import { ImageCardActions } from './ImageCardActions';
import { collectionTargetActive, ensureCollection, loadCollection, subscribeCollection, toggleCollectionTarget, type CollectionTarget } from '../services/collectionFavorites';

// 尺寸统一走 --nai-float-control（设置里可调），缺省 36px；mobile-size-locked 让全局 44px 触控下限不把它撑成竖条。
export const IMAGE_CARD_ACTION_CLASS = 'nai-float-btn mobile-touch mobile-size-locked rounded-full border border-white/60 bg-black/45 text-white shadow hover:bg-black/65 active:scale-95 active:bg-black/80 motion-reduce:active:scale-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white dark:text-white/90';

/**
 * 图上浮钮的语义色：可执行动作一律保持统一的黑磨砂，只有指针移到这个钮、键盘聚焦或触摸按下时才显露动作色。
 * 已完成状态是例外：已收藏的玫红爱心、已保存／已收录的翠绿对勾留在图上，
 * 让跨页面一眼看到这件作品已经收过、已经存过；未完成状态仍只靠图标形状表达。
 */
export const IMAGE_CARD_ACTION_TONE = {
  save: 'hover:!border-emerald-300/70 hover:!bg-emerald-700 focus-visible:!bg-emerald-700 active:!bg-emerald-700',
  /** 已保存／已收录／已屏蔽：状态本身要常驻可见，所以不跟随悬停。 */
  saved: '!border-emerald-300/70 !bg-emerald-700 !text-white',
  /** 已屏蔽画师：和已收藏的玫红爱心同级，常驻红色实底，一眼看出这位不参与 Roll。 */
  blocked: '!border-red-300/70 !bg-red-600 !text-white',
  delete: 'hover:!border-red-300/70 hover:!bg-red-600 focus-visible:!bg-red-600 active:!bg-red-600',
  /** 普通实心主操作（设为封面等）沿用靛蓝，同样只在悬停时出现。 */
  primary: 'hover:!border-indigo-300/70 hover:!bg-indigo-700 focus-visible:!bg-indigo-700 active:!bg-indigo-700',
} as const;

interface Props {
  imageUrl: string;
  filename: string;
  notify?: NotifyFn;
  variant?: 'overlay' | 'toolbar' | 'compact' | 'card';
  className?: string;
  generationData?: ImageGenerationData;
  favorite?: CollectionTarget;
  favoriteActive?: boolean;
  favoritePending?: boolean;
  onToggleFavorite?: () => Promise<void> | void;
  onFavoriteChange?: (active: boolean) => void;
  revealClassName?: string;
  showFavorite?: boolean;
  /** 默认显示下载／复制；提示词库列表卡等只需爱心时关闭。 */
  showTransfer?: boolean;
  /** 导出分类（未指定时根据 favorite.sourceType 与文件名自动推断）。 */
  exportCategory?: ExportCategory;
}

function notifyDownloadResult(receipt: ExportReceipt | undefined, exportsGenerationData: boolean, notify?: NotifyFn) {
  if (!notify) return;
  if (!receipt || receipt.browserDownload || !receipt.saved) {
    notify(exportsGenerationData ? '已开始下载生成信息' : '已开始下载图片', 'success');
    return;
  }
  const message = receipt.path
    ? (exportsGenerationData ? t('已保存生成信息到 {0}', [receipt.path]) : t('已保存图片到 {0}', [receipt.path]))
    : (exportsGenerationData ? '已保存生成信息' : '已保存图片');
  if (!canOpenExportReceipt(receipt)) {
    notify(message, 'success');
    return;
  }
  notify(message, 'success', {
    action: {
      label: '打开文件夹',
      onClick: async () => {
        try {
          await openExportDirectory(receipt);
        } catch (cause) {
          notify(cause instanceof Error ? cause.message : '无法打开导出文件夹', 'error');
        }
      },
    },
  });
}

/** 已收藏的爱心留在图上，未收藏与下载／复制按共用规则显露；按目标布尔值订阅，单图收藏不连坐全站卡片重渲染。 */
export const ImageShareActions: React.FC<Props> = React.memo(function ImageShareActions({ imageUrl, filename, notify, variant = 'toolbar', className = '', generationData, favorite, favoriteActive, favoritePending, onToggleFavorite, onFavoriteChange, revealClassName = 'hover-reveal-md', showFavorite = true, showTransfer = true, exportCategory }) {
  useLanguage();
  const clean = useCleanSharedImages();
  const downloadFormat = useImageDownloadFormat();
  /** 设置选了 JSON 时，下载只导生成信息（图上没有就导空字段，不再悄悄回退成图片）。 */
  const exportsGenerationData = downloadFormat === 'json';
  const busyRef = useRef(false);
  const favoriteBusyRef = useRef(false);
  const doneTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [busy, setBusy] = useState('');
  const [doneAction, setDoneAction] = useState<'' | 'copy' | 'download'>('');
  const [favoriteBusy, setFavoriteBusy] = useState(false);
  const [error, setError] = useState('');
  const target: CollectionTarget = { imageUrl, title: filename.replace(/\.[^.]+$/, ''), ...generationData, ...favorite };
  const targetRef = useRef(target);
  targetRef.current = target;
  const readCollectionActive = useCallback(() => (showFavorite ? collectionTargetActive(targetRef.current) : false), [showFavorite]);
  const collectionActive = useSyncExternalStore(subscribeCollection, readCollectionActive, readCollectionActive);
  useEffect(() => { if (showFavorite) void ensureCollection().catch(() => {}); }, [showFavorite]);
  useEffect(() => () => { if (doneTimerRef.current) clearTimeout(doneTimerRef.current); }, []);
  const markDone = (action: 'copy' | 'download') => {
    setDoneAction(action);
    if (doneTimerRef.current) clearTimeout(doneTimerRef.current);
    doneTimerRef.current = setTimeout(() => {
      doneTimerRef.current = null;
      setDoneAction('');
    }, 1500);
  };
  const active = target.sourceType === 'history' && onToggleFavorite
    ? Boolean(favoriteActive || collectionActive)
    : favoriteActive ?? collectionActive;
  const variantGroup = target.sourceType === 'character' && Boolean(target.groupSourceIds?.length);
  const favoriteLabel = variantGroup ? active ? '取消所有变体收藏' : '收藏所有变体' : target.getGroup ? active ? '取消整组收藏' : '收藏整个作品组' : active ? '取消收藏' : '收藏';
  const toggleFavorite = async () => {
    if (favoriteBusyRef.current || favoritePending) return;
    favoriteBusyRef.current = true; setFavoriteBusy(true); setError('');
    try {
      if (onToggleFavorite) { await onToggleFavorite(); await loadCollection(); }
      else {
        const next = await toggleCollectionTarget(target);
        onFavoriteChange?.(next);
        notify?.(next ? (variantGroup ? '已收藏该角色的所有变体' : target.getGroup ? '已收藏整个作品组' : '已加入收藏库') : '已取消收藏', 'success');
      }
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : '收藏失败';
      setError(message); notify?.(message, 'error');
    } finally { favoriteBusyRef.current = false; setFavoriteBusy(false); }
  };
  const perform = async (action: 'copy' | 'download') => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(action);
    if (doneTimerRef.current) { clearTimeout(doneTimerRef.current); doneTimerRef.current = null; }
    setDoneAction('');
    setError('');
    try {
      if (action === 'copy') {
        if (generationData) await copySharedImage(imageUrl, clean, generationData);
        else await copySharedImage(imageUrl, clean);
        markDone('copy');
        notify?.('已复制图片', 'success');
      } else {
        const category = exportCategory ?? inferExportCategoryFromSource(favorite?.sourceType, filename);
        const receipt = await downloadSharedImage(imageUrl, filename, clean, generationData, { category });
        markDone('download');
        notifyDownloadResult(receipt, exportsGenerationData, notify);
      }
    } catch (cause) {
      if (cause instanceof DOMException && cause.name === 'AbortError') return;
      const message = cause instanceof Error ? cause.message : '图片操作失败';
      setError(message);
      notify?.(message, 'error');
    } finally { busyRef.current = false; setBusy(''); }
  };
  const iconOnly = variant === 'compact' || variant === 'card';
  const onImage = variant === 'card' || variant === 'overlay';
  const buttonClass = variant === 'card'
    ? IMAGE_CARD_ACTION_CLASS
    : variant === 'overlay'
    ? 'rounded bg-black/70 px-3 py-1.5 text-xs font-medium leading-4 text-white hover:bg-black/85 active:scale-95 motion-reduce:active:scale-100'
    : 'rounded-xl border border-gray-200 px-3 py-2 text-xs font-semibold text-gray-600 hover:bg-gray-50 active:scale-95 motion-reduce:active:scale-100 dark:border-gray-800 dark:text-gray-300 dark:hover:bg-gray-800';
  const actions = [
    { action: 'download' as const, label: '下载', title: exportsGenerationData ? '下载生成信息' : '下载图片', Icon: Download },
    { action: 'copy' as const, label: '复制', title: '复制图片', Icon: Copy },
  ];
  return <div data-card-action="true" aria-busy={Boolean(busy) || favoriteBusy} className={`image-share-actions flex flex-wrap ${variant === 'overlay' ? 'items-stretch' : 'items-center'} gap-2 ${className}`} onClick={event => event.stopPropagation()} onPointerDown={event => event.stopPropagation()} onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') event.stopPropagation(); }}>
    {showFavorite && <button type="button" data-image-favorite="true" aria-pressed={active}
      title={t(favoriteLabel)}
      aria-label={t(favoriteLabel)}
      aria-busy={Boolean(favoriteBusy || favoritePending)} disabled={favoriteBusy || favoritePending} onClick={() => void toggleFavorite()}
      className={`${onImage && !active ? revealClassName : ''} inline-flex shrink-0 items-center justify-center gap-1.5 transition disabled:cursor-wait disabled:opacity-50 ${buttonClass} ${active ? '!border-rose-400 !bg-rose-500 !text-white hover:!bg-rose-400' : ''} ${variant === 'compact' ? '!h-10 !w-10 !px-0' : ''}`}>
      {favoriteBusy || favoritePending ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Heart className={`h-4 w-4 ${active ? 'fill-current' : ''}`} />}
      {!iconOnly && <span>{t('收藏')}</span>}
    </button>}
    {showTransfer && actions.map(({ action, label, title, Icon }) => {
      const iconClass = variant === 'overlay' ? 'h-3.5 w-3.5' : 'h-4 w-4';
      const done = doneAction === action;
      return <button
        key={action} type="button" title={t(title)} aria-label={t(title)}
        aria-busy={busy === action} disabled={Boolean(busy)} onClick={() => void perform(action)}
        className={`${variant === 'card' ? revealClassName : ''} ${variant === 'overlay' || variant === 'card' ? '' : 'mobile-touch min-h-10'} inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap transition disabled:cursor-wait disabled:opacity-50 ${buttonClass} ${done ? (onImage ? '!border-emerald-300/80 !bg-emerald-600/90 !text-white' : '!border-emerald-400/70 !text-emerald-600 dark:!text-emerald-400') : ''} ${variant === 'compact' ? '!h-10 !w-10 !px-0' : ''}`}
      >
        {busy === action ? <LoaderCircle className={`${iconClass} animate-spin`} /> : done ? <Check className={iconClass} strokeWidth={2.75} /> : <Icon className={iconClass} />}
        {!iconOnly && <span>{t(label)}</span>}
      </button>;
    })}
    {error && <span role="alert" className={variant === 'card' && notify ? 'sr-only' : `basis-full text-xs ${variant === 'overlay' || variant === 'card' ? 'max-w-64 rounded-lg bg-black/80 p-2 text-red-300' : 'text-red-600 dark:text-red-400'}`}>{t(error)}</span>}
  </div>;
});

/** 右上角依次为收藏、下载、复制；已收藏才留在图上，短封面向左换列。 */
export const ImageShareOverlay: React.FC<Omit<Props, 'variant'>> = React.memo(function ImageShareOverlay({ className = '', ...props }) {
  return <ImageCardActions className={className}><ImageShareActions {...props} variant="card" /></ImageCardActions>;
});
