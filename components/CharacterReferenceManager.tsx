import { t, useLanguage } from '../services/i18n';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive, ArchiveRestore, ChevronDown, ChevronUp, Clipboard, CopyPlus, DoorClosed, DoorOpen, FolderKanban,
  FolderOpen, FolderPlus, ImagePlus, Plus, Search, Shirt, Trash2, Upload, X,
} from 'lucide-react';
import { CharacterReferenceAsset, CharacterReferenceSelection, ImageEditOperation, NAIParams } from '../types';
import { characterReferenceService } from '../services/characterReferenceService';
import { subscribeWorkspaceSync } from '../services/workspaceSync';
import { getRuntimeNaiModelInfo } from '../services/naiModels';
import { useNaiRuntime } from '../services/naiRuntime';
import { useConfirmDialog } from './ConfirmDialog';
import { InlineSpinner, PageSpinner, ToolbarButton } from './DesignSystem';
import { getPastedImageFile, isTextPasteTarget, readClipboardImage } from '../services/imageClipboard';
import { MAX_CHARACTER_REFERENCES } from '../services/characterReferenceTypes';
import { filterEffectiveCharacterReferences, isPreferSameOutfitEnabled } from '../services/preciseReferenceProtocol.mjs';
import { getDirectoryDescendantIds } from '../services/directoryTree.mjs';
import {
  getReferenceAssetModes, getReferenceFolderIds, referenceFolderTree, updateReferenceAssetModes,
  type ReferenceModeKey,
} from '../services/referenceFolders';
import { useReferenceFolders } from '../services/useReferenceFolders';
import { referenceDisplayName } from '../services/referenceNaming';
import { ReferenceFolderChecklist, ReferenceFolderDialog, REFERENCE_FOLDER_ALL, REFERENCE_FOLDER_NONE } from './ReferenceFolderControls';
import { ReferenceUsageNotice } from './ReferenceUsageNotice';
import {
  EMPTY_REFERENCE_USAGE, collectCharacterReferenceDraftUsage, formatReferenceSources,
  hasReferenceUsage, isReferenceBlockConflict, mergeReferenceUsage, type ReferenceUsageReport,
} from '../services/referenceDraftUsage';
import { IMAGE_CARD_ACTION_CLASS } from './ImageShareActions';
import {
  InspectorDefaultsSection, REFERENCE_MODE_META, ReferenceColumnsPicker, ReferenceGalleryCard, ReferenceGalleryGrid,
  ReferenceInspectorShell, StudioSlider, getReferenceModeMeta, type ReferenceLibraryView,
} from './reference/ReferenceStudioShared';

interface Props {
  params: NAIParams;
  setParams: (params: NAIParams) => void;
  markChange: () => void;
  notify: (message: string, type?: 'success' | 'error') => void;
  operation?: ImageEditOperation;
  /** 仅将图片用作画风参考，不开放角色、服装或跨模式复制。 */
  styleOnly?: boolean;
  /** 是否处于当前激活页签（默认 true，便于独立渲染与单测）。 */
  active?: boolean;
  /** 由 ReferenceWorkspace 注入的顶栏左侧切换与右侧锁定控件，与搜索/入库同行排布。 */
  headerLeft?: React.ReactNode;
  headerRight?: React.ReactNode;
}

type ModeFilter = 'all' | ReferenceModeKey;

const referenceNumericValue = (slot: CharacterReferenceSelection, field: 'strength' | 'fidelity' | 'informationExtracted') =>
  field === 'informationExtracted' ? slot.informationExtracted ?? 1 : slot[field];

const emptyReferences = (): NonNullable<NAIParams['characterReferences']> => ({ enabled: false, slots: [] });

export const CharacterReferenceManager: React.FC<Props> = ({
  params, setParams, markChange, notify, operation, styleOnly = false, active = true, headerLeft, headerRight,
}) => {
  useLanguage();
  const confirmAction = useConfirmDialog();
  const runtime = useNaiRuntime();
  const imageInputRef = useRef<HTMLInputElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const sessionRef = useRef(0);

  const [allAssets, setAssets] = useState<CharacterReferenceAsset[]>([]);
  const [detail, setDetail] = useState<CharacterReferenceAsset | null>(null);
  const [search, setSearch] = useState('');
  const [libraryView, setLibraryView] = useState<ReferenceLibraryView>('active');
  const [modeFilter, setModeFilter] = useState<ModeFilter>('all');
  /** 单模式分区下的「互通之门」：推开后把全库资源拉入当前模式视野，点选仍按当前模式上槽。 */
  const [crossModeOpen, setCrossModeOpen] = useState(false);
  const [slotsCollapsed, setSlotsCollapsed] = useState(false);
  const [dragOver, setDragOver] = useState(false);

  const folderStore = useReferenceFolders('character-reference', active);
  const [folderFilter, setFolderFilter] = useState<string>(REFERENCE_FOLDER_ALL);
  const [folderDialog, setFolderDialog] = useState(false);

  const archived = libraryView === 'archived';
  const folderScope = useMemo(
    () => folderFilter === REFERENCE_FOLDER_ALL || folderFilter === REFERENCE_FOLDER_NONE
      ? null : getDirectoryDescendantIds(folderStore.state.folders, folderFilter),
    [folderFilter, folderStore.state.folders],
  );

  const latestParams = useRef(params);
  const selectionRevision = useRef(0);
  useEffect(() => { latestParams.current = params; selectionRevision.current++; }, [params]);

  const [loading, setLoading] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [busyId, setBusyId] = useState('');
  const [deletingId, setDeletingId] = useState('');
  const deleteLock = useRef(false);
  const imageImportLock = useRef(false);
  const latestDetailId = useRef(detail?.id);
  latestDetailId.current = detail?.id;

  const [refUsage, setRefUsage] = useState<{ id: string; loading: boolean; error: boolean; report: ReferenceUsageReport }>({
    id: '', loading: false, error: false, report: EMPTY_REFERENCE_USAGE,
  });
  const refUsageSeq = useRef(0);

  const loadDetailReferences = async (assetId: string) => {
    const seq = ++refUsageSeq.current;
    if (typeof characterReferenceService.references !== 'function') {
      setRefUsage({ id: assetId, loading: false, error: false, report: EMPTY_REFERENCE_USAGE });
      return;
    }
    setRefUsage(current => ({ id: assetId, loading: true, error: false, report: current.id === assetId ? current.report : EMPTY_REFERENCE_USAGE }));
    try {
      const report = await characterReferenceService.references(assetId);
      if (seq !== refUsageSeq.current) return;
      setRefUsage({ id: assetId, loading: false, error: false, report: report || EMPTY_REFERENCE_USAGE });
    } catch {
      if (seq !== refUsageSeq.current) return;
      setRefUsage({ id: assetId, loading: false, error: true, report: EMPTY_REFERENCE_USAGE });
    }
  };

  useEffect(() => {
    if (!active || !detail?.archived) { refUsageSeq.current++; return; }
    void loadDetailReferences(detail.id);
    return () => { refUsageSeq.current++; };
  }, [active, detail?.id, detail?.archived]);

  const detailUsageReport = useMemo(() => {
    if (!detail?.archived) return EMPTY_REFERENCE_USAGE;
    const serverReport = refUsage.id === detail.id ? refUsage.report : EMPTY_REFERENCE_USAGE;
    return mergeReferenceUsage(serverReport, collectCharacterReferenceDraftUsage(params, detail.id));
  }, [detail, params, refUsage]);

  const references = params.characterReferences || emptyReferences();
  const modelInfo = getRuntimeNaiModelInfo(params.model, runtime);
  const supportsReferences = operation === 'inpaint' || operation === 'outpaint'
    ? modelInfo.supportsCharacterReferenceInpainting
    : modelInfo.supportsCharacterReferences;
  const supportsOutfitReferences = Boolean(modelInfo.supportsOutfitReferences);
  const showFidelity = modelInfo.supportsCharacterReferenceFidelity !== false;
  const strengthMax = Math.max(2, Number(modelInfo.characterReferenceStrengthMax) || 2);
  const effectiveSlots = filterEffectiveCharacterReferences(
    references.slots,
    { ...modelInfo, supportsCharacterReferences: supportsReferences, supportsCharacterReferenceInpainting: supportsReferences },
    operation === 'inpaint' || operation === 'outpaint',
  );
  const hasSkippedOutfits = !supportsOutfitReferences && references.slots.some(slot => slot.type === 'costume');

  const numericFields: Array<{ field: 'strength' | 'fidelity' | 'informationExtracted'; label: string; min: number; max: number; defaultValue: number }> = [
    { field: 'strength', label: '强度', min: -1, max: strengthMax, defaultValue: 1 },
    ...(showFidelity ? [{ field: 'fidelity' as const, label: '保真', min: -1, max: 2, defaultValue: 1 }] : []),
    { field: 'informationExtracted', label: '提取', min: 0, max: 1, defaultValue: 1 },
  ];

  // 切离当前页签时递增会话号并关闭内联详情
  useEffect(() => {
    if (!active) {
      sessionRef.current++;
      setDetail(null);
      return;
    }
    const session = ++sessionRef.current;
    return () => { if (sessionRef.current === session) sessionRef.current++; };
  }, [active]);

  // Esc 仅关闭左半屏内联详情
  useEffect(() => {
    if (!active || !detail) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      setDetail(null);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [active, detail]);

  const loadSeqRef = useRef(0);
  const load = async () => {
    const seq = ++loadSeqRef.current;
    setLoading(true);
    try {
      const [activeItems, archivedItems] = await Promise.all([
        characterReferenceService.list('', false),
        characterReferenceService.list('', true),
      ]);
      if (seq !== loadSeqRef.current) return;
      const items = [...new Map([...archivedItems, ...activeItems].map(asset => [asset.id, asset])).values()];
      setAssets(items);
      setLoaded(true);
      setLoadError(false);
      setDetail(current => current ? items.find(asset => asset.id === current.id) || current : null);
    } catch (error: any) {
      if (seq === loadSeqRef.current) { setLoadError(true); notify(error.message || '资料库加载失败', 'error'); }
    } finally { if (seq === loadSeqRef.current) setLoading(false); }
  };

  const loadRef = useRef(load);
  loadRef.current = load;

  useEffect(() => {
    if (!active) return;
    void load();
    return () => { loadSeqRef.current++; };
  }, [active]);

  // 跨标签（多个实验室草稿）及跨窗口同步精准参考资料库变动。
  useEffect(() => {
    if (!active) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const unsubscribe = subscribeWorkspaceSync('character-references', () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => { void loadRef.current(); }, 120);
    }, { includeSelf: true });
    return () => {
      unsubscribe();
      if (timer) clearTimeout(timer);
    };
  }, [active]);

  const updateReferences = (next: NonNullable<NAIParams['characterReferences']>) => {
    selectionRevision.current++;
    const current = latestParams.current;
    const disablesVibes = Boolean(next.enabled && next.slots.length && current.vibes);
    const vibeWasEffective = Boolean(current.vibes?.enabled && current.vibes.slots.length);
    const updated = {
      ...current,
      characterReferences: { ...next, slots: next.slots.map(slot => ({ ...slot })) },
      vibes: disablesVibes && current.vibes ? { ...current.vibes, enabled: false } : current.vibes,
    };
    latestParams.current = updated;
    setParams(updated);
    markChange();
    if (disablesVibes && vibeWasEffective && next.slots.length > (current.characterReferences?.slots.length ?? 0)) {
      notify(t('已关闭氛围参考：精准参考和氛围参考不能同时启用'));
    }
  };

  const resolveInitialType = (asset: CharacterReferenceAsset, forcedMode?: ReferenceModeKey): CharacterReferenceSelection['type'] => {
    if (styleOnly) return 'style';
    const pick = (candidate: ReferenceModeKey): CharacterReferenceSelection['type'] =>
      candidate === 'costume' && !supportsOutfitReferences ? 'character_style' : candidate;
    if (forcedMode) return pick(forcedMode);
    if (modeFilter !== 'all') return pick(modeFilter);
    const modes = getReferenceAssetModes(folderStore.state, asset.id);
    if (modes.length > 0) return pick(modes[0]);
    return 'character_style';
  };

  const addAsset = (asset: CharacterReferenceAsset, forcedMode?: ReferenceModeKey) => {
    const current = latestParams.current.characterReferences || emptyReferences();
    if (current.slots.some(slot => slot.assetId === asset.id)) {
      const slots = current.slots.filter(slot => slot.assetId !== asset.id);
      updateReferences({ enabled: slots.length > 0, slots });
      return;
    }
    if (current.slots.length >= MAX_CHARACTER_REFERENCES) {
      notify(t('一次最多启用 {0} 个精准参考', [MAX_CHARACTER_REFERENCES]), 'error');
      return;
    }
    updateReferences({
      enabled: true,
      slots: [...current.slots, {
        assetId: asset.id,
        assetName: asset.name,
        type: resolveInitialType(asset, forcedMode),
        strength: asset.defaultStrength ?? 1,
        fidelity: asset.defaultFidelity ?? 1,
        informationExtracted: 1,
      }],
    });
  };

  const duplicateSlot = (index: number) => {
    const current = latestParams.current.characterReferences || emptyReferences();
    if (current.slots.length >= MAX_CHARACTER_REFERENCES) {
      notify(t('一次最多启用 {0} 个精准参考', [MAX_CHARACTER_REFERENCES]), 'error');
      return;
    }
    const source = current.slots[index];
    if (!source) return;
    // 复制时智能切换至另一常用模式，方便同一张图跨模式叠加（如一份角色 + 一份画风）
    const nextType: CharacterReferenceSelection['type'] = source.type === 'character' ? 'style' : source.type === 'style' ? 'character' : source.type;
    const nextSlots = [...current.slots];
    nextSlots.splice(index + 1, 0, { ...source, type: nextType, preferSameOutfit: undefined });
    updateReferences({ enabled: true, slots: nextSlots });
  };

  const updateSlot = (index: number, patch: Partial<CharacterReferenceSelection>) => {
    const slots = references.slots.map((slot, slotIndex) => slotIndex === index ? { ...slot, ...patch } : slot);
    updateReferences({ enabled: slots.length > 0, slots });
  };

  const removeSlot = (index: number) => {
    const slots = references.slots.filter((_, slotIndex) => slotIndex !== index);
    updateReferences({ enabled: slots.length > 0, slots });
  };

  const assignModeToAsset = async (assetId: string, mode: ReferenceModeKey, enabled: boolean) => {
    if (!folderStore.ready || folderStore.busy || folderStore.error) return;
    try {
      await folderStore.save(updateReferenceAssetModes(folderStore.state, [assetId], { [mode]: enabled }));
    } catch (error: any) {
      notify(error?.message || t('模式归属保存失败'), 'error');
    }
  };

  const handleUpload = async (source?: File | (() => Promise<File>)) => {
    if (!source || imageImportLock.current || busyId) return;
    const session = sessionRef.current;
    const revision = selectionRevision.current;
    const targetMode = modeFilter !== 'all' ? modeFilter : undefined;
    const isCurrent = () => session === sessionRef.current;
    imageImportLock.current = true;
    setBusyId(typeof source === 'function' ? 'paste' : 'upload');
    try {
      const file = typeof source === 'function' ? await source() : source;
      if (!isCurrent() || revision !== selectionRevision.current) return;
      const result = await characterReferenceService.create(file, referenceDisplayName(file.name, t('精准参考')));
      if (!isCurrent()) return;
      // 在具体模式分区下上传的图片自动归入该模式池
      if (targetMode && folderStore.ready && !folderStore.error) {
        void folderStore.save(updateReferenceAssetModes(folderStore.state, [result.item.id], { [targetMode]: true })).catch(() => undefined);
      }
      notify(result.duplicate ? t('已找到相同的精准参考图') : t('精准参考图已保存'));
      await load();
      if (!isCurrent() || revision !== selectionRevision.current) return;
      if (!latestParams.current.characterReferences?.slots.some(slot => slot.assetId === result.item.id)) {
        addAsset(result.item, targetMode);
      }
    } catch (error: any) {
      if (isCurrent()) notify(error.message || '图片导入失败', 'error');
    } finally {
      imageImportLock.current = false;
      setBusyId('');
      if (imageInputRef.current) imageInputRef.current.value = '';
    }
  };

  const handlePaste = (event: React.ClipboardEvent<HTMLDivElement>) => {
    if (event.defaultPrevented || isTextPasteTarget(event.target) || document.querySelector('[role="dialog"][aria-modal="true"]')) return;
    const file = getPastedImageFile(event.clipboardData);
    if (!file) return;
    event.preventDefault();
    event.stopPropagation();
    void handleUpload(file);
  };

  const handleDrop = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragOver(false);
    const file = Array.from(event.dataTransfer.files).find(item => item.type.startsWith('image/'));
    if (file) void handleUpload(file);
  };

  const archiveDetail = async () => {
    if (!detail || !await confirmAction({
      rememberKey: 'character-reference.archive',
      title: '归档这张精准参考图？',
      message: t('从列表隐藏，不影响已有引用，随时可恢复或在已归档中永久删除。'),
      confirmLabel: '归档', tone: 'danger',
    })) return;
    try { await characterReferenceService.archive(detail.id); setDetail(null); await load(); notify('已归档'); }
    catch (error: any) { notify(error.message || '归档失败', 'error'); }
  };

  const deleteDetail = async () => {
    if (!detail || !detail.archived || deleteLock.current || busyId) return;
    const target = detail;
    const session = sessionRef.current;
    deleteLock.current = true; setDeletingId(target.id);
    const buildForceMessage = (report: ReferenceUsageReport, fallbackReason?: string) => {
      const lines: string[] = [];
      if (report.sources.length) lines.push(t('当前仍被引用：{0}', [formatReferenceSources(report.sources)]));
      if (report.unreadableSources.length) lines.push(t('无法核对引用：{0}', [formatReferenceSources(report.unreadableSources)]));
      if (!lines.length && fallbackReason) lines.push(fallbackReason);
      lines.push(t('继续删除将永久移除原图和缩略图且无法恢复；已生成的历史图片会保留，但上述引用处将无法再使用此参考。'));
      return lines.join('\n\n');
    };
    const confirmForced = (report: ReferenceUsageReport, fallbackReason?: string) => confirmAction({
      title: t('仍要永久删除“{0}”？', [target.name]),
      message: buildForceMessage(report, fallbackReason),
      confirmLabel: t('确认永久删除'), tone: 'danger',
    });
    const runDelete = async (force: boolean) => {
      if (force) await characterReferenceService.remove(target.id, true);
      else await characterReferenceService.remove(target.id);
      const current = latestParams.current.characterReferences;
      if (current?.slots.some(slot => slot.assetId === target.id)) {
        const slots = current.slots.filter(slot => slot.assetId !== target.id);
        updateReferences({ enabled: current.enabled && slots.length > 0, slots });
      }
      if (session === sessionRef.current && latestDetailId.current === target.id) setDetail(null);
      await load();
      notify('已永久删除精准参考图');
    };
    try {
      let serverReport = EMPTY_REFERENCE_USAGE;
      if (refUsage.id === target.id && !refUsage.loading && !refUsage.error) {
        serverReport = refUsage.report;
      } else if (typeof characterReferenceService.references === 'function') {
        try { serverReport = (await characterReferenceService.references(target.id)) || EMPTY_REFERENCE_USAGE; }
        catch { serverReport = EMPTY_REFERENCE_USAGE; }
      }
      if (session !== sessionRef.current || latestDetailId.current !== target.id) return;
      const initialReport = mergeReferenceUsage(serverReport, collectCharacterReferenceDraftUsage(latestParams.current, target.id));
      let shouldForce = hasReferenceUsage(initialReport);
      const accepted = shouldForce
        ? await confirmForced(initialReport)
        : await confirmAction({
            rememberKey: 'character-reference.delete',
            title: '永久删除这张精准参考图？',
            message: '原图和缩略图会被删除且无法恢复。',
            confirmLabel: '永久删除', tone: 'danger',
          });
      if (!accepted || session !== sessionRef.current || latestDetailId.current !== target.id) return;
      const latestLocal = collectCharacterReferenceDraftUsage(latestParams.current, target.id);
      if (!shouldForce && hasReferenceUsage(latestLocal)) {
        const forceAccepted = await confirmForced(latestLocal);
        if (!forceAccepted || session !== sessionRef.current || latestDetailId.current !== target.id) return;
        shouldForce = true;
      }
      try {
        await runDelete(shouldForce);
      } catch (error: any) {
        if (!shouldForce && isReferenceBlockConflict(error)) {
          let latestServer = EMPTY_REFERENCE_USAGE;
          if (typeof characterReferenceService.references === 'function') {
            try { latestServer = (await characterReferenceService.references(target.id)) || EMPTY_REFERENCE_USAGE; }
            catch { latestServer = EMPTY_REFERENCE_USAGE; }
          }
          if (session !== sessionRef.current || latestDetailId.current !== target.id) return;
          setRefUsage({ id: target.id, loading: false, error: false, report: latestServer });
          const conflictReport = mergeReferenceUsage(latestServer, collectCharacterReferenceDraftUsage(latestParams.current, target.id));
          const forceAccepted = await confirmForced(conflictReport, error instanceof Error ? error.message : undefined);
          if (!forceAccepted || session !== sessionRef.current || latestDetailId.current !== target.id) return;
          await runDelete(true);
        } else {
          throw error;
        }
      }
    } catch (error: any) {
      notify(error?.message || '永久删除失败', 'error');
    } finally {
      deleteLock.current = false; setDeletingId('');
    }
  };

  const restoreDetail = async () => {
    if (!detail) return;
    try { await characterReferenceService.restore(detail.id); setDetail(null); await load(); notify('已恢复'); }
    catch (error: any) { notify(error.message || '恢复失败', 'error'); }
  };

  const activeAssets = useMemo(() => allAssets.filter(asset => !asset.archived), [allAssets]);
  const archivedCount = useMemo(() => allAssets.filter(asset => asset.archived).length, [allAssets]);
  const folderTree = useMemo(() => referenceFolderTree(folderStore.state.folders), [folderStore.state.folders]);

  const modeCounts = useMemo(() => {
    const counts: Record<ReferenceModeKey, number> = { character: 0, style: 0, costume: 0, character_style: 0 };
    for (const asset of activeAssets) {
      for (const mode of getReferenceAssetModes(folderStore.state, asset.id)) {
        counts[mode] = (counts[mode] || 0) + 1;
      }
    }
    return counts;
  }, [activeAssets, folderStore.state]);

  const matchesFolder = (assetId: string) => {
    if (folderFilter === REFERENCE_FOLDER_ALL) return true;
    const memberships = getReferenceFolderIds(folderStore.state, assetId);
    if (folderFilter === REFERENCE_FOLDER_NONE) return memberships.length === 0;
    return Boolean(folderScope && memberships.some(id => folderScope.has(id)));
  };

  const filteredAssets = useMemo(() => {
    const keyword = search.trim().toLocaleLowerCase();
    const base = allAssets.filter(asset =>
      Boolean(asset.archived) === archived
      && (!keyword || asset.name.toLocaleLowerCase().includes(keyword))
      && (archived || matchesFolder(asset.id)),
    );
    if (archived || modeFilter === 'all') return base;
    const inMode: CharacterReferenceAsset[] = [];
    const crossMode: CharacterReferenceAsset[] = [];
    for (const asset of base) {
      const modes = getReferenceAssetModes(folderStore.state, asset.id);
      if (modes.includes(modeFilter)) inMode.push(asset);
      else crossMode.push(asset);
    }
    return crossModeOpen ? [...inMode, ...crossMode] : inMode;
  }, [allAssets, archived, search, folderFilter, folderScope, folderStore.state, modeFilter, crossModeOpen]);

  const slotIndexMap = useMemo(() => {
    const map = new Map<string, number[]>();
    references.slots.forEach((slot, idx) => {
      const list = map.get(slot.assetId) || [];
      list.push(idx + 1);
      map.set(slot.assetId, list);
    });
    return map;
  }, [references.slots]);

  const assetById = useMemo(() => new Map(allAssets.map(item => [item.id, item])), [allAssets]);
  const detailSelected = Boolean(detail && references.slots.some(slot => slot.assetId === detail.id));

  if (!supportsReferences) return null;

  return (
    <div
      ref={rootRef}
      tabIndex={-1}
      onPaste={handlePaste}
      onDragOver={event => { event.preventDefault(); if (!dragOver) setDragOver(true); }}
      onDragLeave={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragOver(false); }}
      onDrop={handleDrop}
      className={`ref-studio rounded-2xl outline-none transition-colors ${dragOver ? 'ref-drop-active p-2 -m-2' : ''}`}
    >
      <input
        aria-label={t('上传精准参考图片')}
        ref={imageInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="hidden"
        onChange={event => void handleUpload(event.target.files?.[0])}
      />

      {detail ? (
        <ReferenceInspectorShell
          title={detail.name}
          imageUrl={detail.originalImageUrl}
          onBack={() => setDetail(null)}
          onRename={async nextName => {
            const session = sessionRef.current;
            const result = await characterReferenceService.rename(detail.id, nextName, detail.defaultStrength, detail.defaultFidelity);
            if (session !== sessionRef.current) return;
            setDetail(current => current?.id === result.item.id ? result.item : current);
            await load();
          }}
          notify={notify}
          headerAction={(
            <>
              {!detail.archived && (
                <ToolbarButton
                  tone={detailSelected ? 'neutral' : 'primary'}
                  onClick={() => addAsset(detail)}
                  className="mobile-touch !h-8 !px-3 text-xs"
                >
                  {detailSelected ? t('移出本次') : t('加入本次')}
                </ToolbarButton>
              )}
              <button
                type="button"
                disabled={Boolean(deletingId)}
                onClick={() => detail.archived ? void restoreDetail() : void archiveDetail()}
                aria-label={detail.archived ? t('恢复到资料库') : t('归档')}
                title={detail.archived ? t('恢复到资料库') : t('归档')}
                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border transition-colors disabled:opacity-40 ${
                  detail.archived
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300'
                    : 'border-gray-200/90 bg-white/85 text-gray-500 hover:border-red-300 hover:bg-red-50 hover:text-red-600 dark:border-gray-800 dark:bg-gray-900/75 dark:text-gray-400 dark:hover:border-red-900 dark:hover:bg-red-950/40 dark:hover:text-red-400'
                }`}
              >
                {detail.archived ? <ArchiveRestore className="h-3.5 w-3.5" aria-hidden="true" /> : <Archive className="h-3.5 w-3.5" aria-hidden="true" />}
              </button>
            </>
          )}
        >
          {/* 适用模式（可多选，实底高对比态，点击即时生效） */}
          {!styleOnly && (
            <div className="space-y-2 py-2.5 first:pt-0 last:pb-0">
              <span className="block text-xs font-bold text-gray-700 dark:text-gray-200">{t('适用模式')}</span>
              <div className="flex flex-wrap gap-1.5" role="group" aria-label={t('适用模式')}>
                {REFERENCE_MODE_META.map(({ value, shortLabel, Icon }) => {
                  const owned = getReferenceAssetModes(folderStore.state, detail.id).includes(value);
                  return (
                    <button
                      key={value}
                      type="button"
                      aria-pressed={owned}
                      disabled={!folderStore.ready || folderStore.busy || Boolean(folderStore.error)}
                      onClick={() => void assignModeToAsset(detail.id, value, !owned)}
                      className={`inline-flex h-7.5 items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold transition-colors disabled:opacity-40 ${
                        owned
                          ? 'bg-indigo-600 text-white shadow-xs dark:bg-indigo-500'
                          : 'bg-gray-100/90 text-gray-600 hover:bg-indigo-50 hover:text-indigo-700 dark:bg-gray-800 dark:text-gray-300 dark:hover:bg-indigo-950/50'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{t(shortLabel)}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* 默认参数（按当前模型自动显隐保真度，改动即存） */}
          <InspectorDefaultsSection
            key={detail.id}
            strength={detail.defaultStrength}
            fidelity={showFidelity ? detail.defaultFidelity : undefined}
            strengthMin={-1}
            strengthMax={strengthMax}
            onSave={async (nextStrength, nextFidelity) => {
              const session = sessionRef.current;
              const result = await characterReferenceService.rename(
                detail.id,
                detail.name,
                nextStrength,
                nextFidelity ?? detail.defaultFidelity,
              );
              if (session !== sessionRef.current) return;
              setDetail(current => current?.id === result.item.id ? result.item : current);
              await load();
            }}
          />

          {/* 目录归属（空目录时提供轻入口，不再消失） */}
          <div className="py-2.5 first:pt-0 last:pb-0">
            {folderTree.length > 0 ? (
              <ReferenceFolderChecklist store={folderStore} assetId={detail.id} notify={notify} />
            ) : (
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-gray-700 dark:text-gray-200">{t('所在目录')}</span>
                <button
                  type="button"
                  disabled={!folderStore.ready}
                  onClick={() => setFolderDialog(true)}
                  className="inline-flex h-7 items-center gap-1 rounded-lg bg-gray-100/90 px-2.5 text-xs font-semibold text-gray-600 hover:bg-indigo-50 hover:text-indigo-600 disabled:opacity-40 dark:bg-gray-800 dark:text-gray-300"
                >
                  <Plus className="h-3 w-3" aria-hidden="true" />
                  <span>{t('新建目录')}</span>
                </button>
              </div>
            )}
          </div>

          {detail.archived && (
            <div className="space-y-2.5 py-2.5 first:pt-0 last:pb-0">
              <ReferenceUsageNotice
                loading={refUsage.id === detail.id && refUsage.loading}
                error={refUsage.id === detail.id && refUsage.error}
                report={detailUsageReport}
                onRetry={() => void loadDetailReferences(detail.id)}
              />
              <ToolbarButton
                tone="danger"
                disabled={Boolean(deletingId || busyId)}
                onClick={() => void deleteDetail()}
                className="mobile-touch w-full !h-9 text-xs"
              >
                {deletingId === detail.id ? t('删除中…') : t('永久删除这张参考')}
              </ToolbarButton>
            </div>
          )}
        </ReferenceInspectorShell>
      ) : (
        <>
          {/* 顶行：宽屏单行全展开；收缩时自动分成「模式切换 + 动作」与「搜索」两行，不把单个按钮甩落 */}
          <div className="ref-topbar">
            {headerLeft}
            <div className="ref-topbar-search">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-gray-400" aria-hidden="true" />
              <input
                value={search}
                onChange={event => setSearch(event.target.value)}
                placeholder={t('搜索')}
                aria-label={t('搜索精准参考')}
                className="appearance-group h-8.5 w-full rounded-xl border border-gray-200/90 bg-white/85 pl-8 pr-7 text-xs text-gray-800 outline-none focus:border-indigo-500 dark:border-gray-800 dark:bg-gray-900/75 dark:text-gray-100"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  aria-label={t('清除')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
            <div className="ref-topbar-actions">
              <button
                type="button"
                disabled={Boolean(busyId)}
                onClick={() => imageInputRef.current?.click()}
                aria-label={t('上传')}
                title={t('上传')}
                className="inline-flex h-8.5 shrink-0 items-center gap-1.5 rounded-xl bg-indigo-600 px-2.5 text-xs font-bold text-white shadow-xs transition-colors hover:bg-indigo-500 disabled:opacity-50"
              >
                <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="ref-topbar-action-text">{busyId === 'upload' ? t('保存中…') : t('上传')}</span>
              </button>
              <button
                type="button"
                disabled={Boolean(busyId)}
                onClick={() => void handleUpload(() => readClipboardImage({ pasteHint: 'Ctrl+V', imagePurpose: '精准参考' }))}
                aria-label={t('粘贴图片')}
                title={t('粘贴图片')}
                className="appearance-group inline-flex h-8.5 shrink-0 items-center gap-1 rounded-xl border border-gray-200/90 bg-white/85 px-2.5 text-xs font-semibold text-gray-700 transition-colors hover:border-indigo-300 hover:text-indigo-600 disabled:opacity-50 dark:border-gray-800 dark:bg-gray-900/75 dark:text-gray-200"
              >
                <Clipboard className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden xl:inline">{busyId === 'paste' ? t('粘贴中…') : t('粘贴')}</span>
              </button>
              {headerRight}
            </div>
          </div>

          {/* 上半区：当前生效槽位直调台 */}
          {references.slots.length > 0 && (
            <section className="appearance-group rounded-2xl border border-gray-200/90 bg-white/85 p-3 dark:border-gray-800 dark:bg-gray-900/75">
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <span className="text-xs font-bold text-gray-800 dark:text-gray-100">{t('当前参考')}</span>
                  <span className="font-mono text-xs font-bold text-indigo-600 dark:text-indigo-400">
                    {references.slots.length}/{MAX_CHARACTER_REFERENCES}
                  </span>
                  {!references.enabled && (
                    <button
                      type="button"
                      onClick={() => updateReferences({ enabled: true, slots: references.slots })}
                      className="rounded-md bg-indigo-600 px-2 py-0.5 text-micro font-bold text-white hover:bg-indigo-500"
                    >
                      {t('启用')}
                    </button>
                  )}
                  {hasSkippedOutfits && (
                    <span className="rounded-full bg-amber-100 px-2 py-0.5 text-micro font-semibold text-amber-700 dark:bg-amber-950/60 dark:text-amber-300">
                      {t('服装将跳过')}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setSlotsCollapsed(v => !v)}
                    aria-label={slotsCollapsed ? t('展开') : t('收起')}
                    title={slotsCollapsed ? t('展开') : t('收起')}
                    className="flex h-7 w-7 items-center justify-center rounded-lg text-gray-400 hover:bg-gray-100 hover:text-gray-700 dark:hover:bg-gray-800 dark:hover:text-gray-200"
                  >
                    {slotsCollapsed ? <ChevronDown className="h-4 w-4" /> : <ChevronUp className="h-4 w-4" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => updateReferences({ enabled: false, slots: [] })}
                    aria-label={t('清空')}
                    title={t('清空')}
                    className="flex h-7 w-7 items-center justify-center rounded-lg text-gray-400 hover:bg-red-50 hover:text-red-500 dark:hover:bg-red-950/40"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {slotsCollapsed ? (
                <div className="mt-2.5 flex flex-wrap gap-2">
                  {references.slots.map((slot, index) => {
                    const asset = assetById.get(slot.assetId);
                    const ModeIcon = getReferenceModeMeta(slot.type).Icon;
                    const thumb = asset?.thumbnailUrl || asset?.originalImageUrl || `/api/character-references/${encodeURIComponent(slot.assetId)}/thumbnail`;
                    return (
                      <button
                        key={`${slot.assetId}-${index}`}
                        type="button"
                        onClick={() => setSlotsCollapsed(false)}
                        className="group relative h-14 w-12 overflow-hidden rounded-lg border border-gray-200 bg-black/[0.04] dark:border-gray-700 dark:bg-white/[0.04]"
                        title={slot.assetName || asset?.name}
                      >
                        <img src={thumb} alt={slot.assetName || ''} loading="eager" className="h-full w-full object-contain" />
                        <span className="absolute left-0.5 top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-indigo-600 px-1 text-[10px] font-bold text-white">
                          {index + 1}
                        </span>
                        <span className="absolute bottom-0.5 right-0.5 flex h-4 w-4 items-center justify-center rounded bg-black/60 text-white">
                          <ModeIcon className="h-2.5 w-2.5" />
                        </span>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="mt-2.5 space-y-2.5">
                  {references.slots.map((slot, index) => {
                    const asset = assetById.get(slot.assetId);
                    const thumb = asset?.thumbnailUrl || asset?.originalImageUrl || `/api/character-references/${encodeURIComponent(slot.assetId)}/thumbnail`;
                    const unsupportedCostume = !supportsOutfitReferences && slot.type === 'costume';
                    const isEffective = effectiveSlots.includes(slot);
                    return (
                      <div
                        key={`${slot.assetId}-${index}`}

                        className={`rounded-xl border p-2.5 transition-colors ${
                          unsupportedCostume
                            ? 'border-amber-300/80 bg-amber-50/40 dark:border-amber-800/70 dark:bg-amber-950/20'
                            : !references.enabled || !isEffective
                              ? 'border-gray-200/80 bg-gray-50/60 opacity-75 dark:border-gray-800 dark:bg-gray-950/40'
                              : 'border-gray-200/90 bg-gray-50/40 dark:border-gray-800 dark:bg-gray-950/30'
                        }`}
                      >
                        <div className="flex items-center gap-3">
                          <button
                            type="button"
                            onClick={() => asset && setDetail(asset)}
                            disabled={!asset}
                            className="appearance-media ref-slot-thumb relative shrink-0 overflow-hidden rounded-xl"
                            title={slot.assetName || asset?.name}
                          >
                            <img src={thumb} alt={slot.assetName || ''} loading="eager" />
                            <span className="absolute left-1 top-1 flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-indigo-600 px-1 text-[10px] font-bold text-white shadow">
                              {index + 1}
                            </span>
                          </button>

                          <div className="min-w-0 flex-1 space-y-2">
                            <div className="flex items-center gap-1.5">
                              <span className="min-w-0 flex-1 truncate text-xs font-bold text-gray-900 dark:text-gray-100">
                                {slot.assetName || asset?.name || (loaded ? t('资产缺失') : slot.assetId)}
                              </span>
                              {!styleOnly && (
                                <button
                                  type="button"
                                  disabled={references.slots.length >= MAX_CHARACTER_REFERENCES}
                                  onClick={() => duplicateSlot(index)}
                                  aria-label={t('添加副本')}
                                  title={t('添加副本')}
                                  className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-gray-400 hover:bg-gray-200/70 hover:text-indigo-600 disabled:opacity-30 dark:hover:bg-gray-800"
                                >
                                  <CopyPlus className="h-3.5 w-3.5" />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => removeSlot(index)}
                                aria-label={t('移除')}
                                title={t('移除')}
                                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-gray-400 hover:bg-red-50 hover:text-red-500 dark:hover:bg-red-950/50"
                              >
                                <X className="h-3.5 w-3.5" />
                              </button>
                            </div>

                            {/* 模式胶囊行（取代原生长文案下拉框） */}
                            {!styleOnly && (
                              <div className="flex flex-wrap items-center gap-1" role="radiogroup" aria-label={t('参考类型')}>
                                {REFERENCE_MODE_META.filter(item => supportsOutfitReferences || item.value !== 'costume' || slot.type === 'costume').map(({ value, shortLabel, Icon }) => {
                                  const activeMode = slot.type === value;
                                  const isBlocked = value === 'costume' && !supportsOutfitReferences;
                                  return (
                                    <button
                                      key={value}
                                      type="button"
                                      role="radio"
                                      aria-checked={activeMode}
                                      onClick={() => updateSlot(index, { type: value, preferSameOutfit: undefined })}
                                      className={`inline-flex h-6.5 items-center gap-1 rounded-md px-2 text-[11px] font-semibold transition-colors ${
                                        activeMode
                                          ? isBlocked
                                            ? 'bg-amber-500 text-white'
                                            : 'bg-indigo-600 text-white shadow-xs dark:bg-indigo-500'
                                          : 'bg-white/90 text-gray-600 ring-1 ring-inset ring-gray-200 hover:ring-indigo-300 dark:bg-gray-900 dark:text-gray-300 dark:ring-gray-700'
                                      }`}
                                    >
                                      <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />
                                      <span>{t(shortLabel)}</span>
                                    </button>
                                  );
                                })}

                                {supportsOutfitReferences && (slot.type === 'character' || slot.type === 'character_style') && (
                                  <label
                                    className={`ml-auto inline-flex h-6.5 cursor-pointer select-none items-center gap-1 rounded-md px-2 text-[11px] font-semibold transition-colors ${
                                      isPreferSameOutfitEnabled(slot)
                                        ? 'bg-indigo-50 text-indigo-700 ring-1 ring-inset ring-indigo-300 dark:bg-indigo-950/60 dark:text-indigo-300 dark:ring-indigo-700'
                                        : 'text-gray-500 ring-1 ring-inset ring-gray-200 hover:text-gray-700 dark:text-gray-400 dark:ring-gray-700'
                                    }`}
                                  >
                                    <input
                                      type="checkbox"
                                      checked={isPreferSameOutfitEnabled(slot)}
                                      onChange={event => updateSlot(index, { preferSameOutfit: event.target.checked })}
                                      className="sr-only"
                                    />
                                    <Shirt className="h-3 w-3 shrink-0" aria-hidden="true" />
                                    <span>{t('同款服装')}</span>
                                  </label>
                                )}

                                {unsupportedCostume && (
                                  <span className="ml-auto text-micro font-semibold text-amber-600 dark:text-amber-400">
                                    {t('当前模型跳过')}
                                  </span>
                                )}
                              </div>
                            )}

                            {/* 紧凑数值滑轨 */}
                            <div className="space-y-1">
                              {numericFields.map(({ field, label, min, max, defaultValue }) => (
                                <StudioSlider
                                  key={field}
                                  label={t(label)}
                                  ariaLabel={`${slot.assetName || ''} ${t(label)}`}
                                  value={referenceNumericValue(slot, field)}
                                  min={min}
                                  max={max}
                                  step={0.05}
                                  defaultValue={defaultValue}
                                  onChange={nextVal => updateSlot(index, { [field]: Math.max(min, Math.min(max, nextVal)) } as Partial<CharacterReferenceSelection>)}
                                />
                              ))}
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {/* 精准参考分区 + 跨模式互通 + 归档/目录管理（单行合一，消除重复「全部」） */}
          <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label={t('参考模式分区')}>
            <button
              type="button"
              role="tab"
              aria-selected={!archived && modeFilter === 'all'}
              onClick={() => { setLibraryView('active'); setModeFilter('all'); setCrossModeOpen(false); }}
              className={`inline-flex h-7.5 shrink-0 items-center gap-1 rounded-xl px-2.5 text-xs font-semibold transition-colors ${
                !archived && modeFilter === 'all'
                  ? 'bg-gray-900 text-white shadow-xs dark:bg-white dark:text-gray-900'
                  : 'appearance-group border border-gray-200/90 bg-white/85 text-gray-600 hover:border-indigo-300 dark:border-gray-800 dark:bg-gray-900/75 dark:text-gray-300'
              }`}
            >
              <span>{t('全部')}</span>
              {activeAssets.length > 0 && <span className="font-mono text-[11px] opacity-70">{activeAssets.length}</span>}
            </button>
            {!styleOnly && REFERENCE_MODE_META.map(({ value, shortLabel, Icon }) => {
              const selected = !archived && modeFilter === value;
              const count = modeCounts[value];
              const blocked = value === 'costume' && !supportsOutfitReferences;
              return (
                <button
                  key={value}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => { setLibraryView('active'); setModeFilter(value); }}
                  className={`inline-flex h-7.5 shrink-0 items-center gap-1 rounded-xl px-2 text-xs font-semibold transition-colors ${
                    selected
                      ? 'bg-indigo-600 text-white shadow-xs dark:bg-indigo-500'
                      : 'appearance-group border border-gray-200/90 bg-white/85 text-gray-600 hover:border-indigo-300 dark:border-gray-800 dark:bg-gray-900/75 dark:text-gray-300'
                  } ${blocked && !selected ? 'opacity-60' : ''}`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{t(shortLabel)}</span>
                  {count > 0 && <span className="font-mono text-[11px] opacity-75">{count}</span>}
                </button>
              );
            })}

            {!archived && modeFilter !== 'all' && (
              <button
                type="button"
                aria-pressed={crossModeOpen}
                onClick={() => setCrossModeOpen(v => !v)}
                title={crossModeOpen ? t('关闭跨模式互通') : t('打开跨模式互通')}
                className={`inline-flex h-7.5 shrink-0 items-center gap-1 rounded-xl border px-2 text-xs font-semibold transition-colors ${
                  crossModeOpen
                    ? 'border-indigo-500 bg-indigo-50 text-indigo-700 dark:border-indigo-500/70 dark:bg-indigo-950/60 dark:text-indigo-300'
                    : 'appearance-group border-gray-200/90 bg-white/85 text-gray-500 hover:border-indigo-300 hover:text-indigo-600 dark:border-gray-800 dark:bg-gray-900/75 dark:text-gray-400'
                }`}
              >
                {crossModeOpen ? <DoorOpen className="h-3.5 w-3.5" aria-hidden="true" /> : <DoorClosed className="h-3.5 w-3.5" aria-hidden="true" />}
                <span>{t('互通')}</span>
              </button>
            )}

            <div className="ml-auto flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                role="tab"
                aria-selected={archived}
                onClick={() => setLibraryView(archived ? 'active' : 'archived')}
                className={`inline-flex h-7.5 shrink-0 items-center gap-1 rounded-xl px-2 text-xs font-semibold transition-colors ${
                  archived
                    ? 'bg-indigo-600 text-white shadow-xs dark:bg-indigo-500'
                    : 'appearance-group border border-gray-200/90 bg-white/85 text-gray-500 hover:border-indigo-300 hover:text-indigo-600 dark:border-gray-800 dark:bg-gray-900/75 dark:text-gray-400'
                }`}
              >
                <Archive className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{t('已归档')}</span>
                {archivedCount > 0 && <span className="font-mono text-[11px] opacity-75">{archivedCount}</span>}
              </button>
              <ReferenceColumnsPicker size="md" />
              <button
                type="button"
                disabled={!folderStore.ready}
                onClick={() => setFolderDialog(true)}
                aria-label={t('整理目录')}
                title={t('整理目录')}
                className="appearance-group flex h-7.5 w-7.5 shrink-0 items-center justify-center rounded-xl border border-gray-200/90 bg-white/85 text-gray-500 transition-colors hover:border-indigo-300 hover:text-indigo-600 disabled:opacity-40 dark:border-gray-800 dark:bg-gray-900/75 dark:text-gray-400"
              >
                <FolderKanban className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* 仅在用户建了自定义目录且非归档时展示轻量目录筛选胶囊 */}
          {!archived && folderStore.ready && folderTree.length > 0 && (
            <div className="ref-pill-strip" role="tablist" aria-label={t('按目录筛选')}>
              <button
                type="button"
                role="tab"
                aria-selected={folderFilter === REFERENCE_FOLDER_ALL}
                onClick={() => setFolderFilter(REFERENCE_FOLDER_ALL)}
                className={`inline-flex h-6.5 shrink-0 items-center rounded-full px-2.5 text-[11px] font-medium transition-colors ${
                  folderFilter === REFERENCE_FOLDER_ALL
                    ? 'bg-indigo-600 text-white dark:bg-indigo-500'
                    : 'appearance-group border border-gray-200/90 bg-white/80 text-gray-600 hover:border-indigo-300 dark:border-gray-800 dark:bg-gray-900/70 dark:text-gray-300'
                }`}
              >
                {t('全部目录')}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={folderFilter === REFERENCE_FOLDER_NONE}
                onClick={() => setFolderFilter(REFERENCE_FOLDER_NONE)}
                className={`inline-flex h-6.5 shrink-0 items-center rounded-full px-2.5 text-[11px] font-medium transition-colors ${
                  folderFilter === REFERENCE_FOLDER_NONE
                    ? 'bg-indigo-600 text-white dark:bg-indigo-500'
                    : 'appearance-group border border-gray-200/90 bg-white/80 text-gray-600 hover:border-indigo-300 dark:border-gray-800 dark:bg-gray-900/70 dark:text-gray-300'
                }`}
              >
                {t('未归类')}
              </button>
              {folderTree.map(node => (
                <button
                  key={node.id}
                  type="button"
                  role="tab"
                  aria-selected={folderFilter === node.id}
                  onClick={() => setFolderFilter(node.id)}
                  className={`inline-flex h-6.5 shrink-0 items-center gap-1 rounded-full px-2.5 text-[11px] font-medium transition-colors ${
                    folderFilter === node.id
                      ? 'bg-indigo-600 text-white dark:bg-indigo-500'
                      : 'appearance-group border border-gray-200/90 bg-white/80 text-gray-600 hover:border-indigo-300 dark:border-gray-800 dark:bg-gray-900/70 dark:text-gray-300'
                  }`}
                >
                  <FolderOpen className="h-3 w-3 shrink-0 opacity-75" aria-hidden="true" />
                  <span className="max-w-28 truncate">{node.name}</span>
                </button>
              ))}
            </div>
          )}

          {/* 资料库画廊（全站同构列表） */}
          {loadError && (
            <p role="alert" className="flex items-center gap-2 text-xs text-red-600">
              <span>{t('资料库加载失败')}</span>
              <button type="button" disabled={loading} onClick={() => void load()} className="rounded-md px-2 py-1 font-bold hover:bg-red-50 disabled:opacity-40">
                {t('重试')}
              </button>
            </p>
          )}

          {!loaded ? (
            loading ? <PageSpinner /> : null
          ) : loading && !allAssets.length ? (
            <PageSpinner />
          ) : filteredAssets.length > 0 ? (
            <>
              {loading && <InlineSpinner className="w-full" />}
              <ReferenceGalleryGrid
                items={filteredAssets}
                resetKey={`cr:${libraryView}:${modeFilter}:${crossModeOpen ? 'open' : 'closed'}:${folderFilter}:${search}`}
                ratioNamespace="character-ref"
                renderCard={(asset, ratio, onRatio) => {
                  const slotNumbers = slotIndexMap.get(asset.id) || [];
                  const selected = slotNumbers.length > 0;
                  const assetModes = getReferenceAssetModes(folderStore.state, asset.id);
                  const activeSingleMode = !archived && modeFilter !== 'all' ? modeFilter : null;
                  const isCrossBorrowed = Boolean(activeSingleMode && !assetModes.includes(activeSingleMode));
                  const showModeIcons = !styleOnly && !archived && (modeFilter === 'all' || isCrossBorrowed) && assetModes.length > 0;

                  return (
                    <ReferenceGalleryCard
                      id={asset.id}
                      name={asset.name}
                      imageUrl={asset.thumbnailUrl || asset.originalImageUrl}
                      ratio={ratio}
                      onImageRatio={onRatio}
                      slotNumbers={slotNumbers}
                      selected={selected}
                      dimmed={isCrossBorrowed && !selected}
                      topLeftBadge={showModeIcons ? (
                        <span className="inline-flex items-center gap-0.5 rounded-full bg-black/55 px-1.5 py-0.5 text-white">
                          {assetModes.slice(0, 3).map(mode => {
                            const Icon = getReferenceModeMeta(mode).Icon;
                            return <Icon key={mode} className="h-2.5 w-2.5" aria-hidden="true" />;
                          })}
                        </span>
                      ) : undefined}
                      extraHoverActions={isCrossBorrowed && activeSingleMode ? (
                        <button
                          type="button"
                          onClick={event => { event.stopPropagation(); void assignModeToAsset(asset.id, activeSingleMode, true); }}
                          aria-label={t('归入当前模式')}
                          title={t('归入当前模式')}
                          className={`hover-reveal-md ${IMAGE_CARD_ACTION_CLASS} inline-flex shrink-0 items-center justify-center transition`}
                        >
                          <FolderPlus className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      ) : undefined}
                      onSelect={() => archived ? setDetail(asset) : addAsset(asset)}
                      onOpenDetail={() => setDetail(asset)}
                    />
                  );
                }}
              />
            </>
          ) : (
            <div className="flex min-h-44 flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-gray-200/90 py-8 text-center dark:border-gray-800">
              <ImagePlus className="h-7 w-7 text-gray-300 dark:text-gray-700" aria-hidden="true" />
              <p className="text-xs font-semibold text-gray-500 dark:text-gray-400">
                {archived ? t('无已归档参考') : t('暂无参考图')}
              </p>
              {!archived && modeFilter !== 'all' && !crossModeOpen && activeAssets.length > 0 && (
                <button
                  type="button"
                  onClick={() => setCrossModeOpen(true)}
                  className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-indigo-300 bg-indigo-50/70 px-3 text-xs font-semibold text-indigo-700 hover:bg-indigo-100/70 dark:border-indigo-700 dark:bg-indigo-950/50 dark:text-indigo-300"
                >
                  <DoorOpen className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{t('从全库借用')}</span>
                </button>
              )}
            </div>
          )}
        </>
      )}

      <ReferenceFolderDialog store={folderStore} open={folderDialog} onClose={() => setFolderDialog(false)} notify={notify} />
    </div>
  );
};
