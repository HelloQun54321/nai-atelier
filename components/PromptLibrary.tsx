/**
 * 提示词库条目详情编辑器（供 PromptLibraryEntryEditor 的侧栏 panel 与弹窗 dialog 两种形态复用）。
 *
 * 存储约定（与数据层一致，改动前先读 AGENTS.md 的数据边界说明）：
 *   - 条目本体仍是 PromptChain
 *   - 纯英文提示词 → basePrompt
 *   - 中英对照 → params._promptLibrary.bilingual
 *   - 参考图 → params._promptLibrary.references（[{ id, url, prompt }]）
 *   - 封面 → previewImage，直接写 /api/local-history/<id>/image，由 Worker 转成独立资产
 *
 * 增删改一律走 onUpdateChain / onDelete，组件自身不直接 fetch /api/chains。
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  Copy,
  ImagePlus,
  LoaderCircle,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import type { ChainType, LocalGenItem, NAIParams, PromptChain } from '../types';
import { t, useLanguage } from '../services/i18n';
import { getExplicitEntryPurposes, promptPurposeLabel, readPromptPurposes, type PromptPurposeId } from '../services/promptPurposes.mjs';
import { fragmentKindOf, promptLibraryEntryLabel } from '../services/promptLibraryEntries';
import { getPromptLibraryEntryDirectoryIds, inferPurposesFromDirectoryIds, resolveExplicitPurposesAfterDirectoryMove } from '../services/promptLibraryDirectories';
import { PROMPT_LIBRARY_COVER_CHANGED } from '../services/promptLibraryCoverTemplate';
import { collectedPromptText } from '../services/collectedPrompt';
import { PROMPT_LIBRARY_KINDS, type PromptLibraryKindConfig } from './promptLibraryConfig';
import { ImageShareOverlay } from './ImageShareActions';
import { PressRevealSurface } from './PressRevealSurface';
import { DetailSidePanel } from './DetailPanel';
import { PromptPurposePicker } from './PromptPurposePicker';
import { useConfirmDialog } from './ConfirmDialog';
import { IconButton, ToolbarButton } from './DesignSystem';
import { HistoryImagePicker } from './HistoryImagePicker';
import { ImageLightbox } from './ImageLightbox';
import { ImageActivityContext, SmartImage } from './SmartImage';
import { PromptLibraryUsageSection } from './PromptLibraryUsage';
import { LibraryDialog, usePromptLibrary, type PromptLibraryReadState } from './PromptLibraryAccess';
import { PromptLibraryDirectoryPicker } from './PromptLibraryDirectoryPicker';
import { usePromptLibraryCoverActions } from './usePromptLibraryCoverActions';
import { TagAutocompleteTextarea } from './TagAutocompleteTextarea';
import type { CollectionTarget } from '../services/collectionFavorites';

export { PROMPT_LIBRARY_KINDS } from './promptLibraryConfig';
export type { PromptLibraryFacet, PromptLibraryKindConfig } from './promptLibraryConfig';

/* ---------------- 存储约定 ---------------- */

export interface PromptLibraryReference {
  id: string;
  url: string;
  prompt: string;
}

export interface PromptLibraryMeta {
  bilingual?: string;
  references?: PromptLibraryReference[];
}

/** NAIParams 上的扩展键；写入时必须与既有生图参数合并，不能整体覆盖。 */
type PromptLibraryParams = NAIParams & { _collectedCategory?: 'general'; _promptLibrary?: PromptLibraryMeta };

/** 历史图片统一用网关地址引用，Worker 保存封面时会转成独立资产。 */
export const promptLibraryHistoryImageUrl = (historyId: string) => `/api/local-history/${encodeURIComponent(historyId)}/image`;

const libraryMeta = (chain?: PromptChain | null): PromptLibraryMeta => {
  const params = chain?.params as (PromptLibraryParams & { _wardrobe?: unknown }) | undefined;
  /* 双格式：源码条目写 _promptLibrary；本机旧条目把中文对照 / 参考图写在 _wardrobe 里 */
  const raw = params
    ? (params._promptLibrary && typeof params._promptLibrary === 'object'
      ? params._promptLibrary
      : (params._wardrobe && typeof params._wardrobe === 'object' ? params._wardrobe as PromptLibraryMeta : undefined))
    : undefined;
  return raw && typeof raw === 'object' ? raw : {};
};

const chainPrompt = (chain?: PromptChain | null): string => String(chain?.basePrompt || '');

const chainBilingual = (chain?: PromptChain | null): string => String(libraryMeta(chain).bilingual || '');

const chainReferences = (chain?: PromptChain | null): PromptLibraryReference[] => {
  const list = libraryMeta(chain).references;
  if (!Array.isArray(list)) return [];
  return list
    .filter(item => item && typeof item.url === 'string' && item.url)
    .map(item => ({ id: String(item.id || ''), url: String(item.url), prompt: String(item.prompt || '') }));
};

const sameIds = (list: string[], other: string[]) =>
  list.length === other.length && list.every((id, index) => id === other[index]);

/** 详情态的表单草稿：与库里的 chain 分开保存，未点「保存」不落库。 */
interface LibraryDraft {
  purposes: PromptPurposeId[];
  description: string;
  directoryIds: string[];
  id: string;
  name: string;
  prompt: string;
  bilingual: string;
  negativePrompt: string;
  cover: string;
  /** 只有真正动过封面才写 previewImage，避免无谓地把旧值再写回去。 */
  coverChanged: boolean;
  references: PromptLibraryReference[];
}

interface ViewerEntry {
  url: string;
  caption?: string;
  favorite?: CollectionTarget;
}

/* ---------------- Props ---------------- */

export type PromptLibraryUpdateChain = (id: string, updates: Partial<PromptChain>) => Promise<void> | void;

export interface PromptLibraryProps extends PromptLibraryReadState {
  chains: PromptChain[];
  /** 保留接口兼容：部分外部调用方仍会透传创建回调。 */
  onCreate: (name: string, description: string, type: ChainType, data?: Partial<PromptChain>) => Promise<string | undefined>;
  onUpdateChain: PromptLibraryUpdateChain;
  onDelete: (id: string) => Promise<void> | void;
  notify: (message: string, type?: 'success' | 'error') => void;
  embedded?: boolean;
  toolbarSlot?: HTMLElement | null;
  requestCloseRef?: React.MutableRefObject<(() => void) | null>;
  onClose?: () => void;
}

export interface PromptLibraryPanelActions { leave: () => Promise<boolean> }

interface PromptLibraryInternalProps extends PromptLibraryProps {
  panel?: boolean;
  panelActionsRef?: React.MutableRefObject<PromptLibraryPanelActions | null>;
  tagAssistEnabled?: boolean;
  config: PromptLibraryKindConfig;
  initialEntry: PromptChain;
  onEditorClose?: () => void;
}

const DETAIL_FIELD_CLASS = 'mt-1.5 w-full rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm text-gray-800 outline-none transition-colors focus:border-indigo-400 dark:border-gray-700 dark:bg-gray-950 dark:text-gray-100';
const DETAIL_LABEL_CLASS = 'text-sm font-medium text-gray-700 dark:text-gray-200';

/** 与文件夹选择器同构的克制折叠区，消除原生三角与带框条混用。 */
const DetailFoldSection: React.FC<{
  title: React.ReactNode;
  summary?: string;
  defaultOpen?: boolean;
  children: React.ReactNode;
}> = ({ title, summary, defaultOpen = false, children }) => (
  <details open={defaultOpen} className="group/fold min-w-0 rounded-xl border border-gray-200/80 bg-gray-50/40 dark:border-gray-800 dark:bg-gray-900/35">
    <summary className="mobile-touch flex min-h-10 cursor-pointer list-none items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium text-gray-700 transition-colors hover:bg-gray-100/70 dark:text-gray-200 dark:hover:bg-gray-800/50 [&::-webkit-details-marker]:hidden">
      <span className="shrink-0">{title}</span>
      {summary ? (
        <span className="min-w-0 flex-1 truncate text-right text-xs font-normal text-gray-500 dark:text-gray-400" title={summary}>{summary}</span>
      ) : (
        <span className="flex-1" />
      )}
      <ChevronDown aria-hidden="true" className="h-4 w-4 shrink-0 text-gray-400 transition-transform group-open/fold:rotate-180" />
    </summary>
    <div className="border-t border-gray-200/70 px-3 pb-3 pt-2.5 dark:border-gray-800/80">{children}</div>
  </details>
);

const GENERAL_CONFIG: PromptLibraryKindConfig = {
  ...PROMPT_LIBRARY_KINDS.appearance,
  general: true,
  type: 'preset',
  title: '通用',
  itemNoun: '片段',
  defaultName: '新片段',
  createLabel: '新建片段',
  emptyTitle: '通用片段还是空的',
  facets: [],
};

const PromptLibraryDetailEditor: React.FC<PromptLibraryInternalProps> = ({
  config,
  panel = false,
  panelActionsRef,
  tagAssistEnabled = true,
  initialEntry,
  onEditorClose,
  requestCloseRef,
  chains,
  onUpdateChain,
  onDelete,
  notify,
}) => {
  useLanguage();
  const library = usePromptLibrary();
  const directories = library?.directories;
  const directoriesError = library?.directoriesError;
  const confirmAction = useConfirmDialog();
  const pageActive = React.useContext(ImageActivityContext);
  const coverActions = usePromptLibraryCoverActions({ active: pageActive !== false, notify });

  const draftFromChain = (chain: PromptChain): LibraryDraft => ({
    id: chain.id,
    purposes: getExplicitEntryPurposes(chain),
    description: chain.description || '',
    directoryIds: library?.directories ? getPromptLibraryEntryDirectoryIds(chain, library.directories) : [],
    name: String(chain.name || ''),
    prompt: collectedPromptText(chain) ?? chainPrompt(chain),
    bilingual: chainBilingual(chain),
    negativePrompt: String(chain.negativePrompt || ''),
    cover: String(chain.previewImage || ''),
    coverChanged: false,
    references: chainReferences(chain),
  });

  const [detail, setDetail] = useState<LibraryDraft>(() => draftFromChain(initialEntry));
  const [savingDetail, setSavingDetail] = useState(false);
  const [picker, setPicker] = useState<'cover' | 'reference' | null>(null);
  const [viewer, setViewer] = useState<{ items: ViewerEntry[]; index: number } | null>(null);

  // 异步保存期间读取最新 chains，避免闭包过期。
  const chainsRef = useRef(chains);
  chainsRef.current = chains;

  const patchDetail = useCallback((patch: Partial<LibraryDraft>) => {
    setDetail(previous => ({ ...previous, ...patch }));
  }, []);

  useEffect(() => {
    const onCoverChanged = (event: Event) => {
      const info = (event as CustomEvent<{ chainId?: string; previewImage?: string }>).detail;
      if (!info?.chainId || !info.previewImage) return;
      setDetail(current => (current.id === info.chainId && !current.coverChanged
        ? { ...current, cover: info.previewImage! }
        : current));
    };
    window.addEventListener(PROMPT_LIBRARY_COVER_CHANGED, onCoverChanged);
    return () => window.removeEventListener(PROMPT_LIBRARY_COVER_CHANGED, onCoverChanged);
  }, []);

  const draftDirty = useMemo(() => {
    const base = chains.find(chain => chain.id === detail.id) || initialEntry;
    if (!base) return false;
    if (detail.coverChanged) return true;
    return Boolean(directories) && !sameIds(detail.directoryIds, getPromptLibraryEntryDirectoryIds(base, directories!))
      || detail.name !== String(base.name || '')
      || !sameIds(detail.purposes, getExplicitEntryPurposes(base))
      || detail.description !== (base.description || '')
      || detail.prompt !== (collectedPromptText(base) ?? chainPrompt(base))
      || detail.bilingual !== chainBilingual(base)
      || detail.negativePrompt !== String(base.negativePrompt || '')
      || !sameIds(detail.references.map(row => row.id), chainReferences(base).map(row => row.id));
  }, [chains, detail, directories, initialEntry]);

  const copyText = useCallback(async (value: string, label: string) => {
    if (!value) { notify(t('还没有{0}', [label]), 'error'); return; }
    try {
      await navigator.clipboard.writeText(value);
      notify(t('{0}已保存到剪贴板', [label]));
    } catch {
      notify(t('复制失败，请手动选择文本'), 'error');
    }
  }, [notify]);

  const saveDetail = useCallback(async (close = true) => {
    if (savingDetail || directoriesError) return false;
    setSavingDetail(true);
    try {
      const base = chainsRef.current.find(chain => chain.id === detail.id) || initialEntry;
      if (!base) {
        notify(t('这条{0}已不在库中，请返回列表刷新', [t(config.itemNoun)]), 'error');
        return false;
      }
      const baseRecord = (base.params || {}) as unknown as Record<string, unknown>;
      const promoteOriginal = baseRecord._promptLibraryPolarity !== 'negative'
        && detail.directoryIds.length > 0
        && baseRecord._collectedPrompt === 1
        && baseRecord._collectedCategory !== 'general';
      // params 是整字段覆盖：必须带上原有生图参数，只合并 _promptLibrary。
      const params: PromptLibraryParams = {
        ...(base.params || ({} as NAIParams)),
        ...(promoteOriginal ? { _collectedCategory: 'general' as const } : {}),
        _promptLibraryPurposes: detail.purposes,
        ...(directories ? { _promptLibraryDirectoryIds: detail.directoryIds } : {}),
        _promptLibrary: {
          ...libraryMeta(base),
          bilingual: detail.bilingual,
          references: detail.references.map(row => ({ id: row.id, url: row.url, prompt: row.prompt })),
        },
      };
      if (promoteOriginal && '_promptLibraryOriginal' in (params as unknown as Record<string, unknown>)) {
        delete (params as unknown as Record<string, unknown>)._promptLibraryOriginal;
      }
      const updates: Partial<PromptChain> = {
        description: detail.description,
        name: detail.name.trim() || t('未命名{0}', [t(config.itemNoun)]),
        tags: base.tags,
        basePrompt: detail.prompt,
        negativePrompt: detail.negativePrompt,
        params,
      };
      if (detail.coverChanged) updates.previewImage = detail.cover;
      await onUpdateChain(detail.id, updates);
      notify(t('{0}已保存', [t(config.itemNoun)]));
      if (close) onEditorClose?.();
      else setDetail(current => ({ ...current, coverChanged: false }));
      return true;
    } catch (error) {
      console.warn('Prompt library save failed:', error);
      notify(t('保存失败，请稍后重试'), 'error');
      return false;
    } finally {
      setSavingDetail(false);
    }
  }, [config.itemNoun, detail, directories, directoriesError, initialEntry, notify, onEditorClose, onUpdateChain, savingDetail]);

  const closeDetail = useCallback(async () => {
    if (savingDetail) return false;
    if (draftDirty && !await confirmAction({
      title: t('放弃未保存的修改？'),
      message: t('返回{0}将丢弃本次编辑的改动。', [t(panel ? '提示词库' : config.title)]),
      confirmLabel: t('放弃修改'),
      tone: 'danger',
      rememberKey: 'prompt-library-fragment.leave',
      onSave: () => saveDetail(false),
    })) return false;
    onEditorClose?.();
    return true;
  }, [config.title, confirmAction, draftDirty, onEditorClose, panel, saveDetail, savingDetail]);

  useEffect(() => {
    if (!requestCloseRef) return;
    requestCloseRef.current = () => { void closeDetail(); };
    return () => { requestCloseRef.current = null; };
  }, [requestCloseRef, closeDetail]);

  useEffect(() => {
    if (!panelActionsRef) return;
    panelActionsRef.current = { leave: closeDetail };
    return () => { panelActionsRef.current = null; };
  });

  const removeChain = async (id: string, name: string) => {
    if (!await confirmAction({
      title: t('删除“{0}”？', [name || t('未命名')]),
      message: t('该{0}及其封面、参考图引用将被永久删除，此操作无法撤销。', [t(config.itemNoun)]),
      confirmLabel: t('确认删除'),
      tone: 'danger',
    })) return;
    try {
      await onDelete(id);
    } catch (error) {
      console.warn('Prompt library delete failed:', error);
      notify(t('删除失败，请稍后重试'), 'error');
      return;
    }
    setViewer(null);
    onEditorClose?.();
    notify(t('已删除该{0}', [t(config.itemNoun)]));
  };

  const openViewer = useCallback((list: ViewerEntry[], index: number) => {
    const entries = (Array.isArray(list) ? list : []).filter(entry => entry && entry.url);
    if (!entries.length) return;
    setViewer({ items: entries, index: Math.max(0, Math.min(index, entries.length - 1)) });
  }, []);

  const handleHistorySelect = useCallback((item: LocalGenItem, _importParams: boolean) => {
    const url = promptLibraryHistoryImageUrl(item.id);
    if (picker === 'cover') {
      patchDetail({ cover: url, coverChanged: true });
      setPicker(null);
      notify(t('已选择封面，点「保存」后生效'));
      return;
    }
    if (detail.references.some(row => row.id === item.id)) {
      notify(t('这张图已经作为参考图了'), 'error');
      return;
    }
    // 参考图可连续追加，选图面板保持打开。
    patchDetail({ references: [...detail.references, { id: item.id, url, prompt: String(item.prompt || '').slice(0, 200) }] });
  }, [detail.references, notify, patchDetail, picker]);

  const referenceEntries: ViewerEntry[] = detail.references.map(row => ({ url: row.url, caption: row.prompt }));

  const buildDraftChain = (): PromptChain => {
    const base = chainsRef.current.find(chain => chain.id === detail.id) || initialEntry;
    return {
      ...base,
      name: detail.name.trim() || base.name,
      description: detail.description,
      basePrompt: detail.prompt,
      negativePrompt: detail.negativePrompt,
      previewImage: detail.cover,
      params: {
        ...(base.params || ({} as NAIParams)),
        _promptLibraryPurposes: detail.purposes,
        ...(directories ? { _promptLibraryDirectoryIds: detail.directoryIds } : {}),
      },
    };
  };

  const saveDisabled = savingDetail || (panel && !draftDirty);
  const saveTone = (panel && !draftDirty && !savingDetail) ? 'neutral' : 'save';

  const detailActions = (
    <div className="flex flex-none items-center gap-1">
      {!panel && (
        <ToolbarButton tone="danger" disabled={savingDetail} onClick={() => void removeChain(detail.id, detail.name)} aria-label={t('删除')} title={t('删除')} className="mobile-touch !px-2.5 md:!px-3">
          <Trash2 /><span className="hidden sm:inline">{t('删除')}</span>
        </ToolbarButton>
      )}
      {panel && (
        <IconButton tone="ghost" disabled={savingDetail || !detail.prompt.trim()} onClick={() => void copyText(detail.prompt, t('英文提示词'))} label={t('复制')} title={t('复制英文提示词')} className="mobile-touch">
          <Copy />
        </IconButton>
      )}
      <ToolbarButton tone={saveTone} disabled={saveDisabled} onClick={() => void saveDetail(!panel)} aria-label={t('保存')} title={t('保存')} className="mobile-touch !px-2.5 md:!px-3">
        {savingDetail && <LoaderCircle className="animate-spin" />}<span>{savingDetail ? t('保存中…') : t('保存')}</span>
      </ToolbarButton>
    </div>
  );

  const coverBusy = coverActions.isBusy(detail.id);
  const triggerCoverGenerate = (regenerate = false) => {
    coverActions.requestCover(buildDraftChain(), regenerate);
  };

  const detailCover = (
    <div>
      {detail.cover ? (
        <>
          <span className={DETAIL_LABEL_CLASS}>{t('封面')}</span>
          <PressRevealSurface touchActions="bar" className="group relative mt-1.5 overflow-hidden rounded-xl border border-gray-200 dark:border-gray-800">
            <button
              type="button"
              onClick={() => openViewer([{ url: detail.cover, caption: detail.name, favorite: { imageUrl: detail.cover, title: detail.name, sourceType: 'other', sourceId: detail.id } }], 0)}
              aria-label={t('查看封面原图')}
              title={t('点击查看原图')}
              className="relative block aspect-[4/3] w-full overflow-hidden bg-gray-100 dark:bg-gray-900"
            >
              {/* 模糊底图垫底避免竖图两侧出现生硬暗色留白，前景保持完整构图不裁切。 */}
              <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
                <SmartImage src={detail.cover} alt="" thumbnailVariant="thumb-480" className="h-full w-full scale-110 object-cover opacity-45 blur-xl" containerClassName="h-full w-full overflow-hidden" />
              </div>
              <SmartImage src={detail.cover} alt={t('封面预览')} thumbnailVariant="thumb-640" className="block h-full w-full object-contain" containerClassName="relative z-[1] h-full w-full overflow-hidden" />
            </button>
            {panel && (
              <ImageShareOverlay
                imageUrl={detail.cover}
                filename={detail.name + '.png'}
                notify={notify}
                favorite={{ imageUrl: detail.cover, title: detail.name, sourceType: 'other', sourceId: detail.id }}
              />
            )}
          </PressRevealSurface>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <ToolbarButton disabled={coverBusy || !detail.prompt.trim()} onClick={() => triggerCoverGenerate(true)} className="mobile-touch flex-1">
              <RefreshCw /><span>{t('重新生成封面')}</span>
            </ToolbarButton>
            <ToolbarButton onClick={() => setPicker('cover')} className="mobile-touch flex-1"><ImagePlus /><span>{t('从历史选图')}</span></ToolbarButton>
            <ToolbarButton onClick={() => patchDetail({ cover: '', coverChanged: true })} aria-label={t('清除')} title={t('清除')} className="mobile-touch !px-2.5"><X /></ToolbarButton>
          </div>
        </>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-gray-200/80 bg-gray-50/70 px-3 py-2 dark:border-gray-800 dark:bg-gray-900/60">
          <span className="text-xs text-gray-500 dark:text-gray-400">{t('暂无封面')}</span>
          <div className="flex flex-wrap items-center gap-1.5">
            <ToolbarButton disabled={coverBusy || !detail.prompt.trim()} onClick={() => triggerCoverGenerate(false)} className="mobile-touch">
              <ImagePlus /><span>{t('生成封面')}</span>
            </ToolbarButton>
            <ToolbarButton onClick={() => setPicker('cover')} className="mobile-touch">
              <span>{t('从历史选图')}</span>
            </ToolbarButton>
          </div>
        </div>
      )}
    </div>
  );

  const inheritedPurposes = library?.directories
    ? readPromptPurposes(inferPurposesFromDirectoryIds(detail.directoryIds, library.directories))
    : [];
  const purposeSourceLabel = detail.purposes.length
    ? t('已单独指定')
    : inheritedPurposes.length
      ? t('跟随目录')
      : t('未标记用途');
  const purposeSummary = detail.purposes.length
    ? `${t('已单独指定')}：${detail.purposes.map(id => t(promptPurposeLabel(id))).join('、')}`
    : inheritedPurposes.length
      ? `${t('跟随目录')}：${inheritedPurposes.map(id => t(promptPurposeLabel(id))).join('、')}`
      : t('未标记用途');

  const detailBody = (
    <fieldset disabled={savingDetail} className={panel ? 'min-w-0 space-y-3.5' : 'mx-auto grid w-full max-w-5xl gap-5 lg:grid-cols-[minmax(0,1fr)_15rem]'}>
      {panel && detailCover}
      <div className="min-w-0 space-y-3">
        <label className="block">
          <span className={DETAIL_LABEL_CLASS}>{t('名称')}</span>
          <input
            value={detail.name}
            onChange={event => patchDetail({ name: event.target.value })}
            placeholder={t('例如：银发红瞳的少女')}
            aria-label={t('{0}名称', [t(config.itemNoun)])}
            className={DETAIL_FIELD_CLASS}
          />
        </label>

        <div>
          <div className="flex items-center justify-between gap-2">
            <span className={DETAIL_LABEL_CLASS}>{t('提示词')}</span>
            <button
              type="button"
              onClick={() => void copyText(detail.prompt, t('英文提示词'))}
              aria-label={t('复制英文提示词')}
              title={t('复制英文提示词')}
              className="mobile-touch inline-flex h-8 w-8 items-center justify-center rounded-lg text-gray-500 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-800"
            >
              <Copy className="h-4 w-4" />
            </button>
          </div>
          <TagAutocompleteTextarea
            value={detail.prompt}
            onValueChange={prompt => patchDetail({ prompt })}
            tagAssistEnabled={tagAssistEnabled}
            showTranslations
            allowAiTranslation={false}
            libraryEnabled={false}
            promptLibraryActions={false}
            compactToolbar
            weightControlsOnSelect
            hideUntranslatedPlaceholder
            autoHeightMax="180px"
            disabled={savingDetail}
            aria-label={t('英文提示词')}
            containerClassName="mt-1"
            className={`${DETAIL_FIELD_CLASS} mt-0 min-h-24 resize-y font-mono`}
          />
        </div>

        {library?.directories && (
          <PromptLibraryDirectoryPicker
            state={library.directories}
            selectedIds={detail.directoryIds}
            onChange={nextIds => patchDetail({
              directoryIds: nextIds,
              purposes: resolveExplicitPurposesAfterDirectoryMove(detail.directoryIds, detail.purposes, library.directories),
            })}
            disabled={savingDetail}
          />
        )}

        <DetailFoldSection title={t('用途')} summary={purposeSummary}>
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-micro font-medium text-gray-500 dark:text-gray-400">{purposeSourceLabel}</span>
              {detail.purposes.length > 0 && library?.directories && (
                <button
                  type="button"
                  disabled={savingDetail}
                  onClick={() => patchDetail({ purposes: [] })}
                  className="mobile-touch text-xs font-semibold text-indigo-600 hover:underline disabled:opacity-40 dark:text-indigo-300"
                >
                  {t('恢复默认')}
                </button>
              )}
            </div>
            <PromptPurposePicker
              flat
              hideLabel
              value={detail.purposes}
              onChange={purposes => patchDetail({ purposes })}
              disabled={savingDetail}
            />
          </div>
        </DetailFoldSection>

        <DetailFoldSection title={t('负面提示词')} defaultOpen={Boolean(detail.negativePrompt)}>
          <TagAutocompleteTextarea
            value={detail.negativePrompt}
            onValueChange={negativePrompt => patchDetail({ negativePrompt })}
            tagAssistEnabled={tagAssistEnabled}
            showTranslations
            allowAiTranslation={false}
            libraryEnabled={false}
            promptLibraryActions={false}
            compactToolbar
            weightControlsOnSelect
            hideUntranslatedPlaceholder
            autoHeightMax="120px"
            disabled={savingDetail}
            aria-label={t('负面提示词')}
            className={`${DETAIL_FIELD_CLASS} mt-0 min-h-16 resize-y font-mono`}
          />
        </DetailFoldSection>

        <DetailFoldSection title={`${t('中英对照')} · ${t('备注')}`} defaultOpen={Boolean(detail.description || detail.bilingual)}>
          <div className="space-y-3">
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className={DETAIL_LABEL_CLASS}>{t('中英对照')}</span>
                <button
                  type="button"
                  onClick={() => void copyText(detail.bilingual, t('中英对照'))}
                  aria-label={t('复制中英对照')}
                  title={t('复制中英对照')}
                  className="mobile-touch inline-flex h-8 w-8 items-center justify-center rounded-lg text-gray-500 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-800"
                >
                  <Copy className="h-4 w-4" />
                </button>
              </div>
              <textarea
                value={detail.bilingual}
                onChange={event => patchDetail({ bilingual: event.target.value })}
                aria-label={t('中英对照提示词')}
                className={`${DETAIL_FIELD_CLASS} ${panel ? 'h-20' : 'h-28'} resize-y`}
              />
            </div>
            <label className="block">
              <span className={DETAIL_LABEL_CLASS}>{t('备注')}</span>
              <textarea
                aria-label={t('备注')}
                value={detail.description}
                onChange={event => patchDetail({ description: event.target.value })}
                className={`${DETAIL_FIELD_CLASS} h-20 resize-y`}
              />
            </label>
          </div>
        </DetailFoldSection>
      </div>

      <div className="min-w-0 space-y-3.5">
        {!panel && detailCover}

        <DetailFoldSection title={t('参考图')} summary={detail.references.length > 0 ? String(detail.references.length) : undefined}>
          {detail.references.length ? (
            <div className="grid grid-cols-3 gap-2">
              {detail.references.map((reference, index) => (
                <div key={reference.id} className="relative">
                  <button
                    type="button"
                    onClick={() => openViewer(referenceEntries, index)}
                    aria-label={t('查看参考图 {0}', [index + 1])}
                    title={reference.prompt || t('点击查看原图')}
                    className="block w-full overflow-hidden rounded-xl border border-gray-200 dark:border-gray-800"
                  >
                    <SmartImage src={reference.url} alt={t('参考图')} thumbnailVariant="thumb-480" className="h-full w-full object-cover" containerClassName="relative aspect-square w-full overflow-hidden bg-gray-100 dark:bg-gray-950" />
                  </button>
                  <button
                    type="button"
                    onClick={() => patchDetail({ references: detail.references.filter(row => row.id !== reference.id) })}
                    aria-label={t('移除参考图 {0}', [index + 1])}
                    title={t('移除')}
                    className="absolute -right-1.5 -top-1.5 z-10 flex h-6 w-6 items-center justify-center rounded-full border border-white/60 bg-black/45 text-white shadow hover:border-red-300/70 hover:bg-red-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <div className="appearance-group flex min-h-20 items-center justify-center rounded-xl bg-gray-50 text-meta text-gray-400 dark:bg-gray-950/60">{t('还没有参考图')}</div>
          )}
          <ToolbarButton onClick={() => setPicker('reference')} className="mobile-touch mt-2 w-full"><ImagePlus /><span>{t('从历史导入参考图')}</span></ToolbarButton>
        </DetailFoldSection>

        <PromptLibraryUsageSection chainId={detail.id} notify={notify} zIndex={2200} />
      </div>
    </fieldset>
  );

  const viewerModal = viewer ? (
    <ImageLightbox
      src={viewer.items[viewer.index]?.url || ''}
      alt={viewer.items[viewer.index]?.caption || t('原图')}
      favorite={viewer.items[viewer.index]?.favorite}
      notify={notify}
      zIndex={2200}
      onClose={() => setViewer(null)}
      pager={{ index: viewer.index, count: viewer.items.length, onChange: index => setViewer(previous => (previous ? { ...previous, index } : previous)) }}
    />
  ) : null;

  const historyPicker = (
    <HistoryImagePicker
      zIndex={2200}
      allowImportParams={false}
      open={picker !== null}
      onClose={() => setPicker(null)}
      onSelect={handleHistorySelect}
      scopeChainId={picker === 'cover' ? detail.id : null}
    />
  );

  if (panel) {
    return (
      <>
        <DetailSidePanel
          open
          title={detail.name || initialEntry.name}
          sensitiveTitle
          subInfo={draftDirty ? t('未保存') : promptLibraryEntryLabel(initialEntry, library?.directories)}
          onClose={() => void closeDetail()}
          onBack={() => void closeDetail()}
          headerActions={detailActions}
        >
          {detailBody}
        </DetailSidePanel>
        {viewerModal}
        {historyPicker}
        {coverActions.settingsDialog}
      </>
    );
  }

  return (
    <>
      <LibraryDialog
        title={detail.name || t('编辑')}
        wide
        className="max-w-5xl!"
        busy={savingDetail}
        headerActions={detailActions}
        onClose={() => { void closeDetail(); return false; }}
      >
        {draftDirty && <p role="status" className="text-xs text-amber-600 dark:text-amber-300">{t('未保存')}</p>}
        {detailBody}
      </LibraryDialog>
      {viewerModal}
      {historyPicker}
      {coverActions.settingsDialog}
    </>
  );
};

export type PromptLibraryEntryEditorProps = Omit<PromptLibraryProps, 'embedded' | 'toolbarSlot'> & {
  entry: PromptChain;
  panel?: boolean;
  panelActionsRef?: React.MutableRefObject<PromptLibraryPanelActions | null>;
  tagAssistEnabled?: boolean;
  onClose: () => void;
  requestCloseRef?: React.MutableRefObject<(() => void) | null>;
};

export const PromptLibraryEntryEditor: React.FC<PromptLibraryEntryEditorProps> = ({ entry, onClose, ...props }) => {
  const kind = fragmentKindOf(entry);
  if (!kind) return null;
  return (
    <PromptLibraryDetailEditor
      key={entry.id}
      {...props}
      config={kind === 'general' ? GENERAL_CONFIG : PROMPT_LIBRARY_KINDS[kind]}
      initialEntry={entry}
      onEditorClose={onClose}
    />
  );
};
