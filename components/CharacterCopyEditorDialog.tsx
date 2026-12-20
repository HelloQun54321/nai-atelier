import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Layers,
  Link2Off,
  LoaderCircle,
  Plus,
  Search,
  Sparkles,
  Trash2,
  UserRound,
  X,
} from 'lucide-react';
import type { PromptChain } from '../types';
import {
  buildCharacterCopyChainData,
  composeCharacterCopyPrompts,
  getCharacterCopyMeta,
  getCharacterParentRef,
  indexCharacterCopies,
  type CharacterCopyPart,
  type CharacterParentRef,
} from '../services/characterCopies';
import { t, useLanguage } from '../services/i18n';
import {
  fragmentKindOf,
  getPromptCombinationInfo,
  librarySectionOf,
} from '../services/promptLibraryEntries';
import {
  getEntryPurposes,
  PROMPT_PURPOSE_IDS,
  promptPurposeLabel,
  type PromptPurposeId,
} from '../services/promptPurposes.mjs';
import { CloseButton, ToolbarButton } from './DesignSystem';
import { ImagePreviewPortal } from './ImagePreviewPortal';
import { useMobileHistoryLayer } from './MobileUI';
import { SmartImage } from './SmartImage';
import { TagAutocompleteTextarea } from './TagAutocompleteTextarea';
import { TOOLBAR_FIELD_CLASS } from './ToolbarPopover';
import { isTopmostModal, useModalA11y } from './useModalA11y';

const PURPOSE_DOT_CLASS: Record<PromptPurposeId, string> = {
  appearance: 'bg-sky-500',
  clothing: 'bg-violet-500',
  pose: 'bg-emerald-500',
  interaction: 'bg-pink-500',
  place: 'bg-teal-500',
  atmosphere: 'bg-amber-500',
  camera: 'bg-indigo-500',
};

const PURPOSE_SHORT_LABEL: Record<PromptPurposeId, string> = {
  appearance: '外貌',
  clothing: '服饰',
  pose: '动作',
  interaction: '互动',
  place: '场景',
  atmosphere: '氛围',
  camera: '镜头',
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

const inferLibraryPurposes = (chain: PromptChain): PromptPurposeId[] => {
  const explicit = getEntryPurposes(chain);
  if (explicit.length > 0) return explicit;
  const kind = fragmentKindOf(chain);
  if (kind && kind in LEGACY_KIND_TO_PURPOSE) return [LEGACY_KIND_TO_PURPOSE[kind]];
  return [];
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
  const segments = trimmed.split(',').map(seg => seg.trim()).filter(Boolean);
  // 若整段与某个成分负词完全一致则直接剔除；否则保留未覆盖片段
  if (covered.has(trimmed.toLocaleLowerCase())) return '';
  const coveredTokens = new Set<string>();
  for (const item of covered) {
    item.split(',').map(seg => seg.trim()).filter(Boolean).forEach(seg => coveredTokens.add(seg));
  }
  const remaining = segments.filter(seg => !coveredTokens.has(seg.toLocaleLowerCase()));
  return remaining.join(', ');
};

export interface CharacterCopyParentContext {
  type: 'catalog' | 'custom';
  id: string; // catalog tagName or custom chain id
  label: string;
  basePrompt: string; // catalog tagName or custom character basePrompt
  previewImage?: string;
}

export interface CharacterCopyEditorDialogProps {
  open: boolean;
  /** All chains (used to list prompt library fragments & combinations, and custom parent candidates) */
  chains: PromptChain[];
  /** If editing an existing custom character or copy */
  editingChain?: PromptChain | null;
  /** Pre-bound parent when creating a copy from a Danbooru character or OC */
  parentContext?: CharacterCopyParentContext | null;
  tagAssistEnabled?: boolean;
  onClose: () => void;
  /** Returns created/updated chain id so parent page can immediately open its detail panel */
  onSave: (data: Partial<PromptChain>, editingId?: string) => Promise<string | void>;
  notify: (message: string, type?: 'success' | 'error') => void;
}

type LibraryScope = 'fragment' | 'combination';

/** 创建/编辑自定义角色（OC）与角色副本（Danbooru 角色或 OC 子副本）的统一弹窗。 */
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
  const dialogRef = useModalA11y<HTMLDivElement>(open, {
    initialFocus: editingChain ? 'container' : 'first',
  });

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [activeParent, setActiveParent] = useState<CharacterParentRef | null>(null);
  const [parentPreviewImage, setParentPreviewImage] = useState<string | undefined>(undefined);
  const [baseTag, setBaseTag] = useState('');
  const [includeParentPrompt, setIncludeParentPrompt] = useState(true);
  const [parts, setParts] = useState<CharacterCopyPart[]>([]);
  const [extraNegative, setExtraNegative] = useState('');
  const [showNegative, setShowNegative] = useState(false);

  // 左侧提示词库筛选
  const [scope, setScope] = useState<LibraryScope>('fragment');
  const [search, setSearch] = useState('');
  const [purposeFilter, setPurposeFilter] = useState<PromptPurposeId | 'all'>('all');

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

  // 可选母角色（仅列根自定义 OC，排除编辑中的角色及其子嗣避免成环）
  const parentCandidates = useMemo(() => {
    const { rootCustomCharacters } = indexCharacterCopies(chains);
    if (!editingChain?.id) return rootCustomCharacters;
    const isDescendantOrSelf = (candidateId: string): boolean => {
      const visited = new Set<string>();
      let cursor: string | undefined = candidateId;
      while (cursor) {
        if (cursor === editingChain.id) return true;
        if (visited.has(cursor)) return false;
        visited.add(cursor);
        const node = customById.get(cursor);
        if (!node) return false;
        const ref = getCharacterParentRef(node);
        cursor = ref?.type === 'custom' ? ref.id : undefined;
      }
      return false;
    };
    return rootCustomCharacters.filter(item => !isDescendantOrSelf(item.id));
  }, [chains, customById, editingChain?.id]);

  // 打开时根据模式初始化草稿
  useEffect(() => {
    if (!open) return;
    setError('');
    setSearch('');
    setScope('fragment');
    setPurposeFilter('all');
    setSaving(false);
    focusPartIdRef.current = null;

    if (editingChain) {
      const meta = getCharacterCopyMeta(editingChain);
      const customParent = meta.parent?.type === 'custom' ? customById.get(meta.parent.id) : undefined;
      const resolvedParent: CharacterParentRef | null = meta.parent
        ? {
          type: meta.parent.type,
          id: meta.parent.id,
          label: meta.parent.label || customParent?.name || meta.parent.id,
        }
        : null;
      const resolvedBaseTag = meta.baseTag
        || (resolvedParent?.type === 'custom'
          ? (customParent?.basePrompt || '').trim()
          : resolvedParent?.id || '');
      const hydratedParts: CharacterCopyPart[] = meta.parts.map(part => ({ ...part }));

      // 兼容旧版自定义角色或带 extraPrompt 的条目，把散落正文放入可编辑成分列表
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
      setName(editingChain.name || '');
      setDescription(editingChain.description || '');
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
      setActiveParent({
        type: parentContext.type,
        id: parentContext.id,
        label: parentContext.label,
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
  }, [parts]);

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

  // 提示词库候选：片段与组合
  const fragmentEntries = useMemo(
    () => chains.filter(item => (
      librarySectionOf(item) === 'items'
      && !isNegativeOnlyFragment(item)
      && Boolean((item.basePrompt || '').trim())
    )),
    [chains],
  );

  const combinationEntries = useMemo(
    () => chains.filter(item => librarySectionOf(item) === 'saved'),
    [chains],
  );

  const combinationInfoMap = useMemo(() => {
    const map = new Map<string, ReturnType<typeof getPromptCombinationInfo>>();
    for (const item of combinationEntries) {
      map.set(item.id, getPromptCombinationInfo(item));
    }
    return map;
  }, [combinationEntries]);

  const filteredEntries = useMemo(() => {
    const q = search.trim().toLocaleLowerCase();
    const list = scope === 'fragment' ? fragmentEntries : combinationEntries;
    return list.filter(item => {
      if (scope === 'fragment') {
        if (purposeFilter !== 'all') {
          const purposes = inferLibraryPurposes(item);
          if (!purposes.includes(purposeFilter)) return false;
        }
        if (q) {
          const hay = `${item.name || ''}\n${item.basePrompt || ''}\n${item.description || ''}`.toLocaleLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      }

      const info = combinationInfoMap.get(item.id);
      if (!info || (!info.fullPrompt.trim() && info.parts.length === 0)) return false;
      if (purposeFilter !== 'all') {
        const hasPurpose = info.parts.some(part => part.purposeId === purposeFilter);
        if (!hasPurpose) return false;
      }
      if (q) {
        const hay = `${item.name || ''}\n${info.fullPrompt}\n${(item.tags || []).join(' ')}`.toLocaleLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [scope, fragmentEntries, combinationEntries, combinationInfoMap, purposeFilter, search]);

  const addedFragmentIds = useMemo(
    () => new Set(parts.map(part => part.fragmentId).filter((id): id is string => Boolean(id))),
    [parts],
  );

  const addedPartSignatures = useMemo(
    () => new Set(parts.map(part => `${part.fragmentId || ''}|${part.prompt.trim().toLocaleLowerCase()}`)),
    [parts],
  );

  const getPartSignature = (fragmentId: string | undefined, prompt: string) => (
    `${fragmentId || ''}|${prompt.trim().toLocaleLowerCase()}`
  );

  const isEntryAdded = (item: PromptChain): boolean => {
    if (scope === 'fragment') return addedFragmentIds.has(item.id);
    const info = combinationInfoMap.get(item.id);
    if (!info) return false;
    const validParts = info.parts.filter(part => part.text.trim());
    if (validParts.length > 0) {
      return validParts.every(part => addedPartSignatures.has(getPartSignature(part.entryId || item.id, part.text)));
    }
    return addedFragmentIds.has(item.id);
  };

  const handlePickFragment = (item: PromptChain) => {
    if (addedFragmentIds.has(item.id)) {
      setParts(current => current.filter(part => part.fragmentId !== item.id));
      return;
    }
    const prompt = (item.basePrompt || '').trim();
    if (!prompt) return;
    const purposes = inferLibraryPurposes(item);
    const part: CharacterCopyPart = {
      id: nextPartId(),
      kind: 'fragment',
      fragmentId: item.id,
      ...(purposes[0] ? { purpose: purposes[0] } : {}),
      label: item.name?.trim() || prompt.split(',')[0].slice(0, 24).trim() || t('片段'),
      prompt,
      ...(item.negativePrompt?.trim() ? { negativePrompt: item.negativePrompt.trim() } : {}),
    };
    setParts(current => [...current, part]);
    setError('');
  };

  const handlePickCombination = (item: PromptChain) => {
    const info = combinationInfoMap.get(item.id);
    if (!info) return;
    const validParts = info.parts.filter(part => part.text.trim());
    if (validParts.length === 0) {
      const prompt = info.fullPrompt.trim();
      if (!prompt) return;
      if (addedFragmentIds.has(item.id)) {
        setParts(current => current.filter(part => part.fragmentId !== item.id));
        return;
      }
      setParts(current => [
        ...current,
        {
          id: nextPartId(),
          kind: 'fragment',
          fragmentId: item.id,
          label: item.name?.trim() || t('组合'),
          prompt,
          ...(info.fullNegative.trim() ? { negativePrompt: info.fullNegative.trim() } : {}),
        },
      ]);
      setError('');
      return;
    }

    const comboSigs = new Set<string>();
    const existingSigs = new Set(parts.map(part => getPartSignature(part.fragmentId, part.prompt)));
    const incoming: CharacterCopyPart[] = [];
    for (const raw of validParts) {
      const text = raw.text.trim();
      const fid = raw.entryId || item.id;
      const sig = getPartSignature(fid, text);
      comboSigs.add(sig);
      if (existingSigs.has(sig)) continue;
      existingSigs.add(sig);
      incoming.push({
        id: nextPartId(),
        kind: raw.entryId ? 'fragment' : 'custom',
        fragmentId: fid,
        ...(raw.purposeId ? { purpose: raw.purposeId } : {}),
        label: raw.entryName?.trim() || raw.label || item.name?.trim() || t('组合片段'),
        prompt: text,
        ...(raw.negative?.trim() ? { negativePrompt: raw.negative.trim() } : {}),
      });
    }
    if (!incoming.length) {
      // 组合所有成分均已加入时，再次点击按完整签名移除对应成分
      setParts(current => current.filter(part => !comboSigs.has(getPartSignature(part.fragmentId, part.prompt))));
      return;
    }
    setParts(current => [...current, ...incoming]);
    setError('');
  };

  const addManualPart = () => {
    const id = nextPartId();
    focusPartIdRef.current = id;
    setParts(current => [
      ...current,
      {
        id,
        kind: 'custom',
        label: t('手动补充'),
        prompt: '',
      },
    ]);
    setError('');
  };

  const updatePartPrompt = (id: string, prompt: string) => {
    setParts(current => current.map(part => (part.id === id ? { ...part, prompt } : part)));
  };

  const updatePartPurpose = (id: string, value: string) => {
    setParts(current => current.map(part => {
      if (part.id !== id) return part;
      if (!value) {
        const rest = { ...part };
        delete rest.purpose;
        return rest;
      }
      return { ...part, purpose: value as PromptPurposeId };
    }));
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
  };

  const handleBindParentCandidate = (candidateId: string) => {
    if (!candidateId) {
      setActiveParent(null);
      setParentPreviewImage(undefined);
      setBaseTag('');
      return;
    }
    const candidate = customById.get(candidateId);
    if (!candidate) return;
    setActiveParent({
      type: 'custom',
      id: candidate.id,
      label: candidate.name,
    });
    setParentPreviewImage(candidate.previewImage);
    setBaseTag((candidate.basePrompt || '').trim());
    setIncludeParentPrompt(true);
  };

  const handleDetachParent = () => {
    // 解除归属后，若用户原本附带了母角色基底词，默认保留到当前草稿或清掉父引用由用户掌控
    setActiveParent(null);
    setParentPreviewImage(undefined);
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
          className="content-library appearance-panel ui-modal-enter flex max-h-[92dvh] w-full max-w-5xl flex-col overflow-hidden rounded-t-2xl border border-gray-200 bg-white shadow-2xl dark:border-gray-800 dark:bg-gray-900 sm:rounded-2xl"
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
            {/* 顶部基础信息与母角色归属条 */}
            <div className="shrink-0 space-y-2.5 border-b border-gray-200/80 px-4 py-3 dark:border-gray-800/80 sm:px-5">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
                <input
                  type="text"
                  autoFocus={!editingChain}
                  value={name}
                  maxLength={120}
                  disabled={saving}
                  aria-label={t(isCopyMode ? '副本名称' : '角色名称')}
                  placeholder={t(isCopyMode ? '副本名称，如：礼服版' : '角色名称')}
                  onChange={event => setName(event.target.value)}
                  className={TOOLBAR_FIELD_CLASS}
                />
                <input
                  type="text"
                  value={description}
                  maxLength={300}
                  disabled={saving}
                  aria-label={t('备注')}
                  placeholder={t('备注（可选）')}
                  onChange={event => setDescription(event.target.value)}
                  className={TOOLBAR_FIELD_CLASS}
                />
              </div>

              {activeParent ? (
                <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-indigo-200/80 bg-indigo-50/55 px-3 py-2 dark:border-indigo-900/70 dark:bg-indigo-950/30">
                  <div className="flex min-w-0 flex-1 items-center gap-2">
                    {parentPreviewImage ? (
                      <SmartImage
                        src={parentPreviewImage}
                        alt={activeParent.label || activeParent.id}
                        className="h-7 w-7 shrink-0 rounded-md border border-indigo-200/70 object-cover dark:border-indigo-800/70"
                      />
                    ) : (
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-indigo-100 text-indigo-600 dark:bg-indigo-900/60 dark:text-indigo-300">
                        <UserRound className="h-3.5 w-3.5" aria-hidden="true" />
                      </span>
                    )}
                    <span className="shrink-0 text-xs font-medium text-indigo-700/80 dark:text-indigo-300/80">
                      {t('母角色')}
                    </span>
                    <span className="min-w-0 truncate text-xs font-semibold text-indigo-900 dark:text-indigo-100">
                      {activeParent.label || activeParent.id}
                    </span>
                  </div>

                  <label className="flex shrink-0 cursor-pointer items-center gap-1.5 text-xs text-gray-700 dark:text-gray-200">
                    <input
                      type="checkbox"
                      checked={includeParentPrompt}
                      disabled={saving}
                      onChange={event => setIncludeParentPrompt(event.target.checked)}
                      className="h-3.5 w-3.5 accent-indigo-600"
                    />
                    <span>{t('附带母角色基础词')}</span>
                  </label>

                  <button
                    type="button"
                    disabled={saving}
                    onClick={handleDetachParent}
                    className="mobile-touch inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-gray-500 transition-colors hover:bg-white/80 hover:text-gray-800 disabled:opacity-40 dark:text-gray-400 dark:hover:bg-gray-900/70 dark:hover:text-gray-100"
                  >
                    <Link2Off className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{t('解除归属')}</span>
                  </button>
                </div>
              ) : parentCandidates.length > 0 ? (
                <div className="flex items-center gap-2">
                  <span className="shrink-0 text-xs text-gray-500 dark:text-gray-400">{t('归属到母角色')}</span>
                  <select
                    value=""
                    disabled={saving}
                    aria-label={t('归属到母角色')}
                    onChange={event => handleBindParentCandidate(event.target.value)}
                    className="h-8 min-w-0 max-w-xs rounded-lg border border-gray-200 bg-white px-2.5 text-xs text-gray-700 outline-none focus:border-indigo-400 dark:border-gray-700 dark:bg-gray-950 dark:text-gray-200"
                  >
                    <option value="">{t('独立角色')}</option>
                    {parentCandidates.map(candidate => (
                      <option key={candidate.id} value={candidate.id}>
                        {candidate.name}
                      </option>
                    ))}
                  </select>
                </div>
              ) : null}
            </div>

            {/* 双栏工作台 */}
            <div className="grid min-h-0 flex-1 grid-cols-1 divide-y divide-gray-200/80 dark:divide-gray-800/80 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:divide-x lg:divide-y-0">
              {/* 左栏：从提示词库选用 */}
              <section className="flex min-h-0 flex-col p-4 lg:overflow-hidden sm:p-5">
                <div className="shrink-0 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs font-semibold text-gray-600 dark:text-gray-300">
                      {t('从提示词库选用')}
                    </h3>
                    <div
                      role="tablist"
                      aria-label={t('提示词类型')}
                      className="inline-grid grid-cols-2 gap-0.5 rounded-lg border border-gray-200/80 bg-gray-100/80 p-0.5 dark:border-gray-700 dark:bg-gray-950/60"
                    >
                      {([
                        ['fragment', '片段'],
                        ['combination', '组合'],
                      ] as const).map(([key, label]) => (
                        <button
                          key={key}
                          type="button"
                          role="tab"
                          aria-selected={scope === key}
                          disabled={saving}
                          onClick={() => setScope(key)}
                          className={`mobile-touch rounded-md px-2.5 py-0.5 text-xs transition-colors ${
                            scope === key
                              ? 'bg-white font-semibold text-indigo-600 shadow-xs dark:bg-gray-800 dark:text-indigo-300'
                              : 'font-medium text-gray-500 hover:text-gray-800 dark:text-gray-400 dark:hover:text-gray-200'
                          }`}
                        >
                          {t(label)}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="relative">
                    <Search
                      aria-hidden="true"
                      className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-gray-400"
                    />
                    <input
                      type="search"
                      value={search}
                      disabled={saving}
                      aria-label={t('搜索提示词库')}
                      placeholder={t(scope === 'fragment' ? '搜索片段名称或提示词' : '搜索组合名称或提示词')}
                      onChange={event => setSearch(event.target.value)}
                      className={`${TOOLBAR_FIELD_CLASS} !py-1.5 !pl-8 !pr-8 text-xs`}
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

                  {/* 7 类核心用途筛选 */}
                  <div className="flex flex-wrap items-center gap-1" role="group" aria-label={t('用途筛选')}>
                    <button
                      type="button"
                      disabled={saving}
                      aria-pressed={purposeFilter === 'all'}
                      onClick={() => setPurposeFilter('all')}
                      className={`mobile-touch rounded-full border px-2 py-0.5 text-micro font-medium transition-colors ${
                        purposeFilter === 'all'
                          ? 'border-indigo-500 bg-indigo-50 text-indigo-700 dark:border-indigo-400/70 dark:bg-indigo-950/60 dark:text-indigo-200'
                          : 'border-gray-200 bg-white/70 text-gray-500 hover:border-gray-300 dark:border-gray-700 dark:bg-gray-900/50 dark:text-gray-400'
                      }`}
                    >
                      {t('全部')}
                    </button>
                    {PROMPT_PURPOSE_IDS.map(purposeId => {
                      const active = purposeFilter === purposeId;
                      return (
                        <button
                          key={purposeId}
                          type="button"
                          disabled={saving}
                          aria-pressed={active}
                          title={t(promptPurposeLabel(purposeId))}
                          onClick={() => setPurposeFilter(purposeId)}
                          className={`mobile-touch inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-micro font-medium transition-colors ${
                            active
                              ? 'border-indigo-500 bg-indigo-50 text-indigo-700 dark:border-indigo-400/70 dark:bg-indigo-950/60 dark:text-indigo-200'
                              : 'border-gray-200 bg-white/70 text-gray-500 hover:border-gray-300 dark:border-gray-700 dark:bg-gray-900/50 dark:text-gray-400'
                          }`}
                        >
                          <span
                            aria-hidden="true"
                            className={`h-1.5 w-1.5 shrink-0 rounded-full ${PURPOSE_DOT_CLASS[purposeId]}`}
                          />
                          <span>{t(PURPOSE_SHORT_LABEL[purposeId])}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 候选列表 */}
                <div className="mt-3 max-h-64 min-h-0 flex-1 space-y-1.5 overflow-y-auto pr-0.5 lg:max-h-none">
                  {filteredEntries.length > 0 ? (
                    filteredEntries.map(item => {
                      const added = isEntryAdded(item);
                      const isCombo = scope === 'combination';
                      const comboInfo = isCombo ? combinationInfoMap.get(item.id) : undefined;
                      const purposes = isCombo ? [] : inferLibraryPurposes(item);
                      const previewText = isCombo
                        ? (comboInfo?.fullPrompt || item.basePrompt || '').trim()
                        : (item.basePrompt || '').trim();
                      return (
                        <button
                          key={item.id}
                          type="button"
                          disabled={saving}
                          aria-pressed={added}
                          onClick={() => (isCombo ? handlePickCombination(item) : handlePickFragment(item))}
                          className={`mobile-touch flex w-full items-start gap-2.5 rounded-xl border px-3 py-2 text-left transition-colors ${
                            added
                              ? 'border-indigo-400/80 bg-indigo-50/70 dark:border-indigo-500/60 dark:bg-indigo-950/35'
                              : 'border-gray-200/80 bg-white/70 hover:border-gray-300 hover:bg-gray-50/70 dark:border-gray-800 dark:bg-gray-900/50 dark:hover:border-gray-700 dark:hover:bg-gray-800/40'
                          }`}
                        >
                          <span
                            aria-hidden="true"
                            className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-colors ${
                              added
                                ? 'border-indigo-600 bg-indigo-600 text-white'
                                : 'border-gray-300 text-gray-400 dark:border-gray-600'
                            }`}
                          >
                            {added ? <Check className="h-3 w-3" /> : <Plus className="h-3 w-3" />}
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              {purposes.length > 0 && (
                                <span
                                  aria-hidden="true"
                                  className={`h-1.5 w-1.5 shrink-0 rounded-full ${PURPOSE_DOT_CLASS[purposes[0]]}`}
                                />
                              )}
                              <span className="truncate text-xs font-semibold text-gray-800 dark:text-gray-100">
                                {item.name || t('未命名')}
                              </span>
                              {purposes.length > 0 && (
                                <span className="shrink-0 rounded bg-gray-100 px-1.5 py-0.25 text-micro text-gray-500 dark:bg-gray-800 dark:text-gray-400">
                                  {t(PURPOSE_SHORT_LABEL[purposes[0]])}
                                </span>
                              )}
                              {isCombo && comboInfo && comboInfo.parts.length > 0 && (
                                <span className="shrink-0 rounded bg-gray-100 px-1.5 py-0.25 text-micro text-gray-500 dark:bg-gray-800 dark:text-gray-400">
                                  {t('{0} 段', [comboInfo.parts.length])}
                                </span>
                              )}
                            </div>
                            <p className="mt-0.5 line-clamp-2 break-words font-mono text-micro leading-relaxed text-gray-500 dark:text-gray-400">
                              {previewText}
                            </p>
                          </div>
                        </button>
                      );
                    })
                  ) : (
                    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-gray-200 py-10 text-center text-xs text-gray-400 dark:border-gray-800 dark:text-gray-500">
                      <Sparkles className="mb-1.5 h-5 w-5 opacity-50" aria-hidden="true" />
                      <span>
                        {t(scope === 'fragment' ? (fragmentEntries.length ? '没有匹配的片段' : '暂无片段') : (combinationEntries.length ? '没有匹配的组合' : '暂无组合'))}
                      </span>
                    </div>
                  )}
                </div>
              </section>

              {/* 右栏：角色成分与提示词 */}
              <section className="flex min-h-0 flex-col p-4 lg:overflow-y-auto sm:p-5">
                <div className="flex shrink-0 items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold text-gray-600 dark:text-gray-300">
                    {t('角色成分')} · {parts.length}
                  </h3>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={addManualPart}
                    className="mobile-touch inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-indigo-600 transition-colors hover:bg-indigo-50 disabled:opacity-40 dark:text-indigo-300 dark:hover:bg-indigo-950/40"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{t('手动补充一段')}</span>
                  </button>
                </div>

                <div className="mt-3 space-y-2.5">
                  {/* 母角色基底词置顶条 */}
                  {activeParent && (
                    includeParentPrompt ? (
                      <div className="rounded-xl border border-indigo-200/80 bg-indigo-50/45 p-2.5 dark:border-indigo-900/60 dark:bg-indigo-950/25">
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 text-micro font-semibold text-indigo-700 dark:text-indigo-300">
                            <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-indigo-500" />
                            <span>{t('母角色基底')}</span>
                          </span>
                          <span className="truncate text-micro text-indigo-600/75 dark:text-indigo-300/75">
                            {activeParent.label || activeParent.id}
                          </span>
                        </div>
                        <input
                          type="text"
                          value={baseTag}
                          disabled={saving}
                          aria-label={t('母角色基底')}
                          placeholder={t('输入母角色基础词')}
                          onChange={event => setBaseTag(event.target.value)}
                          className="mt-1.5 w-full rounded-lg border border-indigo-200/80 bg-white/80 px-2.5 py-1.5 font-mono text-xs text-gray-800 outline-none focus:border-indigo-400 dark:border-indigo-900/60 dark:bg-gray-950/60 dark:text-gray-100"
                        />
                      </div>
                    ) : (
                      <div className="flex items-center justify-between gap-2 rounded-xl border border-dashed border-gray-200 px-3 py-2 text-xs text-gray-400 dark:border-gray-800 dark:text-gray-500">
                        <span>{t('未附带母角色基础词')}</span>
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => setIncludeParentPrompt(true)}
                          className="text-xs font-medium text-indigo-600 hover:underline dark:text-indigo-300"
                        >
                          {t('重新启用')}
                        </button>
                      </div>
                    )
                  )}

                  {/* 成分卡片列表 */}
                  {parts.length > 0 ? (
                    <div className="space-y-2">
                      {parts.map((part, index) => {
                        const dotClass = part.purpose ? PURPOSE_DOT_CLASS[part.purpose] : 'bg-gray-400';
                        return (
                          <div
                            key={part.id}
                            className="rounded-xl border border-gray-200/80 bg-gray-50/50 p-2.5 dark:border-gray-800 dark:bg-gray-900/45"
                          >
                            <div className="flex items-center gap-1.5">
                              <span
                                aria-hidden="true"
                                className={`h-1.5 w-1.5 shrink-0 rounded-full ${dotClass}`}
                              />
                              <select
                                value={part.purpose || ''}
                                disabled={saving}
                                aria-label={t('成分用途')}
                                onChange={event => updatePartPurpose(part.id, event.target.value)}
                                className="h-6 rounded border border-transparent bg-transparent pr-1 text-micro font-semibold text-gray-600 outline-none hover:border-gray-200 focus:border-indigo-400 dark:text-gray-300 dark:hover:border-gray-700"
                              >
                                <option value="">{t('补充')}</option>
                                {PROMPT_PURPOSE_IDS.map(purposeId => (
                                  <option key={purposeId} value={purposeId}>
                                    {t(PURPOSE_SHORT_LABEL[purposeId])}
                                  </option>
                                ))}
                              </select>
                              <span className="min-w-0 flex-1 truncate text-xs font-medium text-gray-800 dark:text-gray-100">
                                {part.label || (part.kind === 'fragment' ? t('引用片段') : t('手动补充'))}
                              </span>
                              <div className="flex shrink-0 items-center gap-0.5">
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
                                  title={t('移除此段')}
                                  onClick={() => removePart(part.id)}
                                  className="inline-flex h-6 w-6 items-center justify-center rounded text-gray-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-30 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </div>
                            <textarea
                              ref={el => {
                                if (el) partTextareaRefs.current.set(part.id, el);
                                else partTextareaRefs.current.delete(part.id);
                              }}
                              rows={2}
                              value={part.prompt}
                              disabled={saving}
                              aria-label={t('成分提示词')}
                              placeholder={t('输入这段提示词…')}
                              onChange={event => updatePartPrompt(part.id, event.target.value)}
                              className="mt-1.5 w-full resize-y rounded-lg border border-gray-200/80 bg-white px-2.5 py-1.5 font-mono text-xs leading-relaxed text-gray-800 outline-none focus:border-indigo-400 dark:border-gray-700 dark:bg-gray-950 dark:text-gray-100"
                            />
                            {part.negativePrompt && (
                              <p className="mt-1 truncate font-mono text-micro text-amber-600 dark:text-amber-400">
                                {t('负面')}：{part.negativePrompt}
                              </p>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  ) : !activeParent ? (
                    <div className="rounded-xl border border-dashed border-gray-200 py-8 text-center text-xs text-gray-400 dark:border-gray-800 dark:text-gray-500">
                      {t('尚未添加成分')}
                    </div>
                  ) : null}

                  {/* 可折叠负面提示词 */}
                  {showNegative ? (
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
                        autoHeightMax="120px"
                        disabled={saving}
                        aria-label={t('负面提示词')}
                        placeholder={t('输入负面提示词…')}
                        containerClassName="mt-1.5"
                        className="min-h-16 w-full rounded-xl border border-gray-200 bg-transparent px-3 py-2 font-mono text-xs outline-none focus:border-indigo-400 dark:border-gray-700"
                      />
                    </div>
                  ) : (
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

                  {/* 实时编译预览 */}
                  {compiled.prompt && (
                    <div className="space-y-1 pt-1">
                      <span className="text-micro font-semibold text-gray-500 dark:text-gray-400">
                        {t('完整提示词预览')}
                      </span>
                      <div
                        data-character-copy-preview="true"
                        className="max-h-28 overflow-y-auto whitespace-pre-wrap break-words rounded-xl border border-gray-200/80 bg-gray-50/80 px-3 py-2 font-mono text-xs leading-relaxed text-gray-700 dark:border-gray-800 dark:bg-gray-950/60 dark:text-gray-200"
                      >
                        {compiled.prompt}
                      </div>
                      {compiled.negativePrompt && (
                        <div className="max-h-16 overflow-y-auto whitespace-pre-wrap break-words rounded-xl border border-amber-200/60 bg-amber-50/40 px-3 py-1.5 font-mono text-micro leading-relaxed text-amber-700 dark:border-amber-900/50 dark:bg-amber-950/20 dark:text-amber-300">
                          {t('负面')}：{compiled.negativePrompt}
                        </div>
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
