import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, Copy, Folder, LoaderCircle, Trash2 } from 'lucide-react';
import type { PromptChain } from '../types';
import { t } from '../services/i18n';
import { getCustomChainTags } from '../services/chainTags';
import { librarySectionOf, type PromptCardBadge } from '../services/promptLibraryEntries';
import { useGalleryFrostedCaption } from '../services/appearancePreferences';
import { mobileGalleryClassName, mobileGalleryStyle, useMobileImageDisplayPreferences } from '../services/imageDisplayPreferences';
import { PressRevealSurface } from './PressRevealSurface';
import { SmartImage } from './SmartImage';
import { ImageCardActions } from './ImageCardActions';
import { IMAGE_CARD_ACTION_CLASS, IMAGE_CARD_ACTION_TONE, ImageShareActions } from './ImageShareActions';
import { CardBookmarkActionButton } from './ReadingBookmarkButton';
import { ShortestColumnMasonry, useMasonryColumnCount } from './ShortestColumnMasonry';
import { useGalleryLoadMore } from './useGalleryLoadMore';
import { useImageRatios } from './useImageRatios';
import { PromptLibraryCoverGenerateButton, PromptLibraryCoverGenerationStatus } from './usePromptLibraryCoverActions';
import type { PromptLibraryCoverGeneration } from '../services/promptLibraryCoverGeneration';

/** 统一采用全站 data-badge-tone 中性胶囊 + 语义彩点/图标，文件夹走带 Folder 图标的中性胶囊。 */
const CARD_BADGE_BASE_CLASS = 'gallery-card-badge inline-flex min-w-0 max-w-28 items-center gap-1 rounded-full border';

/**
 * 提示词库统一 2:3 视觉卡片：
 * - 有封面（含流式生成中预览）：沿用全站 2:3 磨砂视觉图卡；
 * - 无封面：保持相同 2:3 比例与底栏结构，画幅区优雅展示英文提示词正文，避免高度收缩导致悬浮按钮与生成中状态重叠。
 */
const getPromptLibraryChainKey = (chain: PromptChain) => chain.id;

export const PromptLibraryCard = React.memo(function PromptLibraryCard({
  chain,
  label: _label,
  title,
  summary,
  bilingualPreview,
  tagContent,
  badges,
  purposeStatus,
  copyText,
  usageCount = 0,
  openLabel,
  selected = false,
  selecting = false,
  checked = false,
  bookmarked = false,
  onToggleSelect,
  onToggleBookmark,
  dimmed = false,
  busy = false,
  deleteDisabled = busy,
  draggable = false,
  onDragStart,
  onOpen,
  onDelete,
  onClearCover: _onClearCover,
  actions,
  mediaInfo,
  notify,
  coverGeneration,
  coverBusy = false,
  coverDisabled = false,
  onGenerateCover,
  onManageCoverGeneration,
}: {
  chain: PromptChain;
  label?: string;
  title?: React.ReactNode;
  summary?: React.ReactNode;
  bilingualPreview?: string;
  tagContent?: React.ReactNode;
  badges?: PromptCardBadge[];
  /** 仅在片段无法作为单一用途纯片段抽取时传入（未标记/混合）；正常可抽取态不展示。 */
  purposeStatus?: 'unmarked' | 'mixed';
  copyText?: string;
  usageCount?: number;
  openLabel?: string;
  selected?: boolean;
  selecting?: boolean;
  checked?: boolean;
  bookmarked?: boolean;
  onToggleSelect?: () => void;
  onToggleBookmark?: () => void;
  dimmed?: boolean;
  busy?: boolean;
  deleteDisabled?: boolean;
  draggable?: boolean;
  onDragStart?: React.DragEventHandler<HTMLElement>;
  onOpen: () => void;
  onDelete?: () => void;
  onClearCover?: () => Promise<void>;
  actions?: React.ReactNode;
  mediaInfo?: React.ReactNode;
  notify: (message: string, kind?: 'success' | 'error') => void;
  coverGeneration?: PromptLibraryCoverGeneration;
  coverBusy?: boolean;
  coverDisabled?: boolean;
  onGenerateCover?: () => void;
  onManageCoverGeneration?: (chainId: string, action: 'approve' | 'resume') => Promise<void>;
}) {
  const frosted = useGalleryFrostedCaption();
  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [copied, setCopied] = useState(false);
  const [imageRatio, setImageRatio] = useState<{ src: string; value: number }>();

  useEffect(() => () => { if (copyTimer.current) clearTimeout(copyTimer.current); }, []);

  const name = chain.name?.trim() || t('未命名');
  const section = librarySectionOf(chain);
  const combination = section === 'saved';
  const streamingPreview = coverGeneration?.session?.preview?.image
    || (coverGeneration?.phase === 'save_failed' || coverGeneration?.phase === 'saving' ? coverGeneration.item?.imageUrl : coverGeneration?.phase === 'failed' ? coverGeneration.preview : undefined)
    || coverGeneration?.previewImage;
  const imageSrc = streamingPreview || chain.previewImage;
  const ratio = imageSrc && imageRatio && imageRatio.src === imageSrc ? imageRatio.value : 2 / 3;
  const effectiveCopyText = copyText ?? (chain.basePrompt || '').trim();
  const activeHighlight = selecting ? checked : selected;
  const captionNote = bilingualPreview || chain.description?.trim() || (imageSrc ? summary : undefined);
  const promptStageContent = summary || effectiveCopyText || chain.basePrompt || t('还没有提示词');

  const handleCopyPrompt = async (event: React.MouseEvent) => {
    event.stopPropagation();
    if (!effectiveCopyText) {
      notify(t('还没有提示词'), 'error');
      return;
    }
    try {
      await navigator.clipboard.writeText(effectiveCopyText);
      setCopied(true);
      if (copyTimer.current) clearTimeout(copyTimer.current);
      copyTimer.current = setTimeout(() => setCopied(false), 1500);
      notify(t('已复制提示词'));
    } catch {
      notify(t('复制失败，请手动选择文本'), 'error');
    }
  };

  const renderBadgeRow = () => {
    if (tagContent) return tagContent;
    if (badges) {
      return badges.map(badge => (
        <span key={badge.key} data-badge-tone={badge.kind} className={CARD_BADGE_BASE_CLASS}>
          {badge.kind === 'folder' && <Folder className="h-3 w-3 shrink-0 opacity-70" aria-hidden="true" />}
          <span className="truncate">{badge.label}</span>
        </span>
      ));
    }
    return getCustomChainTags(chain.tags).slice(0, 3).map(tag => (
      <span key={tag} data-badge-tone="tag" className={CARD_BADGE_BASE_CLASS}>
        <span className="truncate">{tag}</span>
      </span>
    ));
  };

  const purposeStatusLabel = purposeStatus === 'unmarked'
    ? t('未标记用途')
    : purposeStatus === 'mixed'
      ? t('混合用途')
      : '';

  const renderMetaTail = (usageClassName: string) => {
    if (!purposeStatusLabel && usageCount <= 0) return null;
    return (
      <span className="ml-auto flex shrink-0 items-center gap-1.5">
        {purposeStatus && (
          <span
            role="img"
            aria-label={purposeStatusLabel}
            title={purposeStatusLabel}
            data-purpose-status={purposeStatus}
            className="prompt-purpose-dot"
          />
        )}
        {usageCount > 0 && <span className={usageClassName}>{t('{0} 图', [usageCount])}</span>}
      </span>
    );
  };

  const handleActivate = () => {
    if (busy) return;
    if (selecting) onToggleSelect?.();
    else onOpen();
  };

  const commonProps = {
    as: 'article' as const,
    role: selecting ? ('checkbox' as const) : ('button' as const),
    tabIndex: 0,
    'aria-label': selecting ? t('选择提示词：{0}', [name]) : (openLabel || t('查看{0}', [name])),
    'aria-checked': selecting ? checked : undefined,
    'aria-pressed': selecting ? undefined : selected,
    'aria-busy': busy,
    'aria-disabled': busy,
    pressDisabled: busy || selecting,
    draggable: Boolean(draggable && !busy),
    onDragStart,
    'data-prompt-library-entry': chain.id,
    'data-prompt-library-id': chain.id,
    'data-return-item-id': chain.id,
    'data-gallery-work-id': chain.id,
    'data-safe-mode-work': 'true',
    onClick: handleActivate,
    onKeyDown: (event: React.KeyboardEvent<HTMLElement>) => {
      if (event.target === event.currentTarget && ['Enter', ' '].includes(event.key)) {
        event.preventDefault();
        handleActivate();
      }
    },
  };

  return (
    <PressRevealSurface
      {...commonProps}
      data-prompt-card-variant={combination ? 'combination' : 'fragment'}
      className={`appearance-group mobile-gallery-item gallery-image-card gallery-card-visual group relative flex cursor-pointer flex-col overflow-hidden rounded-2xl border bg-white text-left transition-[filter,border-color] focus-visible:outline-2 focus-visible:outline-indigo-500 dark:bg-gray-850 ${activeHighlight ? 'border-indigo-500 ring-2 ring-indigo-500/20' : 'border-gray-200 dark:border-gray-800'} ${!selecting && dimmed ? 'brightness-[.7]' : ''}`}
      style={{ display: frosted ? 'grid' : undefined }}
    >
      <div className="appearance-media mobile-gallery-frame relative aspect-[2/3] w-full overflow-hidden" style={{ '--mobile-image-ratio': ratio } as React.CSSProperties}>
        {imageSrc ? (
          <SmartImage
            src={imageSrc}
            alt={name}
            thumbnailVariant="thumb-640"
            className="h-full w-full object-cover"
            containerClassName="h-full w-full"
            onLoad={event => {
              const { naturalWidth, naturalHeight } = event.currentTarget;
              if (naturalWidth && naturalHeight) {
                setImageRatio(previous => (previous && previous.src === imageSrc && previous.value === naturalWidth / naturalHeight ? previous : { src: imageSrc, value: naturalWidth / naturalHeight }));
              }
            }}
          />
        ) : (
          <div
            data-prompt-card-text-stage="true"
            className={`relative flex h-full w-full flex-col overflow-hidden bg-gradient-to-b from-gray-50/95 via-white to-gray-100/90 px-3.5 pt-3.5 dark:from-gray-900/90 dark:via-gray-900/75 dark:to-gray-950/90 ${frosted ? 'pb-20' : 'pb-4'}`}
          >
            <p className="break-words whitespace-pre-wrap font-mono text-xs leading-relaxed text-gray-700 dark:text-gray-200/90">
              {promptStageContent}
            </p>
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-gray-100/95 via-gray-100/55 to-transparent dark:from-gray-950/95 dark:via-gray-950/55"
            />
          </div>
        )}
        {selecting && (
          <span
            aria-hidden="true"
            className={`absolute left-2 top-2 z-20 flex h-7 w-7 items-center justify-center rounded-full border shadow ${checked ? 'border-indigo-500 bg-indigo-700 text-white dark:bg-indigo-600' : 'border-white/80 bg-black/35 text-transparent'}`}
          >
            <Check className="h-4 w-4" />
          </span>
        )}
        {!selecting && onDelete && (
          <div data-card-action data-image-action-left className="hover-reveal-md absolute left-2 top-2 z-20">
            <button
              type="button"
              disabled={deleteDisabled}
              aria-label={t('删除「{0}」', [name])}
              title={t('删除')}
              onClick={event => { event.stopPropagation(); onDelete(); }}
              className={`${IMAGE_CARD_ACTION_CLASS} ${IMAGE_CARD_ACTION_TONE.delete} inline-flex items-center justify-center disabled:opacity-50`}
            >
              {busy ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
            </button>
          </div>
        )}
        {mediaInfo}
        {!selecting && onGenerateCover && onManageCoverGeneration && (
          <PromptLibraryCoverGenerationStatus
            chainId={chain.id}
            generation={coverGeneration}
            busy={coverBusy}
            hasCover={Boolean(chain.previewImage)}
            onRetryGenerate={onGenerateCover}
            manageGeneration={onManageCoverGeneration}
          />
        )}
        {!selecting && (
          <ImageCardActions>
            {chain.previewImage && (
              <ImageShareActions
                variant="card"
                className="flex-col"
                showTransfer={false}
                imageUrl={chain.previewImage}
                filename={`${name}.png`}
                notify={notify}
                favorite={{ imageUrl: chain.previewImage, title: name, sourceType: 'other', sourceId: chain.id }}
              />
            )}
            {effectiveCopyText && (
              <button
                type="button"
                aria-label={t('复制提示词')}
                title={t('复制提示词')}
                onClick={event => void handleCopyPrompt(event)}
                className={`hover-reveal-md inline-flex items-center justify-center ${IMAGE_CARD_ACTION_CLASS}`}
              >
                {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              </button>
            )}
            {onGenerateCover && (
              <PromptLibraryCoverGenerateButton
                hasCover={Boolean(chain.previewImage)}
                disabled={busy || coverBusy || coverDisabled}
                onClick={onGenerateCover}
              />
            )}
            {onToggleBookmark && (
              <CardBookmarkActionButton active={bookmarked} label={name} onToggle={onToggleBookmark} />
            )}
            {actions}
          </ImageCardActions>
        )}
      </div>
      <div className="gallery-card-caption min-w-0 p-3">
        {captionNote && <p className="line-clamp-1 break-words text-xs text-gray-600 dark:text-gray-300">{captionNote}</p>}
        <h3 data-safe-mode-title className={`${captionNote ? 'mt-1' : ''} min-w-0 truncate text-sm font-bold text-gray-800 dark:text-gray-100`}>{title ?? name}</h3>
        <div className="gallery-card-meta mt-1.5 flex min-w-0 flex-wrap items-center gap-1">
          {renderBadgeRow()}
          {renderMetaTail('text-micro tabular-nums opacity-75')}
        </div>
      </div>
    </PressRevealSurface>
  );
});

const PROMPT_GRID_BATCH = 60;

export function PromptLibraryGallery({ chains, scrollRef, fitColumns = false, freezeColumns = false, resetKey, renderCard }: {
  chains: PromptChain[]; scrollRef: React.RefObject<HTMLDivElement | null>; fitColumns?: boolean; freezeColumns?: boolean; resetKey: string; renderCard: (chain: PromptChain) => React.ReactNode;
}) {
  const preferences = useMobileImageDisplayPreferences();
  const frosted = useGalleryFrostedCaption();
  const columns = useMasonryColumnCount(preferences, undefined, scrollRef, 180, fitColumns, freezeColumns);
  const [imageRatios] = useImageRatios('prompt-library');
  const imageRatiosRef = useRef(imageRatios);
  imageRatiosRef.current = imageRatios;
  const estimatePromptCardHeight = useCallback(
    (chain: PromptChain, width: number) => {
      const ratio = (chain.previewImage && imageRatiosRef.current[chain.id]) || 2 / 3;
      return Math.max(1, width) / Math.max(0.1, ratio) + (frosted ? 4 : 68);
    },
    [frosted],
  );
  // 非瀑布流网格模式按批渐进挂载，避免上千条目一次性全部创建 DOM。
  const [gridVisibleCount, setGridVisibleCount] = useState(PROMPT_GRID_BATCH);
  const gridSentinelRef = useRef<HTMLDivElement>(null);
  useEffect(() => { setGridVisibleCount(PROMPT_GRID_BATCH); }, [resetKey]);
  const isMasonry = preferences.layout === 'masonry';
  useGalleryLoadMore(
    scrollRef,
    gridSentinelRef,
    !isMasonry && gridVisibleCount < chains.length,
    () => setGridVisibleCount(count => count + PROMPT_GRID_BATCH),
    '600px 0px',
    gridVisibleCount,
  );
  const visibleGridChains = useMemo(() => (isMasonry ? chains : chains.slice(0, gridVisibleCount)), [isMasonry, chains, gridVisibleCount]);
  return isMasonry
    ? <ShortestColumnMasonry items={chains} columns={columns} resetKey={resetKey} getItemKey={getPromptLibraryChainKey} estimateItemHeight={estimatePromptCardHeight} renderItem={renderCard} />
    : <>
      <div className={`${mobileGalleryClassName(preferences)} workspace-card-grid workspace-character-grid items-start`} style={mobileGalleryStyle(preferences, columns)}>{visibleGridChains.map(chain => <React.Fragment key={chain.id}>{renderCard(chain)}</React.Fragment>)}</div>
      {gridVisibleCount < chains.length && (
        <div className="flex justify-center py-6">
          <button type="button" onClick={() => setGridVisibleCount(count => count + PROMPT_GRID_BATCH)} className="appearance-group mobile-touch rounded-xl border border-gray-300 bg-white px-5 text-sm font-bold text-gray-600 shadow-sm dark:border-gray-700 dark:bg-gray-800 dark:text-gray-300">
            {t('加载更多（{0}）', [chains.length - gridVisibleCount])}
          </button>
          <div ref={gridSentinelRef} className="h-4 w-full max-w-40" aria-hidden="true" />
        </div>
      )}
    </>;
}
