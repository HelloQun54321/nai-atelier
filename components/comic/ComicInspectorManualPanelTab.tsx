import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownToLine,
  ArrowUpToLine,
  BookmarkPlus,
  BookOpen,
  ChevronDown,
  Copy,
  Eraser,
  Frame,
  Image as ImageIcon,
  Layers,
  MoreVertical,
  Plus,
  RotateCcw,
  Trash2,
  Upload,
  WandSparkles,
} from 'lucide-react';
import type { PromptChain } from '../../types';
import { t } from '../../services/i18n';
import { formatGenerationCostLabel } from '../../services/anlasBudget';
import { searchCharacterDictionary, type CharacterDictionaryEntry } from '../../services/tagDictionary';
import {
  clampAnchorCoord,
  getPanelBoundingBox,
  getPanelTargetResolution,
} from '../../services/comic/comicGeometry';
import type { ComicCustomAsset } from '../../services/comic/comicAssets';
import {
  COMIC_ANCHOR_HARD_LIMIT,
  COMIC_ANCHOR_SOFT_LIMIT,
  evaluateAnchorGuard,
} from '../../services/comic/comicPromptBuilder';
import type {
  ComicAnchor,
  ComicAnchorKind,
  ComicBubbleShape,
  ComicPageDraft,
  ComicPanel,
  ComicSelection,
} from '../../services/comic/comicTypes';
import { createUuid } from '../../services/id';
import { useAlertDialog } from '../ConfirmDialog';
import { EmptyState, ToolbarButton } from '../DesignSystem';
import { PromptLibraryChooser, PromptLibrarySaveDialog, usePromptLibrary } from '../PromptLibraryAccess';
import type { PromptTidyOptions } from '../PromptTidyActions';
import { SETTINGS_INPUT_CLASS } from '../SettingsUI';
import { AnchoredToolbarPopover, TOOLBAR_MENU_CLASS } from '../ToolbarPopover';
import {
  ANCHOR_META,
  AnchorCharacterPicker,
  AnchorLegend,
  BubbleAnchorEditor,
  comicStatusSummaryLabel,
  COMIC_FIELD_LABEL_CLASS,
  ComicGenerateBar,
  type ComicInspectorTab,
  ComicInspectorSection,
  ComicMiniIconButton,
  ComicPromptField,
  NEGATIVE_LIBRARY_FIELD,
  POSITIVE_LIBRARY_FIELD,
} from './ComicInspectorShared';

interface ComicInspectorManualPanelTabProps {
  draft: ComicPageDraft;
  activePanel?: ComicPanel;
  selection?: ComicSelection;
  allCharacterChains: PromptChain[];
  customAssets?: ComicCustomAsset[];
  generatingPanelId: string | null;
  batchGeneratingManual: boolean;
  batchProgressText: string;
  generationStageText: string;
  estimatedCost: number;
  promptTidyOption?: PromptTidyOptions;
  copyPrompt: (value: string, label: string) => void;
  onSelect: (selection: ComicSelection) => void;
  onSelectTab: (tab: ComicInspectorTab) => void;
  onQuickAddPanel: () => void;
  onUpdatePanel: (panelId: string, updater: (panel: ComicPanel) => ComicPanel, commit?: boolean) => void;
  onDeletePanel: (panelId: string) => void;
  onBringPanelOrder?: (panelId: string, mode: 'front' | 'back') => void;
  onUploadImageToPanel?: (panelId: string, file: File) => void;
  onOpenHistoryPicker: () => void;
  onTogglePanelOverlay?: (panelId: string) => void;
  onTogglePanelBorderless?: (panelId: string) => void;
  onGeneratePanel: (panelId: string) => void;
  onGenerateAllPanels: () => void;
  onCancelGeneration: () => void;
  onConvertSingleAnchorBubbleToVector: (target: { kind: 'ai-anchor'; anchorId: string } | { kind: 'panel-anchor'; panelId: string; anchorId: string }) => void;
}

const ANCHOR_ADD_BUTTON_CLASS = 'inline-flex h-7 items-center gap-1 rounded-lg px-2 text-xs font-semibold text-gray-600 transition-colors hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-40 dark:text-gray-300 dark:hover:bg-gray-800';

/** 漫画工作台步骤 2B：手动逐格生图、格内定位锚点与单格样式（规格 §1.5–1.6）。 */
export const ComicInspectorManualPanelTab: React.FC<ComicInspectorManualPanelTabProps> = ({
  draft,
  activePanel,
  selection,
  allCharacterChains,
  customAssets = [],
  generatingPanelId,
  batchGeneratingManual,
  batchProgressText,
  generationStageText,
  estimatedCost,
  promptTidyOption,
  copyPrompt,
  onSelect,
  onSelectTab,
  onQuickAddPanel,
  onUpdatePanel,
  onDeletePanel,
  onBringPanelOrder,
  onUploadImageToPanel,
  onOpenHistoryPicker,
  onTogglePanelOverlay,
  onTogglePanelBorderless,
  onGeneratePanel,
  onGenerateAllPanels,
  onCancelGeneration,
  onConvertSingleAnchorBubbleToVector,
}) => {
  const personalLibrary = usePromptLibrary();
  const alertDialog = useAlertDialog();
  const lastAnchorWarningSeverityRef = useRef(0);
  const [selectedAnchorId, setSelectedAnchorId] = useState<string>('');
  const [negOpen, setNegOpen] = useState(true);
  const [panelMenuOpen, setPanelMenuOpen] = useState(false);
  const [promptMenuOpen, setPromptMenuOpen] = useState(false);
  const [libraryChooserOpen, setLibraryChooserOpen] = useState(false);
  const [librarySaveOpen, setLibrarySaveOpen] = useState(false);
  const [clearedPromptBackup, setClearedPromptBackup] = useState<{ panelId: string; text: string } | null>(null);

  const anchorStageRef = useRef<HTMLDivElement>(null);
  const draggingAnchorRef = useRef<string | null>(null);
  const panelFileInputRef = useRef<HTMLInputElement>(null);
  const panelMenuBtnRef = useRef<HTMLButtonElement>(null);
  const promptMenuBtnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (selection?.kind === 'panel-anchor' && activePanel && selection.panelId === activePanel.id) {
      setSelectedAnchorId(selection.id);
    }
  }, [selection, activePanel?.id]);

  // 切换画格时关闭菜单与清理无关联的清空备份
  useEffect(() => {
    setPanelMenuOpen(false);
    setPromptMenuOpen(false);
    setClearedPromptBackup(prev => (prev && prev.panelId === activePanel?.id ? prev : null));
  }, [activePanel?.id]);

  const [characterPickerOpen, setCharacterPickerOpen] = useState(false);
  const [charQuery, setCharQuery] = useState('');
  const [charDictResults, setCharDictResults] = useState<CharacterDictionaryEntry[]>([]);
  const [charDictLoading, setCharDictLoading] = useState(false);

  useEffect(() => {
    const q = charQuery.trim();
    if (!characterPickerOpen || !q) {
      setCharDictResults([]);
      setCharDictLoading(false);
      return;
    }
    let cancelled = false;
    setCharDictLoading(true);
    const timer = window.setTimeout(() => {
      void searchCharacterDictionary(q, 24)
        .then(items => { if (!cancelled) setCharDictResults(items); })
        .catch(() => { if (!cancelled) setCharDictResults([]); })
        .finally(() => { if (!cancelled) setCharDictLoading(false); });
    }, 180);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [characterPickerOpen, charQuery]);

  const characterChains = useMemo(() => {
    const q = charQuery.trim().toLowerCase();
    if (!q) return allCharacterChains.slice(0, 60);
    return allCharacterChains.filter(item =>
      item.name.toLowerCase().includes(q)
      || item.basePrompt?.toLowerCase().includes(q),
    ).slice(0, 60);
  }, [allCharacterChains, charQuery]);

  const customBubbleAssets = useMemo(
    () => customAssets.filter(item => item.kind === 'bubble'),
    [customAssets],
  );

  const addAnchorToPanel = (panel: ComicPanel, kind: ComicAnchorKind, seed?: { label?: string; prompt?: string; negativePrompt?: string; sourceCharacterId?: string }) => {
    if (panel.anchors.length >= COMIC_ANCHOR_HARD_LIMIT) return;
    const countOfKind = panel.anchors.filter(a => a.kind === kind).length + 1;
    const next: ComicAnchor = {
      id: createUuid(),
      kind,
      label: seed?.label || `${ANCHOR_META[kind].label} ${countOfKind}`,
      prompt: seed?.prompt || '',
      negativePrompt: seed?.negativePrompt || '',
      x: 0.5,
      y: 0.5,
      enabled: true,
      ...(kind === 'bubble' ? { bubbleShape: 'soft' as ComicBubbleShape, bubbleText: '', bubbleWritingMode: 'vertical' as const } : {}),
      ...(seed?.sourceCharacterId ? { sourceCharacterId: seed.sourceCharacterId } : {}),
    };
    onUpdatePanel(panel.id, current => ({ ...current, anchors: [...current.anchors, next] }), true);
    setSelectedAnchorId(next.id);
    if (kind === 'bubble') {
      onSelect({ kind: 'panel-anchor', panelId: panel.id, id: next.id });
    } else {
      onSelect({ kind: 'panel', id: panel.id });
    }
  };

  const anchorWarningLevel = activePanel ? evaluateAnchorGuard(activePanel.anchors).level : 'ok';
  useEffect(() => {
    const severity = anchorWarningLevel === 'hard-exceeded' ? 2 : anchorWarningLevel === 'soft-warning' ? 1 : 0;
    if (severity > lastAnchorWarningSeverityRef.current) {
      alertDialog(
        severity === 2 ? t('超过 24 个定位点上限，请精简后再生成') : t('超过 12 个定位点，人物细节可能下降'),
        { title: t('定位点数量提醒'), tone: severity === 2 ? 'danger' : 'primary' },
      );
      lastAnchorWarningSeverityRef.current = severity;
    } else if (severity === 0) {
      lastAnchorWarningSeverityRef.current = 0;
    }
  }, [alertDialog, anchorWarningLevel]);

  if (!activePanel) {
    return (
      <EmptyState
        title={t('当前页面还没有分镜格')}
        className="flex-1"
        action={(
          <ToolbarButton tone="primary" onClick={onQuickAddPanel}>
            <Plus aria-hidden="true" />
            <span>{t('新建分镜格')}</span>
          </ToolbarButton>
        )}
      />
    );
  }

  const activePanelIndex = Math.max(0, draft.panels.findIndex(p => p.id === activePanel.id));
  const resolution = getPanelTargetResolution(activePanel, draft.width, draft.height);
  const bounds = getPanelBoundingBox(activePanel.points, draft.width, draft.height);
  const panelRatio = Math.max(0.35, Math.min(2.8, bounds.width / Math.max(1, bounds.height)));
  const guard = evaluateAnchorGuard(activePanel.anchors);
  const isGeneratingThis = generatingPanelId === activePanel.id;
  const anyGenerating = Boolean(generatingPanelId);
  const selectedAnchor = activePanel.anchors.find(a => a.id === selectedAnchorId) || activePanel.anchors[0];
  const emptyCount = draft.panels.filter(p => !p.image?.url).length;
  const canUndoClear = Boolean(clearedPromptBackup && clearedPromptBackup.panelId === activePanel.id);
  const hasGeneratedImage = draft.panels.some(p => Boolean(p.image?.url));
  const canGenerateActive = Boolean(draft.globalBasePrompt.trim() || activePanel.prompt.trim() || activePanel.anchors.length > 0);
  const canGenerateBatch = Boolean(
    draft.globalBasePrompt.trim()
    || draft.panels.some(p => p.prompt.trim() || p.anchors.length > 0),
  );

  const moveAnchorFromPointer = (event: React.PointerEvent<HTMLDivElement>, anchorId: string) => {
    const rect = anchorStageRef.current?.getBoundingClientRect();
    if (!rect || !rect.width || !rect.height) return;
    const nx = clampAnchorCoord((event.clientX - rect.left) / rect.width);
    const ny = clampAnchorCoord((event.clientY - rect.top) / rect.height);
    onUpdatePanel(activePanel.id, current => ({
      ...current,
      anchors: current.anchors.map(a => a.id === anchorId ? { ...a, x: nx, y: ny } : a),
    }), false);
  };

  return (
    <>
      <div className="min-h-0 flex-1 overflow-y-auto text-xs">
        {/* 1. 当前格（不折叠） */}
        <ComicInspectorSection
          titleSlot={(
            <input
              type="text"
              aria-label={t('分镜格名称')}
              value={activePanel.name}
              onChange={e => onUpdatePanel(activePanel.id, p => ({ ...p, name: e.target.value }), false)}
              onBlur={() => onUpdatePanel(activePanel.id, p => p, true)}
              className="-ml-1.5 h-8 min-w-0 flex-1 rounded-md bg-transparent px-1.5 text-sm font-bold text-gray-900 hover:bg-gray-100 focus:bg-white focus:outline-none focus:ring-1 focus:ring-indigo-300 dark:text-gray-100 dark:hover:bg-gray-800 dark:focus:bg-gray-950"
            />
          )}
          actions={(
            <>
              {onUploadImageToPanel && (
                <>
                  <input
                    ref={panelFileInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    aria-hidden="true"
                    className="hidden"
                    onChange={e => {
                      const file = e.target.files?.[0];
                      e.target.value = '';
                      if (file) onUploadImageToPanel(activePanel.id, file);
                    }}
                  />
                  <ComicMiniIconButton
                    label={t('上传本地图片填入')}
                    onClick={() => panelFileInputRef.current?.click()}
                  >
                    <Upload />
                  </ComicMiniIconButton>
                </>
              )}
              <ComicMiniIconButton
                label={t('从生成历史选图填入')}
                onClick={onOpenHistoryPicker}
              >
                <ImageIcon />
              </ComicMiniIconButton>
              <ComicMiniIconButton
                ref={panelMenuBtnRef}
                label={t('分镜格更多操作')}
                aria-haspopup="menu"
                aria-expanded={panelMenuOpen}
                active={panelMenuOpen}
                onClick={() => setPanelMenuOpen(open => !open)}
              >
                <MoreVertical />
              </ComicMiniIconButton>
            </>
          )}
        >
          {activePanel.image?.url && (
            <div className="flex items-center gap-2">
              <span className={`flex-none ${COMIC_FIELD_LABEL_CLASS}`}>{t('缩放')}</span>
              <input
                type="range"
                aria-label={t('格内缩放')}
                min={50}
                max={400}
                value={Math.round((activePanel.image.scale || 1) * 100)}
                onChange={e => onUpdatePanel(activePanel.id, p => p.image ? ({ ...p, image: { ...p.image, scale: Number(e.target.value) / 100 } }) : p, false)}
                className="min-w-0 flex-1 accent-indigo-600"
              />
              <span className="w-9 flex-none text-right font-mono text-micro tabular-nums text-gray-500">
                {Math.round((activePanel.image.scale || 1) * 100)}%
              </span>
              <button
                type="button"
                onClick={() => onUpdatePanel(activePanel.id, p => p.image ? ({ ...p, image: { ...p.image, offsetX: 0, offsetY: 0, scale: 1 } }) : p, true)}
                className="flex-none rounded-md px-1.5 py-0.5 text-meta font-medium text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-800 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-gray-200"
              >
                {t('重置')}
              </button>
              <button
                type="button"
                onClick={() => onUpdatePanel(activePanel.id, p => ({ ...p, image: undefined }), true)}
                className="flex-none rounded-md px-1.5 py-0.5 text-meta font-medium text-gray-500 transition-colors hover:bg-gray-100 hover:text-red-600 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-red-400"
              >
                {t('清图')}
              </button>
            </div>
          )}
        </ComicInspectorSection>

        {/* 2. 画面（不折叠） */}
        <ComicInspectorSection
          title={t('画面')}
          actions={(
            <>
              <ComicMiniIconButton
                label={t('插入提示词库')}
                disabled={!personalLibrary}
                onClick={() => setLibraryChooserOpen(true)}
              >
                <BookOpen />
              </ComicMiniIconButton>
              <ComicMiniIconButton
                label={t('复制本格画面描述')}
                onClick={() => copyPrompt(activePanel.prompt, t('本格画面描述'))}
              >
                <Copy />
              </ComicMiniIconButton>
              <ComicMiniIconButton
                ref={promptMenuBtnRef}
                label={t('画面更多操作')}
                aria-haspopup="menu"
                aria-expanded={promptMenuOpen}
                active={promptMenuOpen}
                onClick={() => setPromptMenuOpen(open => !open)}
              >
                <MoreVertical />
              </ComicMiniIconButton>
            </>
          )}
        >
          <div className="flex items-center gap-2">
            <span className={COMIC_FIELD_LABEL_CLASS}>{t('正面词')}</span>
            {activePanel.prompt.trim() ? (
              <span aria-hidden="true" data-prompt-presence="positive" className="inline-block h-1.5 w-1.5 rounded-full bg-indigo-500" />
            ) : undefined}
          </div>
          <ComicPromptField
            label={t('本格画面描述')}
            hideHeader
            hideToolbarActions
            rows={3}
            libraryField={POSITIVE_LIBRARY_FIELD}
            promptTidy={promptTidyOption}
            value={activePanel.prompt}
            onChange={val => onUpdatePanel(activePanel.id, p => ({ ...p, prompt: val }), false)}
            placeholder={t('close-up, rain outside window, looking surprised...')}
          />

          <div className="space-y-2">
            <button
              type="button"
              aria-expanded={negOpen}
              onClick={() => setNegOpen(open => !open)}
              className="inline-flex items-center gap-1.5 text-meta font-semibold text-gray-500 transition-colors hover:text-gray-800 dark:text-gray-400 dark:hover:text-gray-200"
            >
              <ChevronDown
                aria-hidden="true"
                className={`h-3.5 w-3.5 transition-transform ${negOpen ? 'rotate-180' : ''}`}
              />
              <span>{t('负面词')}</span>
              {activePanel.negativePrompt.trim() && (
                <span aria-hidden="true" data-prompt-presence="negative" className="h-1.5 w-1.5 rounded-full bg-indigo-500" />
              )}
            </button>
            {negOpen && (
              <ComicPromptField
                label={t('本格补充负面词（可选）')}
                hideHeader
                hideToolbarActions
                rows={2}
                compact
                libraryField={NEGATIVE_LIBRARY_FIELD}
                value={activePanel.negativePrompt}
                onChange={val => onUpdatePanel(activePanel.id, p => ({ ...p, negativePrompt: val }), false)}
                placeholder={t('仅对当前格生效的排除项')}
              />
            )}
          </div>
        </ComicInspectorSection>

        {/* 3. 角色与场景（不折叠） */}
        <ComicInspectorSection
          title={t('角色与场景')}
          meta={guard.activeCount > 0 ? (
            <span className={guard.level === 'hard-exceeded' ? 'text-red-600 dark:text-red-400' : guard.level === 'soft-warning' ? 'text-amber-600 dark:text-amber-400' : ''}>
              {t('已用 {0} / 建议 {1}', [guard.activeCount, COMIC_ANCHOR_SOFT_LIMIT])}
            </span>
          ) : undefined}
          actions={(
            <>
              <button
                type="button"
                aria-label={t('添加角色定位')}
                aria-expanded={characterPickerOpen}
                disabled={activePanel.anchors.length >= COMIC_ANCHOR_HARD_LIMIT}
                onClick={() => setCharacterPickerOpen(open => !open)}
                className={`${ANCHOR_ADD_BUTTON_CLASS} ${characterPickerOpen ? 'bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200 dark:bg-indigo-950/40 dark:text-indigo-300 dark:ring-indigo-800/60' : ''}`}
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t('角色')}</span>
              </button>
              <button
                type="button"
                aria-label={t('添加场景定位')}
                disabled={activePanel.anchors.length >= COMIC_ANCHOR_HARD_LIMIT}
                onClick={() => addAnchorToPanel(activePanel, 'scene')}
                className={ANCHOR_ADD_BUTTON_CLASS}
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t('场景')}</span>
              </button>
              {draft.dialogueMode !== 'clean-vector' && (
                <button
                  type="button"
                  aria-label={t('添加气泡定位')}
                  disabled={activePanel.anchors.length >= COMIC_ANCHOR_HARD_LIMIT}
                  onClick={() => addAnchorToPanel(activePanel, 'bubble')}
                  className={ANCHOR_ADD_BUTTON_CLASS}
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{t('气泡')}</span>
                </button>
              )}
            </>
          )}
        >
          {activePanel.anchors.length > 0 && <AnchorLegend />}

          {characterPickerOpen && (
            <AnchorCharacterPicker
              query={charQuery}
              onChangeQuery={setCharQuery}
              characterChains={characterChains}
              dictResults={charDictResults}
              dictLoading={charDictLoading}
              onAddBlank={() => {
                addAnchorToPanel(activePanel, 'character');
                setCharacterPickerOpen(false);
                setCharQuery('');
              }}
              onAddFromChain={char => {
                addAnchorToPanel(activePanel, 'character', {
                  label: char.name,
                  prompt: [char.basePrompt, char.variableValues?.subject].filter(Boolean).join(', '),
                  negativePrompt: char.negativePrompt || '',
                  sourceCharacterId: char.id,
                });
                setCharacterPickerOpen(false);
                setCharQuery('');
              }}
              onAddFromDict={entry => {
                addAnchorToPanel(activePanel, 'character', {
                  label: entry.chinese || entry.name,
                  prompt: entry.name.replace(/_/g, ' '),
                });
                setCharacterPickerOpen(false);
                setCharQuery('');
              }}
            />
          )}

          {activePanel.anchors.length > 0 && (
            <>
              <div className="flex justify-center">
                <div
                  ref={anchorStageRef}
                  style={{
                    aspectRatio: `${panelRatio}`,
                    maxHeight: '7rem',
                    width: panelRatio >= 1 ? '100%' : 'auto',
                    height: panelRatio >= 1 ? 'auto' : '7rem',
                    maxWidth: '100%',
                  }}
                  onPointerMove={e => { if (draggingAnchorRef.current) moveAnchorFromPointer(e, draggingAnchorRef.current); }}
                  onPointerUp={() => { if (draggingAnchorRef.current) { draggingAnchorRef.current = null; onUpdatePanel(activePanel.id, p => p, true); } }}
                  onPointerCancel={() => { draggingAnchorRef.current = null; }}
                  className="relative touch-none overflow-hidden rounded-lg border border-dashed border-gray-200 bg-gray-50 dark:border-gray-800 dark:bg-gray-950/40"
                >
                  {activePanel.image?.url && (
                    <img src={activePanel.image.url} alt="" draggable={false} className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-35" />
                  )}
                  {activePanel.anchors.map((anchor, idx) => (
                    <button
                      key={anchor.id}
                      type="button"
                      aria-label={t('定位点 {0}', [anchor.label])}
                      aria-pressed={selectedAnchor?.id === anchor.id}
                      onClick={e => {
                        e.stopPropagation();
                        setSelectedAnchorId(anchor.id);
                      }}
                      onPointerDown={e => {
                        e.stopPropagation();
                        setSelectedAnchorId(anchor.id);
                        draggingAnchorRef.current = anchor.id;
                        anchorStageRef.current?.setPointerCapture?.(e.pointerId);
                      }}
                      style={{ left: `${anchor.x * 100}%`, top: `${anchor.y * 100}%` }}
                      className={`absolute flex h-5 w-5 -translate-x-1/2 -translate-y-1/2 cursor-grab items-center justify-center rounded-full text-micro font-bold text-white ring-2 ring-white dark:ring-gray-900 ${ANCHOR_META[anchor.kind].dotClass} ${anchor.enabled ? '' : 'opacity-40'}`}
                    >
                      {idx + 1}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-0.5">
                {activePanel.anchors.map((anchor, idx) => {
                  const isSelected = selectedAnchor?.id === anchor.id;
                  return (
                    <div
                      key={anchor.id}
                      className={`group flex h-9 items-center gap-2 rounded-lg px-2 transition-colors ${isSelected ? 'bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200 dark:bg-indigo-950/40 dark:text-indigo-300 dark:ring-indigo-800/60' : 'hover:bg-gray-50 dark:hover:bg-gray-800/50'}`}
                    >
                      <input
                        type="checkbox"
                        aria-label={t('启用定位点 {0}：{1}', [idx + 1, anchor.label || t(ANCHOR_META[anchor.kind].label)])}
                        checked={anchor.enabled}
                        onClick={e => e.stopPropagation()}
                        onChange={e => onUpdatePanel(activePanel.id, p => ({
                          ...p,
                          anchors: p.anchors.map(a => a.id === anchor.id ? { ...a, enabled: e.target.checked } : a),
                        }), true)}
                        className="flex-none rounded accent-indigo-600"
                      />
                      <span aria-hidden="true" className={`h-2 w-2 flex-none rounded-full ${ANCHOR_META[anchor.kind].dotClass}`} />
                      <span className="flex-none text-micro tabular-nums text-gray-400">{idx + 1}</span>
                      <button
                        type="button"
                        aria-expanded={isSelected}
                        aria-pressed={isSelected}
                        aria-label={t('切换到定位点 {0}：{1}', [idx + 1, anchor.label || t(ANCHOR_META[anchor.kind].label)])}
                        onClick={() => {
                          setSelectedAnchorId(anchor.id);
                          if (anchor.kind === 'bubble') {
                            onSelect({ kind: 'panel-anchor', panelId: activePanel.id, id: anchor.id });
                          }
                        }}
                        className={`min-w-0 flex-1 truncate text-left text-sm ${isSelected ? 'font-medium text-indigo-700 dark:text-indigo-300' : 'text-gray-800 dark:text-gray-100'}`}
                      >
                        {anchor.label || t(ANCHOR_META[anchor.kind].label)}
                      </button>
                      <ComicMiniIconButton
                        label={t('删除定位点 {0}：{1}', [idx + 1, anchor.label || t(ANCHOR_META[anchor.kind].label)])}
                        danger
                        onClick={e => {
                          e.stopPropagation();
                          onUpdatePanel(activePanel.id, p => ({
                            ...p,
                            anchors: p.anchors.filter(a => a.id !== anchor.id),
                          }), true);
                        }}
                        className="opacity-100 md:opacity-0 md:group-hover:opacity-100 md:group-focus-within:opacity-100 md:focus-visible:opacity-100"
                      >
                        <Trash2 />
                      </ComicMiniIconButton>
                    </div>
                  );
                })}
              </div>

              {selectedAnchor && (
                <div className="space-y-2 rounded-xl border border-gray-200 bg-gray-50/60 p-3 dark:border-gray-800 dark:bg-gray-950/30">
                  <input
                    type="text"
                    aria-label={t('定位点名称')}
                    value={selectedAnchor.label}
                    onChange={e => onUpdatePanel(activePanel.id, p => ({
                      ...p,
                      anchors: p.anchors.map(a => a.id === selectedAnchor.id ? { ...a, label: e.target.value } : a),
                    }), false)}
                    onBlur={() => onUpdatePanel(activePanel.id, p => p, true)}
                    className={SETTINGS_INPUT_CLASS}
                  />
                  <ComicPromptField
                    label={t('定位提示词')}
                    ariaLabel={`${selectedAnchor.label || t('本格定位点')} · ${t('提示词')}`}
                    rows={2}
                    compact
                    libraryField={POSITIVE_LIBRARY_FIELD}
                    value={selectedAnchor.prompt}
                    onChange={val => onUpdatePanel(activePanel.id, p => ({
                      ...p,
                      anchors: p.anchors.map(a => a.id === selectedAnchor.id ? { ...a, prompt: val } : a),
                    }), false)}
                    onCopy={copyPrompt}
                    placeholder={selectedAnchor.kind === 'bubble' ? t('气泡补充说明（如 tail pointing right）') : t('外观、动作、物件或景别提示词')}
                  />
                  {selectedAnchor.kind === 'bubble' && (
                    <BubbleAnchorEditor
                      anchor={selectedAnchor}
                      dialogueMode={draft.dialogueMode}
                      customBubbleAssets={customBubbleAssets}
                      onChangeText={text => onUpdatePanel(activePanel.id, p => ({
                        ...p,
                        anchors: p.anchors.map(a => a.id === selectedAnchor.id ? { ...a, bubbleText: text } : a),
                      }), false)}
                      onChangeShape={shape => onUpdatePanel(activePanel.id, p => ({
                        ...p,
                        anchors: p.anchors.map(a => a.id === selectedAnchor.id ? { ...a, bubbleShape: shape, customAssetId: undefined } : a),
                      }), true)}
                      onChangeCustomAssetId={customAssetId => onUpdatePanel(activePanel.id, p => ({
                        ...p,
                        anchors: p.anchors.map(a => a.id === selectedAnchor.id ? { ...a, customAssetId } : a),
                      }), true)}
                      onChangeAiPromptTags={aiPromptTags => onUpdatePanel(activePanel.id, p => ({
                        ...p,
                        anchors: p.anchors.map(a => a.id === selectedAnchor.id ? { ...a, aiPromptTags } : a),
                      }), false)}
                      onConvert={() => onConvertSingleAnchorBubbleToVector({ kind: 'panel-anchor', panelId: activePanel.id, anchorId: selectedAnchor.id })}
                    />
                  )}
                </div>
              )}
            </>
          )}
        </ComicInspectorSection>
      </div>

      {/* 底部固定生成栏（规格 §1.6） */}
      <ComicGenerateBar
        primaryLabel={t('生成第 {0} 格', [activePanelIndex + 1])}
        primaryIcon={<WandSparkles className="h-4 w-4 flex-none" aria-hidden="true" />}
        cost={estimatedCost}
        costLabel={formatGenerationCostLabel(estimatedCost, draft.v5Model)}
        generating={isGeneratingThis || batchGeneratingManual}
        progressText={batchProgressText || generationStageText || t('生成中…')}
        disabled={anyGenerating || guard.level === 'hard-exceeded' || !canGenerateActive}
        onPrimary={() => onGeneratePanel(activePanel.id)}
        onStop={onCancelGeneration}
        statusSummary={comicStatusSummaryLabel(draft)}
        onClickStatusSummary={() => onSelectTab('style')}
        warningText={!canGenerateActive ? t('请先填写全页画风或本格画面描述') : estimatedCost > 0 ? t('{0}×{1} 超出免费规格', [resolution.width, resolution.height]) : undefined}
        secondary={draft.panels.length > 1 ? {
          label: emptyCount > 0 ? t('生成剩余 {0} 格', [emptyCount]) : t('全部重新生成'),
          title: emptyCount > 0 ? t('依次生成剩余 {0} 格', [emptyCount]) : t('依次重新生成全部 {0} 格', [draft.panels.length]),
          disabled: anyGenerating || !canGenerateBatch,
          onClick: onGenerateAllPanels,
        } : undefined}
        nextAction={hasGeneratedImage ? { label: t('下一步：后期'), onClick: () => onSelectTab('layers') } : undefined}
      />

      {/* 当前格 ⋮ 菜单 */}
      {panelMenuOpen && (
        <AnchoredToolbarPopover
          anchorRef={panelMenuBtnRef}
          title={t('分镜格操作')}
          width={264}
          compact
          onClose={() => setPanelMenuOpen(false)}
        >
          {onTogglePanelOverlay && (
            <button
              type="button"
              className={TOOLBAR_MENU_CLASS}
              onClick={() => { onTogglePanelOverlay(activePanel.id); setPanelMenuOpen(false); }}
            >
              <Layers aria-hidden="true" />
              <span>{activePanel.inset ? t('取消画中画') : t('画中画')}</span>
            </button>
          )}
          {onTogglePanelBorderless && (
            <button
              type="button"
              className={TOOLBAR_MENU_CLASS}
              onClick={() => { onTogglePanelBorderless(activePanel.id); setPanelMenuOpen(false); }}
            >
              <Frame aria-hidden="true" />
              <span>{activePanel.borderWidth === 0 ? t('恢复边框') : t('无边框')}</span>
            </button>
          )}
          {onBringPanelOrder && (
            <>
              <button
                type="button"
                className={TOOLBAR_MENU_CLASS}
                onClick={() => { onBringPanelOrder(activePanel.id, 'front'); setPanelMenuOpen(false); }}
              >
                <ArrowUpToLine aria-hidden="true" />
                <span>{t('图层置顶')}</span>
              </button>
              <button
                type="button"
                className={TOOLBAR_MENU_CLASS}
                onClick={() => { onBringPanelOrder(activePanel.id, 'back'); setPanelMenuOpen(false); }}
              >
                <ArrowDownToLine aria-hidden="true" />
                <span>{t('图层置底')}</span>
              </button>
            </>
          )}
          <div className="my-1 border-t border-gray-200/80 px-2 pt-2 pb-1 dark:border-gray-800">
            <div className="mb-1.5 text-micro font-semibold text-gray-400">{t('画格样式')}</div>
            <div className="grid grid-cols-2 gap-3">
              <label className="block min-w-0 space-y-1">
                <span className={`flex items-center justify-between gap-1 ${COMIC_FIELD_LABEL_CLASS}`}>
                  <span className="truncate">{t('旋转')}</span>
                  <span className="flex-none font-mono tabular-nums">{activePanel.rotation}°</span>
                </span>
                <input
                  type="range"
                  aria-label={t('画格旋转角度')}
                  min={-45}
                  max={45}
                  value={activePanel.rotation}
                  onChange={e => onUpdatePanel(activePanel.id, p => ({ ...p, rotation: Number(e.target.value) }), false)}
                  className="block w-full min-w-0 accent-indigo-600"
                />
              </label>
              <label className="block min-w-0 space-y-1">
                <span className={`flex items-center justify-between gap-1 ${COMIC_FIELD_LABEL_CLASS}`}>
                  <span className="truncate">{t('边框')}</span>
                  <span className="flex-none font-mono tabular-nums">{activePanel.borderWidth}px</span>
                </span>
                <input
                  type="range"
                  aria-label={t('画格边框粗细')}
                  min={0}
                  max={12}
                  value={activePanel.borderWidth}
                  onChange={e => onUpdatePanel(activePanel.id, p => ({ ...p, borderWidth: Number(e.target.value) }), false)}
                  className="block w-full min-w-0 accent-indigo-600"
                />
              </label>
              <label className="flex items-center justify-between gap-1.5">
                <span className={COMIC_FIELD_LABEL_CLASS}>{t('边框色')}</span>
                <input
                  type="color"
                  aria-label={t('画格边框颜色')}
                  value={activePanel.borderColor || '#111827'}
                  onChange={e => onUpdatePanel(activePanel.id, p => ({ ...p, borderColor: e.target.value }), true)}
                  className="h-6 w-8 cursor-pointer rounded-md border border-gray-200 bg-transparent dark:border-gray-700"
                />
              </label>
              <label className="flex items-center justify-between gap-1.5">
                <span className={COMIC_FIELD_LABEL_CLASS}>{t('底色')}</span>
                <input
                  type="color"
                  aria-label={t('画格背景底色')}
                  value={activePanel.backgroundColor || '#f8fafc'}
                  onChange={e => onUpdatePanel(activePanel.id, p => ({ ...p, backgroundColor: e.target.value }), true)}
                  className="h-6 w-8 cursor-pointer rounded-md border border-gray-200 bg-transparent dark:border-gray-700"
                />
              </label>
            </div>
          </div>
          <button
            type="button"
            className={`${TOOLBAR_MENU_CLASS} text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/30`}
            onClick={() => { setPanelMenuOpen(false); onDeletePanel(activePanel.id); }}
          >
            <Trash2 aria-hidden="true" />
            <span>{t('删除')}</span>
          </button>
        </AnchoredToolbarPopover>
      )}

      {/* 画面 ⋮ 菜单 */}
      {promptMenuOpen && (
        <AnchoredToolbarPopover
          anchorRef={promptMenuBtnRef}
          title={t('画面操作')}
          width={180}
          compact
          onClose={() => setPromptMenuOpen(false)}
        >
          {personalLibrary && (
            <button
              type="button"
              disabled={!activePanel.prompt.trim()}
              className={`${TOOLBAR_MENU_CLASS} disabled:opacity-40`}
              onClick={() => { setPromptMenuOpen(false); setLibrarySaveOpen(true); }}
            >
              <BookmarkPlus aria-hidden="true" />
              <span>{t('保存到提示词库')}</span>
            </button>
          )}
          {canUndoClear ? (
            <button
              type="button"
              className={TOOLBAR_MENU_CLASS}
              onClick={() => {
                if (clearedPromptBackup) {
                  onUpdatePanel(activePanel.id, p => ({ ...p, prompt: clearedPromptBackup.text }), true);
                }
                setClearedPromptBackup(null);
                setPromptMenuOpen(false);
              }}
            >
              <RotateCcw aria-hidden="true" />
              <span>{t('撤销清空')}</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={!activePanel.prompt.trim()}
              className={`${TOOLBAR_MENU_CLASS} disabled:opacity-40`}
              onClick={() => {
                setClearedPromptBackup({ panelId: activePanel.id, text: activePanel.prompt });
                onUpdatePanel(activePanel.id, p => ({ ...p, prompt: '' }), true);
                setPromptMenuOpen(false);
              }}
            >
              <Eraser aria-hidden="true" />
              <span>{t('清空')}</span>
            </button>
          )}
        </AnchoredToolbarPopover>
      )}

      {libraryChooserOpen && personalLibrary && (
        <PromptLibraryChooser
          value={activePanel.prompt}
          field={POSITIVE_LIBRARY_FIELD}
          onText={next => onUpdatePanel(activePanel.id, p => ({ ...p, prompt: next }), true)}
          onClose={() => setLibraryChooserOpen(false)}
        />
      )}

      {librarySaveOpen && personalLibrary && (
        <PromptLibrarySaveDialog
          text={activePanel.prompt}
          field={POSITIVE_LIBRARY_FIELD}
          onClose={() => setLibrarySaveOpen(false)}
        />
      )}
    </>
  );
};
