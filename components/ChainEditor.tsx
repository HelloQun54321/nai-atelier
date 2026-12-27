import { normalizeAgentLabDraft, restoreUnchangedAgentLabFields } from '../services/agentLabSync.mjs';
import { LabEditorTabs } from './LabEditorTabs';
import type { PromptToolbarSlot } from './PromptLibraryAccess';
import { confirmationCostScope } from '../services/dailyConfirmation';
import { t, useLanguage, getLanguage } from '../services/i18n';
import { ImageLightbox } from './ImageLightbox';
import { agentDraftFingerprint } from '../services/promptAgentCoordinator';
import { applyAgentPromptChange, pickPromptVersionContent, restorePromptVersion } from '../services/agentPromptChanges.mjs';
import { promptAgentService, type AgentPromptApplied, type AgentPromptBeforeApply, type AgentPromptCheckpoint } from '../services/promptAgent';
import { useAgentCommand } from '../services/agentCommands';
import { agentOperationError, agentGenerationFailure, normalizeAgentGenerationResult, validateGenerationCount, validateGenerationPlacement } from '../services/agentOperation.mjs';
import { approveGenerationSeries, beginGenerationSeries, getActiveGenerationKeys, getGenerationSeriesSession, getGenerationSeriesSessions, getQueuedGenerationSeries, stopGenerationSeriesSession, subscribeGenerationSeries, type GenerationSeriesSession } from '../services/generationSeries';
import { cancelGenerationJob, type GenerationJobDescriptor, type GenerationJobStage, type GenerationJobState } from '../services/generationJob';
import { getGenerationQueue, setGenerationQueuePaused, setGenerationInterval, type GenerationPlacement, type GenerationQueueSnapshot } from '../services/generationTask';

import React, { Suspense, useState, useEffect, useRef, useMemo } from 'react';
import { GenerationMode, ImageEditBaseImageSource, ImageEditMetadata, ImageEditOperation, LabSectionLockKey, LabSectionLocks, PromptChain, PromptModule, CharacterParams, NAIParams, LocalGenItem, PromptAgentDraft, PromptAgentGenerationResult, LabImageEditDraft, LabWorkspaceSession, PromptSections } from '../types';
import { TrajectoryContext, useTrajectoryView } from './trajectory/useTrajectoryView';
import { compilePrompt, hasConsistentStructuredHistoryPrompt, getEditableGlobalNegative, getEditableGlobalPrompt } from '../services/promptUtils';
import { buildGenerationJobDescriptor } from '../services/naiService';
import { localHistory } from '../services/localHistory';
import { isSystemManagedHistorySource } from '../services/historyBrowse';
import { api } from '../services/api';
import { canSaveArtistSample, saveArtistOwnSample, type ArtistSampleTarget } from '../services/artistSampleDrafts';
import { extractEmbeddedRefImages, extractMetadata, parseNovelAIMetadata, IMPORT_SESSION_KEY, PendingImportData, PromptFragmentImport, BaseImageImport, extractRawMetadataFromJsonText, isImportableMetadataText } from '../services/metadataService';
import { applyForceFreeResolution, OPUS_FREE_PIXEL_LIMIT } from '../services/aspectRatio';
import { ChainEditorParams } from './ChainEditorParams';
import { ChainEditorPreview } from './ChainEditorPreview';
import type { PreviewFilmstripItem } from './PreviewFilmstrip';
import { ImagePreviewActions } from './ImagePreviewActions';
import { HistoryLinkChainDialog } from './HistoryLinkChainDialog';
import { MobileLabDock } from './MobileLabDock';
import { ImageEditPanel, ImageEditRequest } from './ImageEditPanel';
import { TagAutocompleteTextarea } from './TagAutocompleteTextarea';
import { dataUrlToBlob, prepareImageEdit, type PreparedImageEdit } from '../services/imageEdit';
import { useConfirmDialog } from './ConfirmDialog';
import { SmartImage } from './SmartImage';
import { applyTrajectoryBranch } from '../services/trajectoryBranch';
import { useTrajectoryOrigins } from './chain/useTrajectoryOrigins';
import { useStyleCover } from './chain/useStyleCover';
import { isTrajectoryCoverId, validTrajectoryId } from '../services/labTrajectory';
import { createUuid } from '../services/id';
import { vibeService } from '../services/vibeService';
import { characterReferenceService } from '../services/characterReferenceService';
import { ReferenceWorkspace } from './reference/ReferenceWorkspace';
import { buildImageEditMetadataPatch, buildPromptFragmentPatch, canSaveLabModeToLibrary, placeCharactersInSlots, placeTagsInCharacterSlot } from '../services/labModeTools';
import { normalizeVibeSelections } from '../services/vibeUtils';
import { DEFAULT_GENERATION_MEMORY_PREFERENCES, type GenerationMemoryPreferences, type LabPageLayouts } from '../services/appearancePreferences';
import { isActiveOpusSubscription, useNovelaiUsage } from '../services/naiUsage';
import { applyNaiModelSettings, getRuntimeNaiModelInfo, getSelectableNaiModels, isNaiMediumModel } from '../services/naiModels';
import { filterEffectiveCharacterReferences } from '../services/preciseReferenceProtocol.mjs';
import { estimateImageEditCost, estimateV45GenerationCost, applyEstimatorRuntime, formatGenerationCostLabel, useAnlasBudget } from '../services/anlasBudget';
import { prepareGenerationWithPool, reportPoolKeyCooldown } from '../services/naiKeyPool';
import { useGenerationKeySelection } from './useGenerationKeySelection';
import { formatGenerationDuration, readGenerationDurationMs } from '../services/generationDuration';
import { cleanupLabWorkspaceAssets, consumeEditorSessionDiscarded, createBlankLabCharacter, createLabImageEditDraft, createLabWorkspaceSession, dataUrlToWorkspaceAsset, deleteLabWorkspaceAsset, getLabWorkspaceAssetId, getLabWorkspaceSessionKey, LAB_DEFAULT_PARAMS, mergePromptSections, openLabWorkspaceSession, readLabWorkspaceAsset, saveLabWorkspaceSession, saveLabWorkspaceAsset, blobToDataUrl, getLabModeLabel, normalizeParams, stripTransientHistoryParams } from '../services/labWorkspace';
import { DEFAULT_NAI_RUNTIME, useNaiRuntime } from '../services/naiRuntime';
import { splitNovelAiPrompt } from '../services/promptImport';
import { coverSourceId, decideCurrentPreviewCover } from '../services/chainCover';
import { buildLabDirtyFingerprint } from '../services/labDirtyState';
import { compileCharacterContent, hasCharacterSections } from '../services/characterPrompts';
import { LabModuleSection } from './LabModuleSection';
import { FileInput } from 'lucide-react';
import { getPastedImageFile, hasPastedPlainText, isTextPasteTarget } from '../services/imageClipboard';
import { createLabUndoHistory, redoLabHistory, recordLabUndoSnapshot, undoLabHistory, type LabUndoHistory } from '../services/labUndoHistory';
import { getLabAutoProofreadOnEnter, getLabAutoTranslateOnEnter, getTagTranslationMode } from '../services/appearancePreferences';
import { parsePromptTags, resolvePromptTranslations, translateMissingPromptTags, isNativePromptText, subscribeTagTranslations } from '../services/tagTranslations';
import { normalizePromptPunctuation, proofreadPrompt } from '../services/tagProofread';
import { UNTESTED_CHAIN_TAG, WorkspaceChrome } from './DesignSystem';
import { ChainEditorHeader, type LabProofreadCorrectionItem, type LabProofreadSummary } from './chain/ChainEditorHeader';
import { buildLabCopySnapshot, describeLabCopySelection } from '../services/labCopyConfig';
import { scaleImageDataUrlForEnhance } from '../services/naiEnhance';
import type { EnhanceSubmitConfig } from './EnhanceImageModal';

const DirectorToolsModal = React.lazy(() => import('./DirectorToolsModal').then(m => ({ default: m.DirectorToolsModal })));
const EnhanceImageModal = React.lazy(() => import('./EnhanceImageModal').then(m => ({ default: m.EnhanceImageModal })));
import { areAllLabSectionsLocked, countLockedCharacters, formatLockedNoticeSuffix, hasAnyLabLock, hasPreservedLocks, mergeImageEditDraftWithLocks, mergeParamsWithLocks, mergeTextToImageWithLocks, normalizeLabSectionLocks } from '../services/labLocks';
import { ChainEditorPromptInputs } from './chain/ChainEditorPromptInputs';
import { buildPromptSampleDraft, getPromptSampleSettings, type PromptSampleBridge, type PromptSampleDraft } from '../services/promptSampleSettings';
import { LabCategoryMode, labCategoryTabOptions } from './chain/LabCategoryMode';
import { enterSectionedPrompt, subjectFromSections } from '../services/labSections';
import { PromptLibraryWorkspace, PromptLibraryRandomButton } from './PromptLibraryAccess';
import { LAB_PICTURE_PURPOSES } from '../services/labPromptLayout';
import { ChainEditorCharacters } from './chain/ChainEditorCharacters';
import { PresetSection, PresetSource, PresetSourceBadge, PromptAgentOverlayController } from './chain/PresetSourceBadges';
import { ImageTaggerPanel } from './ImageTaggerPanel';
import { ImagePreviewPortal } from './ImagePreviewPortal';
import { LabSaveToStyleDialog, type LabSaveToStyleSelection } from './LabSaveToStyleDialog';
import { isPlaygroundChainId } from '../services/workspaceTabs';

export interface ChainEditorSaveHandle {
    canSave: boolean;
    save: () => Promise<boolean>;
}

interface ChainEditorProps {
    chain: PromptChain;
    /** 当前实验室视图是否处于前台激活态（用于保活视图切回时触发进入自动校对／翻译）。 */
    labActive?: boolean;
    allChains: PromptChain[]; // 角色卡就地引用角色库。
    chainsLoading?: boolean;
    chainsError?: string;
    onRetryChains?: () => void;
    onUpdateChain: (id: string, updates: Partial<PromptChain>) => Promise<void> | void;
    onFork: (chain: PromptChain, targetType?: 'style' | 'character', options?: { linkImageIds?: string[]; sourceDraftId?: string }) => Promise<void> | void;
    onMergeToStyleChain?: (targetChainId: string, options: { linkImageIds: string[]; updateChain?: Partial<PromptChain>; sourceDraftId: string }) => Promise<void> | void;
    onCreateCharacter?: (chain: PromptChain) => Promise<void>;
    setIsDirty: (isDirty: boolean) => void;
    saveRef?: React.Ref<ChainEditorSaveHandle>;
    notify: (msg: string, type?: 'success' | 'error') => void;
    externalImportToken?: number;
    /** 从历史定位版本只影响画布，禁止复用导入草稿的通道。 */
    trajectoryEntry?: LocalGenItem;
    onTrajectoryOpened?: () => void;
  /** 外部页面（一键 Roll）写入 params 后的版本号：变化时重新同步编辑区，避免旧草稿盖住新内容 */
  sectionsRevision?: number;
  /** 实验室随机搭配：全局入口填全局分类，角色入口固定当前角色 */
  onContentRollForRole?: (index: number) => void;
  onContentRollForGlobal?: () => void;
    agentOpenToken?: number;
    tagAssistEnabled: boolean;
    onTagAssistEnabledChange: (enabled: boolean) => void;
    generationStreamPreview: boolean;
    forceEmptySeed?: boolean;
    onForceEmptySeedChange?: (enabled: boolean) => void;
    forceFreeResolution?: boolean;
    onForceFreeResolutionChange?: (enabled: boolean) => void;
    enforceFreeStepLimit?: boolean;
    continuousGenerationEnabled?: boolean;
    rememberGenerationSettings?: boolean;
    generationMemory?: GenerationMemoryPreferences;
    labPageLayouts: LabPageLayouts;
    /** 分类编辑。关闭时实验室界面与原来一致。 */
    sectionedPrompt?: boolean;
    onSectionedPromptChange?: (enabled: boolean) => void;
    safeMode: boolean;
    onBack: () => void | Promise<void>;
    onOpenComic?: () => void;
}

const ChainEditorInner: React.FC<ChainEditorProps> = ({ chain, labActive = true, allChains, chainsLoading, chainsError, onRetryChains, onUpdateChain, onFork, onMergeToStyleChain, onCreateCharacter, setIsDirty, saveRef, notify, externalImportToken, trajectoryEntry, onTrajectoryOpened, sectionsRevision, agentOpenToken, tagAssistEnabled, onTagAssistEnabledChange, generationStreamPreview, forceEmptySeed = false, onForceEmptySeedChange, forceFreeResolution = false, onForceFreeResolutionChange, enforceFreeStepLimit = true, continuousGenerationEnabled = true, rememberGenerationSettings = true, generationMemory = DEFAULT_GENERATION_MEMORY_PREFERENCES, labPageLayouts, sectionedPrompt = false, onSectionedPromptChange, safeMode, onBack, onOpenComic, onContentRollForRole, onContentRollForGlobal }) => {
  useLanguage();
    const isPlayground = isPlaygroundChainId(chain.id);
    const supportsTrajectory = isPlayground || chain.type === 'style';
    const isExtraPlaygroundDraft = isPlayground && chain.id !== 'playground';
    const [labSaveDialogOpen, setLabSaveDialogOpen] = useState(false);
    const sessionGeneratedIdsRef = useRef<Set<string>>(new Set());
    const negativeClearActionSlotRef = useRef<HTMLSpanElement>(null);
    const [keyboardOffset, setKeyboardOffset] = useState(0);
    const confirmAction = useConfirmDialog();

    // Distinguish Editor Mode
    const isCharacterMode = chain.type === 'character';

    // 信息由卡片编辑；工作台使用最新资料，不能在保存草稿时回写旧名称。
    const chainName = chain.name;
    const chainDesc = chain.description;
    const [chainTags, setChainTags] = useState<string[]>(chain.tags || []);
    useEffect(() => { setChainTags(chain.tags || []); }, [chain.id, chain.tags]);

    // --- Prompt State ---
    const [basePrompt, setBasePrompt] = useState(chain.basePrompt || '');
    const [negativePrompt, setNegativePrompt] = useState(chain.negativePrompt || '');
    const [modules, setModules] = useState<PromptModule[]>(chain.modules || []);
    // Default Seed to undefined (random), UC Preset to 4 (None)
    const [params, setParams] = useState<NAIParams>(() => normalizeParams(chain.params));
    // --- Per-Tab Key Override & Pool ---
    const [apiKey, setApiKey] = useState(() => sessionStorage.getItem('nai_api_key') || localStorage.getItem('nai_api_key') || '');
    const { keyPool, activeGenerationKeys, selectedKeyEntry, effectiveApiKey, perUseChannel, keyControl } = useGenerationKeySelection(apiKey);
    // Opus 限额透支后，受限额模型（V5）的小图不再免费，费用估算需同步。
    const novelaiStatus = useNovelaiUsage(selectedKeyEntry?.key || undefined, { perUse: perUseChannel });
    const { info: novelaiSubscription, usage: novelaiUsage, loading: novelaiSubscriptionLoading, refreshIfStale: refreshUsageIfStale } = novelaiStatus;
    // 本地 Anlas 预算（账号整体，手动校准）：用尽后扣费生成需要红色警告；本页手动选 Key 时独立追踪对应 Key。
    const anlasBudget = useAnlasBudget(selectedKeyEntry?.key || undefined, { perUse: perUseChannel });
    const opusUsageExhausted = novelaiUsage?.isNegative === true;
    // Opus 免费档资格来自「活跃 Opus 订阅」：订阅过期或非 Opus 时没有免费额度，
    // 费用必须按付费档算，避免显示“免费/消耗额度”却实际扣点数。
    const opusSubscriptionActive = isActiveOpusSubscription(novelaiSubscription);
    // 成本估算常量（免费门槛、公式系数、受限模型清单）由网关自动同步；同步未命中时静默沿用上次快照，不打断生图。
    const naiRuntimeConfig = useNaiRuntime();
    applyEstimatorRuntime(naiRuntimeConfig);
    const activeModelInfo = getRuntimeNaiModelInfo(params.model, naiRuntimeConfig || DEFAULT_NAI_RUNTIME);
    const [generationCount, setGenerationCount] = useState(1);
    const effectiveGenerationCount = continuousGenerationEnabled ? generationCount : 1;
    const continuousGenerationEnabledRef = useRef(continuousGenerationEnabled);
    continuousGenerationEnabledRef.current = continuousGenerationEnabled;
    useEffect(() => { if (!continuousGenerationEnabled) setGenerationCount(1); }, [continuousGenerationEnabled]);
    const [artistSampleTarget, setArtistSampleTarget] = useState<ArtistSampleTarget | null>(null);
    const effectiveFreeMaxArea = (naiRuntimeConfig || DEFAULT_NAI_RUNTIME).freeMaxArea || OPUS_FREE_PIXEL_LIMIT;
    const effectiveCostParams = applyForceFreeResolution(params, Boolean(forceFreeResolution && !artistSampleTarget), effectiveFreeMaxArea);
    const estimatedAnlasCost = perUseChannel ? 0 : estimateV45GenerationCost(effectiveCostParams, opusSubscriptionActive, opusUsageExhausted);
    const costStatusLabel = perUseChannel ? undefined : !novelaiSubscription ? novelaiSubscriptionLoading ? '费用确认中…' : '费用未知' : undefined;
    const generationCostLabel = costStatusLabel || formatGenerationCostLabel(estimatedAnlasCost * effectiveGenerationCount, params.model, perUseChannel);

    // --- New: Subject/Variable Prompt State ---
    const [subjectPrompt, setSubjectPrompt] = useState('');

    const [baselineFingerprint, setBaselineFingerprint] = useState<string | null>(null);
    const [lightboxImg, setLightboxImg] = useState<string | null>(null);
    // 反推入口：预览图与放大图的操作条带图打开；文生图、图生图的顶栏入口打开空面板，由用户自行上传图片。
    const [reverseTagImage, setReverseTagImage] = useState<string | null>(null);
    const [reverseTagOpen, setReverseTagOpen] = useState(false);
    // 导演工具与一键增强（Enhance）浮层状态
    const [directorModal, setDirectorModal] = useState<{ imageUrl: string; width: number; height: number } | null>(null);
    const [enhanceModal, setEnhanceModal] = useState<{
        imageUrl: string;
        width: number;
        height: number;
        parentHistoryId?: string;
        prompt: string;
        negativePrompt: string;
        params: NAIParams;
    } | null>(null);

    // --- Testing State ---
    const [activeModules, setActiveModules] = useState<Record<string, boolean>>({});
    const [finalPrompt, setFinalPrompt] = useState('');

    interface TextUndoSnapshot {
        basePrompt: string;
        subjectPrompt: string;
        negativePrompt: string;
        params: NAIParams;
        modules: PromptModule[];
        activeModules: Record<string, boolean>;
    }
    interface EditUndoSnapshot {
        draft: LabImageEditDraft;
        baseImage: string | null;
    }
    const textUndoHistoryRef = useRef<LabUndoHistory<TextUndoSnapshot> | null>(null);
    const applyingWorkspaceUndoRef = useRef(false);
    const editUndoHistoryRef = useRef<Partial<Record<ImageEditOperation, LabUndoHistory<EditUndoSnapshot>>>>({});
    const applyingEditUndoRef = useRef(false);

    const currentFingerprint = useMemo(() => buildLabDirtyFingerprint({
        basePrompt,
        subjectPrompt,
        negativePrompt,
        params,
        modules,
        activeModules,
    }), [basePrompt, subjectPrompt, negativePrompt, params, modules, activeModules]);
    const hasChanges = baselineFingerprint !== null && currentFingerprint !== baselineFingerprint;

    // Sync dirty state with parent.
    useEffect(() => {
        setIsDirty(hasChanges);
    }, [hasChanges, setIsDirty]);

    // --- Generation State ---
    const [isImageGenerating, setIsGenerating] = useState(false);

    const [generationSeries, setGenerationSeries] = useState(() => getGenerationSeriesSession(chain.id)?.progress || null);
    const [queuedGenerations, setQueuedGenerations] = useState(() => getQueuedGenerationSeries(chain.id));
    const generationSeriesRef = useRef(getGenerationSeriesSession(chain.id));
    // 后台任务的观察态：过程预览、成图、费用确认都来自后端状态，不靠本页逐张回调。
    const lastSeriesStreamImageRef = useRef<string | undefined>(undefined);
    const awaitingApprovalRef = useRef('');
    const connectionNoticeRef = useRef('');
    const activeEditOperationRef = useRef<ImageEditOperation | null>(null);
    const promptJobApprovalRef = useRef<(session: GenerationSeriesSession, awaiting: { cost: number; completedCount: number; requestedCount: number }) => Promise<void>>(async () => {});
    const [preparingStage, setPreparingStage] = useState<'preparing' | GenerationJobStage | null>(null);
    const preparingGeneration = preparingStage !== null;
    const isGenerating = preparingGeneration || isImageGenerating || Boolean(generationSeries);
    // 图片编辑本地底图／蒙版预处理尚未发往后端，仍允许用户切回其它模式（迟到错误按提交模式丢弃）。
    const modeSwitchLocked = (preparingGeneration && preparingStage !== 'preparing_references') || isImageGenerating || Boolean(generationSeries);
    const latestGenerationStateRef = useRef({ apiKey: effectiveApiKey, subscription: novelaiStatus, isGenerating });
    latestGenerationStateRef.current = { apiKey: effectiveApiKey, subscription: novelaiStatus, isGenerating };
    const [queueSnapshot, setQueueSnapshot] = useState<{ state: GenerationQueueSnapshot; epoch: number } | null>(null);
    const [pausePending, setPausePending] = useState(false);
    const [intervalPending, setIntervalPending] = useState(false);
    const intervalRevisionRef = useRef(0);
    const queueEpochRef = useRef(0);
    const minExternalQueueEpochRef = useRef(0);
    const postGenSyncEpochRef = useRef(0);
    const prevGeneratingRef = useRef(false);
    if (prevGeneratingRef.current && !isGenerating) {
      // 本页刚刚结束生成：拿到结束之后的新队列回执前，不拿生图期间的旧快照误报「此 Key 正在生成」。
      const nextEpoch = ++queueEpochRef.current;
      minExternalQueueEpochRef.current = nextEpoch;
      postGenSyncEpochRef.current = nextEpoch;
    }
    prevGeneratingRef.current = isGenerating;
    const refreshQueueRef = useRef<((force?: boolean) => void) | null>(null);
    useEffect(() => {
      setQueueSnapshot(null);
      setPausePending(false);
      setIntervalPending(false);
      intervalRevisionRef.current++;
      minExternalQueueEpochRef.current = ++queueEpochRef.current;
      postGenSyncEpochRef.current = 0;
      if (!effectiveApiKey) { refreshQueueRef.current = null; return; }
      let cancelled = false, reading = false, pendingForce = false, lastRead = -Infinity, busy = false;
      const refresh = async (force = false) => {
        if (cancelled || document.hidden) return;
        if (reading) {
          if (force) pendingForce = true;
          return;
        }
        if (!force && Date.now() - lastRead < (busy || latestGenerationStateRef.current.isGenerating ? 1000 : 5000)) return;
        reading = true; lastRead = Date.now();
        const revision = intervalRevisionRef.current;
        const startedEpoch = queueEpochRef.current;
        try {
          const status = await getGenerationQueue(effectiveApiKey);
          if (!cancelled && revision === intervalRevisionRef.current && Number.isSafeInteger(status.total) && typeof status.paused === 'boolean') {
            busy = status.total > status.completed;
            setQueueSnapshot({ state: status, epoch: startedEpoch });
          }
        }
        catch { /* 保留最后已知进度，接口异常由提交与暂停操作明确提示。 */ }
        finally {
          reading = false;
          if (!cancelled && pendingForce) {
            pendingForce = false;
            void refresh(true);
          }
        }
      };
      refreshQueueRef.current = force => { void refresh(force); };
      const onVisible = () => { if (!document.hidden) void refresh(true); };
      void refresh(true); const timer = setInterval(() => { void refresh(); }, 1000);
      document.addEventListener('visibilitychange', onVisible);
      return () => { cancelled = true; refreshQueueRef.current = null; clearInterval(timer); document.removeEventListener('visibilitychange', onVisible); };
    }, [effectiveApiKey]);
    const queueFreshForExternalCheck = Boolean(queueSnapshot && queueSnapshot.epoch >= minExternalQueueEpochRef.current);
    const queueState: GenerationQueueSnapshot | null = queueSnapshot
      ? (!isGenerating && !queueFreshForExternalCheck
        ? { ...queueSnapshot.state, busy: queueSnapshot.state.paused, completed: queueSnapshot.state.total, pausing: false }
        : queueSnapshot.state)
      : null;
    const postGenSyncTargetEpoch = !isGenerating ? postGenSyncEpochRef.current : 0;
    useEffect(() => {
      if (!effectiveApiKey || isGenerating || postGenSyncTargetEpoch <= 0) return;
      if ((queueSnapshot?.epoch ?? 0) >= postGenSyncTargetEpoch) return;
      refreshQueueRef.current?.(true);
    }, [effectiveApiKey, isGenerating, postGenSyncTargetEpoch]);
    const toggleQueuePause = async () => {
      if (pausePending) return;
      const targetKey = effectiveApiKey;
      setPausePending(true);
      try {
        const state = queueState || await getGenerationQueue(targetKey);
        if (typeof state.paused !== 'boolean') throw new Error('后端尚未支持暂停队列，请重启工坊后再试');
        const next = await setGenerationQueuePaused(targetKey, !state.paused);
        if (latestGenerationStateRef.current.apiKey === targetKey) setQueueSnapshot({ state: next, epoch: queueEpochRef.current });
      } catch (error) { if (latestGenerationStateRef.current.apiKey === targetKey) notify((error as Error).message, 'error'); }
      finally { if (latestGenerationStateRef.current.apiKey === targetKey) setPausePending(false); }
    };
    const changeGenerationInterval = async (seconds: number, jitterPercent?: number) => {
      if (intervalPending || !effectiveApiKey) return;
      const targetKey = effectiveApiKey;
      const revision = ++intervalRevisionRef.current;
      setIntervalPending(true);
      try {
        const next = await setGenerationInterval(targetKey, seconds, jitterPercent);
        if (latestGenerationStateRef.current.apiKey === targetKey && revision === intervalRevisionRef.current) setQueueSnapshot({ state: next, epoch: queueEpochRef.current });
      } catch (error) { if (latestGenerationStateRef.current.apiKey === targetKey) notify((error as Error).message, 'error'); }
      finally { if (latestGenerationStateRef.current.apiKey === targetKey && revision === intervalRevisionRef.current) { intervalRevisionRef.current++; setIntervalPending(false); } }
    };
    // 本页自动模式且开启 Key 池避忙并发时，只要池内尚有其他空闲可用 Key，就不因当前默认 Key 正被别页占用而锁死主按钮。
    const canAvoidBusyConcurrently = Boolean(
      !selectedKeyEntry
      && keyPool.config.enabled
      && keyPool.config.avoidBusy !== false
      && keyPool.members.some(member => member.availableForOpus && !activeGenerationKeys.has(member.entry.key.trim())),
    );
    const externalGenerationBusy = !canAvoidBusyConcurrently && queueFreshForExternalCheck && Boolean(queueState && queueState.total > queueState.completed) && !isGenerating;
    const generationUnavailableLabel = externalGenerationBusy ? t("此 Key 正在生成") : queueState?.paused ? t("队列已暂停") : undefined;
    const stopGenerationSeries = React.useCallback(() => {
        if (!generationSeriesRef.current) return;
        stopGenerationSeriesSession(generationSeriesRef.current);
    }, []);
    const [isSwitchingMode, setIsSwitchingMode] = useState(false);
    const modeTransitionRef = useRef(false);
    const [generationProgress, setGenerationProgress] = useState<{ step: number; total: number } | null>(null);
    const [isUploading, setIsUploading] = useState(false);
    const [generatedImage, setGeneratedImage] = useState<string | null>(null);
    const artistSampleJobsRef = useRef(new Map<string, string>());
    const [savingArtistSample, setSavingArtistSample] = useState(false);
    const [artistSampleRandomSeed, setArtistSampleRandomSeed] = useState(false);
    useEffect(() => { setArtistSampleTarget(null); artistSampleJobsRef.current.clear(); }, [chain.id]);
    const [previewHistory, setPreviewHistory] = useState<LocalGenItem[]>([]);
    const [linkStyleTarget, setLinkStyleTarget] = useState<{ ids: string[]; currentChainId?: string } | null>(null);
    const [linkingStyleChain, setLinkingStyleChain] = useState(false);
    const [previewIndex, setPreviewIndex] = useState(0);
    const [previewMode, setPreviewMode] = useState<'history' | 'cover' | 'result' | 'unsaved'>('cover');
    const previewHistoryLoadRevisionRef = useRef(0);
    const previewSelectionRevisionRef = useRef(0);
    const [browsedPreview, setBrowsedPreview] = useState<{ mode: GenerationMode; image: string }>();
    const [generationError, setGenerationError] = useState<{ mode: GenerationMode; message: string } | null>(null);
    const generationInFlightRef = useRef(false);
    // 生成是长任务：用户在生成途中离开编辑页（edit 视图不常驻）后，异步回调只能写持久层，
    // 不得再触碰本组件状态。
    const mountedRef = useRef(true);
    useEffect(() => {
        mountedRef.current = true;
        return () => { mountedRef.current = false; };
    }, []);
    // 最近一次生成结果的内存 blob：卸载时 blob: 预览可能已被 revoke，自动补封面用它兜底。
    const lastGeneratedBlobRef = useRef<Blob | null>(null);
    const [imageEditBaseImage, setImageEditBaseImage] = useState<string | null>(null);
    const [imageEditBaseVersion, setImageEditBaseVersion] = useState(0);
    const [imageEditPreviewImage, setImageEditPreviewImage] = useState<string | null>(null);
    const lastSeriesPreviewRef = useRef<string | undefined>(undefined);
    const workspaceKey = getLabWorkspaceSessionKey(chain.id);
    // 「记住上次生图设置」作用于实验室及其多草稿：从风格串等入口打开时只保留本次页面会话草稿，不跨重启恢复。
    const rememberWorkspaceAcrossRestarts = isPlayground && rememberGenerationSettings;
    const workspaceFallback = createLabWorkspaceSession(chain.basePrompt || '', String(chain.variableValues?.subject || ''), chain.negativePrompt || '', normalizeParams(chain.params), Object.fromEntries((chain.modules || []).map(module => [module.id, module.isActive])));
    // 首次进入编辑模式也带上完整风格模块；之后各模式沿用自己的独立草稿。
    for (const draft of Object.values(workspaceFallback.edits)) {
        draft.prompt = compilePrompt(chain, String(chain.variableValues?.subject || ''));
    }
    const [workspaceSession, setWorkspaceSession] = useState<LabWorkspaceSession>(() => openLabWorkspaceSession(workspaceKey, workspaceFallback, rememberWorkspaceAcrossRestarts, generationMemory));
    const [imageEditMaskData, setImageEditMaskData] = useState<string | undefined>();
  const imageEditGenerateFnRef = useRef<(() => void) | null>(null);
  const imageEditQueueFnRef = useRef<((placement: GenerationPlacement) => void) | null>(null);
  const [imageEditGenerateBar, setImageEditGenerateBar] = useState<{ costLabel: string; canGenerate: boolean; canQueue: boolean; unavailableLabel?: string } | null>(null);
  const handleImageEditGenerateBarChange = React.useCallback((bar: { generate: () => void; queue: (placement: GenerationPlacement) => void; costLabel: string; canGenerate: boolean; canQueue: boolean; unavailableLabel?: string }) => {
    imageEditGenerateFnRef.current = bar.generate;
    imageEditQueueFnRef.current = bar.queue;
    setImageEditGenerateBar(previous => previous && previous.costLabel === bar.costLabel && previous.canGenerate === bar.canGenerate && previous.canQueue === bar.canQueue && previous.unavailableLabel === bar.unavailableLabel ? previous : { costLabel: bar.costLabel, canGenerate: bar.canGenerate, canQueue: bar.canQueue, unavailableLabel: bar.unavailableLabel });
  }, []);
    const [imageEditBaseLoading, setImageEditBaseLoading] = useState(false);
    const maskSaveRevisionRef = useRef(0);
    const maskSaveTimerRef = useRef<number | null>(null);
    const pendingMaskSaveRef = useRef<{ operation: ImageEditOperation; data: string; revision: number } | null>(null);
    const editBaseResolveRevisionRef = useRef(0);
    const workspaceInitializedKeyRef = useRef(workspaceKey);

    useEffect(() => () => {
        if (generatedImage?.startsWith('blob:')) URL.revokeObjectURL(generatedImage);
    }, [generatedImage]);
    const importInputRef = useRef<HTMLInputElement>(null);
    const importDragDepthRef = useRef(0);
    const [isImportDragActive, setIsImportDragActive] = useState(false);
    const [translationPending, setTranslationPending] = useState(false);
    const [proofreadPending, setProofreadPending] = useState(false);
    const [hasTranslatablePrompts, setHasTranslatablePrompts] = useState(false);
    const [hasProofreadablePrompts, setHasProofreadablePrompts] = useState(false);
    const [lastProofread, setLastProofread] = useState<{
        summary: LabProofreadSummary;
        mode: GenerationMode;
        appliedSignature: string;
        undo: () => void;
    } | null>(null);
    const [proofreadSummaryOpen, setProofreadSummaryOpen] = useState(false);
    const [translationRevision, setTranslationRevision] = useState(0);
    useEffect(() => subscribeTagTranslations(() => setTranslationRevision(v => v + 1)), []);
    const [selectedEditorTab, setMobileEditorTab] = useState<'global' | 'character' | 'reference' | 'params'>('global');
    const [categoryTab, setCategoryTab] = useState('style');
    const supportsReferences = activeModelInfo.supportsVibes || activeModelInfo.supportsCharacterReferences;
    const mobileEditorTab = selectedEditorTab === 'reference' && !supportsReferences ? 'global' : selectedEditorTab;
    useEffect(() => {
        if (!supportsReferences) setMobileEditorTab(tab => tab === 'reference' ? 'global' : tab);
    }, [supportsReferences]);
    const [promptToolbarSlot, setPromptToolbarSlot] = useState<PromptToolbarSlot | null>(null);
    const agentPromptScopeRef = useRef<HTMLDivElement>(null);
    const agentEditorMountedRef = useRef(true);
    useEffect(() => { agentEditorMountedRef.current = true; return () => { agentEditorMountedRef.current = false; }; }, []);
    const agentTargetRef = useRef<PromptAgentDraft['target']>(undefined);
    const agentEditGenerateRef = useRef<((draft: PromptAgentDraft, onApproved?: () => Promise<void>, count?: number, placement?: GenerationPlacement) => Promise<PromptAgentGenerationResult | boolean>) | null>(null);
    const editorRevisionRef = useRef(0);
    const agentRunRevisionRef = useRef(0);

    useEffect(() => {
        const viewport = window.visualViewport;
        if (!viewport) return;
        const updateKeyboardOffset = () => {
            const active = document.activeElement;
            const editingPrompt = active instanceof HTMLTextAreaElement || active instanceof HTMLInputElement;
            // 软键盘弹起时 visualViewport 会被压缩（高度小于布局视口），
            // 底栏据此上移避让；每次从当前 visualViewport 读高度，避免闭包旧值。
            const visualHeight = window.visualViewport?.height ?? window.innerHeight;
            const lift = window.innerHeight - visualHeight;
            if (editingPrompt && lift > 120) {
                setKeyboardOffset(lift);
            } else if (lift <= 120) {
                setKeyboardOffset(0);
            }
        };
        updateKeyboardOffset();
        viewport.addEventListener('resize', updateKeyboardOffset);
        window.addEventListener('focusin', updateKeyboardOffset);
        window.addEventListener('focusout', updateKeyboardOffset);
        return () => {
            viewport.removeEventListener('resize', updateKeyboardOffset);
            window.removeEventListener('focusin', updateKeyboardOffset);
            window.removeEventListener('focusout', updateKeyboardOffset);
        };
    }, []);

    // --- Initialization ---

    // --- Initialization ---
    const prevChainIdRef = useRef<string | null>(null);
    const lastPropsFingerprintRef = useRef<string | null>(null);
    const referenceImportTokenRef = useRef(0);
    const [presetSources, setPresetSources] = useState<Partial<Record<PresetSection, PresetSource>>>({});
    const [characterPresetSources, setCharacterPresetSources] = useState<Record<string, PresetSource>>({});

    const markPresetSectionModified = (section: PresetSection) => {
        setPresetSources(previous => previous[section]
            ? { ...previous, [section]: { ...previous[section]!, modified: true } }
            : previous);
    };
    const markCharacterSourceModified = (id: string) => {
        setCharacterPresetSources(previous => previous[id]
            ? { ...previous, [id]: { ...previous[id], modified: true } }
            : previous);
    };
    const clearPresetSources = () => {
        setPresetSources({});
        setCharacterPresetSources({});
    };

    const sourceChainId = chain.id;
    const styleCover = useStyleCover(chain, !isPlayground && chain.type === 'style', previewHistory);
    const trajectory = useTrajectoryOrigins(setWorkspaceSession, styleCover);
    const trajectoryOpenRef = useRef(false);
    const activeGenerationMode = workspaceSession.activeMode;
    const sectionedActive = sectionedPrompt && activeGenerationMode === 'text-to-image';
    const showReference = sectionedActive ? categoryTab === 'reference' : mobileEditorTab === 'reference';
    const showParams = sectionedActive ? categoryTab === 'params' : mobileEditorTab === 'params';
    const canSaveActiveModeToLibrary = canSaveLabModeToLibrary(activeGenerationMode);
    const activeEditOperation = activeGenerationMode === 'text-to-image' ? null : activeGenerationMode;
    activeEditOperationRef.current = activeEditOperation;
    const errorMsg = generationError?.mode === activeGenerationMode ? generationError.message : null;
    const setErrorMsg = (message: string | null) => {
        // 异步准备失败只反馈给提交时的模式，不能覆盖用户切换后的工作区。
        if (message && (activeEditOperationRef.current || 'text-to-image') !== activeGenerationMode) return;
        setGenerationError(message ? { mode: activeGenerationMode, message } : null);
    };
    useEffect(() => { setGenerationError(null); }, [activeGenerationMode, chain.id]);
    const generationSession = getGenerationSeriesSession(chain.id);
    const generationState: GenerationJobState = generationSession
        ? (generationSession.state === 'waiting' && generationSession.progress.current >= generationSession.progress.total ? 'saving' : generationSession.state)
        : (preparingGeneration || isImageGenerating) ? 'preparing' : 'waiting';
    const generationStage: GenerationJobStage | undefined = generationSession
        ? generationSession.stage
        : (preparingStage && preparingStage !== 'preparing' ? preparingStage : undefined);
    const generationCountControl = { continuousGenerationEnabled, count: effectiveGenerationCount, onCountChange: setGenerationCount, series: generationSeries, onStop: stopGenerationSeries, queueState, onTogglePause: () => { void toggleQueuePause(); }, pausePending,
        generationState, generationStage,
        intervalSeconds: queueState?.intervalSeconds, onIntervalChange: (seconds: number) => { void changeGenerationInterval(seconds); }, intervalPending: intervalPending || !effectiveApiKey,
        intervalJitterPercent: queueState?.intervalJitterPercent ?? 0,
        onIntervalJitterChange: (percent: number) => { void changeGenerationInterval(queueState?.intervalSeconds ?? 2, percent); },
        ...keyControl,
        keySelectorDisabled: isGenerating,
        onQueue: continuousGenerationEnabled ? (placement: GenerationPlacement) => { void (activeEditOperation ? imageEditQueueFnRef.current?.(placement) : handleGenerate(placement)); } : undefined,
        queued: queueState ? queueState.waiting.map(task => ({ id: task.token, progress: { current: task.completed, total: task.total, position: task.position, stopping: false }, onCancel: () => { const local = queuedGenerations.find(session => session.token === task.token); if (local) stopGenerationSeriesSession(local); else void cancelGenerationJob(effectiveApiKey, task.token).catch(error => notify(error.message, 'error')); } })) : queuedGenerations.map(session => ({ id: session.token, progress: session.progress, onCancel: () => stopGenerationSeriesSession(session) })),
        queueDisabled: !effectiveApiKey || imageEditBaseLoading || Boolean(activeEditOperation && !imageEditGenerateBar?.canQueue) };
    const activeEditDraft = activeEditOperation ? workspaceSession.edits[activeEditOperation] : null;
    const textToImageLocks = normalizeLabSectionLocks(workspaceSession.textToImage.locks);
    const activeModeLocks: LabSectionLocks = activeEditOperation
        ? normalizeLabSectionLocks(workspaceSession.edits[activeEditOperation].locks)
        : textToImageLocks;
    const activeModeCharacters = activeEditOperation
        ? (workspaceSession.edits[activeEditOperation].params.characters || [])
        : (params.characters || []);
    const activeLabLayout = labPageLayouts[activeGenerationMode];
    const CHAIN_COVER_VIRTUAL_ID = '__chain_cover__';
    const EDIT_PREVIEW_VIRTUAL_ID = '__edit_preview__';
    // 真实历史仍单独管理，封面只补进预览和轨迹，不能被当成当前串的历史移除。
    const [characterCover, setCharacterCover] = useState<{ url: string; sourceId: string }>();
    const coverId = styleCover?.sourceId ?? (isCharacterMode && characterCover?.url === chain.previewImage ? characterCover?.sourceId : undefined);
    const coverHistoryItem = previewHistory.find(item => coverId ? item.id === coverId : item.imageUrl === chain.previewImage);
    const trajectoryHistory = useMemo(() => styleCover?.item && !coverHistoryItem
        ? [...previewHistory, styleCover.item] : previewHistory, [previewHistory, styleCover?.item, coverHistoryItem]);
    const chainCoverItem = useMemo<LocalGenItem | undefined>(() => {
        if (isPlayground || !chain.previewImage) return undefined;
        if (styleCover) return styleCover.item;
        return {
            id: CHAIN_COVER_VIRTUAL_ID,
            imageUrl: chain.previewImage,
            prompt: finalPrompt,
            negativePrompt,
            params: stripTransientHistoryParams(params),
            createdAt: chain.updatedAt || chain.createdAt || 0,
            isFavorite: false,
        };
    }, [isPlayground, chain.previewImage, chain.updatedAt, chain.createdAt, styleCover, finalPrompt, negativePrompt, params]);
    const selectedPreviewItem = previewMode === 'history' ? previewHistory.find(item => item.imageUrl === generatedImage) || null : null;
    const selectedPreviewIndex = selectedPreviewItem ? previewHistory.indexOf(selectedPreviewItem) : previewIndex;
    const displayedPreviewImage = selectedPreviewItem?.imageUrl || generatedImage;
    const displayedPreviewItem = previewHistory.find(item => item.imageUrl === displayedPreviewImage);
    const activeStageImage = displayedPreviewImage || (!isPlayground ? chain.previewImage : undefined) || null;
    // 独立封面（风格串自带封面且不在当前历史中，也不是刚由历史中某张图设出来的同源封面）纳入胶片条与翻页队列。
    const hasStandaloneCover = Boolean(!isPlayground && chain.previewImage && !coverHistoryItem);
    const totalPreviewCount = previewHistory.length + (hasStandaloneCover ? 1 : 0);
    const imageEditPreviewHistoryIndex = imageEditPreviewImage ? previewHistory.findIndex(item => item.imageUrl === imageEditPreviewImage) : -1;
    // 顶栏反推入口只在文生图与图生图常驻：打开空面板让用户上传图片，不自动拿底图或结果去反推。
    const openReverseTagPanel = () => {
        setReverseTagImage(null);
        setReverseTagOpen(true);
    };
    const imageEditPreviewItem = imageEditPreviewHistoryIndex >= 0 ? previewHistory[imageEditPreviewHistoryIndex] : null;
    // 「当前预览」底图来源：优先取当前右侧预览区正在显示的图，右侧为空时顺滑回退到文生图当前预览 / 最新历史 / 封面。
    const previewSource = useMemo<{ item?: LocalGenItem; isFallback: boolean }>(() => {
        if (imageEditPreviewImage) {
            if (imageEditPreviewItem) return { item: imageEditPreviewItem, isFallback: false };
            if (chainCoverItem && imageEditPreviewImage === chain.previewImage) return { item: chainCoverItem, isFallback: false };
            return {
                item: {
                    id: EDIT_PREVIEW_VIRTUAL_ID,
                    imageUrl: imageEditPreviewImage,
                    prompt: activeEditDraft?.prompt ?? finalPrompt,
                    negativePrompt: activeEditDraft?.negativePrompt ?? negativePrompt,
                    params: stripTransientHistoryParams(activeEditDraft?.params ?? params),
                    createdAt: 0,
                    isFavorite: false,
                },
                isFallback: false,
            };
        }
        if (displayedPreviewItem) return { item: displayedPreviewItem, isFallback: true };
        if (displayedPreviewImage) {
            if (chainCoverItem && displayedPreviewImage === chain.previewImage) return { item: chainCoverItem, isFallback: true };
            return {
                item: {
                    id: EDIT_PREVIEW_VIRTUAL_ID,
                    imageUrl: displayedPreviewImage,
                    prompt: finalPrompt,
                    negativePrompt,
                    params: stripTransientHistoryParams(params),
                    createdAt: 0,
                    isFavorite: false,
                },
                isFallback: true,
            };
        }
        return { item: (previewMode === 'cover' && chainCoverItem) || previewHistory[0] || chainCoverItem, isFallback: true };
    }, [
        imageEditPreviewImage,
        imageEditPreviewItem,
        chainCoverItem,
        chain.previewImage,
        activeEditDraft?.prompt,
        activeEditDraft?.negativePrompt,
        activeEditDraft?.params,
        finalPrompt,
        negativePrompt,
        params,
        displayedPreviewItem,
        displayedPreviewImage,
        previewMode,
        previewHistory,
    ]);
    const previewSourceItem = previewSource.item;
    const imageEditPreviewDuration = formatGenerationDuration(readGenerationDurationMs(imageEditPreviewItem));
    const imageEditPreviewBaseLabel = imageEditPreviewHistoryIndex >= 0 ? `${imageEditPreviewHistoryIndex + 1} / ${previewHistory.length}` : undefined;
    const imageEditPreviewHistoryLabel = imageEditPreviewBaseLabel && imageEditPreviewDuration
        ? `${imageEditPreviewBaseLabel} · ${imageEditPreviewDuration}`
        : (imageEditPreviewBaseLabel || imageEditPreviewDuration || undefined);
    const currentPreviewCover = decideCurrentPreviewCover(displayedPreviewImage, chain.previewImage);
    const hasPendingPreviewCover = !isPlayground && chain.type === 'style' && currentPreviewCover.needsUpload;
    const canSaveCurrentChain = hasChanges || hasPendingPreviewCover;
    const lightboxItem = lightboxImg ? previewHistory.find(item => item.imageUrl === lightboxImg) || null : null;
    const lightboxDuration = formatGenerationDuration(readGenerationDurationMs(lightboxItem));
    const displayedPreviewDuration = formatGenerationDuration(readGenerationDurationMs(selectedPreviewItem));
    const currentPreviewPosition = selectedPreviewItem
        ? `${selectedPreviewIndex + 1} / ${previewHistory.length}${displayedPreviewDuration ? ` · ${displayedPreviewDuration}` : ''}`
        : previewMode === 'result'
            ? '刚刚生成 · 正在保存历史'
        : previewMode === 'unsaved'
            ? '刚刚生成 · 历史保存失败'
        : previewHistory.length > 0
            ? `封面 · 历史 ${previewHistory.length} 张`
            : '当前封面';

    const reloadPreviewHistory = async (
        targetSourceChainId = sourceChainId,
        options?: { authoritative?: boolean; preferredId?: string | null },
    ) => {
        const loadRevision = ++previewHistoryLoadRevisionRef.current;
        const selectionRevision = previewSelectionRevisionRef.current;
        const history = await localHistory.getBySourceChain(targetSourceChainId);
        if (!mountedRef.current || loadRevision !== previewHistoryLoadRevisionRef.current) return;
        const activeSessionItem = getGenerationSeriesSession(chain.id)?.lastSavedItem;
        if (options?.authoritative) {
            const nextList = activeSessionItem
                && (activeSessionItem.sourceChainId || 'playground') === targetSourceChainId
                && !history.some(item => item.id === activeSessionItem.id)
                ? [activeSessionItem, ...history]
                : history;
            const sorted = [...new Map(nextList.map(item => [item.id, item])).values()]
                .sort((a, b) => b.createdAt - a.createdAt);
            setPreviewHistory(sorted);
            setGeneratedImage(current => {
                if (!current || sorted.some(item => item.imageUrl === current)) return current;
                if (sorted.length > 0) {
                    setPreviewIndex(0);
                    setPreviewMode('history');
                    return sorted[0].imageUrl;
                }
                setPreviewIndex(0);
                setPreviewMode('cover');
                return null;
            });
            setImageEditPreviewImage(current => {
                if (!current || current === chain.previewImage || sorted.some(item => item.imageUrl === current)) return current;
                return sorted[0]?.imageUrl || null;
            });
            return;
        }
        // 历史请求可能晚于本次生成完成；合并新结果，不能把预览拉回请求时的旧图。
        setPreviewHistory(previous => [...new Map([...history, ...previous].map(item => [item.id, item])).values()]
            .sort((a, b) => b.createdAt - a.createdAt));
        if (activeSessionItem || targetSourceChainId === 'playground' || selectionRevision !== previewSelectionRevisionRef.current) return;
        const preferredIndex = history.findIndex(item => item.id === options?.preferredId);
        const preferCover = preferredIndex < 0 && !!options?.preferredId
            && (options.preferredId === styleCover?.sourceId || options.preferredId === styleCover?.fallback.id);
        const nextIndex = Math.max(0, preferredIndex);
        setPreviewIndex(nextIndex);
        if (history.length > 0 && !preferCover) {
            setPreviewMode('history');
            setGeneratedImage(history[nextIndex].imageUrl);
        } else {
            setPreviewMode('cover');
            setGeneratedImage(null);
        }
    };

    const showHistoryAt = (index: number) => {
        if (totalPreviewCount === 0) return;
        const nextIndex = ((index % totalPreviewCount) + totalPreviewCount) % totalPreviewCount;
        if (styleCover) setBrowsedPreview({ mode: activeGenerationMode, image: previewHistory[nextIndex]?.imageUrl ?? styleCover.fallback.imageUrl });
        if (hasStandaloneCover && nextIndex === previewHistory.length && chain.previewImage) {
            if (activeEditOperation) {
                setImageEditPreviewImage(chain.previewImage);
            } else {
                previewSelectionRevisionRef.current += 1;
                setPreviewIndex(nextIndex);
                setPreviewMode('cover');
                setGeneratedImage(null);
            }
            return;
        }
        const nextImage = previewHistory[nextIndex].imageUrl;
        if (activeEditOperation) {
            setImageEditPreviewImage(nextImage);
        } else {
            previewSelectionRevisionRef.current += 1;
            setPreviewIndex(nextIndex);
            setPreviewMode('history');
            setGeneratedImage(nextImage);
        }
    };

    const coverIndex = coverHistoryItem ? previewHistory.indexOf(coverHistoryItem) : previewHistory.length;
    const coverPreviewId = coverHistoryItem?.id ?? (hasStandaloneCover ? CHAIN_COVER_VIRTUAL_ID : null);
    const activePreviewIndex = activeEditOperation
        ? (imageEditPreviewHistoryIndex >= 0
            ? imageEditPreviewHistoryIndex
            : (imageEditPreviewImage === chain.previewImage ? coverIndex : selectedPreviewIndex))
        : (previewMode === 'cover' && coverPreviewId ? coverIndex : selectedPreviewIndex);
    const activeHistoryId = activeEditOperation
        ? imageEditPreviewItem?.id ?? (imageEditPreviewImage === chain.previewImage ? coverPreviewId : null)
        : displayedPreviewItem?.id ?? (previewMode === 'cover' ? coverPreviewId : null);
    const previewFilmstripItems = useMemo(() => {
        const items: PreviewFilmstripItem[] = previewHistory.map(item => ({
            id: item.id,
            imageUrl: item.imageUrl,
            width: item.params?.width,
            height: item.params?.height,
            createdAt: item.createdAt,
        }));
        if (hasStandaloneCover && chain.previewImage) {
            items.push({
                id: CHAIN_COVER_VIRTUAL_ID,
                imageUrl: chain.previewImage,
                label: '封面',
                width: chainCoverItem?.params.width,
                height: chainCoverItem?.params.height,
                createdAt: chain.updatedAt || chain.createdAt || 0,
            });
        }
        return items;
    }, [previewHistory, hasStandaloneCover, chain.previewImage, chainCoverItem, chain.updatedAt, chain.createdAt]);

    // 过程预览、未保存成图和恢复的编辑结果也能点开。翻看旧图时保留原结果，不用历史图覆盖它。
    const extraPreviewImage = activeHistoryId ? null : (activeEditOperation ? imageEditPreviewImage : displayedPreviewImage);
    const lightboxItems = useMemo(() => extraPreviewImage ? [{
        id: EDIT_PREVIEW_VIRTUAL_ID, imageUrl: extraPreviewImage, label: '当前预览图',
    }, ...previewFilmstripItems] : previewFilmstripItems, [extraPreviewImage, previewFilmstripItems]);
    const openHistoryAt = (index: number) => {
        const item = lightboxItems[index];
        if (!item) return;
        if (!extraPreviewImage) showHistoryAt(index);
        setLightboxImg(item.imageUrl);
    };
    const stepPreview = (delta: number) => {
        if (!lightboxImg) return showHistoryAt(activePreviewIndex + delta);
        const count = lightboxItems.length;
        if (count < 2) return;
        const current = lightboxItems.findIndex(item => item.imageUrl === lightboxImg);
        openHistoryAt(current < 0 ? 0 : (current + delta + count) % count);
    };
    const showPreviousHistory = () => stepPreview(-1);
    const showNextHistory = () => stepPreview(1);

    const handleRemoveCurrentHistory = async (targetItem = selectedPreviewItem) => {
        if (!targetItem) return;

        try {
            await localHistory.unlinkFromSourceChain(targetItem.id);

            const removedIndex = previewHistory.findIndex(item => item.id === targetItem.id);
            const nextHistory = previewHistory.filter(item => item.id !== targetItem.id);
            setPreviewHistory(nextHistory);

            if (activeEditOperation) {
                const nextImage = nextHistory[Math.min(Math.max(0, removedIndex), nextHistory.length - 1)]?.imageUrl || null;
                setImageEditPreviewImage(nextImage);
                if (lightboxImg) setLightboxImg(nextImage);
            } else if (nextHistory.length === 0) {
                setPreviewIndex(0);
                setPreviewMode('cover');
                setGeneratedImage(null);
                if (lightboxImg) setLightboxImg(null);
            } else {
                const nextIndex = Math.min(Math.max(0, removedIndex), nextHistory.length - 1);
                const nextImage = nextHistory[nextIndex].imageUrl;
                setPreviewIndex(nextIndex);
                setPreviewMode('history');
                setGeneratedImage(nextImage);
                if (lightboxImg) setLightboxImg(nextImage);
            }

            notify('已从当前风格串历史组移除，历史页仍会保留。', 'success');
        } catch (error) {
            console.error('移除历史组图片失败:', error);
            notify('移除失败，请稍后重试。', 'error');
        }
    };

    const handleOpenLinkStyleChain = (item?: LocalGenItem | null) => {
        if (!item || isSystemManagedHistorySource(item.sourceChainId)) return;
        setLinkStyleTarget({
            ids: [item.id],
            currentChainId: item.sourceChainType === 'style' ? item.sourceChainId : undefined,
        });
    };

    const handleConfirmLinkStyleChain = async (targetChain: PromptChain) => {
        if (!linkStyleTarget || linkingStyleChain) return;
        setLinkingStyleChain(true);
        try {
            const result = await localHistory.linkToSourceChain(linkStyleTarget.ids, { id: targetChain.id, name: targetChain.name });
            if (result.updatedCount > 0) {
                const updatedSet = new Set(result.updatedIds);
                if (!isPlayground && targetChain.id !== sourceChainId) {
                    setPreviewHistory(previous => previous.filter(item => !updatedSet.has(item.id)));
                } else {
                    setPreviewHistory(previous => previous.map(item => (
                        updatedSet.has(item.id)
                            ? { ...item, sourceChainId: result.sourceChainId, sourceChainName: result.sourceChainName, sourceChainType: 'style' }
                            : item
                    )));
                }
                notify(t('已添加到风格串「{0}」', [result.sourceChainName]), 'success');
                setLinkStyleTarget(null);
            } else {
                notify(t('该图片无法添加到风格串（系统托管来源受保护）'), 'error');
            }
        } catch (error) {
            notify(error instanceof Error ? error.message : t('添加到风格串失败'), 'error');
        } finally {
            setLinkingStyleChain(false);
        }
    };

    const reloadPreviewHistoryRef = useRef(reloadPreviewHistory);
    reloadPreviewHistoryRef.current = reloadPreviewHistory;
    useEffect(() => {
        if (typeof localHistory.subscribe !== 'function') return;
        let timer: ReturnType<typeof setTimeout> | null = null;
        const scheduleReload = () => {
            if (timer) clearTimeout(timer);
            timer = setTimeout(() => {
                void reloadPreviewHistoryRef.current(sourceChainId, { authoritative: true });
            }, 120);
        };
        const unsubscribe = localHistory.subscribe(change => {
            const branch = change.branch;
            if (change.type === 'trajectory' && branch) {
                setPreviewHistory(items => items.map(item => applyTrajectoryBranch(item, branch)));
                return;
            }
            if (
                change.type === 'link'
                || change.type === 'delete'
                || change.type === 'move'
                || change.type === 'purge'
                || change.type === 'clear'
                || change.type === 'cleanup'
                || change.type === 'restore'
                || (change.type === 'add' && change.external)
            ) {
                scheduleReload();
            }
        });
        return () => {
            unsubscribe();
            if (timer) clearTimeout(timer);
        };
    }, [sourceChainId]);

    const handleClearHistoryGroup = async () => {
        if (previewHistory.length === 0) return;
        if (!await confirmAction({ rememberKey: 'editor.history-unlink',
            title: '清除当前风格串的历史组？',
            message: `将从当前风格串移除 ${previewHistory.length} 张图片，但不会删除本地历史中的原图。`,
            confirmLabel: '确认清除',
            tone: 'danger',
        })) return;

        try {
            const count = await localHistory.unlinkAllFromSourceChain(sourceChainId);
            setPreviewHistory([]);
            setPreviewIndex(0);
            setPreviewMode('cover');
            setGeneratedImage(null);
            setImageEditPreviewImage(null);
            setLightboxImg(null);
            notify(`已清除 ${count} 张图片的当前风格串归属，历史页仍会保留。`, 'success');
        } catch (error) {
            console.error('清除历史组失败:', error);
            notify('清除失败，请稍后重试。', 'error');
        }
    };

    /* 实验室伪链把编辑区状态回推给 App：一键 Roll 的默认目标 / 写入基底与这里保持一致。
       其它真实链路（保存动作）仍按各自流程提交，这里只在 playground 上做轻量同步。 */
    useEffect(() => {
        if (!isPlayground) return;
        void onUpdateChain(chain.id, {
            params: stripTransientHistoryParams(params),
            variableValues: { ...(chain.variableValues || {}), subject: subjectPrompt },
        });
    }, [chain.id, params, subjectPrompt]);

    useEffect(() => {
        // Only reset state if Chain ID changes.
        // This prevents resetting unsaved work when only metadata (like cover image) updates.
        if (prevChainIdRef.current === chain.id) return;

        prevChainIdRef.current = chain.id;
        setBrowsedPreview(undefined);
        previewHistoryLoadRevisionRef.current += 1;
        previewSelectionRevisionRef.current += 1;
        setPreviewHistory([]);
        setPreviewIndex(0);
        setPreviewMode('cover');
        setGeneratedImage(null);
        clearPresetSources();

        const storedWorkspace = openLabWorkspaceSession(workspaceKey, workspaceFallback, rememberWorkspaceAcrossRestarts, generationMemory);
        workspaceInitializedKeyRef.current = workspaceKey;
        workspaceSyncBlockedRef.current = true;
        setWorkspaceSession(storedWorkspace);
        setBasePrompt(storedWorkspace.textToImage.basePrompt);
        setNegativePrompt(storedWorkspace.textToImage.negativePrompt);
        setModules((chain.modules || []).map(m => ({
            ...m,
            position: m.position || 'post'
        })));
        setParams(normalizeParams({
            seed: undefined,
            qualityToggle: true, ucPreset: 4, characters: [],
            useCoords: chain.params?.useCoords ?? false,
            variety: chain.params?.variety ?? false,
            cfgRescale: chain.params?.cfgRescale ?? 0,
            ...storedWorkspace.textToImage.params
        }));
        setChainTags(chain.tags || []);

        // 已清空的正文也是草稿，不能重新补回预设里的旧词。
        setSubjectPrompt(storedWorkspace.textToImage.subjectPrompt);

        const initialModules: Record<string, boolean> = { ...storedWorkspace.textToImage.activeModules };
        if (chain.modules) {
            chain.modules.forEach(m => {
                if (initialModules[m.id] === undefined) initialModules[m.id] = m.isActive;
            });
        }
        setActiveModules(initialModules);
        // 恢复的工作区草稿若与已落库内容不一致，必须如实标记为未保存：
        // 否则界面显示「已保存」而数据库是旧值，后续保存会把中断前的草稿静默写回。
        const persistedParams = normalizeParams({
            seed: undefined,
            qualityToggle: true, ucPreset: 4, characters: [],
            useCoords: chain.params?.useCoords ?? false,
            variety: chain.params?.variety ?? false,
            cfgRescale: chain.params?.cfgRescale ?? 0,
            ...(chain.params || {})
        });
        const restoredParams = normalizeParams({
            seed: undefined,
            qualityToggle: true, ucPreset: 4, characters: [],
            useCoords: chain.params?.useCoords ?? false,
            variety: chain.params?.variety ?? false,
            cfgRescale: chain.params?.cfgRescale ?? 0,
            ...storedWorkspace.textToImage.params
        });
        const persistedModules = (chain.modules || []).map(module => ({
            ...module,
            position: module.position || 'post' as const,
        }));
        const persistedActiveModules = Object.fromEntries(persistedModules.map(module => [module.id, module.isActive]));
        const persistedFingerprint = buildLabDirtyFingerprint({
            basePrompt: chain.basePrompt || '',
            subjectPrompt: String(chain.variableValues?.subject || ''),
            negativePrompt: chain.negativePrompt || '',
            params: persistedParams,
            modules: persistedModules,
            activeModules: persistedActiveModules,
        });
        const restoredFingerprint = buildLabDirtyFingerprint({
            basePrompt: storedWorkspace.textToImage.basePrompt,
            subjectPrompt: storedWorkspace.textToImage.subjectPrompt,
            negativePrompt: storedWorkspace.textToImage.negativePrompt,
            params: restoredParams,
            modules: persistedModules,
            activeModules: initialModules,
        });
        const restoredDiffers = restoredFingerprint !== persistedFingerprint;
        trajectory.restore(supportsTrajectory ? storedWorkspace.trajectoryOrigins : undefined, restoredDiffers);
        textUndoHistoryRef.current = createLabUndoHistory({
            basePrompt: storedWorkspace.textToImage.basePrompt,
            subjectPrompt: storedWorkspace.textToImage.subjectPrompt,
            negativePrompt: storedWorkspace.textToImage.negativePrompt,
            params: structuredClone(restoredParams),
            modules: structuredClone(persistedModules),
            activeModules: { ...initialModules },
        }, restoredFingerprint);
        editUndoHistoryRef.current = {};
        setBaselineFingerprint(isPlayground ? restoredFingerprint : persistedFingerprint);
        lastPropsFingerprintRef.current = persistedFingerprint;
        if (restoredDiffers && !isPlayground) {
            notify('已恢复上次未保存的修改，保存后才会写回风格串');
        }

        const savedOrigin = storedWorkspace.trajectoryOrigins?.['text-to-image'];
        void reloadPreviewHistory(sourceChainId, {
            preferredId: styleCover ? (savedOrigin === undefined ? styleCover.sourceId : savedOrigin) : undefined,
        });
    }, [chain.id, chain.basePrompt, chain.negativePrompt, chain.modules, chain.params, chain.name, chain.description, chain.variableValues]);
    // Dependency note: we still list props to satisfy linter, but the guard 'if (prevChainId === chain.id) return' blocks re-execution.

    // 后台常驻的风格串标签：当该串在别的标签页（如实验室归并覆盖）或其他 localhost:3000 窗口被更新，
    // 且本标签没有未保存的本地改动时，静默同步为最新配方；若有未保存改动则完整保护本地编辑。
    useEffect(() => {
        if (isPlayground || prevChainIdRef.current !== chain.id || hasChanges) return;
        const persistedParams = normalizeParams(chain.params);
        const persistedModules = (chain.modules || []).map(module => ({
            ...module,
            position: module.position || 'post' as const,
        }));
        const persistedActiveModules = Object.fromEntries(persistedModules.map(module => [module.id, module.isActive]));
        const incomingSubject = String(chain.variableValues?.subject || '');
        const incomingFingerprint = buildLabDirtyFingerprint({
            basePrompt: chain.basePrompt || '',
            subjectPrompt: incomingSubject,
            negativePrompt: chain.negativePrompt || '',
            params: persistedParams,
            modules: persistedModules,
            activeModules: persistedActiveModules,
        });
        // 保存完成后 props 可能尚未回写本轮草稿；只有 props 本身发生外部变化才允许覆盖本地。
        if (!lastPropsFingerprintRef.current) {
            lastPropsFingerprintRef.current = incomingFingerprint;
            return;
        }
        if (incomingFingerprint === lastPropsFingerprintRef.current) return;
        lastPropsFingerprintRef.current = incomingFingerprint;
        if (!baselineFingerprint || incomingFingerprint === baselineFingerprint) return;
        setBasePrompt(chain.basePrompt || '');
        setNegativePrompt(chain.negativePrompt || '');
        setSubjectPrompt(incomingSubject);
        setParams(persistedParams);
        setModules(persistedModules);
        setActiveModules(persistedActiveModules);
        setBaselineFingerprint(incomingFingerprint);
    }, [isPlayground, hasChanges, baselineFingerprint, chain.id, chain.basePrompt, chain.negativePrompt, chain.modules, chain.params, chain.variableValues]);

    // 外部填入优先于重挂载恢复的旧草稿；正文为空也要同步。
    useEffect(() => {
        if (!sectionsRevision || !chain.params) return;
        setParams(normalizeParams(chain.params));
        setSubjectPrompt(chain.variableValues?.subject ?? mergePromptSections(chain.params._promptSections));
    }, [sectionsRevision]);

    // --- sessionStorage 侦听：接收来自历史/灵感页面的一键导入数据 ---
    useEffect(() => {
        if (!labActive) return;
        const raw = sessionStorage.getItem(IMPORT_SESSION_KEY);
        if (!raw) return;

        try {
            const data = JSON.parse(raw) as PendingImportData | PromptFragmentImport | BaseImageImport;
            // 清除标志位，防止重复消费
            sessionStorage.removeItem(IMPORT_SESSION_KEY);
            // 应用数据到当前编辑器
            applyImportData(data);
        } catch (e) {
            console.error('解析 pending import 数据失败', e);
            sessionStorage.removeItem(IMPORT_SESSION_KEY);
        }
    }, [chain.id, externalImportToken, labActive]); // Also consume when a kept-alive playground receives a fresh external import.

    useEffect(() => {
        const syncApiKey = (event: Event) => {
            const nextValue = event instanceof CustomEvent
                ? String(event.detail || '')
                : (sessionStorage.getItem('nai_api_key') || localStorage.getItem('nai_api_key') || '');
            if (generationSeriesRef.current && nextValue !== generationSeriesRef.current.key) {
                stopGenerationSeriesSession(generationSeriesRef.current);
            }
            setApiKey(nextValue);
        };
        window.addEventListener('nai-api-key-changed', syncApiKey);
        window.addEventListener('storage', syncApiKey);
        return () => {
            window.removeEventListener('nai-api-key-changed', syncApiKey);
            window.removeEventListener('storage', syncApiKey);
        };
    }, []);

    // 大图灯箱键盘可达性：Esc 关闭（不受历史张数限制）、打开会话时焦点移入关闭按钮、
    // 会话结束（关闭）后把焦点归还给触发元素。左右方向键仅在多张历史时切换。
    // 用 latest-ref 调用最新 handler；effect 仅依赖 lightboxImg，避免历史切换重注册时误抢焦点。
    const lightboxCloseBtnRef = useRef<HTMLButtonElement | null>(null);
    const lightboxOpenerRef = useRef<HTMLElement | null>(null);
    const lightboxSessionOpenRef = useRef(false);
    const lightboxHistoryCountRef = useRef(lightboxItems.length);
    lightboxHistoryCountRef.current = lightboxItems.length;
    const lightboxNavRef = useRef({ showPreviousHistory, showNextHistory });
    lightboxNavRef.current = { showPreviousHistory, showNextHistory };
    const closeLightboxRef = useRef(() => setLightboxImg(null));
    closeLightboxRef.current = () => setLightboxImg(null);

    useEffect(() => {
        if (!lightboxImg) {
            // 灯箱会话结束：把焦点还给打开它的元素（仍挂载在文档中才聚焦）
            lightboxSessionOpenRef.current = false;
            const opener = lightboxOpenerRef.current;
            lightboxOpenerRef.current = null;
            if (opener && opener.isConnected && opener !== document.body) {
                opener.focus({ preventScroll: true });
            }
            return;
        }
        const freshOpen = !lightboxSessionOpenRef.current;
        lightboxSessionOpenRef.current = true;
        if (freshOpen) {
            // 仅首次打开记录触发元素：按钮/缩略图点开时焦点就在其上；程序自动弹出（如生成完成）则不强求归还
            const active = document.activeElement;
            if (active instanceof HTMLElement && active !== document.body) {
                lightboxOpenerRef.current = active;
            }
            // 焦点移入弹层内关闭按钮，让键盘/读屏用户进入弹层上下文
            lightboxCloseBtnRef.current?.focus({ preventScroll: true });
        }

        const handleKeyDown = (event: KeyboardEvent) => {
            if (document.querySelector('[role="alertdialog"]')) return;
            if (event.key === 'Escape') {
                event.preventDefault();
                closeLightboxRef.current();
                return;
            }
            if (lightboxHistoryCountRef.current <= 1) return;
            if (event.key === 'ArrowLeft') {
                event.preventDefault();
                lightboxNavRef.current.showPreviousHistory();
            } else if (event.key === 'ArrowRight') {
                event.preventDefault();
                lightboxNavRef.current.showNextHistory();
            }
        };

        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [lightboxImg]);

    // --- Logic: Compilation ---
    useEffect(() => {
        const tempChain = {
            basePrompt,
            modules: (modules || []).map(m => ({
                ...m,
                isActive: activeModules[m.id] ?? true
            }))
        } as any;

        const compiled = compilePrompt(tempChain, subjectPrompt);
        setFinalPrompt(compiled);
    }, [basePrompt, modules, activeModules, subjectPrompt]);

    const workspaceMemoryFailedRef = useRef(false);
    useEffect(() => {
        if (workspaceInitializedKeyRef.current !== workspaceKey) return;
        const saved = saveLabWorkspaceSession(workspaceKey, workspaceSession, rememberWorkspaceAcrossRestarts, generationMemory);
        if (!saved && !workspaceMemoryFailedRef.current) notify('无法记住生图设置，本次草稿仍保留，请检查浏览器存储空间。', 'error');
        workspaceMemoryFailedRef.current = !saved;
    }, [workspaceKey, workspaceSession, rememberWorkspaceAcrossRestarts, generationMemory, notify]);

    useEffect(() => {
        const references = Object.values(workspaceSession.edits).flatMap(edit => [edit.baseImageRef, edit.maskRef].filter((value): value is string => Boolean(value)));
        void cleanupLabWorkspaceAssets(references).catch(error => console.warn('清理编辑资产失败:', error));
        // 仅在进入一个工作区时扫描一次，避免每次笔画都触发全库清理。
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [workspaceKey]);

    useEffect(() => () => {
        const pending = pendingMaskSaveRef.current;
        if (pending) void flushMaskSave(pending.operation, false).catch(error => console.warn('离开实验室前保存编辑蒙版失败:', error));
        if (maskSaveTimerRef.current !== null) window.clearTimeout(maskSaveTimerRef.current);
    // 当前 cleanup 只需要捕获离开前的工作区与待写入资产。
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [workspaceKey]);

    const workspaceSyncBlockedRef = useRef(false);

    useEffect(() => {
        if (prevChainIdRef.current !== chain.id) return;
        if (workspaceSyncBlockedRef.current) {
            workspaceSyncBlockedRef.current = false;
            return;
        }
        setWorkspaceSession(previous => {
            const nextTextToImage = { ...previous.textToImage, basePrompt, subjectPrompt, negativePrompt, params: { ...params }, activeModules: { ...activeModules } };
            if (JSON.stringify(previous.textToImage) === JSON.stringify(nextTextToImage)) return previous;
            return { ...previous, textToImage: nextTextToImage, updatedAt: Date.now() };
        });
    }, [basePrompt, subjectPrompt, negativePrompt, params, activeModules, chain.id]);

    const updateWorkspace = (updater: (previous: LabWorkspaceSession) => LabWorkspaceSession) => {
        setWorkspaceSession(previous => ({ ...updater(previous), updatedAt: Date.now() }));
    };

    const toggleSectionLock = (key: LabSectionLockKey, targetMode: GenerationMode = activeGenerationMode) => {
        updateWorkspace(previous => {
            if (targetMode === 'text-to-image') {
                const current = normalizeLabSectionLocks(previous.textToImage.locks);
                const next = normalizeLabSectionLocks({ ...current, [key]: !current[key] });
                return { ...previous, textToImage: { ...previous.textToImage, locks: Object.keys(next).length ? next : undefined } };
            }
            const draft = previous.edits[targetMode];
            const current = normalizeLabSectionLocks(draft.locks);
            const next = normalizeLabSectionLocks({ ...current, [key]: !current[key] });
            return { ...previous, edits: { ...previous.edits, [targetMode]: { ...draft, locks: Object.keys(next).length ? next : undefined } } };
        });
    };

    const unlockAllInMode = (targetMode: GenerationMode = activeGenerationMode) => {
        if (targetMode === 'text-to-image') {
            updateWorkspace(previous => ({ ...previous, textToImage: { ...previous.textToImage, locks: undefined } }));
            if ((params.characters || []).some(character => character.locked)) {
                setParams(previous => ({
                    ...previous,
                    characters: (previous.characters || []).map(character => character.locked ? { ...character, locked: undefined } : character),
                }));
            }
            return;
        }
        updateWorkspace(previous => {
            const draft = previous.edits[targetMode];
            return {
                ...previous,
                edits: {
                    ...previous.edits,
                    [targetMode]: {
                        ...draft,
                        locks: undefined,
                        params: {
                            ...draft.params,
                            characters: (draft.params.characters || []).map(character => character.locked ? { ...character, locked: undefined } : character),
                        },
                    },
                },
            };
        });
    };

    const flushMaskSave = async (operation?: ImageEditOperation, updateSession = true) => {
        const pending = pendingMaskSaveRef.current;
        if (!pending || (operation && pending.operation !== operation)) return;
        pendingMaskSaveRef.current = null;
        if (maskSaveTimerRef.current !== null) {
            window.clearTimeout(maskSaveTimerRef.current);
            maskSaveTimerRef.current = null;
        }
        const maskRef = await saveLabWorkspaceAsset(await dataUrlToBlob(pending.data), getLabWorkspaceAssetId(workspaceKey, pending.operation, 'mask'));
        if (updateSession && pending.revision === maskSaveRevisionRef.current) {
            updateWorkspace(previous => ({
                ...previous,
                edits: { ...previous.edits, [pending.operation]: { ...previous.edits[pending.operation], maskRef } },
            }));
        }
    };

    const cancelPendingMaskSave = () => {
        pendingMaskSaveRef.current = null;
        if (maskSaveTimerRef.current !== null) {
            window.clearTimeout(maskSaveTimerRef.current);
            maskSaveTimerRef.current = null;
        }
    };

    const updateEditDraft = (operation: ImageEditOperation, patch: Partial<LabImageEditDraft> & { maskData?: string }) => {
        const { maskData, ...draftPatch } = patch;
        const hasMaskPatch = Object.prototype.hasOwnProperty.call(patch, 'maskData');
        updateWorkspace(previous => ({
            ...previous,
            edits: { ...previous.edits, [operation]: { ...previous.edits[operation], ...draftPatch, ...(hasMaskPatch && maskData === undefined ? { maskRef: undefined } : {}) } },
        }));
        const maskAssetId = getLabWorkspaceAssetId(workspaceKey, operation, 'mask');
        if (hasMaskPatch && maskData !== undefined) {
            setImageEditMaskData(maskData);
            const saveRevision = (maskSaveRevisionRef.current += 1);
            pendingMaskSaveRef.current = { operation, data: maskData, revision: saveRevision };
            if (maskSaveTimerRef.current !== null) window.clearTimeout(maskSaveTimerRef.current);
            maskSaveTimerRef.current = window.setTimeout(() => {
                void flushMaskSave(operation).catch(error => console.warn('保存编辑蒙版失败:', error));
            }, 140);
        } else if (hasMaskPatch) {
            maskSaveRevisionRef.current += 1;
            cancelPendingMaskSave();
            setImageEditMaskData(undefined);
            void deleteLabWorkspaceAsset(maskAssetId).catch(error => console.warn('删除编辑蒙版失败:', error));
        }
    };

    const resolveEditBaseImage = async (draft: LabImageEditDraft | null) => {
        const resolveRevision = editBaseResolveRevisionRef.current + 1;
        editBaseResolveRevisionRef.current = resolveRevision;
        if (!draft?.baseImageRef) {
            setImageEditBaseImage(null);
            setImageEditPreviewImage(null);
            setImageEditMaskData(undefined);
            setImageEditBaseLoading(false);
            return;
        }
        setImageEditBaseLoading(true);
        try {
            const blob = await readLabWorkspaceAsset(draft.baseImageRef);
            if (resolveRevision !== editBaseResolveRevisionRef.current) return;
            const restoredBaseImage = blob ? await blobToDataUrl(blob) : null;
            if (resolveRevision !== editBaseResolveRevisionRef.current || !mountedRef.current) return;
            setImageEditBaseImage(restoredBaseImage);
            // 复开自由实验室时旧图片引用已隔离，同次打开内切换模式仍恢复各自新结果。
            let restoredResult: string | null = null;
            if (draft.resultImageRef) {
                const resultBlob = await readLabWorkspaceAsset(draft.resultImageRef);
                if (resolveRevision !== editBaseResolveRevisionRef.current) return;
                restoredResult = resultBlob ? await blobToDataUrl(resultBlob) : null;
                if (resolveRevision !== editBaseResolveRevisionRef.current || !mountedRef.current) return;
            }
            // 底图在左侧「底图与导入」展示；右侧只显示结果，无结果时为 null（空态引导左侧）
            const pendingResult = getGenerationSeriesSession(chain.id)?.lastSavedItem;
            setImageEditPreviewImage(pendingResult?.edit && pendingResult.edit.operation === activeEditOperation ? pendingResult.imageUrl : restoredResult);
            if (draft.maskRef) {
                const maskBlob = await readLabWorkspaceAsset(draft.maskRef);
                if (resolveRevision !== editBaseResolveRevisionRef.current) return;
                const maskData = maskBlob ? await blobToDataUrl(maskBlob) : undefined;
                if (resolveRevision !== editBaseResolveRevisionRef.current || !mountedRef.current) return;
                setImageEditMaskData(maskData);
            } else setImageEditMaskData(undefined);
        } finally {
            if (resolveRevision === editBaseResolveRevisionRef.current && mountedRef.current) setImageEditBaseLoading(false);
        }
    };

    useEffect(() => {
        // 入口和切模式共用恢复流程，保留各自草稿与资产。
        const draft = activeEditOperation ? workspaceSession.edits[activeEditOperation] : null;
        void resolveEditBaseImage(draft).catch(error => notify(error instanceof Error ? error.message : '恢复编辑底图失败', 'error'));
        return () => { editBaseResolveRevisionRef.current += 1; };
        // 只在进入模式时恢复；当前模式上传／画布变更已有各自的即时更新。
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [workspaceKey, activeEditOperation]);

    useEffect(() => {
        lastSeriesPreviewRef.current = undefined;
        lastSeriesStreamImageRef.current = undefined;
        awaitingApprovalRef.current = '';
        connectionNoticeRef.current = '';
        const sync = () => {
            const session = getGenerationSeriesSession(chain.id);
            for (const running of getGenerationSeriesSessions(chain.id)) {
                const saved = running.lastSavedItem;
                if (!saved || sessionGeneratedIdsRef.current.has(saved.id)) continue;
                sessionGeneratedIdsRef.current.add(saved.id);
                trajectory.record(running.token, saved);
                if (running !== session) setPreviewHistory(previous => [saved, ...previous.filter(entry => entry.id !== saved.id)]);
                // 页面冻结或短暂掉线可能一次收到同批多张回执，按真实历史补齐跳过的图片。
                if (running.historyIds.some(id => !sessionGeneratedIdsRef.current.has(id))) {
                    for (const id of running.historyIds) sessionGeneratedIdsRef.current.add(id);
                    void reloadPreviewHistoryRef.current(chain.id);
                }
            }
            generationSeriesRef.current = session;
            setGenerationSeries(session?.progress || null);
            setQueuedGenerations(getQueuedGenerationSeries(chain.id));
            if (!session) {
                setGenerationProgress(null);
                lastSeriesStreamImageRef.current = undefined;
                return;
            }
            // 后台任务的过程预览独立于成图：最终图到达后再由 lastSavedItem 接管。
            const preview = session.preview;
            const hasUnsavedPreview = session.state === 'failed' && Boolean(preview?.image);
            const keepPreview = hasUnsavedPreview || (['generating', 'saving'].includes(session.state) && Boolean(preview?.image));
            if (preview?.image && (preview.image !== lastSeriesStreamImageRef.current || hasUnsavedPreview)) {
                lastSeriesStreamImageRef.current = preview.image;
                // 保存失败的终态会带完整未保存成图：先展示，再按失败态标注为未保存。
                const previewState = session.state === 'failed' ? 'unsaved' as const : 'result' as const;
                if (activeEditOperationRef.current) {
                    if (!isPlayground) { setGeneratedImage(preview.image); setPreviewMode(previewState); }
                    setImageEditPreviewImage(preview.image);
                } else {
                    setGeneratedImage(preview.image);
                    setPreviewMode(previewState);
                }
            }
            setGenerationProgress(preview?.step ? { step: preview.step, total: session.steps } : null);
            if (session.connectionError && session.connectionError !== connectionNoticeRef.current) {
                connectionNoticeRef.current = session.connectionError;
                notify(session.connectionError, 'error');
            } else if (!session.connectionError) connectionNoticeRef.current = '';
            const awaiting = session.awaiting;
            if (awaiting) {
                const revision = `${session.token}:${awaiting.cost}:${awaiting.completedCount}`;
                if (awaitingApprovalRef.current !== revision) {
                    awaitingApprovalRef.current = revision;
                    void promptJobApprovalRef.current(session, awaiting);
                }
            }
            const item = session.lastSavedItem;
            // 用本次任务的历史 ID 归属结果，局域网两端的时钟可能不一致。
            const sampleTargetId = artistSampleJobsRef.current.get(session.token);
            if (sampleTargetId && session.historyIds.length) setArtistSampleTarget(current =>
                current?.id === sampleTargetId && session.historyIds.some(id => !current.historyIds.includes(id))
                    ? { ...current, historyIds: [...new Set([...current.historyIds, ...session.historyIds])] } : current);
            if (!item || lastSeriesPreviewRef.current === item.id) return;
            lastSeriesPreviewRef.current = item.id;
            previewSelectionRevisionRef.current += 1;
            setPreviewHistory(previous => [item, ...previous.filter(saved => saved.id !== item.id)]);
            if (item.edit && !keepPreview) setImageEditPreviewImage(item.imageUrl);
            if (!keepPreview && (!item.edit || !isPlayground)) {
                setGeneratedImage(item.imageUrl);
                setPreviewIndex(0);
                setPreviewMode('history');
                if (!trajectoryOpenRef.current && session.count === 1 && !item.edit && window.matchMedia('(max-width: 1023px)').matches) setLightboxImg(item.imageUrl);
            }
            if (!keepPreview) setGenerationProgress(null);
            // 历史变更与额度刷新广播由后台任务监督器统一发出，本页不再重复 add。
            checkAndRemoveUntestedTag();
        };
        sync();
        return subscribeGenerationSeries(sync);
    }, [chain.id]);

    /** 仅重置单个编辑模式的持久化底图/蒙版资产与草稿；不触碰文生图与其他编辑模式，并保留该模式已锁定的板块与角色。 */
    const resetEditOperation = async (operation: ImageEditOperation) => {
        const baseAssetId = getLabWorkspaceAssetId(workspaceKey, operation, 'base');
        const maskAssetId = getLabWorkspaceAssetId(workspaceKey, operation, 'mask');
        const previousDraft = workspaceSession.edits[operation];
        const currentEditDraft = activeEditOperation === operation && activeEditDraft ? activeEditDraft : previousDraft;
        const defaultDraft = isPlayground
            ? createLabImageEditDraft(operation, '', '', LAB_DEFAULT_PARAMS)
            : createLabImageEditDraft(operation, finalPrompt, negativePrompt, params);
        const targetMaxCharacters = getRuntimeNaiModelInfo(
            (currentEditDraft.locks?.params ? currentEditDraft.params.model : defaultDraft.params.model),
            naiRuntimeConfig || DEFAULT_NAI_RUNTIME,
        ).maxCharacters;
        const merged = mergeImageEditDraftWithLocks(currentEditDraft, defaultDraft, currentEditDraft.locks, {
            mode: 'reset',
            dropIncomingCharactersWhenLockedOnReset: isPlayground,
            maxCharacters: targetMaxCharacters,
        });
        const nextDraft: LabImageEditDraft = {
            ...merged.next,
            baseImageRef: undefined,
            baseImageSource: undefined,
            parentHistoryId: undefined,
            maskRef: undefined,
            resultImageRef: undefined,
            focusedRect: undefined,
            appliedExpansion: undefined,
            expansion: { top: 0, right: 0, bottom: 0, left: 0 },
            outpaintRatioId: operation === 'outpaint' ? '16:9' : undefined,
            locks: currentEditDraft.locks,
        };
        await Promise.all([
            deleteLabWorkspaceAsset(baseAssetId),
            deleteLabWorkspaceAsset(previousDraft.maskRef !== maskAssetId ? maskAssetId : undefined),
            deleteLabWorkspaceAsset(currentEditDraft.maskRef !== maskAssetId ? currentEditDraft.maskRef : undefined),
            deleteLabWorkspaceAsset(currentEditDraft.resultImageRef),
        ]).catch(error => console.warn('重置编辑模式资产失败:', error));
        updateWorkspace(previous => ({ ...previous, edits: { ...previous.edits, [operation]: nextDraft } }));
        return merged.preserved;
    };

    // 底图引用必须是真实历史。独立封面只保留轨迹连线，上传、剪贴板等来源则两者都不继承。
    const editSource = (source: ImageEditBaseImageSource, id?: string, item?: LocalGenItem) => {
        if ((source !== 'history' && source !== 'generated') || !validTrajectoryId(id)) return {};
        const origin = item ?? trajectoryHistory.find(entry => entry.id === id);
        if (isTrajectoryCoverId(id)) return { origin };
        return { origin: origin ?? id, parentHistoryId: id };
    };
    const createEditDraftFromSource = async (operation: ImageEditOperation, sourceImage: string | undefined, source: 'generated' | 'history' | 'upload' | 'inspiration', sourceId?: string, sourcePrompt = finalPrompt, sourceNegativePrompt = negativePrompt, sourceParams = params, editMetadata?: ImageEditMetadata, reuseEditMask = false, respectLocks = false, sourceItem?: LocalGenItem) => {
        const { origin, parentHistoryId } = editSource(source, sourceId, sourceItem);
        const previousDraft = workspaceSession.edits[operation];
        const incomingDraft = createLabImageEditDraft(operation, sourcePrompt, sourceNegativePrompt, sourceParams, {
            baseImageSource: source,
            parentHistoryId,
            promptSource: (source === 'history' || source === 'inspiration') ? 'history' : 'current',
            strength: editMetadata?.strength ?? (operation === 'image-to-image' ? 0.7 : 1),
            noise: editMetadata?.noise ?? 0,
            focused: operation === 'inpaint' && (editMetadata?.focused ?? true),
            minimumContextArea: editMetadata?.minimumContextArea ?? editMetadata?.contextArea ?? 64,
            // 载入的生成结果已经是完整图片，上一轮扩展量不能再套在新底图上。
            expansion: { top: 0, right: 0, bottom: 0, left: 0 },
            outpaintRatioId: operation === 'outpaint' ? 'custom' : undefined,
            focusedRect: editMetadata?.focusedArea,
        });
        const merged = respectLocks && previousDraft
            ? mergeImageEditDraftWithLocks(previousDraft, incomingDraft, previousDraft.locks, {
                maxCharacters: getRuntimeNaiModelInfo(
                    (previousDraft.locks?.params ? previousDraft.params.model : incomingDraft.params.model),
                    naiRuntimeConfig || DEFAULT_NAI_RUNTIME,
                ).maxCharacters,
            })
            : null;
        const draft: LabImageEditDraft = merged
            ? { ...merged.next, locks: previousDraft?.locks }
            : { ...incomingDraft, locks: previousDraft?.locks };
        // 先读取用户点名的蒙版。素材丢失时保留当前画布与草稿。
        const maskBlob = reuseEditMask && parentHistoryId ? await localHistory.getEditMask(parentHistoryId) : null;
        if (reuseEditMask && !maskBlob) throw new Error(t('蒙版不存在或已无法读取'));
        const restoredMask = maskBlob ? await blobToDataUrl(maskBlob) : undefined;
        const baseAssetId = getLabWorkspaceAssetId(workspaceKey, operation, 'base');
        if (sourceImage) {
            draft.baseImageRef = await dataUrlToWorkspaceAsset(sourceImage, baseAssetId);
            setImageEditBaseImage(sourceImage);
            setImageEditPreviewImage(null);
        } else {
            await deleteLabWorkspaceAsset(baseAssetId);
            setImageEditBaseImage(null);
            setImageEditPreviewImage(null);
        }
        const maskAssetId = getLabWorkspaceAssetId(workspaceKey, operation, 'mask');
        if (maskBlob) draft.maskRef = await saveLabWorkspaceAsset(maskBlob, maskAssetId);
        else await deleteLabWorkspaceAsset(maskAssetId);
        // 重建草稿会丢弃旧结果引用；同步删除旧结果资产避免泄漏
        if (previousDraft?.resultImageRef) {
            await deleteLabWorkspaceAsset(previousDraft.resultImageRef).catch(error => console.warn('删除编辑结果资产失败:', error));
        }
        updateWorkspace(previous => ({ ...previous, activeMode: operation, edits: { ...previous.edits, [operation]: draft } }));
        trajectory.choose(operation, origin);
        setImageEditMaskData(restoredMask);
        return merged?.preserved;
    };

    const selectGenerationMode = async (mode: GenerationMode) => {
        // 生成进行中不允许切换模式：视觉层（模式导航禁用）+ 逻辑层（此处拦截）双保险
        if (modeSwitchLocked || modeTransitionRef.current || mode === activeGenerationMode) return;
        modeTransitionRef.current = true;
        setIsSwitchingMode(true);
        try {
            if (activeEditOperation) await flushMaskSave(activeEditOperation).catch(error => console.warn('切换编辑模式前保存蒙版失败:', error));
            // 切模式前先清空蒙版态：否则 Panel 会以「新 operation + 上一模式的 maskData」渲染，
            // loadBaseImage 的默认恢复参数把旧模式蒙版画进新模式画布并随请求发出。
            setImageEditMaskData(undefined);
            setImageEditBaseImage(null);
            setImageEditPreviewImage(null);
            if (mode === 'text-to-image') {
                editBaseResolveRevisionRef.current += 1;
                setImageEditBaseLoading(false);
                updateWorkspace(previous => ({ ...previous, activeMode: mode }));
                setImageEditBaseImage(null);
                setImageEditPreviewImage(null);
                setImageEditMaskData(undefined);
                return;
            }
            const existing = workspaceSession.edits[mode];
            // 图生图即使主动清空提示词，也继续使用独立草稿；选底图由左侧入口完成。
            if (mode === 'image-to-image' || existing.baseImageRef || existing.prompt || existing.parentHistoryId) {
                updateWorkspace(previous => ({ ...previous, activeMode: mode }));
                return;
            }
            const sourceImage = displayedPreviewImage || chain.previewImage;
            const sourceItem = selectedPreviewItem ?? (sourceImage === chain.previewImage ? await styleCover?.load() : undefined);
            await createEditDraftFromSource(mode, sourceImage, sourceItem && !isTrajectoryCoverId(sourceItem.id) ? 'history' : 'generated',
                sourceItem?.id, sourceItem?.prompt ?? finalPrompt, sourceItem?.negativePrompt ?? negativePrompt, sourceItem?.params || params);
        } catch (error) {
            notify(error instanceof Error ? error.message : '切换生成模式失败', 'error');
        } finally {
            modeTransitionRef.current = false;
            if (mountedRef.current) setIsSwitchingMode(false);
        }
    };

    const getDownloadFilename = () => {
        const now = new Date();
        const pad = (n: number) => String(n).padStart(2, '0');
        const timestamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}-${pad(now.getHours())}-${pad(now.getMinutes())}-${pad(now.getSeconds())}`;
        return `NAI-${timestamp}.png`;
    };

    // 编辑修订号用于 AI 助手并发改动保护；脏状态改由基线指纹对比决定。
    const markChange = () => {
        editorRevisionRef.current += 1;
    };
    const turnSectioned = (enabled: boolean) => {
        onSectionedPromptChange?.(enabled);
        if (!enabled) return;
        const next = enterSectionedPrompt(basePrompt, subjectPrompt, negativePrompt, params._promptSections);
        setBasePrompt(next.base);
        setSubjectPrompt(next.subject);
        setNegativePrompt(next.negative);
        setParams(previous => ({ ...previous, _promptSections: next.sections }));
        setCategoryTab('style');
    };

    // --- Character Handlers ---
    const addCharacter = () => {
        const existing = params.characters || [];
        if (existing.length >= activeModelInfo.maxCharacters) {
            notify(`${activeModelInfo.label} 最多支持 ${activeModelInfo.maxCharacters} 个角色提示词`, 'error');
            return;
        }
        setParams({ ...params, characters: [...existing, createBlankLabCharacter(existing)] });
        markChange();
    };

    const updateCharacter = (idx: number, updates: Partial<CharacterParams>, useCoords?: boolean) => {
        const current = params.characters?.[idx];
        if (!current) return;
        setParams(previous => {
            if (!previous.characters?.[idx]) return previous;
            const characters = [...previous.characters];
            characters[idx] = { ...characters[idx], ...updates };
            return { ...previous, characters, ...(useCoords !== undefined ? { useCoords } : {}) };
        });
        markCharacterSourceModified(current.id);
        markChange();
    };

    const removeCharacter = (idx: number) => {
        if (!params.characters) return;
        if (params.characters[idx]?.locked) {
            notify('请先解锁后再删除此角色', 'error');
            return;
        }
        const newChars = [...params.characters];
        const removedId = newChars[idx]?.id;
        newChars.splice(idx, 1);
        // 实验室不允许落到零个角色：删光后补一个空白槽。
        setParams({ ...params, characters: newChars.length ? newChars : [createBlankLabCharacter()] });
        if (removedId) setCharacterPresetSources(previous => {
            const next = { ...previous };
            delete next[removedId];
            return next;
        });
        markChange();
    };

    // --- Import Logic ---
    const isJsonMetadataFile = (file: File) => {
        return file.type === 'application/json' || file.name.toLowerCase().endsWith('.json');
    };

    const isImageMetadataFile = (file: File) => {
        return ['image/png', 'image/webp', 'image/jpeg'].includes(file.type)
            || /\.(?:png|webp|jpe?g)$/i.test(file.name);
    };

    const normalizeMetadataFile = (file: File) => {
        const lowerName = file.name.toLowerCase();
        if (lowerName.endsWith('.png') && file.type !== 'image/png') {
            return new File([file], file.name, { type: 'image/png' });
        }
        if (lowerName.endsWith('.webp') && file.type !== 'image/webp') {
            return new File([file], file.name, { type: 'image/webp' });
        }
        if ((lowerName.endsWith('.jpg') || lowerName.endsWith('.jpeg')) && file.type !== 'image/jpeg') {
            return new File([file], file.name, { type: 'image/jpeg' });
        }
        if (lowerName.endsWith('.json') && file.type !== 'application/json') {
            return new File([file], file.name, { type: 'application/json' });
        }
        return file;
    };

    const extractRawMetadataFromJson = async (file: File) => {
        return extractRawMetadataFromJsonText(await file.text());
    };

    const resolveImportedReferences = async (
        parsed: ReturnType<typeof parseNovelAIMetadata>,
        mergedParams: NAIParams,
        targetOperation: ImageEditOperation | null,
        targetChainId: string,
        embeddedRefImages?: Map<string, { mime: string; bytes: Uint8Array }>,
    ) => {
        const meta = parsed.importedAtelierMeta;
        const embeddedVibe = parsed.params.vibes?.embedded;
        if (!meta?.vibes?.slots.length && !meta?.characterReferences?.slots.length && !embeddedVibe) return;

        const token = ++referenceImportTokenRef.current;
        const initialVibes = mergedParams.vibes;
        const initialCharacterRefs = mergedParams.characterReferences;

        try {
            const [vibeOutcome, charRefOutcome] = await Promise.all([
                meta?.vibes?.slots.length
                    ? vibeService.resolveImportedHints(meta.vibes.slots, {
                        enabled: meta.vibes.enabled,
                        normalizeStrengths: meta.vibes.normalizeStrengths,
                        fallbackModel: mergedParams.model,
                    }).catch(error => {
                        notify(error instanceof Error ? error.message : '氛围参考导入失败', 'error');
                        return null;
                    })
                    : embeddedVibe
                        ? vibeService.resolveParams(mergedParams).then(resolved => ({
                            vibes: resolved.vibes,
                            missingNames: [] as string[],
                        })).catch(error => {
                            notify(error instanceof Error ? error.message : '氛围参考导入失败', 'error');
                            return null;
                        })
                        : Promise.resolve(null),
                meta?.characterReferences?.slots.length
                    ? characterReferenceService.resolveImportedSlots(meta.characterReferences.slots, embeddedRefImages).then(res => ({
                        characterReferences: {
                            enabled: meta.characterReferences!.enabled && res.slots.length > 0,
                            slots: res.slots,
                        },
                        missingNames: res.missingNames,
                    })).catch(() => null)
                    : Promise.resolve(null),
            ]);

            if (!mountedRef.current || referenceImportTokenRef.current !== token || prevChainIdRef.current !== targetChainId) return;

            const applyPatch = (current: NAIParams): NAIParams => {
                let changed = false;
                let next = current;
                if (vibeOutcome?.vibes && current.vibes === initialVibes) {
                    next = { ...next, vibes: vibeOutcome.vibes };
                    changed = true;
                }
                if (charRefOutcome?.characterReferences && current.characterReferences === initialCharacterRefs) {
                    next = { ...next, characterReferences: charRefOutcome.characterReferences };
                    changed = true;
                }
                return changed ? next : current;
            };

            if (targetOperation) {
                updateWorkspace(previous => {
                    const currentDraft = previous.edits[targetOperation];
                    const nextParams = applyPatch(currentDraft.params);
                    if (nextParams === currentDraft.params) return previous;
                    return {
                        ...previous,
                        edits: { ...previous.edits, [targetOperation]: { ...currentDraft, params: nextParams } },
                    };
                });
            } else {
                setParams(previous => applyPatch(previous));
            }

            const missing = [...(vibeOutcome?.missingNames || []), ...(charRefOutcome?.missingNames || [])];
            if (missing.length > 0) {
                const preview = missing.slice(0, 3).join('、');
                notify(`部分参考素材已不在本地库中，已跳过（${missing.length} 项：${preview}${missing.length > 3 ? '…' : ''}）`);
            }
        } catch {
            // 参考异步还原失败时保留已导入的提示词与基础参数
        }
    };

    const applyRawMetadata = async (
        rawMeta: string,
        sourceLabel: string,
        options?: { fromClipboardImage?: boolean; embeddedRefImages?: Map<string, { mime: string; bytes: Uint8Array }> },
    ): Promise<boolean> => {
        if (!rawMeta) {
            notify(
                options?.fromClipboardImage
                    ? '无法读取剪贴板图片元数据（浏览器直接复制图片可能会清除元数据，建议复制原图文件或拖入导入）'
                    : `无法读取${sourceLabel}元数据`,
                'error',
            );
            return false;
        }

        try {
            const parsed = parseNovelAIMetadata(rawMeta, activeEditDraft?.params || params, naiRuntimeConfig?.metadataModelMappings);
            const parts = parsed.copyParts;
            const isPartial = Boolean(parts && (!parts.positive || !parts.negative || !parts.characters || !parts.params));
            const targetMaxCharacters = getRuntimeNaiModelInfo(
                (activeModeLocks.params ? (activeEditDraft?.params || params).model : parsed.params.model),
                naiRuntimeConfig || DEFAULT_NAI_RUNTIME,
            ).maxCharacters;
            if (isPartial && parts) {
                if (activeEditOperation && activeEditDraft) {
                    const merged = mergeImageEditDraftWithLocks(activeEditDraft, {
                        ...(parts.positive ? { prompt: parsed.prompt, promptSource: 'custom' as const } : {}),
                        ...(parts.negative ? { negativePrompt: parsed.negativePrompt } : {}),
                        params: parsed.params,
                    }, activeEditDraft.locks, {
                        maxCharacters: targetMaxCharacters,
                        replacePositive: parts.positive,
                        replaceNegative: parts.negative,
                        replaceParams: parts.params,
                        replaceCharacters: parts.characters,
                        replaceReferences: false,
                    });
                    if (!merged.changed) {
                        notify('所选板块均已锁定，未覆盖当前内容');
                        return true;
                    }
                    updateEditDraft(activeEditOperation, merged.next);
                    notify(`已导入：${describeLabCopySelection(parts)}${formatLockedNoticeSuffix(merged.preserved)}`);
                    return true;
                }
                const currentTextState = { basePrompt, subjectPrompt, negativePrompt, modules, activeModules, params };
                const incomingTextState = {
                    basePrompt: parsed.prompt,
                    subjectPrompt: '',
                    negativePrompt: parsed.negativePrompt,
                    modules,
                    activeModules,
                    params: normalizeParams({
                        ...parsed.params,
                        _promptSections: parts.positive ? undefined : params._promptSections,
                    }),
                };
                const merged = mergeTextToImageWithLocks(currentTextState, incomingTextState, textToImageLocks, {
                    maxCharacters: targetMaxCharacters,
                    replacePositive: parts.positive,
                    replaceNegative: parts.negative,
                    replaceParams: parts.params,
                    replaceCharacters: parts.characters,
                    replaceReferences: false,
                });
                if (!merged.changed) {
                    notify('所选板块均已锁定，未覆盖当前内容');
                    return true;
                }
                setBasePrompt(merged.next.basePrompt);
                setSubjectPrompt(merged.next.subjectPrompt);
                setNegativePrompt(merged.next.negativePrompt);
                setParams(merged.next.params);
                markChange();
                notify(`已导入：${describeLabCopySelection(parts)}${formatLockedNoticeSuffix(merged.preserved)}`);
                return true;
            }
            if (activeEditOperation && activeEditDraft) {
                const merged = mergeImageEditDraftWithLocks(
                    activeEditDraft,
                    buildImageEditMetadataPatch(parsed.prompt, parsed.negativePrompt, parsed.params),
                    activeEditDraft.locks,
                    { maxCharacters: targetMaxCharacters },
                );
                if (!merged.changed) {
                    notify('当前板块均已锁定，未覆盖内容');
                    return true;
                }
                updateEditDraft(activeEditOperation, merged.next);
                if (!merged.preserved.references) {
                    void resolveImportedReferences(parsed, merged.next.params, activeEditOperation, chain.id, options?.embeddedRefImages);
                }
                const modeLabel = activeEditOperation === 'image-to-image' ? '图生图' : activeEditOperation === 'inpaint' ? '局部重绘' : '扩图';
                notify(`已将完整提示词、角色与生成参数导入当前${modeLabel}页面${formatLockedNoticeSuffix(merged.preserved)}。`);
                return true;
            }
            const disabledActiveModules = Object.fromEntries([...Object.keys(activeModules), ...modules.map(module => module.id)].map(id => [id, false]));
            const merged = mergeTextToImageWithLocks(
                { basePrompt, subjectPrompt, negativePrompt, modules, activeModules, params },
                {
                    basePrompt: parsed.prompt,
                    subjectPrompt: '',
                    negativePrompt: parsed.negativePrompt,
                    modules: [],
                    activeModules: disabledActiveModules,
                    params: normalizeParams({ ...parsed.params, _promptSections: undefined }),
                },
                textToImageLocks,
                { maxCharacters: targetMaxCharacters },
            );
            if (!merged.changed) {
                notify('当前板块均已锁定，未覆盖内容');
                return true;
            }
            setBasePrompt(merged.next.basePrompt);
            setSubjectPrompt(merged.next.subjectPrompt);
            setNegativePrompt(merged.next.negativePrompt);
            setParams(merged.next.params);
            if (!merged.preserved.references) {
                void resolveImportedReferences(parsed, merged.next.params, null, chain.id, options?.embeddedRefImages);
            }
            setModules(merged.next.modules);
            setActiveModules(merged.next.activeModules);
            trajectory.choose('text-to-image');
            clearPresetSources();
            markChange();
            notify(`已将完整提示词导入全局提示词，并恢复角色与生成参数${formatLockedNoticeSuffix(merged.preserved)}。`);
            return true;
        } catch (e: any) {
            notify('解析失败: ' + e.message, 'error');
            return false;
        }
    };

    const importMetadataFile = async (file: File, options?: { fromClipboard?: boolean }): Promise<boolean> => {
        const normalizedFile = normalizeMetadataFile(file);
        if (isJsonMetadataFile(normalizedFile)) {
            try {
                const rawMeta = await extractRawMetadataFromJson(normalizedFile);
                return await applyRawMetadata(rawMeta, 'JSON');
            } catch (e: any) {
                notify('读取 JSON 失败: ' + e.message, 'error');
                return false;
            }
        }

        if (!isImageMetadataFile(normalizedFile)) {
            notify('目前只支持导入 PNG / WebP / JPEG 图片或 JSON 元数据文件', 'error');
            return false;
        }

        const [rawMeta, embeddedRefImages] = await Promise.all([
            extractMetadata(normalizedFile),
            extractEmbeddedRefImages(normalizedFile),
        ]);
        return await applyRawMetadata(
            rawMeta || '',
            options?.fromClipboard ? '剪贴板图片' : '图片',
            { fromClipboardImage: options?.fromClipboard, embeddedRefImages },
        );
    };

    const importMetadataText = async (rawText: string, sourceLabel = 'JSON'): Promise<boolean> => {
        const trimmed = rawText.trim();
        if (!trimmed) {
            notify('请先粘贴 JSON 配置或元数据文本', 'error');
            return false;
        }
        if (!isImportableMetadataText(trimmed)) {
            notify('当前内容是普通文本，不是可导入的 JSON 配置或完整元数据', 'error');
            return false;
        }
        const rawMeta = extractRawMetadataFromJsonText(trimmed);
        return await applyRawMetadata(rawMeta, sourceLabel);
    };

    const importMetadataFromClipboard = async (): Promise<boolean> => {
        if (window.isSecureContext !== false && navigator.clipboard?.read) {
            try {
                const items = await navigator.clipboard.read();
                const imageTypes = ['image/png', 'image/webp', 'image/jpeg'] as const;
                const imageExtensions: Record<typeof imageTypes[number], string> = {
                    'image/png': 'png',
                    'image/webp': 'webp',
                    'image/jpeg': 'jpg',
                };
                for (const item of items) {
                    const imageType = imageTypes.find(type => item.types.includes(type));
                    if (imageType) {
                        const blob = await item.getType(imageType);
                        const file = new File([blob], `clipboard.${imageExtensions[imageType]}`, { type: imageType });
                        return await importMetadataFile(file, { fromClipboard: true });
                    }
                }
                for (const item of items) {
                    if (item.types.includes('text/plain')) {
                        const textBlob = await item.getType('text/plain');
                        const text = (await textBlob.text()).trim();
                        if (text) return await importMetadataText(text, '剪贴板');
                    }
                }
                if (navigator.clipboard.readText) {
                    const fallbackText = (await navigator.clipboard.readText()).trim();
                    if (fallbackText) return await importMetadataText(fallbackText, '剪贴板');
                }
                notify('剪贴板中没有可导入的图片或 JSON 配置', 'error');
                return false;
            } catch (error) {
                if (error instanceof Error && error.name === 'NotAllowedError') {
                    notify('剪贴板读取未获允许，请允许浏览器访问，或直接按 Ctrl+V 粘贴', 'error');
                    return false;
                }
                if (navigator.clipboard.readText) {
                    try {
                        const fallbackText = (await navigator.clipboard.readText()).trim();
                        if (fallbackText) return await importMetadataText(fallbackText, '剪贴板');
                    } catch {
                        // 转入统一失败提示
                    }
                }
                notify('剪贴板读取失败，请直接按 Ctrl+V 粘贴，或选择文件导入', 'error');
                return false;
            }
        }
        if (navigator.clipboard?.readText) {
            try {
                const text = (await navigator.clipboard.readText()).trim();
                if (text) return await importMetadataText(text, '剪贴板');
            } catch {
                // 转入不支持图片读取提示
            }
        }
        notify('当前浏览器不支持直接读取剪贴板图片，请直接按 Ctrl+V 粘贴，或选择文件导入', 'error');
        return false;
    };

    const handleImportPasteRef = useRef<(event: ClipboardEvent) => void>(() => {});
    handleImportPasteRef.current = (event: ClipboardEvent) => {
        if (event.defaultPrevented || !event.clipboardData) return;
        const imageFile = getPastedImageFile(event.clipboardData);
        if (isTextPasteTarget(event.target)) {
            // 光标在输入框内时，仅接管“纯图片（不含纯文本）”以便直接导入，绝不劫持文字或 JSON 粘贴。
            if (!imageFile || hasPastedPlainText(event.clipboardData)) return;
        }
        if (reverseTagOpen || lightboxImg || directorModal || enhanceModal) return;
        const importPopoverOpen = Boolean(document.querySelector('[data-import-metadata-popover="true"]'));
        const otherDialog = Array.from(document.querySelectorAll('[role="dialog"]'))
            .some(dialog => !dialog.querySelector('[data-import-metadata-popover="true"]') && !dialog.hasAttribute('data-import-metadata-popover'));
        if (otherDialog) return;
        if (activeGenerationMode !== 'text-to-image' && !importPopoverOpen) return;

        if (imageFile) {
            event.preventDefault();
            void importMetadataFile(imageFile, { fromClipboard: true });
            return;
        }

        const jsonFile = Array.from(event.clipboardData.files || []).find(isJsonMetadataFile);
        if (jsonFile) {
            event.preventDefault();
            void importMetadataFile(jsonFile);
            return;
        }

        const text = event.clipboardData.getData('text/plain')?.trim() || '';
        if (text.startsWith('{') && text.endsWith('}') && isImportableMetadataText(text)) {
            event.preventDefault();
            void importMetadataText(text, '剪贴板 JSON');
        }
    };

    useEffect(() => {
        const onPaste = (event: ClipboardEvent) => handleImportPasteRef.current(event);
        window.addEventListener('paste', onPaste);
        return () => window.removeEventListener('paste', onPaste);
    }, []);

    // 记录文生图工作台级的撤回快照，补齐导入覆盖、删除角色、调参与提示词词库填充的 Ctrl+Z / Ctrl+Shift+Z。
    useEffect(() => {
        if (baselineFingerprint === null) return;
        if (applyingWorkspaceUndoRef.current) {
            applyingWorkspaceUndoRef.current = false;
            return;
        }
        const nextSnapshot: TextUndoSnapshot = {
            basePrompt,
            subjectPrompt,
            negativePrompt,
            params: structuredClone(params),
            modules: structuredClone(modules),
            activeModules: { ...activeModules },
        };
        const currentHistory = textUndoHistoryRef.current;
        if (!currentHistory) {
            textUndoHistoryRef.current = createLabUndoHistory(nextSnapshot, currentFingerprint);
            return;
        }
        const previousSnapshot = currentHistory.present.value;
        const onlyPromptChanged =
            JSON.stringify(previousSnapshot.params) === JSON.stringify(nextSnapshot.params)
            && JSON.stringify(previousSnapshot.modules) === JSON.stringify(nextSnapshot.modules)
            && JSON.stringify(previousSnapshot.activeModules) === JSON.stringify(nextSnapshot.activeModules);
        textUndoHistoryRef.current = recordLabUndoSnapshot(
            currentHistory,
            nextSnapshot,
            currentFingerprint,
            onlyPromptChanged ? 'prompt' : undefined,
        );
    }, [baselineFingerprint, currentFingerprint, basePrompt, subjectPrompt, negativePrompt, params, modules, activeModules]);

    // 记录编辑三模式（图生图 / 局部重绘 / 扩图）的底图与草稿参数快照，供蒙版栈外统一 Ctrl+Z 兜底。
    useEffect(() => {
        if (!activeEditOperation || !activeEditDraft || imageEditBaseLoading) return;
        if (applyingEditUndoRef.current) {
            applyingEditUndoRef.current = false;
            return;
        }
        const editFingerprint = JSON.stringify({
            prompt: activeEditDraft.prompt,
            negativePrompt: activeEditDraft.negativePrompt,
            strength: activeEditDraft.strength,
            noise: activeEditDraft.noise,
            brushSize: activeEditDraft.brushSize,
            focused: activeEditDraft.focused,
            focusedRect: activeEditDraft.focusedRect,
            expansion: activeEditDraft.expansion,
            minimumContextArea: activeEditDraft.minimumContextArea,
            baseImageRef: activeEditDraft.baseImageRef || null,
            baseImage: imageEditBaseImage || null,
            params: activeEditDraft.params,
        });
        const nextSnapshot: EditUndoSnapshot = {
            draft: structuredClone(activeEditDraft),
            baseImage: imageEditBaseImage,
        };
        const existing = editUndoHistoryRef.current[activeEditOperation];
        if (!existing) {
            editUndoHistoryRef.current[activeEditOperation] = createLabUndoHistory(nextSnapshot, editFingerprint, 20);
            return;
        }
        const previous = existing.present.value;
        const onlyEditPromptChanged =
            previous.baseImage === nextSnapshot.baseImage
            && previous.draft.baseImageRef === nextSnapshot.draft.baseImageRef
            && previous.draft.strength === nextSnapshot.draft.strength
            && previous.draft.noise === nextSnapshot.draft.noise
            && JSON.stringify(previous.draft.params) === JSON.stringify(nextSnapshot.draft.params)
            && JSON.stringify(previous.draft.focusedRect) === JSON.stringify(nextSnapshot.draft.focusedRect)
            && JSON.stringify(previous.draft.expansion) === JSON.stringify(nextSnapshot.draft.expansion);
        editUndoHistoryRef.current[activeEditOperation] = recordLabUndoSnapshot(
            existing,
            nextSnapshot,
            editFingerprint,
            onlyEditPromptChanged ? 'edit-prompt' : undefined,
        );
    }, [activeEditOperation, activeEditDraft, imageEditBaseImage, imageEditBaseLoading]);

    const applyTextUndoSnapshot = (snapshot: TextUndoSnapshot, direction: 'undo' | 'redo') => {
        applyingWorkspaceUndoRef.current = true;
        editorRevisionRef.current += 1;
        setBasePrompt(snapshot.basePrompt);
        setSubjectPrompt(snapshot.subjectPrompt);
        setNegativePrompt(snapshot.negativePrompt);
        setParams(structuredClone(snapshot.params));
        setModules(structuredClone(snapshot.modules));
        setActiveModules({ ...snapshot.activeModules });
        notify(direction === 'undo' ? '已撤回上一步修改' : '已重做修改');
    };

    const applyEditUndoSnapshot = (operation: ImageEditOperation, snapshot: EditUndoSnapshot, direction: 'undo' | 'redo') => {
        applyingEditUndoRef.current = true;
        const restoredDraft = structuredClone(snapshot.draft);
        updateEditDraft(operation, restoredDraft);
        setImageEditBaseImage(snapshot.baseImage);
        setImageEditBaseVersion(previous => previous + 1);
        if (snapshot.baseImage && restoredDraft.baseImageRef) {
            void dataUrlToWorkspaceAsset(snapshot.baseImage, restoredDraft.baseImageRef)
                .catch(error => console.warn('恢复编辑底图资产失败:', error));
        } else if (!restoredDraft.baseImageRef) {
            void deleteLabWorkspaceAsset(getLabWorkspaceAssetId(workspaceKey, operation, 'base'))
                .catch(error => console.warn('清理编辑底图资产失败:', error));
        }
        notify(direction === 'undo' ? '已撤回上一步编辑修改' : '已重做编辑修改');
    };

    const handleWorkspaceUndoKeyDownRef = useRef<(event: KeyboardEvent) => void>(() => {});
    handleWorkspaceUndoKeyDownRef.current = (event: KeyboardEvent) => {
        if (event.defaultPrevented || event.isComposing || event.altKey || !(event.ctrlKey || event.metaKey)) return;
        const key = event.key.toLowerCase();
        if (key !== 'z' && key !== 'y') return;
        if (modeTransitionRef.current || reverseTagOpen || lightboxImg || directorModal || enhanceModal) return;
        if (document.querySelector('[role="dialog"]')) return;
        if (isTextPasteTarget(event.target)) {
            const inPromptField = event.target instanceof Element && Boolean(event.target.closest('[data-lab-prompt-field="true"]'));
            if (!inPromptField) return;
        }
        const isRedo = key === 'y' || event.shiftKey;
        if (activeGenerationMode === 'text-to-image' && textUndoHistoryRef.current) {
            const result = isRedo
                ? redoLabHistory(textUndoHistoryRef.current)
                : undoLabHistory(textUndoHistoryRef.current);
            if (result.restored) {
                event.preventDefault();
                textUndoHistoryRef.current = result.history;
                applyTextUndoSnapshot(result.restored, isRedo ? 'redo' : 'undo');
            }
            return;
        }
        if (activeEditOperation) {
            const currentHistory = editUndoHistoryRef.current[activeEditOperation];
            if (!currentHistory) return;
            const result = isRedo ? redoLabHistory(currentHistory) : undoLabHistory(currentHistory);
            if (result.restored) {
                event.preventDefault();
                editUndoHistoryRef.current[activeEditOperation] = result.history;
                applyEditUndoSnapshot(activeEditOperation, result.restored, isRedo ? 'redo' : 'undo');
            }
        }
    };

    useEffect(() => {
        const onKeyDown = (event: KeyboardEvent) => handleWorkspaceUndoKeyDownRef.current(event);
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, []);

    const handleImportImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (file) await importMetadataFile(file);
        if (importInputRef.current) importInputRef.current.value = '';
    };

    const hasImageImportPayload = (dataTransfer: DataTransfer) => {
        const types = Array.from(dataTransfer.types || []);
        return types.includes('Files') || types.includes('text/uri-list');
    };

    const getDroppedImageFile = (dataTransfer: DataTransfer) => {
        const files = Array.from(dataTransfer.files || []);
        return files.find(file => file.type.startsWith('image/') || isImageMetadataFile(file) || isJsonMetadataFile(file)) || null;
    };

    const getDroppedImageUrl = (dataTransfer: DataTransfer) => {
        const uriList = dataTransfer.getData('text/uri-list');
        const uri = uriList
            .split(/\r?\n/)
            .map(line => line.trim())
            .find(line => line && !line.startsWith('#'));

        return uri || '';
    };

    const importImageMetadataUrl = async (url: string) => {
        if (!url) return;

        try {
            const response = await fetch(url);
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            const blob = await response.blob();
            const fileName = url.split('/').pop()?.split('?')[0] || 'dropped-image.png';
            await importMetadataFile(new File([blob], fileName, { type: blob.type || 'image/png' }));
        } catch {
            notify('无法读取拖入图片。请改为拖入本地 PNG 文件，或使用“导入图片配置”按钮。', 'error');
        }
    };

    const resetImportDragState = () => {
        importDragDepthRef.current = 0;
        setIsImportDragActive(false);
    };

    const handleImportDragEnter = (e: React.DragEvent<HTMLDivElement>) => {
        if (!hasImageImportPayload(e.dataTransfer)) return;
        e.preventDefault();
        e.stopPropagation();
        importDragDepthRef.current += 1;
        setIsImportDragActive(true);
    };

    const handleImportDragOver = (e: React.DragEvent<HTMLDivElement>) => {
        if (!hasImageImportPayload(e.dataTransfer)) return;
        e.preventDefault();
        e.stopPropagation();
        e.dataTransfer.dropEffect = 'copy';
        setIsImportDragActive(true);
    };

    const handleImportDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
        if (!hasImageImportPayload(e.dataTransfer)) return;
        e.preventDefault();
        e.stopPropagation();
        importDragDepthRef.current = Math.max(0, importDragDepthRef.current - 1);
        if (importDragDepthRef.current === 0) {
            setIsImportDragActive(false);
        }
    };

    const handleImportDrop = async (e: React.DragEvent<HTMLDivElement>) => {
        if (!hasImageImportPayload(e.dataTransfer)) return;
        e.preventDefault();
        e.stopPropagation();

        const file = getDroppedImageFile(e.dataTransfer);
        const imageUrl = file ? '' : getDroppedImageUrl(e.dataTransfer);
        resetImportDragState();

        if (file) {
            await importMetadataFile(file);
            return;
        }

        if (imageUrl) {
            await importImageMetadataUrl(imageUrl);
            return;
        }

        notify('未找到可导入的图片文件', 'error');
    };

    /**
     * 从外部投递的数据（历史/灵感页面的一键导入）中加载参数
     * 由 useEffect 在检测到 sessionStorage 中的 nai_pending_import 时调用
     */
    const applyImportData = (data: PendingImportData | PromptFragmentImport | BaseImageImport, origin?: LocalGenItem) => {
        setArtistSampleTarget(data.mode === 'prompt-fragments' ? data.artistSampleTarget || null : null);
        setArtistSampleRandomSeed(false);
        if (data.mode === 'base-image') {
            // 外部底图未指定内容来源：沿用当前正在编辑的模式内容，不借用目标模式的旧草稿或文生图配置；
            // 目标模式已锁定的板块与角色由 respectLocks 保留。
            void createEditDraftFromSource(data.imageEditOperation, data.baseImageUrl, 'upload', undefined,
                activeEditDraft?.prompt ?? finalPrompt,
                activeEditDraft?.negativePrompt ?? negativePrompt,
                activeEditDraft?.params ?? params,
                undefined, false, true).catch(error => notify(error instanceof Error ? error.message : '底图读取失败', 'error'));
            return;
        }
        if (data.targetMode === 'text-to-image') {
            updateWorkspace(previous => ({ ...previous, activeMode: 'text-to-image' }));
        }
        // 角色库导入 / 外部图库反推点名要「角色提示词」：空白槽优先，其次新增一位，绝不覆盖全局画风或已有/已锁定角色。
        if (data.mode === 'append-character') {
            const incomingCharacters = Array.isArray(data.params?.characters) ? data.params.characters : [];
            const useActiveEditDraft = data.targetMode !== 'text-to-image' && Boolean(activeEditOperation && activeEditDraft);
            const targetParams = useActiveEditDraft ? activeEditDraft!.params : params;
            const targetLocks = useActiveEditDraft ? activeEditDraft!.locks : textToImageLocks;
            const targetMaxCharacters = getRuntimeNaiModelInfo(
                targetParams.model,
                naiRuntimeConfig || DEFAULT_NAI_RUNTIME,
            ).maxCharacters;

            if (incomingCharacters.length > 0) {
                const placed = placeCharactersInSlots(
                    targetParams.characters || [],
                    incomingCharacters,
                    targetMaxCharacters,
                    current => createBlankLabCharacter(current),
                );
                if (placed.addedCount === 0) {
                    if (countLockedCharacters(targetParams.characters) > 0 && (targetParams.characters || []).length >= targetMaxCharacters) {
                        notify('角色槽位已满且存在锁定角色，未加入新角色');
                    } else {
                        notify(t('当前模型最多支持 {0} 个角色提示词，未加入新角色', [targetMaxCharacters]));
                    }
                    return;
                }
                const nextParams: NAIParams = {
                    ...targetParams,
                    characters: placed.characters,
                    ...(data.params?.useCoords === false && !targetLocks?.params ? { useCoords: false } : {}),
                };
                if (useActiveEditDraft) {
                    updateEditDraft(activeEditOperation!, { params: nextParams });
                } else {
                    setParams(nextParams);
                    markChange();
                }
                if (placed.addedCount === 1 && placed.skippedCount === 0) {
                    const slotIndex = placed.filledSlots[0];
                    const name = placed.characters[slotIndex]?.name?.trim();
                    notify(name
                        ? t('已将「{0}」加入角色 {1}', [name, slotIndex + 1])
                        : t('已将角色加入角色 {0}', [slotIndex + 1]));
                } else if (placed.skippedCount > 0) {
                    notify(t('已将 {0} 个角色加入独立角色槽（{1} 个超出当前模型上限未加入）', [placed.addedCount, placed.skippedCount]));
                } else {
                    notify(t('已将 {0} 个角色加入独立角色槽', [placed.addedCount]));
                }
                return;
            }

            const tags = (data.prompt || '').trim();
            if (!tags) return;
            const tagCount = tags.split(',').filter(Boolean).length;
            const placed = placeTagsInCharacterSlot(targetParams.characters || [], tags, targetMaxCharacters, () => createBlankLabCharacter(targetParams.characters || []));
            if (placed.slot < 0) {
                if (countLockedCharacters(targetParams.characters) > 0) notify('所有角色槽位均已锁定，无法追加标签');
                return;
            }
            if (useActiveEditDraft) {
                updateEditDraft(activeEditOperation!, { params: { ...targetParams, characters: placed.characters } });
            } else {
                setParams({ ...targetParams, characters: placed.characters });
                markChange();
            }
            notify(placed.created
                ? t('已把 {0} 个 Tag 加进新的角色 {1}', [tagCount, placed.slot + 1])
                : t('已把 {0} 个 Tag 追加到角色 {1} 的提示词', [tagCount, placed.slot + 1]));
            return;
        }
        if (data.mode === 'prompt-fragments' || data.mode === 'append-prompt') {
            const fragment: PromptFragmentImport = data.mode === 'prompt-fragments' ? data : { mode: 'prompt-fragments', prompt: data.prompt };
            if (data.targetMode !== 'text-to-image' && activeEditOperation && activeEditDraft) {
                const patch = buildPromptFragmentPatch(activeEditDraft, fragment);
                const targetMaxCharacters = getRuntimeNaiModelInfo(
                    (activeEditDraft.locks?.params ? activeEditDraft.params.model : (patch.params?.model ?? activeEditDraft.params.model)),
                    naiRuntimeConfig || DEFAULT_NAI_RUNTIME,
                ).maxCharacters;
                const merged = mergeImageEditDraftWithLocks(activeEditDraft, { ...patch, promptSource: 'custom' }, activeEditDraft.locks, {
                    maxCharacters: targetMaxCharacters,
                    replacePositive: patch.prompt !== undefined,
                    replaceNegative: patch.negativePrompt !== undefined,
                    replaceParams: Boolean(fragment.fullMetadata || fragment.importSettings || fragment.importSeed || fragment.importModel),
                    replaceCharacters: Boolean(fragment.fullMetadata || fragment.characters !== undefined),
                    replaceReferences: Boolean(fragment.fullMetadata),
                });
                if (!merged.changed) {
                    notify('目标板块均已锁定，未覆盖当前内容');
                    return;
                }
                updateEditDraft(activeEditOperation, merged.next);
                notify(`已取用所选内容到当前模式${formatLockedNoticeSuffix(merged.preserved)}`);
                return;
            }
            const textDraft = workspaceSession.textToImage;
            const currentBase = data.targetMode === 'text-to-image' ? textDraft.basePrompt : basePrompt;
            const currentSubject = data.targetMode === 'text-to-image' ? textDraft.subjectPrompt : subjectPrompt;
            const currentNegative = data.targetMode === 'text-to-image' ? textDraft.negativePrompt : negativePrompt;
            const currentParams = data.targetMode === 'text-to-image' ? textDraft.params : params;
            const patch = buildPromptFragmentPatch(
                { prompt: currentBase, negativePrompt: currentNegative, params: currentParams },
                fragment,
            );
            const targetMaxCharacters = getRuntimeNaiModelInfo(
                (textToImageLocks.params ? currentParams.model : (patch.params?.model ?? currentParams.model)),
                naiRuntimeConfig || DEFAULT_NAI_RUNTIME,
            ).maxCharacters;
            const disabledActiveModules = Object.fromEntries([...Object.keys(activeModules), ...modules.map(module => module.id)].map(id => [id, false]));
            const merged = mergeTextToImageWithLocks(
                { basePrompt: currentBase, subjectPrompt: currentSubject, negativePrompt: currentNegative, modules, activeModules, params: currentParams },
                {
                    basePrompt: patch.prompt ?? currentBase,
                    subjectPrompt: fragment.fullMetadata ? '' : currentSubject,
                    negativePrompt: patch.negativePrompt ?? currentNegative,
                    modules: fragment.fullMetadata ? [] : modules,
                    activeModules: fragment.fullMetadata ? disabledActiveModules : activeModules,
                    params: patch.params ?? currentParams,
                },
                textToImageLocks,
                {
                    maxCharacters: targetMaxCharacters,
                    replacePositive: patch.prompt !== undefined || Boolean(fragment.fullMetadata),
                    replaceNegative: patch.negativePrompt !== undefined || Boolean(fragment.fullMetadata),
                    replaceParams: Boolean(fragment.fullMetadata || fragment.importSettings || fragment.importSeed || fragment.importModel),
                    replaceCharacters: Boolean(fragment.fullMetadata || fragment.characters !== undefined),
                    replaceReferences: Boolean(fragment.fullMetadata),
                },
            );
            if (!merged.changed) {
                notify('目标板块均已锁定，未覆盖当前内容');
                return;
            }
            setBasePrompt(merged.next.basePrompt);
            setSubjectPrompt(merged.next.subjectPrompt);
            setNegativePrompt(merged.next.negativePrompt);
            setParams(merged.next.params);
            if (fragment.fullMetadata && !fragment.partialMetadata) trajectory.choose('text-to-image');
            if (fragment.fullMetadata && !textToImageLocks.positive) {
                setModules(merged.next.modules);
                setActiveModules(merged.next.activeModules);
                clearPresetSources();
            }
            markChange();
            notify(`已取用所选内容到当前模式${formatLockedNoticeSuffix(merged.preserved)}`);
            return;
        }
        if (data.mode === 'image-edit' && data.baseImageUrl) {
            const operation = data.imageEditOperation || 'image-to-image';
            const source = data.sourceInspirationId ? 'inspiration' : (data.parentHistoryId ? 'history' : 'upload');
            void createEditDraftFromSource(
                operation,
                data.baseImageUrl,
                source,
                data.parentHistoryId,
                data.prompt ?? finalPrompt,
                data.negativePrompt ?? negativePrompt,
                data.params ?? params,
                data.editMetadata,
                data.reuseEditMask === true,
                true,
            ).then(preserved => {
                notify(`已载入底图，正在打开对应图片编辑模式${formatLockedNoticeSuffix(preserved)}。`);
            }).catch(error => notify(error instanceof Error ? error.message : '底图读取失败', 'error'));
            return;
        }
        if (data.mode === 'prompt-only') {
            if (textToImageLocks.positive) {
                notify('全局正面提示词已锁定，未覆盖当前内容');
                return;
            }
            setBasePrompt(data.prompt || '');
            setSubjectPrompt('');
            markChange();
            notify('已使用灵感的正面 Prompt。');
            return;
        }
        if (data.mode === 'negative-only') {
            if (textToImageLocks.negative) {
                notify('全局负面提示词已锁定，未覆盖当前内容');
                return;
            }
            setNegativePrompt(data.negativePrompt || '');
            markChange();
            notify('已使用灵感的负面 Prompt。');
            return;
        }
        if (data.mode === 'params-only') {
            const targetMaxCharacters = getRuntimeNaiModelInfo(
                (textToImageLocks.params ? params.model : data.params?.model),
                naiRuntimeConfig || DEFAULT_NAI_RUNTIME,
            ).maxCharacters;
            const merged = mergeParamsWithLocks(params, data.params, textToImageLocks, {
                maxCharacters: targetMaxCharacters,
                replacePositive: false,
                replaceNegative: false,
                replaceParams: true,
                replaceReferences: true,
                replaceCharacters: true,
            });
            setParams(merged.params);
            markChange();
            notify(`已使用灵感的生成参数${formatLockedNoticeSuffix(merged.preserved)}。`);
            return;
        }
        const hasPromptStructure = typeof data.basePrompt === 'string' || typeof data.subjectPrompt === 'string' || Array.isArray(data.modules);
        const importedModules = hasPromptStructure ? (data.modules || []).map(module => ({ ...module, position: module.position || 'post' })) : [];
        const disabledActiveModules = Object.fromEntries([...Object.keys(activeModules), ...modules.map(module => module.id)].map(id => [id, false]));
        const incomingTextState = {
            basePrompt: hasPromptStructure ? (data.basePrompt || '') : (data.prompt || ''),
            // 没有显式主体正文时用四栏合并值兜底：旧串可能只留下 _promptSections。
            subjectPrompt: hasPromptStructure ? (data.subjectPrompt ?? mergePromptSections(data.params?._promptSections)) : '',
            negativePrompt: data.negativePrompt,
            modules: importedModules,
            activeModules: hasPromptStructure
                ? Object.fromEntries(importedModules.map(module => [module.id, module.isActive]))
                : disabledActiveModules,
            params: hasPromptStructure ? data.params : normalizeParams({ ...data.params, _promptSections: undefined }),
        };
        const targetMaxCharacters = getRuntimeNaiModelInfo(
            (textToImageLocks.params ? params.model : incomingTextState.params?.model),
            naiRuntimeConfig || DEFAULT_NAI_RUNTIME,
        ).maxCharacters;
        const merged = mergeTextToImageWithLocks(
            { basePrompt, subjectPrompt, negativePrompt, modules, activeModules, params },
            incomingTextState,
            textToImageLocks,
            { maxCharacters: targetMaxCharacters },
        );
        if (!merged.changed) {
            notify('目标板块均已锁定，未覆盖当前内容');
            return;
        }
        setBasePrompt(merged.next.basePrompt);
        setSubjectPrompt(merged.next.subjectPrompt);
        setModules(merged.next.modules);
        setActiveModules(merged.next.activeModules);
        setNegativePrompt(merged.next.negativePrompt);
        setParams(merged.next.params);
        trajectory.choose('text-to-image', origin ?? previewHistory.find(item => item.id === data.parentHistoryId) ?? data.parentHistoryId);
        clearPresetSources();
        markChange();
        if (origin) {
            if (hasPreservedLocks(merged.preserved)) notify(formatLockedNoticeSuffix(merged.preserved));
            return true;
        }
        const charCount = data.params?.characters?.length || 0;
        const lockedSuffix = formatLockedNoticeSuffix(merged.preserved);
        if (charCount > 0) {
            notify(`已导入 ${charCount} 个多角色槽位与生成参数${lockedSuffix}。`);
        } else {
            notify(`${hasPromptStructure ? '已按原结构恢复提示词与生成参数' : '已恢复全局提示词与生成参数'}${lockedSuffix}。`);
        }
    };

    const prepareCurrentPreviewCover = async (forceUpload = false, sourceImage = displayedPreviewImage): Promise<{ previewImage?: string; coverHistoryId?: string; changed: boolean }> => {
        const decision = decideCurrentPreviewCover(sourceImage, chain.previewImage, forceUpload);
        const origin = trajectory.origins['text-to-image'];
        const coverHistoryId = coverSourceId(decision.source, previewHistory.find(item => item.imageUrl === decision.source)?.id
            ?? (decision.source === chain.previewImage ? styleCover?.sourceId : undefined)
            ?? (origin?.imageUrl === decision.source ? origin?.id : undefined));
        if (!decision.source || !decision.needsUpload) {
            return { previewImage: decision.source || undefined, coverHistoryId, changed: false };
        }

        // blob: 预览在卸载 cleanup 中可能已被 revoke；优先使用生成时保留的内存 blob。
        const coverSource = decision.source;
        const retainedBlob = coverSource.startsWith('blob:') ? lastGeneratedBlobRef.current : null;
        const blob = retainedBlob ?? await (async () => {
            const response = await fetch(coverSource);
            if (!response.ok) throw new Error(`读取当前预览图片失败（${response.status}）`);
            return response.blob();
        })();
        if (!blob.type.startsWith('image/')) throw new Error('当前预览内容不是有效图片');
        const extension = blob.type === 'image/jpeg' ? 'jpg' : blob.type === 'image/webp' ? 'webp' : 'png';
        const file = new File([blob], `chain-cover.${extension}`, { type: blob.type });
        const upload = await api.uploadFile(file, 'covers');
        return { previewImage: upload.url, coverHistoryId, changed: true };
    };

    /** 离开编辑页前，若风格串尚未设置封面且当前有可见图片，自动将该图设为封面。
     *  已有封面或非风格串时不改动；失败静默，不阻塞返回。
     *  已通过保存设过封面（coverAutoSaveTriggeredRef）时不重复上传。 */
    const coverAutoSaveTriggeredRef = useRef(false);
    const autoSaveCoverOnExit = async () => {
        if (coverAutoSaveTriggeredRef.current) return;
        // 实验室（playground）是临时试验田，不是真正的风格串：它永远没有持久封面。
        // 缺了这条豁免，实验室实例被 keep-alive 淘汰卸载时会把生成的图"自动设为封面"
        // 并弹提示，而用户此刻早已在其他页面。
        if (isPlayground) return;
        if (chain.type !== 'style' || chain.previewImage) return;
        if (!displayedPreviewImage || isUploading) return;
        try {
            const cover = await prepareCurrentPreviewCover();
            if (cover.changed && cover.previewImage) {
                await onUpdateChain(chain.id, { previewImage: cover.previewImage, coverHistoryId: cover.coverHistoryId });
                notify('已自动将当前图片设为封面');
            }
            coverAutoSaveTriggeredRef.current = true;
        } catch (error) {
            console.warn('离开时自动保存封面失败:', error);
        }
    };

    /** 组件卸载（离开编辑页：左箭头返回、侧边栏切页、点风格串图标等任意路径）时触发自动补封面。 */
    const autoSaveCoverOnExitRef = useRef(autoSaveCoverOnExit);
    autoSaveCoverOnExitRef.current = autoSaveCoverOnExit;
    useEffect(() => () => {
        // 用户在导航守卫里明确选择了「放弃并离开」：跳过自动补封面等所有卸载副作用。
        if (consumeEditorSessionDiscarded(chain.id)) return;
        void autoSaveCoverOnExitRef.current();
    }, []);

    const handleSaveAll = async () => {
        if (isUploading || !canSaveActiveModeToLibrary || isPlayground) return false;
        setIsUploading(true);
        const updatedModules = modules.map(m => ({
            ...m,
            isActive: activeModules[m.id] ?? true
        }));
        const varValues = { 'subject': subjectPrompt };
        try {
            const cover = chain.type === 'style'
                ? await prepareCurrentPreviewCover()
                : { previewImage: chain.previewImage, changed: false };
            await onUpdateChain(chain.id, {
                name: chainName,
                description: chainDesc,
                tags: chainTags,
                basePrompt,
                negativePrompt,
                modules: updatedModules,
                params: stripTransientHistoryParams(params),
                variableValues: varValues,
                ...(cover.changed ? { previewImage: cover.previewImage, coverHistoryId: cover.coverHistoryId } : {}),
            });
            if (cover.changed) {
                if (!cover.coverHistoryId) {
                    setPreviewMode('cover');
                    setGeneratedImage(null);
                }
                coverAutoSaveTriggeredRef.current = true;
            }
            setBaselineFingerprint(buildLabDirtyFingerprint({
                basePrompt,
                subjectPrompt,
                negativePrompt,
                params: stripTransientHistoryParams(params),
                modules: updatedModules,
                activeModules,
            }));
            notify(`${isCharacterMode ? '自定义角色' : '风格串'}已保存${cover.changed ? '，当前图片已设为封面' : ''}`);
            return true;
        } catch (error: any) {
            notify(`保存失败：${error?.message || '未知错误'}`, 'error');
            return false;
        } finally {
            setIsUploading(false);
        }
    };

    React.useImperativeHandle(saveRef, () => ({
        canSave: !isUploading && canSaveActiveModeToLibrary && !isPlayground,
        save: handleSaveAll,
    }));

    const handleReset = async () => {
        if (isGenerating || modeTransitionRef.current) return;
        if (activeEditOperation) {
            const modeLabel = getLabModeLabel(activeEditOperation);
            const editHasLocks = hasAnyLabLock(activeEditDraft?.locks, activeEditDraft?.params.characters);
            if (!await confirmAction({ rememberKey: 'editor.reset-edit', rememberScope: activeEditOperation,
                title: `重置${modeLabel}？`,
                message: editHasLocks
                    ? `将清空${modeLabel}的底图、蒙版与未锁定内容（已锁定的板块与角色将保留）。此操作无法撤销。`
                    : `将清空${modeLabel}的底图、蒙版与提示词。此操作无法撤销。`,
                confirmLabel: '确认重置',
                tone: 'danger',
            })) return;

            await flushMaskSave(activeEditOperation, false).catch(error => console.warn('重置编辑模式前保存蒙版失败:', error));
            cancelPendingMaskSave();
            editBaseResolveRevisionRef.current += 1;
            const preserved = await resetEditOperation(activeEditOperation);
            trajectory.choose(activeEditOperation);
            setImageEditBaseImage(null);
            setImageEditPreviewImage(null);
            setImageEditMaskData(undefined);
            if (!isPlayground) {
                setGeneratedImage(null);
                setPreviewMode('cover');
            }
            notify(`${modeLabel}已重置${formatLockedNoticeSuffix(preserved)}`);
            return;
        }

        if (areAllLabSectionsLocked(textToImageLocks, params.characters)) {
            notify('当前全部板块均已锁定，未重置任何内容');
            return;
        }

        const textHasLocks = hasAnyLabLock(textToImageLocks, params.characters);
        if (!await confirmAction({ rememberKey: 'editor.reset-text', rememberScope: isPlayground ? 'playground' : 'preset',
            title: '重置文生图？',
            message: isPlayground
                ? (textHasLocks
                    ? '将恢复文生图未锁定的提示词、模块与参数为默认值（已锁定的板块与角色将保留）。此操作无法撤销。'
                    : '将恢复文生图的提示词、模块与参数为默认值。此操作无法撤销。')
                : (textHasLocks
                    ? `将恢复「${chain.name}」未锁定的已保存内容（已锁定的板块与角色将保留）。其他模式的草稿保留。`
                    : `将放弃当前修改，恢复「${chain.name}」已保存的内容。其他模式的草稿保留。`),
            confirmLabel: '确认重置',
            tone: 'danger',
        })) return;

        const resetToSaved = !isPlayground;
        const restored = resetToSaved ? workspaceFallback.textToImage : createLabWorkspaceSession('', '', '', LAB_DEFAULT_PARAMS, {}).textToImage;
        const resetModules = resetToSaved ? (chain.modules || []).map(module => ({ ...module, position: module.position || 'post' as const })) : [];
        const targetMaxCharacters = getRuntimeNaiModelInfo(
            (textToImageLocks.params ? params.model : restored.params.model),
            naiRuntimeConfig || DEFAULT_NAI_RUNTIME,
        ).maxCharacters;
        const merged = mergeTextToImageWithLocks(
            { basePrompt, subjectPrompt, negativePrompt, modules, activeModules, params },
            {
                basePrompt: restored.basePrompt,
                subjectPrompt: restored.subjectPrompt,
                negativePrompt: restored.negativePrompt,
                modules: resetModules,
                activeModules: restored.activeModules,
                params: restored.params,
            },
            textToImageLocks,
            {
                mode: 'reset',
                dropIncomingCharactersWhenLockedOnReset: !resetToSaved,
                maxCharacters: targetMaxCharacters,
            },
        );
        editorRevisionRef.current += 1;
        setBasePrompt(merged.next.basePrompt);
        setNegativePrompt(merged.next.negativePrompt);
        setSubjectPrompt(merged.next.subjectPrompt);
        setModules(merged.next.modules);
        setActiveModules(merged.next.activeModules);
        setParams(merged.next.params);
        if (resetToSaved && !hasPreservedLocks(merged.preserved)) {
            setChainTags(chain.tags || []);
        }
        if (!resetToSaved || !hasPreservedLocks(merged.preserved)) {
            setBaselineFingerprint(buildLabDirtyFingerprint({
                basePrompt: merged.next.basePrompt,
                subjectPrompt: merged.next.subjectPrompt,
                negativePrompt: merged.next.negativePrompt,
                params: merged.next.params,
                modules: merged.next.modules,
                activeModules: merged.next.activeModules,
            }));
        }
        trajectory.choose('text-to-image');
        clearPresetSources();
        setGeneratedImage(null);
        setPreviewMode('cover');
        notify(`${resetToSaved ? '已恢复保存的内容' : '文生图已重置'}${formatLockedNoticeSuffix(merged.preserved)}`);
    };

    const buildForkChainPayload = async (nameOverride?: string, coverSourceOverride?: string | null) => {
        const targetType: 'style' | 'character' = isPlayground || !isCharacterMode ? 'style' : 'character';
        const updatedModules = modules.map(m => ({
            ...m,
            isActive: activeModules[m.id] ?? true
        }));
        const sources = [...(chain.params._styleBundleSources || []), ...(params._styleBundleSources || [])];
        const shareSources = [...new Map(sources.map(source => [JSON.stringify(source), source])).values()];
        const cover = targetType === 'style'
            ? await prepareCurrentPreviewCover(true, coverSourceOverride)
            : { previewImage: chain.previewImage, changed: false };
        return {
            targetType,
            updatedModules,
            payload: {
                ...chain,
                name: (nameOverride ?? chainName).trim() || chainName,
                description: isPlayground ? '' : chainDesc,
                tags: chainTags,
                basePrompt,
                negativePrompt,
                modules: updatedModules,
                params: { ...stripTransientHistoryParams(params), ...(shareSources.length ? { _styleBundleSources: shareSources } : {}) },
                variableValues: { 'subject': subjectPrompt },
                previewImage: cover.previewImage,
                coverHistoryId: cover.coverHistoryId,
            } as PromptChain,
        };
    };

    const handleFork = async () => {
        if (isUploading || !canSaveActiveModeToLibrary) return;
        if (isPlayground) {
            setLabSaveDialogOpen(true);
            return;
        }
        setIsUploading(true);
        try {
            const { payload, targetType } = await buildForkChainPayload();
            await onFork(payload, targetType);
        } catch (error: any) {
            notify(`保存失败：${error?.message || '未知错误'}`, 'error');
        } finally {
            setIsUploading(false);
        }
    };

    const labLinkableTrialImages = useMemo(
        () => (isPlayground ? previewHistory.filter(item => !isSystemManagedHistorySource(item.sourceChainId)) : []),
        [isPlayground, previewHistory],
    );

    const labSaveDefaultSelectedIds = useMemo(() => {
        if (!isPlayground || labLinkableTrialImages.length === 0) return [];
        if (isExtraPlaygroundDraft) {
            return labLinkableTrialImages.map(item => item.id);
        }
        const preferred = new Set<string>();
        if (displayedPreviewItem && !isSystemManagedHistorySource(displayedPreviewItem.sourceChainId)) {
            preferred.add(displayedPreviewItem.id);
        }
        for (const id of sessionGeneratedIdsRef.current) {
            preferred.add(id);
        }
        const matched = labLinkableTrialImages.filter(item => preferred.has(item.id)).map(item => item.id);
        return matched.length > 0 ? matched : [labLinkableTrialImages[0].id];
    }, [displayedPreviewItem, isExtraPlaygroundDraft, isPlayground, labLinkableTrialImages]);

    const handleConfirmLabSave = async (selection: LabSaveToStyleSelection) => {
        if (isUploading) return;
        setIsUploading(true);
        try {
            const selectedSet = new Set(selection.linkImageIds);
            const coverCandidate = displayedPreviewItem && selectedSet.has(displayedPreviewItem.id)
                ? displayedPreviewItem.imageUrl
                : (labLinkableTrialImages.find(item => selectedSet.has(item.id))?.imageUrl || displayedPreviewImage);

            if (selection.mode === 'create') {
                const { payload, updatedModules } = await buildForkChainPayload(selection.name, coverCandidate);
                await onFork(payload, 'style', {
                    linkImageIds: selection.linkImageIds,
                    sourceDraftId: chain.id,
                });
                setBaselineFingerprint(buildLabDirtyFingerprint({
                    basePrompt,
                    subjectPrompt,
                    negativePrompt,
                    params: stripTransientHistoryParams(params),
                    modules: updatedModules,
                    activeModules,
                }));
                setLabSaveDialogOpen(false);
                return;
            }

            if (!selection.targetChainId) return;
            let updateChainPayload: Partial<PromptChain> | undefined;
            if (selection.updateExistingParams) {
                const { payload } = await buildForkChainPayload(undefined, coverCandidate);
                const existingTarget = allChains.find(item => item.id === selection.targetChainId);
                updateChainPayload = {
                    basePrompt: payload.basePrompt,
                    negativePrompt: payload.negativePrompt,
                    modules: payload.modules,
                    params: payload.params,
                    variableValues: payload.variableValues,
                    ...(payload.previewImage && !existingTarget?.previewImage ? { previewImage: payload.previewImage, coverHistoryId: payload.coverHistoryId } : {}),
                };
            }
            if (onMergeToStyleChain) {
                await onMergeToStyleChain(selection.targetChainId, {
                    linkImageIds: selection.linkImageIds,
                    updateChain: updateChainPayload,
                    sourceDraftId: chain.id,
                });
            } else {
                const targetChain = allChains.find(item => item.id === selection.targetChainId);
                if (targetChain && selection.linkImageIds.length > 0) {
                    await localHistory.linkToSourceChain(selection.linkImageIds, { id: targetChain.id, name: targetChain.name });
                }
                if (updateChainPayload) {
                    await onUpdateChain(selection.targetChainId, updateChainPayload);
                }
                notify(t('已归入风格串「{0}」', [targetChain?.name || '']), 'success');
            }
            if (selection.linkImageIds.length > 0 && isExtraPlaygroundDraft) {
                const moved = new Set(selection.linkImageIds);
                setPreviewHistory(previous => previous.filter(item => !moved.has(item.id)));
            }
            setLabSaveDialogOpen(false);
        } catch (error: any) {
            notify(`保存失败：${error?.message || '未知错误'}`, 'error');
        } finally {
            setIsUploading(false);
        }
    };

    const saveCharacterToLibrary = async (character: CharacterParams, name: string) => {
        if (!onCreateCharacter || isUploading) throw new Error('当前无法保存角色');
        setIsUploading(true);
        try {
            const roleParams = stripTransientHistoryParams(activeEditOperation && activeEditDraft ? activeEditDraft.params : params);
            const coverSource = activeEditOperation ? imageEditPreviewImage : displayedPreviewImage;
            const cover = await prepareCurrentPreviewCover(true, coverSource);
            await onCreateCharacter({
                ...chain,
                type: 'character',
                name,
                description: '',
                tags: [],
                basePrompt: compileCharacterContent(character).prompt,
                negativePrompt: compileCharacterContent(character).negativePrompt || '',
                modules: [],
                params: { ...roleParams, characters: hasCharacterSections(character) ? [{ ...character, name, enabled: true }] : [], vibes: undefined, characterReferences: undefined },
                variableValues: { subject: '' },
                previewImage: cover.previewImage,
                coverHistoryId: undefined,
            });
            notify('角色已保存到角色库');
        } finally {
            setIsUploading(false);
        }
    };

    const toggleModuleActive = (id: string) => {
        setActiveModules(prev => {
            const newState = { ...prev, [id]: !prev[id] };

            // Group Logic: If activating, deactivate others in same group
            if (newState[id]) {
                const targetMod = modules.find(m => m.id === id);
                if (targetMod && targetMod.group) {
                    modules.forEach(m => {
                        if (m.id !== id && m.group === targetMod.group && prev[m.id]) {
                            newState[m.id] = false;
                        }
                    });
                }
            }

            markChange();
            return newState;
        });
    };

    const checkAndRemoveUntestedTag = () => {
        if (chain.id && !isPlayground && chainTags.includes(UNTESTED_CHAIN_TAG)) {
            const updatedTags = chainTags.filter(t => t !== UNTESTED_CHAIN_TAG);
            if (mountedRef.current) setChainTags(updatedTags);
            void onUpdateChain(chain.id, { tags: updatedTags });
        }
    };

    /** 费用上涨后由用户补充授权；没有确认就不恢复后端任务。 */
    const promptJobApproval = async (session: GenerationSeriesSession, awaiting: { cost: number; completedCount: number; requestedCount: number }) => {
        const remaining = Math.max(0, awaiting.requestedCount - awaiting.completedCount);
        const approved = perUseChannel || await confirmAction({ rememberKey: 'generation.cost-increase', rememberScope: confirmationCostScope(session.key, awaiting.cost, remaining, anlasBudget.remaining),
            title: '后台任务费用已变化',
            message: `当前每张预计 ${awaiting.cost} Anlas，剩余 ${remaining} 张预计 ${awaiting.cost * remaining} Anlas。确认后继续生成；取消将停止后续请求，已经提交的图片仍会保存。`,
            confirmLabel: `消耗约 ${awaiting.cost * remaining} 点并继续`,
            tone: 'danger',
        });
        if (!approved) { stopGenerationSeriesSession(session); return; }
        try { await approveGenerationSeries(session, awaiting.cost); }
        catch (error) {
            // 授权未生效时允许再次提示，不能替用户自动确认。
            awaitingApprovalRef.current = '';
            if (mountedRef.current) notify((error as Error).message, 'error');
        }
    };
    promptJobApprovalRef.current = promptJobApproval;

    const assertGenerationPreference = (count: number, placement?: GenerationPlacement) => {
        if (!continuousGenerationEnabledRef.current && (count > 1 || placement)) {
            throw agentOperationError('连续生成与排队已关闭，请在设置中开启后再请求多张或排队', 'continuous_generation_disabled');
        }
    };

    /** 提交一次有限后台任务：POST 一次后只观察后端状态与结果，本页不再逐张请求或落库。 */
    const runBackgroundJob = async (descriptor: GenerationJobDescriptor, count: number, lane: ReturnType<typeof trajectory.capture> | undefined,
        options?: { agent?: boolean; autoApproveCost?: boolean; onApproved?: () => Promise<void>; placement?: GenerationPlacement; onCompleted?: (item: LocalGenItem) => void | Promise<void>; keyOverride?: string; isolatedKey?: boolean }): Promise<PromptAgentGenerationResult> => {
        const submitKey = options?.keyOverride || effectiveApiKey;
        // 描述符构建与批准回调都是异步的：提交前必须确认 Key 仍是本轮开始时的 Key，不能把旧任务投给新 Key。
        const assertSubmitKey = () => {
            if (options?.keyOverride) {
                if (!submitKey.trim()) throw agentOperationError('NovelAI Key 已变化，已取消本次生成', 'key_changed');
                return;
            }
            const storedKey = sessionStorage.getItem('nai_api_key') || localStorage.getItem('nai_api_key') || '';
            if (storedKey !== submitKey || latestGenerationStateRef.current.apiKey !== submitKey) throw agentOperationError('NovelAI Key 已变化，已取消本次生成', 'key_changed');
        };
        try {
            validateGenerationCount(count);
            validateGenerationPlacement(options?.placement);
            assertGenerationPreference(count, options?.placement);
            if (!submitKey) throw agentOperationError('请先在“全局设置”中配置 NovelAI API Key', 'missing_key');
            if (!options?.placement && (generationSeriesRef.current || isGenerating)) throw agentOperationError('已有图片正在生成，请等待完成', 'generation_busy');
            assertSubmitKey();
            await options?.onApproved?.();
            assertSubmitKey();
            // 确认或准备期间关闭偏好后，不再投递尚未提交的多张/排队任务。
            assertGenerationPreference(count, options?.placement);
            const tracked = supportsTrajectory && !artistSampleTarget && lane
                ? await lane.prepare(descriptor, Boolean(options?.agent)) : undefined;
            assertSubmitKey();
            assertGenerationPreference(count, options?.placement);
            const { session, settle } = beginGenerationSeries({
                scope: chain.id,
                key: submitKey,
                count,
                agent: Boolean(options?.agent),
                placement: options?.placement,
                isolatedKey: Boolean(options?.isolatedKey || (options?.keyOverride && options.keyOverride !== apiKey)),
                descriptor: { ...(tracked?.job ?? descriptor), ...(options?.autoApproveCost ? { autoApproveCost: true } : {}) },
            });
            tracked?.track(session.token);
            const sampleTargetId = !descriptor.history.edit ? artistSampleTarget?.id : undefined;
            if (sampleTargetId) artistSampleJobsRef.current.set(session.token, sampleTargetId);
            if (!options?.placement) generationSeriesRef.current = session;
            const result = await settle.finally(() => lane?.finish(session.token));
            if (!result.success && result.outcome !== 'cancelled' && /429|502|503|限流|并发|超时/.test(String(result.error || ''))) {
                reportPoolKeyCooldown(submitKey);
            }
            if (sampleTargetId && mountedRef.current) setArtistSampleTarget(current => current?.id === sampleTargetId
                ? { ...current, historyIds: [...new Set([...current.historyIds, ...(result.historyIds || [])])] } : current);
            artistSampleJobsRef.current.delete(session.token);
            const completed = result.completedCount ?? 0;
            if (session.lastSavedItem) await options?.onCompleted?.(session.lastSavedItem);
            if (!mountedRef.current) return result;
            if (result.success) notify(`已生成并保存 ${completed} 张图片`, 'success');
            else if (result.outcome === 'cancelled') notify(`已取消后续生成，已保存 ${completed} 张图片`, 'success');
            else notify(`${result.error}（已保存 ${completed}/${count} 张）`, 'error');
            const warnings = [
                session.accountingFailed && `图片已保存，但本地记账异常，请核对额度后再继续${session.accountingError ? `：${session.accountingError}` : ''}`,
                session.cleanupError && `后台任务清理异常：${session.cleanupError}`,
            ].filter(Boolean).join('\n');
            if (warnings) notify(warnings, 'error');
            return result;
        } catch (error) {
            const result = { ...agentGenerationFailure(error), requestedCount: count, completedCount: 0, historyIds: [] as string[] };
            if (mountedRef.current && result.outcome !== 'cancelled') notify(result.error || '连续生成失败', 'error');
            return result;
        }
    };

    /** 文生图：一次构建固定配置，随机种子交由后端每张重新抽取。 */
    const startTextToImageJob = async (draft: { basePrompt: string; subjectPrompt: string; negativePrompt: string; modules: PromptModule[]; params: NAIParams }, stream: boolean, approvedCost: number): Promise<GenerationJobDescriptor> => {
        // 补图采用用户保存的固定 Seed 与尺寸，不被全局随机 Seed / 强制免费偏好覆盖。
        const randomSeed = artistSampleTarget ? artistSampleRandomSeed : forceEmptySeed;
        const clampedDraftParams = applyForceFreeResolution(draft.params, Boolean(forceFreeResolution && !artistSampleTarget), effectiveFreeMaxArea);
        const activeParams: NAIParams = {
            ...applyNaiModelSettings(clampedDraftParams, naiRuntimeConfig || DEFAULT_NAI_RUNTIME),
            ...(randomSeed ? { seed: undefined } : {}),
            vibes: clampedDraftParams.vibes ? {
                ...clampedDraftParams.vibes,
                slots: normalizeVibeSelections(clampedDraftParams.vibes.slots, clampedDraftParams.vibes.normalizeStrengths),
            } : undefined,
        };
        return buildGenerationJobDescriptor({
            operation: 'text-to-image',
            prompt: compilePrompt({ basePrompt: draft.basePrompt, modules: draft.modules }, draft.subjectPrompt),
            negative: isNaiMediumModel(activeParams.model) ? '' : draft.negativePrompt,
            params: activeParams, stream, forceEmptySeed: randomSeed, approvedCost,
            history: {
                basePrompt: draft.basePrompt, subjectPrompt: draft.subjectPrompt, modules: draft.modules,
                sourceChainId, sourceChainName: chainName, sourceChainType: isPlayground ? 'playground' : chain.type,
            },
        });
    };

    const submitTextToImageJob = async (draft: { basePrompt: string; subjectPrompt: string; negativePrompt: string; modules: PromptModule[]; params: NAIParams }, count: number, approvedCost: number,
        lane: ReturnType<typeof trajectory.capture> | undefined, options?: { agent?: boolean; autoApproveCost?: boolean; onApproved?: () => Promise<void>; placement?: GenerationPlacement; keyOverride?: string; isolatedKey?: boolean }): Promise<PromptAgentGenerationResult> => {
        generationInFlightRef.current = true;
        try {
            const streamSupported = getRuntimeNaiModelInfo(applyNaiModelSettings(draft.params, naiRuntimeConfig || DEFAULT_NAI_RUNTIME).model, naiRuntimeConfig || DEFAULT_NAI_RUNTIME).supportsStreamedResponses;
            const descriptor = await startTextToImageJob(draft, generationStreamPreview && streamSupported, approvedCost);
            return await runBackgroundJob(descriptor, count, lane, options);
        } finally {
            generationInFlightRef.current = false;
        }
    };

    /** sampleDraft 用于样张：固定单张，沿用同一套扣费确认与后台保存，不改动编辑器草稿。 */
    const handleGenerate = async (placement?: GenerationPlacement, sampleDraft?: PromptSampleDraft) => {
        setErrorMsg(null);
        if (placement && !continuousGenerationEnabledRef.current) {
            notify('连续生成与排队已关闭，请在设置中开启后再请求多张或排队', 'error');
            return false;
        }
        if (!placement && queueState?.paused) {
            notify(t("队列已暂停"), 'error');
            return false;
        }
        if (!placement && (generationSeriesRef.current || generationInFlightRef.current || isGenerating || externalGenerationBusy)) return false;
        // 起点和配方同时取快照。独立的词库样张不会改动这份实验室草稿。
        const lane = sampleDraft ? undefined : trajectory.capture('text-to-image');
        const rawDraft = structuredClone(sampleDraft ?? { basePrompt, subjectPrompt, negativePrompt,
            modules: modules.map(module => ({ ...module, isActive: activeModules[module.id] ?? module.isActive })), params });
        const draft = {
            ...rawDraft,
            params: applyForceFreeResolution(rawDraft.params, Boolean(forceFreeResolution && !sampleDraft && !artistSampleTarget), effectiveFreeMaxArea),
        };
        const count = sampleDraft ? 1 : validateGenerationCount(effectiveGenerationCount);
        const manualKey = selectedKeyEntry?.key || '';
        let submitKey = manualKey || apiKey;
        let freshSubscription = novelaiSubscription;
        if (!placement) setPreparingStage('preparing');
        let poolCheck: Awaited<ReturnType<typeof prepareGenerationWithPool>> = { pooled: false };
        try {
            if (!manualKey) {
                poolCheck = await prepareGenerationWithPool({
                    model: draft.params.model,
                    estimatedCostWithOpus: estimateV45GenerationCost(draft.params, true, false),
                    preserveActiveKey: Boolean(placement),
                    busyKeys: getActiveGenerationKeys(),
                    onStage: stage => { if (!placement) setPreparingStage(stage); },
                });
            }
        } finally {
            if (!placement) setPreparingStage(null);
        }
        if (poolCheck.pooled) {
            if (!poolCheck.ok) {
                setErrorMsg(poolCheck.message);
                notify(poolCheck.message, 'error');
                return false;
            }
            submitKey = poolCheck.key;
            freshSubscription = poolCheck.info;
        } else {
            void refreshUsageIfStale();
        }
        if (!submitKey) {
            const message = '请先在“全局设置”中配置 NovelAI API Key';
            setErrorMsg(message);
            notify(message, 'error');
            return false;
        }
        const effectivePerUse = perUseChannel && !poolCheck.pooled;
        const cost = effectivePerUse ? 0 : estimateV45GenerationCost(draft.params, isActiveOpusSubscription(freshSubscription), freshSubscription?.usage?.isNegative ?? true);
        const totalCost = cost * count;
        if (!effectivePerUse && (count > 1 || placement)) {
            if (!await confirmAction({ rememberKey: 'generation.text-series', rememberScope: confirmationCostScope(submitKey, cost, count, anlasBudget.remaining, [draft.params.model, placement]),
                title: placement ? placement === 'next' ? '排到下一位' : '加入生成队列' : '确认连续生成',
                message: [
                    cost > 0
                        ? t('连续生成 {0} 张，预计共 {1} Anlas（{2}/张）。', [count, totalCost, cost])
                        : t('连续生成 {0} 张（免费额度，转付费自动停止）。', [count]),
                    ...(totalCost > anlasBudget.remaining ? [t('⚠ 剩余预算 {0} 点不足以覆盖整轮消耗。', [anlasBudget.remaining])] : []),
                ].join('\n\n'),
                confirmLabel: cost > 0 ? `消耗约 ${totalCost} 点，生成 ${count} 张` : `生成 ${count} 张`,
                ...(totalCost > anlasBudget.remaining ? { tone: 'danger' as const } : {}),
            })) return false;
        } else if (!effectivePerUse && cost > 0 && anlasBudget.remaining <= 0) {
            // 本地 Anlas 预算已用尽但仍需扣费：红色警告，由用户确认后才继续。
            if (!await confirmAction({ rememberKey: 'generation.text-budget', rememberScope: confirmationCostScope(submitKey, cost, 1, anlasBudget.remaining, draft.params.model),
                title: 'Anlas 预算已用尽',
                message: t('本地预算已用尽，本次仍将消耗 {0} Anlas，是否继续？', [cost]),
                confirmLabel: `仍要消耗 ${cost} 点生成`,
                tone: 'danger',
            })) return false;
        } else if (!effectivePerUse && cost > 0 && !await confirmAction({ rememberKey: 'generation.text', rememberScope: confirmationCostScope(submitKey, cost, 1, anlasBudget.remaining, draft.params.model),
            title: '确认生成图片',
            message: (() => {
                const effectiveRefCount = draft.params.characterReferences?.enabled
                    ? filterEffectiveCharacterReferences(draft.params.characterReferences.slots, activeModelInfo, false).length
                    : 0;
                return `当前参数预计消耗 ${cost} Anlas${effectiveRefCount ? `\n其中精准参考：${effectiveRefCount} × ${(naiRuntimeConfig || DEFAULT_NAI_RUNTIME).billing.characterReferenceCost} = ${effectiveRefCount * (naiRuntimeConfig || DEFAULT_NAI_RUNTIME).billing.characterReferenceCost} Anlas` : ''}${cost > anlasBudget.remaining ? `\n\n⚠ 剩余预算 ${anlasBudget.remaining} 点不足以覆盖本次消耗。` : ''}。`;
            })(),
            confirmLabel: `消耗 ${cost} 点并生成`,
        })) return false;
        try {
            return (await submitTextToImageJob(draft, count, cost, lane, {
                placement,
                keyOverride: manualKey || (poolCheck.pooled ? submitKey : undefined),
                isolatedKey: Boolean(manualKey || (poolCheck.pooled && submitKey !== apiKey)),
            })).success;
        } catch (error) {
            const message = error instanceof Error ? error.message : '图片生成失败';
            if (mountedRef.current) { setErrorMsg(message); notify(message, 'error'); }
            return false;
        }
    };

    const currentSampleSource = () => ({ params, negativePrompt: getEditableGlobalNegative(negativePrompt, params._promptSections) });
    const promptSample: PromptSampleBridge = {
        current: currentSampleSource,
        models: getSelectableNaiModels(naiRuntimeConfig || DEFAULT_NAI_RUNTIME),
        generate: style => handleGenerate(undefined, buildPromptSampleDraft(style, getPromptSampleSettings(), currentSampleSource())),
    };

    const imageEditCostLabel = (operation: ImageEditOperation, focused: boolean, context?: { width: number; height: number; focusedRect?: { x: number; y: number; width: number; height: number } | null; minimumContextArea?: number }) => {
        const focusedReady = operation === 'inpaint' && focused && Boolean(context?.focusedRect && context.focusedRect.width >= 2 && context.focusedRect.height >= 2);
        if (operation === 'inpaint' && focused && !focusedReady) return '';
        const costParams = activeEditDraft?.params || params;
        if (perUseChannel) return formatGenerationCostLabel(0, costParams.model, true);
        if (costStatusLabel) return costStatusLabel;
        // strength=0 是合法值（完全保留原图、几乎不重绘）；不能用 || 回退到默认 0.7
        const editStrength = activeEditDraft?.strength !== undefined ? activeEditDraft.strength : (operation === 'image-to-image' ? 0.7 : 1);
        const cost = estimateImageEditCost(costParams, operation, editStrength, focusedReady, opusSubscriptionActive ? novelaiSubscription?.tier : 0, opusUsageExhausted, context);
        return formatGenerationCostLabel(cost * effectiveGenerationCount, costParams.model, false);
    };

    const handleImageEditGenerate = async (request: ImageEditRequest, options?: { params?: NAIParams; onApproved?: () => Promise<void>; agent?: boolean; count?: number; placement?: GenerationPlacement }): Promise<PromptAgentGenerationResult> => {
        setErrorMsg(null);
        const lane = trajectory.capture(request.operation);
        const count = validateGenerationCount(options?.agent ? options.count : effectiveGenerationCount);
        // 未提交的任务同样回完整回执：请求数与已保存数为 0，历史 ID 为空。
        const stop = (message: string, code: string, outcome: 'blocked' | 'failed' | 'cancelled' = 'blocked'): PromptAgentGenerationResult => {
            if (options?.agent) throw agentOperationError(message, code, outcome);
            return { ...agentGenerationFailure(agentOperationError(message, code, outcome)), requestedCount: count, completedCount: 0, historyIds: [] };
        };
        if (!continuousGenerationEnabledRef.current && (count > 1 || options?.placement)) {
            return stop('连续生成与排队已关闭，请在设置中开启后再请求多张或排队', 'continuous_generation_disabled');
        }
        if (!options?.placement && (generationSeriesRef.current || generationInFlightRef.current || isGenerating)) return stop('此 Key 正在生成，请等待当前任务完成', 'generation_busy');
        const permissionMode = options?.agent ? (await promptAgentService.getConfig()).permissionMode : undefined;
        if (permissionMode === 'read_only') return stop('当前为只读权限，不能生成图片', 'agent_read_only');
        const fullAccess = permissionMode === 'full';
        const editParamsSource = options?.params || request.params || activeEditDraft?.params || params;
        let preparedEdit: PreparedImageEdit;
        const manualKey = selectedKeyEntry?.key || '';
        let submitKey = manualKey || apiKey;
        let freshSubscription = latestGenerationStateRef.current.subscription.info;
        let poolCheck: Awaited<ReturnType<typeof prepareGenerationWithPool>> = { pooled: false };
        if (!options?.placement) setPreparingStage('preparing_references');
        try {
            try {
                const preserveTransparency = request.operation === 'image-to-image'
                    && editParamsSource.transparent === true
                    && getRuntimeNaiModelInfo(editParamsSource.model, naiRuntimeConfig || DEFAULT_NAI_RUNTIME).supportsTransparentBackground;
                preparedEdit = await prepareImageEdit({
                    operation: request.operation, image: request.image, mask: request.mask,
                    focused: Boolean(request.focused && request.operation === 'inpaint'),
                    focusedRect: request.focusedRect, minimumContextArea: request.minimumContextArea,
                    preserveTransparency,
                });
            } catch {
                const message = '无法准备图片编辑底图或蒙版';
                setErrorMsg(message);
                notify(message, 'error');
                return stop(message, 'invalid_base_image');
            }
            if (!options?.placement) setPreparingStage('preparing');
            if (!manualKey) {
                poolCheck = await prepareGenerationWithPool({
                    model: editParamsSource.model,
                    estimatedCostWithOpus: estimateImageEditCost(editParamsSource, request.operation, request.strength, Boolean(request.focused), 3, false, {
                        width: preparedEdit.sourceWidth,
                        height: preparedEdit.sourceHeight,
                        focusedRect: request.focusedRect,
                        minimumContextArea: request.minimumContextArea,
                    }),
                    preserveActiveKey: Boolean(options?.placement),
                    busyKeys: getActiveGenerationKeys(),
                    onStage: stage => { if (!options?.placement) setPreparingStage(stage); },
                });
            }
        } finally {
            if (!options?.placement) setPreparingStage(null);
        }
        const { sourceWidth, sourceHeight } = preparedEdit;
        if (poolCheck.pooled) {
            if (!poolCheck.ok) {
                setErrorMsg(poolCheck.message);
                notify(poolCheck.message, 'error');
                return stop(poolCheck.message, poolCheck.code);
            }
            submitKey = poolCheck.key;
            freshSubscription = poolCheck.info;
        } else {
            void refreshUsageIfStale();
        }
        if (!submitKey) {
            const message = '请先在“全局设置”中配置 NovelAI API Key';
            setErrorMsg(message);
            notify(message, 'error');
            return stop(message, 'missing_key');
        }
        const effectivePerUse = perUseChannel && !poolCheck.pooled;
        const editCost = effectivePerUse ? 0 : estimateImageEditCost(editParamsSource, request.operation, request.strength, Boolean(request.focused), isActiveOpusSubscription(freshSubscription) ? freshSubscription!.tier : 0, freshSubscription?.usage?.isNegative ?? true, {
            width: sourceWidth,
            height: sourceHeight,
            focusedRect: request.focusedRect,
            minimumContextArea: request.minimumContextArea,
        });
        const totalCost = editCost * count;
        // 标准权限只确认一次，完全访问沿用授权；提交后由后端费用状态机继续裁决。
        if (!effectivePerUse && !fullAccess && (count > 1 || options?.placement)) {
            if (!await confirmAction({ rememberKey: 'generation.edit-series', rememberScope: confirmationCostScope(submitKey, editCost, count, anlasBudget.remaining, [request.operation, options?.placement]),
                title: options?.placement ? options.placement === 'next' ? '排到下一位' : '加入生成队列' : '确认连续生成',
                message: [
                    editCost > 0
                        ? t('连续生成 {0} 张，预计共 {1} Anlas（{2}/张）。', [count, totalCost, editCost])
                        : t('连续生成 {0} 张（免费额度，转付费自动停止）。', [count]),
                    ...(totalCost > anlasBudget.remaining ? [t('⚠ 剩余预算 {0} 点不足以覆盖整轮消耗。', [anlasBudget.remaining])] : []),
                ].join('\n\n'),
                confirmLabel: editCost > 0 ? `消耗约 ${totalCost} 点，生成 ${count} 张` : `生成 ${count} 张`,
                ...(totalCost > anlasBudget.remaining ? { tone: 'danger' as const } : {}),
            })) return stop('用户取消了生图请求', 'user_cancelled', 'cancelled');
        } else if (!effectivePerUse && !fullAccess && editCost > 0 && anlasBudget.remaining <= 0) {
            if (!await confirmAction({ rememberKey: 'generation.edit-budget', rememberScope: confirmationCostScope(submitKey, editCost, 1, anlasBudget.remaining, request.operation), title: 'Anlas 预算已用尽', message: `本次图片编辑预计消耗 ${editCost} Anlas，继续将透支本地预算线。`, confirmLabel: `仍要消耗 ${editCost} 点`, tone: 'danger' })) return stop('用户取消了生图请求', 'user_cancelled', 'cancelled');
        } else if (!effectivePerUse && !fullAccess && editCost > 0 && !await confirmAction({ rememberKey: 'generation.edit', rememberScope: confirmationCostScope(submitKey, editCost, 1, anlasBudget.remaining, request.operation), title: '确认图片编辑', message: [t('本次预计消耗 {0} Anlas。', [editCost]), ...(editCost > anlasBudget.remaining ? [t('⚠ 剩余预算 {0} 点不足以覆盖本次消耗。', [anlasBudget.remaining])] : [])].join('\n\n'), confirmLabel: `消耗 ${editCost} 点并生成` })) return stop('用户取消了生图请求', 'user_cancelled', 'cancelled');
        generationInFlightRef.current = true;
        if (mountedRef.current) {
            setIsGenerating(true);
        }
        try {
            const editParams: NAIParams = {
                ...editParamsSource,
                _promptSections: undefined,
                width: sourceWidth,
                height: sourceHeight,
                seed: forceEmptySeed ? undefined : editParamsSource.seed,
            };
            const streamSupported = getRuntimeNaiModelInfo(applyNaiModelSettings(editParams, naiRuntimeConfig || DEFAULT_NAI_RUNTIME).model, naiRuntimeConfig || DEFAULT_NAI_RUNTIME).supportsStreamedResponses;
            // 只提交一次：回贴原料与整图历史参数都在这里固定，随机种子由后端每张抽取。
            const maskSave = flushMaskSave(request.operation).catch(error => console.warn('生成前保存编辑蒙版失败:', error));
            const job = await buildGenerationJobDescriptor({
                operation: request.operation, prompt: request.prompt, negative: request.negativePrompt, params: editParams,
                stream: generationStreamPreview && streamSupported, forceEmptySeed, apiKey: submitKey, estimatedCost: editCost, approvedCost: editCost,
                history: {
                    sourceChainId, sourceChainName: chainName, sourceChainType: isPlayground ? 'playground' : chain.type,
                    edit: {
                        operation: request.operation,
                        parentHistoryId: request.parentHistoryId,
                        baseImageSource: request.baseImageSource || (request.parentHistoryId ? 'history' : 'generated'),
                        strength: request.strength, noise: request.noise, colorCorrect: request.colorCorrect, focused: request.focused,
                        minimumContextArea: request.minimumContextArea, focusedArea: request.focusedRect,
                        contextArea: request.minimumContextArea, canvasExpansion: request.expansion, promptSource: request.promptSource,
                    },
                },
                edit: {
                    image: request.image, mask: request.mask, strength: request.strength, noise: request.noise,
                    colorCorrect: request.colorCorrect,
                    focused: request.focused, focusedRect: request.focusedRect,
                    minimumContextArea: request.minimumContextArea, expansion: request.expansion,
                },
            }, preparedEdit).finally(() => maskSave);
            const result = await runBackgroundJob(job, count, lane, {
                agent: options?.agent, autoApproveCost: fullAccess, placement: options?.placement, onApproved: options?.onApproved,
                onCompleted: persistEditResultAsset,
                keyOverride: manualKey || (poolCheck.pooled ? submitKey : undefined),
                isolatedKey: Boolean(manualKey || (poolCheck.pooled && submitKey !== apiKey)),
            });
            if (result.success && !options?.agent) notify('图片编辑完成，结果已保存为新的历史图片', 'success');
            return result;
        } catch (editError) {
            const message = editError instanceof Error ? editError.message : '图片编辑失败';
            if (mountedRef.current) { setErrorMsg(message); notify(message, 'error'); }
            const failure = agentGenerationFailure(editError);
            return stop(message, failure.code || 'generation_failed', failure.outcome === 'cancelled' ? 'cancelled' : failure.outcome === 'blocked' ? 'blocked' : 'failed');
        } finally {
            generationInFlightRef.current = false;
            if (mountedRef.current) setIsGenerating(false);
        }
    };

    /** 读取图片原始像素尺寸（用于导演工具与 Enhance 弹窗，避免依赖历史字段缺省）。 */
    const probeImageDimensions = async (imageUrl: string, fallbackWidth: number, fallbackHeight: number): Promise<{ width: number; height: number }> => {
        try {
            const response = await fetch(imageUrl);
            if (!response.ok) return { width: fallbackWidth, height: fallbackHeight };
            const blob = await response.blob();
            if (typeof createImageBitmap === 'function') {
                const bitmap = await createImageBitmap(blob);
                const size = { width: bitmap.width || fallbackWidth, height: bitmap.height || fallbackHeight };
                bitmap.close();
                return size;
            }
        } catch { /* 读取失败时退回参数尺寸 */ }
        return { width: fallbackWidth, height: fallbackHeight };
    };

    /** 单独清空当前编辑模式的底图，保留用户的提示词、角色、参考与参数。 */
    const handleClearEditBaseImage = async (operation: ImageEditOperation) => {
        cancelPendingMaskSave();
        editBaseResolveRevisionRef.current += 1;
        const currentDraft = workspaceSession.edits[operation];
        await Promise.all([
            deleteLabWorkspaceAsset(getLabWorkspaceAssetId(workspaceKey, operation, 'base')).catch(() => undefined),
            deleteLabWorkspaceAsset(getLabWorkspaceAssetId(workspaceKey, operation, 'mask')).catch(() => undefined),
            currentDraft?.resultImageRef ? deleteLabWorkspaceAsset(currentDraft.resultImageRef).catch(() => undefined) : Promise.resolve(),
        ]);
        if (!mountedRef.current) return;
        trajectory.choose(operation);
        updateEditDraft(operation, {
            baseImageRef: undefined,
            baseImageSource: undefined,
            parentHistoryId: undefined,
            maskRef: undefined,
            maskData: undefined,
            focusedRect: undefined,
            expansion: { top: 0, right: 0, bottom: 0, left: 0 },
            appliedExpansion: undefined,
            resultImageRef: undefined,
        });
        if (activeEditOperationRef.current === operation) {
            setImageEditBaseImage(null);
            setImageEditMaskData(undefined);
            setImageEditPreviewImage(null);
            setImageEditBaseVersion(previous => previous + 1);
            setImageEditBaseLoading(false);
        }
    };

    /** 将图生图当前底图（含画板涂鸦）一键发往局部重绘，同时按板块锁继承非空词参。 */
    const handleSendImg2ImgToInpaint = async (imageDataUrl: string) => {
        if (!imageDataUrl || modeSwitchLocked) return;
        try {
            cancelPendingMaskSave();
            const changeRevision = ++editBaseResolveRevisionRef.current;
            const ref = await dataUrlToWorkspaceAsset(imageDataUrl, getLabWorkspaceAssetId(workspaceKey, 'inpaint', 'base'));
            if (changeRevision !== editBaseResolveRevisionRef.current || !mountedRef.current) return;
            await deleteLabWorkspaceAsset(getLabWorkspaceAssetId(workspaceKey, 'inpaint', 'mask')).catch(() => undefined);
            const sourceDraft = workspaceSession.edits['image-to-image'];
            const targetDraft = workspaceSession.edits.inpaint;
            const previousResultRef = targetDraft?.resultImageRef;
            const rawInherited: Partial<LabImageEditDraft> = {};
            if (sourceDraft?.prompt?.trim()) {
                rawInherited.prompt = sourceDraft.prompt;
                rawInherited.promptSource = sourceDraft.promptSource;
            }
            if (sourceDraft?.negativePrompt?.trim()) rawInherited.negativePrompt = sourceDraft.negativePrompt;
            if (sourceDraft?.params) rawInherited.params = { ...targetDraft.params, ...sourceDraft.params };
            const merged = Object.keys(rawInherited).length > 0
                ? mergeImageEditDraftWithLocks(targetDraft, rawInherited, targetDraft.locks, {
                    maxCharacters: getRuntimeNaiModelInfo(
                        (targetDraft.locks?.params ? targetDraft.params.model : (rawInherited.params?.model ?? targetDraft.params.model)),
                        naiRuntimeConfig || DEFAULT_NAI_RUNTIME,
                    ).maxCharacters,
                })
                : null;
            updateWorkspace(previous => ({
                ...previous,
                activeMode: 'inpaint',
                edits: {
                    ...previous.edits,
                    inpaint: {
                        ...previous.edits.inpaint,
                        baseImageRef: ref,
                        baseImageSource: sourceDraft?.baseImageSource || 'canvas',
                        parentHistoryId: undefined,
                        maskRef: undefined,
                        focusedRect: undefined,
                        resultImageRef: undefined,
                        ...(merged ? {
                            ...(rawInherited.prompt !== undefined ? { prompt: merged.next.prompt, promptSource: merged.next.promptSource } : {}),
                            ...(rawInherited.negativePrompt !== undefined ? { negativePrompt: merged.next.negativePrompt } : {}),
                            ...(rawInherited.params !== undefined ? { params: merged.next.params } : {}),
                        } : {}),
                    },
                },
            }));
            if (previousResultRef) void deleteLabWorkspaceAsset(previousResultRef).catch(() => undefined);
            trajectory.choose('inpaint');
            setImageEditBaseImage(imageDataUrl);
            setImageEditBaseVersion(previous => previous + 1);
            setImageEditMaskData(undefined);
            setImageEditPreviewImage(null);
            setImageEditBaseLoading(false);
            notify(t('已发往局部重绘'), 'success');
        } catch (err) {
            notify(err instanceof Error ? err.message : t('发往局部重绘失败'), 'error');
        }
    };

    /** 按用户主动点击把底图自带的原图词参合并进图生图草稿（严格遵循各板块锁）。 */
    const handleApplyImg2ImgBaseMeta = (meta: { prompt?: string; negativePrompt?: string; params?: Partial<NAIParams> }) => {
        const current = workspaceSession.edits['image-to-image'];
        if (!current) return;
        const rawInherited: Partial<LabImageEditDraft> = {};
        if (meta.prompt !== undefined) {
            rawInherited.prompt = meta.prompt;
            rawInherited.promptSource = 'history';
        }
        if (meta.negativePrompt !== undefined) rawInherited.negativePrompt = meta.negativePrompt;
        if (meta.params) rawInherited.params = { ...current.params, ...meta.params };
        if (!Object.keys(rawInherited).length) {
            notify(t('当前底图没有可导入的词参'), 'error');
            return;
        }
        const merged = mergeImageEditDraftWithLocks(current, rawInherited, current.locks, {
            maxCharacters: getRuntimeNaiModelInfo(
                (current.locks?.params ? current.params.model : (rawInherited.params?.model ?? current.params.model)),
                naiRuntimeConfig || DEFAULT_NAI_RUNTIME,
            ).maxCharacters,
        });
        updateEditDraft('image-to-image', {
            ...(rawInherited.prompt !== undefined ? { prompt: merged.next.prompt, promptSource: merged.next.promptSource } : {}),
            ...(rawInherited.negativePrompt !== undefined ? { negativePrompt: merged.next.negativePrompt } : {}),
            ...(rawInherited.params !== undefined ? { params: merged.next.params } : {}),
        });
        notify(`${t('已读入原图词参')}${formatLockedNoticeSuffix(merged.preserved)}`, 'success');
    };

    /** 将任意预览图或导演工具结果一键送入图生图作为底图，严守「不覆盖图生图词参」原则。 */
    const handleSendImageToImg2Img = async (imageUrl: string, parentHistoryId?: string, source: ImageEditBaseImageSource = parentHistoryId ? 'history' : 'generated') => {
        if (!imageUrl || modeSwitchLocked) return;
        try {
            const cover = source === 'generated' && !parentHistoryId && imageUrl === chain.previewImage ? await styleCover?.load() : undefined;
            const base = editSource(source, parentHistoryId ?? cover?.id, cover);
            let dataUrl = imageUrl;
            if (!imageUrl.startsWith('data:')) {
                const response = await fetch(imageUrl);
                if (!response.ok) throw new Error(`读取图片失败（${response.status}）`);
                dataUrl = await blobToDataUrl(await response.blob());
            }
            cancelPendingMaskSave();
            const changeRevision = ++editBaseResolveRevisionRef.current;
            const ref = await dataUrlToWorkspaceAsset(dataUrl, getLabWorkspaceAssetId(workspaceKey, 'image-to-image', 'base'));
            if (changeRevision !== editBaseResolveRevisionRef.current || !mountedRef.current) return;
            await deleteLabWorkspaceAsset(getLabWorkspaceAssetId(workspaceKey, 'image-to-image', 'mask')).catch(() => undefined);
            const previousResultRef = workspaceSession.edits['image-to-image']?.resultImageRef;
            updateWorkspace(previous => ({
                ...previous,
                activeMode: 'image-to-image',
                edits: {
                    ...previous.edits,
                    'image-to-image': {
                        ...previous.edits['image-to-image'],
                        baseImageRef: ref,
                        baseImageSource: source,
                        parentHistoryId: base.parentHistoryId,
                        maskRef: undefined,
                        focusedRect: undefined,
                        resultImageRef: undefined,
                    },
                },
            }));
            if (previousResultRef) {
                void deleteLabWorkspaceAsset(previousResultRef).catch(() => undefined);
            }
            trajectory.choose('image-to-image', base.origin);
            setImageEditBaseImage(dataUrl);
            setImageEditBaseVersion(previous => previous + 1);
            setImageEditMaskData(undefined);
            setImageEditPreviewImage(null);
            setImageEditBaseLoading(false);
            setLightboxImg(null);
            notify(t('已设为图生图底图'), 'success');
        } catch (err) {
            notify(err instanceof Error ? err.message : t('设为图生图底图失败'), 'error');
        }
    };

    const handleOpenDirectorTools = (imageUrl: string, fallbackWidth?: number, fallbackHeight?: number) => {
        if (!imageUrl) return;
        const w = fallbackWidth || activeEditDraft?.params.width || params.width || 832;
        const h = fallbackHeight || activeEditDraft?.params.height || params.height || 1216;
        setLightboxImg(null);
        setDirectorModal({ imageUrl, width: w, height: h });
        void probeImageDimensions(imageUrl, w, h).then(size => {
            setDirectorModal(prev => (prev && prev.imageUrl === imageUrl ? { ...prev, ...size } : prev));
        });
    };

    const handleOpenEnhance = (imageUrl: string, item?: LocalGenItem | null) => {
        if (!imageUrl) return;
        const sourceParams = normalizeParams(item?.params || activeEditDraft?.params || params);
        const sourcePrompt = item?.prompt ?? (activeEditDraft ? activeEditDraft.prompt : finalPrompt);
        const sourceNegative = item?.negativePrompt ?? (activeEditDraft ? activeEditDraft.negativePrompt : negativePrompt);
        const w = sourceParams.width || 832;
        const h = sourceParams.height || 1216;
        setLightboxImg(null);
        setEnhanceModal({
            imageUrl,
            width: w,
            height: h,
            parentHistoryId: item?.id,
            prompt: sourcePrompt,
            negativePrompt: sourceNegative,
            params: sourceParams,
        });
        void probeImageDimensions(imageUrl, w, h).then(size => {
            setEnhanceModal(prev => (prev && prev.imageUrl === imageUrl ? { ...prev, ...size } : prev));
        });
    };

    const handleSubmitEnhance = async (config: EnhanceSubmitConfig) => {
        const target = enhanceModal;
        if (!target) return;
        const preserveTransparency = target.params.transparent === true
            && getRuntimeNaiModelInfo(target.params.model, naiRuntimeConfig || DEFAULT_NAI_RUNTIME).supportsTransparentBackground;
        const scaled = await scaleImageDataUrlForEnhance(target.imageUrl, config.width, config.height, preserveTransparency);
        const nextParams: NAIParams = { ...target.params, width: scaled.width, height: scaled.height };
        setEnhanceModal(null);
        await handleImageEditGenerate({
            operation: 'image-to-image',
            image: scaled.dataUrl,
            canvasWidth: scaled.width,
            canvasHeight: scaled.height,
            params: nextParams,
            parentHistoryId: target.parentHistoryId,
            baseImageSource: target.parentHistoryId ? 'history' : 'generated',
            strength: config.strength,
            noise: config.noise,
            colorCorrect: config.colorCorrect,
            prompt: target.prompt,
            negativePrompt: target.negativePrompt,
            promptSource: 'history',
        }, { params: nextParams });
    };

    /** 后台任务保存编辑结果后，把它作为当前模式的结果资产留出预览入口。 */
    const persistEditResultAsset = async (item: LocalGenItem) => {
        const operation = item.edit?.operation;
        if (!operation) return;
        try {
            const response = await fetch(item.imageUrl);
            if (!response.ok) throw new Error(`读取图片编辑结果失败（${response.status}）`);
            const blob = await response.blob();
            lastGeneratedBlobRef.current = blob;
            const resultRef = await saveLabWorkspaceAsset(blob, getLabWorkspaceAssetId(workspaceKey, operation, 'result'));
            updateWorkspace(previous => ({
                ...previous,
                edits: { ...previous.edits, [operation]: { ...previous.edits[operation], resultImageRef: resultRef } },
            }));
        } catch (error) {
            console.warn('保存图片编辑结果资产失败:', error);
        }
    };

    const agentCanvasFingerprint = useMemo(() => agentDraftFingerprint({ base: imageEditBaseImage, mask: imageEditMaskData, draft: activeEditDraft && { ...activeEditDraft, params: undefined, prompt: undefined, negativePrompt: undefined } }), [imageEditBaseImage, imageEditMaskData, activeEditDraft]);
    const currentAgentDraft = (raw = false): PromptAgentDraft => {
        const content: PromptAgentDraft = activeEditDraft ? {
            editContext: {
                baseImageAvailable: Boolean(imageEditBaseImage),
                maskAvailable: Boolean(imageEditMaskData),
                strength: activeEditDraft.strength,
                noise: activeEditDraft.noise,
                focused: activeEditDraft.focused,
                colorCorrect: activeEditDraft.colorCorrect,
                minimumContextArea: activeEditDraft.minimumContextArea,
                imageToImageSizeMode: activeEditDraft.imageToImageSizeMode,
                outpaintRatioId: activeEditDraft.outpaintRatioId,
                promptSource: activeEditDraft.promptSource,
                baseImageSource: activeEditDraft.baseImageSource,
                parentHistoryId: activeEditDraft.parentHistoryId,
            },
            sectionLocks: activeModeLocks,
            forceFreeResolution,
            forceEmptySeed,
            basePrompt: activeEditDraft.prompt,
            subjectPrompt: '',
            negativePrompt: activeEditDraft.negativePrompt,
            modules: [],
            params: activeEditDraft.params,
        } : {
            sectionLocks: activeModeLocks,
            forceFreeResolution,
            forceEmptySeed,
            basePrompt,
            subjectPrompt,
            negativePrompt,
            modules: modules.map(module => ({ ...module, isActive: activeModules[module.id] ?? module.isActive })),
            params,
        };
        const visible = normalizeAgentLabDraft(content);
        const exposeSections = raw || (sectionedPrompt && activeGenerationMode === 'text-to-image');
        return { ...(exposeSections ? content : visible), target: { chainId: chain.id, name: chain.name, mode: activeGenerationMode, fingerprint: agentDraftFingerprint({ content: visible, canvas: activeEditDraft ? agentCanvasFingerprint : null }) } };
    };
    agentTargetRef.current = currentAgentDraft().target;
    const readAgentDraftRef = useRef(currentAgentDraft);
    readAgentDraftRef.current = currentAgentDraft;
    const prepareAgentDraft = (proposed: PromptAgentDraft, restore = false) => {
        if (restore) return proposed;
        const draft = restoreUnchangedAgentLabFields(currentAgentDraft(true), proposed);
        if (draft.target?.mode && draft.target.mode !== 'text-to-image') {
            const prompt = compilePrompt(draft, draft.subjectPrompt);
            return { ...draft, basePrompt: prompt, subjectPrompt: '', modules: [] };
        }
        return draft;
    };
    const applyAgentDraft = (draft: PromptAgentDraft) => {
        if (draft.target?.mode && draft.target.mode !== 'text-to-image') {
            const edit = draft.editContext;
            updateEditDraft(draft.target.mode, {
                prompt: draft.basePrompt,
                negativePrompt: draft.negativePrompt,
                params: draft.params,
                promptSource: 'custom',
                ...(typeof edit?.strength === 'number' ? { strength: edit.strength } : {}),
                ...(typeof edit?.noise === 'number' ? { noise: edit.noise } : {}),
                ...(typeof edit?.colorCorrect === 'boolean' ? { colorCorrect: edit.colorCorrect } : {}),
                ...(typeof edit?.focused === 'boolean' ? { focused: edit.focused } : {}),
                ...(typeof edit?.minimumContextArea === 'number' ? { minimumContextArea: edit.minimumContextArea } : {}),
                ...(edit?.imageToImageSizeMode ? { imageToImageSizeMode: edit.imageToImageSizeMode } : {}),
                ...(typeof edit?.outpaintRatioId === 'string' ? { outpaintRatioId: edit.outpaintRatioId } : {}),
            });
            return draft;
        }
        setBasePrompt(draft.basePrompt);
        setSubjectPrompt(draft.subjectPrompt);
        setNegativePrompt(draft.negativePrompt);
        setModules(draft.modules);
        setActiveModules(Object.fromEntries(draft.modules.map(module => [module.id, module.isActive])));
        setParams(draft.params);
        if (!isPlayground) markChange();
        return draft;
    };
    const applyGuardedAgentDraft = (proposed: PromptAgentDraft, onApplied?: AgentPromptApplied, beforeApply?: AgentPromptBeforeApply, restore = false) => {
        const before = currentAgentDraft(true), after = prepareAgentDraft(proposed, restore);
        const commit = (saved?: void | AgentPromptCheckpoint) => {
            if (!agentEditorMountedRef.current || JSON.stringify(readAgentDraftRef.current(true)) !== JSON.stringify(before)) throw new Error(t('保存旧稿期间内容已变化，未覆盖当前内容'));
            const applied = applyAgentDraft(after);
            if (saved) onApplied?.(before, applied, { beforeVersionId: saved.versionId, selectedAfter: proposed });
            else onApplied?.(before, applied);
            if (saved && saved.finish) return saved.finish(applied).catch(() => { notify(t('修改已应用，但版本记录保存失败，请勿重复应用'), 'error'); });
        };
        if (!beforeApply || JSON.stringify(pickPromptVersionContent(before)) === JSON.stringify(pickPromptVersionContent(after))) { commit(); return; }
        return beforeApply(before, after).then(commit);
    };
    useAgentCommand({ name: 'get_prompt_version_state', label: '读取真实提示词原稿', description: '读取当前作品及模式的原始提示词与来源字段，不把模型投影当成原件。', parameters: { type: 'object', properties: {} }, readOnly: true, scope: () => agentPromptScopeRef.current, execute: () => { const raw = currentAgentDraft(true); return { draft: { ...pickPromptVersionContent(raw), target: raw.target } }; } });
    useAgentCommand({ name: 'restore_prompt_version', label: '恢复提示词版本', description: '核对当前原稿，先保存当前版本，再恢复指定提示词版本，保留无关参数和底图。', parameters: { type: 'object', required: ['content', 'expectedContent', 'versionId'], properties: { content: { type: 'object' }, expectedContent: { type: 'object' }, versionId: { type: 'string' } } }, scope: () => agentPromptScopeRef.current, execute: async (args, signal) => {
        if (typeof args.agentSessionId !== 'string' || !args.agentSessionId || typeof args.versionId !== 'string') throw new Error(t('缺少版本所属对话'));
        const before = currentAgentDraft(true);
        const expected = args.expectedContent as PromptAgentDraft | undefined;
        if (!before.target || !expected?.target || before.target.chainId !== expected.target.chainId || before.target.mode !== expected.target.mode) throw new Error(t('当前提示词或目标已变化，未恢复旧版本'));
        const restored = restorePromptVersion(before, args.content, args.expectedContent);
        if (!restored.ok) throw new Error(t('当前提示词或目标已变化，未恢复旧版本'));
        const saved = await promptAgentService.savePromptVersion(args.agentSessionId, { draft: before, afterDraft: restored.draft, source: 'page', reason: 'before_restore' });
        signal?.throwIfAborted();
        if (!agentEditorMountedRef.current || JSON.stringify(readAgentDraftRef.current(true)) !== JSON.stringify(before)) throw new Error(t('保存旧稿期间内容已变化，未覆盖当前内容'));
        applyAgentDraft(restored.draft);
        const applied = { ...pickPromptVersionContent(restored.draft), target: restored.draft.target };
        try { await promptAgentService.finishPromptVersion(args.agentSessionId, saved.versionId, restored.draft); }
        catch { return { restored: true, versionId: args.versionId, draft: applied, versionRecordSaved: false, warning: t('修改已应用，但版本记录保存失败，请勿重复应用') }; }
        return { restored: true, versionId: args.versionId, draft: applied };
    } });
    useAgentCommand({
        name: 'configure_lab_controls',
        label: '控制实验室模式与选项',
        description: '切换实验室 4 模式、更新板块锁、开关强制免费或强制空种子、从历史/收藏/最新预览/新建空白画布载入底图，或操作多实验室标签页。',
        parameters: { type: 'object', properties: {} },
        scope: () => agentPromptScopeRef.current,
        execute: async args => {
            const summary: Record<string, unknown> = { ok: true };
            if (typeof args.generationMode === 'string' && ['text-to-image', 'image-to-image', 'inpaint', 'outpaint'].includes(args.generationMode)) {
                await selectGenerationMode(args.generationMode as GenerationMode);
                summary.generationMode = args.generationMode;
            }
            if (args.sectionLocks && typeof args.sectionLocks === 'object') {
                const patch = args.sectionLocks as Partial<LabSectionLocks>;
                const targetMode: GenerationMode = (typeof args.generationMode === 'string' && ['text-to-image', 'image-to-image', 'inpaint', 'outpaint'].includes(args.generationMode))
                    ? (args.generationMode as GenerationMode)
                    : activeGenerationMode;
                updateWorkspace(previous => {
                    if (targetMode === 'text-to-image') {
                        const next = normalizeLabSectionLocks({ ...normalizeLabSectionLocks(previous.textToImage.locks), ...patch });
                        return { ...previous, textToImage: { ...previous.textToImage, locks: Object.keys(next).length ? next : undefined } };
                    }
                    const draftItem = previous.edits[targetMode];
                    const next = normalizeLabSectionLocks({ ...normalizeLabSectionLocks(draftItem.locks), ...patch });
                    return { ...previous, edits: { ...previous.edits, [targetMode]: { ...draftItem, locks: Object.keys(next).length ? next : undefined } } };
                });
                summary.sectionLocks = patch;
            }
            if (typeof args.forceFreeResolution === 'boolean') {
                onForceFreeResolutionChange?.(args.forceFreeResolution);
                summary.forceFreeResolution = args.forceFreeResolution;
            }
            if (typeof args.forceEmptySeed === 'boolean') {
                onForceEmptySeedChange?.(args.forceEmptySeed);
                summary.forceEmptySeed = args.forceEmptySeed;
            }
            if (args.baseImage && typeof args.baseImage === 'object') {
                const req = args.baseImage as { source?: string; id?: string; width?: number; height?: number };
                if (req.source === 'history' && req.id) {
                    await handleSendImageToImg2Img(`/api/local-history/${encodeURIComponent(req.id)}/image`, req.id, 'history');
                    summary.baseImage = { source: 'history', id: req.id };
                } else if (req.source === 'inspiration' && req.id) {
                    await handleSendImageToImg2Img(`/api/inspirations/${encodeURIComponent(req.id)}/image`, undefined, 'inspiration');
                    summary.baseImage = { source: 'inspiration', id: req.id };
                } else if (req.source === 'latest_result') {
                    const url = displayedPreviewImage || chain.previewImage;
                    if (!url) throw new Error('当前实验室没有可用预览图');
                    await handleSendImageToImg2Img(url, selectedPreviewItem?.id, selectedPreviewItem ? 'history' : 'generated');
                    summary.baseImage = { source: 'latest_result' };
                } else if (req.source === 'blank') {
                    const width = Math.max(64, Math.min(2048, Math.round((Number(req.width) || params.width || 832) / 64) * 64));
                    const height = Math.max(64, Math.min(2048, Math.round((Number(req.height) || params.height || 1216) / 64) * 64));
                    const canvas = document.createElement('canvas');
                    canvas.width = width;
                    canvas.height = height;
                    const ctx = canvas.getContext('2d');
                    if (ctx) { ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, width, height); }
                    await handleSendImageToImg2Img(canvas.toDataURL('image/png'), undefined, 'canvas');
                    summary.baseImage = { source: 'blank', width, height };
                }
            }
            if (args.labTab && typeof args.labTab === 'object') {
                const tabReq = args.labTab as Record<string, unknown>;
                const tabRes = await new Promise<unknown>(resolve => {
                    let settled = false;
                    const done = (value: unknown) => { if (!settled) { settled = true; resolve(value); } };
                    window.dispatchEvent(new CustomEvent('nai-agent-lab-tab', { detail: { ...tabReq, resolve: done } }));
                    window.setTimeout(() => done({ handled: false }), 1500);
                });
                summary.labTab = tabRes;
            }
            return summary;
        },
    });
    useEffect(() => {
        const onApplyBaseImage = (event: Event) => {
            const detail = (event as CustomEvent<{ imageUrl?: string; parentHistoryId?: string; source?: ImageEditBaseImageSource }>).detail;
            if (detail?.imageUrl) void handleSendImageToImg2Img(detail.imageUrl, detail.parentHistoryId, detail.source || 'director');
        };
        const onRunEnhance = (event: Event) => {
            const detail = (event as CustomEvent<{ imageUrl?: string; resolve?: (v: unknown) => void }>).detail;
            const targetUrl = detail?.imageUrl || displayedPreviewImage || imageEditBaseImage || chain.previewImage;
            if (!targetUrl) { detail?.resolve?.({ ok: false, error: '当前实验室没有可增强的图片' }); return; }
            handleOpenEnhance(targetUrl, selectedPreviewItem);
            detail?.resolve?.({ ok: true, openedEnhanceModal: true });
        };
        window.addEventListener('nai-lab-apply-base-image', onApplyBaseImage);
        window.addEventListener('nai-lab-run-enhance', onRunEnhance);
        return () => {
            window.removeEventListener('nai-lab-apply-base-image', onApplyBaseImage);
            window.removeEventListener('nai-lab-run-enhance', onRunEnhance);
        };
    });

    const requestAgentGeneration = async (draft: PromptAgentDraft, reason?: string, onApproved?: () => Promise<void>, count = 1, placement?: GenerationPlacement): Promise<PromptAgentGenerationResult> => {
        // 未提交的任务也回完整回执：请求数与已保存数为 0，历史 ID 为空。
        if (!placement && (generationSeriesRef.current || generationInFlightRef.current || isGenerating)) return { ...agentGenerationFailure(agentOperationError('已有图片正在生成，请等待完成', 'generation_busy')), requestedCount: count, completedCount: 0, historyIds: [] };
        const execute = async (): Promise<PromptAgentGenerationResult> => {
            validateGenerationCount(count);
            validateGenerationPlacement(placement);
            assertGenerationPreference(count, placement);
            const target = agentTargetRef.current;
            const lane = trajectory.capture(activeGenerationMode);
            if (draft.target && (draft.target.chainId !== target?.chainId || draft.target.mode !== target?.mode || draft.target.fingerprint !== target?.fingerprint)) throw agentOperationError('创作目标已变化，请先读取当前状态，再重新请求生成', 'target_changed');
            const approve = async () => {
                const current = agentTargetRef.current;
                if (draft.target && (draft.target.chainId !== current?.chainId || draft.target.mode !== current?.mode || draft.target.fingerprint !== current?.fingerprint)) throw agentOperationError('确认期间创作目标已变化，请重新提出请求', 'target_changed');
                await onApproved?.();
            };
            if (activeGenerationMode !== 'text-to-image') {
                if (!agentEditGenerateRef.current) throw agentOperationError('编辑画布尚未准备好', 'canvas_not_ready');
                const agentResult = await agentEditGenerateRef.current(draft, approve, count, placement);
                if (typeof agentResult !== 'boolean') return agentResult;
                return agentResult
                    ? normalizeAgentGenerationResult({ success: true, historySaved: true, outcome: 'succeeded' })
                    : agentGenerationFailure(agentOperationError('图片编辑未返回生成回执', 'generation_failed', 'failed'));
            }
            const permissionMode = (await promptAgentService.getConfig()).permissionMode;
            if (permissionMode === 'read_only') throw agentOperationError('当前为只读权限，不能生成图片', 'agent_read_only');
            const manualKey = selectedKeyEntry?.key || '';
            let submitKey = manualKey || apiKey;
            let freshSubscription = novelaiSubscription;
            if (!placement) setPreparingStage('preparing');
            let poolCheck: Awaited<ReturnType<typeof prepareGenerationWithPool>> = { pooled: false };
            try {
                if (!manualKey) {
                    poolCheck = await prepareGenerationWithPool({
                        model: draft.params.model,
                        estimatedCostWithOpus: estimateV45GenerationCost(draft.params, true, false),
                        preserveActiveKey: Boolean(placement),
                        busyKeys: getActiveGenerationKeys(),
                        onStage: stage => { if (!placement) setPreparingStage(stage); },
                    });
                }
            } finally {
                if (!placement) setPreparingStage(null);
            }
            if (poolCheck.pooled) {
                if (!poolCheck.ok) throw agentOperationError(poolCheck.message, poolCheck.code);
                submitKey = poolCheck.key;
                freshSubscription = poolCheck.info;
            } else {
                void refreshUsageIfStale();
            }
            const effectivePerUse = perUseChannel && !poolCheck.pooled;
            const cost = effectivePerUse ? 0 : estimateV45GenerationCost(draft.params, isActiveOpusSubscription(freshSubscription), freshSubscription?.usage?.isNegative ?? true);
            const totalCost = cost * count;
            const fullAccess = permissionMode === 'full';
            // 完全访问已授权生图费用，其他权限仍逐轮确认。
            if (!effectivePerUse && !fullAccess && cost > 0 && anlasBudget.remaining <= 0) {
                if (!await confirmAction({ rememberKey: 'agent.generation-budget', rememberScope: confirmationCostScope(submitKey, cost, count, anlasBudget.remaining, draft.params.model),
                    title: 'Anlas 预算已用尽',
                    message: [
                        ...(reason ? [reason] : []),
                        t('本地预算已用尽，本次仍将消耗 {0} Anlas，是否继续？', [cost]),
                    ].join('\n\n'),
                    confirmLabel: `仍要消耗 ${cost} 点生成`,
                    tone: 'danger',
                })) throw agentOperationError('用户取消了生图请求', 'user_cancelled', 'cancelled');
            } else if (!effectivePerUse && !fullAccess && (count > 1 || placement)) {
                if (!await confirmAction({ rememberKey: 'agent.generation-series', rememberScope: confirmationCostScope(submitKey, cost, count, anlasBudget.remaining, [draft.params.model, placement]),
                    title: placement ? placement === 'next' ? '排到下一位' : '加入生成队列' : '确认连续生成',
                    message: [
                        ...(reason ? [reason] : []),
                        cost > 0
                            ? t('连续生成 {0} 张，预计共 {1} Anlas（{2}/张）。', [count, totalCost, cost])
                            : t('连续生成 {0} 张（免费额度，转付费自动停止）。', [count]),
                        ...(totalCost > anlasBudget.remaining ? [t('⚠ 剩余预算 {0} 点不足以覆盖整轮消耗。', [anlasBudget.remaining])] : []),
                    ].join('\n\n'),
                    confirmLabel: cost > 0 ? `消耗约 ${totalCost} 点，生成 ${count} 张` : `生成 ${count} 张`,
                    ...(totalCost > anlasBudget.remaining ? { tone: 'danger' as const } : {}),
                })) throw agentOperationError('用户取消了生图请求', 'user_cancelled', 'cancelled');
            } else if (!effectivePerUse && !fullAccess && cost > 0 && !await confirmAction({ rememberKey: 'agent.generation', rememberScope: confirmationCostScope(submitKey, cost, 1, anlasBudget.remaining, draft.params.model),
                title: '助手已准备好生图',
                message: `${reason ? `${reason}\n\n` : ''}预计本次${formatGenerationCostLabel(cost, draft.params.model, effectivePerUse)}。确认后才会提交给 NovelAI。${cost > anlasBudget.remaining ? `\n\n⚠ 剩余预算 ${anlasBudget.remaining} 点不足以覆盖本次消耗。` : ''}`,
                confirmLabel: `消耗 ${cost} 点并生成`,
            })) throw agentOperationError('用户取消了生图请求', 'user_cancelled', 'cancelled');
            return await submitTextToImageJob(structuredClone(draft), count, cost, lane, {
                agent: true,
                autoApproveCost: fullAccess,
                placement,
                onApproved: approve,
                keyOverride: manualKey || (poolCheck.pooled ? submitKey : undefined),
                isolatedKey: Boolean(manualKey || (poolCheck.pooled && submitKey !== apiKey)),
            });
        };
        try {
            return await execute();
        } catch (error) {
            return { ...agentGenerationFailure(error), requestedCount: count, completedCount: 0, historyIds: [] };
        }
    };

    const handleSaveArtistSample = async (item = displayedPreviewItem) => {
        if (!artistSampleTarget || !item || savingArtistSample) return;
        setSavingArtistSample(true);
        try {
            await saveArtistOwnSample(artistSampleTarget, item);
            notify('自建样张已保存到画师库', 'success');
        } catch (error) {
            notify(error instanceof Error ? error.message : '保存画师样张失败', 'error');
        } finally { setSavingArtistSample(false); }
    };

    const savePreviewCover = async (previewImage: string, sourceHistoryId?: string) => {
        const updatedModules = modules.map(m => ({ ...m, isActive: activeModules[m.id] ?? true }));
        await onUpdateChain(chain.id, {
            name: chainName,
            description: chainDesc,
            tags: chainTags,
            basePrompt,
            negativePrompt,
            modules: updatedModules,
            params: stripTransientHistoryParams(params),
            variableValues: { 'subject': subjectPrompt },
            previewImage,
            ...(chain.type === 'style' && sourceHistoryId ? { coverHistoryId: sourceHistoryId } : {}),
        });
        // 源图本身就在当前历史队列里时，保持当前历史选中态不被踢出队列；仅临时未入库图或封面态才切回 cover。
        if (isCharacterMode && sourceHistoryId) setCharacterCover({ url: previewImage, sourceId: sourceHistoryId });
        previewSelectionRevisionRef.current += 1;
        if (!sourceHistoryId || !previewHistory.some(item => item.id === sourceHistoryId)) {
            setPreviewMode('cover');
            setGeneratedImage(null);
            setLightboxImg(current => current ? previewImage : null);
        }
        coverAutoSaveTriggeredRef.current = true;
        setBaselineFingerprint(buildLabDirtyFingerprint({
            basePrompt,
            subjectPrompt,
            negativePrompt,
            params: stripTransientHistoryParams(params),
            modules: updatedModules,
            activeModules,
        }));
        notify(`${isCharacterMode ? '自定义角色' : '风格串'}已保存，封面已更新`);
    };

    const handleSavePreview = async () => {
        const coverImage = displayedPreviewImage;
        if (!coverImage || isPlayground) return;
        if (await confirmAction({ rememberKey: 'editor.cover-current',
            title: '将当前图片设为封面并保存？',
            message: '替换原封面，并保存当前提示词与参数。',
            confirmLabel: '更换封面并保存',
            tone: 'danger',
        })) {
            setIsUploading(true);
            try {
                const cover = await prepareCurrentPreviewCover(true, coverImage);
                if (cover.previewImage) await savePreviewCover(cover.previewImage, cover.coverHistoryId);
            } catch (e: unknown) {
                const errMessage = e instanceof Error ? e.message : String(e);
                notify('设置封面失败: ' + errMessage, 'error');
            } finally {
                setIsUploading(false);
            }
        }
    };

    const labCopySnapshot = useMemo(() => buildLabCopySnapshot({
        positive: activeEditDraft
            ? activeEditDraft.prompt
            : getEditableGlobalPrompt(basePrompt, mergePromptSections(params._promptSections) || subjectPrompt),
        negative: activeEditDraft
            ? activeEditDraft.negativePrompt
            : getEditableGlobalNegative(negativePrompt, params._promptSections),
        params: activeEditDraft?.params || params,
        sourceName: isPlayground ? (chainName?.trim() || '自由实验室') : (chainName?.trim() || undefined),
    }), [activeEditDraft, basePrompt, subjectPrompt, negativePrompt, params, chain.id, chainName]);

    const copyPromptToClipboard = (value: string, label: string) => {
        navigator.clipboard.writeText(value);
        notify(`${label}已复制`);
    };

    const collectActiveFieldTextsFrom = (
        base: string,
        subject: string,
        negative: string,
        currentParams: NAIParams,
        editDraft: LabImageEditDraft | null,
    ): string[] => {
        const collected: string[] = [];
        const sections = currentParams._promptSections;
        if (sections) {
            for (const [key, value] of Object.entries(sections)) {
                if (key === 'sectionMeta' || key === 'sectionNegatives') continue;
                if (typeof value === 'string' && value.trim()) collected.push(value);
            }
            if (sections.sectionNegatives) {
                for (const value of Object.values(sections.sectionNegatives)) {
                    if (typeof value === 'string' && value.trim()) collected.push(value);
                }
            }
        }
        for (const character of currentParams.characters || []) {
            if (character.prompt?.trim()) collected.push(character.prompt);
            if (character.negativePrompt?.trim()) collected.push(character.negativePrompt);
            if (character.sections) {
                for (const value of Object.values(character.sections)) {
                    if (typeof value === 'string' && value.trim()) collected.push(value);
                }
            }
            if (character.sectionNegatives) {
                for (const value of Object.values(character.sectionNegatives)) {
                    if (typeof value === 'string' && value.trim()) collected.push(value);
                }
            }
        }
        const raw = editDraft
            ? [editDraft.prompt, editDraft.negativePrompt, ...collected]
            : [base, subject, negative, ...collected];
        return [...new Set(raw.map(v => (v || '').trim()).filter(Boolean))];
    };

    const proofreadAllPrompts = async (options: { auto?: boolean } = {}): Promise<string[] | null> => {
        if (proofreadPending) return null;
        setProofreadPending(true);
        const corrections: LabProofreadCorrectionItem[] = [];
        let punctuationCount = 0;
        let dictionaryUnavailable = false;
        let changed = false;

        const proofreadField = async (text: string, fieldLabel: string): Promise<string> => {
            if (!text.trim()) return text;
            const result = await proofreadPrompt(text);
            for (const item of result.corrections) {
                corrections.push({ fieldLabel, from: item.from, to: item.to });
            }
            punctuationCount += result.punctuation;
            if (result.dictionaryUnavailable) dictionaryUnavailable = true;
            if (result.text !== text) changed = true;
            return result.text;
        };

        const proofreadSectionsMap = async (sections?: PromptSections | null): Promise<PromptSections | undefined> => {
            if (!sections) return sections ?? undefined;
            const entries = Object.entries(sections);
            if (!entries.length) return sections;
            let sectionChanged = false;
            const next: Record<string, unknown> = { ...sections };
            for (const [key, val] of entries) {
                if (typeof val === 'string' && val.trim()) {
                    const updated = await proofreadField(val, '全局分栏');
                    if (updated !== val) {
                        next[key] = updated;
                        sectionChanged = true;
                    }
                }
            }
            if (sections.sectionNegatives) {
                const nextNeg: Record<string, string> = { ...sections.sectionNegatives };
                let negChanged = false;
                for (const [key, val] of Object.entries(sections.sectionNegatives)) {
                    if (typeof val === 'string' && val.trim()) {
                        const updated = await proofreadField(val, '全局负面');
                        if (updated !== val) {
                            nextNeg[key] = updated;
                            negChanged = true;
                        }
                    }
                }
                if (negChanged) {
                    next.sectionNegatives = nextNeg;
                    sectionChanged = true;
                }
            }
            return sectionChanged ? (next as PromptSections) : sections;
        };

        const proofreadCharactersList = async (list?: CharacterParams[]): Promise<CharacterParams[] | undefined> => {
            if (!list?.length) return list;
            let listChanged = false;
            const nextList = await Promise.all(list.map(async (character, idx) => {
                const roleLabel = character.name?.trim() || `角色 ${idx + 1}`;
                const nextPrompt = await proofreadField(character.prompt || '', roleLabel);
                const nextNeg = character.negativePrompt ? await proofreadField(character.negativePrompt, `${roleLabel} 负面`) : character.negativePrompt;
                let nextSections = character.sections;
                let sectionsChanged = false;
                if (character.sections) {
                    const secEntries = Object.entries(character.sections);
                    const updatedSec: Record<string, string | undefined> = { ...character.sections };
                    for (const [key, val] of secEntries) {
                        if (typeof val === 'string' && val.trim()) {
                            const updated = await proofreadField(val, roleLabel);
                            if (updated !== val) {
                                updatedSec[key] = updated;
                                sectionsChanged = true;
                            }
                        }
                    }
                    if (sectionsChanged) nextSections = updatedSec;
                }
                let nextSecNeg = character.sectionNegatives;
                let secNegChanged = false;
                if (character.sectionNegatives) {
                    const negEntries = Object.entries(character.sectionNegatives);
                    const updatedNeg: Record<string, string | undefined> = { ...character.sectionNegatives };
                    for (const [key, val] of negEntries) {
                        if (typeof val === 'string' && val.trim()) {
                            const updated = await proofreadField(val, `${roleLabel} 负面`);
                            if (updated !== val) {
                                updatedNeg[key] = updated;
                                secNegChanged = true;
                            }
                        }
                    }
                    if (secNegChanged) nextSecNeg = updatedNeg;
                }
                if (nextPrompt === (character.prompt || '') && nextNeg === character.negativePrompt && !sectionsChanged && !secNegChanged) {
                    return character;
                }
                listChanged = true;
                return {
                    ...character,
                    prompt: nextPrompt,
                    ...(nextNeg !== undefined ? { negativePrompt: nextNeg } : {}),
                    ...(sectionsChanged ? { sections: nextSections } : {}),
                    ...(secNegChanged ? { sectionNegatives: nextSecNeg } : {}),
                };
            }));
            return listChanged ? nextList : list;
        };

        try {
            const currentMode = activeGenerationMode;
            let nextTexts: string[] = [];
            let undoAction: () => void;

            if (activeEditOperation && activeEditDraft) {
                const op = activeEditOperation;
                const beforePrompt = activeEditDraft.prompt || '';
                const beforeNegative = activeEditDraft.negativePrompt || '';
                const beforePromptSource = activeEditDraft.promptSource;
                const beforeSections = activeEditDraft.params._promptSections ? structuredClone(activeEditDraft.params._promptSections) : undefined;
                const beforeCharacters = activeEditDraft.params.characters ? structuredClone(activeEditDraft.params.characters) : undefined;

                const [nextPrompt, nextNegative, nextSections, nextCharacters] = await Promise.all([
                    proofreadField(beforePrompt, '全局正面'),
                    proofreadField(beforeNegative, '全局负面'),
                    proofreadSectionsMap(activeEditDraft.params._promptSections),
                    proofreadCharactersList(activeEditDraft.params.characters),
                ]);
                if (!changed) {
                    if (!options.auto) {
                        notify(dictionaryUnavailable ? t('Tag 词库未就绪，没有可校对的词；请先在全局设置更新词库') : t('当前提示词没有需要校对的地方'), dictionaryUnavailable ? 'error' : 'success');
                    }
                    return null;
                }
                const nextEditParams: NAIParams = {
                    ...activeEditDraft.params,
                    _promptSections: nextSections,
                    characters: nextCharacters,
                };
                const nextEditDraft: LabImageEditDraft = {
                    ...activeEditDraft,
                    prompt: nextPrompt,
                    negativePrompt: nextNegative,
                    promptSource: 'custom',
                    params: nextEditParams,
                };
                updateEditDraft(op, {
                    prompt: nextPrompt,
                    negativePrompt: nextNegative,
                    promptSource: 'custom',
                    params: nextEditParams,
                });
                nextTexts = collectActiveFieldTextsFrom('', '', '', nextEditParams, nextEditDraft);
                undoAction = () => {
                    updateEditDraft(op, {
                        prompt: beforePrompt,
                        negativePrompt: beforeNegative,
                        promptSource: beforePromptSource,
                        params: {
                            ...nextEditParams,
                            _promptSections: beforeSections,
                            characters: beforeCharacters,
                        },
                    });
                    setLastProofread(null);
                    setProofreadSummaryOpen(false);
                    notify(t('已撤回校对修改'));
                };
            } else {
                const beforeBase = basePrompt || '';
                const beforeSubject = subjectPrompt || '';
                const beforeNegative = negativePrompt || '';
                const beforeSections = params._promptSections ? structuredClone(params._promptSections) : undefined;
                const beforeCharacters = params.characters ? structuredClone(params.characters) : undefined;

                const hasGlobalSections = Boolean(params._promptSections && Object.entries(params._promptSections).some(
                    ([k, v]) => k !== 'sectionMeta' && k !== 'sectionNegatives' && typeof v === 'string' && v.trim(),
                ));
                const [nextBase, nextSubjectRaw, nextNegative, nextSections, nextCharacters] = await Promise.all([
                    proofreadField(beforeBase, '全局正面'),
                    hasGlobalSections ? Promise.resolve(beforeSubject) : proofreadField(beforeSubject, '全局主体'),
                    proofreadField(beforeNegative, '全局负面'),
                    proofreadSectionsMap(params._promptSections),
                    proofreadCharactersList(params.characters),
                ]);
                if (!changed) {
                    if (!options.auto) {
                        notify(dictionaryUnavailable ? t('Tag 词库未就绪，没有可校对的词；请先在全局设置更新词库') : t('当前提示词没有需要校对的地方'), dictionaryUnavailable ? 'error' : 'success');
                    }
                    return null;
                }
                const nextSubject = nextSections ? subjectFromSections(nextSections, params._labSectionLayout) : nextSubjectRaw;
                const nextParams: NAIParams = {
                    ...params,
                    _promptSections: nextSections,
                    characters: nextCharacters,
                };
                setBasePrompt(nextBase);
                setSubjectPrompt(nextSubject);
                setNegativePrompt(nextNegative);
                setParams(previous => ({
                    ...previous,
                    _promptSections: nextSections,
                    characters: nextCharacters,
                }));
                markChange();
                nextTexts = collectActiveFieldTextsFrom(nextBase, nextSubject, nextNegative, nextParams, null);
                undoAction = () => {
                    setBasePrompt(beforeBase);
                    setSubjectPrompt(beforeSubject);
                    setNegativePrompt(beforeNegative);
                    setParams(previous => ({
                        ...previous,
                        _promptSections: beforeSections,
                        characters: beforeCharacters,
                    }));
                    markChange();
                    setLastProofread(null);
                    setProofreadSummaryOpen(false);
                    notify(t('已撤回校对修改'));
                };
            }

            const correctionCount = corrections.length;
            const summary: LabProofreadSummary = {
                corrections,
                punctuation: punctuationCount,
                dictionaryUnavailable,
                autoTriggered: options.auto === true,
            };
            setLastProofread({
                summary,
                mode: currentMode,
                appliedSignature: nextTexts.join('\u0001'),
                undo: undoAction,
            });
            // 手动点校对后自动展开改动明细浮层，自动校对则保持角标可点查看不挡屏。
            setProofreadSummaryOpen(!options.auto);

            if (options.auto) {
                if (correctionCount && punctuationCount) notify(t('进入实验室已自动校对 {0} 个 Tag、{1} 处标点（点击顶栏校对图标查看变动）', [correctionCount, punctuationCount]), 'success');
                else if (correctionCount) notify(t('进入实验室已自动校对 {0} 个 Tag（点击顶栏校对图标查看变动）', [correctionCount]), 'success');
                else if (punctuationCount) notify(t('进入实验室已自动统一 {0} 处中文标点（点击顶栏校对图标查看变动）', [punctuationCount]), 'success');
            } else if (dictionaryUnavailable) {
                notify(t('Tag 词库未就绪，仅统一了 {0} 处标点（Ctrl+Z 可撤回）', [punctuationCount]), 'error');
            } else if (correctionCount && punctuationCount) {
                notify(t('已校对 {0} 个 Tag、{1} 处标点（Ctrl+Z 可撤回）', [correctionCount, punctuationCount]), 'success');
            } else if (correctionCount) {
                notify(t('已校对 {0} 个 Tag（Ctrl+Z 可撤回）', [correctionCount]), 'success');
            } else {
                notify(t('已统一 {0} 处中文标点（Ctrl+Z 可撤回）', [punctuationCount]), 'success');
            }
            return nextTexts;
        } catch (error) {
            if (!options.auto) notify(error instanceof Error ? error.message : t('校对提示词失败'), 'error');
            return null;
        } finally {
            setProofreadPending(false);
        }
    };

    const activePromptFieldTexts = useMemo(
        () => collectActiveFieldTextsFrom(basePrompt, subjectPrompt, negativePrompt, activeEditDraft?.params || params, activeEditDraft),
        [activeEditDraft, params, basePrompt, subjectPrompt, negativePrompt],
    );
    const activePromptSignature = activePromptFieldTexts.join('\u0001');

    // 用户继续手动编辑提示词、切模式或换作品时，自动清空上次校对明细（避免误撤销覆盖后续人工修改）。
    useEffect(() => {
        if (!lastProofread) return;
        if (lastProofread.mode !== activeGenerationMode || lastProofread.appliedSignature !== activePromptSignature) {
            setLastProofread(null);
            setProofreadSummaryOpen(false);
        }
    }, [lastProofread, activeGenerationMode, activePromptSignature]);

    useEffect(() => {
        setLastProofread(null);
        setProofreadSummaryOpen(false);
    }, [chain.id]);

    useEffect(() => {
        if (!activePromptFieldTexts.length) {
            setHasTranslatablePrompts(false);
            return;
        }
        const tokens = activePromptFieldTexts
            .flatMap(value => parsePromptTags(value))
            .filter(token => !isNativePromptText(token.displayTag));
        if (!tokens.length) {
            setHasTranslatablePrompts(false);
            return;
        }
        let cancelled = false;
        const timer = window.setTimeout(() => {
            void resolvePromptTranslations(tokens).then(resolved => {
                if (cancelled) return;
                const mode = getTagTranslationMode();
                const hasPending = resolved.some(item => item.source === 'missing' || (mode === 'ai' && item.source === 'free'));
                setHasTranslatablePrompts(hasPending);
            }).catch(() => {
                if (!cancelled) setHasTranslatablePrompts(false);
            });
        }, 220);
        return () => {
            cancelled = true;
            window.clearTimeout(timer);
        };
    }, [activePromptFieldTexts, translationRevision, translationPending]);

    useEffect(() => {
        if (!activePromptFieldTexts.length) {
            setHasProofreadablePrompts(false);
            return;
        }
        if (activePromptFieldTexts.some(field => normalizePromptPunctuation(field).count > 0)) {
            setHasProofreadablePrompts(true);
            return;
        }
        let cancelled = false;
        const timer = window.setTimeout(() => {
            void (async () => {
                for (const field of activePromptFieldTexts) {
                    if (cancelled) return;
                    const result = await proofreadPrompt(field);
                    if (cancelled) return;
                    if (result.text !== field) {
                        setHasProofreadablePrompts(true);
                        return;
                    }
                }
                if (!cancelled) setHasProofreadablePrompts(false);
            })().catch(() => {
                if (!cancelled) setHasProofreadablePrompts(false);
            });
        }, 280);
        return () => {
            cancelled = true;
            window.clearTimeout(timer);
        };
    }, [activePromptFieldTexts, proofreadPending]);

    const translateAllMissingPromptTags = async (options: { auto?: boolean; promptValuesOverride?: string[] } = {}) => {
        if (translationPending) return;
        const currentParams = activeEditDraft?.params || params;
        const characterPrompts = (currentParams.characters || []).map(character => compileCharacterContent(character, (currentParams as NAIParams & { _characterSectionsNegatives?: Record<string, unknown> })._characterSectionsNegatives));
        const promptValues = options.promptValuesOverride ?? (activeEditDraft
            ? [activeEditDraft.prompt, getEditableGlobalNegative(activeEditDraft.negativePrompt, currentParams._promptSections), ...characterPrompts.flatMap(character => [character.prompt, character.negativePrompt || ''])]
            : [basePrompt, subjectPrompt, getEditableGlobalNegative(negativePrompt, currentParams._promptSections), ...characterPrompts.flatMap(character => [character.prompt, character.negativePrompt || ''])]);
        const tokens = promptValues.flatMap(value => parsePromptTags(value || '')).filter(token => !isNativePromptText(token.displayTag));
        if (!tokens.length) {
            if (!options.auto) notify(t("当前提示词没有未翻译 Tag"));
            return;
        }

        setTranslationPending(true);
        try {
            const mode = getTagTranslationMode();
            const resolved = await resolvePromptTranslations(tokens);
            const missingTags = [...new Set(resolved.filter(item => item.source === 'missing').map(item => item.lookupTag))];
            if (missingTags.length) {
                await translateMissingPromptTags(missingTags, { mode });
                notify(t(options.auto ? "进入实验室已自动翻译未翻译 Tag" : "提示词 Tag 翻译完成"), 'success');
                return;
            }
            if (mode === 'ai') {
                const freeTags = [...new Set(resolved.filter(item => item.source === 'free').map(item => item.lookupTag))];
                if (freeTags.length) {
                    await translateMissingPromptTags(freeTags, { mode: 'ai', overwriteFree: true });
                    notify(t(options.auto ? "进入实验室已自动翻译未翻译 Tag" : "提示词 Tag 翻译完成"), 'success');
                    return;
                }
            }
            if (!options.auto) notify(t("当前提示词没有未翻译 Tag"));
        } catch (error) {
            if (!options.auto) notify(error instanceof Error ? error.message : t("提示词 Tag 翻译失败"), 'error');
        } finally {
            setTranslationPending(false);
        }
    };

    // 每次进入实验室（含保活视图切回、切换风格串/角色、或从外部导入进实验室）按设置顺序执行一次自动校对与自动翻译。
    const labEntryAutoRunnerRef = useRef<() => Promise<void>>(async () => {});
    labEntryAutoRunnerRef.current = async () => {
        const autoProofread = getLabAutoProofreadOnEnter();
        const autoTranslate = getLabAutoTranslateOnEnter();
        if (!autoProofread && !autoTranslate) return;
        let updatedTexts: string[] | null = null;
        if (autoProofread) {
            updatedTexts = await proofreadAllPrompts({ auto: true });
        }
        if (autoTranslate) {
            await translateAllMissingPromptTags({
                auto: true,
                ...(updatedTexts ? { promptValuesOverride: updatedTexts } : {}),
            });
        }
    };
    const prevLabEntryKeyRef = useRef<string>('');
    const prevLabActiveRef = useRef<boolean>(false);
    useEffect(() => {
        if (!labActive) {
            prevLabActiveRef.current = false;
            return;
        }
        const entryKey = `${chain.id}::${externalImportToken ?? 0}`;
        const becameActive = !prevLabActiveRef.current;
        const entryChanged = prevLabEntryKeyRef.current !== entryKey;
        prevLabActiveRef.current = true;
        prevLabEntryKeyRef.current = entryKey;
        if (trajectoryEntry || (!becameActive && !entryChanged)) return;
        if (!getLabAutoProofreadOnEnter() && !getLabAutoTranslateOnEnter()) return;
        let cancelled = false;
        const timer = window.setTimeout(() => {
            if (cancelled) return;
            void labEntryAutoRunnerRef.current();
        }, 180);
        return () => {
            cancelled = true;
            window.clearTimeout(timer);
        };
    }, [labActive, chain.id, externalImportToken]);

    // 自动回显的封面或最新一张不能盖过已恢复的起点，手动点选同一张仍可定位它。
    const browsedCurrent = browsedPreview?.mode === activeGenerationMode
        && browsedPreview.image === (activeEditOperation ? imageEditPreviewImage : activeStageImage);
    const keepRestoredOrigin = styleCover && workspaceSession.trajectoryOrigins?.[activeGenerationMode] && !browsedCurrent;
    const trajectoryView = useTrajectoryView({
        scope: sourceChainId, active: labActive && supportsTrajectory, mode: activeGenerationMode, history: trajectoryHistory, notify,
        preview: keepRestoredOrigin ? undefined : activeEditOperation
            ? imageEditPreviewItem ?? (imageEditPreviewImage === chain.previewImage ? styleCover?.item : undefined)
            : displayedPreviewItem ?? (previewMode === 'cover' ? styleCover?.item : undefined),
        origin: trajectory.origins[activeGenerationMode],
        lastSaved: trajectory.saved,
        selection: trajectory.selection,
        fresh: workspaceSession.trajectoryOrigins?.[activeGenerationMode] === null,
        onSetOrigin: item => trajectory.choose(activeGenerationMode, item),
        hasQueued: queuedGenerations.length > 0,
        busy: modeSwitchLocked || isSwitchingMode || imageEditBaseLoading,
        onContinue: async (item, reuseMask) => {
            if (modeSwitchLocked || modeTransitionRef.current || imageEditBaseLoading) return false;
            const restoredParams = stripTransientHistoryParams(item.params);
            const standalone = hasStandaloneCover && styleCover?.item?.id === item.id;
            if (activeEditOperation) {
                modeTransitionRef.current = true;
                setIsSwitchingMode(true);
                try {
                    const source = item.imageUrl.startsWith('data:') ? item.imageUrl
                        : await blobToDataUrl(await dataUrlToBlob(item.imageUrl));
                    if (!mountedRef.current) return false;
                    await flushMaskSave(activeEditOperation);
                    cancelPendingMaskSave();
                    editBaseResolveRevisionRef.current += 1;
                    const preserved = await createEditDraftFromSource(activeEditOperation, source, isTrajectoryCoverId(item.id) ? 'generated' : 'history', item.id,
                        item.prompt, item.negativePrompt ?? '', restoredParams,
                        item.edit?.operation === activeEditOperation ? item.edit : undefined, reuseMask, true, item);
                    if (preserved && hasPreservedLocks(preserved)) notify(formatLockedNoticeSuffix(preserved));
                    setImageEditBaseVersion(previous => previous + 1);
                    setImageEditPreviewImage(standalone ? chain.previewImage! : item.imageUrl);
                } finally {
                    modeTransitionRef.current = false;
                    setIsSwitchingMode(false);
                }
            } else {
                const restored = applyImportData({
                    prompt: item.prompt, negativePrompt: item.negativePrompt ?? '', params: restoredParams,
                    ...(hasConsistentStructuredHistoryPrompt(item) ? {
                        basePrompt: item.basePrompt ?? '', subjectPrompt: item.subjectPrompt ?? '', modules: item.modules ?? [],
                    } : {}),
                }, item);
                if (!restored) return false;
                previewSelectionRevisionRef.current += 1;
                setGeneratedImage(standalone ? null : item.imageUrl);
                setPreviewMode(standalone ? 'cover' : 'history');
            }
            return true;
        },
    });
    useEffect(() => {
        if (!labActive || !isPlayground || !trajectoryEntry) return;
        trajectoryView.show(trajectoryEntry);
        onTrajectoryOpened?.();
    }, [labActive, isPlayground, trajectoryEntry, onTrajectoryOpened, trajectoryView.show]);
    const showTrajectory = supportsTrajectory && trajectoryView.open;
    // 轨迹画布已有支持选组、对比的历史条，只有窄屏编辑区把历史条移到底栏。
    const showDockHistory = trajectoryView.compact && (!showTrajectory || trajectoryView.panel === 'edit');
    trajectoryOpenRef.current = showTrajectory;
    return (
        <TrajectoryContext.Provider value={showTrajectory ? trajectoryView : null}>
        <PromptLibraryWorkspace key={chain.id} register active={activeGenerationMode === 'text-to-image'} state={{ params, base: basePrompt, subject: subjectPrompt, negative: negativePrompt, classified: false, sectioned: sectionedActive }} onExternalChange={async () => {
            if (isGenerating || modeTransitionRef.current) throw new Error(t('实验室正在执行任务，请稍后使用提示词'));
            await selectGenerationMode('text-to-image');
        }} onChange={next => {
            setParams(next.params); setBasePrompt(next.base); setSubjectPrompt(next.subject); setNegativePrompt(next.negative); markChange();
        }}><div
            ref={agentPromptScopeRef}
            data-trajectory={showTrajectory ? trajectoryView.panel : undefined}
            className="workspace-canvas chain-editor-workspace flex-1 flex flex-col h-full bg-gray-50 dark:bg-gray-900 transition-colors relative"
            onDragEnter={handleImportDragEnter}
            onDragOver={handleImportDragOver}
            onDragLeave={handleImportDragLeave}
            onDrop={handleImportDrop}
        >
            {isImportDragActive && (
                <div className="pointer-events-none absolute inset-0 z-[80] flex items-center justify-center bg-indigo-950/55 backdrop-blur-sm">
                    <div className="appearance-group mx-4 max-w-sm rounded-lg border-2 border-dashed border-white/80 bg-white/95 px-6 py-5 text-center shadow-2xl dark:bg-gray-900/95 dark:border-indigo-300">
                        <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-indigo-100 text-indigo-600 dark:bg-indigo-500/20 dark:text-indigo-300">
                            <FileInput className="h-6 w-6" />
                        </div>
                        <div className="text-base font-bold text-gray-900 dark:text-white">{t("松手导入配置")}</div>
                        <div className="mt-1 text-sm text-gray-500 dark:text-gray-400">PNG / WebP / JPEG / JSON</div>
                    </div>
                </div>
            )}
            {/* Top Bar */}
            <WorkspaceChrome>
            <ChainEditorHeader
                chainId={chain.id}
                isCharacterMode={isCharacterMode}
                isOwner={true}
                isGuest={false}
                canEdit={true}
                canSaveActiveModeToLibrary={canSaveActiveModeToLibrary}
                canSaveCurrentChain={canSaveCurrentChain}
                isUploading={isUploading}
                hasChanges={hasChanges}
                hasPendingPreviewCover={hasPendingPreviewCover}
                tagAssistEnabled={tagAssistEnabled}
                onPromptToolbarSlotChange={setPromptToolbarSlot}
                onTagAssistEnabledChange={onTagAssistEnabledChange}
                activeGenerationMode={activeGenerationMode}
                selectGenerationMode={selectGenerationMode}
                isGenerating={modeSwitchLocked || isSwitchingMode}
                onBack={onBack}
                onOpenComic={onOpenComic}
                trajectory={supportsTrajectory ? trajectoryView : undefined}
                handleReset={handleReset}
                handleFork={handleFork}
                handleSaveAll={handleSaveAll}
                handleImportImage={handleImportImage}
                onImportFromClipboard={importMetadataFromClipboard}
                onImportMetadataText={importMetadataText}
                onImportMetadataFile={importMetadataFile}
                copySnapshot={labCopySnapshot}
                onTranslateMissingPrompts={() => { void translateAllMissingPromptTags(); }}
                translationPending={translationPending}
                hasTranslatablePrompts={hasTranslatablePrompts}
                onProofreadAllPrompts={() => { void proofreadAllPrompts(); }}
                proofreadPending={proofreadPending}
                hasProofreadablePrompts={hasProofreadablePrompts}
                proofreadSummary={lastProofread?.summary ?? null}
                proofreadSummaryOpen={proofreadSummaryOpen}
                onProofreadSummaryOpenChange={setProofreadSummaryOpen}
                onUndoProofread={lastProofread?.undo}
                notify={notify}
                sectionedPrompt={sectionedActive}
                onSectionedPromptChange={onSectionedPromptChange && activeGenerationMode === 'text-to-image' ? turnSectioned : undefined}
                sectionLocks={activeModeLocks}
                lockedCharacterCount={countLockedCharacters(activeModeCharacters)}
                onToggleSectionLock={key => toggleSectionLock(key)}
                onUnlockAllLocks={() => unlockAllInMode()}
            />

            </WorkspaceChrome>
            {activeGenerationMode === 'text-to-image' && artistSampleTarget && (
                <div className="pointer-events-none fixed inset-x-0 bottom-[calc(4.25rem+env(safe-area-inset-bottom)+0.75rem)] z-[55] flex justify-center px-4 md:bottom-6">
                    <div role="status" className="appearance-panel appearance-overlay pointer-events-auto flex max-w-full items-center gap-2.5 rounded-full border border-sky-200/80 bg-white/95 px-3.5 py-1.5 text-xs text-sky-800 shadow-lg backdrop-blur dark:border-sky-800/70 dark:bg-gray-900/95 dark:text-sky-200">
                        <span className="min-w-0 truncate font-medium" title={artistSampleTarget.tag}>{t('补充自建样张：{0} · {1}', [artistSampleTarget.tag, artistSampleTarget.pack === 'v45' ? 'V4.5' : 'V5'])}</span>
                        <button type="button" className="shrink-0 font-semibold text-sky-600 hover:underline dark:text-sky-300" onClick={() => setArtistSampleTarget(null)}>{t('结束补图')}</button>
                    </div>
                </div>
            )}

            <PromptAgentOverlayController
                chainId={chain.id}
                labActive={labActive}
                openToken={agentOpenToken}
                draft={currentAgentDraft()}
                apiKey={effectiveApiKey}
                onRunStart={() => { agentRunRevisionRef.current = editorRevisionRef.current; }}
                onFinalDraft={(draft, _reviewOnly, onApplied, beforeApply) => {
                    if (draft.target && (draft.target.chainId !== chain.id || draft.target.mode !== activeGenerationMode)) { notify('草稿属于其他作品或模式，请回到原目标后恢复', 'error'); return; }
                    return applyGuardedAgentDraft(draft, onApplied, beforeApply);
                }}
                onPromptChange={(change, direction, beforeApply) => {
                    const result = applyGuardedAgentDraft(applyAgentPromptChange(currentAgentDraft(true), change, direction), undefined, beforeApply, true);
                    if (result) return result.then(() => notify(direction === 'undo' ? '已撤回本次提示词修改' : '已重做本次提示词修改'));
                    notify(direction === 'undo' ? '已撤回本次提示词修改' : '已重做本次提示词修改');
                }}
                onRequestGeneration={requestAgentGeneration}
                onGenerationInterrupted={() => {
                    if (generationSeriesRef.current?.agent) stopGenerationSeries();
                    for (const session of getQueuedGenerationSeries(chain.id)) if (session.agent) stopGenerationSeriesSession(session);
                }}
                tagAssistEnabled={tagAssistEnabled}
                splitPromptFields={false}
                promptClassificationEnabled={sectionedActive}
                characters={allChains}
            />
            {activeGenerationMode === 'text-to-image' ? <>
            <PromptLibraryRandomButton purposes={LAB_PICTURE_PURPOSES} toolbarSlot={promptToolbarSlot}
                disabled={isGenerating || !sectionedActive} fallback={onContentRollForGlobal} />
            {sectionedActive ? <LabEditorTabs key={`${chain.id}:sectioned`} value={categoryTab} options={labCategoryTabOptions(supportsReferences)} onChange={setCategoryTab} lockedKeys={new Set([
                ...(textToImageLocks.positive || textToImageLocks.negative ? ['style'] : []),
                ...(textToImageLocks.positive ? ['scene'] : []),
                ...(countLockedCharacters(params.characters) > 0 ? ['character'] : []),
                ...(textToImageLocks.references ? ['reference'] : []),
                ...(textToImageLocks.params ? ['params'] : []),
            ])} /> : <LabEditorTabs key={chain.id} value={mobileEditorTab} options={supportsReferences
                ? [['global', '全局'], ['character', '角色'], ['reference', '参考'], ['params', '参数']]
                : [['global', '全局'], ['character', '角色'], ['params', '参数']]} onChange={setMobileEditorTab} lockedKeys={new Set<'global' | 'character' | 'reference' | 'params'>([
                ...(textToImageLocks.positive || textToImageLocks.negative ? ['global' as const] : []),
                ...(countLockedCharacters(params.characters) > 0 ? ['character' as const] : []),
                ...(textToImageLocks.references ? ['reference' as const] : []),
                ...(textToImageLocks.params ? ['params' as const] : []),
            ])} />}

            {/* Editor Content */}
            <div className="appearance-content chain-editor-body flex-1 flex flex-col lg:flex-row overflow-y-auto lg:overflow-hidden bg-white dark:bg-gray-900">
                {/* Left Panel - Editor */}
                <div className="appearance-content chain-editor-main flex min-w-0 w-full lg:w-1/2 min-h-full flex-col border-b lg:border-b-0 lg:border-r border-gray-200 dark:border-gray-800 lg:overflow-y-auto bg-white dark:bg-gray-900 relative order-2 lg:order-1 lg:flex-1 shrink-0">
                    <div className="lab-editor-surface flex w-full max-w-3xl flex-col gap-6 p-4 pb-36 md:p-6 md:pb-24 mx-auto">
                        {sectionedActive && <LabCategoryMode tab={categoryTab} base={basePrompt} negative={negativePrompt} sections={params._promptSections} layout={params._labSectionLayout} characters={params.characters || []} tagAssist={tagAssistEnabled} negativeLocked={isNaiMediumModel(params.model)} sectionLocks={textToImageLocks} onToggleSectionLock={key => toggleSectionLock(key, 'text-to-image')} characterTools={{ chains: allChains, chainsLoading, chainsError, onRetryChains, onSaveCharacter: saveCharacterToLibrary, notify, freeformPosition: activeModelInfo.freeformCharacterPosition, params, setParams, onSettingsChange: () => markPresetSectionModified('settings') }} onBase={value => { setBasePrompt(value); markPresetSectionModified('base'); markChange(); }} onNegative={value => { setNegativePrompt(value); setParams(previous => ({ ...previous, _promptSections: previous._promptSections ? { ...previous._promptSections, sectionNegatives: undefined } : previous._promptSections })); markPresetSectionModified('negative'); markChange(); }} onSections={next => { setParams(previous => ({ ...previous, _promptSections: next })); setSubjectPrompt(subjectFromSections(next, params._labSectionLayout)); markPresetSectionModified('subject'); markChange(); }} onLayout={next => { setParams(previous => ({ ...previous, _labSectionLayout: next })); markChange(); }} onCopy={copyPromptToClipboard} onAddCharacter={addCharacter} onUpdateCharacter={updateCharacter} onRemoveCharacter={removeCharacter} />}
                        <ChainEditorPromptInputs
                            prompt={basePrompt}
                            onPlainPromptChange={value => {
                                setNegativePrompt(getEditableGlobalNegative(negativePrompt, params._promptSections));
                                setBasePrompt(value); setSubjectPrompt('');
                                setParams(previous => ({ ...previous, _promptSections: undefined }));
                            }}
                            setPrompt={setBasePrompt}
                            sections={params._promptSections}
                            setSections={next => setParams(previous => ({ ...previous, _promptSections: next }))}
                            supplementPrompt={subjectPrompt}
                            setSupplementPrompt={setSubjectPrompt}
                            presetSources={presetSources}
                            tagAssistEnabled={tagAssistEnabled}
                            canEdit={true}
                            copyPromptToClipboard={copyPromptToClipboard}
                            markPresetSectionModified={markPresetSectionModified}
                            markChange={markChange}
                            notify={notify}
                            sample={promptSample}
                            activeLabLayout={activeLabLayout}
                            mobileEditorTab={sectionedActive ? 'reference' : mobileEditorTab}
                            onReversePromptTag={openReverseTagPanel}
                            locked={Boolean(textToImageLocks.positive)}
                            onToggleLock={() => toggleSectionLock('positive', 'text-to-image')}
                        />

                        {/* Character Management (New V4.5) */}
                        <ChainEditorCharacters
                            bare
                            scopeKey={`${chain.id}:text-to-image`}
                            params={params}
                            setParams={setParams}
                            characters={params.characters || []}
                            freeformPosition={activeModelInfo.freeformCharacterPosition}
                            canEdit={true}
                            tagAssistEnabled={tagAssistEnabled}
                            characterPresetSources={characterPresetSources}
                            allChains={allChains}
                            chainsLoading={chainsLoading}
                            chainsError={chainsError}
                            onRetryChains={onRetryChains}
                            showCharacterReference
                            canSaveCharacter
                            onSaveCharacter={saveCharacterToLibrary}
                            onCopyPrompt={copyPromptToClipboard}
                            notify={notify}
                            sample={promptSample}
                            markPresetSectionModified={markPresetSectionModified}
                            markChange={markChange}
                            onContentRollForRole={onContentRollForRole}
                            addCharacter={addCharacter}
                            updateCharacter={updateCharacter}
                            removeCharacter={removeCharacter}
                            activeLabLayout={activeLabLayout}
                            mobileEditorTab={sectionedActive ? 'reference' : mobileEditorTab}
                        />

                        <ReferenceWorkspace
                            params={params}
                            setParams={setParams}
                            markChange={markChange}
                            apiKey={effectiveApiKey}
                            notify={notify}
                            visible={showReference}
                            locked={Boolean(textToImageLocks.references)}
                            onToggleLock={() => toggleSectionLock('references', 'text-to-image')}
                        />

                        {/* Negative Prompt */}
                        <LabModuleSection
                            moduleId="negative"
                            label={t("全局负面提示词")}
                            defaultCollapsed={Boolean(activeLabLayout.collapsed.negative)}
                            locked={Boolean(textToImageLocks.negative)}
                            onToggleLock={() => toggleSectionLock('negative', 'text-to-image')}
                            className={!sectionedActive && mobileEditorTab === 'global' ? 'block' : 'hidden'}
                        >
                        <section className={isNaiMediumModel(params.model) ? 'nai-model-locked' : undefined} title={isNaiMediumModel(params.model) ? t('Medium 不支持负面提示词') : undefined}>
                            <div className="mb-1.5 flex items-center justify-between gap-3">
                                <div className="flex min-w-0 flex-wrap items-center gap-2">
                                    <PresetSourceBadge source={presetSources.negative} />
                                </div>
                                <div className="flex items-center gap-1"><span ref={negativeClearActionSlotRef} /></div>
                            </div>
                            <TagAutocompleteTextarea
                                clearActionSlotRef={negativeClearActionSlotRef}
                                libraryField={{ negative: true }}
                                onCopy={val => copyPromptToClipboard(val, '全局负面提示词')}
                                copyTitle={t("复制全局负面提示词")}
                                placeholder=""
                                tagAssistEnabled={tagAssistEnabled && !isNaiMediumModel(params.model)}
                                disabled={isNaiMediumModel(params.model)}
                                className="w-full border rounded-lg p-3 outline-none font-mono text-sm font-normal leading-relaxed min-h-[80px] bg-gray-50 dark:bg-gray-800 border-gray-200 dark:border-gray-800 text-gray-900 dark:text-gray-100 focus:ring-1 focus:ring-indigo-500/50"
                                value={getEditableGlobalNegative(negativePrompt, params._promptSections)}
                                onValueChange={(nextValue) => {
                                    setNegativePrompt(nextValue);
                                    setParams(previous => ({ ...previous, _promptSections: previous._promptSections && { ...previous._promptSections, sectionNegatives: undefined } }));
                                    markPresetSectionModified('negative'); markChange();
                                }}
                            />
                        </section>
                        </LabModuleSection>

                        {/* 氛围参考已整合进 ReferenceWorkspace 统一参考工作台 */}

                        {/* Params Component */}
                        <LabModuleSection
                            moduleId="params"
                            label={t("参数设置")}
                            defaultCollapsed={Boolean(activeLabLayout.collapsed.params)}
                            locked={Boolean(textToImageLocks.params)}
                            onToggleLock={() => toggleSectionLock('params', 'text-to-image')}
                            className={showParams ? 'block' : 'hidden'}
                        >
                        <ChainEditorParams
                            params={params}
                            prompt={finalPrompt}
                            setParams={(nextParams) => { setParams(nextParams); markPresetSectionModified('settings'); }}
                            canEdit={true}
                            markChange={markChange}
                            presetSource={presetSources.settings}
                            forceEmptySeed={artistSampleTarget ? artistSampleRandomSeed : forceEmptySeed}
                            onForceEmptySeedChange={artistSampleTarget ? setArtistSampleRandomSeed : onForceEmptySeedChange}
                            forceFreeResolution={artistSampleTarget ? false : forceFreeResolution}
                            onForceFreeResolutionChange={artistSampleTarget ? undefined : onForceFreeResolutionChange}
                            enforceFreeStepLimit={enforceFreeStepLimit}
                        />
                        </LabModuleSection>
                    </div>

                </div>

                {/* Right Panel - Preview (Testing) - Extracted Component */}
                <div className="appearance-content chain-editor-preview-wrapper hidden min-h-0 flex-1 lg:contents">
                <ChainEditorPreview
                    trajectoryStream={previewMode === 'result' || previewMode === 'unsaved' ? displayedPreviewImage : null}
                    favorite={displayedPreviewItem ? { imageUrl: displayedPreviewItem.imageUrl, sourceType: 'history', sourceId: displayedPreviewItem.id } : { imageUrl: chain.previewImage || '', title: chain.name, sourceType: chain.type === 'character' ? 'character' : 'chain', sourceId: chain.id, prompt: chain.basePrompt, negativePrompt: chain.negativePrompt, params: chain.params }}
                    generationData={displayedPreviewItem ? { prompt: displayedPreviewItem.prompt, negativePrompt: displayedPreviewItem.negativePrompt, params: displayedPreviewItem.params } : undefined}
                    historyId={displayedPreviewItem?.id}
                    historyCreatedAt={displayedPreviewItem?.createdAt}
                    isGenerating={isGenerating}
                    generationDisabled={externalGenerationBusy}
                    unavailableLabel={generationUnavailableLabel}
                    handleGenerate={() => { void handleGenerate(); }}
                    errorMsg={errorMsg}
                    generatedImage={displayedPreviewImage}
                    previewImage={chain.previewImage}
                    setLightboxImg={setLightboxImg}
                    isOwner={true}
                    isUploading={isUploading}
                    handleSavePreview={handleSavePreview}
                    onAddToStyleChain={displayedPreviewItem && !isSystemManagedHistorySource(displayedPreviewItem.sourceChainId) ? () => handleOpenLinkStyleChain(displayedPreviewItem) : undefined}
                    onSaveArtistSample={canSaveArtistSample(displayedPreviewItem, artistSampleTarget) ? () => { void handleSaveArtistSample(); } : undefined}
                    savingArtistSample={savingArtistSample}
                    onReverseTag={activeStageImage ? () => { setReverseTagImage(activeStageImage); setReverseTagOpen(true); } : undefined}
                    onSendToImg2Img={activeStageImage ? () => { void handleSendImageToImg2Img(activeStageImage, displayedPreviewItem?.id); } : undefined}
                    onOpenEnhance={activeStageImage ? () => handleOpenEnhance(activeStageImage, displayedPreviewItem) : undefined}
                    onOpenDirectorTools={activeStageImage ? () => handleOpenDirectorTools(activeStageImage, displayedPreviewItem?.params?.width ?? params.width, displayedPreviewItem?.params?.height ?? params.height) : undefined}
                    getDownloadFilename={getDownloadFilename}
                    hideCoverActions={isPlayground}
                    canNavigateHistory={totalPreviewCount > 1 && (!isPlayground || isExtraPlaygroundDraft || Boolean(activeStageImage))}
                    historyLabel={displayedPreviewImage ? currentPreviewPosition : undefined}
                    onPreviousHistory={showPreviousHistory}
                    onNextHistory={showNextHistory}
                    historyItems={previewFilmstripItems}
                    activeHistoryId={activeHistoryId}
                    onSelectHistoryIndex={showDockHistory ? undefined : showHistoryAt}
                    canManageHistoryGroup={Boolean(selectedPreviewItem)}
                    onRemoveCurrentHistory={handleRemoveCurrentHistory}
                    onClearHistoryGroup={handleClearHistoryGroup}
                    generationCostLabel={generationCostLabel}
                    generationProgress={generationProgress}
                    generationCountControl={generationCountControl}
                    notify={notify}
                />
                </div>
            </div>

            </> : activeEditOperation && activeEditDraft ? <ImageEditPanel
                promptToolbarSlot={promptToolbarSlot}
                favorite={imageEditPreviewItem ? { imageUrl: imageEditPreviewItem.imageUrl, sourceType: 'history', sourceId: imageEditPreviewItem.id } : undefined}
                key={chain.id}
                generationData={imageEditPreviewItem ? { prompt: imageEditPreviewItem.prompt, negativePrompt: imageEditPreviewItem.negativePrompt, params: imageEditPreviewItem.params } : undefined}
                historyId={imageEditPreviewItem?.id}
                historyCreatedAt={imageEditPreviewItem?.createdAt}
                baseImage={imageEditBaseImage}
                baseImageVersion={imageEditBaseVersion}
                isBaseImageLoading={imageEditBaseLoading}
                previewImage={imageEditPreviewImage}
                operation={activeEditOperation}
                draft={activeEditDraft}
                layout={activeLabLayout}
                sectionLocks={normalizeLabSectionLocks(activeEditDraft.locks)}
                onToggleSectionLock={key => toggleSectionLock(key, activeEditOperation)}
                maskData={imageEditMaskData}
                generationUnavailableLabel={generationUnavailableLabel}
                generationCostLabel={imageEditCostLabel}
                isGenerating={isGenerating}
                generationProgress={generationProgress}
                safeMode={safeMode}
                tagAssistEnabled={tagAssistEnabled}
                forceEmptySeed={forceEmptySeed}
                onForceEmptySeedChange={onForceEmptySeedChange}
                enforceFreeStepLimit={enforceFreeStepLimit}
                previewSourceItem={previewSourceItem}
                previewSourceIsFallback={previewSource.isFallback}
                onOpenLightbox={image => {
                    setLightboxImg(image);
                }}
                getDownloadFilename={getDownloadFilename}
                canNavigateHistory={totalPreviewCount > 1 && (!isPlayground || isExtraPlaygroundDraft || Boolean(imageEditPreviewImage))}
                historyLabel={imageEditPreviewHistoryLabel}
                onPreviousHistory={showPreviousHistory}
                onNextHistory={showNextHistory}
                historyItems={previewFilmstripItems}
                activeHistoryId={activeHistoryId}
                onSelectHistoryIndex={showDockHistory ? undefined : showHistoryAt}
                canManageHistoryGroup={Boolean(imageEditPreviewItem)}
                onRemoveCurrentHistory={() => { void handleRemoveCurrentHistory(imageEditPreviewItem); }}
                onClearHistoryGroup={handleClearHistoryGroup}
                onAddToStyleChain={imageEditPreviewItem && !isSystemManagedHistorySource(imageEditPreviewItem.sourceChainId) ? () => handleOpenLinkStyleChain(imageEditPreviewItem) : undefined}
                onSendToImg2Img={imageEditPreviewImage ? () => { void handleSendImageToImg2Img(imageEditPreviewImage, imageEditPreviewItem?.id); } : undefined}
                onOpenEnhance={imageEditPreviewImage ? () => handleOpenEnhance(imageEditPreviewImage, imageEditPreviewItem) : undefined}
                onOpenDirectorTools={imageEditPreviewImage ? () => handleOpenDirectorTools(imageEditPreviewImage, imageEditPreviewItem?.params?.width, imageEditPreviewItem?.params?.height) : undefined}
                onClearBaseImage={() => handleClearEditBaseImage(activeEditOperation)}
                onOpenBaseDirectorTools={(imageUrl, w, h) => handleOpenDirectorTools(imageUrl, w, h)}
                onSendBaseToInpaint={activeEditOperation === 'image-to-image' ? handleSendImg2ImgToInpaint : undefined}
                externalBaseMeta={(() => {
                    if (activeEditOperation !== 'image-to-image') return null;
                    const linked = activeEditDraft.parentHistoryId
                        ? trajectoryHistory.find(item => item.id === activeEditDraft.parentHistoryId) || null
                        : activeEditDraft.baseImageSource === 'generated'
                            ? previewSourceItem || null
                            : null;
                    return linked ? { prompt: linked.prompt, negativePrompt: linked.negativePrompt, params: linked.params } : null;
                })()}
                onApplyBaseMeta={activeEditOperation === 'image-to-image' ? handleApplyImg2ImgBaseMeta : undefined}
                apiKey={effectiveApiKey}
                allChains={allChains}
                chainsLoading={chainsLoading}
                chainsError={chainsError}
                onRetryChains={onRetryChains}
                showCharacterReference
                canSaveCharacter
                onSaveCharacter={saveCharacterToLibrary}
                notify={notify}
                onPromptChange={value => updateEditDraft(activeEditOperation, { prompt: value, promptSource: 'custom' })}
                onNegativePromptChange={value => updateEditDraft(activeEditOperation, { negativePrompt: value })}
                onPromptSource={source => {
                    // 「底图原 Prompt」必须绑定实际底图的 parentHistoryId，而不是当前浏览的历史项；
                    // 用户翻过历史后二者不同，误读会取到另一张图的 Prompt。
                    const sourceItem = activeEditDraft.parentHistoryId
                        ? trajectoryHistory.find(item => item.id === activeEditDraft.parentHistoryId) || null
                        : null;
                    const value = source === 'style-only'
                        ? compilePrompt({ basePrompt, modules: modules.map(module => ({ ...module, isActive: activeModules[module.id] ?? module.isActive })) }, '')
                        : source === 'history'
                            ? sourceItem?.prompt || activeEditDraft.prompt
                            : source === 'custom'
                                ? ''
                                : finalPrompt;
                    updateEditDraft(activeEditOperation, { prompt: value, promptSource: source });
                }}
                onDraftChange={patch => updateEditDraft(activeEditOperation, patch)}
                onAgentGenerateReady={generate => { agentEditGenerateRef.current = generate; }}
                onBaseImageChange={async (dataUrl, source, parentHistoryId, meta) => {
                    cancelPendingMaskSave();
                    const changeRevision = ++editBaseResolveRevisionRef.current;
                    const ref = await dataUrlToWorkspaceAsset(dataUrl, getLabWorkspaceAssetId(workspaceKey, activeEditOperation, 'base'));
                    if (changeRevision !== editBaseResolveRevisionRef.current || !mountedRef.current) return;
                    await deleteLabWorkspaceAsset(getLabWorkspaceAssetId(workspaceKey, activeEditOperation, 'mask'));
                    if (changeRevision !== editBaseResolveRevisionRef.current || !mountedRef.current) return;

                    // 图生图选底图只更新图片工作区，完整配置通过「导入图片或 JSON 配置」主动导入。
                    // 不回写捕获的旧提示词，避免异步保存期间覆盖后来编辑的内容。
                    const inheritedConfig: Partial<LabImageEditDraft> = {};
                    if (activeEditOperation !== 'image-to-image') {
                        const rawInherited: Partial<LabImageEditDraft> = {};
                        if (meta) {
                            if (meta.prompt !== undefined) {
                                rawInherited.prompt = meta.prompt;
                                rawInherited.promptSource = (source === 'history' || source === 'inspiration') ? 'history' : 'current';
                            }
                            if (meta.negativePrompt !== undefined) rawInherited.negativePrompt = meta.negativePrompt;
                            if (meta.params) rawInherited.params = { ...activeEditDraft.params, ...meta.params };
                        } else if (source === 'generated' && previewSourceItem) {
                            const resolvedSourceItem = (parentHistoryId && previewHistory.find(item => item.id === parentHistoryId)) || previewSourceItem;
                            rawInherited.prompt = resolvedSourceItem.prompt ?? finalPrompt ?? activeEditDraft.prompt;
                            rawInherited.negativePrompt = resolvedSourceItem.negativePrompt ?? activeEditDraft.negativePrompt;
                            if (resolvedSourceItem.params) rawInherited.params = { ...activeEditDraft.params, ...resolvedSourceItem.params };
                            rawInherited.promptSource = 'current';
                        }
                        if (Object.keys(rawInherited).length > 0) {
                            const mergedInherited = mergeImageEditDraftWithLocks(activeEditDraft, rawInherited, activeEditDraft.locks, {
                                maxCharacters: getRuntimeNaiModelInfo(
                                    (activeEditDraft.locks?.params ? activeEditDraft.params.model : (rawInherited.params?.model ?? activeEditDraft.params.model)),
                                    naiRuntimeConfig || DEFAULT_NAI_RUNTIME,
                                ).maxCharacters,
                            });
                            if (rawInherited.prompt !== undefined) {
                                inheritedConfig.prompt = mergedInherited.next.prompt;
                                inheritedConfig.promptSource = mergedInherited.next.promptSource;
                            }
                            if (rawInherited.negativePrompt !== undefined) inheritedConfig.negativePrompt = mergedInherited.next.negativePrompt;
                            if (rawInherited.params !== undefined) inheritedConfig.params = mergedInherited.next.params;
                        }
                    }

                    const base = editSource(source, parentHistoryId);
                    const previousResultRef = activeEditDraft.resultImageRef;
                    updateEditDraft(activeEditOperation, {
                        baseImageRef: ref,
                        baseImageSource: source,
                        parentHistoryId: base.parentHistoryId,
                        maskRef: undefined,
                        maskData: undefined,
                        expansion: { top: 0, right: 0, bottom: 0, left: 0 },
                        appliedExpansion: undefined,
                        outpaintRatioId: '16:9',
                        focusedRect: undefined,
                        resultImageRef: undefined,
                        ...inheritedConfig,
                    });
                    // 换底图作废旧结果资产
                    if (previousResultRef) {
                        void deleteLabWorkspaceAsset(previousResultRef).catch(error => console.warn('删除编辑结果资产失败:', error));
                    }
                    setImageEditBaseImage(dataUrl);
                    setImageEditBaseVersion(previous => previous + 1);
                    trajectory.choose(activeEditOperation, base.origin);
                    // 换底图后右侧等待新结果；底图在左侧展示
                    setImageEditPreviewImage(null);
                    setImageEditMaskData(undefined);
                    setImageEditBaseLoading(false);
                    if (parentHistoryId && source === 'history') {
                        const selectedIndex = previewHistory.findIndex(item => item.id === parentHistoryId);
                        if (selectedIndex >= 0) {
                            setPreviewIndex(selectedIndex);
                            setPreviewMode('history');
                        }
                    }
                }}
                onCanvasChange={async (imageData, maskData) => {
                    cancelPendingMaskSave();
                    const changeRevision = editBaseResolveRevisionRef.current;
                    const [baseRef, maskRef] = await Promise.all([
                        dataUrlToWorkspaceAsset(imageData, getLabWorkspaceAssetId(workspaceKey, activeEditOperation, 'base')),
                        maskData ? dataUrlToWorkspaceAsset(maskData, getLabWorkspaceAssetId(workspaceKey, activeEditOperation, 'mask')) : Promise.resolve(undefined),
                    ]);
                    if (changeRevision !== editBaseResolveRevisionRef.current || !mountedRef.current) return;
                    // 画布扩展/规范化改变画布尺寸：旧结果不再有效，作废
                    const previousResultRef = activeEditDraft.resultImageRef;
                    updateEditDraft(activeEditOperation, { baseImageRef: baseRef, maskRef, resultImageRef: undefined });
                    if (previousResultRef) {
                        void deleteLabWorkspaceAsset(previousResultRef).catch(error => console.warn('删除编辑结果资产失败:', error));
                    }
                    setImageEditBaseImage(imageData);
                    setImageEditPreviewImage(null);
                    setImageEditMaskData(maskData);
                }}
                onGenerate={handleImageEditGenerate}
                generationCountControl={generationCountControl}
                onGenerateBarChange={handleImageEditGenerateBarChange}
            /> : null}

            {!lightboxImg && <MobileLabDock
                apiKey={effectiveApiKey}
                perUseChannel={perUseChannel}
                budget={anlasBudget}
                subscription={novelaiStatus}
                runtime={naiRuntimeConfig}
                keyboardOffset={keyboardOffset}
                historyItems={showDockHistory ? lightboxItems : undefined}
                activeHistoryId={extraPreviewImage ? EDIT_PREVIEW_VIRTUAL_ID : activeHistoryId}
                onOpenHistory={openHistoryAt}
                errorMsg={errorMsg}
                generation={{
                    ...generationCountControl,
                    generationProgress,
                    onGenerate: activeEditOperation ? () => imageEditGenerateFnRef.current?.() : () => { void handleGenerate(); },
                    busy: isGenerating || externalGenerationBusy,
                    costLabel: activeEditOperation ? imageEditGenerateBar?.costLabel : generationCostLabel,
                    unavailableLabel: activeEditOperation && imageEditBaseLoading ? t("读取图片中…") : activeEditOperation ? imageEditGenerateBar?.unavailableLabel : generationUnavailableLabel,
                    disabled: isGenerating || externalGenerationBusy || imageEditBaseLoading || Boolean(activeEditOperation && !imageEditGenerateBar?.canGenerate),
                }}
            />}

            {/* Lightbox Modal */}
            {lightboxImg && (
                <ImageLightbox src={lightboxImg} customActions onClose={() => setLightboxImg(null)} onSwipe={delta => delta < 0 ? showPreviousHistory() : showNextHistory()}>
                    <ImagePreviewActions
                        imageUrl={lightboxImg}
                        favorite={lightboxItem ? { imageUrl: lightboxItem.imageUrl, sourceType: 'history', sourceId: lightboxItem.id } : { imageUrl: lightboxImg, sourceType: chain.type === 'character' ? 'character' : 'chain', sourceId: chain.id, title: chain.name, prompt: chain.basePrompt, negativePrompt: chain.negativePrompt, params: chain.params }}
                        generationData={lightboxItem ? { prompt: lightboxItem.prompt, negativePrompt: lightboxItem.negativePrompt, params: lightboxItem.params } : undefined}
                        historyId={lightboxItem?.id}
                        historyCreatedAt={lightboxItem?.createdAt}
                        filename={getDownloadFilename()}
                        notify={notify}
                        canManageHistoryGroup={Boolean(lightboxItem)}
                        onRemoveCurrentHistory={() => { void handleRemoveCurrentHistory(lightboxItem); }}
                        onClearHistoryGroup={handleClearHistoryGroup}
                        onSetCover={!activeEditOperation && !isPlayground && lightboxImg === displayedPreviewImage ? handleSavePreview : undefined}
                        isUploading={isUploading}
                        onAddToStyleChain={lightboxItem && !isSystemManagedHistorySource(lightboxItem.sourceChainId) ? () => handleOpenLinkStyleChain(lightboxItem) : undefined}
                        onSaveArtistSample={canSaveArtistSample(lightboxItem || undefined, artistSampleTarget) ? () => { void handleSaveArtistSample(lightboxItem || undefined); } : undefined}
                        savingArtistSample={savingArtistSample}
                        onReverseTag={() => { setReverseTagImage(lightboxImg); setReverseTagOpen(true); }}
                        onSendToImg2Img={() => { void handleSendImageToImg2Img(lightboxImg, lightboxItem?.id); }}
                        onOpenEnhance={() => handleOpenEnhance(lightboxImg, lightboxItem)}
                        onOpenDirectorTools={() => handleOpenDirectorTools(lightboxImg, lightboxItem?.params?.width, lightboxItem?.params?.height)}
                        onBack={() => setLightboxImg(null)}
                        backButtonRef={lightboxCloseBtnRef}
                    />
                    {lightboxItems.length > 1 && (
                        <button data-card-action="true" data-image-preview-navigation
                            className="appearance-media hover-reveal-touch absolute left-4 md:left-8 top-1/2 -translate-y-1/2 z-10 h-12 w-12 md:h-14 md:w-14 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors"
                            onClick={(e) => {
                                e.stopPropagation();
                                showPreviousHistory();
                            }}
                            title={t("上一张")}
                            aria-label={t("上一张历史图")}
                        >
                            <svg className="w-8 h-8" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M15 19l-7-7 7-7" />
                            </svg>
                        </button>
                    )}
                    {lightboxItems.length > 1 && (
                        <button data-card-action="true" data-image-preview-navigation
                            className="appearance-media hover-reveal-touch absolute right-4 md:right-8 top-1/2 -translate-y-1/2 z-10 h-12 w-12 md:h-14 md:w-14 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors"
                            onClick={(e) => {
                                e.stopPropagation();
                                showNextHistory();
                            }}
                            title={t("下一张")}
                            aria-label={t("下一张历史图")}
                        >
                            <svg className="w-8 h-8" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M9 5l7 7-7 7" />
                            </svg>
                        </button>
                    )}
                    {lightboxItem && (
                        <div data-image-preview-footer className="absolute bottom-16 left-1/2 -translate-x-1/2 rounded bg-black/60 px-3 py-1.5 text-xs text-white pointer-events-none">
                            {previewHistory.indexOf(lightboxItem) + 1} / {previewHistory.length} · {new Date(lightboxItem.createdAt).toLocaleString(getLanguage())}{lightboxDuration ? ` · ${lightboxDuration}` : ''}
                        </div>
                    )}

                </ImageLightbox>
            )}

            {reverseTagOpen && <ImagePreviewPortal><ImageTaggerPanel
                contextual
                open
                lockImage={Boolean(reverseTagImage)}
                hideSendToLab
                imageUrl={reverseTagImage || undefined}
                onClose={() => { setReverseTagOpen(false); setReverseTagImage(null); }}
                notify={notify}
                actionLabel={activeEditDraft ? t("追加 {count} 个 Tag 到当前正面提示词") : t("追加 {count} 个 Tag 到全局正面提示词")}
                onInsert={tags => {
                    // 编辑模式的提示词是独立草稿，反推结果写入当前模式，不改文生图内容。
                    if (activeEditOperation && activeEditDraft) {
                        const current = activeEditDraft.prompt.trim();
                        updateEditDraft(activeEditOperation, { prompt: current ? `${current}, ${tags}` : tags, promptSource: 'custom' });
                    } else {
                        setBasePrompt(previous => previous.trim() ? `${previous.trim()}, ${tags}` : tags);
                    }
                    setReverseTagOpen(false);
                    setReverseTagImage(null);
                }}
            /></ImagePreviewPortal>}

            {directorModal && (
                <ImagePreviewPortal>
                    <Suspense fallback={null}>
                        <DirectorToolsModal
                            open
                            imageUrl={directorModal.imageUrl}
                            sourceWidth={directorModal.width}
                            sourceHeight={directorModal.height}
                            apiKey={effectiveApiKey}
                            opusActive={opusSubscriptionActive}
                            perUseChannel={perUseChannel}
                            notify={notify}
                            onClose={() => setDirectorModal(null)}
                            onUseAsBaseImage={(dataUrl) => handleSendImageToImg2Img(dataUrl, undefined, 'director')}
                        />
                    </Suspense>
                </ImagePreviewPortal>
            )}

            {enhanceModal && (
                <Suspense fallback={null}>
                    <EnhanceImageModal
                        open
                        imageUrl={enhanceModal.imageUrl}
                        sourceWidth={enhanceModal.width}
                        sourceHeight={enhanceModal.height}
                        params={enhanceModal.params}
                        opusTier={opusSubscriptionActive ? novelaiSubscription?.tier : 0}
                        opusUsageExhausted={opusUsageExhausted}
                        perUseChannel={perUseChannel}
                        isBusy={isGenerating || externalGenerationBusy}
                        onClose={() => setEnhanceModal(null)}
                        onSubmit={handleSubmitEnhance}
                    />
                </Suspense>
            )}

            <HistoryLinkChainDialog
                open={Boolean(linkStyleTarget)}
                count={linkStyleTarget?.ids.length || 0}
                currentChainId={linkStyleTarget?.currentChainId}
                chains={allChains}
                busy={linkingStyleChain}
                onSelect={handleConfirmLinkStyleChain}
                onClose={() => setLinkStyleTarget(null)}
            />

            {isPlayground && (
                <LabSaveToStyleDialog
                    open={labSaveDialogOpen}
                    defaultName={chainName}
                    trialImages={labLinkableTrialImages}
                    defaultSelectedIds={labSaveDefaultSelectedIds}
                    coverImageId={displayedPreviewItem?.id}
                    chains={allChains}
                    busy={isUploading}
                    onConfirm={handleConfirmLabSave}
                    onClose={() => setLabSaveDialogOpen(false)}
                />
            )}

        </div></PromptLibraryWorkspace>
        </TrajectoryContext.Provider>
    );
};

// 持续隐藏在后台标签页中的编辑器跳过父级触发的重渲染，多开十余个编辑标签时切页零陪跑开销；
// 一旦切回前台或收到外部导入 / Roll / 唤起助手指令，立即按最新 props 完整刷新。
const areChainEditorPropsEqual = (prev: ChainEditorProps, next: ChainEditorProps): boolean => {
    // labActive 缺省视为前台；只有显式 false（后台保活标签）才跳过父级重渲染。
    if (
        prev.labActive === false &&
        next.labActive === false &&
        prev.externalImportToken === next.externalImportToken &&
        prev.sectionsRevision === next.sectionsRevision &&
        prev.agentOpenToken === next.agentOpenToken
    ) {
        return true;
    }
    const prevKeys = Object.keys(prev) as (keyof ChainEditorProps)[];
    const nextKeys = Object.keys(next) as (keyof ChainEditorProps)[];
    if (prevKeys.length !== nextKeys.length) return false;
    for (const key of prevKeys) {
        if (!Object.is(prev[key], next[key])) return false;
    }
    return true;
};

export const ChainEditor = React.memo(ChainEditorInner, areChainEditorPropsEqual);
