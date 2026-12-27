import { GenerationOptionsButton } from './GenerationOptions';
/**
 * 提示词库条目详情编辑器（供 PromptLibraryEntryEditor 的侧栏 panel 与弹窗 dialog 两种形态复用）。
 *
 * 存储约定（与数据层一致，改动前先读 AGENTS.md 的数据边界说明）：
 *   - 条目本体仍是 PromptChain
 *   - 纯英文提示词 → basePrompt
 *   - 旧版中英对照 → params._promptLibrary.bilingual（界面已移除重复输入框，保存时原样保留）
 *   - 参考图 → params._promptLibrary.references（[{ id, url, prompt }]）
 *   - 封面 → previewImage，直接写 /api/local-history/<id>/image，由 Worker 转成独立资产
 *
 * 增删改一律走 onUpdateChain / onDelete，组件自身不直接 fetch /api/chains。
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  Copy,
  FlaskConical,
  Folder,
  Image as ImageIcon,
  ImageOff,
  ImagePlus,
  LoaderCircle,
  Pencil,
  Plus,
  RefreshCw,
  Save,
  Tag,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { ChainType, LocalGenItem, NAIParams, PromptChain } from '../types';
import { t, useLanguage } from '../services/i18n';
import { getExplicitEntryPurposes, promptPurposeLabel, readPromptPurposes, type PromptPurposeId } from '../services/promptPurposes.mjs';
import { fragmentKindOf } from '../services/promptLibraryEntries';
import { flattenPromptLibraryDirectories, getPromptLibraryDirectoryPath, getPromptLibraryEntryDirectoryIds, inferPurposesFromDirectoryIds, resolveExplicitPurposesAfterDirectoryMove } from '../services/promptLibraryDirectories';
import { PROMPT_LIBRARY_COVER_CHANGED, readLocalCoverImageFile } from '../services/promptLibraryCoverTemplate';
import { collectedPromptText } from '../services/collectedPrompt';
import { PROMPT_LIBRARY_KINDS, type PromptLibraryKindConfig } from './promptLibraryConfig';
import { ImageShareOverlay } from './ImageShareActions';
import { DetailImageStage, DetailSidePanel } from './DetailPanel';
import { PromptPurposePicker } from './PromptPurposePicker';
import { useConfirmDialog } from './ConfirmDialog';
import { IconButton, ToolbarButton } from './DesignSystem';
import { ToolbarOverflowMenu } from './ToolbarOverflowMenu';
import { AnchoredToolbarPopover } from './ToolbarPopover';
import { DirectoryTreeChecklist } from './DirectoryTreeChecklist';
import type { ToolbarOverflowItem } from './MobileUI';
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
  /** 侧栏模式下的「送到实验室」动作；仅 panel 且传入时在顶栏显示。 */
  onUse?: () => void;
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
const DETAIL_LABEL_CLASS = 'text-xs font-semibold text-gray-500 dark:text-gray-400';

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
  onUse,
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
    negativePrompt: String(chain.negativePrompt || ''),
    cover: String(chain.previewImage || ''),
    coverChanged: false,
    references: chainReferences(chain),
  });

  const [detail, setDetail] = useState<LibraryDraft>(() => draftFromChain(initialEntry));
  const [savingDetail, setSavingDetail] = useState(false);
  const [editingTitle, setEditingTitle] = useState(false);
  const [showNegative, setShowNegative] = useState(() => Boolean(String(initialEntry.negativePrompt || '')));
  const [showNote, setShowNote] = useState(() => Boolean(initialEntry.description));
  const [openHeaderPopover, setOpenHeaderPopover] = useState<'folder' | 'purpose' | null>(null);
  // 仅老条目本身带有参考图时才展示兼容折叠块；避免编辑移除时突然消失。
  const [hasLegacyReferences] = useState(() => chainReferences(initialEntry).length > 0);
  const [picker, setPicker] = useState<'cover' | 'reference' | null>(null);
  const [viewer, setViewer] = useState<{ items: ViewerEntry[]; index: number } | null>(null);

  const nameBeforeEditRef = useRef(detail.name);
  const folderPillRef = useRef<HTMLButtonElement | null>(null);
  const purposePillRef = useRef<HTMLButtonElement | null>(null);
  const promptActionSlotRef = useRef<HTMLDivElement | null>(null);
  const negativeActionSlotRef = useRef<HTMLDivElement | null>(null);
  // 异步保存期间读取最新 chains，避免闭包过期。
  const chainsRef = useRef(chains);
  chainsRef.current = chains;

  useEffect(() => {
    setOpenHeaderPopover(null);
  }, [detail.id]);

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

  const coverBusy = coverActions.isBusy(detail.id);
  const coverFileInputRef = useRef<HTMLInputElement>(null);
  const triggerCoverGenerate = (regenerate = false) => {
    coverActions.requestCover(buildDraftChain(), regenerate);
  };
  const handleLocalCoverUpload = async (file: File | undefined) => {
    if (!file) return;
    try {
      const dataUrl = await readLocalCoverImageFile(file);
      patchDetail({ cover: dataUrl, coverChanged: true });
      notify(t('已选择封面，点「保存」后生效'));
    } catch (cause) {
      notify(t(cause instanceof Error ? cause.message : '读取本地图片失败，请重试'), 'error');
    }
  };

  const panelOverflowItems: ToolbarOverflowItem[] = [
    {
      label: detail.cover ? '重新生成封面' : '生成封面',
      icon: detail.cover ? <RefreshCw /> : <ImagePlus />,
      disabled: savingDetail || coverBusy || !detail.prompt.trim(),
      onClick: () => triggerCoverGenerate(Boolean(detail.cover)),
      generationOptions: { label: '封面生成设置', onClick: coverActions.openCoverSettings },
    },
    {
      label: '上传本地图片',
      icon: <Upload />,
      disabled: savingDetail,
      onClick: () => coverFileInputRef.current?.click(),
    },
    {
      label: '从历史选图',
      icon: <ImageIcon />,
      disabled: savingDetail,
      onClick: () => setPicker('cover'),
    },
    ...(detail.cover ? [{
      label: '清除封面',
      icon: <ImageOff />,
      disabled: savingDetail,
      onClick: () => patchDetail({ cover: '', coverChanged: true }),
    }] : []),
    {
      label: '删除',
      icon: <Trash2 />,
      tone: 'danger' as const,
      disabled: savingDetail,
      onClick: () => { void removeChain(detail.id, detail.name); },
    },
  ];

  const saveDisabled = savingDetail || (panel && !draftDirty);
  const saveTone = (panel && !draftDirty && !savingDetail) ? 'neutral' : 'save';

  const detailActions = panel ? (
    <div className="flex flex-none items-center gap-0.5">
      {onUse && (
        <IconButton
          tone="ghost"
          label={t('送到实验室')}
          disabled={savingDetail || !detail.prompt.trim()}
          onClick={onUse}
          className="mobile-touch"
        >
          <FlaskConical />
        </IconButton>
      )}
      <IconButton
        tone="ghost"
        label={t('复制')}
        title={t('复制英文提示词')}
        disabled={savingDetail || !detail.prompt.trim()}
        onClick={() => void copyText(detail.prompt, t('英文提示词'))}
        className="mobile-touch"
      >
        <Copy />
      </IconButton>
      <IconButton
        tone="ghost"
        label={savingDetail ? t('保存中…') : t('保存')}
        title={savingDetail ? t('保存中…') : t('保存')}
        disabled={saveDisabled}
        onClick={() => void saveDetail(false)}
        className={`mobile-touch ${draftDirty && !savingDetail
          ? '!text-emerald-600 hover:!bg-emerald-50 dark:!text-emerald-400 dark:hover:!bg-emerald-950/40'
          : ''}`}
      >
        {savingDetail ? <LoaderCircle className="animate-spin" /> : <Save />}
      </IconButton>
      <ToolbarOverflowMenu items={panelOverflowItems} disabled={savingDetail} />
    </div>
  ) : (
    <div className="flex flex-none items-center gap-1">
      <IconButton
        tone="ghost"
        label={t('复制')}
        title={t('复制英文提示词')}
        disabled={savingDetail || !detail.prompt.trim()}
        onClick={() => void copyText(detail.prompt, t('英文提示词'))}
        className="mobile-touch"
      >
        <Copy />
      </IconButton>
      <ToolbarButton tone="danger" disabled={savingDetail} onClick={() => void removeChain(detail.id, detail.name)} aria-label={t('删除')} title={t('删除')} className="mobile-touch !px-2.5 md:!px-3">
        <Trash2 /><span className="hidden sm:inline">{t('删除')}</span>
      </ToolbarButton>
      <ToolbarButton tone={saveTone} disabled={saveDisabled} onClick={() => void saveDetail(true)} aria-label={t('保存')} title={t('保存')} className="mobile-touch !px-2.5 md:!px-3">
        {savingDetail && <LoaderCircle className="animate-spin" />}<span>{savingDetail ? t('保存中…') : t('保存')}</span>
      </ToolbarButton>
    </div>
  );

  const coverStage = detail.cover ? (
    <DetailImageStage pressResetKey={detail.id}>
      <button
        type="button"
        onClick={() => openViewer([{ url: detail.cover, caption: detail.name, favorite: { imageUrl: detail.cover, title: detail.name, sourceType: 'other', sourceId: detail.id } }], 0)}
        aria-label={t('查看封面原图')}
        title={t('点击查看原图')}
        className="relative block aspect-[4/3] w-full overflow-hidden bg-gray-100 dark:bg-gray-900"
      >
        {/* 模糊底图垫底避免竖图两侧出现生硬暗色留白，前景保持完整构图不裁切。 */}
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
          <SmartImage eager src={detail.cover} alt="" thumbnailVariant="thumb-480" className="h-full w-full scale-110 object-cover opacity-45 blur-xl" containerClassName="h-full w-full overflow-hidden" />
        </div>
        <SmartImage eager src={detail.cover} alt={t('封面预览')} thumbnailVariant="thumb-640" className="block h-full w-full object-contain" containerClassName="absolute inset-0 z-[1] h-full w-full overflow-hidden" />
      </button>
      {panel && (
        <ImageShareOverlay
          imageUrl={detail.cover}
          filename={detail.name + '.png'}
          notify={notify}
          favorite={{ imageUrl: detail.cover, title: detail.name, sourceType: 'other', sourceId: detail.id }}
        />
      )}
    </DetailImageStage>
  ) : null;

  const dialogCover = (
    <div>
      {detail.cover ? (
        <>
          <span className={DETAIL_LABEL_CLASS}>{t('封面')}</span>
          <div className="mt-1.5">{coverStage}</div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <div className="flex flex-1 items-stretch gap-1.5">
              <ToolbarButton disabled={coverBusy || !detail.prompt.trim()} onClick={() => triggerCoverGenerate(true)} className="mobile-touch flex-1">
                <RefreshCw /><span>{t('重新生成封面')}</span>
              </ToolbarButton>
              <GenerationOptionsButton compact label="封面生成设置" disabled={savingDetail} onClick={coverActions.openCoverSettings} />
            </div>
            <ToolbarButton disabled={savingDetail} onClick={() => coverFileInputRef.current?.click()} className="mobile-touch flex-1">
              <Upload /><span>{t('上传本地图片')}</span>
            </ToolbarButton>
            <ToolbarButton onClick={() => setPicker('cover')} className="mobile-touch flex-1"><ImageIcon /><span>{t('从历史选图')}</span></ToolbarButton>
            <ToolbarButton onClick={() => patchDetail({ cover: '', coverChanged: true })} aria-label={t('清除封面')} title={t('清除封面')} className="mobile-touch !px-2.5"><ImageOff /></ToolbarButton>
          </div>
        </>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-gray-200/80 bg-gray-50/70 px-3 py-2 dark:border-gray-800 dark:bg-gray-900/60">
          <span className="text-xs text-gray-500 dark:text-gray-400">{t('暂无封面')}</span>
          <div className="flex flex-wrap items-center gap-1.5">
            <div className="flex flex-1 items-stretch gap-1.5">
              <ToolbarButton disabled={coverBusy || !detail.prompt.trim()} onClick={() => triggerCoverGenerate(false)} className="mobile-touch flex-1">
                <ImagePlus /><span>{t('生成封面')}</span>
              </ToolbarButton>
              <GenerationOptionsButton compact label="封面生成设置" disabled={savingDetail} onClick={coverActions.openCoverSettings} />
            </div>
            <ToolbarButton disabled={savingDetail} onClick={() => coverFileInputRef.current?.click()} className="mobile-touch">
              <Upload /><span>{t('上传本地图片')}</span>
            </ToolbarButton>
            <ToolbarButton onClick={() => setPicker('cover')} className="mobile-touch">
              <span>{t('从历史选图')}</span>
            </ToolbarButton>
          </div>
        </div>
      )}
    </div>
  );

  const flatDirectoryNodes = useMemo(() => {
    if (!directories?.nodes.length) return [];
    return flattenPromptLibraryDirectories(directories).map(node => ({
      id: node.id,
      shortName: node.name,
      fullPath: getPromptLibraryDirectoryPath(directories, node.id).map(item => item.name).join(' / '),
    }));
  }, [directories]);

  const selectedDirectoryNodes = useMemo(
    () => flatDirectoryNodes.filter(node => detail.directoryIds.includes(node.id)),
    [detail.directoryIds, flatDirectoryNodes],
  );

  const toggleDirectoryId = useCallback((id: string) => {
    if (!directories) return;
    const nextIds = detail.directoryIds.includes(id)
      ? detail.directoryIds.filter(entryId => entryId !== id)
      : [...detail.directoryIds, id];
    patchDetail({
      directoryIds: nextIds,
      purposes: resolveExplicitPurposesAfterDirectoryMove(detail.directoryIds, detail.purposes, directories),
    });
  }, [detail.directoryIds, detail.purposes, directories, patchDetail]);

  const inheritedPurposes = library?.directories
    ? readPromptPurposes(inferPurposesFromDirectoryIds(detail.directoryIds, library.directories))
    : [];
  const effectivePurposes = detail.purposes.length ? detail.purposes : inheritedPurposes;
  const hasExplicitPurposes = detail.purposes.length > 0;
  const purposeSourceLabel = hasExplicitPurposes
    ? t('已单独指定')
    : inheritedPurposes.length
      ? t('跟随文件夹')
      : t('未标记用途');
  const folderPillText = selectedDirectoryNodes.length === 0
    ? t('未归类')
    : selectedDirectoryNodes.length === 1
      ? selectedDirectoryNodes[0].shortName
      : `${selectedDirectoryNodes[0].shortName} +${selectedDirectoryNodes.length - 1}`;
  const folderPillTitle = selectedDirectoryNodes.length > 0
    ? selectedDirectoryNodes.map(node => node.fullPath).join('、')
    : t('未归类');
  const purposePillText = effectivePurposes.length === 0
    ? t('未标记')
    : effectivePurposes.length === 1
      ? t(promptPurposeLabel(effectivePurposes[0]))
      : `${t(promptPurposeLabel(effectivePurposes[0]))} +${effectivePurposes.length - 1}`;
  const effectivePurposeNames = effectivePurposes.map(id => t(promptPurposeLabel(id))).join('、');
  const purposePillTitle = hasExplicitPurposes
    ? t('已单独指定：{0}', [effectivePurposeNames])
    : inheritedPurposes.length
      ? t('跟随文件夹：{0}', [effectivePurposeNames])
      : t('未标记用途');

  const showReferencesCompat = hasLegacyReferences || detail.references.length > 0;
  const negativeVisible = showNegative || Boolean(detail.negativePrompt);
  const noteVisible = showNote || Boolean(detail.description);

  const promptSection = (
    <div>
      <div className="flex items-center justify-between gap-2">
        <span className={DETAIL_LABEL_CLASS}>{t('提示词')}</span>
        <div ref={promptActionSlotRef} className="flex items-center gap-1" />
      </div>
      <TagAutocompleteTextarea
        value={detail.prompt}
        onValueChange={prompt => patchDetail({ prompt })}
        clearActionSlotRef={promptActionSlotRef}
        tagAssistEnabled={tagAssistEnabled}
        showTranslations
        allowAiTranslation
        collapsibleTranslations
        libraryEnabled={false}
        promptLibraryActions={false}
        compactToolbar
        weightControlsOnSelect
        hideUntranslatedPlaceholder
        autoHeightMax={panel ? '200px' : '180px'}
        disabled={savingDetail}
        aria-label={t('英文提示词')}
        containerClassName="mt-1.5"
        className={`${DETAIL_FIELD_CLASS} mt-0 min-h-24 resize-y font-mono`}
      />
    </div>
  );

  const folderSection = !panel && directories && directories.nodes.length > 0 && (
    <PromptLibraryDirectoryPicker
      state={directories}
      selectedIds={detail.directoryIds}
      onChange={nextIds => patchDetail({
        directoryIds: nextIds,
        purposes: resolveExplicitPurposesAfterDirectoryMove(detail.directoryIds, detail.purposes, directories),
      })}
      disabled={savingDetail}
    />
  );

  const purposeSection = !panel && (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className={DETAIL_LABEL_CLASS}>{t('用途')}</span>
          <span className="truncate text-micro font-medium text-gray-400 dark:text-gray-500">{purposeSourceLabel}</span>
        </div>
        {detail.purposes.length > 0 && library?.directories && (
          <button
            type="button"
            disabled={savingDetail}
            onClick={() => patchDetail({ purposes: [] })}
            className="mobile-touch shrink-0 text-xs font-semibold text-indigo-600 hover:underline disabled:opacity-40 dark:text-indigo-300"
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
  );

  const auxiliaryTriggers = (!negativeVisible || !noteVisible) ? (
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
  ) : null;

  const negativeSection = negativeVisible && (
    <div>
      <div className="flex items-center justify-between gap-2">
        <span className={DETAIL_LABEL_CLASS}>{t('负面提示词')}</span>
        <div className="flex items-center gap-1">
          <div ref={negativeActionSlotRef} className="flex items-center gap-1" />
          {!detail.negativePrompt && (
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
        value={detail.negativePrompt}
        onValueChange={negativePrompt => patchDetail({ negativePrompt })}
        clearActionSlotRef={negativeActionSlotRef}
        tagAssistEnabled={tagAssistEnabled}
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
    </div>
  );

  const noteSection = noteVisible && (
    <div>
      <div className="flex items-center justify-between gap-2">
        <span className={DETAIL_LABEL_CLASS}>{t('备注')}</span>
        {!detail.description && (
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
      <textarea
        aria-label={t('备注')}
        value={detail.description}
        onChange={event => patchDetail({ description: event.target.value })}
        className={`${DETAIL_FIELD_CLASS} h-20 resize-y`}
      />
    </div>
  );

  const legacyReferencesSection = showReferencesCompat && (
    <DetailFoldSection title={t('参考图')} summary={detail.references.length > 0 ? String(detail.references.length) : undefined}>
      {detail.references.length > 0 ? (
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
        <p className="py-2 text-center text-meta text-gray-400 dark:text-gray-500">{t('已清空参考图')}</p>
      )}
    </DetailFoldSection>
  );

  const detailBody = panel ? (
    <fieldset disabled={savingDetail} className="min-w-0 space-y-4">
      {coverStage}
      {promptSection}
      {auxiliaryTriggers}
      {negativeSection}
      {noteSection}
      {legacyReferencesSection}
      <PromptLibraryUsageSection chainId={detail.id} notify={notify} zIndex={2200} hideWhenEmpty />
    </fieldset>
  ) : (
    <fieldset disabled={savingDetail} className="mx-auto grid w-full max-w-5xl gap-5 lg:grid-cols-[minmax(0,1fr)_15rem]">
      <div className="min-w-0 space-y-4">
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
        {promptSection}
        {folderSection}
        {purposeSection}
        {auxiliaryTriggers}
        {negativeSection}
        {noteSection}
      </div>
      <div className="min-w-0 space-y-4">
        {dialogCover}
        {legacyReferencesSection}
        <PromptLibraryUsageSection chainId={detail.id} notify={notify} zIndex={2200} hideWhenEmpty />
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
    <>
      <input
        ref={coverFileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        aria-label={t('上传本地图片')}
        className="hidden"
        onChange={event => {
          const file = event.target.files?.[0];
          event.currentTarget.value = '';
          void handleLocalCoverUpload(file);
        }}
      />
      <HistoryImagePicker
        zIndex={2200}
        allowImportParams={false}
        open={picker !== null}
        onClose={() => setPicker(null)}
        onSelect={handleHistorySelect}
        scopeChainId={picker === 'cover' ? detail.id : null}
      />
    </>
  );

  if (panel) {
    const titleNode = editingTitle ? (
      <input
        autoFocus
        data-safe-mode-title="true"
        aria-label={t('{0}名称', [t(config.itemNoun)])}
        value={detail.name}
        placeholder={t('例如：银发红瞳的少女')}
        onFocus={event => event.currentTarget.select()}
        onChange={event => patchDetail({ name: event.target.value })}
        onKeyDown={event => {
          if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
            event.preventDefault();
            event.currentTarget.blur();
          }
          if (event.key === 'Escape') {
            event.stopPropagation();
            patchDetail({ name: nameBeforeEditRef.current });
            setEditingTitle(false);
          }
        }}
        onBlur={() => setEditingTitle(false)}
        className="h-8 w-full min-w-0 rounded-lg border border-indigo-400 bg-white px-2 text-sm font-bold text-gray-900 outline-none dark:bg-gray-900 dark:text-white"
      />
    ) : (
      <div className="flex min-w-0 items-center gap-1">
        <p data-safe-mode-title="true" className="min-w-0 truncate text-sm font-bold text-gray-900 dark:text-gray-100">
          {detail.name || initialEntry.name}
        </p>
        <IconButton
          tone="ghost"
          label={t('编辑名称')}
          disabled={savingDetail}
          onClick={() => {
            nameBeforeEditRef.current = detail.name;
            setEditingTitle(true);
          }}
          className="mobile-touch !h-7 !w-7 shrink-0"
        >
          <Pencil className="h-3.5 w-3.5" />
        </IconButton>
      </div>
    );
    const headerMetaPills = (
      <div className="mt-0.5 flex min-w-0 flex-wrap items-center gap-1.5">
        {directories && directories.nodes.length > 0 && (
          <button
            ref={folderPillRef}
            type="button"
            disabled={savingDetail}
            aria-expanded={openHeaderPopover === 'folder'}
            aria-haspopup="dialog"
            title={folderPillTitle}
            onClick={() => setOpenHeaderPopover(current => (current === 'folder' ? null : 'folder'))}
            className="inline-flex h-5 max-w-full items-center gap-1 rounded-full border border-gray-200/90 bg-gray-100/80 px-2 text-micro font-medium text-gray-600 transition-colors hover:border-gray-300 hover:bg-gray-100 hover:text-gray-800 disabled:opacity-50 dark:border-gray-700/80 dark:bg-gray-800/70 dark:text-gray-300 dark:hover:border-gray-600 dark:hover:text-gray-100"
          >
            <Folder aria-hidden="true" className="h-3 w-3 shrink-0" />
            <span className="truncate">{folderPillText}</span>
          </button>
        )}
        <button
          ref={purposePillRef}
          type="button"
          disabled={savingDetail}
          aria-expanded={openHeaderPopover === 'purpose'}
          aria-haspopup="dialog"
          title={purposePillTitle}
          onClick={() => setOpenHeaderPopover(current => (current === 'purpose' ? null : 'purpose'))}
          className={`inline-flex h-5 max-w-full items-center gap-1 rounded-full border px-2 text-micro font-medium transition-colors disabled:opacity-50 ${hasExplicitPurposes
            ? 'border-indigo-300/90 bg-indigo-50/80 text-indigo-700 hover:border-indigo-400 hover:bg-indigo-50 dark:border-indigo-500/60 dark:bg-indigo-950/50 dark:text-indigo-200 dark:hover:border-indigo-400/70'
            : 'border-gray-200/90 bg-gray-100/80 text-gray-600 hover:border-gray-300 hover:bg-gray-100 hover:text-gray-800 dark:border-gray-700/80 dark:bg-gray-800/70 dark:text-gray-300 dark:hover:border-gray-600 dark:hover:text-gray-100'}`}
        >
          <Tag aria-hidden="true" className="h-3 w-3 shrink-0" />
          <span className="truncate">{purposePillText}</span>
        </button>
      </div>
    );
    return (
      <>
        <DetailSidePanel
          open
          title={detail.name || initialEntry.name}
          titleNode={titleNode}
          sensitiveTitle
          subInfo={headerMetaPills}
          onClose={() => void closeDetail()}
          onBack={() => void closeDetail()}
          headerActions={detailActions}
        >
          {detailBody}
        </DetailSidePanel>
        {openHeaderPopover === 'folder' && directories && directories.nodes.length > 0 && (
          <AnchoredToolbarPopover
            anchorRef={folderPillRef}
            title={t('选择文件夹')}
            width={260}
            compact
            allowMobile
            zIndex={2100}
            onClose={() => setOpenHeaderPopover(null)}
          >
            <div className="max-h-[55dvh] overflow-y-auto overscroll-contain p-1">
              <DirectoryTreeChecklist
                nodes={directories.nodes}
                selectedIds={detail.directoryIds}
                onToggle={id => toggleDirectoryId(id)}
                disabled={savingDetail}
              />
            </div>
          </AnchoredToolbarPopover>
        )}
        {openHeaderPopover === 'purpose' && (
          <AnchoredToolbarPopover
            anchorRef={purposePillRef}
            title={t('用途')}
            width={300}
            compact
            allowMobile
            zIndex={2100}
            onClose={() => setOpenHeaderPopover(null)}
          >
            <div className="p-2">
              <div className="mb-2.5 flex items-center justify-between gap-2 border-b border-gray-100 pb-2 dark:border-gray-800">
                <span className="text-xs font-medium text-gray-500 dark:text-gray-400">{purposeSourceLabel}</span>
                {detail.purposes.length > 0 && library?.directories && (
                  <button
                    type="button"
                    disabled={savingDetail}
                    onClick={() => patchDetail({ purposes: [] })}
                    className="mobile-touch shrink-0 text-xs font-semibold text-indigo-600 hover:underline disabled:opacity-40 dark:text-indigo-300"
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
          </AnchoredToolbarPopover>
        )}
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
