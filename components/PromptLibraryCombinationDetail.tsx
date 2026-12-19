import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowUpRight, Folder, Layers, LoaderCircle, Pencil, Plus, Save, X } from 'lucide-react';
import type { NAIParams, PromptChain } from '../types';
import { getCustomChainTags } from '../services/chainTags';
import { contentRead } from '../services/contentRoll';
import { t, useLanguage } from '../services/i18n';
import type { PromptLibraryCategoryTreeState } from '../services/promptLibraryCategoryTree';
import type { PromptLibraryTreeState } from '../services/promptLibraryDirectories';
import {
  createRawCombinationData,
  getPromptCombinationInfo,
  isPromptLibraryCharacterProjection,
  librarySectionOf,
  type PromptCombinationPart,
} from '../services/promptLibraryEntries';
import type { PromptPurposeId } from '../services/promptPurposes.mjs';
import { AnchoredToolbarPopover } from './ToolbarPopover';
import { IconButton } from './DesignSystem';
import { DetailImageStage, DetailSidePanel } from './DetailPanel';
import { DirectoryTreeChecklist } from './DirectoryTreeChecklist';
import { ImageLightbox } from './ImageLightbox';
import { ImageShareOverlay } from './ImageShareActions';
import { PromptLibraryUsageSection } from './PromptLibraryUsage';
import { SmartImage } from './SmartImage';
import { TagAutocompleteTextarea } from './TagAutocompleteTextarea';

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
const DETAIL_FIELD_CLASS = 'mt-1.5 w-full rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm text-gray-800 outline-none focus:border-indigo-400 dark:border-gray-700 dark:bg-gray-950 dark:text-gray-100';

const bilingualOf = (chain: PromptChain): string => {
  const params = chain.params as unknown as Record<string, unknown> | undefined;
  const meta = params?._promptLibrary as { bilingual?: unknown } | undefined;
  return typeof meta?.bilingual === 'string' ? meta.bilingual.trim() : '';
};

export interface PromptLibraryCombinationDetailProps {
  chain: PromptChain;
  allChains: PromptChain[];
  directories?: PromptLibraryTreeState;
  categoryTree?: PromptLibraryCategoryTreeState;
  combinationTags: string[];
  categoryLabel: (name: string) => string;
  tagAssistEnabled?: boolean;
  /** 顶栏左侧动作（如：送到实验室、复制）。 */
  headerLeadingActions?: React.ReactNode;
  /** 顶栏右侧动作（如：⋮ 溢出菜单）。 */
  headerTrailingActions?: React.ReactNode;
  /** 兼容旧调用：若未拆开传 leading/trailing，则直接渲染在保存按钮前。 */
  headerActions?: React.ReactNode;
  notify: (message: string, kind?: 'success' | 'error') => void;
  onClose: () => void;
  onRename?: (chain: PromptChain, nextName: string) => Promise<void> | void;
  onUpdateTags?: (chain: PromptChain, tags: string[]) => Promise<void>;
  onSave?: (data: Partial<PromptChain>, editingId?: string) => Promise<string | void>;
  onEditParts?: () => void;
  onOpenFragment?: (fragmentId: string) => void;
}

/** 组合详情侧栏：与片段详情完全统一的就地编辑体验，仅保留必要的「组合成分」区块。 */
export function PromptLibraryCombinationDetail({
  chain,
  allChains,
  directories,
  categoryTree,
  combinationTags,
  categoryLabel,
  tagAssistEnabled = false,
  headerLeadingActions,
  headerTrailingActions,
  headerActions,
  notify,
  onClose,
  onRename,
  onUpdateTags,
  onSave,
  onEditParts,
  onOpenFragment,
}: PromptLibraryCombinationDetailProps) {
  useLanguage();
  const isCharacter = isPromptLibraryCharacterProjection(chain);
  const isSavedCombination = librarySectionOf(chain) === 'saved';
  const canEdit = Boolean(isSavedCombination && !isCharacter && onSave);
  const canEditFolders = Boolean(isSavedCombination && !isCharacter && onUpdateTags);
  const canRename = Boolean(isSavedCombination && !isCharacter && (onRename || onSave));

  const snapshot = (chain.params as unknown as Record<string, unknown> | undefined)?._rollContentSnapshot;
  const read = useMemo(() => (snapshot ? contentRead(snapshot) : null), [snapshot]);
  const info = useMemo(() => getPromptCombinationInfo(chain, read, directories), [chain, read, directories]);
  const fragmentById = useMemo(
    () => new Map(allChains.filter(item => librarySectionOf(item) === 'items').map(item => [item.id, item])),
    [allChains],
  );

  // 就地编辑草稿（与片段详情一致）
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState(chain.name || '');
  const [promptDraft, setPromptDraft] = useState(info.fullPrompt);
  const [negativeDraft, setNegativeDraft] = useState(info.fullNegative);
  const [noteDraft, setNoteDraft] = useState(chain.description || '');
  const [showNegative, setShowNegative] = useState(Boolean(info.fullNegative));
  const [showNote, setShowNote] = useState(Boolean(chain.description));
  const [savingDetail, setSavingDetail] = useState(false);
  const [renaming, setRenaming] = useState(false);

  // 标题下文件夹浮层
  const [folderPopoverOpen, setFolderPopoverOpen] = useState(false);
  const [savingTags, setSavingTags] = useState(false);
  const [coverViewerOpen, setCoverViewerOpen] = useState(false);

  const titleBeforeEditRef = useRef(chain.name || '');
  const folderPillRef = useRef<HTMLButtonElement>(null);
  const promptActionSlotRef = useRef<HTMLDivElement>(null);
  const negativeActionSlotRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setEditingTitle(false);
    setTitleDraft(chain.name || '');
    titleBeforeEditRef.current = chain.name || '';
    setPromptDraft(info.fullPrompt);
    setNegativeDraft(info.fullNegative);
    setNoteDraft(chain.description || '');
    setShowNegative(Boolean(info.fullNegative));
    setShowNote(Boolean(chain.description));
    setFolderPopoverOpen(false);
    setCoverViewerOpen(false);
  }, [chain.id, chain.name, chain.description, info.fullPrompt, info.fullNegative]);

  const currentTags = useMemo(() => getCustomChainTags(chain.tags), [chain.tags]);
  const treeNodes = useMemo(() => categoryTree?.nodes || [], [categoryTree]);
  const editableSuggestions = useMemo(
    () => [...new Set([...combinationTags, ...currentTags])],
    [combinationTags, currentTags],
  );

  const draftDirty = canEdit && (
    titleDraft.trim() !== (chain.name || '').trim()
    || promptDraft.trim() !== info.fullPrompt.trim()
    || negativeDraft.trim() !== info.fullNegative.trim()
    || noteDraft !== (chain.description || '')
  );

  const saveInlineDetail = async () => {
    if (!canEdit || !onSave || savingDetail) return;
    const trimmedPrompt = promptDraft.trim();
    const trimmedName = titleDraft.trim() || chain.name || t('未命名');
    const trimmedNegative = negativeDraft.trim();
    if (!trimmedPrompt) {
      notify(t('提示词不能为空'), 'error');
      return;
    }
    setSavingDetail(true);
    try {
      const promptChanged = trimmedPrompt !== info.fullPrompt.trim();
      let payload: Partial<PromptChain>;
      if (info.mode === 'raw' || promptChanged) {
        const raw = createRawCombinationData(trimmedPrompt, trimmedName, currentTags, trimmedNegative);
        payload = {
          ...raw,
          description: noteDraft,
          params: {
            ...(chain.params as unknown as Record<string, unknown>),
            ...(raw.params as unknown as Record<string, unknown>),
          } as unknown as NAIParams,
        };
      } else {
        payload = {
          name: trimmedName,
          description: noteDraft,
          basePrompt: info.fullPrompt,
          negativePrompt: trimmedNegative,
          tags: currentTags,
          params: chain.params,
        };
      }
      await onSave(payload, chain.id);
    } catch (error) {
      notify(error instanceof Error ? error.message : t('保存失败，请稍后重试'), 'error');
    } finally {
      setSavingDetail(false);
    }
  };

  const commitRename = async () => {
    const trimmed = titleDraft.trim();
    setEditingTitle(false);
    if (!canRename || !trimmed || trimmed === (chain.name || '').trim()) {
      setTitleDraft(chain.name || '');
      return;
    }
    if (canEdit) {
      // 可就地编辑时标题并入当前草稿，也可直接通过 onRename 落库保持即时反馈
      if (!onRename) return;
    }
    if (!onRename) return;
    setRenaming(true);
    try {
      await onRename(chain, trimmed);
    } catch (error) {
      setTitleDraft(chain.name || '');
      notify(error instanceof Error ? error.message : t('重命名失败'), 'error');
    } finally {
      setRenaming(false);
    }
  };

  const persistTags = async (nextTags: string[]) => {
    if (!onUpdateTags || savingTags) return;
    setSavingTags(true);
    try {
      await onUpdateTags(chain, nextTags);
    } catch (error) {
      notify(error instanceof Error ? error.message : t('文件夹更新失败'), 'error');
    } finally {
      setSavingTags(false);
    }
  };

  const toggleTag = (tag: string) => {
    const exists = currentTags.includes(tag);
    const next = exists ? currentTags.filter(item => item !== tag) : [...currentTags, tag];
    void persistTags(next);
  };

  const displayTitle = titleDraft.trim() || chain.name?.trim() || info.fullPrompt.slice(0, 48) || t('未命名');

  const titleNode = canRename ? (
    editingTitle ? (
      <input
        autoFocus
        data-safe-mode-title="true"
        aria-label={t('组合名称')}
        value={titleDraft}
        onFocus={event => event.currentTarget.select()}
        onChange={event => setTitleDraft(event.target.value)}
        onKeyDown={event => {
          if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
            event.preventDefault();
            event.currentTarget.blur();
          }
          if (event.key === 'Escape') {
            event.stopPropagation();
            setTitleDraft(titleBeforeEditRef.current);
            setEditingTitle(false);
          }
        }}
        onBlur={() => { void commitRename(); }}
        className="h-8 w-full min-w-0 rounded-lg border border-indigo-400 bg-white px-2 text-sm font-bold text-gray-900 outline-none dark:bg-gray-900 dark:text-white"
      />
    ) : (
      <div className="flex min-w-0 items-center gap-1">
        <p data-safe-mode-title="true" className="min-w-0 truncate text-sm font-bold text-gray-900 dark:text-gray-100">
          {displayTitle}
        </p>
        <IconButton
          tone="ghost"
          label={t('编辑名称')}
          disabled={renaming || savingDetail}
          onClick={() => {
            titleBeforeEditRef.current = titleDraft;
            setEditingTitle(true);
          }}
          className="mobile-touch !h-7 !w-7 shrink-0"
        >
          <Pencil className="h-3.5 w-3.5" />
        </IconButton>
      </div>
    )
  ) : undefined;

  const folderPillText = currentTags.length === 0
    ? t('未归类')
    : currentTags.length === 1
      ? categoryLabel(currentTags[0])
      : `${categoryLabel(currentTags[0])} +${currentTags.length - 1}`;

  const modeBadgeLabel = info.mode === 'character'
    ? t('自定义角色')
    : info.mode === 'raw'
      ? (isSavedCombination ? t('整段摘录') : t('原文'))
      : t('{0} 个片段', [info.parts.length]);

  const headerMetaPills = (
    <div className="mt-0.5 flex min-w-0 flex-wrap items-center gap-1.5">
      {canEditFolders ? (
        <button
          ref={folderPillRef}
          type="button"
          disabled={savingTags || savingDetail}
          aria-label={t('选择文件夹')}
          aria-expanded={folderPopoverOpen}
          aria-haspopup="dialog"
          title={currentTags.length ? currentTags.map(categoryLabel).join('、') : t('选择文件夹')}
          onClick={() => setFolderPopoverOpen(open => !open)}
          className="inline-flex h-5 max-w-full items-center gap-1 rounded-full border border-gray-200/90 bg-gray-100/80 px-2 text-micro font-medium text-gray-600 transition-colors hover:border-gray-300 hover:bg-gray-100 hover:text-gray-800 disabled:opacity-50 dark:border-gray-700/80 dark:bg-gray-800/70 dark:text-gray-300 dark:hover:border-gray-600 dark:hover:text-gray-100"
        >
          <Folder aria-hidden="true" className="h-3 w-3 shrink-0" />
          <span className="truncate">{folderPillText}</span>
        </button>
      ) : currentTags.length > 0 ? (
        <span className="inline-flex h-5 max-w-full items-center gap-1 rounded-full border border-gray-200/80 bg-gray-100/70 px-2 text-micro font-medium text-gray-600 dark:border-gray-700/80 dark:bg-gray-800/60 dark:text-gray-300">
          <Folder aria-hidden="true" className="h-3 w-3 shrink-0" />
          <span className="truncate">{folderPillText}</span>
        </span>
      ) : null}
      <span className="inline-flex h-5 max-w-full items-center gap-1 rounded-full border border-gray-200/70 bg-gray-100/60 px-2 text-micro font-medium text-gray-500 dark:border-gray-800 dark:bg-gray-800/50 dark:text-gray-400">
        {info.mode === 'assembled' && <Layers aria-hidden="true" className="h-3 w-3 shrink-0" />}
        <span className="truncate">{modeBadgeLabel}</span>
      </span>
    </div>
  );

  const composedHeaderActions = (
    <div className="flex flex-none items-center gap-1">
      {headerLeadingActions ?? headerActions}
      {canEdit && (
        <IconButton
          tone="ghost"
          label={savingDetail ? t('保存中…') : t('保存')}
          title={savingDetail ? t('保存中…') : t('保存')}
          disabled={savingDetail || !draftDirty || !promptDraft.trim()}
          onClick={() => { void saveInlineDetail(); }}
          className={`mobile-touch ${draftDirty && !savingDetail
            ? '!text-emerald-600 hover:!bg-emerald-50 dark:!text-emerald-400 dark:hover:!bg-emerald-950/40'
            : ''}`}
        >
          {savingDetail ? <LoaderCircle className="animate-spin" /> : <Save />}
        </IconButton>
      )}
      {headerTrailingActions}
    </div>
  );

  const renderPartRow = (part: PromptCombinationPart) => {
    const liveFragment = part.entryId ? fragmentById.get(part.entryId) : undefined;
    const dotClass = part.purposeId ? PURPOSE_DOT_CLASS[part.purposeId] : 'bg-gray-400 dark:bg-gray-500';
    return (
      <div key={part.key} className="space-y-1 px-3 py-2.5">
        <div className="flex min-w-0 items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-1.5">
            <span aria-hidden="true" className={`h-1.5 w-1.5 shrink-0 rounded-full ${dotClass}`} />
            <span className="truncate text-xs font-semibold text-gray-600 dark:text-gray-300">
              {part.roleName ? `${part.roleName} · ${part.label}` : part.label}
            </span>
          </div>
          {liveFragment && onOpenFragment ? (
            <button
              type="button"
              onClick={() => onOpenFragment(liveFragment.id)}
              title={t('查看原片段「{0}」', [liveFragment.name || part.entryName || t('未命名')])}
              className="mobile-touch inline-flex max-w-[55%] shrink-0 items-center gap-0.5 rounded-full bg-indigo-50 px-2 py-0.5 text-micro font-medium text-indigo-700 transition-colors hover:bg-indigo-100 dark:bg-indigo-950/50 dark:text-indigo-300 dark:hover:bg-indigo-950/80"
            >
              <span className="truncate">{liveFragment.name || part.entryName || t('未命名')}</span>
              <ArrowUpRight aria-hidden="true" className="h-3 w-3 shrink-0" />
            </button>
          ) : part.entryId ? (
            <span className="max-w-[55%] shrink-0 truncate text-micro text-gray-400 dark:text-gray-500" title={t('原片段已删除，此处保留保存时的正文')}>
              {part.entryName ? `${part.entryName} · ${t('原片段已删')}` : t('原片段已删')}
            </span>
          ) : part.entryName ? (
            <span className="max-w-[55%] shrink-0 truncate text-micro text-gray-500 dark:text-gray-400">
              {part.entryName}
            </span>
          ) : info.mode === 'assembled' ? (
            <span className="shrink-0 text-micro text-gray-400 dark:text-gray-500">{t('手动补充')}</span>
          ) : null}
        </div>
        <p className="whitespace-pre-wrap break-words font-mono text-xs leading-relaxed text-gray-800 dark:text-gray-200">
          {part.text}
        </p>
        {part.negative && (
          <p className="whitespace-pre-wrap break-words text-micro text-amber-700 dark:text-amber-300">
            {t('负面提示词')}：{part.negative}
          </p>
        )}
        {part.constraintNotes && (
          <p className="whitespace-pre-wrap break-words text-micro text-gray-500 dark:text-gray-400">
            {part.constraintNotes}
          </p>
        )}
      </div>
    );
  };

  const legacyBilingual = !isSavedCombination ? bilingualOf(chain) : '';
  const negativeVisible = showNegative || Boolean(negativeDraft);
  const noteVisible = showNote || Boolean(noteDraft);

  return (
    <>
      <DetailSidePanel
        open
        title={displayTitle}
        titleNode={titleNode}
        sensitiveTitle
        subInfo={headerMetaPills}
        headerActions={composedHeaderActions}
        onClose={onClose}
        onBack={onClose}
      >
        <fieldset disabled={savingDetail} className="min-w-0 space-y-4">
          {chain.previewImage && (
            <DetailImageStage pressResetKey={chain.id}>
              <button
                type="button"
                onClick={() => setCoverViewerOpen(true)}
                aria-label={t('查看封面原图')}
                title={t('点击查看原图')}
                className="relative block aspect-[4/3] w-full overflow-hidden bg-gray-100 dark:bg-gray-900"
              >
                <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
                  <SmartImage eager src={chain.previewImage} alt="" thumbnailVariant="thumb-480" className="h-full w-full scale-110 object-cover opacity-45 blur-xl" containerClassName="h-full w-full overflow-hidden" />
                </div>
                <SmartImage eager src={chain.previewImage} alt={displayTitle} thumbnailVariant="thumb-640" className="block h-full w-full object-contain" containerClassName="absolute inset-0 z-[1] h-full w-full overflow-hidden" />
              </button>
              <ImageShareOverlay
                imageUrl={chain.previewImage}
                filename={displayTitle + '.png'}
                notify={notify}
                favorite={{ imageUrl: chain.previewImage, title: displayTitle, sourceType: 'other', sourceId: chain.id }}
              />
            </DetailImageStage>
          )}

          {/* 提示词（与片段详情完全一致：无重复复制按钮、支持就地编辑/自动补全/折叠翻译） */}
          <section aria-label={t('提示词')}>
            <div className="flex items-center justify-between gap-2">
              <span className={DETAIL_LABEL_CLASS}>{t('提示词')}</span>
              <div ref={promptActionSlotRef} className="flex items-center gap-1" />
            </div>
            <TagAutocompleteTextarea
              value={promptDraft}
              onValueChange={next => setPromptDraft(next)}
              clearActionSlotRef={promptActionSlotRef}
              readOnly={!canEdit}
              tagAssistEnabled={canEdit ? tagAssistEnabled : false}
              showTranslations
              allowAiTranslation
              collapsibleTranslations
              libraryEnabled={false}
              promptLibraryActions={false}
              compactToolbar
              weightControlsOnSelect
              hideUntranslatedPlaceholder
              autoHeightMax="200px"
              disabled={savingDetail}
              aria-label={t('提示词')}
              containerClassName="mt-1.5"
              className={`${DETAIL_FIELD_CLASS} mt-0 min-h-24 resize-y font-mono`}
            />
            {legacyBilingual && (
              <p className="mt-1.5 whitespace-pre-wrap break-words text-xs text-gray-500 dark:text-gray-400">{legacyBilingual}</p>
            )}
          </section>

          {/* 组合独有必要区块：组合成分清单（整段摘录不显示空区） */}
          {info.mode !== 'raw' && info.parts.length > 0 && (
            <section aria-label={t('组合成分')} className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className={DETAIL_LABEL_CLASS}>
                  {t('组合成分')} · {info.parts.length}
                </h3>
                {canEdit && onEditParts && (
                  <button
                    type="button"
                    onClick={onEditParts}
                    className="mobile-touch text-xs font-medium text-indigo-600 hover:underline dark:text-indigo-300"
                  >
                    {t('编辑成分')}
                  </button>
                )}
              </div>
              <div className="appearance-group divide-y divide-gray-200/70 overflow-hidden rounded-xl border border-gray-200/80 bg-gray-50/60 dark:divide-gray-800/80 dark:border-gray-800 dark:bg-gray-900/50">
                {info.parts.map(renderPartRow)}
              </div>
            </section>
          )}

          {/* 负面提示词与备注触发器（与片段详情一致） */}
          {canEdit && (!negativeVisible || !noteVisible) && (
            <div className="flex flex-wrap items-center gap-1.5">
              {!negativeVisible && (
                <button
                  type="button"
                  onClick={() => setShowNegative(true)}
                  className="mobile-touch inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg px-2 py-1 text-xs text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-700 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-gray-200"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>{t('负面提示词')}</span>
                </button>
              )}
              {!noteVisible && (
                <button
                  type="button"
                  onClick={() => setShowNote(true)}
                  className="mobile-touch inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg px-2 py-1 text-xs text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-700 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-gray-200"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>{t('备注')}</span>
                </button>
              )}
            </div>
          )}

          {negativeVisible && (
            <section aria-label={t('负面提示词')}>
              <div className="flex items-center justify-between gap-2">
                <span className={DETAIL_LABEL_CLASS}>{t('负面提示词')}</span>
                <div className="flex items-center gap-1">
                  <div ref={negativeActionSlotRef} className="flex items-center gap-1" />
                  {canEdit && !negativeDraft && (
                    <button
                      type="button"
                      onClick={() => setShowNegative(false)}
                      aria-label={t('收起负面提示词')}
                      className="mobile-touch inline-flex h-6 w-6 items-center justify-center rounded-md text-gray-400 hover:bg-gray-100 hover:text-gray-600 dark:hover:bg-gray-800 dark:hover:text-gray-200"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
              <TagAutocompleteTextarea
                value={negativeDraft}
                onValueChange={next => setNegativeDraft(next)}
                clearActionSlotRef={negativeActionSlotRef}
                readOnly={!canEdit}
                tagAssistEnabled={canEdit ? tagAssistEnabled : false}
                showTranslations
                allowAiTranslation
                collapsibleTranslations
                libraryEnabled={false}
                promptLibraryActions={false}
                compactToolbar
                weightControlsOnSelect
                hideUntranslatedPlaceholder
                autoHeightMax="120px"
                disabled={savingDetail}
                aria-label={t('负面提示词')}
                containerClassName="mt-1.5"
                className={`${DETAIL_FIELD_CLASS} mt-0 min-h-16 resize-y font-mono`}
              />
            </section>
          )}

          {noteVisible && (
            <section aria-label={t('备注')}>
              <div className="flex items-center justify-between gap-2">
                <span className={DETAIL_LABEL_CLASS}>{t('备注')}</span>
                {canEdit && !noteDraft && (
                  <button
                    type="button"
                    onClick={() => setShowNote(false)}
                    aria-label={t('收起备注')}
                    className="mobile-touch inline-flex h-6 w-6 items-center justify-center rounded-md text-gray-400 hover:bg-gray-100 hover:text-gray-600 dark:hover:bg-gray-800 dark:hover:text-gray-200"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
              {canEdit ? (
                <textarea
                  value={noteDraft}
                  onChange={event => setNoteDraft(event.target.value)}
                  rows={2}
                  aria-label={t('备注')}
                  className={`${DETAIL_FIELD_CLASS} resize-y text-xs`}
                />
              ) : (
                <p className="mt-1.5 whitespace-pre-wrap break-words text-xs text-gray-500 dark:text-gray-400">{noteDraft}</p>
              )}
            </section>
          )}

          <PromptLibraryUsageSection chainId={chain.id} notify={notify} hideWhenEmpty />
        </fieldset>
      </DetailSidePanel>

      {/* 标题下「文件夹」胶囊浮层（与片段详情统一：树形 Checklist） */}
      {canEditFolders && folderPopoverOpen && (
        <AnchoredToolbarPopover
          anchorRef={folderPillRef}
          onClose={() => setFolderPopoverOpen(false)}
          title={t('选择文件夹')}
          width={260}
          compact
          allowMobile
          zIndex={2100}
        >
          <div className="max-h-[55dvh] overflow-y-auto overscroll-contain p-1">
            {treeNodes.length > 0 ? (
              <DirectoryTreeChecklist
                collapsible
                nodes={treeNodes}
                selectedIds={currentTags}
                onToggle={id => toggleTag(id)}
                disabled={savingTags}
              />
            ) : editableSuggestions.length > 0 ? (
              <div className="space-y-1 p-1">
                {editableSuggestions.map(tag => {
                  const selected = currentTags.includes(tag);
                  return (
                    <button
                      key={tag}
                      type="button"
                      disabled={savingTags}
                      aria-pressed={selected}
                      onClick={() => toggleTag(tag)}
                      className={`mobile-touch flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors ${selected
                        ? 'bg-indigo-50 font-semibold text-indigo-700 dark:bg-indigo-950/50 dark:text-indigo-200'
                        : 'text-gray-700 hover:bg-gray-100 dark:text-gray-200 dark:hover:bg-gray-800'}`}
                    >
                      <Folder aria-hidden="true" className="h-3.5 w-3.5 shrink-0 opacity-70" />
                      <span className="min-w-0 flex-1 truncate">{categoryLabel(tag)}</span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <p className="px-2 py-3 text-center text-xs text-gray-400 dark:text-gray-500">{t('还没有组合文件夹，可在左侧抽屉新建')}</p>
            )}
          </div>
        </AnchoredToolbarPopover>
      )}
      {coverViewerOpen && chain.previewImage && (
        <ImageLightbox
          src={chain.previewImage}
          alt={displayTitle}
          favorite={{ imageUrl: chain.previewImage, title: displayTitle, sourceType: 'other', sourceId: chain.id }}
          notify={notify}
          zIndex={2200}
          onClose={() => setCoverViewerOpen(false)}
        />
      )}
    </>
  );
}
