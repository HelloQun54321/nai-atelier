import type { ComicActionPreview } from '../../services/comic/comicTypes';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { RefreshCw, WandSparkles } from 'lucide-react';
import type { LocalGenItem, PromptChain } from '../../types';
import { t, useLanguage } from '../../services/i18n';
import type { ComicFontCatalogState } from '../../services/comic/comicFonts';
import type { ComicInpaintModelStatus } from '../../services/comicInpaintService';
import type {
  ComicBookCastMember,
  ComicBubbleItem,
  ComicDialogueMode,
  ComicPageDraft,
  ComicPanel,
  ComicSelection,
  ComicTextItem,
  ComicTool,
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
import { planComicPageZones } from '../../services/comic/comicPageEngine';
import {
  ComicGenerateBar,
  type ComicInspectorTab,
} from './ComicInspectorShared';
import { ComicInspectorStyleTab } from './ComicInspectorStyleTab';
import type { ComicBreakoutActions } from './ComicBreakoutControls';
import type { ComicPanelActionsProps } from './ComicPanelActions';
import { ComicInspectorManualPanelTab } from './ComicInspectorManualPanelTab';
import { ComicInspectorLayersTab } from './ComicInspectorLayersTab';

export type { ComicInspectorTab } from './ComicInspectorShared';

interface ComicInspectorProps extends ComicPanelActionsProps {
  breakoutActions?: ComicBreakoutActions;
  draft: ComicPageDraft;
  activeTab: ComicInspectorTab;
  selection: ComicSelection;
  chains: PromptChain[];
  activeTool: ComicTool;
  brushColor: string;
  brushSize: number;
  generatingMode: 'page' | 'panel' | 'breakout' | null;
  generatingPanelId: string | null;
  generationStageText: string;
  estimatedCost: number;
  generationOptions?: React.ReactNode;
  breakoutCost?: number;
  forceEmptySeed?: boolean;
  onForceEmptySeedChange?: (enabled: boolean) => void;
  notify?: (message: string, type?: 'success' | 'error') => void;
  bookCastMembers?: ComicBookCastMember[];
  onSelectTab: (tab: ComicInspectorTab) => void;
  onSelect: (selection: ComicSelection) => void;
  onQuickAddPanel: () => void;
  onUpdateDraft: (updater: (current: ComicPageDraft) => ComicPageDraft, commit?: boolean) => void;
  onDialogueModeChange: (mode: ComicDialogueMode) => void;
  onApplyStyleChain: (chain: PromptChain) => void;
  onUpdatePanel: (panelId: string, updater: (panel: ComicPanel) => ComicPanel, commit?: boolean) => void;
  onDeletePanel: (panelId: string) => void;
  onBringPanelOrder: (panelId: string, mode: 'front' | 'back') => void;
  onTogglePanelOverlay?: (panelId: string) => void;
  onTogglePanelBorderless?: (panelId: string) => void;
  onBeginPanelSliderEdit?: () => void;
  onCommitPanelSliderEdit?: (panelId: string) => void;
  onGeneratePage: () => void;
  onRedrawPanel: (panelId: string, strength: number) => void;
  onGenerationPreview?: (target: ComicActionPreview | null) => void;
  onUploadPageImage: (file: File) => void;
  onSelectPageHistoryImage: (item: LocalGenItem) => void;
  onRestoreOriginalPageImage: () => void;
  onClearPageImage: () => void;
  onCancelGeneration: () => void;
  onUpdateBubble: (id: string, updater: (item: ComicBubbleItem) => ComicBubbleItem, commit?: boolean) => void;
  onDuplicateBubble?: (id: string) => void;
  onDeleteBubble: (id: string) => void;
  onUpdateText: (id: string, updater: (item: ComicTextItem) => ComicTextItem, commit?: boolean) => void;
  onDuplicateText?: (textId: string) => void;
  onDeleteText: (id: string) => void;
  onMoveOverlayLayer?: (kind: 'bubble' | 'text' | 'sticker' | 'image', id: string, direction: 'up' | 'down') => void;
  onConvertBubbleToAnchor?: (id: string) => void;
  onConvertAllBubblesToAnchors?: () => void;
  fontCatalog: ComicFontCatalogState;
  defaultFontId?: string | null;
  downloadingFontId: string | null;
  onDownloadFont: (id: string) => void;
  onUploadCustomFont: (fileOrFiles: File | File[]) => void;
  onRenameCustomFont?: (id: string, name: string) => void;
  onSetDefaultFont?: (fontId: string | null) => void;
  onDeleteFont: (id: string) => void;
  onBrushColorChange: (color: string) => void;
  onBrushSizeChange: (size: number) => void;
  onSelectTool: (tool: ComicTool) => void;
  onClearBrushStrokes: () => void;
  autoAddTextAfterClean?: boolean;
  onAutoAddTextAfterCleanChange?: (enabled: boolean) => void;
  cleaningInProgress?: boolean;
  lamaStatus?: ComicInpaintModelStatus | null;
  onStartLamaDownload?: () => void;
  onPauseLamaDownload?: () => void;
  onDeleteLamaModel?: () => void;
}

export const ComicInspector: React.FC<ComicInspectorProps> = ({
  draft,
  activeTab,
  selection,
  chains,
  activeTool,
  brushColor,
  brushSize,
  generatingMode,
  generatingPanelId,
  generationStageText,
  estimatedCost,
  generationOptions,
  breakoutCost = 0,
  forceEmptySeed = false,
  onForceEmptySeedChange,
  notify,
  bookCastMembers,
  onSelectTab,
  onSelect,
  onQuickAddPanel,
  onUpdateDraft,
  onDialogueModeChange,
  onApplyStyleChain,
  onSetPanelBleed,
  onAddBreakout,
  breakoutActions,
  onUpdatePanel,
  onDeletePanel,
  onBringPanelOrder,
  onTogglePanelOverlay,
  onTogglePanelBorderless,
  onBeginPanelSliderEdit,
  onCommitPanelSliderEdit,
  onGeneratePage,
  onRedrawPanel,
  onGenerationPreview,
  onUploadPageImage,
  onSelectPageHistoryImage,
  onRestoreOriginalPageImage,
  onClearPageImage,
  onCancelGeneration,
  onUpdateBubble,
  onDuplicateBubble,
  onDeleteBubble,
  onUpdateText,
  onDuplicateText,
  onDeleteText,
  onMoveOverlayLayer,
  onConvertBubbleToAnchor,
  onConvertAllBubblesToAnchors,
  fontCatalog,
  defaultFontId = null,
  downloadingFontId,
  onDownloadFont,
  onUploadCustomFont,
  onRenameCustomFont,
  onSetDefaultFont,
  onDeleteFont,
  onBrushColorChange,
  onBrushSizeChange,
  onSelectTool,
  onClearBrushStrokes,
  autoAddTextAfterClean,
  onAutoAddTextAfterCleanChange,
  cleaningInProgress,
  lamaStatus,
  onStartLamaDownload,
  onPauseLamaDownload,
  onDeleteLamaModel,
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

  // 仅当既没有风格串也没有正面词时才默认展开输入；检出非画风词时保持折叠，由折叠行琥珀徽标提示
  const autoPositiveOpen = !draft.styleChainId && !draft.globalBasePrompt.trim();
  const stylePositiveOpen = stylePositiveOpenOverride ?? autoPositiveOpen;

  const allCharacterChains = useMemo(
    () => chains.filter(item => item.type === 'character'),
    [chains],
  );

  // 当前选中分镜格或格内锚点优先；画布清空选择时回退到本页上一选中格，再回退到首格（仅 0 格时为空）。
  const selectedBreakout = selection?.kind === 'breakout'
    ? draft.aiPage.breakoutLayers?.find(layer => layer.id === selection.id)
    : undefined;
  const selectedPanel = selection?.kind === 'panel'
    ? draft.panels.find(item => item.id === selection.id)
    : selection?.kind === 'panel-anchor'
      ? draft.panels.find(item => item.id === selection.panelId)
      : selectedBreakout && draft.panels.find(item => item.id === selectedBreakout.homePanelId);
  const selectedPanelId = selectedPanel?.id;
  const [lastSelectedPanel, setLastSelectedPanel] = useState<{ pageId: string; panelId: string } | null>(null);
  useEffect(() => {
    if (!selectedPanelId) return;
    setLastSelectedPanel(prev => (
      prev?.pageId === draft.id && prev.panelId === selectedPanelId
        ? prev
        : { pageId: draft.id, panelId: selectedPanelId }
    ));
  }, [draft.id, selectedPanelId]);
  const rememberedPanel = lastSelectedPanel?.pageId === draft.id
    ? draft.panels.find(item => item.id === lastSelectedPanel.panelId)
    : undefined;
  const activePanel = selectedPanel ?? rememberedPanel ?? draft.panels[0];

  const handleSelectHistoryImage = (item: LocalGenItem) => {
    onSelectPageHistoryImage(item);
    setHistoryPickerOpen(false);
  };

  const hasPageImage = Boolean(draft.aiPage?.generatedPageImage?.url);
  const hasOriginalPageImage = Boolean(
    draft.aiPage?.originalGeneratedPageImage?.url
    && draft.aiPage.originalGeneratedPageImage.url !== draft.aiPage.generatedPageImage?.url,
  );
  const canGenerate = Boolean(
    draft.globalBasePrompt.trim()
    || draft.panels.some(panel => (
      panel.prompt.trim()
      || panel.anchors.some(anchor => anchor.enabled && (anchor.prompt.trim() || anchor.bubbleText?.trim()))
    )),
  );
  const pagePlan = useMemo(() => planComicPageZones(draft), [draft]);
  const pageZoneHardExceeded = pagePlan.overallLevel === 'hard-exceeded';
  const generating = Boolean(generatingMode);
  const missingFrames = draft.aiPage.layoutLockMode !== 'txt2img' && pagePlan.totalPanels === 0;
  const editingBreakout = selection?.kind === 'breakout';
  const regenerateBreakout = selectedBreakout && selectedPanel && breakoutActions
    ? () => breakoutActions.onRegenerateBreakout(selectedBreakout)
    : undefined;
  // 撤销或删除画格后，失去所属格的前景不能回退成整页生成。
  const generateDisabled = generating || (editingBreakout ? !regenerateBreakout : !canGenerate || pageZoneHardExceeded || missingFrames);
  const pageAction = hasPageImage ? t('重新生成整页') : t('生成整页');
  const primaryLabel = editingBreakout ? t('重新生成破格前景') : pageAction;
  const requestCount = editingBreakout ? 1 : pagePlan.zones.length;
  const PrimaryIcon = editingBreakout ? RefreshCw : WandSparkles;
  const primaryCost = editingBreakout ? breakoutCost : estimatedCost;
  const generateProgressText = generationStageText || t('生成中…');
  const generateDisabledReason = missingFrames
    ? t('当前页面还没有分镜格')
    : pageZoneHardExceeded
    ? t('分镜或定位点过多（超过 24 槽上限），请先减少定位点')
    : (canGenerate ? undefined : t('请先填写全页画风或分镜描述'));

  // 只清理当前按钮发起的预览，避免鼠标移入另一按钮后被原按钮的失焦事件打断。
  const previewButton = useRef<HTMLButtonElement | null>(null);
  const clearPreview = useCallback(() => {
    if (!previewButton.current) return;
    previewButton.current = null;
    onGenerationPreview?.(null);
  }, [onGenerationPreview]);
  useEffect(() => {
    window.addEventListener('blur', clearPreview);
    return () => {
      window.removeEventListener('blur', clearPreview);
      clearPreview();
    };
  }, [clearPreview, draft.id, activeTab, activePanel?.id, selection?.kind, selection?.id, generating, hasPageImage, generateDisabled]);

  const previewEvents = (target: ComicActionPreview): React.DOMAttributes<HTMLButtonElement> => {
    if (!onGenerationPreview || generating) return {};
    const show = ({ currentTarget }: React.SyntheticEvent<HTMLButtonElement>) => {
      if (currentTarget.disabled || previewButton.current === currentTarget) return;
      previewButton.current = currentTarget;
      onGenerationPreview(target);
    };
    const hide = ({ currentTarget }: React.SyntheticEvent<HTMLButtonElement>) => {
      if (previewButton.current === currentTarget) clearPreview();
    };
    return {
      onMouseEnter: show, onMouseLeave: hide,
      onFocus: show, onBlur: hide,
      onPointerEnter: event => { if (event.pointerType !== 'touch') show(event); },
      onPointerDown: show, onPointerUp: hide, onPointerCancel: hide, onPointerLeave: hide,
      onKeyDown: event => { if (event.key === 'Escape') hide(event); },
      onClickCapture: hide,
    };
  };

  return (
    <aside className="comic-inspector appearance-panel flex h-full w-full flex-col overflow-hidden md:border-r border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900">
      {/* 顶部步骤栏（设定 / 分镜 / 后期） */}
      <div className="flex-none px-3 pt-2.5 pb-2">
        <SegmentedControl<ComicInspectorTab>
          mode="tabs"
          size="md"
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
        {activeTab === 'style' && (
          <ComicInspectorStyleTab
            draft={draft}
            chains={chains}
            forceEmptySeed={forceEmptySeed}
            onForceEmptySeedChange={onForceEmptySeedChange}
            notify={notify}
            onApplyStyleChain={onApplyStyleChain}
            onUpdateDraft={onUpdateDraft}
            onDialogueModeChange={onDialogueModeChange}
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

        {activeTab === 'panel' && (
          <ComicInspectorManualPanelTab
            draft={draft}
            activePanel={activePanel}
            selection={selection}
            allCharacterChains={allCharacterChains}
            bookCastMembers={bookCastMembers}
            promptTidyOption={promptTidyOption}
            copyPrompt={copyPrompt}
            hasPageImage={hasPageImage}
            hasOriginalPageImage={hasOriginalPageImage}
            generating={generating}
            generatingPanelId={generatingPanelId}
            onSelect={onSelect}
            onQuickAddPanel={onQuickAddPanel}
            onSetPanelBleed={onSetPanelBleed}
            onAddBreakout={onAddBreakout}
            breakoutActions={breakoutActions && { ...breakoutActions, deleteEvents: breakoutId => previewEvents({ breakoutId, danger: true }) }}
            deletePreviewEvents={activePanel ? previewEvents({ panelId: activePanel.id, danger: true }) : undefined}
            onUpdatePanel={onUpdatePanel}
            onDeletePanel={onDeletePanel}
            onBringPanelOrder={onBringPanelOrder}
            onRedrawPanel={onRedrawPanel}
            generationOptions={generationOptions}
            redrawPreviewEvents={activePanel && hasPageImage ? previewEvents({ panelId: activePanel.id }) : undefined}
            onClearPreview={clearPreview}
            onUploadPageImage={onUploadPageImage}
            onOpenPageHistoryPicker={() => setHistoryPickerOpen(true)}
            onRestoreOriginalPageImage={onRestoreOriginalPageImage}
            onClearPageImage={onClearPageImage}
            onTogglePanelOverlay={onTogglePanelOverlay}
            onTogglePanelBorderless={onTogglePanelBorderless}
            onBeginPanelSliderEdit={onBeginPanelSliderEdit}
            onCommitPanelSliderEdit={onCommitPanelSliderEdit}
          />
        )}

        {activeTab === 'layers' && (
          <ComicInspectorLayersTab
            draft={draft}
            dialogueMode={draft.dialogueMode}
            selection={selection}
            activeTool={activeTool}
            brushColor={brushColor}
            brushSize={brushSize}
            onBrushColorChange={onBrushColorChange}
            onBrushSizeChange={onBrushSizeChange}
            onSelectTool={onSelectTool}
            onClearBrushStrokes={onClearBrushStrokes}
            hasPageImage={hasPageImage}
            autoAddTextAfterClean={autoAddTextAfterClean}
            onAutoAddTextAfterCleanChange={onAutoAddTextAfterCleanChange}
            cleaningInProgress={cleaningInProgress}
            lamaStatus={lamaStatus}
            onStartLamaDownload={onStartLamaDownload}
            onPauseLamaDownload={onPauseLamaDownload}
            onDeleteLamaModel={onDeleteLamaModel}
            fontCatalog={fontCatalog}
            defaultFontId={defaultFontId}
            downloadingFontId={downloadingFontId}
            onSelect={onSelect}
            onUpdateBubble={onUpdateBubble}
            onDuplicateBubble={onDuplicateBubble}
            onDeleteBubble={onDeleteBubble}
            onUpdateText={onUpdateText}
            onDuplicateText={onDuplicateText}
            onDeleteText={onDeleteText}
            onMoveOverlayLayer={onMoveOverlayLayer}
            onConvertBubbleToAnchor={onConvertBubbleToAnchor}
            onConvertAllBubblesToAnchors={onConvertAllBubblesToAnchors}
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
        generationOptions={generationOptions}
        requestCount={requestCount}
        primaryIcon={<PrimaryIcon className="h-4 w-4 flex-none" aria-hidden="true" />}
        cost={primaryCost}
        costLabel={primaryCost > 0 ? formatGenerationCostLabel(primaryCost, draft.v5Model, false) : undefined}
        generating={generating}
        progressText={generateProgressText}
        disabled={generateDisabled}
        onPrimary={editingBreakout ? regenerateBreakout : onGeneratePage}
        previewEvents={previewEvents(selectedBreakout ? { breakoutId: selectedBreakout.id } : 'page')}
        onStop={onCancelGeneration}
        warningText={editingBreakout ? undefined : generateDisabledReason}
        showWarningText={!editingBreakout && pageZoneHardExceeded}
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
