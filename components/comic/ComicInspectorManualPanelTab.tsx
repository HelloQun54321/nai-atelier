import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownToLine,
  ArrowUpToLine,
  BookmarkPlus,
  BookOpen,
  ChevronRight,
  Copy,
  Eraser,
  Frame,
  Image as ImageIcon,
  Layers,
  MoreVertical,
  Plus,
  RefreshCw,
  RotateCcw,
  Trash2,
  Upload,
} from 'lucide-react';
import type { PromptChain } from '../../types';
import { t } from '../../services/i18n';
import { searchCharacterDictionary, type CharacterDictionaryEntry } from '../../services/tagDictionary';
import { parsePromptTags } from '../../services/tagTranslations';
import {
  COMIC_ANCHOR_HARD_LIMIT,
  COMIC_ANCHOR_SOFT_LIMIT,
  evaluateAnchorGuard,
} from '../../services/comic/comicPromptBuilder';
import { COMIC_PANEL_INPAINT_DEFAULT_STRENGTH } from '../../services/comic/comicInpaintEngine';
import type {
  ComicAnchor,
  ComicAnchorKind,
  ComicBookCastMember,
  ComicPageDraft,
  ComicPanel,
  ComicSelection,
} from '../../services/comic/comicTypes';
import { createUuid } from '../../services/id';
import { ComicPanelActions, type ComicPanelActionsProps } from './ComicPanelActions';
import { ComicBreakoutControls, ComicBreakoutList, type ComicBreakoutActions } from './ComicBreakoutControls';
import { EmptyState, ToolbarButton } from '../DesignSystem';
import { PromptLibraryChooser, PromptLibrarySaveDialog, usePromptLibrary } from '../PromptLibraryAccess';
import type { PromptTidyOptions } from '../PromptTidyActions';
import { AnchoredToolbarPopover, TOOLBAR_MENU_CLASS } from '../ToolbarPopover';
import {
  ANCHOR_META,
  AnchorCharacterPicker,
  COMIC_ACTIVE_CONTROL_CLASS,
  COMIC_CONTROL_PROPS,
  COMIC_FIELD_LABEL_CLASS,
  COMIC_SWATCH_SURFACE_CLASS,
  ComicInspectorSection,
  ComicMiniIconButton,
  ComicPromptField,
  NEGATIVE_LIBRARY_FIELD,
  POSITIVE_LIBRARY_FIELD,
} from './ComicInspectorShared';

interface ComicInspectorManualPanelTabProps extends ComicPanelActionsProps {
  breakoutActions?: ComicBreakoutActions;
  draft: ComicPageDraft;
  activePanel?: ComicPanel;
  selection?: ComicSelection;
  allCharacterChains: PromptChain[];
  bookCastMembers?: ComicBookCastMember[];
  promptTidyOption?: PromptTidyOptions;
  copyPrompt: (value: string, label: string) => void;
  hasPageImage: boolean;
  hasOriginalPageImage: boolean;
  generating: boolean;
  generatingPanelId: string | null;
  onSelect: (selection: ComicSelection) => void;
  onQuickAddPanel: () => void;
  onUpdatePanel: (panelId: string, updater: (panel: ComicPanel) => ComicPanel, commit?: boolean) => void;
  onDeletePanel: (panelId: string) => void;
  onBringPanelOrder?: (panelId: string, mode: 'front' | 'back') => void;
  onRedrawPanel: (panelId: string, strength: number) => void;
  onUploadPageImage: (file: File) => void;
  onOpenPageHistoryPicker: () => void;
  onRestoreOriginalPageImage: () => void;
  onClearPageImage: () => void;
  onTogglePanelOverlay?: (panelId: string) => void;
  onTogglePanelBorderless?: (panelId: string) => void;
  onBeginPanelSliderEdit?: () => void;
  onCommitPanelSliderEdit?: (panelId: string) => void;
}

const ANCHOR_ADD_BUTTON_CLASS = 'inline-flex h-7 items-center gap-1 rounded-lg px-2 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-40';
const ANCHOR_ADD_BUTTON_IDLE_CLASS = 'text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-800';

/** 漫画工作台步骤 2B：手动逐格生图、格内定位锚点与单格样式（规格 §1.5–1.6）。 */
export const ComicInspectorManualPanelTab: React.FC<ComicInspectorManualPanelTabProps> = ({
  draft,
  activePanel,
  selection,
  allCharacterChains,
  bookCastMembers,
  promptTidyOption,
  copyPrompt,
  hasPageImage,
  hasOriginalPageImage,
  generating,
  generatingPanelId,
  onSelect,
  onQuickAddPanel,
  onSetPanelBleed,
  onAddBreakout,
  breakoutActions,
  onUpdatePanel,
  onDeletePanel,
  onBringPanelOrder,
  onRedrawPanel,
  onUploadPageImage,
  onOpenPageHistoryPicker,
  onRestoreOriginalPageImage,
  onClearPageImage,
  onTogglePanelOverlay,
  onTogglePanelBorderless,
  onBeginPanelSliderEdit,
  onCommitPanelSliderEdit,
}) => {
  const personalLibrary = usePromptLibrary();
  const [redrawStrength, setRedrawStrength] = useState(COMIC_PANEL_INPAINT_DEFAULT_STRENGTH);
  const anchorRowRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const [expandedAnchorId, setExpandedAnchorId] = useState<string>('');
  const [negOpen, setNegOpen] = useState(false);
  const [panelMenuOpen, setPanelMenuOpen] = useState(false);
  const [pageImageMenuOpen, setPageImageMenuOpen] = useState(false);
  const [promptMenuOpen, setPromptMenuOpen] = useState(false);
  const [libraryChooserOpen, setLibraryChooserOpen] = useState(false);
  const [librarySaveOpen, setLibrarySaveOpen] = useState(false);
  const [clearedPromptBackup, setClearedPromptBackup] = useState<{ panelId: string; text: string } | null>(null);

  const pageFileInputRef = useRef<HTMLInputElement>(null);
  const pageImageMenuBtnRef = useRef<HTMLButtonElement>(null);
  const panelMenuBtnRef = useRef<HTMLButtonElement>(null);
  const promptMenuBtnRef = useRef<HTMLButtonElement>(null);
  const activePanelId = activePanel?.id;
  const isAiFreeLayout = draft.aiPage?.layoutLockMode === 'txt2img';

  useEffect(() => {
    if (selection?.kind === 'panel-anchor' && activePanelId && selection.panelId === activePanelId) {
      setExpandedAnchorId(selection.id);
    } else {
      setExpandedAnchorId('');
    }
  }, [selection, activePanelId]);

  // 等目标定位点卡片真正展开渲染后再滚动，避免折叠高度导致展开内容仍被遮挡
  useEffect(() => {
    if (selection?.kind !== 'panel-anchor' || !activePanelId || selection.panelId !== activePanelId) return;
    if (expandedAnchorId !== selection.id) return;
    const row = anchorRowRefs.current[selection.id];
    if (row && typeof row.scrollIntoView === 'function') {
      row.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
  }, [selection, activePanelId, expandedAnchorId]);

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
      || item.basePrompt?.toLowerCase().includes(q)
      || item.description?.toLowerCase().includes(q)
      || item.tags?.some(tag => tag.toLowerCase().includes(q)),
    ).slice(0, 60);
  }, [allCharacterChains, charQuery]);

  const negativeTokenCount = useMemo(
    () => parsePromptTags(activePanel?.negativePrompt ?? '').length,
    [activePanel?.negativePrompt],
  );

  const addAnchorToPanel = (panel: ComicPanel, kind: ComicAnchorKind, seed?: { label?: string; prompt?: string; negativePrompt?: string; sourceCharacterId?: string }) => {
    if (panel.anchors.length >= COMIC_ANCHOR_HARD_LIMIT) return;
    const countOfKind = panel.anchors.filter(a => a.kind === kind).length + 1;
    const bubbleCount = panel.anchors.filter(a => a.kind === 'bubble').length;
    const next: ComicAnchor = {
      id: createUuid(),
      kind,
      label: seed?.label || `${ANCHOR_META[kind].label} ${countOfKind}`,
      prompt: seed?.prompt || '',
      negativePrompt: seed?.negativePrompt || '',
      // 气泡定位点默认落在画格上半区安全区，多泡左右错开
      x: kind === 'bubble' ? (bubbleCount % 2 === 0 ? 0.25 : 0.75) : 0.5,
      y: kind === 'bubble' ? (bubbleCount % 2 === 0 ? 0.18 : 0.22) : 0.5,
      enabled: true,
      ...(kind === 'bubble' ? { bubbleShape: undefined, bubbleText: '', bubbleWritingMode: 'vertical' as const } : {}),
      ...(seed?.sourceCharacterId ? { sourceCharacterId: seed.sourceCharacterId } : {}),
    };
    onUpdatePanel(panel.id, current => ({ ...current, anchors: [...current.anchors, next] }), true);
    setExpandedAnchorId(next.id);
    onSelect({ kind: 'panel-anchor', panelId: panel.id, id: next.id });
  };

  const activeBreakout = selection?.kind === 'breakout' && activePanel
    ? draft.aiPage.breakoutLayers?.find(layer => layer.id === selection.id && layer.homePanelId === activePanel.id)
    : undefined;
  const foregroundList = breakoutActions && (
    <ComicBreakoutList draft={draft} panel={activePanel} actions={breakoutActions} onSelect={onSelect} />
  );

  const indexBar = (
    <>
      <div className="flex h-9 flex-none items-center gap-1.5 border-b border-gray-200/60 px-3 dark:border-gray-800/60">
        <span className="flex-none text-meta font-semibold text-gray-400">{t('格')}</span>
        <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {draft.panels.map((panel, index) => {
            const isActive = activePanel?.id === panel.id;
            const hasLegacyPanelImage = !hasPageImage && Boolean(panel.image?.url);
            return (
              <button
                key={panel.id}
                type="button"
                aria-label={t('切换到第 {0} 格', [index + 1])}
                aria-pressed={isActive}
                onClick={() => onSelect({ kind: 'panel', id: panel.id })}
                {...COMIC_CONTROL_PROPS}
                data-control-size="compact"
                data-active={isActive ? 'true' : undefined}
                className={`comic-panel-index relative inline-flex h-6 min-w-6 flex-none items-center justify-center rounded-md border px-1.5 text-xs font-semibold tabular-nums transition-colors ${
                  isActive
                    ? COMIC_ACTIVE_CONTROL_CLASS
                    : 'border-transparent text-gray-500 hover:bg-gray-100 hover:text-gray-900 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-gray-200'
                }`}
              >
                <span>{index + 1}</span>
                {hasLegacyPanelImage && (
                  <span aria-hidden="true" className="absolute right-0.5 top-0.5 h-1.5 w-1.5 rounded-full bg-emerald-500" />
                )}
              </button>
            );
          })}
        </div>
        <div className="flex flex-none items-center gap-0.5">
          <ComicMiniIconButton size="sm" label={t('新增分镜格')} onClick={onQuickAddPanel}>
            <Plus />
          </ComicMiniIconButton>
          <ComicMiniIconButton
            ref={pageImageMenuBtnRef}
            size="sm"
            label={t('整页底图')}
            aria-haspopup="menu"
            aria-expanded={pageImageMenuOpen}
            active={pageImageMenuOpen}
            onClick={() => {
              setPanelMenuOpen(false);
              setPageImageMenuOpen(open => !open);
            }}
          >
            <ImageIcon />
          </ComicMiniIconButton>
          {activePanel && !activeBreakout && (
            <ComicMiniIconButton
              ref={panelMenuBtnRef}
              size="sm"
              label={t('分镜格更多操作')}
              aria-haspopup="menu"
              aria-expanded={panelMenuOpen}
              active={panelMenuOpen}
              onClick={() => {
                setPageImageMenuOpen(false);
                setPanelMenuOpen(open => !open);
              }}
            >
              <MoreVertical />
            </ComicMiniIconButton>
          )}
        </div>
        <input
          ref={pageFileInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif"
          aria-hidden="true"
          className="hidden"
          onChange={e => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file) onUploadPageImage(file);
          }}
        />
      </div>
      {activePanel && !activeBreakout && hasPageImage && (
        <div className="flex shrink-0 flex-wrap items-center justify-end gap-x-2 gap-y-1 border-b border-gray-200/60 px-3 py-1.5 text-xs dark:border-gray-800/60">
          <label className="flex grow items-center gap-1.5 text-gray-600 dark:text-gray-300">
            <span className="shrink-0">{t('强度')}</span>
            <input
              type="range"
              aria-label={t('重绘强度')}
              min={0}
              max={1}
              step={0.01}
              value={redrawStrength}
              disabled={generating}
              onChange={event => setRedrawStrength(event.currentTarget.valueAsNumber)}
              className="h-7 w-14 grow cursor-pointer accent-[var(--nai-accent)] disabled:opacity-50"
            />
            <span className="font-medium tabular-nums">{redrawStrength.toFixed(2)}</span>
          </label>
          <ToolbarButton
            disabled={generating}
            className="!px-2"
            onClick={() => onRedrawPanel(activePanel.id, redrawStrength)}
          >
            <RefreshCw aria-hidden="true" className={generatingPanelId === activePanel.id ? 'animate-spin' : undefined} />
            <span>{t('重绘本格')}</span>
          </ToolbarButton>
        </div>
      )}
      {pageImageMenuOpen && (
        <AnchoredToolbarPopover
          anchorRef={pageImageMenuBtnRef}
          title={t('整页底图')}
          width={200}
          compact
          onClose={() => setPageImageMenuOpen(false)}
        >
          <button
            type="button"
            className={TOOLBAR_MENU_CLASS}
            onClick={() => {
              setPageImageMenuOpen(false);
              pageFileInputRef.current?.click();
            }}
          >
            <Upload aria-hidden="true" />
            <span>{t('上传整页底图')}</span>
          </button>
          <button
            type="button"
            className={TOOLBAR_MENU_CLASS}
            onClick={() => {
              setPageImageMenuOpen(false);
              onOpenPageHistoryPicker();
            }}
          >
            <ImageIcon aria-hidden="true" />
            <span>{t('从历史选整页图')}</span>
          </button>
          {hasOriginalPageImage && (
            <button
              type="button"
              className={TOOLBAR_MENU_CLASS}
              onClick={() => {
                setPageImageMenuOpen(false);
                onRestoreOriginalPageImage();
              }}
            >
              <RotateCcw aria-hidden="true" />
              <span>{t('恢复首次生成原图')}</span>
            </button>
          )}
          {hasPageImage && (
            <button
              type="button"
              className={`${TOOLBAR_MENU_CLASS} text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/30`}
              onClick={() => {
                setPageImageMenuOpen(false);
                onClearPageImage();
              }}
            >
              <Trash2 aria-hidden="true" />
              <span>{t('清空整页底图')}</span>
            </button>
          )}
        </AnchoredToolbarPopover>
      )}
    </>
  );

  if (!activePanel) {
    return (
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
        {indexBar}
        <div className="comic-scroll-area flex min-h-0 flex-1 flex-col overflow-y-auto text-xs">
          {foregroundList}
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
        </div>
      </div>
    );
  }
  if (activeBreakout && breakoutActions) {
    return (
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
        {indexBar}
        <ComicBreakoutControls
          layer={activeBreakout}
          actions={breakoutActions}
          onBack={() => onSelect({ kind: 'panel', id: activePanel.id })}
        />
      </div>
    );
  }
  const guard = evaluateAnchorGuard(activePanel.anchors, draft.dialogueMode);
  const overSoftAnchorLimit = guard.activeCount > COMIC_ANCHOR_SOFT_LIMIT;
  const anchorLimitHint = guard.level === 'hard-exceeded'
    ? t('超过 24 个定位点上限，请精简后再生成')
    : overSoftAnchorLimit
      ? t('超过 12 个定位点，人物细节可能下降')
      : undefined;
  const reachedAnchorHardLimit = activePanel.anchors.length >= COMIC_ANCHOR_HARD_LIMIT;
  const canUndoClear = Boolean(clearedPromptBackup && clearedPromptBackup.panelId === activePanel.id);
  const negativeMeta = activePanel.negativePrompt.trim() ? (
    <span className="inline-flex items-center gap-1">
      <span aria-hidden="true" data-prompt-presence="negative" className="inline-block h-1.5 w-1.5 rounded-full bg-[var(--nai-accent)]" />
      {negativeTokenCount > 0 && <span>{t('{0} 词', [negativeTokenCount])}</span>}
    </span>
  ) : undefined;

  return (
    <>
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
        {indexBar}
        <div className="comic-scroll-area min-h-0 flex-1 overflow-y-auto text-xs">
          <ComicPanelActions
            panel={activePanel}
            pageW={draft.width}
            pageH={draft.height}
            onAddBreakout={onAddBreakout}
            onSetPanelBleed={isAiFreeLayout ? undefined : onSetPanelBleed}
            generating={generating}
          />
          {foregroundList}
          {!hasPageImage && Boolean(activePanel.image?.url) && (
            <div className="flex items-center gap-2 border-b border-gray-200/60 px-3.5 py-2 dark:border-gray-800/60">
              <span className={`flex-none ${COMIC_FIELD_LABEL_CLASS}`}>{t('缩放')}</span>
              <input
                type="range"
                aria-label={t('格内缩放')}
                min={50}
                max={400}
                value={Math.round((activePanel.image?.scale || 1) * 100)}
                onPointerDown={() => onBeginPanelSliderEdit?.()}
                onFocus={() => onBeginPanelSliderEdit?.()}
                onChange={e => onUpdatePanel(activePanel.id, p => p.image ? ({ ...p, image: { ...p.image, scale: Number(e.target.value) / 100 } }) : p, false)}
                onPointerUp={() => (onCommitPanelSliderEdit ? onCommitPanelSliderEdit(activePanel.id) : onUpdatePanel(activePanel.id, p => p, true))}
                onBlur={() => (onCommitPanelSliderEdit ? onCommitPanelSliderEdit(activePanel.id) : onUpdatePanel(activePanel.id, p => p, true))}
                className="min-w-0 flex-1 accent-[var(--nai-accent)]"
              />
              <span className="w-9 flex-none text-right font-mono text-micro tabular-nums text-gray-500">
                {Math.round((activePanel.image?.scale || 1) * 100)}%
              </span>
              <button
                type="button"
                data-control-size="compact"
                onClick={() => onUpdatePanel(activePanel.id, p => p.image ? ({ ...p, image: { ...p.image, offsetX: 0, offsetY: 0, scale: 1 } }) : p, true)}
                className="inline-flex h-7 flex-none items-center rounded-md px-2 text-meta font-medium text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-800 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-gray-200"
              >
                {t('重置')}
              </button>
              <button
                type="button"
                data-control-size="compact"
                onClick={() => onUpdatePanel(activePanel.id, p => ({ ...p, image: undefined }), true)}
                className="inline-flex h-7 flex-none items-center rounded-md px-2 text-meta font-medium text-gray-500 transition-colors hover:bg-gray-100 hover:text-red-600 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-red-400"
              >
                {t('清图')}
              </button>
            </div>
          )}

          {/* 画面（不折叠） */}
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
        </ComicInspectorSection>

        {/* 负面词（统一折叠，默认收起） */}
        <ComicInspectorSection
          title={t('负面词')}
          meta={negativeMeta}
          collapsible
          open={negOpen}
          onOpenChange={setNegOpen}
        >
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
        </ComicInspectorSection>

        {/* 3. 定位点（不折叠） */}
        <ComicInspectorSection
          title={t('定位点')}
          meta={guard.activeCount > 0 ? (
            <span
              className={guard.level === 'hard-exceeded' ? 'text-red-600 dark:text-red-400' : overSoftAnchorLimit ? 'text-amber-600 dark:text-amber-400' : ''}
              title={anchorLimitHint}
            >
              {t('已用 {0} / 建议 {1}', [guard.activeCount, COMIC_ANCHOR_SOFT_LIMIT])}
            </span>
          ) : undefined}
          actions={(
            <>
              <button
                type="button"
                {...COMIC_CONTROL_PROPS}
                data-control-size="compact"
                data-active={characterPickerOpen || undefined}
                aria-label={t('添加角色定位')}
                aria-expanded={characterPickerOpen}
                disabled={reachedAnchorHardLimit}
                title={reachedAnchorHardLimit ? t('单格已达 24 个定位点上限') : undefined}
                onClick={() => setCharacterPickerOpen(open => !open)}
                className={`${ANCHOR_ADD_BUTTON_CLASS} ${characterPickerOpen ? COMIC_ACTIVE_CONTROL_CLASS : ANCHOR_ADD_BUTTON_IDLE_CLASS}`}
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t('角色')}</span>
              </button>

              {draft.dialogueMode === 'ai-bubble' && (
                <button
                  type="button"
                  {...COMIC_CONTROL_PROPS}
                  data-control-size="compact"
                  aria-label={t('添加气泡定位')}
                  disabled={reachedAnchorHardLimit}
                  title={reachedAnchorHardLimit ? t('单格已达 24 个定位点上限') : undefined}
                  onClick={() => addAnchorToPanel(activePanel, 'bubble')}
                  className={`${ANCHOR_ADD_BUTTON_CLASS} ${ANCHOR_ADD_BUTTON_IDLE_CLASS}`}
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{t('气泡')}</span>
                </button>
              )}
            </>
          )}
        >
          {bookCastMembers && bookCastMembers.length > 0 && (
            <div className="flex min-w-0 flex-wrap items-center gap-1" data-manual-cast-members>
              <span className="flex-none pr-0.5 text-micro font-semibold text-gray-400">{t('本话角色')}</span>
              {bookCastMembers.map(member => {
                const label = member.label.trim() || t('未命名角色');
                return (
                  <button
                    key={member.id}
                    type="button"
                    {...COMIC_CONTROL_PROPS}
                    data-control-size="compact"
                    aria-label={t('添加本话角色定位：{0}', [label])}
                    disabled={reachedAnchorHardLimit}
                    title={reachedAnchorHardLimit ? t('单格已达 24 个定位点上限') : label}
                    onClick={() => addAnchorToPanel(activePanel, 'character', {
                      label: member.label,
                      prompt: member.prompt,
                      negativePrompt: member.negativePrompt || '',
                      sourceCharacterId: member.characterChainId,
                    })}
                    className="inline-flex h-6 max-w-full items-center rounded-md border border-gray-200 bg-white px-1.5 text-micro font-medium text-gray-600 transition-colors hover:border-[color-mix(in_srgb,var(--nai-accent)_45%,transparent)] hover:text-[var(--nai-accent)] disabled:cursor-not-allowed disabled:opacity-40 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300"
                  >
                    <span className="max-w-[7rem] truncate">{label}</span>
                  </button>
                );
              })}
            </div>
          )}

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
            <div className="space-y-1">
              {activePanel.anchors.map((anchor, idx) => {
                const isExpanded = expandedAnchorId === anchor.id;
                const meta = ANCHOR_META[anchor.kind];
                const KindIcon = meta.icon;
                const anchorLabel = anchor.label || t(meta.label);
                const isLegacyIgnoredBubble = draft.dialogueMode === 'clean-vector' && anchor.kind === 'bubble';
                const trimmedBubbleText = anchor.kind === 'bubble' ? anchor.bubbleText?.trim() || '' : '';
                const bubbleCaption = anchor.kind !== 'bubble' || isExpanded
                  ? ''
                  : trimmedBubbleText === ''
                    ? t('空泡')
                    : trimmedBubbleText !== anchor.label ? trimmedBubbleText : '';
                const legacyIgnoredTone = isLegacyIgnoredBubble ? ' opacity-60' : '';
                const labelToneClass = isExpanded
                  ? `font-medium${legacyIgnoredTone}`
                  : `text-gray-800 dark:text-gray-100${anchor.enabled ? '' : ' opacity-60'}${legacyIgnoredTone}`;
                const toggleExpanded = () => {
                  if (isExpanded) {
                    setExpandedAnchorId('');
                    onSelect({ kind: 'panel', id: activePanel.id });
                    return;
                  }
                  setExpandedAnchorId(anchor.id);
                  onSelect({ kind: 'panel-anchor', panelId: activePanel.id, id: anchor.id });
                };
                return (
                  <div
                    key={anchor.id}
                    ref={node => { anchorRowRefs.current[anchor.id] = node; }}
                    data-active={isExpanded || undefined}
                    className="appearance-group group overflow-hidden rounded-lg border border-gray-200/70 dark:border-gray-700/70"
                  >
                    <div className="flex min-h-8 items-center gap-1.5 px-2.5 py-1">
                      <button
                        type="button"
                        aria-expanded={isExpanded}
                        aria-label={t('展开或收起定位点 {0}：{1}', [idx + 1, anchorLabel])}
                        onClick={toggleExpanded}
                        className="inline-flex h-5 w-5 flex-none items-center justify-center rounded text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--nai-accent)] dark:hover:bg-gray-800 dark:hover:text-gray-200"
                      >
                        <ChevronRight
                          aria-hidden="true"
                          className={`h-3.5 w-3.5 transition-transform ${isExpanded ? 'rotate-90' : ''}`}
                        />
                      </button>
                      <input
                        type="checkbox"
                        aria-label={t('启用定位点 {0}：{1}', [idx + 1, anchorLabel])}
                        checked={anchor.enabled}
                        onChange={e => onUpdatePanel(activePanel.id, p => ({
                          ...p,
                          anchors: p.anchors.map(a => a.id === anchor.id ? { ...a, enabled: e.target.checked } : a),
                        }), true)}
                        className="h-3.5 w-3.5 flex-none rounded accent-[var(--nai-accent)]"
                      />
                      <button
                        type="button"
                        aria-expanded={isExpanded}
                        aria-label={t('展开或收起定位点 {0}：{1}', [idx + 1, anchorLabel])}
                        onClick={toggleExpanded}
                        className="flex min-w-0 flex-1 items-center gap-1.5 rounded-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--nai-accent)]"
                      >
                        <KindIcon className={`w-3.5 h-3.5 shrink-0 ${meta.iconClass} ${anchor.enabled ? '' : 'opacity-40'}${legacyIgnoredTone}`} aria-hidden="true" />
                        <span className="flex-none text-micro tabular-nums text-gray-400">{idx + 1}</span>
                        <span className={`min-w-0 flex-1 truncate text-sm ${labelToneClass}`}>
                          {anchorLabel}
                        </span>
                        {isLegacyIgnoredBubble && (
                          <span className="flex-none rounded bg-slate-100 px-1 py-px text-micro font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                            {t('后期模式忽略')}
                          </span>
                        )}
                        {bubbleCaption && (
                          <span className="min-w-0 max-w-[45%] flex-none truncate text-micro text-gray-500 dark:text-gray-400">
                            {bubbleCaption}
                          </span>
                        )}
                      </button>
                      <ComicMiniIconButton
                        label={t('删除定位点 {0}：{1}', [idx + 1, anchorLabel])}
                        danger
                        onClick={e => {
                          e.stopPropagation();
                          if (isExpanded) setExpandedAnchorId('');
                          onUpdatePanel(activePanel.id, p => ({
                            ...p,
                            anchors: p.anchors.filter(a => a.id !== anchor.id),
                          }), true);
                          if (selection?.kind === 'panel-anchor' && selection.panelId === activePanel.id && selection.id === anchor.id) {
                            onSelect({ kind: 'panel', id: activePanel.id });
                          }
                        }}
                        className="opacity-100 md:opacity-0 md:group-hover:opacity-100 md:group-focus-within:opacity-100 md:focus-visible:opacity-100"
                      >
                        <Trash2 />
                      </ComicMiniIconButton>
                    </div>
                    {isExpanded && (
                      <div className="space-y-2 border-t border-gray-200/60 px-2.5 pb-2.5 pt-2 dark:border-gray-700/60">
                        <input
                          type="text"
                          {...COMIC_CONTROL_PROPS}
                          data-control-size="compact"
                          aria-label={t('定位点名称')}
                          value={anchor.label}
                          onChange={e => onUpdatePanel(activePanel.id, p => ({
                            ...p,
                            anchors: p.anchors.map(a => a.id === anchor.id ? { ...a, label: e.target.value } : a),
                          }), false)}
                          onBlur={() => onUpdatePanel(activePanel.id, p => p, true)}
                          className="mobile-touch h-8 w-full min-w-0 rounded-[var(--workspace-control-radius,0.5rem)] border border-gray-200 bg-gray-50 px-2.5 text-xs text-gray-900 outline-none transition focus:border-[var(--nai-accent)] focus:ring-1 focus:ring-[var(--nai-accent)] dark:border-gray-700 dark:bg-gray-900/90 dark:text-gray-100"
                        />
                        {anchor.kind === 'bubble' ? (
                          <>
                            <div className="space-y-1">
                              <span className={COMIC_FIELD_LABEL_CLASS}>{t('台词')}</span>
                              <input
                                type="text"
                                {...COMIC_CONTROL_PROPS}
                                data-control-size="compact"
                                aria-label={t('台词')}
                                value={anchor.bubbleText || ''}
                                onChange={e => onUpdatePanel(activePanel.id, p => ({
                                  ...p,
                                  anchors: p.anchors.map(a => a.id === anchor.id ? { ...a, bubbleText: e.target.value } : a),
                                }), false)}
                                onBlur={() => onUpdatePanel(activePanel.id, p => p, true)}
                                placeholder={t('留空 = AI 画空泡；填词 = AI 直出文字')}
                                className="mobile-touch h-8 w-full min-w-0 rounded-[var(--workspace-control-radius,0.5rem)] border border-gray-200 bg-gray-50 px-2.5 text-xs text-gray-900 outline-none transition focus:border-[var(--nai-accent)] focus:ring-1 focus:ring-[var(--nai-accent)] dark:border-gray-700 dark:bg-gray-900/90 dark:text-gray-100"
                              />
                            </div>
                            <ComicPromptField
                              label={t('补充提示词')}
                              ariaLabel={`${anchorLabel} · ${t('补充提示词')}`}
                              rows={2}
                              compact
                              promptLibraryActions={false}
                              value={anchor.prompt}
                              onChange={val => onUpdatePanel(activePanel.id, p => ({
                                ...p,
                                anchors: p.anchors.map(a => a.id === anchor.id ? { ...a, prompt: val } : a),
                              }), false)}
                              onCopy={copyPrompt}
                              placeholder={t('选填，默认普通黑边白底对白泡（如 spiky shout bubble）')}
                            />
                          </>
                        ) : (
                          <ComicPromptField
                            label={t('定位提示词')}
                            ariaLabel={`${anchorLabel} · ${t('提示词')}`}
                            rows={2}
                            compact
                            libraryField={POSITIVE_LIBRARY_FIELD}
                            value={anchor.prompt}
                            onChange={val => onUpdatePanel(activePanel.id, p => ({
                              ...p,
                              anchors: p.anchors.map(a => a.id === anchor.id ? { ...a, prompt: val } : a),
                            }), false)}
                            onCopy={copyPrompt}
                            placeholder={t('外观、动作、物件或景别提示词')}
                          />
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </ComicInspectorSection>
        </div>
      </div>

      {/* 当前格 ⋮ 菜单 */}
      {panelMenuOpen && activePanel && (
        <AnchoredToolbarPopover
          anchorRef={panelMenuBtnRef}
          title={t('分镜格操作')}
          width={264}
          compact
          onClose={() => setPanelMenuOpen(false)}
        >
          {hasPageImage && (
            <button
              type="button"
              className={TOOLBAR_MENU_CLASS}
              disabled={generating}
              onClick={() => {
                onRedrawPanel(activePanel.id, redrawStrength);
                setPanelMenuOpen(false);
              }}
            >
              <RefreshCw aria-hidden="true" />
              <span>{t('重绘本格')}</span>
            </button>
          )}
          {onTogglePanelOverlay && (
            <button
              type="button"
              className={TOOLBAR_MENU_CLASS}
              onClick={() => { onTogglePanelOverlay(activePanel.id); setPanelMenuOpen(false); }}
            >
              <Layers aria-hidden="true" />
              <span>{activePanel.inset ? t('取消叠框') : t('叠框')}</span>
            </button>
          )}
          {onTogglePanelBorderless && !isAiFreeLayout && (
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
            <div className={isAiFreeLayout ? 'grid grid-cols-1 gap-3' : 'grid grid-cols-2 gap-3'}>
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
                  onPointerDown={() => onBeginPanelSliderEdit?.()}
                  onFocus={() => onBeginPanelSliderEdit?.()}
                  onChange={e => onUpdatePanel(activePanel.id, p => ({ ...p, rotation: Number(e.target.value) }), false)}
                  onPointerUp={() => (onCommitPanelSliderEdit ? onCommitPanelSliderEdit(activePanel.id) : onUpdatePanel(activePanel.id, p => p, true))}
                  onBlur={() => (onCommitPanelSliderEdit ? onCommitPanelSliderEdit(activePanel.id) : onUpdatePanel(activePanel.id, p => p, true))}
                  className="block w-full min-w-0 accent-[var(--nai-accent)]"
                />
              </label>
              {!isAiFreeLayout && (
                <>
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
                      onPointerDown={() => onBeginPanelSliderEdit?.()}
                      onFocus={() => onBeginPanelSliderEdit?.()}
                      onChange={e => onUpdatePanel(activePanel.id, p => ({ ...p, borderWidth: Number(e.target.value) }), false)}
                      onPointerUp={() => (onCommitPanelSliderEdit ? onCommitPanelSliderEdit(activePanel.id) : onUpdatePanel(activePanel.id, p => p, true))}
                      onBlur={() => (onCommitPanelSliderEdit ? onCommitPanelSliderEdit(activePanel.id) : onUpdatePanel(activePanel.id, p => p, true))}
                      className="block w-full min-w-0 accent-[var(--nai-accent)]"
                    />
                  </label>
                  <label className="flex items-center justify-between gap-1.5">
                    <span className={COMIC_FIELD_LABEL_CLASS}>{t('边框色')}</span>
                    <input
                      type="color"
                      data-swatch="true"
                      aria-label={t('画格边框颜色')}
                      value={activePanel.borderColor || '#111827'}
                      onChange={e => onUpdatePanel(activePanel.id, p => ({ ...p, borderColor: e.target.value }), true)}
                      className={`h-6 w-8 cursor-pointer rounded-md bg-transparent ${COMIC_SWATCH_SURFACE_CLASS}`}
                    />
                  </label>
                  <label className="flex items-center justify-between gap-1.5">
                    <span className={COMIC_FIELD_LABEL_CLASS}>{t('底色')}</span>
                    <input
                      type="color"
                      data-swatch="true"
                      aria-label={t('画格背景底色')}
                      value={activePanel.backgroundColor || '#f8fafc'}
                      onChange={e => onUpdatePanel(activePanel.id, p => ({ ...p, backgroundColor: e.target.value }), true)}
                      className={`h-6 w-8 cursor-pointer rounded-md bg-transparent ${COMIC_SWATCH_SURFACE_CLASS}`}
                    />
                  </label>
                </>
              )}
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
      {promptMenuOpen && activePanel && (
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
