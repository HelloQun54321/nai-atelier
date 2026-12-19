import { t, useLanguage } from '../services/i18n';
import React, { Suspense, useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { ClipboardPaste, Dice5, Image as ImageIcon, ImagePlus, ListChecks, Package, Plus, ScanSearch, Sparkles, X } from 'lucide-react';
import { IconButton, PageSpinner, ToolbarButton, WorkspaceChrome, WorkspaceToolbar } from './DesignSystem';
import { ToolbarOverflowMenu } from './ToolbarOverflowMenu';
import { ImagePreviewPortal } from './ImagePreviewPortal';
import { isTopmostModal, useModalA11y } from './useModalA11y';
import { PromptCaptureDialog } from './PromptCaptureDialog';
import { PromptExtractDialog } from './PromptExtractDialog';
import { PromptLibraryGenerateDialog } from './PromptLibraryGenerateDialog';
import { ImageTaggerPanel } from './ImageTaggerPanel';
import type { ExtractedEntryDraft } from '../services/extractedPromptEntry';
import type { PromptLibraryCategoryTreeState } from '../services/promptLibraryCategoryTree';
import type { PromptLibraryTreeState } from '../services/promptLibraryDirectories';
import type { PromptPurposeId } from '../services/promptPurposes.mjs';
import { useMobileHistoryLayer, type ToolbarOverflowItem } from './MobileUI';
import type { ChainType, PromptChain } from '../types';

export type ContentLibrarySection = 'items' | 'saved' | 'originals';

export interface ContentLibraryBrowseActions {
  onExtract?: () => void;
  onCapture?: () => void;
  onGenerate?: (target?: 'fragment' | 'combination', initialCombinationTags?: string[], categoryTree?: PromptLibraryCategoryTreeState) => void;
  onReverse?: () => void;
  onReverseForComposer?: () => void;
  composerReverseText?: { text: string; token: number } | null;
  onSelectingChange: (selecting: boolean) => void;
  onScopeChange: (scope: 'items' | 'saved') => void;
  onActiveDirectoryIdsChange: (directoryIds: string[]) => void;
  registerCoverSettingsOpener: (opener: (() => void) | null) => void;
  registerDuplicatesOpener: (opener: (() => void) | null) => void;
  registerPackageOpener: (opener: (() => void) | null) => void;
  registerSelectionStarter: (starter: (() => void) | null, available?: boolean) => void;
  registerCombinationComposerOpener: (opener: (() => void) | null) => void;
}

const SECTIONS: ReadonlyArray<readonly [ContentLibrarySection, string]> = [
  ['items', '片段'],
  ['saved', '组合'],
];

interface ContentLibraryPageProps {
  directories?: PromptLibraryTreeState;
  combinationFolders?: string[];
  section: ContentLibrarySection;
  onSectionChange: (section: ContentLibrarySection) => void;
  active?: boolean;
  rollOpen: boolean;
  rollTitle?: string;
  onRollOpenChange: (open: boolean) => void;
  onCapture?: (text: string, name: string, category: string, tags?: string[], directoryIds?: string[], purposes?: PromptPurposeId[]) => Promise<string | void>;
  onGenerateCreate?: (name: string, description: string, type: ChainType, data?: Partial<PromptChain>) => Promise<string | undefined>;
  onGenerateSaved?: () => void;
  onExtractSave?: (draft: ExtractedEntryDraft) => Promise<void>;
  notify?: (message: string, type?: 'success' | 'error') => void;
  onCaptureSaved?: (id?: string) => void;
  onViewCaptured?: (id: string) => void;
  browse?: (toolbarSlot: HTMLElement | null, actions?: ContentLibraryBrowseActions) => React.ReactNode;
  /** 无 browse 时按分区挂载；主浏览模式不传。 */
  items?: (toolbarSlot: HTMLElement | null) => React.ReactNode;
  roll: (toolbarSlot: HTMLElement | null) => React.ReactNode;
  saved?: (toolbarSlot: HTMLElement | null) => React.ReactNode;
  originals?: (toolbarSlot: HTMLElement | null) => React.ReactNode;
}

const Loading = () => <PageSpinner />;

const RollDialog: React.FC<{ open: boolean; title?: string; onClose: () => void; children: ContentLibraryPageProps['roll'] }> = ({ open, title = '随机搭配', onClose, children }) => {
  const dialogRef = useModalA11y<HTMLDivElement>(open);
  const requestClose = useMobileHistoryLayer(open, onClose, 'content-roll');
  const [toolbarSlot, setToolbarSlot] = useState<HTMLElement | null>(null);
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented && isTopmostModal(dialogRef.current)) {
        event.preventDefault(); requestClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, requestClose, dialogRef]);
  return <div hidden={!open} className={open ? 'fixed inset-0 z-[1200] flex items-center justify-center bg-black/40 backdrop-blur-sm sm:p-4' : 'hidden'}
    onClick={event => { if (event.target === event.currentTarget && isTopmostModal(dialogRef.current)) requestClose(); }}>
    <div ref={dialogRef} role="dialog" aria-modal="true" aria-label={t(title)}
      className="content-library content-roll-dialog appearance-panel flex h-dvh w-full flex-col overflow-hidden border border-gray-200 bg-gray-50 shadow-2xl dark:border-gray-700 dark:bg-gray-950 sm:h-[min(900px,90dvh)] sm:max-w-[1400px] sm:rounded-2xl">
      <header className="appearance-surface flex shrink-0 items-center gap-3 border-b border-gray-200 bg-white px-4 py-2 dark:border-gray-800 dark:bg-gray-900">
        <Dice5 className="h-5 w-5 text-indigo-500" /><h2 className="flex-1 text-sm font-semibold">{t(title)}</h2>
        <IconButton label="关闭搭配面板" onClick={() => { if (isTopmostModal(dialogRef.current)) requestClose(); }}><X /></IconButton>
      </header>
      <div ref={setToolbarSlot} className="content-roll-dialog-tools flex shrink-0 items-center gap-2 border-b border-gray-200 px-4 py-3 dark:border-gray-800" />
      <Suspense fallback={<Loading />}>{children(toolbarSlot)}</Suspense>
    </div>
  </div>;
};

/** 两个主分区按需保留，搭配独立打开；隐藏面板保留草稿和原列表位置。 */
export const ContentLibraryPage: React.FC<ContentLibraryPageProps> = ({
  directories,
  combinationFolders = [],
  section: requestedSection,
  onSectionChange,
  active = true,
  rollOpen,
  rollTitle,
  onRollOpenChange,
  onCapture,
  onGenerateCreate,
  onGenerateSaved,
  onExtractSave,
  notify,
  onCaptureSaved,
  onViewCaptured,
  browse,
  items,
  roll,
  saved,
}) => {
  useLanguage();
  const section = requestedSection === 'saved' ? 'saved' : 'items';
  const id = useId();
  const [toolbarSlot, setToolbarSlot] = useState<HTMLElement | null>(null);
  const [mounted, setMounted] = useState<ReadonlySet<ContentLibrarySection>>(() => new Set([section]));
  const [rollMounted, setRollMounted] = useState(rollOpen);
  const [captureOpen, setCaptureOpen] = useState(false);
  const [generateOpen, setGenerateOpen] = useState(false);
  const [generateTarget, setGenerateTarget] = useState<'fragment' | 'combination'>('fragment');
  const [generateComboTags, setGenerateComboTags] = useState<string[]>([]);
  const [generateCategoryTree, setGenerateCategoryTree] = useState<PromptLibraryCategoryTreeState | undefined>(undefined);
  const [extractOpen, setExtractOpen] = useState(false);
  const [reverseTarget, setReverseTarget] = useState<'capture' | 'composer' | 'direct' | null>(null);
  const [captureReverseText, setCaptureReverseText] = useState<{ text: string; token: number } | null>(null);
  const [composerReverseText, setComposerReverseText] = useState<{ text: string; token: number } | null>(null);
  const [captured, setCaptured] = useState<{ id?: string } | null>(null);
  const [selecting, setSelecting] = useState(false);
  const [activeScope, setActiveScope] = useState<'items' | 'saved'>('items');
  const [activeDirectoryIds, setActiveDirectoryIds] = useState<string[]>([]);
  const [canStartSelection, setCanStartSelection] = useState(false);
  const [hasSelectionStarter, setHasSelectionStarter] = useState(false);
  const [hasCoverSettingsOpener, setHasCoverSettingsOpener] = useState(false);
  const [hasDuplicatesOpener, setHasDuplicatesOpener] = useState(false);
  const [hasPackageOpener, setHasPackageOpener] = useState(false);
  const [hasCombinationComposerOpener, setHasCombinationComposerOpener] = useState(false);
  const [mobile, setMobile] = useState(() => typeof window !== 'undefined' && window.innerWidth < 768);
  const coverSettingsOpenerRef = useRef<(() => void) | null>(null);
  const duplicatesOpenerRef = useRef<(() => void) | null>(null);
  const packageOpenerRef = useRef<(() => void) | null>(null);
  const selectionStarterRef = useRef<(() => void) | null>(null);
  const combinationComposerOpenerRef = useRef<(() => void) | null>(null);

  const rollLabel = rollTitle || (browse ? '搭配' : '随机搭配');

  useLayoutEffect(() => {
    const sync = () => setMobile(window.innerWidth < 768);
    window.addEventListener('resize', sync);
    return () => window.removeEventListener('resize', sync);
  }, []);

  useEffect(() => {
    if (!captured) return;
    const timer = window.setTimeout(() => setCaptured(null), 8000);
    return () => window.clearTimeout(timer);
  }, [captured]);

  useEffect(() => {
    setMounted(previous => previous.has(section) ? previous : new Set(previous).add(section));
  }, [section]);

  useEffect(() => { if (rollOpen) setRollMounted(true); }, [rollOpen]);

  const registerCoverSettingsOpener = useCallback((opener: (() => void) | null) => {
    coverSettingsOpenerRef.current = opener;
    setHasCoverSettingsOpener(Boolean(opener));
  }, []);

  const registerDuplicatesOpener = useCallback((opener: (() => void) | null) => {
    duplicatesOpenerRef.current = opener;
    setHasDuplicatesOpener(Boolean(opener));
  }, []);

  const registerPackageOpener = useCallback((opener: (() => void) | null) => {
    packageOpenerRef.current = opener;
    setHasPackageOpener(Boolean(opener));
  }, []);

  const registerSelectionStarter = useCallback((starter: (() => void) | null, available = true) => {
    selectionStarterRef.current = starter;
    setHasSelectionStarter(Boolean(starter));
    setCanStartSelection(Boolean(starter && available));
  }, []);

  const registerCombinationComposerOpener = useCallback((opener: (() => void) | null) => {
    combinationComposerOpenerRef.current = opener;
    setHasCombinationComposerOpener(Boolean(opener));
  }, []);

  const browseActions: ContentLibraryBrowseActions = {
    onExtract: onExtractSave ? () => setExtractOpen(true) : undefined,
    onCapture: onCapture ? () => setCaptureOpen(true) : undefined,
    onGenerate: onGenerateCreate ? (target, comboTags, comboTree) => {
      setGenerateTarget(target === 'combination' ? 'combination' : 'fragment');
      setGenerateComboTags(Array.isArray(comboTags) ? comboTags : []);
      setGenerateCategoryTree(comboTree);
      setGenerateOpen(true);
    } : undefined,
    onReverse: onCapture ? () => setReverseTarget('capture') : undefined,
    onReverseForComposer: onCapture ? () => setReverseTarget('composer') : undefined,
    composerReverseText,
    onSelectingChange: setSelecting,
    onScopeChange: setActiveScope,
    onActiveDirectoryIdsChange: setActiveDirectoryIds,
    registerCoverSettingsOpener,
    registerDuplicatesOpener,
    registerPackageOpener,
    registerSelectionStarter,
    registerCombinationComposerOpener,
  };

  const pane = (key: ContentLibrarySection, node: () => React.ReactNode) => mounted.has(key)
    ? <div role="tabpanel" hidden={section !== key} id={`${id}-${key}-panel`} aria-labelledby={`${id}-${key}-tab`} data-content-library-pane={key} className={section === key ? 'flex min-h-0 flex-1 flex-col' : 'hidden'}><Suspense fallback={<Loading />}>{node()}</Suspense></div>
    : null;

  // 顶栏「更多」保持克制，与风格串页对齐：查找重复项、导入/导出提示词包、封面生成设置（手机外加多选）。
  const browseOverflowItems: ToolbarOverflowItem[] = [
    ...(mobile && hasSelectionStarter && !selecting ? [{ label: '多选', icon: <ListChecks />, onClick: () => selectionStarterRef.current?.(), disabled: !canStartSelection }] : []),
    ...(hasDuplicatesOpener ? [{ label: '查找重复项', icon: <ScanSearch />, onClick: () => duplicatesOpenerRef.current?.() }] : []),
    ...(hasPackageOpener ? [{ label: '导入 / 导出提示词包', icon: <Package />, onClick: () => packageOpenerRef.current?.() }] : []),
    ...(hasCoverSettingsOpener ? [{ label: '封面生成设置', icon: <ImageIcon />, onClick: () => coverSettingsOpenerRef.current?.() }] : []),
  ];

  return <div className="content-library workspace-canvas flex min-h-0 flex-1 flex-col overflow-hidden bg-gray-50 dark:bg-gray-900">
    <WorkspaceChrome>
      <WorkspaceToolbar scrollable={false} className={`content-library-toolbar ${browse ? '!flex-nowrap !gap-2' : ''}`}>
        {!browse && <div role="tablist" aria-label={t('提示词库分区')} className="appearance-segmented flex h-11 shrink-0 gap-1 rounded-xl border border-gray-200 bg-gray-100/80 p-0.5 dark:border-gray-800 dark:bg-gray-900/80 md:h-10">
          {SECTIONS.map(([key, label], index) => <button key={key} id={`${id}-${key}-tab`} aria-controls={`${id}-${key}-panel`} type="button" role="tab" aria-selected={section === key} tabIndex={section === key ? 0 : -1}
            onClick={() => onSectionChange(key)}
            onKeyDown={event => {
              const next = event.key === 'ArrowRight' ? (index + 1) % SECTIONS.length
                : event.key === 'ArrowLeft' ? (index + SECTIONS.length - 1) % SECTIONS.length
                  : event.key === 'Home' ? 0 : event.key === 'End' ? SECTIONS.length - 1 : -1;
              if (next < 0) return;
              event.preventDefault();
              onSectionChange(SECTIONS[next][0]);
              event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[next]?.focus();
            }}
            className={`appearance-segmented min-w-20 whitespace-nowrap rounded-lg px-4 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-3px] focus-visible:outline-indigo-500 ${section === key ? 'bg-white text-indigo-600 shadow-sm dark:bg-gray-800 dark:text-indigo-300' : 'text-gray-500 dark:text-gray-400'}`}>
            {t(label)}
          </button>)}
        </div>}
        <div ref={setToolbarSlot} className={`content-library-tools flex min-w-0 flex-1 items-center gap-2 ${browse ? '!order-none !basis-0 !gap-2' : ''}`} />
        {browse ? (<>
          {(hasCombinationComposerOpener || onCapture) && (
            <ToolbarButton
              tone="primary"
              className="mobile-touch !px-2.5 md:!px-3"
              onClick={() => {
                if (hasCombinationComposerOpener) combinationComposerOpenerRef.current?.();
                else setCaptureOpen(true);
              }}
              aria-label={t('新建')}
              title={t('新建')}
              aria-haspopup="dialog"
            >
              <Plus />
              <span className="toolbar-responsive-label hidden xl:inline">{t('新建')}</span>
            </ToolbarButton>
          )}
          {browseOverflowItems.length > 0 && <ToolbarOverflowMenu items={browseOverflowItems} />}
        </>) : <>
          {onCapture && <ToolbarButton onClick={() => setReverseTarget('direct')} aria-label={t('图片反推 Tag')} title={t('从图片反推 Tag 并新建条目')} aria-haspopup="dialog"><ImagePlus /><span className="hidden sm:inline">{t('图片反推')}</span></ToolbarButton>}
          {onExtractSave && <ToolbarButton onClick={() => setExtractOpen(true)} aria-label={t('AI 提取分类')} aria-haspopup="dialog"><Sparkles /><span className="hidden sm:inline">{t('AI 提取分类')}</span></ToolbarButton>}
          {onCapture && <ToolbarButton onClick={() => setCaptureOpen(true)} aria-label={t('粘贴收录')} aria-haspopup="dialog"><ClipboardPaste /><span className="hidden sm:inline">{t('粘贴收录')}</span></ToolbarButton>}
          <ToolbarButton tone="primary" className="content-library-roll-action mobile-touch !h-11 !w-11 !gap-0 !px-0 md:!h-10 md:!w-auto md:!gap-2 md:!px-3" onClick={() => onRollOpenChange(true)} aria-label={t(rollLabel)} title={t(rollLabel)} aria-haspopup="dialog"><Dice5 /><span className="hidden md:inline">{t(rollLabel)}</span></ToolbarButton>
        </>}
      </WorkspaceToolbar>
    </WorkspaceChrome>
    {/* 滚动由嵌入分区自己的 workspace-scroll-viewport 承担，这里只负责留出顶栏高度。 */}
    <div className="content-library-body flex min-h-0 flex-1 flex-col">
      {browse ? browse(toolbarSlot, browseActions) : <>{items && pane('items', () => items(section === 'items' ? toolbarSlot : null))}
      {saved && pane('saved', () => saved(section === 'saved' ? toolbarSlot : null))}</>}
    </div>
    {rollMounted && <ImagePreviewPortal><RollDialog title={rollLabel} open={active && rollOpen} onClose={() => onRollOpenChange(false)}>{roll}</RollDialog></ImagePreviewPortal>}
    {onCapture && (
      <ImagePreviewPortal>
        <PromptCaptureDialog
          directories={directories}
          allowCombination={Boolean(browse)}
          combinationFolders={combinationFolders}
          initialCategory={browse && activeScope === 'saved' ? 'combination' : 'general'}
          initialDirectoryIds={activeDirectoryIds}
          open={active && captureOpen}
          onClose={() => setCaptureOpen(false)}
          onSave={onCapture}
          onSaved={id => { setCaptured({ id }); onCaptureSaved?.(id); }}
          onOpenAiGenerate={browse && onGenerateCreate ? () => { setCaptureOpen(false); setGenerateTarget('fragment'); setGenerateComboTags([]); setGenerateOpen(true); } : undefined}
          onOpenAiExtract={browse && onExtractSave ? () => { setCaptureOpen(false); setExtractOpen(true); } : undefined}
          onReverseTag={browse ? () => setReverseTarget('capture') : undefined}
          appendText={captureReverseText}
        />
      </ImagePreviewPortal>
    )}
    {onGenerateCreate && <PromptLibraryGenerateDialog open={active && generateOpen} target={generateTarget} initialCombinationTags={generateComboTags} categoryTree={generateCategoryTree} onClose={() => setGenerateOpen(false)} onCreate={onGenerateCreate} onSaved={onGenerateSaved} directories={directories} initialDirectoryIds={activeDirectoryIds} notify={notify ?? (() => {})} />}
    {onExtractSave && <ImagePreviewPortal><PromptExtractDialog directories={directories} open={active && extractOpen} onClose={() => setExtractOpen(false)} notify={notify ?? (() => {})} onSave={onExtractSave} /></ImagePreviewPortal>}
    {onCapture && reverseTarget !== null && <ImagePreviewPortal><ImageTaggerPanel
      contextual
      open
      hideSendToLab
      onClose={() => setReverseTarget(null)}
      notify={notify ?? (() => {})}
      actionLabel={reverseTarget === 'direct' ? t('用 {count} 个 Tag 新建条目') : t('填入 {count} 个 Tag')}
      onInsert={tags => {
        const target = reverseTarget;
        setReverseTarget(null);
        if (target === 'capture') {
          setCaptureReverseText({ text: tags, token: Date.now() });
          setCaptureOpen(true);
          return;
        }
        if (target === 'composer') {
          setComposerReverseText({ text: tags, token: Date.now() });
          return;
        }
        void onCapture(tags, t('反推 Tag'), 'general', undefined, activeDirectoryIds, []);
      }}
    /></ImagePreviewPortal>}
    {active && captured && <div role="status" className="appearance-panel fixed bottom-20 left-1/2 z-[1250] flex -translate-x-1/2 items-center gap-3 rounded-xl px-4 py-3 shadow-lg"><span className="text-sm">{t('已收录')}</span>{captured.id && onViewCaptured && <button type="button" className="mobile-touch text-sm font-semibold text-indigo-600 dark:text-indigo-300" onClick={() => { onViewCaptured(captured.id!); setCaptured(null); }}>{t('查看')}</button>}</div>}
  </div>;
};
