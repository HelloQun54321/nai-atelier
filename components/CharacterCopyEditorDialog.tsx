import React, { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Layers,
  Link2Off,
  LoaderCircle,
  Pencil,
  Plus,
  Search,
  Trash2,
  UserRound,
  X,
} from 'lucide-react';
import type { PromptChain } from '../types';
import {
  buildCharacterCopyChainData,
  composeCharacterCopyPrompts,
  getCharacterCopyMeta,
  type CharacterCopyPart,
  type CharacterParentRef,
} from '../services/characterCopies';
import { cleanCharacterLabelText, parseCharacterDisplay } from '../services/characterDisplayName';
import { t, useLanguage } from '../services/i18n';
import {
  fragmentKindOf,
  librarySectionOf,
} from '../services/promptLibraryEntries';
import {
  getEntryPurposes,
  type PromptPurposeId,
} from '../services/promptPurposes.mjs';
import { CloseButton, ToolbarButton } from './DesignSystem';
import { PromptLibraryContext } from './PromptLibraryAccess';
import { ImagePreviewPortal } from './ImagePreviewPortal';
import { useMobileHistoryLayer } from './MobileUI';
import { SmartImage } from './SmartImage';
import { TagAutocompleteTextarea } from './TagAutocompleteTextarea';
import { TOOLBAR_FIELD_CLASS } from './ToolbarPopover';
import { isTopmostModal, useModalA11y } from './useModalA11y';

type CharacterPurposeId = 'appearance' | 'clothing';

const CHARACTER_PURPOSE_IDS: readonly CharacterPurposeId[] = ['appearance', 'clothing'];

const PURPOSE_DOT_CLASS: Record<PromptPurposeId, string> = {
  appearance: 'bg-sky-500',
  clothing: 'bg-violet-500',
  pose: 'bg-emerald-500',
  interaction: 'bg-pink-500',
  place: 'bg-teal-500',
  atmosphere: 'bg-amber-500',
  camera: 'bg-indigo-500',
};

const PURPOSE_SHORT_LABEL: Record<CharacterPurposeId, string> = {
  appearance: '外貌',
  clothing: '服饰',
};

const LEGACY_KIND_TO_PURPOSE: Record<string, PromptPurposeId> = {
  appearance: 'appearance',
  wardrobe: 'clothing',
  pose: 'pose',
  expression: 'pose',
  scene: 'place',
  camera: 'camera',
};

let partIdCounter = 0;
const nextPartId = () => {
  partIdCounter += 1;
  return `cp-${Date.now()}-${partIdCounter}`;
};

const isNegativeOnlyFragment = (chain: PromptChain): boolean => (
  (chain.params as unknown as Record<string, unknown> | undefined)?._promptLibraryPolarity === 'negative'
);

const inferLibraryPurposes = (chain: PromptChain, directories?: Parameters<typeof getEntryPurposes>[1]): PromptPurposeId[] => {
  const explicit = getEntryPurposes(chain, directories);
  if (explicit.length > 0) return explicit;
  const kind = fragmentKindOf(chain);
  if (kind && kind in LEGACY_KIND_TO_PURPOSE) return [LEGACY_KIND_TO_PURPOSE[kind]];
  return [];
};

const inferCharacterPurpose = (chain: PromptChain, directories?: Parameters<typeof getEntryPurposes>[1]): CharacterPurposeId | null => {
  const purposes = inferLibraryPurposes(chain, directories);
  if (purposes.includes('appearance')) return 'appearance';
  if (purposes.includes('clothing')) return 'clothing';
  return null;
};

const stripLeadingBaseTag = (prompt: string, baseTag: string): string => {
  const trimmedPrompt = prompt.trim();
  const trimmedBase = baseTag.trim();
  if (!trimmedPrompt || !trimmedBase) return trimmedPrompt;
  const lowerPrompt = trimmedPrompt.toLocaleLowerCase();
  const lowerBase = trimmedBase.toLocaleLowerCase();
  if (lowerPrompt === lowerBase) return '';
  if (lowerPrompt.startsWith(`${lowerBase},`)) {
    return trimmedPrompt.slice(trimmedBase.length + 1).trim();
  }
  return trimmedPrompt;
};

const extractResidualNegative = (fullNegative: string, parts: readonly CharacterCopyPart[]): string => {
  const trimmed = fullNegative.trim();
  if (!trimmed) return '';
  const covered = new Set(
    parts
      .map(part => (part.negativePrompt || '').trim().toLocaleLowerCase())
      .filter(Boolean),
  );
  if (!covered.size) return trimmed;
  if (covered.has(trimmed.toLocaleLowerCase())) return '';
  const coveredTokens = new Set<string>();
  for (const item of covered) {
    item.split(',').map(seg => seg.trim()).filter(Boolean).forEach(seg => coveredTokens.add(seg));
  }
  return trimmed
    .split(',')
    .map(seg => seg.trim())
    .filter(seg => seg && !coveredTokens.has(seg.toLocaleLowerCase()))
    .join(', ');
};

export interface CharacterCopyParentContext {
  type: 'catalog' | 'custom';
  id: string;
  label: string;
  basePrompt: string;
  previewImage?: string;
}

export interface CharacterCopyEditorDialogProps {
  open: boolean;
  chains: PromptChain[];
  editingChain?: PromptChain | null;
  parentContext?: CharacterCopyParentContext | null;
  tagAssistEnabled?: boolean;
  onClose: () => void;
  onSave: (data: Partial<PromptChain>, editingId?: string) => Promise<string | void>;
  notify: (message: string, type?: 'success' | 'error') => void;
}

/** 创建/编辑自定义角色（OC）与角色副本：仅聚焦外貌与服饰片段拼装，紧凑少字。 */
export const CharacterCopyEditorDialog: React.FC<CharacterCopyEditorDialogProps> = ({
  open,
  chains,
  editingChain = null,
  parentContext = null,
  tagAssistEnabled = true,
  onClose,
  onSave,
  notify,
}) => {
  useLanguage();
  const library = useContext(PromptLibraryContext);
  const directories = library?.directories;
  const dialogRef = useModalA11y<HTMLDivElement>(open, {
    initialFocus: editingChain ? 'container' : 'first',
  });

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [showDescription, setShowDescription] = useState(false);
  const [activeParent, setActiveParent] = useState<CharacterParentRef | null>(null);
  const [parentPreviewImage, setParentPreviewImage] = useState<string | undefined>(undefined);
  const [baseTag, setBaseTag] = useState('');
  const [includeParentPrompt, setIncludeParentPrompt] = useState(true);
  const [editingBaseTag, setEditingBaseTag] = useState(false);
  const [parts, setParts] = useState<CharacterCopyPart[]>([]);
  const [editingPartId, setEditingPartId] = useState<string | null>(null);
  const [extraNegative, setExtraNegative] = useState('');
  const [showNegative, setShowNegative] = useState(false);

  // 左侧筛选：仅外貌与服饰
  const [search, setSearch] = useState('');
  const [purposeFilter, setPurposeFilter] = useState<CharacterPurposeId | 'all'>('all');

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const pendingRef = useRef(false);
  const aliveRef = useRef(true);
  const focusPartIdRef = useRef<string | null>(null);
  const partTextareaRefs = useRef<Map<string, HTMLTextAreaElement>>(new Map());
  const negativeClearSlotRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    aliveRef.current = true;
    return () => { aliveRef.current = false; };
  }, []);

  const customById = useMemo(() => {
    const map = new Map<string, PromptChain>();
    for (const item of chains) {
      if (item.type === 'character' && item.id) map.set(item.id, item);
    }
    return map;
  }, [chains]);

  useEffect(() => {
    if (!open) return;
    setError('');
    setSearch('');
    setPurposeFilter('all');
    setSaving(false);
    setEditingBaseTag(false);
    setEditingPartId(null);
    focusPartIdRef.current = null;

    if (editingChain) {
      const meta = getCharacterCopyMeta(editingChain);
      const customParent = meta.parent?.type === 'custom' ? customById.get(meta.parent.id) : undefined;
      const resolvedParent: CharacterParentRef | null = meta.parent
        ? {
          type: meta.parent.type,
          id: meta.parent.id,
          label: meta.parent.type === 'catalog'
            ? parseCharacterDisplay({ name: meta.parent.id, chinese: meta.parent.label }).displayName
            : (customParent?.name || cleanCharacterLabelText(meta.parent.label || meta.parent.id)),
        }
        : null;
      const resolvedBaseTag = meta.baseTag
        || (resolvedParent?.type === 'custom'
          ? (customParent?.basePrompt || '').trim()
          : resolvedParent?.id || '');
      const hydratedParts: CharacterCopyPart[] = meta.parts.map(part => ({ ...part }));

      const legacyExtra = meta.extraPrompt.trim();
      if (legacyExtra) {
        hydratedParts.push({
          id: nextPartId(),
          kind: 'custom',
          label: t('补充'),
          prompt: legacyExtra,
        });
      } else if (hydratedParts.length === 0 && (editingChain.basePrompt || '').trim()) {
        const stripped = resolvedParent && meta.includeParentPrompt && resolvedBaseTag
          ? stripLeadingBaseTag(editingChain.basePrompt, resolvedBaseTag)
          : editingChain.basePrompt.trim();
        if (stripped) {
          hydratedParts.push({
            id: nextPartId(),
            kind: 'custom',
            label: t('补充'),
            prompt: stripped,
          });
        }
      }

      const residualNeg = extractResidualNegative(editingChain.negativePrompt || '', hydratedParts);
      const desc = editingChain.description || '';
      setName(editingChain.name || '');
      setDescription(desc);
      setShowDescription(Boolean(desc.trim()));
      setActiveParent(resolvedParent);
      setParentPreviewImage(customParent?.previewImage);
      setBaseTag(resolvedBaseTag);
      setIncludeParentPrompt(meta.includeParentPrompt);
      setParts(hydratedParts);
      setExtraNegative(residualNeg);
      setShowNegative(Boolean(residualNeg));
      return;
    }

    if (parentContext) {
      setName('');
      setDescription('');
      setShowDescription(false);
      setActiveParent({
        type: parentContext.type,
        id: parentContext.id,
        label: parentContext.type === 'catalog'
          ? parseCharacterDisplay({ name: parentContext.id, chinese: parentContext.label }).displayName
          : cleanCharacterLabelText(parentContext.label),
      });
      setParentPreviewImage(parentContext.previewImage);
      setBaseTag((parentContext.basePrompt || (parentContext.type === 'catalog' ? parentContext.id : '')).trim());
      setIncludeParentPrompt(true);
      setParts([]);
      setExtraNegative('');
      setShowNegative(false);
      return;
    }

    setName('');
    setDescription('');
    setShowDescription(false);
    setActiveParent(null);
    setParentPreviewImage(undefined);
    setBaseTag('');
    setIncludeParentPrompt(true);
    setParts([]);
    setExtraNegative('');
    setShowNegative(false);
  }, [open, editingChain, parentContext, customById]);

  useEffect(() => {
    if (!focusPartIdRef.current) return;
    const id = focusPartIdRef.current;
    focusPartIdRef.current = null;
    const el = partTextareaRefs.current.get(id);
    if (el) el.focus();
  }, [parts, editingPartId]);

  const requestClose = useCallback(() => {
    if (pendingRef.current || saving) return false;
    onClose();
    return true;
  }, [onClose, saving]);

  useMobileHistoryLayer(open, requestClose, 'character-copy-editor');

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented || !isTopmostModal(dialogRef.current)) return;
      event.preventDefault();
      requestClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, dialogRef, requestClose]);

  // 仅从提示词库中选取角色相关的正面片段（外貌 + 服饰），兼容显式用途与目录继承用途
  const candidateFragments = useMemo(() => (
    chains
      .filter(item => (
        librarySectionOf(item) === 'items'
        && !isNegativeOnlyFragment(item)
        && Boolean((item.basePrompt || '').trim())
      ))
      .map(item => ({ item, purpose: inferCharacterPurpose(item, directories) }))
      .filter((entry): entry is { item: PromptChain; purpose: CharacterPurposeId } => entry.purpose !== null)
  ), [chains, directories]);

  const filteredEntries = useMemo(() => {
    const q = search.trim().toLocaleLowerCase();
    return candidateFragments.filter(({ item, purpose }) => {
      if (purposeFilter !== 'all' && purpose !== purposeFilter) return false;
      if (q) {
        const hay = `${item.name || ''}\n${item.basePrompt || ''}\n${item.description || ''}`.toLocaleLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [candidateFragments, purposeFilter, search]);

  const addedFragmentIds = useMemo(
    () => new Set(parts.map(part => part.fragmentId).filter((id): id is string => Boolean(id))),
    [parts],
  );

  const handlePickFragment = (item: PromptChain, purpose: CharacterPurposeId) => {
    if (addedFragmentIds.has(item.id)) {
      setParts(current => current.filter(part => part.fragmentId !== item.id));
      if (editingPartId && parts.some(part => part.id === editingPartId && part.fragmentId === item.id)) {
        setEditingPartId(null);
      }
      return;
    }
    const prompt = (item.basePrompt || '').trim();
    if (!prompt) return;
    const part: CharacterCopyPart = {
      id: nextPartId(),
      kind: 'fragment',
      fragmentId: item.id,
      purpose,
      label: item.name?.trim() || prompt.split(',')[0].slice(0, 24).trim() || t('片段'),
      prompt,
      ...(item.negativePrompt?.trim() ? { negativePrompt: item.negativePrompt.trim() } : {}),
    };
    setParts(current => [...current, part]);
    setError('');
  };

  const addManualPart = () => {
    const id = nextPartId();
    focusPartIdRef.current = id;
    setEditingPartId(id);
    setParts(current => [
      ...current,
      {
        id,
        kind: 'custom',
        label: t('补充'),
        prompt: '',
      },
    ]);
    setError('');
  };

  const updatePartPrompt = (id: string, prompt: string) => {
    setParts(current => current.map(part => (part.id === id ? { ...part, prompt } : part)));
  };

  const movePart = (index: number, delta: -1 | 1) => {
    const targetIndex = index + delta;
    if (targetIndex < 0 || targetIndex >= parts.length) return;
    setParts(current => {
      const next = [...current];
      const [moved] = next.splice(index, 1);
      next.splice(targetIndex, 0, moved);
      return next;
    });
  };

  const removePart = (id: string) => {
    setParts(current => current.filter(part => part.id !== id));
    if (editingPartId === id) setEditingPartId(null);
  };

  const handleDetachParent = () => {
    setActiveParent(null);
    setParentPreviewImage(undefined);
    setEditingBaseTag(false);
  };

  const compiled = useMemo(
    () => composeCharacterCopyPrompts({
      baseTag: activeParent ? baseTag : '',
      includeParentPrompt: activeParent ? includeParentPrompt : false,
      parts,
      extraNegative,
    }),
    [activeParent, baseTag, includeParentPrompt, parts, extraNegative],
  );

  const canSave = !saving && (Boolean(name.trim()) || Boolean(compiled.prompt.trim()));
  const isCopyMode = Boolean(activeParent);

  const dialogTitle = editingChain
    ? (isCopyMode ? '编辑副本' : '编辑角色')
    : (isCopyMode ? '新建副本' : '新建角色');

  const submitLabel = saving
    ? '保存中…'
    : (isCopyMode ? '保存副本' : '保存角色');

  const resolveDefaultName = (): string => {
    const trimmed = name.trim();
    if (trimmed) return trimmed;
    if (activeParent) {
      const parentName = activeParent.label || activeParent.id;
      const firstPart = parts.find(part => part.prompt.trim());
      return firstPart?.label ? `${parentName} · ${firstPart.label}` : `${parentName} · ${t('副本')}`;
    }
    const snippet = compiled.prompt.split(/[\r\n,，]/)[0]?.slice(0, 28).trim();
    return snippet || t('未命名角色');
  };

  const handleSave = async () => {
    if (pendingRef.current || !canSave) return;
    pendingRef.current = true;
    setSaving(true);
    setError('');
    try {
      const cleanedParts = parts.filter(part => part.prompt.trim());
      const payload = buildCharacterCopyChainData({
        name: resolveDefaultName(),
        description,
        parent: activeParent,
        baseTag: activeParent ? baseTag : '',
        includeParentPrompt: activeParent ? includeParentPrompt : false,
        parts: cleanedParts,
        extraPrompt: '',
        extraNegative,
        existing: editingChain || undefined,
      });
      await onSave(payload, editingChain?.id);
      if (aliveRef.current) onClose();
    } catch (cause) {
      const message = cause instanceof Error && cause.message ? cause.message : t('保存失败，请稍后重试');
      if (aliveRef.current) setError(message);
      notify(message, 'error');
    } finally {
      pendingRef.current = false;
      if (aliveRef.current) setSaving(false);
    }
  };

  if (!open) return null;

  return (
    <ImagePreviewPortal>
      <div
        className="ui-backdrop-enter fixed inset-0 z-[1350] flex items-end justify-center bg-black/55 p-0 backdrop-blur-sm sm:items-center sm:p-5"
        onMouseDown={event => {
          if (event.target === event.currentTarget) requestClose();
        }}
      >
        <div
          ref={dialogRef}
          role="dialog"
          aria-modal="true"
          aria-label={t(dialogTitle)}
          className="content-library appearance-panel ui-modal-enter flex max-h-[90dvh] w-full max-w-4xl flex-col overflow-hidden rounded-t-2xl border border-gray-200 bg-white shadow-2xl dark:border-gray-800 dark:bg-gray-900 sm:rounded-2xl"
        >
          {/* 顶栏 */}
          <header className="flex shrink-0 items-center gap-2.5 border-b border-gray-200 px-4 py-3 dark:border-gray-800 sm:px-5">
            {isCopyMode ? (
              <Layers className="h-4.5 w-4.5 shrink-0 text-indigo-500" aria-hidden="true" />
            ) : (
              <UserRound className="h-4.5 w-4.5 shrink-0 text-indigo-500" aria-hidden="true" />
            )}
            <h2 className="min-w-0 flex-1 truncate font-bold text-gray-900 dark:text-white">
              {t(dialogTitle)}
            </h2>
            <CloseButton disabled={saving} onClick={() => requestClose()} />
          </header>

          {/* 内容区 */}
          <div className="flex min-h-0 flex-1 flex-col overflow-y-auto lg:overflow-hidden">
            {/* 名称与母角色紧凑栏 */}
            <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-gray-200/80 px-4 py-3 dark:border-gray-800/80 sm:px-5">
              <input
                type="text"
                autoFocus={!editingChain}
                value={name}
                maxLength={120}
                disabled={saving}
                aria-label={t(isCopyMode ? '副本名称' : '角色名称')}
                placeholder={t(isCopyMode ? '副本名称' : '角色名称')}
                onChange={event => setName(event.target.value)}
                className={`${TOOLBAR_FIELD_CLASS} !mt-0 min-w-[12rem] flex-1`}
              />

              {activeParent && (
                <div className="flex max-w-full shrink-0 items-center gap-2 rounded-xl border border-indigo-200/80 bg-indigo-50/55 px-2.5 py-1.5 dark:border-indigo-900/70 dark:bg-indigo-950/30">
                  {parentPreviewImage ? (
                    <SmartImage
                      src={parentPreviewImage}
                      alt={activeParent.label || activeParent.id}
                      className="h-5 w-5 shrink-0 rounded object-cover"
                    />
                  ) : (
                    <UserRound className="h-3.5 w-3.5 shrink-0 text-indigo-500" aria-hidden="true" />
                  )}
                  <span className="max-w-[9rem] truncate text-xs font-semibold text-indigo-900 dark:text-indigo-100">
                    {activeParent.label || activeParent.id}
                  </span>
                  <button
                    type="button"
                    disabled={saving}
                    title={t('解除归属')}
                    aria-label={t('解除归属')}
                    onClick={handleDetachParent}
                    className="inline-flex h-5 w-5 items-center justify-center rounded text-gray-400 transition-colors hover:bg-white/80 hover:text-gray-700 disabled:opacity-40 dark:hover:bg-gray-900/70 dark:hover:text-gray-200"
                  >
                    <Link2Off className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              )}
            </div>

            {/* 左右双栏：左选外貌/服饰，右看积木与成品 */}
            <div className="grid min-h-0 flex-1 grid-cols-1 divide-y divide-gray-200/80 dark:divide-gray-800/80 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:divide-x lg:divide-y-0">
              {/* 左栏：外貌与服饰素材 */}
              <section className="flex min-h-0 flex-col p-4 lg:overflow-hidden sm:p-5">
                <div className="shrink-0 space-y-2.5">
                  <div className="flex items-center gap-2">
                    <div className="relative min-w-0 flex-1">
                      <Search
                        aria-hidden="true"
                        className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-gray-400"
                      />
                      <input
                        type="search"
                        value={search}
                        disabled={saving}
                        aria-label={t('搜索外貌或服饰')}
                        placeholder={t('搜索外貌或服饰')}
                        onChange={event => setSearch(event.target.value)}
                        className={`${TOOLBAR_FIELD_CLASS} !mt-0 !h-8 !py-1 !pl-8 !pr-7 text-xs`}
                      />
                      {search && (
                        <button
                          type="button"
                          aria-label={t('清空搜索')}
                          onClick={() => setSearch('')}
                          className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-gray-400 hover:text-gray-700 dark:hover:text-gray-200"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>

                    <div
                      role="group"
                      aria-label={t('用途筛选')}
                      className="inline-flex shrink-0 items-center rounded-lg border border-gray-200/80 bg-gray-100/80 p-0.5 dark:border-gray-700 dark:bg-gray-950/60"
                    >
                      {([
                        ['all', '全部'],
                        ...CHARACTER_PURPOSE_IDS.map(id => [id, PURPOSE_SHORT_LABEL[id]] as const),
                      ] as const).map(([key, label]) => {
                        const active = purposeFilter === key;
                        return (
                          <button
                            key={key}
                            type="button"
                            disabled={saving}
                            aria-pressed={active}
                            onClick={() => setPurposeFilter(key)}
                            className={`mobile-touch rounded-md px-2.5 py-1 text-xs transition-colors ${
                              active
                                ? 'bg-white font-semibold text-indigo-600 shadow-xs dark:bg-gray-800 dark:text-indigo-300'
                                : 'font-medium text-gray-500 hover:text-gray-800 dark:text-gray-400 dark:hover:text-gray-200'
                            }`}
                          >
                            {t(label)}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                <div className="mt-3 max-h-64 min-h-0 flex-1 space-y-1.5 overflow-y-auto pr-0.5 lg:max-h-none">
                  {filteredEntries.length > 0 ? (
                    filteredEntries.map(({ item, purpose }) => {
                      const added = addedFragmentIds.has(item.id);
                      const previewText = (item.basePrompt || '').trim();
                      return (
                        <button
                          key={item.id}
                          type="button"
                          disabled={saving}
                          aria-pressed={added}
                          onClick={() => handlePickFragment(item, purpose)}
                          className={`mobile-touch flex w-full items-center gap-2.5 rounded-xl border px-3 py-2 text-left transition-colors ${
                            added
                              ? 'border-indigo-400/80 bg-indigo-50/70 dark:border-indigo-500/60 dark:bg-indigo-950/35'
                              : 'border-gray-200/80 bg-white/70 hover:border-gray-300 hover:bg-gray-50/70 dark:border-gray-800 dark:bg-gray-900/50 dark:hover:border-gray-700 dark:hover:bg-gray-800/40'
                          }`}
                        >
                          <span
                            aria-hidden="true"
                            className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-colors ${
                              added
                                ? 'border-indigo-600 bg-indigo-600 text-white'
                                : 'border-gray-300 text-gray-400 dark:border-gray-600'
                            }`}
                          >
                            {added ? <Check className="h-3 w-3" /> : <Plus className="h-3 w-3" />}
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              {purposeFilter === 'all' && (
                                <span
                                  aria-hidden="true"
                                  className={`h-1.5 w-1.5 shrink-0 rounded-full ${PURPOSE_DOT_CLASS[purpose]}`}
                                />
                              )}
                              <span className="truncate text-xs font-semibold text-gray-800 dark:text-gray-100">
                                {item.name || t('未命名')}
                              </span>
                            </div>
                            <p className="mt-0.5 truncate font-mono text-micro text-gray-500 dark:text-gray-400">
                              {previewText}
                            </p>
                          </div>
                        </button>
                      );
                    })
                  ) : (
                    <div className="flex h-36 items-center justify-center rounded-xl border border-dashed border-gray-200 text-xs text-gray-400 dark:border-gray-800 dark:text-gray-500">
                      {t(candidateFragments.length ? '没有匹配的片段' : '暂无外貌或服饰片段')}
                    </div>
                  )}
                </div>
              </section>

              {/* 右栏：已选积木与最终提示词 */}
              <section className="flex min-h-0 flex-col p-4 lg:overflow-y-auto sm:p-5">
                <div className="flex shrink-0 items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-gray-600 dark:text-gray-300">
                    {t('已选')} · {parts.length + (activeParent && includeParentPrompt && baseTag.trim() ? 1 : 0)}
                  </span>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={addManualPart}
                    className="mobile-touch inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-indigo-600 transition-colors hover:bg-indigo-50 disabled:opacity-40 dark:text-indigo-300 dark:hover:bg-indigo-950/40"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{t('补充')}</span>
                  </button>
                </div>

                <div className="mt-2.5 flex min-h-0 flex-1 flex-col gap-2">
                  {/* 母角色基底行（默认收起成紧凑条，点编辑可改） */}
                  {activeParent && (
                    <div className={`rounded-xl border px-3 py-2 transition-colors ${
                      includeParentPrompt
                        ? 'border-indigo-200/80 bg-indigo-50/45 dark:border-indigo-900/60 dark:bg-indigo-950/25'
                        : 'border-dashed border-gray-200 bg-transparent opacity-65 dark:border-gray-800'
                    }`}>
                      <div className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={includeParentPrompt}
                          disabled={saving}
                          aria-label={t('附带母角色基础词')}
                          onChange={event => setIncludeParentPrompt(event.target.checked)}
                          className="h-3.5 w-3.5 shrink-0 accent-indigo-600"
                        />
                        <span className="min-w-0 flex-1 truncate font-mono text-xs text-gray-700 dark:text-gray-200">
                          {baseTag.trim() || activeParent.label || activeParent.id}
                        </span>
                        {includeParentPrompt && (
                          <button
                            type="button"
                            disabled={saving}
                            aria-label={t('编辑基底词')}
                            title={t('编辑')}
                            onClick={() => setEditingBaseTag(v => !v)}
                            className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded text-gray-400 hover:bg-white/80 hover:text-gray-700 dark:hover:bg-gray-900 dark:hover:text-gray-200"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                      {includeParentPrompt && editingBaseTag && (
                        <input
                          type="text"
                          autoFocus
                          value={baseTag}
                          disabled={saving}
                          aria-label={t('母角色基底')}
                          onChange={event => setBaseTag(event.target.value)}
                          className="mt-2 w-full rounded-lg border border-indigo-200/80 bg-white/85 px-2.5 py-1.5 font-mono text-xs text-gray-800 outline-none focus:border-indigo-400 dark:border-indigo-900/60 dark:bg-gray-950/70 dark:text-gray-100"
                        />
                      )}
                    </div>
                  )}

                  {/* 已选成分紧凑列表（点编辑才展开输入框，避免信息重复堆砌） */}
                  {parts.length > 0 && (
                    <div className="space-y-1.5">
                      {parts.map((part, index) => {
                        const dotClass = part.purpose ? PURPOSE_DOT_CLASS[part.purpose] : 'bg-gray-400';
                        const isEditing = editingPartId === part.id || !part.prompt.trim();
                        return (
                          <div
                            key={part.id}
                            className="rounded-xl border border-gray-200/80 bg-gray-50/55 px-3 py-2 dark:border-gray-800 dark:bg-gray-900/45"
                          >
                            <div className="flex items-center gap-2">
                              <span aria-hidden="true" className={`h-1.5 w-1.5 shrink-0 rounded-full ${dotClass}`} />
                              <div className="min-w-0 flex-1">
                                <div className="truncate text-xs font-medium text-gray-800 dark:text-gray-100">
                                  {part.label || t('补充')}
                                </div>
                                {!isEditing && (
                                  <p className="mt-0.5 truncate font-mono text-micro text-gray-500 dark:text-gray-400">
                                    {part.prompt}
                                  </p>
                                )}
                              </div>
                              <div className="flex shrink-0 items-center gap-0.5">
                                <button
                                  type="button"
                                  disabled={saving}
                                  aria-label={t('编辑此段')}
                                  title={t('编辑')}
                                  onClick={() => setEditingPartId(current => (current === part.id ? null : part.id))}
                                  className={`inline-flex h-6 w-6 items-center justify-center rounded transition-colors ${
                                    isEditing
                                      ? 'bg-indigo-100 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-300'
                                      : 'text-gray-400 hover:bg-gray-200/70 hover:text-gray-700 dark:hover:bg-gray-800 dark:hover:text-gray-200'
                                  }`}
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  disabled={saving || index === 0}
                                  aria-label={t('上移')}
                                  title={t('上移')}
                                  onClick={() => movePart(index, -1)}
                                  className="inline-flex h-6 w-6 items-center justify-center rounded text-gray-400 hover:bg-gray-200/70 hover:text-gray-700 disabled:opacity-30 dark:hover:bg-gray-800 dark:hover:text-gray-200"
                                >
                                  <ArrowUp className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  disabled={saving || index === parts.length - 1}
                                  aria-label={t('下移')}
                                  title={t('下移')}
                                  onClick={() => movePart(index, 1)}
                                  className="inline-flex h-6 w-6 items-center justify-center rounded text-gray-400 hover:bg-gray-200/70 hover:text-gray-700 disabled:opacity-30 dark:hover:bg-gray-800 dark:hover:text-gray-200"
                                >
                                  <ArrowDown className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  disabled={saving}
                                  aria-label={t('移除此段')}
                                  title={t('移除')}
                                  onClick={() => removePart(part.id)}
                                  className="inline-flex h-6 w-6 items-center justify-center rounded text-gray-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-30 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </div>
                            {isEditing && (
                              <textarea
                                ref={el => {
                                  if (el) partTextareaRefs.current.set(part.id, el);
                                  else partTextareaRefs.current.delete(part.id);
                                }}
                                rows={2}
                                value={part.prompt}
                                disabled={saving}
                                aria-label={t('成分提示词')}
                                placeholder={t('输入提示词…')}
                                onChange={event => updatePartPrompt(part.id, event.target.value)}
                                className="mt-2 w-full resize-none rounded-lg border border-gray-200/80 bg-white px-2.5 py-1.5 font-mono text-xs leading-relaxed text-gray-800 outline-none focus:border-indigo-400 dark:border-gray-700 dark:bg-gray-950 dark:text-gray-100"
                              />
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* 最终提示词实时预览 */}
                  {compiled.prompt && (
                    <div
                      data-character-copy-preview="true"
                      className="max-h-28 overflow-y-auto whitespace-pre-wrap break-words rounded-xl border border-gray-200/80 bg-gray-50/70 px-3 py-2 font-mono text-xs leading-relaxed text-gray-700 dark:border-gray-800 dark:bg-gray-950/60 dark:text-gray-200"
                    >
                      {compiled.prompt}
                    </div>
                  )}

                  {/* 可折叠附加字段（负面提示词 / 备注） */}
                  {showNegative && (
                    <div className="pt-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-gray-500 dark:text-gray-400">
                          {t('负面提示词')}
                        </span>
                        <div className="flex items-center gap-1">
                          <div ref={negativeClearSlotRef} className="flex items-center gap-1" />
                          {!extraNegative.trim() && (
                            <button
                              type="button"
                              aria-label={t('收起负面提示词')}
                              onClick={() => setShowNegative(false)}
                              className="inline-flex h-6 w-6 items-center justify-center rounded text-gray-400 hover:bg-gray-100 hover:text-gray-700 dark:hover:bg-gray-800 dark:hover:text-gray-200"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                      <TagAutocompleteTextarea
                        value={extraNegative}
                        onValueChange={setExtraNegative}
                        clearActionSlotRef={negativeClearSlotRef}
                        tagAssistEnabled={tagAssistEnabled}
                        showTranslations={false}
                        collapsibleTranslations
                        libraryEnabled={false}
                        promptLibraryActions={false}
                        compactToolbar
                        weightControlsOnSelect
                        hideUntranslatedPlaceholder
                        autoHeightMax="100px"
                        disabled={saving}
                        aria-label={t('负面提示词')}
                        placeholder={t('输入负面提示词…')}
                        containerClassName="mt-1"
                        className="min-h-14 w-full rounded-xl border border-gray-200 bg-transparent px-3 py-2 font-mono text-xs outline-none focus:border-indigo-400 dark:border-gray-700"
                      />
                    </div>
                  )}

                  {showDescription && (
                    <div className="flex items-center gap-1.5 pt-1">
                      <input
                        type="text"
                        value={description}
                        maxLength={300}
                        disabled={saving}
                        aria-label={t('备注')}
                        placeholder={t('备注')}
                        onChange={event => setDescription(event.target.value)}
                        className={`${TOOLBAR_FIELD_CLASS} !mt-0 !h-8 !py-1 flex-1 text-xs`}
                      />
                      {!description.trim() && (
                        <button
                          type="button"
                          aria-label={t('收起备注')}
                          onClick={() => setShowDescription(false)}
                          className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded text-gray-400 hover:bg-gray-100 hover:text-gray-700 dark:hover:bg-gray-800 dark:hover:text-gray-200"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  )}

                  {(!showNegative || !showDescription) && (
                    <div className="flex flex-wrap items-center gap-2 pt-0.5">
                      {!showNegative && (
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => setShowNegative(true)}
                          className="mobile-touch inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-700 disabled:opacity-40 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-gray-200"
                        >
                          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{t('负面提示词')}</span>
                        </button>
                      )}
                      {!showDescription && (
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => setShowDescription(true)}
                          className="mobile-touch inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-700 disabled:opacity-40 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-gray-200"
                        >
                          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{t('备注')}</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </section>
            </div>
          </div>

          {/* 底栏 */}
          <footer className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-gray-200 px-4 py-3 dark:border-gray-800 sm:px-5">
            {error && (
              <p role="alert" className="mr-auto text-xs text-red-600 dark:text-red-400">
                {error}
              </p>
            )}
            <ToolbarButton disabled={saving} onClick={() => requestClose()} className="mobile-touch">
              <span>{t('取消')}</span>
            </ToolbarButton>
            <ToolbarButton
              tone="save"
              disabled={!canSave}
              onClick={() => { void handleSave(); }}
              className="mobile-touch"
            >
              {saving ? <LoaderCircle className="h-4 w-4 animate-spin" /> : null}
              <span>{t(submitLabel)}</span>
            </ToolbarButton>
          </footer>
        </div>
      </div>
    </ImagePreviewPortal>
  );
};

export default CharacterCopyEditorDialog;
