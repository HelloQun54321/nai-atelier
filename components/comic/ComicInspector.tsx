import React, { useEffect, useMemo, useState } from 'react';
import { Plus, WandSparkles } from 'lucide-react';
import type { LocalGenItem, PromptChain } from '../../types';
import { t, useLanguage } from '../../services/i18n';
import type { ComicFontCatalogState } from '../../services/comic/comicFonts';
import type {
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
import { getPanelTargetResolution } from '../../services/comic/comicGeometry';
import { evaluateAnchorGuard } from '../../services/comic/comicPromptBuilder';
import {
  COMIC_ACTIVE_CONTROL_CLASS,
  COMIC_CONTROL_PROPS,
  ComicGenerateBar,
  ComicMiniIconButton,
  type ComicInspectorTab,
} from './ComicInspectorShared';
import { ComicInspectorStyleTab } from './ComicInspectorStyleTab';
import { ComicInspectorManualPanelTab } from './ComicInspectorManualPanelTab';
import { ComicInspectorLayersTab } from './ComicInspectorLayersTab';

export type { ComicInspectorTab } from './ComicInspectorShared';

interface ComicInspectorProps {
  draft: ComicPageDraft;
  activeTab: ComicInspectorTab;
  selection: ComicSelection;
  chains: PromptChain[];
  activeTool: ComicTool;
  brushColor: string;
  brushSize: number;
  generatingPanelId: string | null;
  generationStageText: string;
  estimatedCost: number;
  forceEmptySeed?: boolean;
  onForceEmptySeedChange?: (enabled: boolean) => void;
  notify?: (message: string, type?: 'success' | 'error') => void;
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
  onUploadImageToPanel?: (panelId: string, file: File) => void;
  panelHistoryRequestToken?: number;
  onGeneratePanel: (panelId: string) => void;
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
}

export const ComicInspector: React.FC<ComicInspectorProps> = ({
  draft,
  activeTab,
  selection,
  chains,
  activeTool,
  brushColor,
  brushSize,
  generatingPanelId,
  generationStageText,
  estimatedCost,
  forceEmptySeed = false,
  onForceEmptySeedChange,
  notify,
  onSelectTab,
  onSelect,
  onQuickAddPanel,
  onUpdateDraft,
  onDialogueModeChange,
  onApplyStyleChain,
  onUpdatePanel,
  onDeletePanel,
  onBringPanelOrder,
  onTogglePanelOverlay,
  onTogglePanelBorderless,
  onBeginPanelSliderEdit,
  onCommitPanelSliderEdit,
  onUploadImageToPanel,
  panelHistoryRequestToken,
  onGeneratePanel,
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

  // 仅当既没有风格串也没有正面词时才默认展开输入；检出非画风词时保持折叠，由折叠行琥珀徽标提示
  const autoPositiveOpen = !draft.styleChainId && !draft.globalBasePrompt.trim();
  const stylePositiveOpen = stylePositiveOpenOverride ?? autoPositiveOpen;

  const allCharacterChains = useMemo(
    () => chains.filter(item => item.type === 'character'),
    [chains],
  );

  // 仅当前选中分镜格或格内锚点时指向目标格；单满页格可直接指向唯一格，多格未选中时不静默回退第 1 格
  const selectedPanel = selection?.kind === 'panel'
    ? draft.panels.find(item => item.id === selection.id)
    : selection?.kind === 'panel-anchor'
      ? draft.panels.find(item => item.id === selection.panelId)
      : undefined;
  const activePanel = selectedPanel || (draft.panels.length === 1 ? draft.panels[0] : undefined);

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

  const activePanelResolution = activePanel ? getPanelTargetResolution(activePanel, draft.width, draft.height) : undefined;
  const activePanelGuard = activePanel ? evaluateAnchorGuard(activePanel.anchors, draft.dialogueMode) : undefined;
  const canGenerate = Boolean(
    activePanel && (draft.globalBasePrompt.trim() || activePanel.prompt.trim() || activePanel.anchors.length > 0),
  );
  const generating = Boolean(generatingPanelId);
  const generateDisabled = generating || !activePanel || activePanelGuard?.level === 'hard-exceeded' || !canGenerate;
  const primaryLabel = activePanel?.image?.url ? t('重新生成') : t('生成');
  const generateProgressText = generationStageText || t('生成中…');
  const generateWarningText = !activePanel
    ? (draft.panels.length > 1 ? t('请先点选一格') : t('请先新建分镜格'))
    : !canGenerate
      ? t('请先填写全页画风或本格画面描述')
      : activePanelGuard?.level === 'hard-exceeded'
        ? t('定位点超过上限，请精简后再生成')
        : estimatedCost > 0 && activePanelResolution
          ? t('{0}×{1} 超出免费规格', [activePanelResolution.width, activePanelResolution.height])
          : undefined;

  const handlePrimaryGenerate = () => {
    if (activePanel) onGeneratePanel(activePanel.id);
  };

  return (
    <aside className="comic-inspector appearance-panel flex h-full w-full flex-col overflow-hidden border-l border-gray-200 dark:border-gray-800">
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
        {/* 上下文条：仅分镜页显示，整行专供格号切换 */}
        {activeTab === 'panel' && (
          <div className="flex h-8 flex-none items-center gap-2 border-b border-gray-200/60 px-3 dark:border-gray-800/60">
            <span className="flex-none text-meta font-semibold text-gray-400">{t('格')}</span>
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
                    {...COMIC_CONTROL_PROPS}
                    data-active={isActive ? 'true' : undefined}
                    className={`relative inline-flex h-6 min-w-6 flex-none items-center justify-center rounded-md border px-1.5 text-xs font-semibold tabular-nums transition-colors ${
                      isActive
                        ? COMIC_ACTIVE_CONTROL_CLASS
                        : 'border-transparent text-gray-500 hover:bg-gray-100 hover:text-gray-900 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-gray-200'
                    }`}
                  >
                    <span>{index + 1}</span>
                    {hasImg && (
                      <span aria-hidden="true" className="absolute right-0.5 top-0.5 h-1.5 w-1.5 rounded-full bg-emerald-500" />
                    )}
                  </button>
                );
              })}
            </div>
            <ComicMiniIconButton label={t('新增分镜格')} onClick={onQuickAddPanel} className="h-6! w-6! flex-none">
              <Plus />
            </ComicMiniIconButton>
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
        primaryIcon={<WandSparkles className="h-4 w-4 flex-none" aria-hidden="true" />}
        cost={estimatedCost}
        costLabel={estimatedCost > 0 ? formatGenerationCostLabel(estimatedCost, draft.v5Model) : undefined}
        generating={generating}
        progressText={generateProgressText}
        disabled={generateDisabled}
        onPrimary={handlePrimaryGenerate}
        onStop={onCancelGeneration}
        warningText={generateWarningText}
        hideWarning={activeTab === 'panel' && draft.panels.length > 0 && !activePanel}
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
