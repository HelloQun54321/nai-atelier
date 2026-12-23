import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Plus, Sparkles, WandSparkles } from 'lucide-react';
import type { LocalGenItem, PromptChain } from '../../types';
import { t, useLanguage } from '../../services/i18n';
import type { ComicStoryboardAiConfig } from '../../services/promptAgent';
import type { ComicCustomAsset, ComicCustomAssetKind } from '../../services/comic/comicAssets';
import type { ComicFontCatalogState } from '../../services/comic/comicFonts';
import type { ComicAiZonePlan } from '../../services/comic/comicAiPageEngine';
import type { ComicBubbleCandidate } from '../../services/comic/comicBubbleDetector';
import type { ComicInpaintDraft } from '../../services/comic/comicInpaintEngine';
import type {
  ComicAiGuidePanel,
  ComicAiPagePlan,
  ComicBubbleItem,
  ComicCreationMode,
  ComicImageLayerItem,
  ComicPageDraft,
  ComicPanel,
  ComicSelection,
  ComicStickerItem,
  ComicTextItem,
} from '../../services/comic/comicTypes';
import { SegmentedControl } from '../DesignSystem';
import { HistoryImagePicker } from '../HistoryImagePicker';
import type { PromptTidyOptions } from '../PromptTidyActions';
import {
  buildStyleWarningTagMap,
  detectStyleCharacterTags,
  inspectStyleCharacterTags,
  type StyleCharacterHit,
} from '../../services/comic/comicStyleGuard';
import { formatGenerationCostLabel } from '../../services/anlasBudget';
import { getPanelTargetResolution } from '../../services/comic/comicGeometry';
import { evaluateAnchorGuard } from '../../services/comic/comicPromptBuilder';
import {
  comicStatusSummaryLabel,
  ComicGenerateBar,
  ComicMiniIconButton,
  type ComicInspectorTab,
} from './ComicInspectorShared';
import { ComicInspectorStyleTab } from './ComicInspectorStyleTab';
import { ComicInspectorAiPageTab } from './ComicInspectorAiPageTab';
import { ComicInspectorManualPanelTab } from './ComicInspectorManualPanelTab';
import { ComicInspectorLayersTab } from './ComicInspectorLayersTab';
import type { ComicCustomAssetMetadataPatch } from './ComicInspectorAssetLibrary';

export type { ComicInspectorTab } from './ComicInspectorShared';

interface ComicInspectorProps {
  draft: ComicPageDraft;
  aiZonePlan: ComicAiZonePlan;
  inpaintDraft: ComicInpaintDraft | null;
  bubbleCandidates: ComicBubbleCandidate[] | null;
  preserveGuideLayout: boolean;
  comparingOriginalAiImage: boolean;
  activeTab: ComicInspectorTab;
  selection: ComicSelection;
  chains: PromptChain[];
  generatingPanelId: string | null;
  batchGeneratingManual: boolean;
  batchProgressText: string;
  forceEmptySeed?: boolean;
  onForceEmptySeedChange?: (enabled: boolean) => void;
  planningAiStoryboard: boolean;
  aiStoryboardConfig: ComicStoryboardAiConfig | null;
  togglingAiCreativeDirect: boolean;
  generatingAiPage: boolean;
  detectingBubbles: boolean;
  inpaintingAiPage: boolean;
  aiGenerationStageText: string;
  generationStageText: string;
  estimatedCost: number;
  aiEstimatedCost: number;
  notify?: (message: string, type?: 'success' | 'error') => void;
  onSelectTab: (tab: ComicInspectorTab) => void;
  onChangeMode: (mode: ComicCreationMode) => void;
  onSelect: (selection: ComicSelection) => void;
  onQuickAddPanel: () => void;
  onUpdateDraft: (updater: (current: ComicPageDraft) => ComicPageDraft, commit?: boolean) => void;
  onUpdateAiPage: (updater: (aiPage: ComicAiPagePlan) => ComicAiPagePlan, commit?: boolean) => void;
  onTogglePreserveGuideLayout: (preserve: boolean) => void;
  onPlanAiStoryboard: () => void;
  onOpenAiConfigModal: () => void;
  onToggleAiCreativeDirect: () => void;
  onInitAiFromTemplate: () => void;
  onConvertBubbleAnchorsToVector: () => void;
  onAutoDetectWhiteBubbles: () => void;
  onToggleBubbleCandidate: (id: string) => void;
  onEditBubbleCandidateText: (id: string, text: string) => void;
  onBulkSelectBubbleCandidates: (mode: 'all' | 'with-text' | 'none') => void;
  onConfirmBubbleCandidates: () => void;
  onCancelBubbleCandidates: () => void;
  onToggleCompareOriginalAiImage: () => void;
  onRestoreOriginalAiImage: () => void;
  onOpenInpaint: (guidePanel?: ComicAiGuidePanel) => void;
  onCloseInpaint: () => void;
  onUpdateInpaintDraft: (updater: (current: ComicInpaintDraft) => ComicInpaintDraft) => void;
  onRunInpaint: () => void;
  onGenerateAiPage: () => void;
  onGenerateAiZone: (zoneIndex: 0 | 1) => void;
  onRestitchAiZones: () => void;
  onApplyStyleChain: (chain: PromptChain) => void;
  onUpdatePanel: (panelId: string, updater: (panel: ComicPanel) => ComicPanel, commit?: boolean) => void;
  onDuplicatePanel: (panelId: string) => void;
  onDeletePanel: (panelId: string) => void;
  onBringPanelOrder: (panelId: string, mode: 'front' | 'back') => void;
  onTogglePanelOverlay?: (panelId: string) => void;
  onTogglePanelBorderless?: (panelId: string) => void;
  onUploadImageToPanel?: (panelId: string, file: File) => void;
  panelHistoryRequestToken?: number;
  onGeneratePanel: (panelId: string) => void;
  onGenerateAllPanels: () => void;
  onCancelGeneration: () => void;
  onUpdateBubble: (id: string, updater: (item: ComicBubbleItem) => ComicBubbleItem, commit?: boolean) => void;
  onDeleteBubble: (id: string) => void;
  onUpdateText: (id: string, updater: (item: ComicTextItem) => ComicTextItem, commit?: boolean) => void;
  onDeleteText: (id: string) => void;
  onUpdateSticker: (id: string, updater: (item: ComicStickerItem) => ComicStickerItem, commit?: boolean) => void;
  onDeleteSticker: (id: string) => void;
  onQuickAddBubble?: () => void;
  onQuickAddText?: () => void;
  onQuickAddSticker?: () => void;
  onUpdateImageLayer: (id: string, updater: (item: ComicImageLayerItem) => ComicImageLayerItem, commit?: boolean) => void;
  onDeleteImageLayer: (id: string) => void;
  onMoveOverlayLayer?: (kind: 'bubble' | 'text' | 'sticker' | 'image', id: string, direction: 'up' | 'down') => void;
  onConvertSingleAnchorBubbleToVector: (target: { kind: 'ai-anchor'; anchorId: string } | { kind: 'panel-anchor'; panelId: string; anchorId: string }) => void;
  customAssets?: ComicCustomAsset[];
  onUploadCustomAssets?: (files: File[], kind: ComicCustomAssetKind, options?: { insertToCanvas?: boolean; applyToSelectedBubble?: boolean }) => void;
  onInsertCustomAsset?: (asset: ComicCustomAsset, targetBubbleId?: string) => void;
  onRenameCustomAsset?: (id: string, name: string) => void;
  onUpdateCustomAsset?: (id: string, patch: ComicCustomAssetMetadataPatch) => void;
  onDeleteCustomAsset?: (id: string) => void;
  onApplyTemporaryBubbleImage?: (bubbleId: string, file: File) => void;
  onImportImageFiles?: (files: File[], options?: { saveToLibrary?: boolean }) => void;
  onSaveImageLayerToLibrary?: (imageLayer: ComicImageLayerItem) => void;
  fontCatalog: ComicFontCatalogState;
  defaultFontId?: string | null;
  downloadingFontId: string | null;
  onDownloadFont: (id: string) => void;
  onUploadCustomFont: (fileOrFiles: File | File[]) => void;
  onRenameCustomFont?: (id: string, name: string) => void;
  onSetDefaultFont?: (fontId: string | null) => void;
  onDeleteFont: (id: string) => void;
}

export const ComicInspector: React.FC<ComicInspectorProps> = ({
  draft,
  aiZonePlan,
  inpaintDraft,
  bubbleCandidates,
  preserveGuideLayout,
  comparingOriginalAiImage,
  activeTab,
  selection,
  chains,
  generatingPanelId,
  batchGeneratingManual,
  batchProgressText,
  forceEmptySeed = false,
  onForceEmptySeedChange,
  planningAiStoryboard,
  aiStoryboardConfig,
  togglingAiCreativeDirect,
  generatingAiPage,
  detectingBubbles,
  inpaintingAiPage,
  aiGenerationStageText,
  generationStageText,
  estimatedCost,
  aiEstimatedCost,
  notify,
  onSelectTab,
  onChangeMode,
  onSelect,
  onQuickAddPanel,
  onUpdateDraft,
  onUpdateAiPage,
  onTogglePreserveGuideLayout,
  onPlanAiStoryboard,
  onOpenAiConfigModal,
  onToggleAiCreativeDirect,
  onConvertBubbleAnchorsToVector,
  onAutoDetectWhiteBubbles,
  onToggleBubbleCandidate,
  onEditBubbleCandidateText,
  onBulkSelectBubbleCandidates,
  onConfirmBubbleCandidates,
  onCancelBubbleCandidates,
  onToggleCompareOriginalAiImage,
  onRestoreOriginalAiImage,
  onOpenInpaint,
  onCloseInpaint,
  onUpdateInpaintDraft,
  onRunInpaint,
  onGenerateAiPage,
  onGenerateAiZone,
  onRestitchAiZones,
  onApplyStyleChain,
  onUpdatePanel,
  onDeletePanel,
  onBringPanelOrder,
  onUploadImageToPanel,
  panelHistoryRequestToken,
  onGeneratePanel,
  onGenerateAllPanels,
  onCancelGeneration,
  onUpdateBubble,
  onDeleteBubble,
  onUpdateText,
  onDeleteText,
  onUpdateSticker,
  onDeleteSticker,
  onQuickAddBubble,
  onQuickAddText,
  onQuickAddSticker,
  onUpdateImageLayer,
  onDeleteImageLayer,
  onMoveOverlayLayer,
  onConvertSingleAnchorBubbleToVector,
  customAssets = [],
  onUploadCustomAssets,
  onInsertCustomAsset,
  onRenameCustomAsset,
  onUpdateCustomAsset,
  onDeleteCustomAsset,
  onApplyTemporaryBubbleImage,
  onImportImageFiles,
  onSaveImageLayerToLibrary,
  fontCatalog,
  defaultFontId = null,
  downloadingFontId,
  onDownloadFont,
  onUploadCustomFont,
  onRenameCustomFont,
  onSetDefaultFont,
  onDeleteFont,
  onTogglePanelOverlay,
  onTogglePanelBorderless,
}) => {
  useLanguage();
  const [historyPickerOpen, setHistoryPickerOpen] = useState(false);

  const copyPrompt = (value: string, label: string) => {
    if (!value.trim()) {
      notify?.(t('{0}为空，无可复制内容', [label]), 'error');
      return;
    }
    void navigator.clipboard?.writeText(value);
    notify?.(t('已复制{0}', [label]), 'success');
  };

  const promptTidyOption = useMemo<PromptTidyOptions | undefined>(
    () => (notify ? { notify } : undefined),
    [notify],
  );

  useEffect(() => {
    if (panelHistoryRequestToken && panelHistoryRequestToken > 0) {
      setHistoryPickerOpen(true);
    }
  }, [panelHistoryRequestToken]);

  // 画风页折叠状态常驻于此，仅存组件内存，切换页签不丢失
  const [stylePositiveOpenOverride, setStylePositiveOpenOverride] = useState<boolean | null>(null);
  const [styleNegativeOpen, setStyleNegativeOpen] = useState(false);
  const [styleAdvancedOpen, setStyleAdvancedOpen] = useState(false);

  const positiveSyncHits = useMemo(() => detectStyleCharacterTags(draft.globalBasePrompt), [draft.globalBasePrompt]);
  const [positiveDictHits, setPositiveDictHits] = useState<{ prompt: string; hits: StyleCharacterHit[] } | null>(null);

  useEffect(() => {
    const prompt = draft.globalBasePrompt;
    if (!prompt.trim()) {
      setPositiveDictHits(null);
      return;
    }
    let cancelled = false;
    void inspectStyleCharacterTags(prompt).then(hits => {
      if (!cancelled) setPositiveDictHits({ prompt, hits });
    });
    return () => { cancelled = true; };
  }, [draft.globalBasePrompt]);

  const positiveWarningHits = positiveDictHits?.prompt === draft.globalBasePrompt ? positiveDictHits.hits : positiveSyncHits;
  const positiveWarningCount = positiveWarningHits.length;
  const positiveWarningTags = useMemo(() => buildStyleWarningTagMap(positiveWarningHits), [positiveWarningHits]);

  // 切换漫画页时清空手动折叠覆盖，回到方案 A 自动判断
  useEffect(() => {
    setStylePositiveOpenOverride(null);
  }, [draft.id]);

  // 防呆保护：混入非画风词（0 -> >0）时自动展开正面词，避免折叠态漏看提醒
  const previousPositiveWarningCountRef = useRef(positiveWarningCount);
  useEffect(() => {
    const previous = previousPositiveWarningCountRef.current;
    previousPositiveWarningCountRef.current = positiveWarningCount;
    if (previous === 0 && positiveWarningCount > 0) {
      setStylePositiveOpenOverride(null);
    }
  }, [positiveWarningCount]);

  const autoPositiveOpen = (!draft.styleChainId && !draft.globalBasePrompt.trim()) || positiveWarningCount > 0;
  const stylePositiveOpen = stylePositiveOpenOverride ?? autoPositiveOpen;

  const allCharacterChains = useMemo(
    () => chains.filter(item => item.type === 'character'),
    [chains],
  );

  // 分镜生图标签默认锚定当前选中的格，若当前未选格则自动显示第 1 格
  const activePanel = (selection?.kind === 'panel'
    ? draft.panels.find(item => item.id === selection.id)
    : selection?.kind === 'panel-anchor'
      ? draft.panels.find(item => item.id === selection.panelId)
      : undefined) || draft.panels[0];

  const handleSelectHistoryImage = (item: LocalGenItem) => {
    if (!activePanel) return;
    onUpdatePanel(activePanel.id, current => ({
      ...current,
      image: {
        url: item.imageUrl,
        historyId: item.id,
        width: item.params?.width,
        height: item.params?.height,
        offsetX: 0,
        offsetY: 0,
        scale: 1,
      },
    }), true);
    setHistoryPickerOpen(false);
  };

  const overlayCount = draft.bubbles.length + draft.texts.length + draft.stickers.length + (draft.imageLayers?.length ?? 0);

  const isManualMode = draft.creationMode === 'manual';
  const activePanelIndex = activePanel ? Math.max(0, draft.panels.findIndex(panel => panel.id === activePanel.id)) : 0;
  const activePanelResolution = activePanel ? getPanelTargetResolution(activePanel, draft.width, draft.height) : undefined;
  const activePanelGuard = activePanel ? evaluateAnchorGuard(activePanel.anchors) : undefined;
  const emptyPanelCount = draft.panels.filter(panel => !panel.image?.url).length;
  const hasGeneratedPanelImage = draft.panels.some(panel => Boolean(panel.image?.url));
  const hasGeneratedAiImage = Boolean(draft.aiPage.generatedPageImage?.url);
  const hasGeneratedImage = isManualMode ? hasGeneratedPanelImage : hasGeneratedAiImage;
  const canGenerateManualActive = Boolean(
    activePanel && (draft.globalBasePrompt.trim() || activePanel.prompt.trim() || activePanel.anchors.length > 0),
  );
  const canGenerateManualBatch = Boolean(
    draft.globalBasePrompt.trim()
    || draft.panels.some(panel => panel.prompt.trim() || panel.anchors.length > 0),
  );
  const canGenerateAi = Boolean(draft.globalBasePrompt.trim() || draft.aiPage.anchors.some(anchor => anchor.enabled));
  const aiZoneWarningText = aiZonePlan.zones.length > 1
    ? `${t('自动分半页生成')}：2 × ${t('免费档')}`
    : aiEstimatedCost > 0 && aiZonePlan.zones[0]
      ? `${aiZonePlan.zones[0].resolution.width}×${aiZonePlan.zones[0].resolution.height} ${t('超出免费规格')}`
      : undefined;
  const panelNumber = activePanelIndex + 1;
  const primaryLabel = isManualMode
    ? activeTab === 'layers' && activePanel?.image?.url
      ? t('重新生成第 {0} 格', [panelNumber])
      : t('生成第 {0} 格', [panelNumber])
    : activeTab === 'layers' && hasGeneratedAiImage
      ? t('重新生成整页')
      : t('生成整页');
  const generating = isManualMode
    ? Boolean(generatingPanelId && activePanel && generatingPanelId === activePanel.id) || batchGeneratingManual
    : generatingAiPage;
  const generateDisabled = isManualMode
    ? Boolean(generatingPanelId) || activePanelGuard?.level === 'hard-exceeded' || !canGenerateManualActive || !activePanel
    : Boolean(generatingPanelId) || generatingAiPage || aiZonePlan.overallLevel === 'hard-exceeded' || !canGenerateAi;
  const generateProgressText = isManualMode
    ? batchProgressText || generationStageText || t('生成中…')
    : aiGenerationStageText || generationStageText || t('整页生成中…');
  const generateWarningText = isManualMode
    ? !activePanel
      ? t('请先新建分镜格')
      : !canGenerateManualActive
        ? t('请先填写全页画风或本格画面描述')
        : estimatedCost > 0 && activePanelResolution
          ? t('{0}×{1} 超出免费规格', [activePanelResolution.width, activePanelResolution.height])
          : undefined
    : !canGenerateAi
      ? t('请先填写全页画风或编排定位点')
      : aiZoneWarningText;
  const generateSecondary = isManualMode && draft.panels.length > 1
    ? {
        label: emptyPanelCount > 0 ? t('生成剩余 {0} 格', [emptyPanelCount]) : t('全部重新生成'),
        title: emptyPanelCount > 0 ? t('依次生成剩余 {0} 格', [emptyPanelCount]) : t('依次重新生成全部 {0} 格', [draft.panels.length]),
        disabled: Boolean(generatingPanelId) || !canGenerateManualBatch,
        onClick: onGenerateAllPanels,
      }
    : undefined;
  const guideAction = activeTab === 'style'
    ? { label: t('下一步：分镜'), onClick: () => onSelectTab('panel') }
    : activeTab === 'panel'
      ? hasGeneratedImage
        ? { label: t('下一步：后期'), onClick: () => onSelectTab('layers') }
        : undefined
      : { label: t('回到分镜'), onClick: () => onSelectTab('panel') };
  const handlePrimaryGenerate = () => {
    if (isManualMode) {
      if (activePanel) onGeneratePanel(activePanel.id);
    } else {
      onGenerateAiPage();
    }
  };

  return (
    <aside className="appearance-panel flex h-full w-full flex-col overflow-hidden border-l border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900">
      {/* 顶部步骤栏（规格 §1.2：画风 / 分镜 / 嵌字） */}
      <div className="flex-none px-3 pt-3 pb-2">
        <SegmentedControl<ComicInspectorTab>
          mode="tabs"
          size="sm"
          ariaLabel={t('漫画创作步骤')}
          value={activeTab}
          onChange={onSelectTab}
          className="w-full [&>button]:min-w-0 [&>button]:flex-1"
          options={[
            { value: 'style', label: t('设定') },
            { value: 'panel', label: t('分镜') },
            { value: 'layers', label: t('后期') },
          ]}
        />
      </div>

      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
        {/* 上下文条：仅逐格分镜模式显示，整行专供格号切换 */}
        {activeTab === 'panel' && draft.creationMode === 'manual' && (
          <div className="flex h-11 flex-none items-center gap-1 border-b border-gray-200/70 px-3 dark:border-gray-800/70">
            <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {draft.panels.map((panel, index) => {
                const isActive = activePanel?.id === panel.id;
                const hasImg = Boolean(panel.image?.url);
                return (
                  <button
                    key={panel.id}
                    type="button"
                    aria-label={t('切换到第 {0} 格', [index + 1])}
                    aria-pressed={isActive}
                    onClick={() => onSelect({ kind: 'panel', id: panel.id })}
                    className={`relative inline-flex h-7 min-w-7 flex-none items-center justify-center rounded-lg px-1.5 text-xs font-semibold tabular-nums transition-colors ${
                      isActive
                        ? 'bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200 dark:bg-indigo-950/40 dark:text-indigo-300 dark:ring-indigo-800/60'
                        : 'text-gray-500 hover:bg-gray-100 hover:text-gray-900 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-gray-200'
                    }`}
                  >
                    <span>{index + 1}</span>
                    {hasImg && (
                      <span aria-hidden="true" className="absolute right-0.5 top-0.5 h-1.5 w-1.5 rounded-full bg-emerald-500" />
                    )}
                  </button>
                );
              })}
              <ComicMiniIconButton label={t('新增分镜格')} onClick={onQuickAddPanel}>
                <Plus />
              </ComicMiniIconButton>
            </div>
          </div>
        )}

        {activeTab === 'style' && (
          <ComicInspectorStyleTab
            draft={draft}
            chains={chains}
            forceEmptySeed={forceEmptySeed}
            onForceEmptySeedChange={onForceEmptySeedChange}
            notify={notify}
            onApplyStyleChain={onApplyStyleChain}
            onUpdateDraft={onUpdateDraft}
            onChangeMode={onChangeMode}
            positiveWarningTags={positiveWarningTags}
            positiveWarningCount={positiveWarningCount}
            positiveOpen={stylePositiveOpen}
            onPositiveOpenChange={open => setStylePositiveOpenOverride(open)}
            negativeOpen={styleNegativeOpen}
            onNegativeOpenChange={setStyleNegativeOpen}
            advancedOpen={styleAdvancedOpen}
            onAdvancedOpenChange={setStyleAdvancedOpen}
          />
        )}

        {activeTab === 'panel' && draft.creationMode === 'ai-page' && (
          <ComicInspectorAiPageTab
            draft={draft}
            aiZonePlan={aiZonePlan}
            inpaintDraft={inpaintDraft}
            bubbleCandidates={bubbleCandidates}
            preserveGuideLayout={preserveGuideLayout}
            comparingOriginalAiImage={comparingOriginalAiImage}
            selection={selection}
            allCharacterChains={allCharacterChains}
            customAssets={customAssets}
            generatingPanelId={generatingPanelId}
            planningAiStoryboard={planningAiStoryboard}
            aiStoryboardConfig={aiStoryboardConfig}
            togglingAiCreativeDirect={togglingAiCreativeDirect}
            generatingAiPage={generatingAiPage}
            detectingBubbles={detectingBubbles}
            inpaintingAiPage={inpaintingAiPage}
            aiGenerationStageText={aiGenerationStageText}
            copyPrompt={copyPrompt}
            onSelect={onSelect}
            onUpdateDraft={onUpdateDraft}
            onUpdateAiPage={onUpdateAiPage}
            onTogglePreserveGuideLayout={onTogglePreserveGuideLayout}
            onPlanAiStoryboard={onPlanAiStoryboard}
            onOpenAiConfigModal={onOpenAiConfigModal}
            onToggleAiCreativeDirect={onToggleAiCreativeDirect}
            onConvertBubbleAnchorsToVector={onConvertBubbleAnchorsToVector}
            onAutoDetectWhiteBubbles={onAutoDetectWhiteBubbles}
            onToggleBubbleCandidate={onToggleBubbleCandidate}
            onEditBubbleCandidateText={onEditBubbleCandidateText}
            onBulkSelectBubbleCandidates={onBulkSelectBubbleCandidates}
            onConfirmBubbleCandidates={onConfirmBubbleCandidates}
            onCancelBubbleCandidates={onCancelBubbleCandidates}
            onToggleCompareOriginalAiImage={onToggleCompareOriginalAiImage}
            onRestoreOriginalAiImage={onRestoreOriginalAiImage}
            onOpenInpaint={onOpenInpaint}
            onCloseInpaint={onCloseInpaint}
            onUpdateInpaintDraft={onUpdateInpaintDraft}
            onRunInpaint={onRunInpaint}
            onGenerateAiZone={onGenerateAiZone}
            onRestitchAiZones={onRestitchAiZones}
            onConvertSingleAnchorBubbleToVector={onConvertSingleAnchorBubbleToVector}
          />
        )}

        {activeTab === 'panel' && draft.creationMode === 'manual' && (
          <ComicInspectorManualPanelTab
            draft={draft}
            activePanel={activePanel}
            selection={selection}
            allCharacterChains={allCharacterChains}
            customAssets={customAssets}
            promptTidyOption={promptTidyOption}
            copyPrompt={copyPrompt}
            onSelect={onSelect}
            onQuickAddPanel={onQuickAddPanel}
            onUpdatePanel={onUpdatePanel}
            onDeletePanel={onDeletePanel}
            onBringPanelOrder={onBringPanelOrder}
            onUploadImageToPanel={onUploadImageToPanel}
            onOpenHistoryPicker={() => setHistoryPickerOpen(true)}
            onTogglePanelOverlay={onTogglePanelOverlay}
            onTogglePanelBorderless={onTogglePanelBorderless}
            onConvertSingleAnchorBubbleToVector={onConvertSingleAnchorBubbleToVector}
          />
        )}

        {activeTab === 'layers' && (
          <ComicInspectorLayersTab
            draft={draft}
            selection={selection}
            overlayCount={overlayCount}
            customAssets={customAssets}
            fontCatalog={fontCatalog}
            defaultFontId={defaultFontId}
            downloadingFontId={downloadingFontId}
            bubbleCandidates={bubbleCandidates}
            detectingBubbles={detectingBubbles}
            onAutoDetectWhiteBubbles={onAutoDetectWhiteBubbles}
            onToggleBubbleCandidate={onToggleBubbleCandidate}
            onEditBubbleCandidateText={onEditBubbleCandidateText}
            onBulkSelectBubbleCandidates={onBulkSelectBubbleCandidates}
            onConfirmBubbleCandidates={onConfirmBubbleCandidates}
            onCancelBubbleCandidates={onCancelBubbleCandidates}
            onSelect={onSelect}
            onUpdateDraft={onUpdateDraft}
            onUpdateBubble={onUpdateBubble}
            onDeleteBubble={onDeleteBubble}
            onUpdateText={onUpdateText}
            onDeleteText={onDeleteText}
            onUpdateSticker={onUpdateSticker}
            onDeleteSticker={onDeleteSticker}
            onQuickAddBubble={onQuickAddBubble}
            onQuickAddText={onQuickAddText}
            onQuickAddSticker={onQuickAddSticker}
            onUpdateImageLayer={onUpdateImageLayer}
            onDeleteImageLayer={onDeleteImageLayer}
            onMoveOverlayLayer={onMoveOverlayLayer}
            onUploadCustomAssets={onUploadCustomAssets}
            onInsertCustomAsset={onInsertCustomAsset}
            onRenameCustomAsset={onRenameCustomAsset}
            onUpdateCustomAsset={onUpdateCustomAsset}
            onDeleteCustomAsset={onDeleteCustomAsset}
            onApplyTemporaryBubbleImage={onApplyTemporaryBubbleImage}
            onImportImageFiles={onImportImageFiles}
            onSaveImageLayerToLibrary={onSaveImageLayerToLibrary}
            onDownloadFont={onDownloadFont}
            onUploadCustomFont={onUploadCustomFont}
            onRenameCustomFont={onRenameCustomFont}
            onSetDefaultFont={onSetDefaultFont}
            onDeleteFont={onDeleteFont}
          />
        )}
      </div>

      <ComicGenerateBar
        primaryLabel={primaryLabel}
        primaryIcon={isManualMode
          ? <WandSparkles className="h-4 w-4 flex-none" aria-hidden="true" />
          : <Sparkles className="h-4 w-4 shrink-0" aria-hidden="true" />}
        cost={isManualMode ? estimatedCost : aiEstimatedCost}
        costLabel={isManualMode
          ? formatGenerationCostLabel(estimatedCost, draft.v5Model)
          : aiEstimatedCost > 0 ? formatGenerationCostLabel(aiEstimatedCost, draft.v5Model) : undefined}
        generating={generating}
        progressText={generateProgressText}
        disabled={generateDisabled}
        onPrimary={handlePrimaryGenerate}
        onStop={onCancelGeneration}
        statusSummary={comicStatusSummaryLabel(draft)}
        onClickStatusSummary={() => onSelectTab('style')}
        warningText={generateWarningText}
        secondary={generateSecondary}
        guideAction={guideAction}
      />

      <HistoryImagePicker
        open={historyPickerOpen}
        allowImportParams={false}
        onClose={() => setHistoryPickerOpen(false)}
        onSelect={item => handleSelectHistoryImage(item)}
      />
    </aside>
  );
};
