import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Check,
  Copy,
  ExternalLink,
  FlaskConical,
  ImageOff,
  ImagePlus,
  LoaderCircle,
  MoreHorizontal,
  Pencil,
  Plus,
  RefreshCw,
  Settings2,
  SlidersHorizontal,
  Trash2,
  Upload,
  UserRound,
} from 'lucide-react';
import type { PromptChain } from '../types';
import { t, useLanguage } from '../services/i18n';
import {
  getCharacterCopyMeta,
  getCharacterCopyParts,
  type CharacterCopyPart,
  type CharacterParentRef,
} from '../services/characterCopies';
import type { CharacterVariantFavorite } from '../services/characterVariants';
import { getMobileOriginalUrl } from '../services/mobileImageCache';
import { promptPurposeLabel, type PromptPurposeId } from '../services/promptPurposes.mjs';
import { compilePrompt } from '../services/promptUtils';
import type { PromptLibraryCoverGeneration } from '../services/promptLibraryCoverGeneration';
import { IconButton } from './DesignSystem';
import { DetailImageStage, DetailSidePanel } from './DetailPanel';
import { DanbooruCover } from './DanbooruCover';
import { ImageCardActions } from './ImageCardActions';
import { ViewableImage } from './ImageLightbox';
import { IMAGE_CARD_ACTION_CLASS, ImageShareActions } from './ImageShareActions';
import { PressRevealSurface } from './PressRevealSurface';
import { SmartImage } from './SmartImage';
import { TagAutocompleteTextarea } from './TagAutocompleteTextarea';
import { ToolbarOverflowMenu } from './ToolbarOverflowMenu';
import { AnchoredToolbarPopover } from './ToolbarPopover';
import {
  PromptLibraryCoverGenerateButton,
  PromptLibraryCoverGenerationStatus,
} from './usePromptLibraryCoverActions';

const getDanbooruPostsUrl = (tagName: string) =>
  `https://danbooru.donmai.us/posts?tags=${encodeURIComponent(tagName.trim().replace(/\s+/g, '_'))}`;

const PURPOSE_DOT_CLASS: Record<PromptPurposeId, string> = {
  appearance: 'bg-sky-500',
  clothing: 'bg-violet-500',
  pose: 'bg-emerald-500',
  interaction: 'bg-pink-500',
  place: 'bg-teal-500',
  atmosphere: 'bg-amber-500',
  camera: 'bg-indigo-500',
};

const DETAIL_LABEL_CLASS = 'text-xs font-semibold text-gray-500 dark:text-gray-400';
const DETAIL_FIELD_CLASS = 'w-full rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm text-gray-800 outline-none focus:border-indigo-400 dark:border-gray-700 dark:bg-gray-950 dark:text-gray-100';

const getCopySnippet = (copy: PromptChain): string => {
  const parts = getCharacterCopyParts(copy);
  const compiled = (compilePrompt(copy, copy.variableValues?.subject || '') || copy.basePrompt || '').trim();
  if (parts.length > 0 && compiled) return `${t('{0} 项成分', [parts.length])} · ${compiled}`;
  if (parts.length > 0) return t('{0} 项成分', [parts.length]);
  return compiled || copy.description?.trim() || t('还没有提示词');
};

export interface CharacterDetailVariantItem {
  key: string;
  name: string;
  tagName?: string;
  previewImage?: string;
  onSelect: () => void;
}

export interface CharacterDetailPanelProps {
  /** 当前展示的角色条目（Danbooru 目录卡、原创角色或角色副本）。 */
  card: {
    key: string;
    kind: 'catalog' | 'custom';
    name: string;
    tagName?: string;
    chinese?: string;
    postCount?: number;
    previewImage?: string;
    chain?: PromptChain;
  };
  /** 当前角色用于复制与展示的编译后提示词。 */
  promptText: string;
  /** 封面参考宽高比（主要用于目录卡 DanbooruCover 防抖）。 */
  aspectRatio?: number;
  /** 是否开启 Tag 翻译辅助展示。 */
  tagAssistEnabled?: boolean;
  /** 作为母角色时挂接的自定义副本列表。 */
  copies?: PromptChain[];
  /** 目录角色的其它官方变体（仅母角色展示）。 */
  officialVariants?: CharacterDetailVariantItem[];
  /** 当前角色为副本时，顶部「归属」徽章显示的母角色名称。 */
  parentDisplayName?: string;
  /** 封面生成实时状态（仅自定义角色/副本使用）。 */
  coverGeneration?: PromptLibraryCoverGeneration;
  coverBusy?: boolean;
  coverDisabled?: boolean;
  onGenerateCover?: (chain: PromptChain, regenerate: boolean) => void;
  onManageCoverGeneration?: (chainId: string, action: 'approve' | 'resume') => Promise<void>;
  /** 上传本地封面文件（PNG/JPEG/WebP）。 */
  onUploadCover?: (chain: PromptChain, file: File) => Promise<void> | void;
  /** 删除当前自定义封面（确认弹框由调用方决定）。 */
  onClearCover?: (chain: PromptChain) => Promise<void> | void;
  /** 打开封面生成模板设置弹窗。 */
  onOpenCoverSettings?: () => void;
  /** Danbooru 目录卡收藏相关。 */
  favoritePending?: boolean;
  favoriteVariants?: readonly CharacterVariantFavorite[];
  onFavoriteChange?: (active: boolean) => void;
  /** 面板导航与主操作。 */
  onClose: () => void;
  onBack?: () => void;
  onSendToLab: () => void;
  onCopyPrompt?: () => Promise<void> | void;
  onEditCatalog?: () => void;
  onEditCustom?: (chain: PromptChain) => void;
  /** 逃生舱：在高级工作台打开自定义角色。 */
  onOpenAdvanced?: (chain: PromptChain) => void;
  onDeleteCustom?: () => Promise<void> | void;
  onSelectParent?: (parent: CharacterParentRef) => void;
  onCreateCopy?: () => void;
  onOpenCopy?: (copyChain: PromptChain) => void;
  onEditCopy?: (copyChain: PromptChain) => void;
  onSendCopyToLab?: (copyChain: PromptChain) => void;
  notify: (message: string, type?: 'success' | 'error') => void;
}

/** 角色库统一右侧详情栏：支持 Danbooru 母角色、原创母角色与角色副本。 */
export const CharacterDetailPanel: React.FC<CharacterDetailPanelProps> = ({
  card,
  promptText,
  aspectRatio,
  tagAssistEnabled = false,
  copies = [],
  officialVariants = [],
  parentDisplayName,
  coverGeneration,
  coverBusy = false,
  coverDisabled = false,
  onGenerateCover,
  onManageCoverGeneration,
  onUploadCover,
  onClearCover,
  onOpenCoverSettings,
  favoritePending,
  favoriteVariants,
  onFavoriteChange,
  onClose,
  onBack,
  onSendToLab,
  onCopyPrompt,
  onEditCatalog,
  onEditCustom,
  onOpenAdvanced,
  onDeleteCustom,
  onSelectParent,
  onCreateCopy,
  onOpenCopy,
  onEditCopy,
  onSendCopyToLab,
  notify,
}) => {
  const language = useLanguage();
  const isCustom = card.kind === 'custom' && Boolean(card.chain);
  const chain = card.chain;
  const copyMeta = useMemo(() => (chain ? getCharacterCopyMeta(chain) : null), [chain]);
  const parentRef = isCustom ? copyMeta?.parent ?? null : null;
  const isChildCopy = Boolean(parentRef);
  const resolvedParentName = parentDisplayName?.trim() || parentRef?.label?.trim() || parentRef?.id || '';

  const [copiedKey, setCopiedKey] = useState<'header' | 'prompt' | 'negative' | null>(null);
  const [coverMenuOpen, setCoverMenuOpen] = useState(false);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [clearingCover, setClearingCover] = useState(false);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const coverMenuAnchorRef = useRef<HTMLButtonElement>(null);
  const uploadInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setCopiedKey(null);
    setCoverMenuOpen(false);
  }, [card.key]);

  useEffect(() => () => {
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
  }, []);

  const flashCopied = (target: 'header' | 'prompt' | 'negative') => {
    setCopiedKey(target);
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    copyTimerRef.current = setTimeout(() => setCopiedKey(null), 1500);
  };

  const normalizedPrompt = promptText.trim();
  const normalizedNegative = (chain?.negativePrompt || '').trim();
  const canGenerateCover = Boolean(isCustom && chain && onGenerateCover && !coverBusy && !coverDisabled && normalizedPrompt);

  const streamingPreview = isCustom
    ? (coverGeneration?.session?.preview?.image
      || (coverGeneration?.phase === 'save_failed' || coverGeneration?.phase === 'saving'
        ? coverGeneration.item?.imageUrl
        : coverGeneration?.phase === 'failed'
          ? coverGeneration.preview
          : undefined)
      || coverGeneration?.previewImage)
    : undefined;
  const settledCover = chain?.previewImage || '';
  const displayedCover = isCustom ? (streamingPreview || settledCover) : '';

  const handleCopyText = async (target: 'header' | 'prompt' | 'negative', text: string) => {
    if (target === 'header' && onCopyPrompt) {
      await onCopyPrompt();
      flashCopied('header');
      return;
    }
    const content = text.trim();
    if (!content) {
      notify(t('还没有提示词'), 'error');
      return;
    }
    try {
      await navigator.clipboard.writeText(content);
      flashCopied(target);
      notify(target === 'negative' ? t('已复制负面提示词') : t('已复制提示词'));
    } catch {
      notify(t('复制失败，请手动选择文本'), 'error');
    }
  };

  const handleTriggerUpload = () => {
    if (!chain || !onUploadCover || uploadingCover) return;
    uploadInputRef.current?.click();
  };

  const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.currentTarget.value = '';
    if (!file || !chain || !onUploadCover || uploadingCover) return;
    setUploadingCover(true);
    try {
      await onUploadCover(chain, file);
    } catch (cause) {
      notify(t('更新封面失败：{0}', [cause instanceof Error ? cause.message : String(cause)]), 'error');
    } finally {
      setUploadingCover(false);
    }
  };

  const handleClearCover = async () => {
    if (!chain || !onClearCover || clearingCover || !settledCover) return;
    setClearingCover(true);
    try {
      await onClearCover(chain);
    } catch (cause) {
      notify(t('清除封面失败：{0}', [cause instanceof Error ? cause.message : String(cause)]), 'error');
    } finally {
      setClearingCover(false);
    }
  };

  const identityLabel = card.kind === 'catalog'
    ? 'Danbooru'
    : isChildCopy
      ? t('副本')
      : t('原创');

  const identityBadgeClass = card.kind === 'catalog'
    ? 'border-gray-200/80 bg-gray-100/80 text-gray-600 dark:border-gray-700/80 dark:bg-gray-800/70 dark:text-gray-300'
    : isChildCopy
      ? 'border-indigo-200/90 bg-indigo-50 text-indigo-700 dark:border-indigo-800/80 dark:bg-indigo-950/50 dark:text-indigo-300'
      : 'border-emerald-200/80 bg-emerald-50 text-emerald-700 dark:border-emerald-800/80 dark:bg-emerald-950/50 dark:text-emerald-300';

  const displayTitle = card.name?.trim() || card.tagName || t('未命名');
  const favoriteRecipe = useMemo(
    () => ({ prompt: normalizedPrompt, negativePrompt: chain?.negativePrompt, params: chain?.params }),
    [normalizedPrompt, chain?.negativePrompt, chain?.params],
  );

  const subInfo = (
    <div className="mt-0.5 flex min-w-0 flex-wrap items-center gap-1.5">
      <span className={`inline-flex h-5 shrink-0 items-center rounded-full border px-2 text-micro font-semibold ${identityBadgeClass}`}>
        {identityLabel}
      </span>
      {isChildCopy && parentRef && (
        onSelectParent ? (
          <button
            type="button"
            onClick={() => onSelectParent(parentRef)}
            title={resolvedParentName}
            className="mobile-touch inline-flex h-5 max-w-full items-center gap-0.5 rounded-full border border-indigo-200/80 bg-indigo-50/70 px-2 text-micro font-medium text-indigo-700 transition-colors hover:border-indigo-300 hover:bg-indigo-100 dark:border-indigo-800/70 dark:bg-indigo-950/40 dark:text-indigo-300 dark:hover:bg-indigo-950/70"
          >
            <span className="truncate">{t('归属：{0}', [resolvedParentName])}</span>
            <ArrowUpRight aria-hidden="true" className="h-3 w-3 shrink-0" />
          </button>
        ) : (
          <span className="inline-flex h-5 max-w-full items-center rounded-full border border-gray-200/80 bg-gray-100/70 px-2 text-micro font-medium text-gray-600 dark:border-gray-700/80 dark:bg-gray-800/60 dark:text-gray-300">
            <span className="truncate">{t('归属：{0}', [resolvedParentName])}</span>
          </span>
        )
      )}
      {card.kind === 'catalog' && card.tagName && (
        <span data-safe-mode-title="true" className="min-w-0 truncate font-mono text-micro text-gray-500 dark:text-gray-400">
          {card.tagName}
        </span>
      )}
      {card.kind === 'catalog' && typeof card.postCount === 'number' && card.postCount > 0 && (
        <span className="shrink-0 text-micro tabular-nums text-gray-400 dark:text-gray-500">
          {t('作品 {0}', [card.postCount.toLocaleString(language)])}
        </span>
      )}
    </div>
  );

  const editHandler = isCustom && chain && onEditCustom
    ? () => onEditCustom(chain)
    : card.kind === 'catalog' && onEditCatalog
      ? onEditCatalog
      : undefined;

  const danbooruUrl = card.kind === 'catalog' && card.tagName ? getDanbooruPostsUrl(card.tagName) : undefined;

  const overflowItems = [
    ...(isCustom && chain && onGenerateCover ? [{
      label: settledCover ? '重新生成封面' : '生成封面',
      icon: settledCover ? <RefreshCw /> : <ImagePlus />,
      disabled: !canGenerateCover,
      onClick: () => onGenerateCover(chain, Boolean(settledCover)),
    }] : []),
    ...(isCustom && chain && onUploadCover ? [{
      label: '上传本地封面',
      icon: uploadingCover ? <LoaderCircle className="animate-spin" /> : <Upload />,
      disabled: uploadingCover,
      onClick: handleTriggerUpload,
    }] : []),
    ...(isCustom && chain && settledCover && onClearCover ? [{
      label: '删除封面',
      icon: <ImageOff />,
      disabled: clearingCover,
      onClick: () => { void handleClearCover(); },
    }] : []),
    ...(onOpenCoverSettings ? [{
      label: '封面生成设置',
      icon: <Settings2 />,
      onClick: onOpenCoverSettings,
    }] : []),
    ...(isCustom && chain && onOpenAdvanced ? [{
      label: '在高级工作台打开',
      icon: <SlidersHorizontal />,
      onClick: () => onOpenAdvanced(chain),
    }] : []),
    ...(danbooruUrl ? [{
      label: '打开 Danbooru',
      icon: <ExternalLink />,
      onClick: () => { window.open(danbooruUrl, '_blank', 'noopener,noreferrer'); },
    }] : []),
    ...(isCustom && onDeleteCustom ? [{
      label: '删除',
      icon: <Trash2 />,
      tone: 'danger' as const,
      onClick: () => { void onDeleteCustom(); },
    }] : []),
  ];

  const headerActions = (
    <div className="flex flex-none items-center gap-1">
      <IconButton
        label="送到实验室"
        tone="ghost"
        onClick={onSendToLab}
        className="mobile-touch"
      >
        <FlaskConical />
      </IconButton>
      <IconButton
        label="复制提示词"
        tone="ghost"
        disabled={!normalizedPrompt && !onCopyPrompt}
        onClick={() => { void handleCopyText('header', normalizedPrompt); }}
        className="mobile-touch"
      >
        {copiedKey === 'header' ? <Check className="text-emerald-600 dark:text-emerald-400" /> : <Copy />}
      </IconButton>
      {editHandler && (
        <IconButton
          label={isCustom ? '编辑' : '编辑信息'}
          tone="ghost"
          onClick={editHandler}
          className="mobile-touch"
        >
          <Pencil />
        </IconButton>
      )}
      <ToolbarOverflowMenu key={card.key} items={overflowItems} />
    </div>
  );

  const hasCoverMenu = Boolean(isCustom && chain && (onGenerateCover || onUploadCover || (settledCover && onClearCover) || onOpenCoverSettings));
  const showParentCopiesSection = !isChildCopy && Boolean(onCreateCopy || copies.length > 0);
  const showIngredientsSection = Boolean(
    copyMeta && (copyMeta.parts.length > 0 || (copyMeta.includeParentPrompt && copyMeta.baseTag)),
  );
  const partsCount = (copyMeta?.parts.length || 0) + (copyMeta?.includeParentPrompt && copyMeta?.baseTag ? 1 : 0);

  const renderPartRow = (part: CharacterCopyPart) => {
    const dotClass = part.purpose ? PURPOSE_DOT_CLASS[part.purpose] : 'bg-gray-400 dark:bg-gray-500';
    const partLabel = part.label || (part.purpose ? t(promptPurposeLabel(part.purpose)) : t('补充'));
    return (
      <div key={part.id} className="space-y-1 px-3 py-2">
        <div className="flex min-w-0 items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-1.5">
            <span aria-hidden="true" className={`h-1.5 w-1.5 shrink-0 rounded-full ${dotClass}`} />
            <span className="truncate text-xs font-semibold text-gray-700 dark:text-gray-200">{partLabel}</span>
          </div>
          {part.purpose && part.label && (
            <span className="shrink-0 text-micro text-gray-400 dark:text-gray-500">
              {t(promptPurposeLabel(part.purpose))}
            </span>
          )}
        </div>
        {part.prompt && (
          <p className="line-clamp-2 break-words font-mono text-xs leading-relaxed text-gray-600 dark:text-gray-300">
            {part.prompt}
          </p>
        )}
        {part.negativePrompt && (
          <p className="line-clamp-1 break-words text-micro text-amber-700 dark:text-amber-300">
            {t('负面提示词')}：{part.negativePrompt}
          </p>
        )}
      </div>
    );
  };

  return (
    <>
      <DetailSidePanel
        open
        title={displayTitle}
        sensitiveTitle
        subInfo={subInfo}
        sourceUrl={danbooruUrl}
        headerActions={headerActions}
        onBack={onBack ?? onClose}
        onClose={onClose}
      >
        <div className="space-y-4">
          {/* 封面舞台 */}
          {card.kind === 'catalog' && card.tagName ? (
            <PressRevealSurface
              pressResetKey={card.key}
              touchActions="bar"
              className="group relative overflow-hidden rounded-2xl bg-black/5 dark:bg-black/30"
              style={{ aspectRatio: aspectRatio || 2 / 3 }}
            >
              <DanbooruCover
                tag={card.tagName}
                kind="character"
                alt={displayTitle}
                fixedSrc={card.previewImage}
                showSourceBadge={false}
                imageClassName="w-full object-contain"
                notify={notify}
                favoritePending={favoritePending}
                favoriteVariants={favoriteVariants}
                favoriteRecipe={favoriteRecipe}
                onEdit={onEditCatalog}
                onFavoriteChange={onFavoriteChange}
              />
            </PressRevealSurface>
          ) : isCustom && chain ? (
            displayedCover ? (
              <DetailImageStage pressResetKey={card.key}>
                <ViewableImage
                  src={displayedCover}
                  alt={displayTitle}
                  filename={`character-${displayTitle}.png`}
                  favorite={{
                    imageUrl: settledCover || displayedCover,
                    sourceType: 'character',
                    sourceId: chain.id,
                    title: displayTitle,
                    prompt: normalizedPrompt,
                    negativePrompt: chain.negativePrompt,
                    params: chain.params,
                  }}
                  notify={notify}
                  className="max-h-[62vh] w-full object-contain"
                  data-safe-mode-ignore="true"
                />
                {hasCoverMenu && (
                  <div data-card-action="true" className="hover-reveal-md absolute left-2 top-2 z-20">
                    <button
                      ref={coverMenuAnchorRef}
                      type="button"
                      aria-label={t('封面操作')}
                      title={t('封面操作')}
                      aria-haspopup="dialog"
                      aria-expanded={coverMenuOpen}
                      onClick={event => {
                        event.stopPropagation();
                        setCoverMenuOpen(value => !value);
                      }}
                      className={`${IMAGE_CARD_ACTION_CLASS} inline-flex items-center justify-center`}
                    >
                      <MoreHorizontal className="h-4 w-4" />
                    </button>
                  </div>
                )}
                <ImageCardActions>
                  {settledCover && (
                    <ImageShareActions
                      variant="card"
                      className="flex-col"
                      imageUrl={getMobileOriginalUrl(settledCover)}
                      filename={`character-${displayTitle}.png`}
                      notify={notify}
                      favorite={{
                        imageUrl: settledCover,
                        sourceType: 'character',
                        sourceId: chain.id,
                        title: displayTitle,
                        prompt: normalizedPrompt,
                        negativePrompt: chain.negativePrompt,
                        params: chain.params,
                      }}
                    />
                  )}
                  {onGenerateCover && (
                    <PromptLibraryCoverGenerateButton
                      hasCover={Boolean(settledCover)}
                      disabled={!canGenerateCover}
                      onClick={() => onGenerateCover(chain, Boolean(settledCover))}
                    />
                  )}
                </ImageCardActions>
                {onGenerateCover && onManageCoverGeneration && (
                  <PromptLibraryCoverGenerationStatus
                    chainId={chain.id}
                    generation={coverGeneration}
                    busy={coverBusy}
                    hasCover={Boolean(settledCover)}
                    onRetryGenerate={() => onGenerateCover(chain, Boolean(settledCover))}
                    manageGeneration={onManageCoverGeneration}
                  />
                )}
              </DetailImageStage>
            ) : (
              <PressRevealSurface
                pressResetKey={card.key}
                className="group relative aspect-[2/3] w-full overflow-hidden rounded-2xl border border-gray-200/80 bg-gradient-to-b from-gray-50/95 via-white to-gray-100/90 dark:border-gray-800 dark:from-gray-900/90 dark:via-gray-900/75 dark:to-gray-950/90"
              >
                <div data-prompt-card-text-stage="true" className="h-full w-full overflow-hidden px-4 pb-16 pt-4">
                  <p className="whitespace-pre-wrap break-words font-mono text-xs leading-relaxed text-gray-600 dark:text-gray-300/85">
                    {normalizedPrompt || t('还没有提示词')}
                  </p>
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-gray-100 via-gray-100/80 to-transparent dark:from-gray-950 dark:via-gray-950/80"
                  />
                </div>
                <div className="absolute inset-x-3 bottom-3 z-20 flex flex-wrap items-center justify-center gap-2">
                  {onGenerateCover && (
                    <button
                      type="button"
                      disabled={!canGenerateCover}
                      onClick={() => onGenerateCover(chain, false)}
                      className="mobile-touch inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-indigo-200/90 bg-white/95 px-3 text-xs font-semibold text-indigo-700 shadow-sm backdrop-blur transition hover:bg-indigo-50 disabled:opacity-45 dark:border-indigo-800/80 dark:bg-gray-900/95 dark:text-indigo-300 dark:hover:bg-indigo-950/60"
                    >
                      <ImagePlus className="h-3.5 w-3.5" />
                      <span>{t('生成封面')}</span>
                    </button>
                  )}
                  {onUploadCover && (
                    <button
                      type="button"
                      disabled={uploadingCover}
                      onClick={handleTriggerUpload}
                      className="mobile-touch inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-gray-200/90 bg-white/95 px-3 text-xs font-semibold text-gray-700 shadow-sm backdrop-blur transition hover:bg-gray-50 disabled:opacity-45 dark:border-gray-700 dark:bg-gray-900/95 dark:text-gray-200 dark:hover:bg-gray-800"
                    >
                      {uploadingCover ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
                      <span>{t('上传封面')}</span>
                    </button>
                  )}
                </div>
                {onGenerateCover && onManageCoverGeneration && (
                  <PromptLibraryCoverGenerationStatus
                    chainId={chain.id}
                    generation={coverGeneration}
                    busy={coverBusy}
                    hasCover={false}
                    onRetryGenerate={() => onGenerateCover(chain, false)}
                    manageGeneration={onManageCoverGeneration}
                  />
                )}
              </PressRevealSurface>
            )
          ) : (
            <div className="flex aspect-[2/3] items-center justify-center rounded-2xl bg-black/5 text-sm text-gray-400 dark:bg-black/30">
              {t('暂无封面')}
            </div>
          )}

          {/* 简介/备注 */}
          {chain?.description?.trim() && (
            <p className="whitespace-pre-wrap break-words text-xs leading-relaxed text-gray-600 dark:text-gray-300">
              {chain.description.trim()}
            </p>
          )}

          {/* 母角色专属：自定义副本 */}
          {showParentCopiesSection && (
            <section aria-label={t('自定义副本')} className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <h3 className={DETAIL_LABEL_CLASS}>
                  {t('自定义副本')} · {copies.length}
                </h3>
                {onCreateCopy && (
                  <button
                    type="button"
                    onClick={onCreateCopy}
                    className="mobile-touch inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-indigo-600 transition-colors hover:bg-indigo-50 dark:text-indigo-300 dark:hover:bg-indigo-950/50"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>{t('新建副本')}</span>
                  </button>
                )}
              </div>
              {copies.length > 0 ? (
                <div className="appearance-group divide-y divide-gray-200/70 overflow-hidden rounded-xl border border-gray-200/80 bg-gray-50/60 dark:divide-gray-800/80 dark:border-gray-800 dark:bg-gray-900/50">
                  {copies.map(copy => {
                    const copyTitle = copy.name?.trim() || t('未命名');
                    const snippet = getCopySnippet(copy);
                    return (
                      <div
                        key={copy.id}
                        className="group/copy flex items-center gap-2.5 px-2.5 py-2 transition-colors hover:bg-white dark:hover:bg-gray-800/70"
                      >
                        <button
                          type="button"
                          onClick={() => onOpenCopy?.(copy)}
                          className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                        >
                          <div className="relative h-12 w-8 shrink-0 overflow-hidden rounded-md bg-gray-200/80 dark:bg-gray-800">
                            {copy.previewImage ? (
                              <SmartImage
                                src={copy.previewImage}
                                alt={copyTitle}
                                thumbnailVariant="thumb-480"
                                className="h-full w-full object-cover"
                                containerClassName="h-full w-full"
                              />
                            ) : (
                              <div className="flex h-full w-full items-center justify-center text-gray-400">
                                <UserRound className="h-4 w-4" />
                              </div>
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <p data-safe-mode-title="true" className="truncate text-xs font-semibold text-gray-800 dark:text-gray-100">
                              {copyTitle}
                            </p>
                            <p className="mt-0.5 truncate font-mono text-micro text-gray-500 dark:text-gray-400">
                              {snippet}
                            </p>
                          </div>
                        </button>
                        {(onEditCopy || onSendCopyToLab) && (
                          <div className="flex shrink-0 items-center gap-0.5 opacity-100 transition-opacity md:opacity-0 md:group-hover/copy:opacity-100 md:group-focus-within/copy:opacity-100">
                            {onEditCopy && (
                              <IconButton
                                tone="ghost"
                                label="编辑副本"
                                onClick={event => {
                                  event.stopPropagation();
                                  onEditCopy(copy);
                                }}
                                className="mobile-touch !h-7 !w-7"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </IconButton>
                            )}
                            {onSendCopyToLab && (
                              <IconButton
                                tone="ghost"
                                label="送到实验室"
                                onClick={event => {
                                  event.stopPropagation();
                                  onSendCopyToLab(copy);
                                }}
                                className="mobile-touch !h-7 !w-7"
                              >
                                <FlaskConical className="h-3.5 w-3.5" />
                              </IconButton>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="rounded-xl border border-dashed border-gray-200 px-3 py-2.5 text-center text-xs text-gray-400 dark:border-gray-800 dark:text-gray-500">
                  {t('暂无副本')}
                </p>
              )}
            </section>
          )}

          {/* Danbooru 官方其它形态快捷跳转 */}
          {!isChildCopy && card.kind === 'catalog' && officialVariants.length > 0 && (
            <section aria-label={t('其他形态')} className="space-y-1.5">
              <h3 className={DETAIL_LABEL_CLASS}>
                {t('其他形态')} · {officialVariants.length}
              </h3>
              <div className="flex flex-wrap gap-1.5">
                {officialVariants.map(variant => (
                  <button
                    key={variant.key}
                    type="button"
                    onClick={variant.onSelect}
                    title={variant.tagName || variant.name}
                    className="mobile-touch inline-flex max-w-full items-center gap-1 rounded-full border border-gray-200 bg-white px-2.5 py-1 text-micro font-medium text-gray-700 transition-colors hover:border-indigo-400 hover:text-indigo-600 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300 dark:hover:border-indigo-500 dark:hover:text-indigo-300"
                  >
                    <span className="truncate">{variant.name}</span>
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* 角色成分（自定义角色/副本） */}
          {showIngredientsSection && copyMeta && (
            <section aria-label={t('角色成分')} className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className={DETAIL_LABEL_CLASS}>
                  {t('角色成分')} · {partsCount}
                </h3>
                {isCustom && chain && onEditCustom && (
                  <button
                    type="button"
                    onClick={() => onEditCustom(chain)}
                    className="mobile-touch text-xs font-medium text-indigo-600 hover:underline dark:text-indigo-300"
                  >
                    {t('编辑成分')}
                  </button>
                )}
              </div>
              <div className="appearance-group divide-y divide-gray-200/70 overflow-hidden rounded-xl border border-gray-200/80 bg-gray-50/60 dark:divide-gray-800/80 dark:border-gray-800 dark:bg-gray-900/50">
                {copyMeta.includeParentPrompt && copyMeta.baseTag && (
                  <div className="space-y-1 px-3 py-2">
                    <div className="flex min-w-0 items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-1.5">
                        <span aria-hidden="true" className="h-1.5 w-1.5 shrink-0 rounded-full bg-indigo-500" />
                        <span className="truncate text-xs font-semibold text-gray-700 dark:text-gray-200">
                          {t('母角色基底')}
                        </span>
                      </div>
                    </div>
                    <p className="line-clamp-2 break-words font-mono text-xs leading-relaxed text-gray-600 dark:text-gray-300">
                      {copyMeta.baseTag}
                    </p>
                  </div>
                )}
                {copyMeta.parts.map(renderPartRow)}
              </div>
            </section>
          )}

          {/* 编译后提示词（含可折叠 Tag 中文翻译） */}
          {(normalizedPrompt || isCustom) && (
            <section aria-label={t('提示词')} className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className={DETAIL_LABEL_CLASS}>{t('提示词')}</span>
                <button
                  type="button"
                  disabled={!normalizedPrompt}
                  onClick={() => { void handleCopyText('prompt', normalizedPrompt); }}
                  aria-label={t('复制提示词')}
                  className="mobile-touch inline-flex h-7 items-center gap-1 rounded-md px-2 text-micro font-medium text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-800 disabled:opacity-40 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-gray-100"
                >
                  {copiedKey === 'prompt' ? <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                  <span>{copiedKey === 'prompt' ? t('已复制') : t('复制')}</span>
                </button>
              </div>
              <TagAutocompleteTextarea
                value={normalizedPrompt}
                onValueChange={() => {}}
                readOnly
                tagAssistEnabled={tagAssistEnabled}
                showTranslations
                allowAiTranslation={false}
                collapsibleTranslations
                libraryEnabled={false}
                promptLibraryActions={false}
                compactToolbar
                hideUntranslatedPlaceholder
                autoHeightMax="200px"
                aria-label={t('提示词')}
                containerClassName="mt-0"
                className={`${DETAIL_FIELD_CLASS} min-h-16 resize-none font-mono`}
              />
            </section>
          )}

          {/* 负面提示词（仅非空时展示） */}
          {normalizedNegative && (
            <section aria-label={t('负面提示词')} className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className={DETAIL_LABEL_CLASS}>{t('负面提示词')}</span>
                <button
                  type="button"
                  onClick={() => { void handleCopyText('negative', normalizedNegative); }}
                  aria-label={t('复制负面提示词')}
                  className="mobile-touch inline-flex h-7 items-center gap-1 rounded-md px-2 text-micro font-medium text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-800 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-gray-100"
                >
                  {copiedKey === 'negative' ? <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                  <span>{copiedKey === 'negative' ? t('已复制') : t('复制')}</span>
                </button>
              </div>
              <TagAutocompleteTextarea
                value={normalizedNegative}
                onValueChange={() => {}}
                readOnly
                tagAssistEnabled={tagAssistEnabled}
                showTranslations
                allowAiTranslation={false}
                collapsibleTranslations
                libraryEnabled={false}
                promptLibraryActions={false}
                compactToolbar
                hideUntranslatedPlaceholder
                autoHeightMax="120px"
                aria-label={t('负面提示词')}
                containerClassName="mt-0"
                className={`${DETAIL_FIELD_CLASS} min-h-14 resize-none font-mono`}
              />
            </section>
          )}
        </div>
      </DetailSidePanel>

      {/* 封面悬浮四项菜单 */}
      {hasCoverMenu && chain && coverMenuOpen && (
        <AnchoredToolbarPopover
          anchorRef={coverMenuAnchorRef}
          onClose={() => setCoverMenuOpen(false)}
          title={t('封面操作')}
          width={220}
          compact
          allowMobile
          zIndex={2100}
        >
          <div className="space-y-1">
            {onGenerateCover && (
              <button
                type="button"
                disabled={!canGenerateCover}
                onClick={() => {
                  setCoverMenuOpen(false);
                  onGenerateCover(chain, Boolean(settledCover));
                }}
                className="flex min-h-10 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-xs font-medium text-gray-700 transition-colors hover:bg-gray-100 disabled:opacity-40 dark:text-gray-200 dark:hover:bg-gray-800"
              >
                {settledCover ? <RefreshCw className="h-4 w-4 shrink-0" /> : <ImagePlus className="h-4 w-4 shrink-0" />}
                <span>{t(settledCover ? '重新生成封面' : '生成封面')}</span>
              </button>
            )}
            {onUploadCover && (
              <button
                type="button"
                disabled={uploadingCover}
                onClick={() => {
                  setCoverMenuOpen(false);
                  handleTriggerUpload();
                }}
                className="flex min-h-10 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-xs font-medium text-gray-700 transition-colors hover:bg-gray-100 disabled:opacity-40 dark:text-gray-200 dark:hover:bg-gray-800"
              >
                {uploadingCover ? <LoaderCircle className="h-4 w-4 shrink-0 animate-spin" /> : <Upload className="h-4 w-4 shrink-0" />}
                <span>{t('上传本地封面')}</span>
              </button>
            )}
            {settledCover && onClearCover && (
              <button
                type="button"
                disabled={clearingCover}
                onClick={() => {
                  setCoverMenuOpen(false);
                  void handleClearCover();
                }}
                className="flex min-h-10 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-xs font-medium text-red-600 transition-colors hover:bg-red-50 disabled:opacity-40 dark:text-red-400 dark:hover:bg-red-950/40"
              >
                <ImageOff className="h-4 w-4 shrink-0" />
                <span>{t('删除封面')}</span>
              </button>
            )}
            {onOpenCoverSettings && (
              <button
                type="button"
                onClick={() => {
                  setCoverMenuOpen(false);
                  onOpenCoverSettings();
                }}
                className="flex min-h-10 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-xs font-medium text-gray-700 transition-colors hover:bg-gray-100 dark:text-gray-200 dark:hover:bg-gray-800"
              >
                <Settings2 className="h-4 w-4 shrink-0" />
                <span>{t('封面生成设置')}</span>
              </button>
            )}
          </div>
        </AnchoredToolbarPopover>
      )}

      {/* 隐藏本地封面文件选择框（PNG/JPEG/WebP） */}
      {isCustom && onUploadCover && (
        <input
          ref={uploadInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          aria-label={t('上传本地封面')}
          className="hidden"
          onChange={event => { void handleFileChange(event); }}
        />
      )}
    </>
  );
};
