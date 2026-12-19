import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowUpRight, Check, Copy, Folder, Layers, Pencil, Plus, X } from 'lucide-react';
import type { PromptChain } from '../types';
import { getCustomChainTags } from '../services/chainTags';
import { contentRead } from '../services/contentRoll';
import { t, useLanguage } from '../services/i18n';
import type { PromptLibraryTreeState } from '../services/promptLibraryDirectories';
import {
  getPromptCombinationInfo,
  isPromptLibraryCharacterProjection,
  librarySectionOf,
  parsePromptLibraryTags,
  type PromptCombinationPart,
} from '../services/promptLibraryEntries';
import type { PromptPurposeId } from '../services/promptPurposes.mjs';
import { AnchoredToolbarPopover } from './ToolbarPopover';
import { IconButton } from './DesignSystem';
import { DetailImageStage, DetailSidePanel } from './DetailPanel';
import { ImageShareOverlay } from './ImageShareActions';
import { PromptLibraryUsageSection } from './PromptLibraryUsage';
import { TagAutocompleteTextarea } from './TagAutocompleteTextarea';
import { ViewableImage } from './ImageLightbox';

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

const bilingualOf = (chain: PromptChain): string => {
  const params = chain.params as unknown as Record<string, unknown> | undefined;
  const meta = params?._promptLibrary as { bilingual?: unknown } | undefined;
  return typeof meta?.bilingual === 'string' ? meta.bilingual.trim() : '';
};

export interface PromptLibraryCombinationDetailProps {
  chain: PromptChain;
  allChains: PromptChain[];
  directories?: PromptLibraryTreeState;
  combinationTags: string[];
  categoryLabel: (name: string) => string;
  headerActions: React.ReactNode;
  notify: (message: string, kind?: 'success' | 'error') => void;
  onClose: () => void;
  onRename?: (chain: PromptChain, nextName: string) => Promise<void> | void;
  onUpdateTags?: (chain: PromptChain, tags: string[]) => Promise<void>;
  onOpenFragment?: (fragmentId: string) => void;
}

/** 组合 / 角色投影 / 历史原文的统一详情侧栏：完整提示词全貌 + 有序成分清单 + 标题下文件夹胶囊。 */
export function PromptLibraryCombinationDetail({
  chain,
  allChains,
  directories,
  combinationTags,
  categoryLabel,
  headerActions,
  notify,
  onClose,
  onRename,
  onUpdateTags,
  onOpenFragment,
}: PromptLibraryCombinationDetailProps) {
  useLanguage();
  const isCharacter = isPromptLibraryCharacterProjection(chain);
  const isSavedCombination = librarySectionOf(chain) === 'saved';
  const canEditFolders = Boolean(isSavedCombination && !isCharacter && onUpdateTags);
  const canRename = Boolean(isSavedCombination && !isCharacter && onRename);

  const snapshot = (chain.params as unknown as Record<string, unknown> | undefined)?._rollContentSnapshot;
  const read = useMemo(() => (snapshot ? contentRead(snapshot) : null), [snapshot]);
  const info = useMemo(() => getPromptCombinationInfo(chain, read, directories), [chain, read, directories]);
  const fragmentById = useMemo(
    () => new Map(allChains.filter(item => librarySectionOf(item) === 'items').map(item => [item.id, item])),
    [allChains],
  );

  // 标题原地改名
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState(chain.name || '');
  const [renaming, setRenaming] = useState(false);
  const titleBeforeEditRef = useRef(chain.name || '');

  // 标题下文件夹浮层
  const [folderPopoverOpen, setFolderPopoverOpen] = useState(false);
  const [savingTags, setSavingTags] = useState(false);
  const [customTagInput, setCustomTagInput] = useState('');
  const [copiedFull, setCopiedFull] = useState(false);
  const folderPillRef = useRef<HTMLButtonElement>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setEditingTitle(false);
    setTitleDraft(chain.name || '');
    titleBeforeEditRef.current = chain.name || '';
    setFolderPopoverOpen(false);
    setCustomTagInput('');
    setCopiedFull(false);
  }, [chain.id, chain.name]);

  useEffect(() => () => {
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
  }, []);

  const currentTags = useMemo(() => getCustomChainTags(chain.tags), [chain.tags]);
  const editableSuggestions = useMemo(
    () => [...new Set([...combinationTags, ...currentTags])],
    [combinationTags, currentTags],
  );

  const commitRename = async () => {
    const trimmed = titleDraft.trim();
    setEditingTitle(false);
    if (!canRename || !onRename || !trimmed || trimmed === (chain.name || '').trim()) {
      setTitleDraft(chain.name || '');
      return;
    }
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
      notify(error instanceof Error ? error.message : t('标签更新失败'), 'error');
    } finally {
      setSavingTags(false);
    }
  };

  const toggleTag = (tag: string) => {
    const exists = currentTags.includes(tag);
    const next = exists ? currentTags.filter(item => item !== tag) : [...currentTags, tag];
    void persistTags(next);
  };

  const addCustomTags = () => {
    const incoming = parsePromptLibraryTags(customTagInput);
    if (!incoming.length) return;
    const merged = [...new Set([...currentTags, ...incoming])];
    setCustomTagInput('');
    void persistTags(merged);
  };

  const copyFullPrompt = async () => {
    if (!info.fullPrompt) return;
    try {
      await navigator.clipboard.writeText(info.fullPrompt);
      setCopiedFull(true);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setCopiedFull(false), 1500);
      notify(t('已复制提示词'));
    } catch {
      notify(t('复制失败，请手动选择文本'), 'error');
    }
  };

  const displayTitle = chain.name?.trim() || info.fullPrompt.slice(0, 48) || t('未命名');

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
          disabled={renaming}
          onClick={() => {
            titleBeforeEditRef.current = chain.name || '';
            setTitleDraft(chain.name || '');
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
          disabled={savingTags}
          aria-label={t('编辑标签')}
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

  return (
    <>
      <DetailSidePanel
        open
        title={displayTitle}
        titleNode={titleNode}
        sensitiveTitle
        subInfo={headerMetaPills}
        headerActions={headerActions}
        onClose={onClose}
        onBack={onClose}
      >
        <div className="space-y-4">
          {chain.previewImage && (
            <DetailImageStage pressResetKey={chain.id}>
              <ViewableImage
                src={chain.previewImage}
                alt={displayTitle}
                notify={notify}
                favorite={{ imageUrl: chain.previewImage, title: displayTitle, sourceType: 'other', sourceId: chain.id }}
                className="block h-auto max-h-[40vh] w-full object-contain"
              />
              <ImageShareOverlay
                imageUrl={chain.previewImage}
                filename={displayTitle + '.png'}
                notify={notify}
                favorite={{ imageUrl: chain.previewImage, title: displayTitle, sourceType: 'other', sourceId: chain.id }}
              />
            </DetailImageStage>
          )}

          {/* 第一视点：完整提示词全貌 + 默认收起的逐词翻译 */}
          <section aria-label={t('完整提示词')} className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <h3 className={DETAIL_LABEL_CLASS}>{t('完整提示词')}</h3>
              {info.fullPrompt && (
                <IconButton
                  tone="ghost"
                  label={copiedFull ? t('已复制') : t('复制完整提示词')}
                  onClick={() => { void copyFullPrompt(); }}
                  className="mobile-touch !h-7 !w-7"
                >
                  {copiedFull ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
                </IconButton>
              )}
            </div>
            {info.fullPrompt ? (
              <TagAutocompleteTextarea
                value={info.fullPrompt}
                onValueChange={() => {}}
                readOnly
                tagAssistEnabled={false}
                showTranslations
                allowAiTranslation
                collapsibleTranslations
                libraryEnabled={false}
                promptLibraryActions={false}
                compactToolbar
                hideUntranslatedPlaceholder
                autoHeightMax="180px"
                aria-label={t('完整提示词')}
                className="w-full min-h-20 rounded-xl border border-gray-200/80 bg-gray-50/70 px-3 py-2 font-mono text-xs leading-relaxed text-gray-800 outline-none dark:border-gray-800 dark:bg-gray-900/60 dark:text-gray-100"
              />
            ) : (
              <p className="rounded-xl border border-gray-200/80 bg-gray-50/70 px-3 py-2 text-xs text-gray-400 dark:border-gray-800 dark:bg-gray-900/60">
                {t('还没有提示词')}
              </p>
            )}
            {legacyBilingual && (
              <p className="whitespace-pre-wrap break-words text-xs text-gray-500 dark:text-gray-400">{legacyBilingual}</p>
            )}
          </section>

          {/* 第二视点：组合成分清单（仅拼装组合 / 角色投影显示，整段摘录不渲染空成分） */}
          {info.mode !== 'raw' && info.parts.length > 0 && (
            <section aria-label={t('组合成分')} className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className={DETAIL_LABEL_CLASS}>
                  {t('组合成分')} · {info.parts.length}
                </h3>
              </div>
              <div className="appearance-group divide-y divide-gray-200/70 overflow-hidden rounded-xl border border-gray-200/80 bg-gray-50/60 dark:divide-gray-800/80 dark:border-gray-800 dark:bg-gray-900/50">
                {info.parts.map(renderPartRow)}
              </div>
            </section>
          )}

          {/* 第三视点：汇总负面提示词（有才显示） */}
          {info.fullNegative && (
            <section aria-label={t('负面提示词')} className="space-y-1.5">
              <h3 className={DETAIL_LABEL_CLASS}>{t('负面提示词')}</h3>
              <p className="whitespace-pre-wrap break-words rounded-xl border border-amber-200/70 bg-amber-50/50 px-3 py-2 font-mono text-xs leading-relaxed text-amber-900 dark:border-amber-900/40 dark:bg-amber-950/20 dark:text-amber-200">
                {info.fullNegative}
              </p>
            </section>
          )}

          {chain.description && (
            <p className="whitespace-pre-wrap break-words text-xs text-gray-500 dark:text-gray-400">{chain.description}</p>
          )}

          <PromptLibraryUsageSection chainId={chain.id} notify={notify} hideWhenEmpty />
        </div>
      </DetailSidePanel>

      {/* 标题下「文件夹」胶囊浮层（对齐片段详情面板交互） */}
      {canEditFolders && folderPopoverOpen && (
        <AnchoredToolbarPopover
          anchorRef={folderPillRef}
          onClose={() => setFolderPopoverOpen(false)}
          title={t('选择文件夹')}
          width={280}
          allowMobile
        >
          <div className="space-y-2.5">
            {currentTags.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {currentTags.map(tag => (
                  <button
                    key={tag}
                    type="button"
                    disabled={savingTags}
                    onClick={() => toggleTag(tag)}
                    className="mobile-touch inline-flex items-center gap-1 rounded-full bg-indigo-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
                  >
                    <span>{categoryLabel(tag)}</span>
                    <X className="h-3 w-3" />
                  </button>
                ))}
              </div>
            )}
            {editableSuggestions.length > 0 && (
              <div className="max-h-48 space-y-1 overflow-y-auto">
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
                      {selected && <Check aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />}
                    </button>
                  );
                })}
              </div>
            )}
            <div className="flex items-center gap-1.5 border-t border-gray-200/80 pt-2 dark:border-gray-800">
              <input
                type="text"
                aria-label={t('添加文件夹标签')}
                value={customTagInput}
                disabled={savingTags}
                placeholder={t('新建或输入标签…')}
                onChange={event => setCustomTagInput(event.target.value)}
                onKeyDown={event => {
                  if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                    event.preventDefault();
                    addCustomTags();
                  }
                }}
                className="min-w-0 flex-1 rounded-lg border border-gray-200 bg-transparent px-2.5 py-1.5 text-xs outline-none focus:border-indigo-500 dark:border-gray-700"
              />
              <IconButton
                tone="ghost"
                label={t('添加标签')}
                disabled={savingTags || !customTagInput.trim()}
                onClick={addCustomTags}
                className="mobile-touch !h-8 !w-8 shrink-0"
              >
                <Plus className="h-4 w-4" />
              </IconButton>
            </div>
          </div>
        </AnchoredToolbarPopover>
      )}
    </>
  );
}
