import { confirmationCostScope } from '../services/dailyConfirmation';
import { t, useLanguage, getLanguage } from '../services/i18n';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive, ArchiveRestore, ArrowDown, ArrowUp, BookmarkPlus, Check, ChevronDown, ChevronUp, Clipboard,
  CopyPlus, Download, FileUp, GripVertical, ImagePlus, Layers, Pencil, Plus, RefreshCw,
  Search, Sparkles, Trash2, Upload, X,
} from 'lucide-react';
import { ImageEditOperation, NAIParams, VibeAsset, VibeGroup, VibeSelection } from '../types';
import type { ExportReceipt } from '../services/exportLocation';
import { vibeService } from '../services/vibeService';
import { subscribeWorkspaceSync } from '../services/workspaceSync';
import { VIBE_MAX_SLOTS, normalizeVibeSelections, resolveVibeSlots } from '../services/vibeUtils';
import { defaultVibeInformation, vibeBaseModel, vibeStrength } from '../services/vibeProtocol.mjs';
import { useAnlasBudget } from '../services/anlasBudget';
import { useNovelaiUsage } from '../services/naiUsage';
import { getRuntimeNaiModelInfo } from '../services/naiModels';
import { useNaiRuntime } from '../services/naiRuntime';
import { useConfirmDialog } from './ConfirmDialog';
import { SmartImage } from './SmartImage';
import { InlineSpinner, PageSpinner, ToolbarButton } from './DesignSystem';
import { getDirectoryDescendantIds } from '../services/directoryTree.mjs';
import { getReferenceFolderIds } from '../services/referenceFolders';
import { useReferenceFolders } from '../services/useReferenceFolders';
import { referenceDisplayName } from '../services/referenceNaming';
import { ReferenceFolderChecklist, ReferenceFolderDialog, REFERENCE_FOLDER_ALL, REFERENCE_FOLDER_NONE } from './ReferenceFolderControls';
import { getPastedImageFile, isTextPasteTarget, readClipboardImage } from '../services/imageClipboard';
import { ReferenceUsageNotice } from './ReferenceUsageNotice';
import {
  EMPTY_REFERENCE_USAGE, collectVibeDraftUsage, formatReferenceSources,
  hasReferenceUsage, isReferenceBlockConflict, mergeReferenceUsage, type ReferenceUsageReport,
} from '../services/referenceDraftUsage';
import {
  InspectorDefaultsSection, ReferenceDirectoryBar, ReferenceGalleryCard, ReferenceGalleryGrid,
  ReferenceInspectorShell, StudioSlider, type ReferenceLibraryView,
} from './reference/ReferenceStudioShared';

interface VibeManagerProps {
  params: NAIParams;
  setParams: (params: NAIParams) => void;
  markChange: () => void;
  apiKey: string;
  notify: (message: string, type?: 'success' | 'error') => void;
  operation?: ImageEditOperation;
  /** 是否处于当前激活页签（默认 true）。即使为 false，仍保持后台 embedded 导入与切模型复用副作用。 */
  active?: boolean;
  /** 由 ReferenceWorkspace 注入的顶栏左侧切换与右侧锁定控件，与搜索/入库同行排布。 */
  headerLeft?: React.ReactNode;
  headerRight?: React.ReactNode;
}

const emptyVibes = (): NonNullable<NAIParams['vibes']> => ({
  enabled: false,
  normalizeStrengths: true,
  slots: [],
});

const buildVibeForceDeleteMessage = (
  report: ReferenceUsageReport,
  asset: VibeAsset,
  encoding?: VibeAsset['encodings'][number],
  fallbackReason?: string,
) => {
  const lines: string[] = [];
  if (report.sources.length) lines.push(t('当前仍被引用：{0}', [formatReferenceSources(report.sources)]));
  if (report.unreadableSources.length) lines.push(t('无法核对引用：{0}', [formatReferenceSources(report.unreadableSources)]));
  if (!lines.length && fallbackReason) lines.push(fallbackReason);
  lines.push(encoding
    ? t('继续删除将永久移除这份编码（原图和其他编码保留）且无法恢复；已生成的历史图片会保留，但上述引用处将无法再使用这份编码。')
    : t('继续删除将永久移除原图及全部 {0} 份编码且无法恢复；已生成的历史图片会保留，但上述引用处将无法再使用此参考。', [asset.encodings.length]));
  return lines.join('\n\n');
};

export const VibeManager: React.FC<VibeManagerProps> = ({
  params, setParams, markChange, apiKey, notify, operation, active = true, headerLeft, headerRight,
}) => {
  useLanguage();
  const confirmAction = useConfirmDialog();
  const runtime = useNaiRuntime();
  const encodingCost = runtime.billing.vibeEncodingCost;
  const model = vibeBaseModel(params.model);
  const modelInfo = getRuntimeNaiModelInfo(params.model, runtime);
  const modelLabel = modelInfo.label || model;
  const defaultInformation = defaultVibeInformation(model);
  const anlasBudget = useAnlasBudget();
  const { refreshIfStale: refreshUsageIfStale } = useNovelaiUsage();
  const imageInputRef = useRef<HTMLInputElement>(null);
  const vibeInputRef = useRef<HTMLInputElement>(null);
  const sessionRef = useRef(0);

  const [allAssets, setAssets] = useState<VibeAsset[]>([]);
  const [groups, setGroups] = useState<VibeGroup[]>([]);
  const [detail, setDetail] = useState<VibeAsset | null>(null);
  const [search, setSearch] = useState('');
  const [libraryView, setLibraryView] = useState<ReferenceLibraryView>('active');
  const [slotsCollapsed, setSlotsCollapsed] = useState(false);
  const [saveGroupOpen, setSaveGroupOpen] = useState(false);
  const [dragOver, setDragOver] = useState(false);

  const [loading, setLoading] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [groupsLoading, setGroupsLoading] = useState(true);
  const [groupsLoaded, setGroupsLoaded] = useState(false);
  const [groupsError, setGroupsError] = useState(false);
  const [busyId, setBusyId] = useState('');
  const [exportingId, setExportingId] = useState('');
  const exportLock = useRef(false);
  const [deletingId, setDeletingId] = useState('');
  const deleteLock = useRef(false);
  const encodingLock = useRef(false);
  const imageImportLock = useRef(false);
  const latestDetailId = useRef(detail?.id);
  latestDetailId.current = detail?.id;

  const [refUsage, setRefUsage] = useState<{ id: string; loading: boolean; error: boolean; report: ReferenceUsageReport }>({
    id: '', loading: false, error: false, report: EMPTY_REFERENCE_USAGE,
  });
  const refUsageSeq = useRef(0);

  const loadDetailReferences = async (assetId: string) => {
    const seq = ++refUsageSeq.current;
    if (typeof vibeService.references !== 'function') {
      setRefUsage({ id: assetId, loading: false, error: false, report: EMPTY_REFERENCE_USAGE });
      return;
    }
    setRefUsage(current => ({ id: assetId, loading: true, error: false, report: current.id === assetId ? current.report : EMPTY_REFERENCE_USAGE }));
    try {
      const report = await vibeService.references(assetId);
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
    return mergeReferenceUsage(serverReport, collectVibeDraftUsage(params, detail));
  }, [detail, params, refUsage]);

  const folderStore = useReferenceFolders('vibe', active);
  const [folderFilter, setFolderFilter] = useState<string>(REFERENCE_FOLDER_ALL);
  const [folderDialog, setFolderDialog] = useState(false);

  const archived = libraryView === 'archived';
  const folderScope = useMemo(
    () => folderFilter === REFERENCE_FOLDER_ALL || folderFilter === REFERENCE_FOLDER_NONE
      ? null : getDirectoryDescendantIds(folderStore.state.folders, folderFilter),
    [folderFilter, folderStore.state.folders],
  );

  const latestParams = useRef(params);
  const latestApiKey = useRef(apiKey);
  useEffect(() => { latestApiKey.current = apiKey; }, [apiKey]);
  const selectionRevision = useRef(0);
  useEffect(() => { latestParams.current = params; selectionRevision.current++; }, [params, apiKey]);

  const [information, setInformation] = useState(defaultInformation);
  const [addEncodingOpen, setAddEncodingOpen] = useState(false);
  const [metadataRetry, setMetadataRetry] = useState(0);
  useEffect(() => { setInformation(defaultInformation); }, [model]);
  useEffect(() => { setAddEncodingOpen(false); }, [detail?.id]);

  // 打开「新增编码」时自动挑一个当前模型尚未编过的常用提取量，避免重复建议已有档位
  const openAddEncoding = (asset: VibeAsset) => {
    const existingValues = new Set(
      asset.encodings
        .filter(item => item.model === model && item.informationKnown !== false && !item.parameters?.mask)
        .map(item => Number(item.informationExtracted.toFixed(2))),
    );
    const candidates = [defaultInformation, 1, 0.7, 0.5, 0.4, 0.85, 0.3];
    const suggested = candidates.find(v => !existingValues.has(Number(v.toFixed(2)))) ?? defaultInformation;
    setInformation(suggested);
    setAddEncodingOpen(true);
  };

  // 直接选用当前模型已有的一份永久编码（零扣费）
  const applyExistingEncoding = (asset: VibeAsset, encoding: VibeAsset['encodings'][number]) => {
    const current = latestParams.current.vibes || emptyVibes();
    const existingIndex = current.slots.findIndex(slot => slot.vibeId === asset.id);
    if (existingIndex >= 0) {
      const slots = current.slots.map((slot, idx) => idx === existingIndex
        ? { ...slot, encodingId: encoding.id, informationExtracted: encoding.informationExtracted, informationKnown: encoding.informationKnown }
        : slot);
      updateVibes({ ...current, enabled: true, sourceGroupId: undefined, sourceGroupName: undefined, slots });
      return;
    }
    if (current.slots.length >= maxSlots) {
      notify(`一次最多启用 ${maxSlots} 个氛围参考`, 'error');
      return;
    }
    updateVibes({
      ...current,
      enabled: true,
      sourceGroupId: undefined,
      sourceGroupName: undefined,
      slots: [...current.slots, {
        vibeId: asset.id,
        vibeName: asset.name,
        encodingId: encoding.id,
        informationExtracted: encoding.informationExtracted,
        informationKnown: encoding.informationKnown,
        strength: asset.defaultStrength ?? 0.6,
      }],
    });
  };
  const [groupName, setGroupName] = useState('');
  const [importMode, setImportMode] = useState<'append' | 'replace'>('append');
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [editingGroupId, setEditingGroupId] = useState('');
  const [editingGroupName, setEditingGroupName] = useState('');

  const vibes = params.vibes || emptyVibes();
  const maxSlots = VIBE_MAX_SLOTS;
  const normalized = useMemo(
    () => normalizeVibeSelections(vibes.slots, vibes.normalizeStrengths),
    [vibes.normalizeStrengths, vibes.slots],
  );
  const total = normalized.reduce((sum, slot) => sum + Math.abs(slot.effectiveStrength ?? slot.strength), 0);

  // 切离当前页签时更新会话号并关闭内联详情
  useEffect(() => {
    if (!active) {
      sessionRef.current++;
      setDetail(null);
      return;
    }
    const session = ++sessionRef.current;
    return () => { if (sessionRef.current === session) sessionRef.current++; };
  }, [active]);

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

  const updateVibes = (next: NonNullable<NAIParams['vibes']>) => {
    selectionRevision.current++;
    const current = latestParams.current;
    const disablesCharRef = Boolean(next.enabled && next.slots.length && current.characterReferences);
    const charRefWasEffective = Boolean(current.characterReferences?.enabled && current.characterReferences.slots.length);
    const updated = {
      ...current,
      vibes: { ...next, slots: next.slots.map(slot => ({ ...slot })) },
      characterReferences: disablesCharRef && current.characterReferences
        ? { ...current.characterReferences, enabled: false }
        : current.characterReferences,
    };
    latestParams.current = updated;
    setParams(updated);
    markChange();
    if (disablesCharRef && charRefWasEffective && next.slots.length > (current.vibes?.slots.length ?? 0)) {
      notify(t('已关闭精准参考：精准参考和氛围参考不能同时启用'));
    }
  };

  // 外部 PNG 嵌入编码自动免费落库（始终保活）
  useEffect(() => {
    if (!params.vibes?.embedded) { setBusyId(current => current === 'metadata' ? '' : current); return; }
    const embedded = params.vibes.embedded;
    const importedSlots = params.vibes.slots;
    let mounted = true;
    setBusyId('metadata');
    void vibeService.resolveParams(params).then(resolved => {
      const current = latestParams.current.vibes;
      if (!mounted || current?.embedded !== embedded) return;
      updateVibes({
        ...current,
        embedded: undefined,
        slots: JSON.stringify(current.slots) === JSON.stringify(importedSlots) ? resolved.vibes!.slots : current.slots,
      });
    }).catch(error => { if (mounted) notify(error.message || '氛围参考导入失败', 'error'); })
      .finally(() => { if (mounted) setBusyId(''); });
    return () => { mounted = false; };
  }, [params.vibes?.embedded, metadataRetry]);

  // 切换模型只复用同参数的已有编码；缺少的留给创作者主动处理，不付费补齐。
  useEffect(() => {
    if (!active && !params.vibes?.slots.length) return;
    const selected = params.vibes;
    let mounted = true;
    void Promise.all([vibeService.list('', false), vibeService.list('', true)]).then(lists => {
      if (!mounted || latestParams.current.vibes !== selected || !selected) return;
      const items = lists.flat();
      const slots = resolveVibeSlots(selected.slots, items, model);
      if (slots.some((slot, index) => slot !== selected.slots[index])) updateVibes({ ...selected, slots });
    }).catch(() => { /* 实际查看资料库时沿用统一加载错误提示。 */ });
    return () => { mounted = false; };
  }, [model]);

  useEffect(() => {
    if (!params.vibes?.slots.length || !allAssets.length) return;
    const slots = resolveVibeSlots(params.vibes.slots, allAssets, model);
    if (slots.some((slot, index) => slot !== params.vibes!.slots[index])) updateVibes({ ...params.vibes, slots });
  }, [model, allAssets, params.vibes]);

  const loadSeqRef = useRef(0);
  const load = async () => {
    const seq = ++loadSeqRef.current;
    setLoading(true);
    setGroupsLoading(true);
    await Promise.all([
      Promise.all([vibeService.list('', false), vibeService.list('', true)]).then(([activeItems, archivedItems]) => {
        if (seq !== loadSeqRef.current) return;
        const items = [...new Map([...archivedItems, ...activeItems].map(asset => [asset.id, asset])).values()];
        setAssets(items);
        setLoaded(true);
        setLoadError(false);
        setDetail(current => current ? items.find(asset => asset.id === current.id) || current : null);
      }).catch(error => {
        if (seq === loadSeqRef.current) { setLoadError(true); notify(error.message || '资料库加载失败', 'error'); }
      }).finally(() => { if (seq === loadSeqRef.current) setLoading(false); }),
      vibeService.listGroups().then(nextGroups => {
        if (seq !== loadSeqRef.current) return;
        setGroups(nextGroups);
        setGroupsLoaded(true);
        setGroupsError(false);
      }).catch(error => {
        if (seq === loadSeqRef.current) { setGroupsError(true); notify(error.message || '组合加载失败', 'error'); }
      }).finally(() => { if (seq === loadSeqRef.current) setGroupsLoading(false); }),
    ]);
  };

  const loadRef = useRef(load);
  loadRef.current = load;

  useEffect(() => {
    if (!active) return;
    void load();
    return () => { loadSeqRef.current++; };
  }, [active]);

  // 跨标签（多个实验室草稿）及跨窗口同步氛围参考与组合变动。
  useEffect(() => {
    if (!active) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const unsubscribe = subscribeWorkspaceSync('vibes', () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => { void loadRef.current(); }, 120);
    }, { includeSelf: true });
    return () => {
      unsubscribe();
      if (timer) clearTimeout(timer);
    };
  }, [active]);

  const encode = async (asset: VibeAsset, value: number) => {
    const session = sessionRef.current;
    const fixed = value;
    const existing = asset.encodings.find(item => item.model === model && item.informationKnown !== false && !item.parameters?.mask && item.informationExtracted === fixed);
    if (existing) {
      notify('该提取量已有编码，已直接复用');
      return existing;
    }
    if (!asset.hasOriginal) {
      notify('这个氛围参考不含原图，无法追加新的提取量', 'error');
      return null;
    }
    if (!apiKey) {
      notify('请先在全局设置中填写 NovelAI API Key', 'error');
      return null;
    }
    await refreshUsageIfStale();
    if (session !== sessionRef.current || latestApiKey.current !== apiKey || encodingLock.current) return null;
    encodingLock.current = true;
    setBusyId(asset.id);
    try {
      const accepted = await confirmAction({
        rememberKey: 'vibe.encode',
        rememberScope: confirmationCostScope(apiKey, encodingCost, 1, anlasBudget.remaining, [model, fixed]),
        title: '生成永久氛围参考',
        message: `模型：${modelLabel}\n信息提取量：${fixed.toFixed(2)}\n本次估算：${encodingCost} Anlas\n本地预算：${anlasBudget.remaining} → ${Math.max(0, anlasBudget.remaining - encodingCost)}\n\n编码永久复用。`,
        confirmLabel: `支付 ${encodingCost} Anlas 并生成`,
      });
      if (!accepted || session !== sessionRef.current || latestApiKey.current !== apiKey || vibeBaseModel(latestParams.current.model) !== model) return null;
      const result = await vibeService.encode(asset.id, fixed, apiKey, model);
      if (session !== sessionRef.current) return null;
      setAssets(items => items.map(item => item.id === asset.id ? result.item : item));
      setDetail(current => current?.id === asset.id ? result.item : current);
      notify(result.duplicate ? '已有相同编码，未重复扣费' : '永久氛围参考编码已保存');
      return result.item.encodings.find(item => item.model === model && item.informationKnown !== false && item.informationExtracted === fixed) || null;
    } catch (error: any) {
      notify(error.message || '氛围参考编码失败', 'error');
      return null;
    } finally { encodingLock.current = false; setBusyId(''); }
  };

  const addAsset = async (asset: VibeAsset) => {
    if (encodingLock.current) return;
    const session = sessionRef.current;
    const revision = selectionRevision.current;
    if (vibes.slots.some(slot => slot.vibeId === asset.id)) {
      updateVibes({ ...vibes, slots: vibes.slots.filter(slot => slot.vibeId !== asset.id), enabled: vibes.slots.length > 1 });
      return;
    }
    if (vibes.slots.length >= maxSlots) {
      notify(`一次最多启用 ${maxSlots} 个氛围参考`, 'error');
      return;
    }
    const usableEncodings = asset.encodings.filter(item => item.model === model);
    let encoding: typeof usableEncodings[number] | undefined = usableEncodings.find(item => item.informationExtracted === defaultInformation) || usableEncodings[0];
    if (!encoding) encoding = await encode(asset, defaultInformation) || undefined;
    if (!encoding) return;
    if (session !== sessionRef.current || revision !== selectionRevision.current) {
      notify('编码已保存，当前选择已变化，请重新选择该氛围参考');
      return;
    }
    const current = latestParams.current.vibes || emptyVibes();
    updateVibes({
      ...current,
      enabled: true,
      sourceGroupId: undefined,
      sourceGroupName: undefined,
      slots: [...current.slots, {
        vibeId: asset.id,
        vibeName: asset.name,
        encodingId: encoding.id,
        informationExtracted: encoding.informationExtracted,
        informationKnown: encoding.informationKnown,
        strength: asset.defaultStrength ?? 0.6,
      }],
    });
  };

  const handleImage = async (source?: File | (() => Promise<File>)) => {
    if (!source || imageImportLock.current || busyId || encodingLock.current || deleteLock.current || exportLock.current) return;
    const session = sessionRef.current;
    const revision = selectionRevision.current;
    const isCurrent = () => session === sessionRef.current;
    imageImportLock.current = true;
    setBusyId(typeof source === 'function' ? 'paste' : 'upload');
    try {
      const file = typeof source === 'function' ? await source() : source;
      if (!isCurrent() || revision !== selectionRevision.current) return;
      const name = referenceDisplayName(file.name, t('氛围参考'));
      const result = await vibeService.create(file, name);
      if (!isCurrent()) return;
      setAssets(items => [result.item, ...items.filter(item => item.id !== result.item.id)]);
      if (revision !== selectionRevision.current) { notify('资料已导入，当前选择已变化，请从资料库取用'); return; }
      setDetail(result.item);
      if (result.item.encodings.length) notify('已找到相同图片，直接打开现有氛围参考');
      else await encode(result.item, defaultInformation);
    } catch (error: any) { if (isCurrent()) notify(error.message || '图片导入失败', 'error'); }
    finally { imageImportLock.current = false; setBusyId(''); if (imageInputRef.current) imageInputRef.current.value = ''; }
  };

  const handlePaste = (event: React.ClipboardEvent<HTMLDivElement>) => {
    if (event.defaultPrevented || isTextPasteTarget(event.target) || document.querySelector('[role="dialog"][aria-modal="true"]')) return;
    const file = getPastedImageFile(event.clipboardData);
    if (!file) return;
    event.preventDefault();
    event.stopPropagation();
    void handleImage(file);
  };

  const handleImport = async (file?: File) => {
    if (!file) return;
    const session = sessionRef.current;
    const revision = selectionRevision.current;
    setBusyId('import');
    try {
      const result = await vibeService.importFile(file, model);
      if (session !== sessionRef.current) return;
      await load();
      if (session !== sessionRef.current) return;
      if (revision !== selectionRevision.current) { notify('资料已导入，当前选择已变化，请从资料库取用'); return; }
      if (result.slots) {
        const current = latestParams.current.vibes || emptyVibes();
        const slots = importMode === 'append' ? [...current.slots, ...result.slots] : result.slots;
        if (slots.length > maxSlots) { notify('资料已导入，当前组合超过 16 项，请先调整选择', 'error'); return; }
        updateVibes({ enabled: true, normalizeStrengths: current.slots.length && importMode === 'append' ? current.normalizeStrengths : result.normalizeStrengths, slots });
        setGroupName(file.name.replace(/\.[^.]+$/, ''));
      } else setDetail(result.item);
      notify(`已导入 ${result.imported} 个编码，不产生 Anlas 费用`);
    } catch (error: any) { notify(error.message || '导入失败', 'error'); }
    finally { setBusyId(''); if (vibeInputRef.current) vibeInputRef.current.value = ''; }
  };

  const handleDrop = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragOver(false);
    const files = Array.from(event.dataTransfer.files);
    const vibeFile = files.find(f => /\.(naiv4vibe|naiv4vibeBundle)$/i.test(f.name));
    if (vibeFile) { void handleImport(vibeFile); return; }
    const imageFile = files.find(f => f.type.startsWith('image/'));
    if (imageFile) void handleImage(imageFile);
  };

  const updateSlot = (index: number, patch: Partial<VibeSelection>) => {
    const slots = vibes.slots.map((slot, slotIndex) => slotIndex === index ? { ...slot, ...patch } : slot);
    updateVibes({ ...vibes, slots, enabled: slots.length > 0, sourceGroupId: undefined, sourceGroupName: undefined });
  };

  const removeSlot = (index: number) => {
    const slots = vibes.slots.filter((_, slotIndex) => slotIndex !== index);
    updateVibes({ ...vibes, slots, enabled: slots.length > 0, sourceGroupId: undefined, sourceGroupName: undefined });
  };

  const moveSlot = (from: number, to: number) => {
    if (from === to || to < 0 || to >= vibes.slots.length) return;
    const slots = [...vibes.slots];
    const [moved] = slots.splice(from, 1);
    slots.splice(to, 0, moved);
    updateVibes({ ...vibes, slots, sourceGroupId: undefined, sourceGroupName: undefined });
  };

  const saveGroup = async () => {
    const name = groupName.trim();
    if (!name || !vibes.slots.length) return;
    try {
      const group = await vibeService.createGroup(name, vibes.slots, vibes.normalizeStrengths);
      setGroups(items => [group.item || group, ...items]);
      setGroupName('');
      setSaveGroupOpen(false);
      notify('氛围参考组合已保存');
    } catch (error: any) { notify(error.message || '组合保存失败', 'error'); }
  };

  const exportFile = async (id: string, download: () => Promise<ExportReceipt>) => {
    if (exportLock.current || deleteLock.current) return;
    exportLock.current = true; setExportingId(id);
    try {
      const receipt = await download();
      if (receipt.cancelled) return;
      if (receipt.saved) notify(t('氛围参考文件已保存'), 'success');
      else if (receipt.browserDownload) notify(t('已开始下载氛围参考文件'));
      else throw new Error(t('导出文件未写入'));
    } catch (error) { if (!(error instanceof DOMException && error.name === 'AbortError')) notify(error instanceof Error ? error.message : '导出失败', 'error'); }
    finally { exportLock.current = false; setExportingId(''); }
  };

  const deleteArchived = async (asset: VibeAsset, encoding?: VibeAsset['encodings'][number]) => {
    if (!asset.archived || deleteLock.current || exportLock.current || busyId) return;
    const session = sessionRef.current;
    deleteLock.current = true; setDeletingId(encoding?.id || asset.id);
    const readServerReport = async (): Promise<ReferenceUsageReport> => {
      if (!encoding && refUsage.id === asset.id && !refUsage.loading && !refUsage.error) return refUsage.report;
      if (typeof vibeService.references !== 'function') return EMPTY_REFERENCE_USAGE;
      try { return (await vibeService.references(asset.id, encoding?.id)) || EMPTY_REFERENCE_USAGE; }
      catch { return EMPTY_REFERENCE_USAGE; }
    };
    const confirmForced = (report: ReferenceUsageReport, fallbackReason?: string) => confirmAction({
      title: encoding ? t('仍要永久删除这份编码？') : t('仍要永久删除“{0}”？', [asset.name]),
      message: buildVibeForceDeleteMessage(report, asset, encoding, fallbackReason),
      confirmLabel: t('确认永久删除'), tone: 'danger',
    });
    const runDelete = async (force: boolean) => {
      const clearCurrentSlots = () => {
        const current = latestParams.current.vibes;
        if (!current?.slots.length) return;
        const knownEncodings = new Set(asset.encodings.map(item => item.id));
        const slots = current.slots.filter(slot => !(slot.vibeId === asset.id && (!encoding || !knownEncodings.has(slot.encodingId) || slot.encodingId === encoding.id)));
        if (slots.length !== current.slots.length) {
          updateVibes({ ...current, slots, enabled: current.enabled && slots.length > 0, sourceGroupId: undefined, sourceGroupName: undefined });
        }
      };
      if (encoding) {
        const result = force ? await vibeService.deleteEncoding(asset.id, encoding.id, true) : await vibeService.deleteEncoding(asset.id, encoding.id);
        clearCurrentSlots();
        setAssets(items => items.map(item => item.id === asset.id ? result.item : item));
        setDetail(current => current?.id === asset.id ? result.item : current);
        notify(t('已永久删除编码'));
      } else {
        if (force) await vibeService.delete(asset.id, true);
        else await vibeService.delete(asset.id);
        clearCurrentSlots();
        setAssets(items => items.filter(item => item.id !== asset.id));
        if (session === sessionRef.current && latestDetailId.current === asset.id) setDetail(null);
        notify(t('已永久删除氛围参考'));
      }
    };
    try {
      const serverReport = await readServerReport();
      if (session !== sessionRef.current || latestDetailId.current !== asset.id) return;
      const initialReport = mergeReferenceUsage(serverReport, collectVibeDraftUsage(latestParams.current, asset, encoding?.id));
      let shouldForce = hasReferenceUsage(initialReport);
      const accepted = shouldForce
        ? await confirmForced(initialReport)
        : await confirmAction({
            rememberKey: encoding ? 'vibe-encoding.delete' : 'vibe.delete',
            title: encoding ? t('永久删除这份编码？') : t('永久删除“{0}”？', [asset.name]),
            message: encoding
              ? t('将永久删除这份编码，原图和其他编码保留。此操作无法恢复，重新编码可能产生费用。')
              : t('将永久删除原图及全部 {0} 份编码，无法恢复。', [asset.encodings.length]),
            confirmLabel: t('永久删除'), tone: 'danger',
          });
      if (!accepted || session !== sessionRef.current || latestDetailId.current !== asset.id) return;
      const latestLocal = collectVibeDraftUsage(latestParams.current, asset, encoding?.id);
      if (!shouldForce && hasReferenceUsage(latestLocal)) {
        const forceAccepted = await confirmForced(latestLocal);
        if (!forceAccepted || session !== sessionRef.current || latestDetailId.current !== asset.id) return;
        shouldForce = true;
      }
      try {
        await runDelete(shouldForce);
      } catch (error) {
        if (!shouldForce && isReferenceBlockConflict(error)) {
          let latestServer = EMPTY_REFERENCE_USAGE;
          if (typeof vibeService.references === 'function') {
            try { latestServer = (await vibeService.references(asset.id, encoding?.id)) || EMPTY_REFERENCE_USAGE; }
            catch { latestServer = EMPTY_REFERENCE_USAGE; }
          }
          if (session !== sessionRef.current || latestDetailId.current !== asset.id) return;
          if (!encoding) setRefUsage({ id: asset.id, loading: false, error: false, report: latestServer });
          const conflictReport = mergeReferenceUsage(latestServer, collectVibeDraftUsage(latestParams.current, asset, encoding?.id));
          const forceAccepted = await confirmForced(conflictReport, error instanceof Error ? error.message : undefined);
          if (!forceAccepted || session !== sessionRef.current || latestDetailId.current !== asset.id) return;
          await runDelete(true);
        } else {
          throw error;
        }
      }
    } catch (error) {
      notify(error instanceof Error ? error.message : t('删除失败'), 'error');
      if (error instanceof Error && 'status' in error && error.status === 503) {
        const seq = ++loadSeqRef.current;
        try {
          const lists = await Promise.all([vibeService.list('', false), vibeService.list('', true)]);
          if (seq !== loadSeqRef.current) return;
          const items = [...new Map(lists.flat().map(item => [item.id, item])).values()];
          setAssets(items);
          if (session === sessionRef.current && latestDetailId.current === asset.id) {
            const updated = items.find(item => item.id === asset.id);
            setDetail(current => current?.id === asset.id ? updated || null : current);
            if (!updated) setDetail(null);
          }
        } catch { /* 保留删除错误和当前草稿，不重试删除。 */ }
      }
    }
    finally { deleteLock.current = false; setDeletingId(''); }
  };

  const loadGroup = (group: VibeGroup) => {
    updateVibes({
      enabled: group.slots.length > 0,
      sourceGroupId: group.id,
      sourceGroupName: group.name,
      normalizeStrengths: group.normalizeStrengths,
      slots: resolveVibeSlots(group.slots.map(slot => ({ ...slot })), allAssets, model),
    });
    notify(`已载入组合“${group.name}”`);
  };

  const updateGroup = async (group: VibeGroup, patch: Partial<VibeGroup>) => {
    const next = { ...group, ...patch, updatedAt: Date.now() };
    try {
      await vibeService.updateGroup(next);
      setGroups(items => items.map(item => item.id === group.id ? next : item));
      setEditingGroupId('');
      notify('氛围参考组合已更新');
    } catch (error: any) { notify(error.message || '组合更新失败', 'error'); }
  };

  const archiveDetail = async () => {
    if (!detail) return;
    const accepted = await confirmAction({
      rememberKey: 'vibe.archive',
      title: '归档这个氛围参考？',
      message: t('从列表隐藏，不影响已有引用，随时可恢复或在已归档中永久删除。'),
      confirmLabel: '归档', tone: 'danger',
    });
    if (!accepted) return;
    try { await vibeService.archive(detail.id); setDetail(null); await load(); notify('已归档'); }
    catch (error: any) { notify(error.message || '归档失败', 'error'); }
  };

  const restoreDetail = async () => {
    if (!detail) return;
    try { await vibeService.restore(detail.id); setDetail(null); await load(); notify('已恢复'); }
    catch (error: any) { notify(error.message || '恢复失败', 'error'); }
  };

  const matchesFolder = (assetId: string) => {
    if (folderFilter === REFERENCE_FOLDER_ALL) return true;
    const memberships = getReferenceFolderIds(folderStore.state, assetId);
    if (folderFilter === REFERENCE_FOLDER_NONE) return memberships.length === 0;
    return Boolean(folderScope && memberships.some(id => folderScope.has(id)));
  };

  const archivedCount = useMemo(() => allAssets.filter(asset => asset.archived).length, [allAssets]);
  const filteredAssets = useMemo(() => {
    const keyword = search.trim().toLocaleLowerCase();
    return allAssets.filter(asset =>
      Boolean(asset.archived) === archived
      && (!keyword || asset.name.toLocaleLowerCase().includes(keyword))
      && (archived || matchesFolder(asset.id)),
    );
  }, [allAssets, archived, search, folderFilter, folderScope, folderStore.state]);

  const filteredGroups = useMemo(() => {
    const keyword = search.trim().toLocaleLowerCase();
    return keyword ? groups.filter(group => group.name.toLocaleLowerCase().includes(keyword)) : groups;
  }, [groups, search]);

  const assetById = useMemo(() => new Map(allAssets.map(item => [item.id, item])), [allAssets]);
  const slotIndexMap = useMemo(() => {
    const map = new Map<string, number[]>();
    vibes.slots.forEach((slot, idx) => {
      const list = map.get(slot.vibeId) || [];
      list.push(idx + 1);
      map.set(slot.vibeId, list);
    });
    return map;
  }, [vibes.slots]);

  const hasMissingEncodings = loaded && vibes.slots.some(
    slot => !assetById.get(slot.vibeId)?.encodings.some(item => item.id === slot.encodingId && item.model === model),
  );
  const detailSelected = Boolean(detail && vibes.slots.some(slot => slot.vibeId === detail.id));

  // 编辑模式按官方能力隐藏 Vibe；旧选择保留在草稿中，切回可用模式后可继续使用。
  if ((operation && operation !== 'image-to-image') || !modelInfo.supportsVibes) return null;
  if (!active) return null;

  return (
    <div
      tabIndex={-1}
      onPaste={handlePaste}
      onDragOver={event => { event.preventDefault(); if (!dragOver) setDragOver(true); }}
      onDragLeave={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragOver(false); }}
      onDrop={handleDrop}
      className={`ref-studio rounded-2xl outline-none transition-colors ${dragOver ? 'ref-drop-active p-2 -m-2' : ''}`}
    >
      <input
        aria-label={t('上传氛围参考图片')}
        ref={imageInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="hidden"
        onChange={event => void handleImage(event.target.files?.[0])}
      />
      <input
        aria-label={t('导入氛围参考编码文件')}
        ref={vibeInputRef}
        type="file"
        accept=".naiv4vibe,.naiv4vibeBundle,.png,application/json,image/png"
        className="hidden"
        onChange={event => void handleImport(event.target.files?.[0])}
      />

      {detail ? (
        <ReferenceInspectorShell
          title={detail.name}
          imageUrl={detail.originalImageUrl}
          onBack={() => setDetail(null)}
          onRename={async nextName => {
            const session = sessionRef.current;
            const result = await vibeService.rename(detail.id, nextName, detail.defaultStrength);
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
                  onClick={() => void addAsset(detail)}
                  disabled={busyId === detail.id}
                  className="mobile-touch !h-8 !px-3 text-xs"
                >
                  {detailSelected ? t('移出本次') : t('加入本次')}
                </ToolbarButton>
              )}
              <button
                type="button"
                disabled={Boolean(exportingId || deletingId)}
                onClick={() => void exportFile('asset:' + detail.id, () => vibeService.download(detail))}
                aria-label={exportingId === 'asset:' + detail.id ? t('导出中…') : t('导出全部编码')}
                title={exportingId === 'asset:' + detail.id ? t('导出中…') : t('导出全部编码')}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-gray-200/90 bg-white/85 text-gray-500 transition-colors hover:border-indigo-300 hover:text-indigo-600 disabled:opacity-40 dark:border-gray-800 dark:bg-gray-900/75 dark:text-gray-400"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                disabled={Boolean(deletingId)}
                onClick={() => detail.archived ? void restoreDetail() : void archiveDetail()}
                aria-label={detail.archived ? t('恢复') : t('归档')}
                title={detail.archived ? t('恢复') : t('归档')}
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
          <InspectorDefaultsSection
            key={detail.id}
            strength={detail.defaultStrength}
            strengthMin={-1}
            strengthMax={1}
            allowUnboundedStrength
            onSave={async nextStrength => {
              const session = sessionRef.current;
              const result = await vibeService.rename(detail.id, detail.name, nextStrength);
              if (session !== sessionRef.current) return;
              setDetail(current => current?.id === result.item.id ? result.item : current);
              await load();
            }}
          />

          <div className="py-2.5 first:pt-0 last:pb-0">
            {folderStore.state.folders.length > 0 ? (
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

          {/* 提取量编码（已固化档位支持直接免费选用，新增编码收在右侧开关） */}
          <div className="space-y-2 py-2.5 first:pt-0 last:pb-0">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-bold text-gray-700 dark:text-gray-200">{t('提取量编码')}</span>
                <span className="font-mono text-xs text-gray-400">{detail.encodings.length}</span>
              </div>
              {detail.hasOriginal && !detail.archived && (
                <button
                  type="button"
                  onClick={() => addEncodingOpen ? setAddEncodingOpen(false) : openAddEncoding(detail)}
                  className={`inline-flex h-7 items-center gap-1 rounded-lg px-2.5 text-xs font-semibold transition-colors ${
                    addEncodingOpen
                      ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300'
                      : 'bg-gray-100/90 text-gray-600 hover:bg-indigo-50 hover:text-indigo-600 dark:bg-gray-800 dark:text-gray-300'
                  }`}
                >
                  {addEncodingOpen ? <X className="h-3 w-3" aria-hidden="true" /> : <Plus className="h-3 w-3" aria-hidden="true" />}
                  <span>{addEncodingOpen ? t('收起') : t('新增编码')}</span>
                </button>
              )}
            </div>

            {addEncodingOpen && detail.hasOriginal && !detail.archived && (() => {
              const hasDuplicate = detail.encodings.some(
                item => item.model === model && item.informationKnown !== false && !item.parameters?.mask
                  && Math.abs(item.informationExtracted - information) < 0.0001,
              );
              return (
                <div className="space-y-2 rounded-xl border border-indigo-200/80 bg-indigo-50/35 p-2.5 dark:border-indigo-900/60 dark:bg-indigo-950/20">
                  <StudioSlider
                    label={t('提取')}
                    ariaLabel={t('信息提取量')}
                    value={information}
                    min={0}
                    max={1}
                    step={0.01}
                    defaultValue={defaultInformation}
                    onChange={val => setInformation(Math.max(0, Math.min(1, Number(val.toFixed(2)))))}
                  />
                  <div className="flex justify-end">
                    <ToolbarButton
                      tone="primary"
                      disabled={hasDuplicate || busyId === detail.id || Boolean(deletingId)}
                      onClick={() => void encode(detail, information).then(encoded => { if (encoded) setAddEncodingOpen(false); })}
                      className="mobile-touch !h-8 !px-3 text-xs"
                    >
                      {busyId === detail.id
                        ? t('编码中…')
                        : hasDuplicate
                          ? t('已有该提取量')
                          : t('生成编码 · {0} Anlas', [encodingCost])}
                    </ToolbarButton>
                  </div>
                </div>
              );
            })()}

            <div className="space-y-1.5">
              {detail.encodings.map(encoding => {
                const usable = encoding.model === model;
                const activeInSlots = vibes.slots.some(slot => slot.vibeId === detail.id && slot.encodingId === encoding.id);
                const extractLabel = encoding.informationKnown === false ? t('未知') : encoding.informationExtracted.toFixed(2);
                return (
                  <div
                    key={encoding.id}
                    className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-2.5 py-2 ${
                      usable
                        ? 'border-emerald-200/80 bg-emerald-50/40 dark:border-emerald-900/50 dark:bg-emerald-950/20'
                        : 'border-gray-200/80 bg-gray-50/60 dark:border-gray-800 dark:bg-gray-950/40'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-bold text-gray-900 dark:text-gray-100">
                          {t('提取 {0}', [extractLabel])}
                        </span>
                        <span className="truncate text-micro text-gray-500">{encoding.model}</span>
                      </div>
                      <p className="text-[11px] text-gray-400">{new Date(encoding.createdAt).toLocaleString(getLanguage())}</p>
                    </div>
                    {!detail.archived && usable ? (
                      activeInSlots ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-indigo-100 px-2 py-0.5 text-micro font-bold text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
                          <Check className="h-3 w-3" aria-hidden="true" />
                          {t('已选用')}
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => applyExistingEncoding(detail, encoding)}
                          className="rounded-lg bg-emerald-600/10 px-2.5 py-1 text-micro font-bold text-emerald-700 transition-colors hover:bg-emerald-600 hover:text-white dark:bg-emerald-900/40 dark:text-emerald-300 dark:hover:bg-emerald-600 dark:hover:text-white"
                        >
                          {t('选用')}
                        </button>
                      )
                    ) : (
                      <span className={`rounded-full px-2 py-0.5 text-micro font-bold ${
                        usable
                          ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
                          : 'bg-gray-100 text-gray-500 dark:bg-gray-800 dark:text-gray-400'
                      }`}>
                        {usable ? t('当前模型') : t('其他模型')}
                      </span>
                    )}
                    {detail.archived && (
                      <button
                        type="button"
                        disabled={Boolean(deletingId || exportingId || busyId)}
                        onClick={() => void deleteArchived(detail, encoding)}
                        aria-label={t('永久删除编码 {0} · {1}', [encoding.model, extractLabel])}
                        className="rounded-lg px-2 py-1 text-xs font-semibold text-red-600 hover:bg-red-50 disabled:opacity-40 dark:hover:bg-red-950/40"
                      >
                        {deletingId === encoding.id ? t('删除中…') : t('删除编码')}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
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
                disabled={Boolean(deletingId || exportingId || busyId)}
                onClick={() => void deleteArchived(detail)}
                className="mobile-touch w-full !h-9 text-xs"
              >
                {deletingId === detail.id ? t('删除中…') : t('永久删除氛围参考')}
              </ToolbarButton>
            </div>
          )}
        </ReferenceInspectorShell>
      ) : (
        <>
          {/* 顶行：宽屏单行全展开；收缩时自动分成「模式切换 + 动作」与「搜索」整齐两行 */}
          <div className="ref-topbar">
            {headerLeft}
            <div className="ref-topbar-search">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-gray-400" aria-hidden="true" />
              <input
                value={search}
                onChange={event => setSearch(event.target.value)}
                placeholder={t('搜索')}
                aria-label={t('搜索氛围参考')}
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
              {libraryView !== 'groups' && (
                <>
                  <button
                    type="button"
                    disabled={Boolean(busyId)}
                    onClick={() => imageInputRef.current?.click()}
                    aria-label={t('上传并编码')}
                    title={t('上传并编码')}
                    className="inline-flex h-8.5 shrink-0 items-center gap-1.5 rounded-xl bg-indigo-600 px-2.5 text-xs font-bold text-white shadow-xs transition-colors hover:bg-indigo-500 disabled:opacity-50"
                  >
                    <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                    <span className="ref-topbar-action-text">{busyId === 'upload' ? t('上传中…') : t('上传')}</span>
                  </button>
                  <button
                    type="button"
                    disabled={Boolean(busyId || deletingId || exportingId)}
                    onClick={() => void handleImage(() => readClipboardImage({ pasteHint: 'Ctrl+V', imagePurpose: '氛围参考' }))}
                    aria-label={t('粘贴图片')}
                    title={t('粘贴图片')}
                    className="appearance-group inline-flex h-8.5 shrink-0 items-center gap-1 rounded-xl border border-gray-200/90 bg-white/85 px-2.5 text-xs font-semibold text-gray-700 transition-colors hover:border-indigo-300 hover:text-indigo-600 disabled:opacity-50 dark:border-gray-800 dark:bg-gray-900/75 dark:text-gray-200"
                  >
                    <Clipboard className="h-3.5 w-3.5" aria-hidden="true" />
                    <span className="hidden xl:inline">{busyId === 'paste' ? t('粘贴中…') : t('粘贴')}</span>
                  </button>
                  <div className="appearance-group appearance-segmented inline-flex h-8.5 shrink-0 items-center overflow-hidden rounded-xl border border-gray-200/90 bg-white/85 dark:border-gray-800 dark:bg-gray-900/75">
                    <select
                      data-composite-input="true"
                      aria-label={t('氛围参考导入方式')}
                      value={importMode}
                      onChange={event => setImportMode(event.target.value as 'append' | 'replace')}
                      className="h-full min-h-0 cursor-pointer rounded-none border-0 border-r border-gray-200/80 bg-transparent px-2 text-xs font-semibold text-gray-600 shadow-none outline-none dark:border-gray-700/80 dark:text-gray-300"
                    >
                      <option value="append" className="bg-white text-gray-900 dark:bg-gray-900 dark:text-gray-100">{t('追加')}</option>
                      <option value="replace" className="bg-white text-gray-900 dark:bg-gray-900 dark:text-gray-100">{t('替换')}</option>
                    </select>
                    <button
                      type="button"
                      disabled={Boolean(busyId)}
                      onClick={() => vibeInputRef.current?.click()}
                      aria-label={t('导入')}
                      title={t('导入')}
                      className="inline-flex h-full min-h-0 shrink-0 items-center gap-1 rounded-none border-0 bg-transparent px-2.5 text-xs font-semibold text-gray-700 shadow-none hover:text-indigo-600 disabled:opacity-50 dark:text-gray-200"
                    >
                      <FileUp className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span className="ref-topbar-action-text">{busyId === 'import' ? t('导入中…') : t('导入')}</span>
                    </button>
                  </div>
                </>
              )}
              {headerRight}
            </div>
          </div>

          {/* 外部嵌入编码导入异常重试 */}
          {vibes.embedded && (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-300">
              <span>{busyId === 'metadata' ? t('正在导入氛围编码…') : t('氛围编码待落库')}</span>
              <button
                type="button"
                disabled={busyId === 'metadata'}
                onClick={() => setMetadataRetry(value => value + 1)}
                className="rounded-lg bg-amber-600 px-2.5 py-1 text-micro font-bold text-white disabled:opacity-50"
              >
                {t('重试导入')}
              </button>
            </div>
          )}

          {/* 上半区：当前槽位混音台（参数直接外露，不折叠） */}
          {vibes.slots.length > 0 && (
            <section className="appearance-group rounded-2xl border border-gray-200/90 bg-white/85 p-3 dark:border-gray-800 dark:bg-gray-900/75">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <span className="text-xs font-bold text-gray-800 dark:text-gray-100">{t('当前组合')}</span>
                  <span className="font-mono text-xs font-bold text-indigo-600 dark:text-indigo-400">
                    {vibes.slots.length}/{maxSlots}
                  </span>
                  <span className="rounded-md bg-gray-100 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-gray-600 dark:bg-gray-800 dark:text-gray-300">
                    {t('总强度 {0}', [total.toFixed(2)])}
                  </span>
                  {vibes.sourceGroupName && (
                    <span className="max-w-28 truncate text-micro text-gray-400" title={vibes.sourceGroupName}>
                      {vibes.sourceGroupName}
                    </span>
                  )}
                  {!vibes.enabled && (
                    <button
                      type="button"
                      onClick={() => updateVibes({ ...vibes, enabled: true })}
                      className="rounded-md bg-indigo-600 px-2 py-0.5 text-micro font-bold text-white hover:bg-indigo-500"
                    >
                      {t('启用')}
                    </button>
                  )}
                  {hasMissingEncodings && (
                    <span role="status" className="rounded-full bg-amber-100 px-2 py-0.5 text-micro font-semibold text-amber-700 dark:bg-amber-950/60 dark:text-amber-300">
                      {t('缺当前模型编码')}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-1">
                  <label
                    className={`inline-flex h-7 cursor-pointer select-none items-center gap-1 rounded-lg px-2 text-[11px] font-semibold transition-colors ${
                      vibes.normalizeStrengths
                        ? 'bg-indigo-50 text-indigo-700 ring-1 ring-inset ring-indigo-300 dark:bg-indigo-950/60 dark:text-indigo-300 dark:ring-indigo-700'
                        : 'text-gray-500 ring-1 ring-inset ring-gray-200 dark:text-gray-400 dark:ring-gray-700'
                    }`}
                    title={t('强度绝对值之和超过 1 时按比例缩放')}
                  >
                    <input
                      type="checkbox"
                      checked={vibes.normalizeStrengths}
                      onChange={event => updateVibes({ ...vibes, normalizeStrengths: event.target.checked })}
                      className="sr-only"
                    />
                    <span>{t('归一化')}</span>
                  </label>

                  <button
                    type="button"
                    onClick={() => setSaveGroupOpen(v => !v)}
                    aria-label={t('存为组合')}
                    title={t('存为组合')}
                    className={`flex h-7 w-7 items-center justify-center rounded-lg transition-colors ${
                      saveGroupOpen
                        ? 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300'
                        : 'text-gray-400 hover:bg-gray-100 hover:text-indigo-600 dark:hover:bg-gray-800'
                    }`}
                  >
                    <BookmarkPlus className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={Boolean(exportingId || deletingId)}
                    onClick={() => void exportFile('current', () => vibeService.downloadGroup(groupName, vibes.slots, vibes.normalizeStrengths))}
                    aria-label={exportingId === 'current' ? t('导出中…') : t('导出当前组合')}
                    title={exportingId === 'current' ? t('导出中…') : t('导出当前组合')}
                    className="flex h-7 w-7 items-center justify-center rounded-lg text-gray-400 hover:bg-gray-100 hover:text-indigo-600 disabled:opacity-40 dark:hover:bg-gray-800"
                  >
                    <Download className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setSlotsCollapsed(v => !v)}
                    aria-label={slotsCollapsed ? t('展开') : t('收起')}
                    title={slotsCollapsed ? t('展开') : t('收起')}
                    className="flex h-7 w-7 items-center justify-center rounded-lg text-gray-400 hover:bg-gray-100 hover:text-gray-700 dark:hover:bg-gray-800"
                  >
                    {slotsCollapsed ? <ChevronDown className="h-4 w-4" /> : <ChevronUp className="h-4 w-4" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => updateVibes({ ...vibes, enabled: false, slots: [], sourceGroupId: undefined, sourceGroupName: undefined })}
                    aria-label={t('清空')}
                    title={t('清空')}
                    className="flex h-7 w-7 items-center justify-center rounded-lg text-gray-400 hover:bg-red-50 hover:text-red-500 dark:hover:bg-red-950/40"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {/* 内联保存组合条 */}
              {saveGroupOpen && (
                <div className="mt-2.5 flex items-center gap-2">
                  <input
                    autoFocus
                    value={groupName}
                    onChange={event => setGroupName(event.target.value)}
                    onKeyDown={event => { if (event.key === 'Enter') void saveGroup(); }}
                    placeholder={t('组合名称')}
                    className="h-8 min-w-0 flex-1 rounded-xl border border-gray-200 bg-transparent px-3 text-xs outline-none focus:border-indigo-500 dark:border-gray-700"
                  />
                  <button
                    type="button"
                    disabled={!groupName.trim()}
                    onClick={() => void saveGroup()}
                    className="h-8 rounded-xl bg-indigo-600 px-3 text-xs font-bold text-white hover:bg-indigo-500 disabled:opacity-40"
                  >
                    {t('保存')}
                  </button>
                </div>
              )}

              {slotsCollapsed ? (
                <div className="mt-2.5 flex flex-wrap gap-2">
                  {vibes.slots.map((slot, index) => {
                    const asset = assetById.get(slot.vibeId);
                    const thumb = asset?.thumbnailUrl || (asset?.hasOriginal === false ? undefined : `/api/vibes/${encodeURIComponent(slot.vibeId)}/thumbnail`);
                    return (
                      <button
                        key={`${slot.vibeId}-${index}`}
                        type="button"
                        onClick={() => setSlotsCollapsed(false)}
                        className="relative h-14 w-12 overflow-hidden rounded-lg border border-gray-200 bg-black/[0.04] dark:border-gray-700 dark:bg-white/[0.04]"
                        title={slot.vibeName || asset?.name}
                      >
                        {thumb ? (
                          <img src={thumb} alt={slot.vibeName || ''} loading="eager" className="h-full w-full object-contain" />
                        ) : (
                          <span className="flex h-full w-full items-center justify-center text-[10px] text-gray-400">V</span>
                        )}
                        <span className="absolute left-0.5 top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-indigo-600 px-1 text-[10px] font-bold text-white">
                          {index + 1}
                        </span>
                        <span className="absolute inset-x-0 bottom-0 bg-black/55 text-center font-mono text-[9px] text-white">
                          {(normalized[index]?.effectiveStrength ?? slot.strength).toFixed(2)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="mt-2.5 space-y-2">
                  {vibes.slots.map((slot, index) => {
                    const asset = assetById.get(slot.vibeId);
                    const usableEncodings = asset?.encodings.filter(item => item.model === model) || [];
                    const encodingMissing = loaded && !usableEncodings.some(item => item.id === slot.encodingId);
                    const effStrength = normalized[index]?.effectiveStrength ?? slot.strength;
                    const thumb = asset?.thumbnailUrl || (asset?.hasOriginal === false ? undefined : `/api/vibes/${encodeURIComponent(slot.vibeId)}/thumbnail`);

                    return (
                      <div
                        key={`${slot.vibeId}-${index}`}
                        data-agent-object={`氛围参考 ${index + 1}：${slot.vibeName || slot.vibeId}`}
                        draggable
                        onDragStart={() => setDragIndex(index)}
                        onDragOver={event => event.preventDefault()}
                        onDrop={() => { if (dragIndex !== null) moveSlot(dragIndex, index); setDragIndex(null); }}
                        className={`rounded-xl border p-2.5 transition-all ${
                          dragIndex === index ? 'opacity-50' : ''
                        } ${
                          encodingMissing
                            ? 'border-amber-300/80 bg-amber-50/40 dark:border-amber-800/70 dark:bg-amber-950/20'
                            : !vibes.enabled
                              ? 'border-gray-200/80 bg-gray-50/60 opacity-75 dark:border-gray-800 dark:bg-gray-950/40'
                              : 'border-gray-200/90 bg-gray-50/40 dark:border-gray-800 dark:bg-gray-950/30'
                        }`}
                      >
                        <div className="flex items-center gap-2.5">
                          <div className="flex items-center gap-1">
                            <span className="cursor-grab text-gray-300 hover:text-gray-500 dark:text-gray-600" title={t('拖动排序')}>
                              <GripVertical className="h-3.5 w-3.5" />
                            </span>
                            <button
                              type="button"
                              onClick={() => asset && setDetail(asset)}
                              disabled={!asset}
                              className={`appearance-media ref-slot-thumb--vibe relative shrink-0 overflow-hidden rounded-xl ${thumb ? '' : 'aspect-[2/3] bg-black/[0.04] dark:bg-white/[0.04]'}`}
                              title={slot.vibeName || asset?.name}
                            >
                              {thumb ? (
                                <img src={thumb} alt={slot.vibeName || ''} loading="eager" />
                              ) : (
                                <span className="flex h-full w-full items-center justify-center text-[10px] font-semibold text-gray-400">{t('编码')}</span>
                              )}
                              <span className="absolute left-0.5 top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-indigo-600 px-1 text-[10px] font-bold text-white shadow">
                                {index + 1}
                              </span>
                            </button>
                          </div>

                          <div className="min-w-0 flex-1 space-y-1.5">
                            <div className="flex items-center gap-1">
                              <span className="min-w-0 flex-1 truncate text-xs font-bold text-gray-900 dark:text-gray-100">
                                {slot.vibeName || asset?.name || (loaded ? t('资产缺失') : slot.vibeId)}
                              </span>
                              <button
                                type="button"
                                disabled={index === 0}
                                onClick={() => moveSlot(index, index - 1)}
                                aria-label={t('上移')}
                                className="flex h-6 w-6 items-center justify-center rounded-md text-gray-400 hover:bg-gray-200/70 disabled:opacity-25 dark:hover:bg-gray-800"
                              >
                                <ArrowUp className="h-3 w-3" />
                              </button>
                              <button
                                type="button"
                                disabled={index === vibes.slots.length - 1}
                                onClick={() => moveSlot(index, index + 1)}
                                aria-label={t('下移')}
                                className="flex h-6 w-6 items-center justify-center rounded-md text-gray-400 hover:bg-gray-200/70 disabled:opacity-25 dark:hover:bg-gray-800"
                              >
                                <ArrowDown className="h-3 w-3" />
                              </button>
                              <button
                                type="button"
                                disabled={vibes.slots.length >= maxSlots}
                                onClick={() => updateVibes({ ...vibes, slots: [...vibes.slots, { ...slot }], sourceGroupId: undefined, sourceGroupName: undefined })}
                                aria-label={t('添加副本')}
                                title={t('添加副本')}
                                className="flex h-6 w-6 items-center justify-center rounded-md text-gray-400 hover:bg-gray-200/70 hover:text-indigo-600 disabled:opacity-25 dark:hover:bg-gray-800"
                              >
                                <CopyPlus className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => removeSlot(index)}
                                aria-label={t('移除')}
                                title={t('移除')}
                                className="flex h-6 w-6 items-center justify-center rounded-md text-gray-400 hover:bg-red-50 hover:text-red-500 dark:hover:bg-red-950/50"
                              >
                                <X className="h-3.5 w-3.5" />
                              </button>
                            </div>

                            {/* 提取量选择 + 缺编码快速补齐 */}
                            <div className="flex items-center gap-1.5">
                              <select
                                aria-label={t('编码提取量')}
                                disabled={!loaded}
                                value={slot.encodingId}
                                onChange={event => {
                                  const encoding = usableEncodings.find(item => item.id === event.target.value);
                                  if (encoding) {
                                    updateSlot(index, {
                                      encodingId: encoding.id,
                                      informationExtracted: encoding.informationExtracted,
                                      informationKnown: encoding.informationKnown,
                                    });
                                  }
                                }}
                                className="h-6.5 min-w-0 flex-1 rounded-lg border border-gray-200 bg-white/90 px-2 text-[11px] font-medium text-gray-700 outline-none focus:border-indigo-500 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200"
                              >
                                {!loaded && <option value={slot.encodingId}>{t(loading ? '加载中…' : '加载失败')}</option>}
                                {encodingMissing && <option value={slot.encodingId}>{t('缺当前模型编码')}</option>}
                                {loaded && usableEncodings.map(encoding => (
                                  <option key={encoding.id} value={encoding.id}>
                                    {t('提取量 {0}', [encoding.informationKnown === false ? t('未知') : encoding.informationExtracted.toFixed(2)])}
                                  </option>
                                ))}
                              </select>
                              {encodingMissing && asset?.hasOriginal && !asset.archived && (
                                <button
                                  type="button"
                                  disabled={busyId === asset.id}
                                  onClick={() => void encode(asset, defaultInformation).then(encoded => {
                                    if (encoded) {
                                      updateSlot(index, {
                                        encodingId: encoded.id,
                                        informationExtracted: encoded.informationExtracted,
                                        informationKnown: encoded.informationKnown,
                                      });
                                    }
                                  })}
                                  className="h-6.5 shrink-0 rounded-lg bg-amber-500 px-2 text-[11px] font-bold text-white hover:bg-amber-600 disabled:opacity-50"
                                >
                                  {t('编码 · {0}', [encodingCost])}
                                </button>
                              )}
                            </div>

                            {/* 直露强度滑轨（带归一化双层色带） */}
                            <StudioSlider
                              label={t('强度')}
                              ariaLabel={`${slot.vibeName || ''} ${t('强度')}`}
                              value={slot.strength}
                              min={Math.min(-1, slot.strength)}
                              max={Math.max(1, slot.strength)}
                              step={0.01}
                              defaultValue={asset?.defaultStrength ?? 0.6}
                              effectiveValue={vibes.normalizeStrengths ? effStrength : undefined}
                              allowUnboundedInput
                              parseInput={raw => vibeStrength(parseFloat(raw), 0)}
                              onChange={nextVal => updateSlot(index, { strength: nextVal })}
                            />
                            {vibes.normalizeStrengths && Math.abs(slot.strength - effStrength) > 0.004 && (
                              <p className="text-right font-mono text-[10px] font-semibold text-indigo-600 dark:text-indigo-400">
                                {t('有效 {0}', [effStrength.toFixed(2)])}
                              </p>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {/* 横向目录 / 组合 / 归档胶囊条 */}
          <ReferenceDirectoryBar
            store={folderStore}
            view={libraryView}
            onViewChange={setLibraryView}
            folderFilter={folderFilter}
            onFolderChange={setFolderFilter}
            onOpenFolderDialog={() => setFolderDialog(true)}
            showGroups
            groupsCount={groups.length}
            archivedCount={archivedCount}
          />

          {/* 组合视图：多图拼贴组合卡网格 */}
          {libraryView === 'groups' ? (
            <div className="space-y-3">
              {groupsError && (
                <p role="alert" className="flex items-center gap-2 text-xs text-red-600">
                  <span>{t('组合加载失败')}</span>
                  <button type="button" disabled={groupsLoading} onClick={() => void load()} className="rounded-md px-2 py-1 font-bold hover:bg-red-50 disabled:opacity-40">
                    {t('重试')}
                  </button>
                </p>
              )}

              {groupsLoading && !groupsLoaded ? (
                <PageSpinner fill={false} className="py-10" />
              ) : filteredGroups.length > 0 ? (
                <div className="ref-groups-grid">
                  {filteredGroups.map(group => {
                    const thumbs = group.slots
                      .slice(0, 4)
                      .map(slot => {
                        const asset = assetById.get(slot.vibeId);
                        return asset?.thumbnailUrl || (asset?.hasOriginal === false ? undefined : `/api/vibes/${encodeURIComponent(slot.vibeId)}/thumbnail`);
                      });
                    const isActiveGroup = vibes.sourceGroupId === group.id;
                    return (
                      <article
                        key={group.id}
                        className={`appearance-group group relative flex flex-col overflow-hidden rounded-xl border bg-white transition-all hover:border-indigo-500 hover:shadow-md dark:bg-gray-850 ${
                          isActiveGroup ? '!border-indigo-500 ring-2 ring-indigo-500/20' : 'border-gray-200 dark:border-gray-800'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => loadGroup(group)}
                          className="appearance-media relative grid aspect-[4/3] w-full grid-cols-2 grid-rows-2 gap-0.5 overflow-hidden bg-gray-100 dark:bg-gray-900"
                        >
                          {thumbs.length === 1 && thumbs[0] ? (
                            <SmartImage src={thumbs[0]} alt={group.name} className="col-span-2 row-span-2 h-full w-full object-cover" />
                          ) : (
                            [0, 1, 2, 3].map(idx => (
                              <div key={idx} className="h-full w-full overflow-hidden bg-gray-200/70 dark:bg-gray-800/80">
                                {thumbs[idx] ? (
                                  <SmartImage src={thumbs[idx]!} alt="" className="h-full w-full object-cover" />
                                ) : (
                                  <div className="flex h-full w-full items-center justify-center text-gray-300 dark:text-gray-700">
                                    <Layers className="h-3.5 w-3.5" />
                                  </div>
                                )}
                              </div>
                            ))
                          )}
                          {isActiveGroup && (
                            <span className="ref-slot-badge absolute left-2 top-2">
                              <Check className="h-3 w-3" />
                            </span>
                          )}
                        </button>

                        <div className="flex flex-col gap-1.5 px-2.5 py-2">
                          {editingGroupId === group.id ? (
                            <div className="flex min-w-0 items-center gap-1">
                              <input
                                autoFocus
                                value={editingGroupName}
                                onChange={event => setEditingGroupName(event.target.value)}
                                onKeyDown={event => {
                                  if (event.key === 'Enter' && editingGroupName.trim()) void updateGroup(group, { name: editingGroupName.trim() });
                                  if (event.key === 'Escape') setEditingGroupId('');
                                }}
                                className="h-7 min-w-0 flex-1 rounded-md border border-gray-200 bg-transparent px-1.5 text-xs dark:border-gray-700"
                              />
                              <button
                                type="button"
                                disabled={!editingGroupName.trim()}
                                onClick={() => void updateGroup(group, { name: editingGroupName.trim() })}
                                className="h-7 shrink-0 rounded-md bg-indigo-600 px-2 text-[11px] font-bold text-white disabled:opacity-40"
                              >
                                {t('保存')}
                              </button>
                            </div>
                          ) : (
                            <>
                              <button type="button" onClick={() => loadGroup(group)} className="flex min-w-0 items-center justify-between gap-2 text-left">
                                <span className="min-w-0 flex-1 truncate text-xs font-bold text-gray-800 dark:text-gray-100" title={group.name}>{group.name}</span>
                                <span className="shrink-0 rounded-full bg-gray-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-gray-500 dark:bg-gray-800 dark:text-gray-400">
                                  {group.slots.length}
                                </span>
                              </button>
                              <div className="flex items-center justify-between border-t border-gray-100 pt-1 dark:border-gray-800/80">
                                <button
                                  type="button"
                                  onClick={() => { setEditingGroupId(group.id); setEditingGroupName(group.name); }}
                                  aria-label={t('重命名 {0}', [group.name])}
                                  title={t('重命名 {0}', [group.name])}
                                  className="flex h-6 w-6 items-center justify-center rounded-md text-gray-400 hover:bg-gray-100 hover:text-indigo-600 dark:hover:bg-gray-800"
                                >
                                  <Pencil className="h-3 w-3" />
                                </button>
                                <button
                                  type="button"
                                  disabled={Boolean(exportingId || deletingId)}
                                  onClick={() => void exportFile('group:' + group.id, () => vibeService.downloadGroup(group.name, group.slots, group.normalizeStrengths))}
                                  aria-label={exportingId === 'group:' + group.id ? t('导出中…') : t('导出 {0}', [group.name])}
                                  title={t('导出 {0}', [group.name])}
                                  className="flex h-6 w-6 items-center justify-center rounded-md text-gray-400 hover:bg-gray-100 hover:text-indigo-600 disabled:opacity-40 dark:hover:bg-gray-800"
                                >
                                  <Download className="h-3 w-3" />
                                </button>
                                <button
                                  type="button"
                                  disabled={!vibes.slots.length}
                                  onClick={async () => {
                                    if (!await confirmAction({
                                      rememberKey: 'vibe-group.overwrite',
                                      title: `覆盖“${group.name}”？`,
                                      message: `将用当前 ${vibes.slots.length} 个氛围参考和强度设置替换这个组合。`,
                                      confirmLabel: '覆盖组合',
                                    })) return;
                                    await updateGroup(group, { slots: vibes.slots.map(slot => ({ ...slot })), normalizeStrengths: vibes.normalizeStrengths });
                                  }}
                                  aria-label={t('覆盖 {0}', [group.name])}
                                  title={t('覆盖 {0}', [group.name])}
                                  className="flex h-6 w-6 items-center justify-center rounded-md text-gray-400 hover:bg-gray-100 hover:text-indigo-600 disabled:opacity-25 dark:hover:bg-gray-800"
                                >
                                  <RefreshCw className="h-3 w-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    if (!await confirmAction({
                                      rememberKey: 'vibe-group.delete',
                                      title: '删除这个组合？',
                                      message: '只删除组合配置，不会删除任何氛围参考资产或编码。',
                                      confirmLabel: '删除', tone: 'danger',
                                    })) return;
                                    await vibeService.deleteGroup(group.id);
                                    setGroups(items => items.filter(item => item.id !== group.id));
                                  }}
                                  aria-label={t('删除 {0}', [group.name])}
                                  title={t('删除 {0}', [group.name])}
                                  className="flex h-6 w-6 items-center justify-center rounded-md text-gray-400 hover:bg-red-50 hover:text-red-500 dark:hover:bg-red-950/40"
                                >
                                  <Trash2 className="h-3 w-3" />
                                </button>
                              </div>
                            </>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>
              ) : (
                <div className="flex min-h-40 flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-gray-200/90 py-8 text-center dark:border-gray-800">
                  <Layers className="h-7 w-7 text-gray-300 dark:text-gray-700" aria-hidden="true" />
                  <p className="text-xs font-semibold text-gray-500 dark:text-gray-400">{t('暂无组合')}</p>
                </div>
              )}
            </div>
          ) : (
            /* 资料库 / 归档画廊（全站同构列表） */
            <>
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
                    resetKey={`vibe:${libraryView}:${folderFilter}:${search}:${model}`}
                    ratioNamespace="vibe-ref"
                    renderCard={(asset, ratio, onRatio) => {
                      const slotNumbers = slotIndexMap.get(asset.id) || [];
                      const selected = slotNumbers.length > 0;
                      const usableCount = asset.encodings.filter(item => item.model === model).length;
                      const needsEncode = !usableCount && asset.hasOriginal;
                      const unsupportedOnly = !usableCount && !asset.hasOriginal;

                      return (
                        <ReferenceGalleryCard
                          id={asset.id}
                          name={asset.name}
                          imageUrl={asset.thumbnailUrl}
                          ratio={ratio}
                          onImageRatio={onRatio}
                          slotNumbers={slotNumbers}
                          selected={selected}
                          dimmed={unsupportedOnly && !selected}
                          topLeftBadge={
                            needsEncode ? (
                              <span
                                className="inline-flex items-center gap-0.5 rounded-full bg-amber-500/90 px-1.5 py-0.5 font-mono text-[10px] font-bold text-white shadow-xs"
                                title={t('待编码 · {0} Anlas', [encodingCost])}
                              >
                                <Sparkles className="h-2.5 w-2.5" aria-hidden="true" />
                                {encodingCost}
                              </span>
                            ) : usableCount > 1 ? (
                              <span className="rounded-full bg-black/55 px-1.5 py-0.5 font-mono text-[10px] font-bold text-white">
                                ×{usableCount}
                              </span>
                            ) : unsupportedOnly ? (
                              <span className="rounded-full bg-black/55 px-1.5 py-0.5 text-[10px] font-semibold text-white/85">
                                {t('其他模型')}
                              </span>
                            ) : undefined
                          }
                          onSelect={() => archived ? setDetail(asset) : void addAsset(asset)}
                          onOpenDetail={() => setDetail(asset)}
                        />
                      );
                    }}
                  />
                </>
              ) : (
                <div className="flex min-h-44 flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-gray-200/90 py-8 text-center dark:border-gray-800">
                  <ImagePlus className="h-7 w-7 text-gray-300 dark:text-gray-700" aria-hidden="true" />
                  <p className="text-xs font-semibold text-gray-500 dark:text-gray-400">
                    {archived ? t('无已归档氛围参考') : t('暂无氛围参考')}
                  </p>
                </div>
              )}
            </>
          )}
        </>
      )}

      <ReferenceFolderDialog store={folderStore} open={folderDialog} onClose={() => setFolderDialog(false)} notify={notify} />
    </div>
  );
};
