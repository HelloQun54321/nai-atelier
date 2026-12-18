import { useGalleryFrostedCaption } from '../services/appearancePreferences';
import { collectionSnapshot, ensureCollection, readLegacyFavoriteIds, subscribeCollection } from '../services/collectionFavorites';
import { t, useLanguage, getLanguage } from '../services/i18n';

import React, { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { PromptChain, ChainType } from '../types';
import { MobileOverflowMenu, type ToolbarOverflowItem } from './MobileUI';
import { ToolbarOverflowMenu } from './ToolbarOverflowMenu';
import { SmartImage } from './SmartImage';
import { IMAGE_CARD_ACTION_CLASS, IMAGE_CARD_ACTION_TONE, ImageShareActions } from './ImageShareActions';
import { ImageCardActions } from './ImageCardActions';
import type { ChainSimilaritySession } from './chain/ChainSimilarityDialog';
import { getMobileOriginalUrl } from '../services/mobileImageCache';
import { mobileGalleryClassName, mobileGalleryStyle, useMobileImageDisplayPreferences } from '../services/imageDisplayPreferences';
import { ShortestColumnMasonry, useMasonryColumnCount } from './ShortestColumnMasonry';
import { Check, EyeOff, FlaskConical, FolderDown, Heart, Image, Link2, ListChecks, Package, Pencil, Plus, ScanSearch, Shuffle, Sparkles, Tags, Trash2, User } from 'lucide-react';
import { SelectionActionMenu } from './SelectionActionMenu';
import { CloseButton, InlineSpinner, PageSpinner, ToolbarButton, ToolbarSearch, WorkspacePageState, WorkspaceChrome, WorkspaceToolbar, isUntestedChain } from './DesignSystem';
import { ToolbarCountBadge } from './ToolbarCountBadge';
import { GalleryModelBadge } from './GalleryModelBadge';
import { DEFAULT_NAI_MODEL, getSelectableNaiModels } from '../services/naiModels';
import { useNaiRuntime } from '../services/naiRuntime';
import { useRestoreListAnchor } from './useRestoreListAnchor';
import { useKeepAliveScrollRestore } from './useKeepAliveScrollRestore';
import { useGalleryLoadMore } from './useGalleryLoadMore';
import { useImageRatios } from './useImageRatios';
import { FolderBatchImportModal } from './chain/FolderBatchImportModal';
import { StyleCollectorControl } from './StyleCollectorControl';
import { useStChatu8Selection, wisdomEntryLabel, type StSyncTarget } from '../services/stChatu8Sync';
import { useStChatu8Preferences } from '../services/stChatu8Preferences';
import { useStBaiBaiPreferences } from '../services/stBaiBaiPreferences';
import { isStChatu8ExportableChain } from '../worker/stChatu8Policy.mjs';
import { WisdomSyncToolbar } from './WisdomSyncToolbar';
import { ImagePreviewPortal } from './ImagePreviewPortal';
import { PressRevealSurface } from './PressRevealSurface';
import { ChainInfoModal, UpdateChainInfo } from './chain/ChainInfoModal';
import { ChainTagManager } from './chain/ChainTagManager';
import { getCustomChainTags } from '../services/chainTags';
import { chainReferenceSummary } from '../services/chainReferenceBadges';
import { useConfirmDialog } from './ConfirmDialog';
import { createUuid } from '../services/id';
import {
  ReadingBookmarkEntry,
  shuffleBySeed,
  toggleCardReadingBookmark,
  useReadingBookmarks,
} from '../services/readingBookmarks';
import { useReadingBookmarkTracker } from './useReadingBookmarkTracker';
import { CardBookmarkActionButton, ReadingBookmarkButton } from './ReadingBookmarkButton';
import { FilterPanelFooter, FilterToggleButton, TOOLBAR_FIELD_CLASS, TOOLBAR_LABEL_CLASS, ToolbarPopover } from './ToolbarPopover';
import { IMPORT_SESSION_KEY } from '../services/metadataService';
import { useChainFolders } from '../services/useChainFolders';
import { folderContains, getChainFolderIds, updateChainFolderMemberships } from '../services/chainFolders';
import { CHAIN_FOLDER_DRAG_TYPE, ChainFolderMembershipDialog, ChainFolderNavigation } from './chain/ChainFolders';
import { Dice5, Folder, FolderCog } from 'lucide-react';

const ChainSimilarityDialog = React.lazy(() => import('./chain/ChainSimilarityDialog').then(module => ({ default: module.ChainSimilarityDialog })));
const StyleBundleDialog = React.lazy(() => import('./chain/StyleBundleDialog').then(module => ({ default: module.StyleBundleDialog })));

interface ChainListProps {
  chains: PromptChain[];
  type: ChainType; // New Prop to filter view
  onCreate: (name: string, desc: string, type: ChainType, folderId?: string) => void;
  onSelect: (id: string) => void;
  onDelete: (id: string) => Promise<void> | void;
  onBulkDelete?: (ids: string[], onProgress: (completed: number) => void) => Promise<{ remainingIds: string[]; errorCount: number }>;
  onRefresh: () => void;
  onBundleImported?: () => Promise<void>;
  onReloadTags?: () => Promise<void>;
  onUpdateChain: UpdateChainInfo;
  /** 整串送入实验室：复用历史／灵感页的 sessionStorage 导入通道后跳转。 */
  onNavigateToPlayground?: () => void;
  /** Roll 串并入风格串页：顶栏骰子只做入口，不占底栏与资源库面板。 */
  onOpenRoll?: () => void;
  isLoading: boolean;
  loadError?: string;
  notify: (msg: string, type?: 'success' | 'error') => void;
  isGuest?: boolean;
  returnTargetId?: string;
}

const chainPreviewRatio = (chain: PromptChain, measured?: number) => {
  if (!chain.previewImage) return 4 / 3;
  if (measured) return measured;
  // 封面尚未加载时用生成尺寸预留，真实封面比例返回后优先替换；无封面仍用横向占位。
  const { width, height } = chain.params || {};
  return typeof width === 'number' && typeof height === 'number' && Number.isFinite(width) && Number.isFinite(height) && width > 0 && height > 0 ? width / height : 4 / 3;
};

const getChainItemKey = (chain: PromptChain) => chain.id;

const chainSearchTextCache = new WeakMap<PromptChain, string>();
const getChainSearchText = (chain: PromptChain): string => {
  let cached = chainSearchTextCache.get(chain);
  if (cached === undefined) {
    cached = `${(chain.name || '').toLowerCase()}\n${(chain.description || '').toLowerCase()}`;
    chainSearchTextCache.set(chain, cached);
  }
  return cached;
};

interface ChainCardMeta {
  referenceSummary: ReturnType<typeof chainReferenceSummary>;
  customTagSet: Set<string>;
  showPreciseTag: boolean;
  showVibeTag: boolean;
  untested: boolean;
  exportable: boolean;
  model: string;
}

const buildChainCardMeta = (chain: PromptChain): ChainCardMeta => {
  const referenceSummary = chainReferenceSummary(chain);
  const customTagSet = new Set(getCustomChainTags(chain.tags));
  return {
    referenceSummary,
    customTagSet,
    showPreciseTag: referenceSummary.characterReferences <= 0 && customTagSet.has('精准参考'),
    showVibeTag: referenceSummary.vibes <= 0 && customTagSet.has('氛围参考'),
    untested: isUntestedChain(chain),
    exportable: isStChatu8ExportableChain(chain),
    model: chain.params?.model?.trim() || DEFAULT_NAI_MODEL,
  };
};

/** 风格串/角色卡（React.memo）：布尔与数值以原始值传入，回调由父级 ref 稳定持有，避免单卡变化触发全列表重建。 */
const ChainCard = React.memo(function ChainCard({
  chain,
  meta,
  type,
  measuredRatio,
  isGuest,
  selecting,
  isSelected,
  isBookmarked,
  bookmarkEnabled,
  draggable,
  bulkDeleteBusy,
  syncOpen,
  syncView,
  syncTarget,
  syncBusy,
  syncSelected,
  syncCanSelect,
  syncUnavailableInPick,
  syncUnavailableInView,
  syncEntry,
  notify,
  onToggleSelect,
  onToggleSync,
  onOpen,
  onDelete,
  onToggleBookmark,
  onSendToPlayground,
  onEditInfo,
  onDragStart,
  onSyncAction,
  onImageLoadRatio,
}: {
  chain: PromptChain;
  meta: ChainCardMeta;
  type: ChainType;
  measuredRatio?: number;
  isGuest: boolean;
  selecting: boolean;
  isSelected: boolean;
  isBookmarked: boolean;
  bookmarkEnabled: boolean;
  draggable: boolean;
  bulkDeleteBusy: boolean;
  syncOpen: boolean;
  syncView: string;
  syncTarget: StSyncTarget;
  syncBusy: boolean;
  syncSelected: boolean;
  syncCanSelect: boolean;
  syncUnavailableInPick: boolean;
  syncUnavailableInView: boolean;
  syncEntry?: Parameters<typeof wisdomEntryLabel>[0];
  notify: (msg: string, type?: 'success' | 'error') => void;
  onToggleSelect: (chainId: string) => void;
  onToggleSync: (chainId: string) => void;
  onOpen: (chainId: string) => void;
  onDelete: (chain: PromptChain) => void;
  onToggleBookmark: (chain: PromptChain) => void;
  onSendToPlayground: (chain: PromptChain) => void;
  onEditInfo: (chain: PromptChain) => void;
  onDragStart: (event: React.DragEvent<HTMLElement>, chainId: string) => void;
  onSyncAction: (action: 'requeue' | 'remove', chainId: string) => void;
  onImageLoadRatio: (chainId: string, width: number, height: number) => void;
}) {
  const { referenceSummary, showPreciseTag, showVibeTag, untested, exportable } = meta;
  const showSyncFooter = Boolean(syncOpen && syncView !== 'pick' && syncEntry);
  const ratio = chainPreviewRatio(chain, measuredRatio);
  const syncBadgeTone = !syncEntry
    ? ''
    : syncEntry.status === 'synced'
      ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
      : syncEntry.status === 'removed'
        ? 'bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-300'
        : syncEntry.error
          ? 'bg-red-50 text-red-700 dark:bg-red-950/50 dark:text-red-300'
          : 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300';
  const syncDotTone = !syncEntry
    ? ''
    : syncEntry.status === 'synced'
      ? 'bg-emerald-500'
      : syncEntry.status === 'removed'
        ? 'bg-gray-400'
        : syncEntry.error
          ? 'bg-red-500'
          : 'bg-amber-500';
  const syncPickPillTone = !syncEntry
    ? 'bg-white/90 text-gray-600 dark:bg-gray-900/90 dark:text-gray-300'
    : syncEntry.status === 'synced'
      ? 'bg-emerald-600/90 text-white'
      : syncEntry.status === 'removed'
        ? 'bg-gray-800/85 text-gray-100'
        : syncEntry.error
          ? 'bg-red-600/90 text-white'
          : 'bg-amber-600/90 text-white';

  const handleActivate = () => {
    if (selecting) onToggleSelect(chain.id);
    else if (syncOpen) onToggleSync(chain.id);
    else onOpen(chain.id);
  };

  return (
    <PressRevealSurface
      pressDisabled={syncOpen || selecting}
      data-safe-mode-work="true"
      data-return-item-id={chain.id}
      role={selecting || syncOpen ? 'checkbox' : 'button'}
      aria-label={selecting ? t('选择风格串：{0}', [chain.name]) : syncOpen ? t(syncTarget === 'st-baibai' ? '柏宝绘同步：{0}' : '智绘姬同步：{0}', [chain.name]) : t('打开{0}：{1}', [chain.type === 'character' ? t('自定义角色') : t('风格串'), chain.name])}
      aria-checked={selecting ? isSelected : syncOpen ? syncSelected : undefined}
      aria-disabled={selecting ? bulkDeleteBusy : syncOpen ? syncBusy || !syncCanSelect : undefined}
      tabIndex={0}
      draggable={draggable}
      onDragStart={event => onDragStart(event, chain.id)}
      onKeyDown={event => {
        if (event.target === event.currentTarget && (event.key === ' ' || event.key === 'Enter')) {
          event.preventDefault();
          handleActivate();
        }
      }}
      onClick={handleActivate}
      className={`appearance-group mobile-gallery-item gallery-image-card group bg-white dark:bg-gray-850 border border-gray-200 dark:border-gray-800/80 hover:border-indigo-500 dark:hover:border-indigo-500/50 rounded-xl overflow-hidden transition-[border-color,box-shadow,transform] duration-200 hover:shadow-xl hover:shadow-indigo-500/10 flex flex-col cursor-pointer relative focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${selecting && isSelected || syncOpen && syncSelected ? '!border-indigo-500 ring-2 ring-indigo-500/20' : ''} ${syncUnavailableInView ? '!cursor-default opacity-65' : ''}`}
    >
      {/* 磨砂标题遮罩只包裹封面与标题层，避免溢出压黑底部的同步操作条。 */}
      <div className="gallery-card-visual relative flex min-w-0 flex-1 flex-col">
        <div
          className="appearance-media mobile-gallery-frame md:aspect-square bg-gray-200 dark:bg-gray-900 relative border-b border-gray-200 dark:border-gray-700 overflow-hidden flex items-center justify-center"
          style={{ '--mobile-image-ratio': String(ratio) } as React.CSSProperties}
        >
          {(selecting || syncCanSelect) && (
            <span aria-hidden="true" className={`absolute left-2 top-2 z-20 flex h-7 w-7 items-center justify-center rounded-full border shadow ${(selecting ? isSelected : syncSelected) ? 'border-indigo-500 bg-indigo-700 dark:bg-gradient-to-r dark:from-indigo-600/90 dark:to-violet-700/90 dark:hover:from-indigo-500 dark:hover:to-violet-600 text-white' : 'border-white/80 bg-black/55 text-transparent'}`}>
              <Check className="h-4 w-4" />
            </span>
          )}
          {syncUnavailableInPick && (
            <span className={`absolute left-2 top-2 z-20 rounded-full px-2 py-0.5 text-micro font-semibold shadow-sm ${syncPickPillTone}`}>
              {!exportable ? t('仅 V4.5 / V5') : wisdomEntryLabel(syncEntry!, syncTarget)}
            </span>
          )}
          {syncUnavailableInView && !syncUnavailableInPick && !exportable && (
            <span className="absolute left-2 top-2 z-20 rounded-full bg-white/95 px-2 py-0.5 text-micro font-semibold text-gray-600 shadow-sm dark:bg-gray-900/95 dark:text-gray-300">
              {t('仅 V4.5 / V5')}
            </span>
          )}
          {!selecting && !syncOpen && !isGuest && <div data-card-action="true" data-image-action-left className="hover-reveal-md absolute left-2 top-2 z-20">
            <button type="button" onClick={event => { event.stopPropagation(); onDelete(chain); }} className={`${IMAGE_CARD_ACTION_CLASS} ${IMAGE_CARD_ACTION_TONE.delete} inline-flex items-center justify-center`} aria-label={t('删除：{0}', [chain.name])} title={t('删除')}><Trash2 className="h-4 w-4" /></button>
          </div>}
          {/* 图片取用与编辑共同换列；无封面时仍保留编辑。 */}
          {!selecting && !syncOpen && (chain.previewImage || !isGuest) && <ImageCardActions>
            {chain.previewImage && <ImageShareActions variant="card" className="flex-col" imageUrl={getMobileOriginalUrl(chain.previewImage)} filename={`${chain.name || 'cover'}.png`} notify={notify} favorite={{ imageUrl: chain.previewImage, title: chain.name, sourceType: chain.type === 'character' ? 'character' : 'chain', sourceId: chain.id, prompt: chain.basePrompt, negativePrompt: chain.negativePrompt, params: chain.params }} />}
            {bookmarkEnabled && <CardBookmarkActionButton active={isBookmarked} label={chain.name} onToggle={() => onToggleBookmark(chain)} />}
            {!isGuest && type === 'style' && <button type="button" onClick={event => { event.stopPropagation(); onSendToPlayground(chain); }} className={`hover-reveal-md ${IMAGE_CARD_ACTION_CLASS} inline-flex shrink-0 items-center justify-center transition`} title={t('发送到实验室')} aria-label={t('发送到实验室：{0}', [chain.name])}><FlaskConical className="h-4 w-4" /></button>}
            {!isGuest && <button type="button" onClick={event => { event.stopPropagation(); onEditInfo(chain); }} className={`hover-reveal-md ${IMAGE_CARD_ACTION_CLASS} inline-flex shrink-0 items-center justify-center transition`} title={t('编辑信息')} aria-label={t('编辑{0}信息：{1}', [chain.type === 'character' ? t('自定义角色') : t('风格串'), chain.name])}><Pencil className="h-4 w-4" /></button>}
          </ImageCardActions>}
          {chain.previewImage ? (
            <div className="w-full h-full relative group/img">
              <SmartImage
                src={chain.previewImage}
                alt={chain.name}
                className="w-full h-full object-contain"
                onLoad={event => {
                  const image = event.currentTarget;
                  if (image.naturalWidth > 0 && image.naturalHeight > 0) onImageLoadRatio(chain.id, image.naturalWidth, image.naturalHeight);
                }}
              />
            </div>
          ) : (
            <div className="text-gray-400 dark:text-gray-700">
              {type === 'character' ? (
                <User className="h-12 w-12" strokeWidth={1.5} />
              ) : (
                <Image className="h-12 w-12" strokeWidth={1.5} />
              )}
            </div>
          )}
        </div>

        <div className="gallery-card-caption flex h-12 flex-col justify-center px-3">
          {(untested || referenceSummary.characterReferences > 0 || referenceSummary.vibes > 0 || showPreciseTag || showVibeTag) && (
            <div className="mb-0.5 flex w-fit max-w-full items-center gap-1">
              {untested && (
                <div
                  className="gallery-chain-status flex items-center gap-1 rounded-full bg-amber-100 px-1.5 py-px text-micro font-medium text-amber-700 dark:bg-amber-950/50 dark:text-amber-300"
                  title={t('待实测：在此风格串生成后自动去除')}
                >
                  <EyeOff aria-hidden="true" className="h-3 w-3 shrink-0 text-amber-500 dark:text-amber-400" />
                  <span>{t('待实测')}</span>
                </div>
              )}
              {referenceSummary.characterReferences > 0 ? (
                <span data-badge-tone="precise" className="gallery-card-badge flex items-center gap-1 rounded-full border border-cyan-200 bg-cyan-50 text-cyan-700 dark:border-cyan-500/30 dark:bg-cyan-950/40 dark:text-cyan-300" title={t('精准参考 ({0})', [referenceSummary.characterReferences])}>
                  <ScanSearch aria-hidden="true" className="h-3 w-3 shrink-0" />
                  {referenceSummary.characterReferences}
                </span>
              ) : showPreciseTag ? (
                <span data-badge-tone="precise" className="gallery-card-badge rounded-full border border-cyan-200 bg-cyan-50 text-cyan-700 dark:border-cyan-500/30 dark:bg-cyan-950/40 dark:text-cyan-300" title={t('精准参考')}>{t('精准')}</span>
              ) : null}
              {referenceSummary.vibes > 0 ? (
                <span data-badge-tone="vibe" className="gallery-card-badge flex items-center gap-1 rounded-full border border-violet-200 bg-violet-50 text-violet-700 dark:border-violet-500/30 dark:bg-violet-950/40 dark:text-violet-300" title={t('氛围参考 ({0})', [referenceSummary.vibes])}>
                  <Sparkles aria-hidden="true" className="h-3 w-3 shrink-0" />
                  {referenceSummary.vibes}
                </span>
              ) : showVibeTag ? (
                <span data-badge-tone="vibe" className="gallery-card-badge rounded-full border border-violet-200 bg-violet-50 text-violet-700 dark:border-violet-500/30 dark:bg-violet-950/40 dark:text-violet-300" title={t('氛围参考')}>{t('氛围')}</span>
              ) : null}
            </div>
          )}
          <div className="flex items-center justify-between">
            <h3 data-safe-mode-title="true" className="w-full truncate pr-1 text-sm font-bold text-gray-900 dark:text-gray-100 md:pr-2" title={chain.name}>{chain.name}</h3>
            <GalleryModelBadge model={chain.params?.model} className="ml-1" />
          </div>
        </div>
      </div>
      {showSyncFooter && syncEntry && (
        <div className="relative z-[3] border-t border-gray-200/80 bg-white px-2.5 py-2 dark:border-gray-800 dark:bg-gray-850" onClick={event => event.stopPropagation()}>
          <div className="flex items-center justify-between gap-2">
            <span className={`inline-flex min-w-0 items-center gap-1.5 rounded-full px-2 py-0.5 text-micro font-semibold ${syncBadgeTone}`}>
              <span aria-hidden="true" className={`h-1.5 w-1.5 shrink-0 rounded-full ${syncDotTone}`} />
              <span className="truncate">{wisdomEntryLabel(syncEntry, syncTarget)}</span>
            </span>
            <div className="flex flex-none items-center gap-1.5">
              {syncEntry.status === 'pending' ? (
                <>
                  {syncEntry.error && exportable && (
                    <button
                      type="button"
                      disabled={syncBusy}
                      onClick={() => onSyncAction('requeue', chain.id)}
                      className="mobile-touch inline-flex h-7 items-center rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100 disabled:cursor-not-allowed disabled:opacity-40 dark:border-indigo-800/70 dark:bg-indigo-950/50 dark:text-indigo-300 dark:hover:bg-indigo-950/80"
                      aria-label={t('重试：{0}', [chain.name])}
                    >
                      {t('重试')}
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={syncBusy}
                    onClick={() => onSyncAction('remove', chain.id)}
                    className="mobile-touch inline-flex h-7 items-center rounded-lg border border-gray-200 bg-gray-50 px-2.5 text-xs font-semibold text-gray-600 transition hover:border-gray-300 hover:bg-gray-100 hover:text-gray-900 disabled:cursor-not-allowed disabled:opacity-40 dark:border-gray-700/80 dark:bg-gray-800/70 dark:text-gray-300 dark:hover:border-gray-600 dark:hover:bg-gray-800 dark:hover:text-white"
                    aria-label={t('移出待同步：{0}', [chain.name])}
                  >
                    {t('移出')}
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  disabled={syncBusy || !exportable}
                  onClick={() => onSyncAction('requeue', chain.id)}
                  className="mobile-touch inline-flex h-7 items-center rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100 disabled:cursor-not-allowed disabled:opacity-40 dark:border-indigo-800/70 dark:bg-indigo-950/50 dark:text-indigo-300 dark:hover:bg-indigo-950/80"
                  aria-label={t('重新加入待同步：{0}', [chain.name])}
                >
                  {t('重新加入')}
                </button>
              )}
            </div>
          </div>
          {syncEntry.error && <p className="mt-1.5 truncate text-xs text-red-600 dark:text-red-400" title={t(syncEntry.error)}>{t(syncEntry.error)}</p>}
          {!exportable && <p className="mt-1 text-xs text-gray-400">{t('当前模型不可同步')}</p>}
          {syncView === 'records' && <p className="mt-1 truncate text-micro text-gray-400 dark:text-gray-500">{t('最近核对 {0}', [new Date(syncEntry.lastVerifiedAt).toLocaleString(getLanguage())])}</p>}
        </div>
      )}
    </PressRevealSurface>
  );
});

export const ChainList: React.FC<ChainListProps> = ({ chains, type, onCreate, onSelect, onDelete, onBulkDelete, onRefresh, onBundleImported, onReloadTags, onUpdateChain, onNavigateToPlayground, onOpenRoll, notify, isLoading, loadError, isGuest = false, returnTargetId }) => {
  useLanguage();
  const confirmAction = useConfirmDialog();
  const RENDER_BATCH_SIZE = 60;
  const imageDisplay = useMobileImageDisplayPreferences('chains');
  const [previewRatios, updatePreviewRatio] = useImageRatios('chain');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const deferredSearchTerm = useDeferredValue(searchTerm);
  const [selectedModel, setSelectedModel] = useState('');
  const [selectedTags, setSelectedTags] = useState<Set<string>>(new Set());
  const [tagSearch, setTagSearch] = useState('');
  const [infoChain, setInfoChain] = useState<PromptChain | null>(null);
  const [tagManagerOpen, setTagManagerOpen] = useState(false);
  const [similarityOpen, setSimilarityOpen] = useState(false);
  const [bundleScope, setBundleScope] = useState<'all' | 'filtered' | 'selected' | null>(null);
  const similaritySession = useRef<ChainSimilaritySession | null>(null);
  const folderStore = useChainFolders(type === 'style' && !isGuest);
  const [selectedFolder, setSelectedFolder] = useState(() => {
    try {
      const saved = localStorage.getItem('nai-style-folder-selection');
      return saved && saved !== '#favorites' ? saved : '*';
    } catch { return '*'; }
  });
  const [foldersExpanded, setFoldersExpanded] = useState(() => { try { return localStorage.getItem('nai-style-folders-expanded') === 'true'; } catch { return false; } });
  const setFoldersOpen = (next: boolean) => setFoldersExpanded(() => { try { localStorage.setItem('nai-style-folders-expanded', String(next)); } catch { /* 本端存储不可用时仍可展开。 */ } return next; });
  const toggleFolders = () => setFoldersOpen(!foldersExpanded);
  const [moveIds, setMoveIds] = useState<string[] | null>(null);
  const activeFolder = type === 'style' && !isGuest && folderStore.ready && !folderStore.error ? selectedFolder : '*';
  const matchingFolderIds = useMemo(() => new Set(folderStore.state.folders.filter(folder => folderContains(folderStore.state.folders, activeFolder, folder.id)).map(folder => folder.id)), [folderStore.state.folders, activeFolder]);
  const selectFolder = (id: string) => { setSelectedFolder(id); try { localStorage.setItem('nai-style-folder-selection', id); } catch { /* 浏览仍可继续。 */ } };
  useEffect(() => {
    if (folderStore.ready && selectedFolder && selectedFolder !== '*' && !folderStore.state.folders.some(folder => folder.id === selectedFolder)) selectFolder('*');
  }, [folderStore.ready, folderStore.state.folders, selectedFolder]);
  const setFolderMemberships = async (ids: string[], changes: Record<string, boolean>) => {
    if (!ids.length) return;
    try {
      await folderStore.save(updateChainFolderMemberships(folderStore.state, ids, changes)); setMoveIds(null);
      notify(t('已更新 {0} 条风格串的文件夹', [ids.length]), 'success');
    } catch (cause) { notify(cause instanceof Error ? cause.message : '设置文件夹失败，请重试', 'error'); }
  };
  const [sortOption, setSortOption] = useState<'updated_desc' | 'updated_asc' | 'created_desc' | 'created_asc' | 'random'>('updated_desc');
  const [randomOrder, setRandomOrder] = useState<Map<string, number>>(() => new Map());
  const [randomSeed, setRandomSeed] = useState('');
  const [randomNonce, setRandomNonce] = useState(0);
  const [favOnly, setFavOnly] = useState(false);
  const favoritesOnly = favOnly;
  const activeFolderLabel = activeFolder === '*' ? t('全部') : activeFolder === '' ? t('未整理') : folderStore.state.folders.find(folder => folder.id === activeFolder)?.name || t('全部');
  const [untestedOnly, setUntestedOnly] = useState(false);
  // 参考标识只从串参数派生，不写用户标签、也不自动建目录。
  const [vibesOnly, setVibesOnly] = useState(false);
  const [characterRefsOnly, setCharacterRefsOnly] = useState(false);
  const [isFolderImportOpen, setIsFolderImportOpen] = useState(false);
  const [favorites, setFavorites] = useState<Set<string>>(new Set());
  const [favoritesReady, setFavoritesReady] = useState(false);
  const [favoritesError, setFavoritesError] = useState('');
  const [favoritesRetry, setFavoritesRetry] = useState(0);
  const [showFilters, setShowFilters] = useState(false);
  const filterHostRef = useRef<HTMLDivElement>(null);
  const [visibleCount, setVisibleCount] = useState(RENDER_BATCH_SIZE);
  const syncPreferences = useStChatu8Preferences(!isGuest && type === 'style');
  const baiBaiPreferences = useStBaiBaiPreferences(!isGuest && type === 'style');
  const canSyncChatu8 = !isGuest && type === 'style' && syncPreferences.enabled;
  const canSyncBaiBai = !isGuest && type === 'style' && baiBaiPreferences.enabled;
  const canSync = canSyncChatu8 || canSyncBaiBai;
  const chatu8SyncSelection = useStChatu8Selection(canSyncChatu8, chains, notify, 'st-chatu8');
  const baiBaiSyncSelection = useStChatu8Selection(canSyncBaiBai, chains, notify, 'st-baibai');
  const syncSelection = baiBaiSyncSelection.open ? baiBaiSyncSelection : chatu8SyncSelection;
  const availableSyncTargets: StSyncTarget[] = [
    ...(canSyncChatu8 ? ['st-chatu8' as const] : []),
    ...(canSyncBaiBai ? ['st-baibai' as const] : []),
  ];
  const toggleSyncTarget = (target: StSyncTarget) => {
    setSelectionMode(false);
    setSelectedIds(new Set());
    if (target === 'st-baibai') {
      if (chatu8SyncSelection.open) chatu8SyncSelection.cancel();
      if (baiBaiSyncSelection.open) baiBaiSyncSelection.cancel();
      else baiBaiSyncSelection.begin();
    } else {
      if (baiBaiSyncSelection.open) baiBaiSyncSelection.cancel();
      if (chatu8SyncSelection.open) chatu8SyncSelection.cancel();
      else chatu8SyncSelection.begin();
    }
  };
  const switchSyncTarget = (target: StSyncTarget) => {
    if (target === syncSelection.target && syncSelection.open) return;
    if (target === 'st-baibai') {
      chatu8SyncSelection.cancel();
      baiBaiSyncSelection.begin();
    } else {
      baiBaiSyncSelection.cancel();
      chatu8SyncSelection.begin();
    }
  };
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkDeleteBusy, setBulkDeleteBusy] = useState(false);
  const [deleteProgress, setDeleteProgress] = useState<{ completed: number; total: number } | null>(null);
  const bulkDeletingRef = useRef(false);
  const bulkOperationRef = useRef(0);
  const selecting = selectionMode && type === 'style' && !isGuest;

  useEffect(() => {
    bulkOperationRef.current++;
    bulkDeletingRef.current = false;
    setSelectionMode(false); setSelectedIds(new Set()); setBulkDeleteBusy(false); setDeleteProgress(null);
    setTagManagerOpen(false);
    setSimilarityOpen(false);
    setBundleScope(null);
    similaritySession.current = null;
  }, [type, isGuest]);

  const legacyFavorites = useRef(new Set<string>());
  // 无封面旧标记继续可筛选；共用收藏按对象身份保留已换封面的条目。
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      legacyFavorites.current = readLegacyFavoriteIds('nai_chain_favs');
      setFavorites(new Set(legacyFavorites.current));
    } catch (e) {
      console.error('Failed to load chain favorites', e);
    }
  }, []);

  useEffect(() => {
    const sync = () => {
      const next = new Set(legacyFavorites.current);
      const savedBySource = new Set<string>();
      const savedLegacyUrls = new Set<string>();
      for (const item of collectionSnapshot()) {
        if (item.archived) continue;
        if (item.sourceId && item.sourceType) savedBySource.add(`${item.sourceType}:${item.sourceId}`);
        else if (!item.sourceId) {
          if (item.imageUrl) savedLegacyUrls.add(item.imageUrl);
          if (typeof item.analysis?.collectionOriginalUrl === 'string' && item.analysis.collectionOriginalUrl) {
            savedLegacyUrls.add(item.analysis.collectionOriginalUrl);
          }
        }
      }
      for (const chain of chains) {
        const sourceKey = `${chain.type === 'character' ? 'character' : 'chain'}:${chain.id}`;
        if (savedBySource.has(sourceKey) || (chain.previewImage && savedLegacyUrls.has(chain.previewImage))) next.add(chain.id);
        else if (chain.previewImage) next.delete(chain.id);
      }
      setFavorites(previous => (previous.size === next.size && [...next].every(id => previous.has(id)) ? previous : next));
    };
    let cancelled = false;
    const unsubscribe = subscribeCollection(() => { sync(); setFavoritesReady(true); setFavoritesError(''); });
    sync();
    setFavoritesError('');
    void ensureCollection().then(() => { if (!cancelled) { sync(); setFavoritesReady(true); } }).catch(() => { if (!cancelled) { setFavoritesReady(false); setFavoritesError(t('收藏库加载失败，请稍后重试')); } });
    return () => { cancelled = true; unsubscribe(); };
  }, [chains, favoritesRetry]);

  const handleCreate = () => {
    if (!newName.trim()) return;
    if (type === 'style' && folderStore.state.folders.some(folder => folder.id === activeFolder)) onCreate(newName, newDesc, type, activeFolder);
    else onCreate(newName, newDesc, type);
    setIsModalOpen(false);
    setNewName('');
    setNewDesc('');
  };

  /**
   * 风格串 → 实验室：整串的基础提示词、主体正文、风格模块、角色槽位与生成参数一并投递。
   * 实验室按临时伪链处理，不改动原串；sessionStorage 通道与历史／灵感页导入一致，
   * 即使实验室已常驻（keep-alive），externalImportToken 也会触发它重新消费。
   */
  const sendToPlayground = (chain: PromptChain) => {
    try {
      sessionStorage.setItem(IMPORT_SESSION_KEY, JSON.stringify({
        targetMode: 'text-to-image',
        basePrompt: chain.basePrompt || '',
        subjectPrompt: chain.variableValues?.subject || '',
        modules: chain.modules || [],
        negativePrompt: chain.negativePrompt || '',
        params: chain.params,
      }));
    } catch (error) {
      notify(error instanceof Error ? error.message : t('发送到实验室失败，请重试'), 'error');
      return;
    }
    notify(t('已把「{0}」发送到实验室', [chain.name]));
    onNavigateToPlayground?.();
  };

  const handleDelete = async (chain: PromptChain) => {
    if (!await confirmAction({
      rememberKey: type === 'character' ? 'character.delete' : 'chain.delete',
      title: t('删除“{0}”？', [chain.name]),
      message: type === 'character' ? t('该自定义角色将被永久删除，此操作无法撤销。') : t('该风格串将被永久删除，此操作无法撤销。'),
      confirmLabel: t('确认删除'),
      tone: 'danger',
    })) return false;
    try {
      await onDelete(chain.id);
      return true;
    } catch {
      notify('删除失败，请稍后重试', 'error');
      return false;
    }
  };

  // 模型筛选：选项固定为可选模型清单（注册表 + 网关同步的新模型），与链表内容无关。
  const runtime = useNaiRuntime();
  const modelFilterOptions = useMemo(() => getSelectableNaiModels(runtime), [runtime]);

  // 从当前资料类型的完整列表生成选项与卡片派生元数据，避免每渲染逐卡重算参考槽与标签集合。
  const typeChains = useMemo(() => chains.filter(chain => chain.type === type || (!chain.type && type === 'style')), [chains, type]);
  const chainMetaById = useMemo(() => {
    const map = new Map<string, ChainCardMeta>();
    for (const chain of typeChains) map.set(chain.id, buildChainCardMeta(chain));
    return map;
  }, [typeChains]);
  const customTagOptions = useMemo(() => {
    const tags = new Set<string>();
    chainMetaById.forEach(meta => meta.customTagSet.forEach(tag => tags.add(tag)));
    return [...tags].sort((a, b) => a.localeCompare(b, 'zh-CN'));
  }, [chainMetaById]);
  useEffect(() => {
    // 管理回读后先映射已选标签，避免重命名期间被旧的筛选清理逻辑摘除。
    if (tagManagerOpen) return;
    setSelectedTags(current => {
      const next = new Set([...current].filter(tag => customTagOptions.includes(tag)));
      return next.size === current.size ? current : next;
    });
  }, [customTagOptions, tagManagerOpen]);
  const visibleTagOptions = useMemo(() => {
    const keyword = tagSearch.trim().toLowerCase();
    return customTagOptions.filter(tag => customTagOptions.length <= 12 || tag.toLowerCase().includes(keyword));
  }, [customTagOptions, tagSearch]);
  const toggleTag = (tag: string) => setSelectedTags(current => {
    const next = new Set(current);
    if (next.has(tag)) next.delete(tag); else next.add(tag);
    return next;
  });
  const openTagManager = async (close: () => void, mobile: boolean) => {
    // 手机筛选关闭会异步返回上一层，先等返回完成再登记管理层。
    const returned = mobile && window.history.state?.__naiMobileLayer?.startsWith('sheet-')
      ? new Promise<void>(resolve => window.addEventListener('popstate', () => resolve(), { once: true })) : null;
    flushSync(close);
    if (returned) await returned;
    filterHostRef.current?.querySelector<HTMLButtonElement>('button')?.focus({ preventScroll: true });
    setTagManagerOpen(true);
  };

  const startRandomBrowse = (seed = createUuid()) => {
    const shuffled = shuffleBySeed(typeChains, chain => chain.id, seed);
    setRandomSeed(seed);
    setRandomOrder(new Map(shuffled.map((chain, index) => [chain.id, index])));
    setSortOption('random');
    setRandomNonce(count => count + 1);
  };

  // 单趟过滤 + WeakMap 预索引检索文本；自定义标签可组合筛选，待实测独立于用户分类。
  const filteredChains = useMemo(() => {
    const keyword = deferredSearchTerm.toLowerCase();
    const requiredTags = selectedTags.size > 0 ? [...selectedTags] : null;
    const filterByFolder = type === 'style' && !isGuest && activeFolder !== '*';
    const matched = typeChains.filter(chain => {
      if (keyword && !getChainSearchText(chain).includes(keyword)) return false;
      if (favoritesOnly && !favorites.has(chain.id)) return false;
      const meta = chainMetaById.get(chain.id);
      if (untestedOnly && !meta?.untested) return false;
      if (vibesOnly && (meta?.referenceSummary.vibes ?? 0) <= 0) return false;
      if (characterRefsOnly && (meta?.referenceSummary.characterReferences ?? 0) <= 0) return false;
      if (selectedModel && (meta?.model ?? DEFAULT_NAI_MODEL) !== selectedModel) return false;
      if (filterByFolder) {
        const folderIds = getChainFolderIds(folderStore.state, chain.id);
        if (activeFolder === '' ? folderIds.length > 0 : !folderIds.some(folder => matchingFolderIds.has(folder))) return false;
      }
      if (requiredTags && !requiredTags.every(tag => meta?.customTagSet.has(tag))) return false;
      if (!selecting && !syncSelection.accepts(chain.id)) return false;
      return true;
    });
    return matched.sort((a, b) => {
      if (sortOption === 'random') {
        const ra = randomOrder.get(a.id);
        const rb = randomOrder.get(b.id);
        if (ra !== undefined && rb !== undefined) return ra - rb;
        if (ra !== undefined) return -1;
        if (rb !== undefined) return 1;
      }
      const ca = a.createdAt || 0;
      const cb = b.createdAt || 0;
      const ua = a.updatedAt || ca;
      const ub = b.updatedAt || cb;
      switch (sortOption) {
        case 'created_asc':
          return ca - cb;
        case 'created_desc':
          return cb - ca;
        case 'updated_asc':
          return ua - ub;
        case 'updated_desc':
        default:
          return ub - ua;
      }
    });
  }, [typeChains, chainMetaById, type, deferredSearchTerm, favoritesOnly, untestedOnly, vibesOnly, characterRefsOnly, favorites, selectedModel, selectedTags, sortOption, randomOrder, selecting, syncSelection.open, syncSelection.view, syncSelection.recordFilter, syncSelection.entries, activeFolder, matchingFolderIds, folderStore.state, isGuest]);

  // 批量删除只针对当前筛选；隐藏项与已消失项不保留选择。
  const selectedChains = useMemo(() => filteredChains.filter(chain => selectedIds.has(chain.id)), [filteredChains, selectedIds]);
  const filteredChainIds = useMemo(() => filteredChains.map(chain => chain.id), [filteredChains]);
  const styleChainIds = useMemo(() => typeChains.map(chain => chain.id), [typeChains]);
  useEffect(() => {
    if (!selecting || bulkDeleteBusy) return;
    const visibleIds = new Set(filteredChains.map(chain => chain.id));
    setSelectedIds(previous => {
      const next = new Set([...previous].filter(id => visibleIds.has(id)));
      return next.size === previous.size ? previous : next;
    });
  }, [filteredChains, selecting, bulkDeleteBusy]);
  const toggleSelected = (id: string) => {
    if (bulkDeletingRef.current || folderStore.busy) return;
    setSelectedIds(previous => { const next = new Set(previous); next.has(id) ? next.delete(id) : next.add(id); return next; });
  };
  const beginSelection = () => {
    if (isGuest || type !== 'style' || syncSelection.busy || !onBulkDelete) return;
    syncSelection.cancel(); setShowFilters(false); setInfoChain(null);
    setSelectedIds(new Set()); setSelectionMode(true);
  };
  const deleteSelected = async () => {
    if (!onBulkDelete || bulkDeletingRef.current || folderStore.busy || !selectedChains.length) return;
    const ids = selectedChains.map(chain => chain.id);
    const operation = ++bulkOperationRef.current;
    bulkDeletingRef.current = true; setBulkDeleteBusy(true);
    try {
      if (!await confirmAction({ rememberKey: 'chain.delete-batch', title: t('删除 {0} 条风格串？', [ids.length]), message: t('所选风格串将被永久删除，此操作无法撤销。'), confirmLabel: t('确认删除'), tone: 'danger' })
        || operation !== bulkOperationRef.current) return;
      setDeleteProgress({ completed: 0, total: ids.length });
      const result = await onBulkDelete(ids, completed => {
        if (operation === bulkOperationRef.current) setDeleteProgress({ completed, total: ids.length });
      });
      if (operation !== bulkOperationRef.current) return;
      setSelectedIds(new Set(result.remainingIds));
      const deleted = ids.length - result.remainingIds.length;
      notify(result.remainingIds.length ? t('已删除 {0} 条，{1} 条未删除', [deleted, result.remainingIds.length])
        : result.errorCount ? t('已删除 {0} 条，{1} 项请求返回异常，请检查结果', [deleted, result.errorCount])
          : t('已删除 {0} 条风格串', [deleted]), result.remainingIds.length || result.errorCount ? 'error' : 'success');
    } catch (error) {
      if (operation === bulkOperationRef.current) notify(error instanceof Error ? error.message : t('批量删除失败，请稍后重试'), 'error');
    } finally {
      if (operation === bulkOperationRef.current) { bulkDeletingRef.current = false; setBulkDeleteBusy(false); setDeleteProgress(null); }
    }
  };

  const resultKey = JSON.stringify([type, deferredSearchTerm, favOnly, untestedOnly, vibesOnly, characterRefsOnly, selectedModel, [...selectedTags].sort(), sortOption, sortOption === 'random' ? randomNonce : 0, syncSelection.target, syncSelection.view, syncSelection.recordFilter, syncSelection.open, type === 'style' ? activeFolder : '*']);
  useEffect(() => setVisibleCount(RENDER_BATCH_SIZE), [resultKey]);
  const expandedReturnTarget = useRef<string | undefined>(undefined);
  const returnResultKey = useRef(resultKey);
  useEffect(() => {
    if (returnResultKey.current !== resultKey) {
      returnResultKey.current = resultKey;
      expandedReturnTarget.current = returnTargetId;
      return;
    }
    if (!returnTargetId) { expandedReturnTarget.current = undefined; return; }
    if (expandedReturnTarget.current === returnTargetId) return;
    const targetIndex = filteredChains.findIndex(chain => chain.id === returnTargetId);
    if (targetIndex >= 0) {
      expandedReturnTarget.current = returnTargetId;
      setVisibleCount(count => Math.max(count, targetIndex + 1));
    }
  }, [filteredChains, returnTargetId, resultKey]);
  const visibleChains = useMemo(() => filteredChains.slice(0, visibleCount), [filteredChains, visibleCount]);

  // 滚动接近列表底部自动追加一批；按钮保留作兜底。
  const chainScrollRef = useRef<HTMLDivElement>(null);
  const masonryColumns = useMasonryColumnCount(imageDisplay, undefined, chainScrollRef);
  const chainLoadSentinelRef = useRef<HTMLDivElement>(null);
  useRestoreListAnchor(chainScrollRef, returnTargetId, `${visibleCount}:${filteredChains.length}`, resultKey);
  const onScrollRestore = useKeepAliveScrollRestore(chainScrollRef, 'list', { resetKey: resultKey });
  useGalleryLoadMore(chainScrollRef, chainLoadSentinelRef, !isLoading && (!favoritesOnly || favoritesReady) && visibleCount < filteredChains.length, () => setVisibleCount(count => count + RENDER_BATCH_SIZE), '600px 0px', visibleCount);

  interface ChainBookmarkState {
    folder: string;
    searchTerm: string;
    selectedModel: string;
    selectedTags: string[];
    favOnly: boolean;
    untestedOnly: boolean;
    vibesOnly: boolean;
    characterRefsOnly: boolean;
    sortOption: 'updated_desc' | 'updated_asc' | 'created_desc' | 'created_asc' | 'random';
    randomSeed?: string;
  }

  const bookmarkEnabled = type === 'style';
  const { manual: manualBookmarks } = useReadingBookmarks<ChainBookmarkState>('list');
  const bookmarkedChainIds = useMemo(() => new Set(manualBookmarks.map(item => item.anchorId)), [manualBookmarks]);

  const buildChainBookmarkSummary = useCallback(() => {
    const parts: string[] = [];
    if (activeFolder !== '*') parts.push(activeFolderLabel);
    if (searchTerm.trim()) parts.push(`“${searchTerm.trim()}”`);
    if (favOnly) parts.push(t('只看收藏'));
    if (sortOption === 'random') parts.push(t('随机顺序'));
    return parts.join(' · ') || undefined;
  }, [activeFolder, activeFolderLabel, searchTerm, favOnly, sortOption]);

  const buildChainBookmarkDraft = useCallback((chain: PromptChain) => ({
    label: chain.name || t('未命名风格串'),
    anchorId: chain.id,
    previewImage: chain.previewImage || undefined,
    summary: buildChainBookmarkSummary(),
    state: {
      folder: activeFolder,
      searchTerm,
      selectedModel,
      selectedTags: [...selectedTags],
      favOnly,
      untestedOnly,
      vibesOnly,
      characterRefsOnly,
      sortOption,
      ...(sortOption === 'random' && randomSeed ? { randomSeed } : {}),
    } as ChainBookmarkState,
  }), [activeFolder, searchTerm, selectedModel, selectedTags, favOnly, untestedOnly, vibesOnly, characterRefsOnly, sortOption, randomSeed, buildChainBookmarkSummary]);

  const bookmarkTracker = useReadingBookmarkTracker<ChainBookmarkState>({
    scope: 'list',
    scrollRef: chainScrollRef,
    selector: '[data-return-item-id]',
    readId: element => element.dataset.returnItemId,
    enabled: bookmarkEnabled && !isLoading && filteredChains.length > 0,
    resolveDraft: anchorId => {
      const target = filteredChains.find(chain => chain.id === anchorId);
      return target ? buildChainBookmarkDraft(target) : null;
    },
  });

  const [pendingBookmarkJump, setPendingBookmarkJump] = useState<{ anchorId: string; token: number } | null>(null);
  const jumpToChainBookmark = useCallback((entry: ReadingBookmarkEntry<ChainBookmarkState>) => {
    const nextState = entry.state || ({} as Partial<ChainBookmarkState>);
    bookmarkTracker.suppressAutoTrack(1200);
    setSelectionMode(false);
    setSelectedIds(new Set());
    if (typeof nextState.folder === 'string') {
      const folderValid = nextState.folder === '*' || nextState.folder === '' || folderStore.state.folders.some(folder => folder.id === nextState.folder);
      selectFolder(folderValid ? nextState.folder : '*');
    }
    setSearchTerm(typeof nextState.searchTerm === 'string' ? nextState.searchTerm : '');
    setSelectedModel(typeof nextState.selectedModel === 'string' ? nextState.selectedModel : '');
    setSelectedTags(new Set(Array.isArray(nextState.selectedTags) ? nextState.selectedTags : []));
    setFavOnly(Boolean(nextState.favOnly));
    setUntestedOnly(Boolean(nextState.untestedOnly));
    setVibesOnly(Boolean(nextState.vibesOnly));
    setCharacterRefsOnly(Boolean(nextState.characterRefsOnly));
    const nextSort = nextState.sortOption || 'updated_desc';
    if (nextSort === 'random' && nextState.randomSeed) {
      const shuffled = shuffleBySeed(typeChains, chain => chain.id, nextState.randomSeed);
      setRandomSeed(nextState.randomSeed);
      setRandomOrder(new Map(shuffled.map((chain, index) => [chain.id, index])));
      setSortOption('random');
      setRandomNonce(count => count + 1);
    } else {
      setSortOption(nextSort === 'random' ? 'updated_desc' : nextSort);
      setRandomOrder(new Map());
      setRandomSeed('');
    }
    setPendingBookmarkJump({ anchorId: entry.anchorId, token: Date.now() });
  }, [bookmarkTracker, folderStore.state.folders, typeChains]);

  useEffect(() => {
    if (!pendingBookmarkJump) return;
    if (isLoading || (favoritesOnly && !favoritesReady)) return;
    const targetIndex = filteredChains.findIndex(chain => chain.id === pendingBookmarkJump.anchorId);
    if (targetIndex < 0) {
      setPendingBookmarkJump(null);
      notify(t('书签指向的风格串已不存在或被当前筛选隐藏'), 'error');
      return;
    }
    if (visibleCount <= targetIndex) {
      setVisibleCount(Math.ceil((targetIndex + 1) / RENDER_BATCH_SIZE) * RENDER_BATCH_SIZE);
      return;
    }
    const anchorId = pendingBookmarkJump.anchorId;
    setPendingBookmarkJump(null);
    bookmarkTracker.scheduleJumpScroll(anchorId);
  }, [pendingBookmarkJump, isLoading, favoritesOnly, favoritesReady, filteredChains, visibleCount, notify, bookmarkTracker]);

  // 卡片预计高度用于新卡分列；通过 ref 读取最新比例与同步态，避免回调反复重建。
  const frostedCaption = useGalleryFrostedCaption();
  const previewRatiosRef = useRef(previewRatios);
  previewRatiosRef.current = previewRatios;
  const syncSelectionRef = useRef(syncSelection);
  syncSelectionRef.current = syncSelection;
  const estimateChainCardHeight = useCallback(
    (chain: PromptChain, columnWidth: number) => {
      const ratio = chainPreviewRatio(chain, previewRatiosRef.current[chain.id]);
      const sync = syncSelectionRef.current;
      const hasSyncFooter = sync.open && sync.view !== 'pick' && sync.entries.has(chain.id);
      return Math.max(1, columnWidth) / Math.max(0.1, ratio) + (frostedCaption ? 2 : 50) + (hasSyncFooter ? 56 : 0);
    },
    [frostedCaption],
  );

  // 卡片回调通过 ref 稳定化，确保 ChainCard 的 React.memo 生效。
  const cardActionsRef = useRef({
    toggleSelected,
    syncSelection,
    bookmarkEnabled,
    bookmarkTracker,
    onSelect,
    handleDelete,
    buildChainBookmarkDraft,
    sendToPlayground,
    setInfoChain,
    selecting,
    selectedIds,
    selectedChains,
    notify,
  });
  cardActionsRef.current = {
    toggleSelected,
    syncSelection,
    bookmarkEnabled,
    bookmarkTracker,
    onSelect,
    handleDelete,
    buildChainBookmarkDraft,
    sendToPlayground,
    setInfoChain,
    selecting,
    selectedIds,
    selectedChains,
    notify,
  };
  const handleCardToggleSelect = useCallback((chainId: string) => cardActionsRef.current.toggleSelected(chainId), []);
  const handleCardToggleSync = useCallback((chainId: string) => cardActionsRef.current.syncSelection.toggle(chainId), []);
  const handleCardOpen = useCallback((chainId: string) => {
    const actions = cardActionsRef.current;
    if (actions.bookmarkEnabled) actions.bookmarkTracker.recordExplicitAnchor(chainId);
    actions.onSelect(chainId);
  }, []);
  const handleCardDelete = useCallback((chain: PromptChain) => { void cardActionsRef.current.handleDelete(chain); }, []);
  const handleCardToggleBookmark = useCallback((chain: PromptChain) => {
    const actions = cardActionsRef.current;
    const res = toggleCardReadingBookmark('list', actions.buildChainBookmarkDraft(chain));
    actions.notify(res.added ? t('已加入书签') : t('已移除书签'));
  }, []);
  const handleCardSendToPlayground = useCallback((chain: PromptChain) => cardActionsRef.current.sendToPlayground(chain), []);
  const handleCardEditInfo = useCallback((chain: PromptChain) => cardActionsRef.current.setInfoChain(chain), []);
  const handleCardDragStart = useCallback((event: React.DragEvent<HTMLElement>, chainId: string) => {
    const actions = cardActionsRef.current;
    const ids = actions.selecting && actions.selectedIds.has(chainId) ? actions.selectedChains.map(item => item.id) : [chainId];
    event.dataTransfer.setData(CHAIN_FOLDER_DRAG_TYPE, JSON.stringify(ids));
    event.dataTransfer.effectAllowed = 'link';
  }, []);
  const handleCardSyncAction = useCallback((action: 'requeue' | 'remove', chainId: string) => {
    void cardActionsRef.current.syncSelection.actOnEntries(action, [chainId]);
  }, []);

  const syncSelectableSet = syncSelection.selectable ?? syncSelection.available;
  const cardDraggable = type === 'style' && !isGuest && !syncSelection.open && folderStore.ready && !folderStore.busy && !bulkDeleteBusy;
  const renderChainCard = (chain: PromptChain) => {
    const meta = chainMetaById.get(chain.id) ?? buildChainCardMeta(chain);
    const syncEntry = syncSelection.open ? syncSelection.entries.get(chain.id) : undefined;
    const syncCanSelect = syncSelection.open && syncSelectableSet.has(chain.id);
    const syncUnavailableInPick = syncSelection.open && syncSelection.view === 'pick' && !syncSelection.available.has(chain.id);
    const syncUnavailableInView = syncSelection.open && !syncCanSelect;
    return (
      <ChainCard
        key={chain.id}
        chain={chain}
        meta={meta}
        type={type}
        measuredRatio={previewRatios[chain.id]}
        isGuest={isGuest}
        selecting={selecting}
        isSelected={selecting && selectedIds.has(chain.id)}
        isBookmarked={bookmarkEnabled && bookmarkedChainIds.has(chain.id)}
        bookmarkEnabled={bookmarkEnabled}
        draggable={cardDraggable}
        bulkDeleteBusy={bulkDeleteBusy}
        syncOpen={syncSelection.open}
        syncView={syncSelection.view}
        syncTarget={syncSelection.target}
        syncBusy={syncSelection.busy}
        syncSelected={syncSelection.open && syncSelection.selected.has(chain.id)}
        syncCanSelect={syncCanSelect}
        syncUnavailableInPick={syncUnavailableInPick}
        syncUnavailableInView={syncUnavailableInView}
        syncEntry={syncEntry}
        notify={notify}
        onToggleSelect={handleCardToggleSelect}
        onToggleSync={handleCardToggleSync}
        onOpen={handleCardOpen}
        onDelete={handleCardDelete}
        onToggleBookmark={handleCardToggleBookmark}
        onSendToPlayground={handleCardSendToPlayground}
        onEditInfo={handleCardEditInfo}
        onDragStart={handleCardDragStart}
        onSyncAction={handleCardSyncAction}
        onImageLoadRatio={updatePreviewRatio}
      />
    );
  };

  const title = type === 'character' ? t('我的自定义角色') : t('我的风格串');
  const createLabel = type === 'character' ? '新建自定义角色' : '新建风格串';
  const filterCount = Number(Boolean(selectedModel)) + Number(favOnly) + Number(untestedOnly) + Number(vibesOnly) + Number(characterRefsOnly) + selectedTags.size;
  const filtersActive = filterCount > 0 || sortOption !== 'updated_desc';
  const resetFilters = () => {
    setSelectedModel(''); setFavOnly(false); setUntestedOnly(false); setVibesOnly(false); setCharacterRefsOnly(false); setSortOption('updated_desc'); setRandomOrder(new Map()); setRandomNonce(0); setSelectedTags(new Set()); setTagSearch('');
    // 重置浏览条件时把文件夹也带回「全部」，避免清完筛选仍被目录限制、看到空列表找不到原因。
    if (type === 'style' && !isGuest) selectFolder('*');
  };
  const emptyFiltersActive = filterCount > 0 || Boolean(searchTerm) || (type === 'style' && !isGuest && activeFolder !== '*');
  const syncHint = (selection: typeof chatu8SyncSelection) => selection.open
    ? (selection.savedCount > 0 ? `已开启 · 待同步 ${selection.savedCount}` : '已开启 · 点击退出')
    : (selection.savedCount > 0 ? `待同步 ${selection.savedCount}` : '');
  /** 桌面低频操作：与手机「更多」同一套条目，只是换成锚定浮层而不是底部弹层。 */
  const desktopOverflowItems: ToolbarOverflowItem[] = [
    ...(!isGuest && type === 'style' ? [{ label: '查找相似', icon: <ScanSearch />, onClick: () => setSimilarityOpen(true) }] : []),
    ...(!isGuest && type === 'style' ? [{ label: '风格串分享包', icon: <Package />, onClick: () => setBundleScope('all') }] : []),
    ...(!isGuest && type === 'style' ? [{ label: '批量导入', icon: <FolderDown />, onClick: () => setIsFolderImportOpen(true) }] : []),
    ...(canSyncChatu8 ? [{ label: '智绘姬同步', hint: syncHint(chatu8SyncSelection), icon: <Link2 />, onClick: () => toggleSyncTarget('st-chatu8'), disabled: chatu8SyncSelection.busy && !chatu8SyncSelection.open }] : []),
    ...(canSyncBaiBai ? [{ label: '柏宝绘同步', hint: syncHint(baiBaiSyncSelection), icon: <Link2 />, onClick: () => toggleSyncTarget('st-baibai'), disabled: baiBaiSyncSelection.busy && !baiBaiSyncSelection.open }] : []),
  ];
  // 桌面弹层与手机抽屉共享筛选内容，切换视图也保持同一份筛选状态。
  const renderFilterContent = (close: () => void, mobile: boolean) => <div className="space-y-3.5">
    <div className="grid grid-cols-2 gap-2">
      <FilterToggleButton active={favOnly} tone="rose" icon={<Heart className={favOnly ? 'fill-current' : ''} />} onClick={() => setFavOnly(value => !value)}>{t("只看收藏")}</FilterToggleButton>
      <FilterToggleButton active={untestedOnly} tone="amber" icon={<EyeOff />} onClick={() => setUntestedOnly(value => !value)}>{t("只看待实测")}</FilterToggleButton>
      <FilterToggleButton active={vibesOnly} tone="violet" icon={<Sparkles />} onClick={() => setVibesOnly(value => !value)}>{t("有氛围参考")}</FilterToggleButton>
      <FilterToggleButton active={characterRefsOnly} tone="cyan" icon={<ScanSearch />} onClick={() => setCharacterRefsOnly(value => !value)}>{t("有精准参考")}</FilterToggleButton>
    </div>
    <div className="grid grid-cols-2 gap-3">
      <label className={TOOLBAR_LABEL_CLASS}>{t("排序")}<select aria-label={t("排序")} value={sortOption} onChange={event => { const next = event.target.value as typeof sortOption; setSortOption(next); if (next !== 'random') setRandomOrder(new Map()); }} className={TOOLBAR_FIELD_CLASS}><option value="updated_desc">{t("最近更新")}</option><option value="updated_asc">{t("最早更新")}</option><option value="created_desc">{t("最近创建")}</option><option value="created_asc">{t("最早创建")}</option>{sortOption === 'random' && <option value="random" disabled>{t("随机顺序")}</option>}</select></label>
      <label className={TOOLBAR_LABEL_CLASS}>{t("模型")}<select aria-label={t("模型筛选")} value={selectedModel} onChange={event => setSelectedModel(event.target.value)} className={TOOLBAR_FIELD_CLASS}><option value="">{t("全部模型")}</option>{modelFilterOptions.map(model => <option key={model.id} value={model.id}>{t(model.label)}</option>)}</select></label>
    </div>
    <ToolbarButton type="button" className="w-full" onClick={() => { startRandomBrowse(); close(); }}>
      <Shuffle />{sortOption === 'random' ? t("重新洗牌") : t("随机浏览")}
    </ToolbarButton>
    <div>
      <div className="mb-2 flex items-center justify-between gap-2"><span className={TOOLBAR_LABEL_CLASS}>{t("自定义标签")}</span><div className="flex items-center gap-1">{selectedTags.size > 0 && <button type="button" onClick={() => setSelectedTags(new Set())} className="mobile-touch px-2 text-xs text-gray-500 dark:text-gray-400">{t("清除标签筛选")}</button>}{!isGuest && <button type="button" disabled={syncSelection.busy} onClick={() => void openTagManager(close, mobile)} className="mobile-touch inline-flex shrink-0 items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-semibold text-gray-500 hover:bg-gray-100 hover:text-gray-800 disabled:opacity-40 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-gray-100"><Tags className="h-3.5 w-3.5" />{t('管理标签')}</button>}</div></div>
      {customTagOptions.length > 12 && <input aria-label={t("搜索自定义标签")} placeholder={t("搜索标签")} value={tagSearch} onChange={event => setTagSearch(event.target.value)} className={`${TOOLBAR_FIELD_CLASS} !mt-0 !mb-2 text-xs`} />}
      {customTagOptions.length === 0 ? (isLoading ? <InlineSpinner label={t('加载中…')} className="text-xs" /> : <p className="text-xs text-gray-400">{loadError ? t(loadError) : t("暂无自定义标签")}</p>) : <div className="max-h-40 overflow-y-auto"><div className="flex flex-wrap gap-1.5">{visibleTagOptions.map(tag => <button key={tag} type="button" aria-pressed={selectedTags.has(tag)} onClick={() => toggleTag(tag)} className={`mobile-touch max-w-full break-words rounded-full border px-3 py-1.5 text-xs ${selectedTags.has(tag) ? 'border-indigo-300 bg-indigo-50 text-indigo-600 dark:border-indigo-700 dark:bg-indigo-950/40 dark:text-indigo-300' : 'appearance-group border-transparent bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-300'}`}>{tag}</button>)}</div>{visibleTagOptions.length === 0 && <p className="py-1 text-xs text-gray-400">{t("没有匹配的标签")}</p>}</div>}
      {selectedTags.size > 1 && <p className="mt-2 text-xs text-gray-400">{t("同时包含所选标签")}</p>}
    </div>
    <FilterPanelFooter onReset={resetFilters} resetDisabled={!filtersActive}>
      <span className="text-xs text-gray-400">{filterCount > 0 ? t("{0} 项筛选已启用", [filterCount]) : t("全部资料")}</span>
    </FilterPanelFooter>
  </div>;

  return (
    <div className="workspace-canvas flex min-h-0 flex-1 flex-col overflow-hidden bg-gray-50 dark:bg-gray-900">
      <div className="mx-auto flex min-h-0 w-full max-w-[1920px] flex-1 flex-col">
        <WorkspaceChrome>
<WorkspaceToolbar>
          {!isGuest && type === 'style' && <ToolbarButton aria-label={t(foldersExpanded ? '收起文件夹' : '展开文件夹')} title={[t(foldersExpanded ? '收起文件夹' : '展开文件夹'), activeFolderLabel].join(' · ')} aria-expanded={foldersExpanded} active={foldersExpanded || activeFolder !== '*'} disabled={folderStore.busy} onClick={toggleFolders} className="!px-2.5 md:!px-3"><Folder className="h-4 w-4" /><span className="hidden max-w-24 truncate md:inline">{activeFolderLabel}</span></ToolbarButton>}
          <div ref={filterHostRef} className="flex-none">
            <ToolbarPopover title={t("筛选与排序")} width={320} count={filterCount} active={filtersActive} open={showFilters} onOpenChange={setShowFilters}>
              {(close, mobile) => renderFilterContent(close, mobile)}
            </ToolbarPopover>
          </div>
          {bookmarkEnabled && (
            <ReadingBookmarkButton<ChainBookmarkState>
              scope="list"
              disabled={isLoading}
              onCaptureCurrent={() => bookmarkTracker.captureCurrentDraft()}
              onJump={jumpToChainBookmark}
              notify={notify}
            />
          )}
          <ToolbarSearch value={searchTerm} loading={isLoading && filteredChains.length > 0} trailing={!loadError && (!isLoading || filteredChains.length > 0) && <ToolbarCountBadge inline total={filteredChains.length} loaded={Math.min(visibleCount, filteredChains.length)} />} onChange={event => setSearchTerm(event.target.value)} placeholder={t("搜索{0}", [title])} containerClassName="min-w-0 flex-1 md:max-w-none!" />
          {!isGuest && type === 'style' && onOpenRoll && <ToolbarButton aria-label={t('Roll 串')} title={t('Roll 串')} onClick={onOpenRoll} className="mobile-touch md:hidden !px-2.5"><Dice5 className="h-4 w-4" /></ToolbarButton>}
          {!isGuest && type === 'style' && (selecting && onBulkDelete ? (
            <SelectionActionMenu
              selectedCount={selectedChains.length}
              countLabel={t('已选 {0} 条', [selectedChains.length])}
              progressLabel={deleteProgress ? `${deleteProgress.completed}/${deleteProgress.total}` : undefined}
              busy={bulkDeleteBusy}
              onSelectAll={() => setSelectedIds(new Set(filteredChains.map(chain => chain.id)))}
              onInvert={() => setSelectedIds(previous => new Set(filteredChains.filter(chain => !previous.has(chain.id)).map(chain => chain.id)))}
              onClear={() => setSelectedIds(new Set())}
              onExit={() => { setSelectedIds(new Set()); setSelectionMode(false); }}
              actions={[
                {
                  label: '导出分享包',
                  ariaLabel: '导出已选',
                  icon: <Package />,
                  disabled: bulkDeleteBusy || !selectedChains.length,
                  onClick: () => setBundleScope('selected'),
                },
                {
                  label: '设置文件夹',
                  ariaLabel: '设置文件夹',
                  icon: <FolderCog />,
                  disabled: bulkDeleteBusy || folderStore.busy || !folderStore.ready || Boolean(folderStore.error) || !selectedChains.length,
                  onClick: () => setMoveIds(selectedChains.map(chain => chain.id)),
                },
                {
                  label: '删除',
                  ariaLabel: '删除',
                  icon: <Trash2 />,
                  tone: 'danger',
                  disabled: bulkDeleteBusy || !selectedChains.length,
                  onClick: () => void deleteSelected(),
                },
              ]}
            />
          ) : canSync && syncSelection.open ? (
            <WisdomSyncToolbar
              sync={syncSelection}
              filteredIds={filteredChainIds}
              availableTargets={availableSyncTargets}
              onSwitchTarget={switchSyncTarget}
            />
          ) : onBulkDelete ? (
            <ToolbarButton className="max-md:hidden xl:min-w-[92px]" aria-label={t('批量选择风格串')} title={t('批量选择风格串')} disabled={syncSelection.busy} onClick={beginSelection}>
              <ListChecks className="h-4 w-4" /><span className="toolbar-responsive-label hidden xl:inline">{t('多选')}</span>
            </ToolbarButton>
          ) : null)}
          {!isGuest && <div className="flex flex-none items-center gap-1 md:gap-2">
            {type === 'style' && <div className="flex max-md:hidden"><StyleCollectorControl onSaved={onRefresh} notify={notify} /></div>}
            <ToolbarButton tone={selecting || syncSelection.open ? 'neutral' : 'primary'} onClick={() => setIsModalOpen(true)} aria-label={t(createLabel)} title={t(createLabel)} className="mobile-touch !px-2.5 md:!px-3"><Plus className="h-4 w-4" /><span className="toolbar-responsive-label hidden xl:inline">{t(createLabel)}</span></ToolbarButton>
            <ToolbarOverflowMenu className="max-md:hidden" items={desktopOverflowItems} />
          </div>}
          {/* 手机顶栏只留文件夹、搜索、筛选、新建；其余低频操作收进「更多」，不再挤出屏幕。 */}
          <MobileOverflowMenu items={[
            ...(!isGuest && type === 'style' && onBulkDelete && !selecting ? [{ label: '批量选择风格串', icon: <ListChecks />, onClick: beginSelection, disabled: syncSelection.busy }] : []),
            ...(!isGuest && type === 'style' ? [{ label: '查找相似', icon: <ScanSearch />, onClick: () => setSimilarityOpen(true) }] : []),
            ...(!isGuest && type === 'style' ? [{ label: '风格串分享包', icon: <Package />, onClick: () => setBundleScope('all') }] : []),
            ...(!isGuest && type === 'style' ? [{ label: '批量导入', icon: <FolderDown />, onClick: () => setIsFolderImportOpen(true) }] : []),
            ...(canSyncChatu8 ? [{ label: '智绘姬同步', hint: syncHint(chatu8SyncSelection), icon: <Link2 />, onClick: () => toggleSyncTarget('st-chatu8'), disabled: chatu8SyncSelection.busy && !chatu8SyncSelection.open }] : []),
            ...(canSyncBaiBai ? [{ label: '柏宝绘同步', hint: syncHint(baiBaiSyncSelection), icon: <Link2 />, onClick: () => toggleSyncTarget('st-baibai'), disabled: baiBaiSyncSelection.busy && !baiBaiSyncSelection.open }] : []),
          ]} className="md:hidden" />
        </WorkspaceToolbar>

        </WorkspaceChrome>
        <div data-workspace-body className="flex min-h-0 flex-1 flex-col md:flex-row">
        {type === 'style' && !isGuest && <ChainFolderNavigation expanded={foldersExpanded} store={folderStore} selected={activeFolder} onSelect={selectFolder} chainIds={styleChainIds} countsPending={Boolean((isLoading || loadError) && !chains.length)} onMove={(ids, folder) => setFolderMemberships(ids, { [folder]: true })} notify={notify} disabled={bulkDeleteBusy || syncSelection.busy} onRequestClose={() => setFoldersOpen(false)} />}
        <div ref={chainScrollRef} onScroll={() => { onScrollRestore(); bookmarkTracker.onScrollTrack(); }} className="workspace-scroll-viewport min-h-0 min-w-0 flex-1 overflow-y-auto p-3 md:p-5">
            {filteredChains.length > 0 && !isLoading && loadError && <div role="alert" className="mb-3 flex items-center justify-center gap-2 text-center text-sm text-gray-500">{t(loadError)}<button type="button" onClick={onRefresh} className="mobile-touch underline">{t('重试')}</button></div>}
          {filteredChains.length === 0 && (isLoading || loadError) ? (isLoading ? <PageSpinner /> : <WorkspacePageState role="alert" className="py-20 text-center text-sm text-gray-500">{t(loadError || '')}{loadError && <button type="button" onClick={onRefresh} className="mobile-touch ml-2 underline">{t('重试')}</button>}</WorkspacePageState>) : favoritesOnly && !favoritesReady ? (favoritesError ? <WorkspacePageState role="alert" className="py-20 text-center text-sm text-gray-500">{favoritesError}<button type="button" className="mobile-touch ml-2 underline" onClick={() => setFavoritesRetry(value => value + 1)}>{t('重新加载')}</button></WorkspacePageState> : <PageSpinner />) : filteredChains.length === 0 ? emptyFiltersActive ? (
            <WorkspacePageState className="py-8 text-center text-sm text-gray-500 dark:text-gray-400">
              <p>{t("无匹配结果")}</p>
              <button type="button" onClick={() => { resetFilters(); setSearchTerm(''); if (type === 'style' && !isGuest) selectFolder('*'); }} className="mobile-touch mt-2 px-3 text-xs font-semibold text-indigo-600 dark:text-indigo-400">{t("清除筛选")}</button>
            </WorkspacePageState>
          ) : (
            <WorkspacePageState className={syncSelection.open ? "py-8 text-center text-gray-500 dark:text-gray-400" : "appearance-group text-center py-20 bg-white/75 dark:bg-gray-850/60 rounded-2xl border-2 border-dashed border-gray-300 dark:border-gray-700"}>
              <p className="text-gray-500 text-sm mb-4">{syncSelection.open ? syncSelection.view === 'pending' ? t("暂无待同步风格串") : syncSelection.view === 'records' ? t("暂无同步记录") : t("暂无可同步的风格串。") : t("暂无数据")}</p>
              {!isGuest && !selecting && !syncSelection.open && <button onClick={() => setIsModalOpen(true)} className="text-indigo-600 dark:text-indigo-400 hover:text-indigo-500 font-medium">{t(createLabel)}</button>}
            </WorkspacePageState>
          ) : (
            /* Grid Layout */
            <>
            {imageDisplay.layout === 'masonry' ? (
              <ShortestColumnMasonry
                resetKey={resultKey}
                stableColumns
                items={visibleChains}
                columns={masonryColumns}
                getItemKey={getChainItemKey}
                estimateItemHeight={estimateChainCardHeight}
                renderItem={renderChainCard}
              />
            ) : (
              <div className={`${mobileGalleryClassName(imageDisplay)} workspace-card-grid workspace-chain-grid`} style={mobileGalleryStyle(imageDisplay, masonryColumns)}>
                {visibleChains.map(renderChainCard)}
              </div>
            )}
            {visibleCount < filteredChains.length && <div className="flex justify-center py-6"><button type="button" onClick={() => setVisibleCount(count => count + RENDER_BATCH_SIZE)} className="appearance-group mobile-touch rounded-xl border border-gray-300 bg-white px-5 text-sm font-bold text-gray-600 shadow-sm dark:border-gray-700 dark:bg-gray-800 dark:text-gray-300">{t("加载更多（{0}）", [filteredChains.length - visibleCount])}</button><div ref={chainLoadSentinelRef} className="h-4 w-full max-w-40" aria-hidden="true" /></div>}
            </>
          )}
        </div>
        </div>
      </div>

      {/* Simple Create Modal */}
      {bundleScope && type === 'style' && !isGuest && <React.Suspense fallback={null}><StyleBundleDialog chains={typeChains} filteredChains={filteredChains} selectedChains={selectedChains} initialScope={bundleScope} onViewFolder={id => { selectFolder(id); setBundleScope(null); }} onClose={() => setBundleScope(null)} onImported={onBundleImported || onRefresh} notify={notify} /></React.Suspense>}
      {similarityOpen && <React.Suspense fallback={null}><ChainSimilarityDialog chains={typeChains} filteredChains={filteredChains} onClose={() => setSimilarityOpen(false)} onOpenChain={onSelect} onDelete={handleDelete} sessionRef={similaritySession} notify={notify} /></React.Suspense>}
      {isModalOpen && (
        <ImagePreviewPortal><div role="dialog" aria-modal="true" aria-label={t(createLabel)} className="fixed inset-0 z-[1200] flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div className="appearance-panel bg-white dark:bg-gray-800 rounded-2xl p-6 w-full max-w-md border border-gray-200 dark:border-gray-700 shadow-2xl">
            <div className="mb-4 flex items-center justify-between gap-2">
              <h2 className="text-lg font-bold text-gray-900 dark:text-white">{t(createLabel)}</h2>
              <CloseButton onClick={() => setIsModalOpen(false)} />
            </div>
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-600 dark:text-gray-400 mb-1">{t("名称")}</label>
                <input
                  type="text"
                  className="w-full bg-gray-50 dark:bg-gray-900 border border-gray-300 dark:border-gray-700 rounded-lg px-4 py-2 text-gray-900 dark:text-white focus:ring-2 focus:ring-indigo-500 outline-none"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder={type === 'character' ? t("例如：新角色") : t("例如：新风格串")}
                  autoFocus
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-600 dark:text-gray-400 mb-1">{t("描述")}</label>
                <textarea
                  className="w-full bg-gray-50 dark:bg-gray-900 border border-gray-300 dark:border-gray-700 rounded-lg px-4 py-2 text-gray-900 dark:text-white focus:ring-2 focus:ring-indigo-500 outline-none h-24 resize-none"
                  value={newDesc}
                  onChange={(e) => setNewDesc(e.target.value)}
                  placeholder={type === 'character' ? t("描述这个角色的用途...") : t("描述这个风格串的用途...")}
                />
              </div>
            </div>
            <div className="mt-6 flex justify-end gap-2">
              <ToolbarButton onClick={() => setIsModalOpen(false)}>{t("取消")}</ToolbarButton>
              <ToolbarButton tone="primary" onClick={handleCreate}>{t("创建")}</ToolbarButton>
            </div>
          </div>
        </div>
      </ImagePreviewPortal>)}

      {infoChain && <ChainInfoModal key={infoChain.id} chain={infoChain} onSave={onUpdateChain} onClose={() => setInfoChain(null)} notify={notify} />}
      {moveIds && type === 'style' && <ChainFolderMembershipDialog store={folderStore} ids={moveIds} onSave={setFolderMemberships} onClose={() => setMoveIds(null)} />}
      {tagManagerOpen && !isGuest && <ChainTagManager key={type} chains={typeChains} isLoading={isLoading} loadError={loadError} onRefresh={onReloadTags || onRefresh} onClose={() => setTagManagerOpen(false)} notify={notify} onTagChanged={(from, to) => setSelectedTags(current => new Set([...current].flatMap(tag => tag === from ? to ? [to] : [] : [tag])))} />}
      {/* Folder Batch Import Modal：仅打开时挂载，避免常驻开销 */}
      {isFolderImportOpen && (
        <FolderBatchImportModal
          isOpen
          existingChains={chains}
          onClose={() => setIsFolderImportOpen(false)}
          onSuccess={onRefresh}
          notify={notify}
        />
      )}
    </div>
  );
};
