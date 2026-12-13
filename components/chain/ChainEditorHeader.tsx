import { isPlaygroundChainId } from '../../services/workspaceTabs';
import { t, useLanguage } from '../../services/i18n';
import React, { useLayoutEffect, useRef, useState } from 'react';
import { ClipboardPaste, Copy, FileInput, FolderOpen, Languages, ListTree, LoaderCircle, Lock, MoreVertical, RotateCcw, Save, ScanSearch, SpellCheck, Tags, Undo2 } from 'lucide-react';
import { GenerationMode, LabSectionLockKey, LabSectionLocks } from '../../types';
import { ChainEditorModeHeader } from '../ChainEditorModeHeader';
import { IconButton, ToolbarActionRow as ActionRow, ToolbarButton } from '../DesignSystem';
import type { PromptToolbarSlot } from '../PromptLibraryAccess';
import { MobileBottomSheet } from '../MobileUI';
import { AnchoredToolbarPopover, FilterToggleButton, TOOLBAR_LABEL_CLASS, TOOLBAR_MENU_CLASS } from '../ToolbarPopover';
import { ImagePreviewPortal } from '../ImagePreviewPortal';
import {
    clearLabCopyHistory,
    describeLabCopySelection,
    formatLabCopyContent,
    formatLabCopyTime,
    hasLabCopyableContent,
    readLabCopyHistory,
    readLabCopyPreference,
    recordLabCopyHistory,
    saveLabCopyPreference,
    subscribeLabCopyHistory,
    type LabCopyHistoryEntry,
    type LabCopyPreference,
    type LabCopySelection,
    type LabCopySnapshot,
} from '../../services/labCopyConfig';
import { getPastedImageFile } from '../../services/imageClipboard';
import { isImportableMetadataText } from '../../services/metadataService';

export interface LabProofreadCorrectionItem {
    fieldLabel: string;
    from: string;
    to: string;
}

export interface LabProofreadSummary {
    corrections: LabProofreadCorrectionItem[];
    punctuation: number;
    dictionaryUnavailable: boolean;
    autoTriggered?: boolean;
}

export interface ChainEditorHeaderProps {
    chainId: string;
    isCharacterMode: boolean;
    isOwner: boolean;
    isGuest: boolean;
    canEdit: boolean;
    canSaveActiveModeToLibrary: boolean;
    canSaveCurrentChain: boolean;
    isUploading: boolean;
    hasChanges: boolean;
    hasPendingPreviewCover: boolean;
    tagAssistEnabled: boolean;
    onPromptToolbarSlotChange?: (slot: PromptToolbarSlot | null) => void;
    onTagAssistEnabledChange: (enabled: boolean) => void;
    activeGenerationMode: GenerationMode;
    selectGenerationMode: (mode: GenerationMode) => void | Promise<void>;
    /** 生成进行中禁用模式切换（透传至模式导航）。 */
    isGenerating?: boolean;
    onBack: () => void | Promise<void>;
    onOpenComic?: () => void;
    handleReset: () => void;
    handleFork: () => void;
    handleSaveAll: () => void;
    handleImportImage: (event: React.ChangeEvent<HTMLInputElement>) => void;
    onImportFromClipboard?: () => Promise<boolean> | boolean | void;
    onImportMetadataText?: (rawText: string, sourceLabel?: string) => Promise<boolean> | boolean;
    onImportMetadataFile?: (file: File, options?: { fromClipboard?: boolean }) => Promise<boolean> | boolean;
    /** 当前实验室模式的可复制快照；提供时在顶栏显示统一「复制提示词与配置」浮层入口。 */
    copySnapshot?: LabCopySnapshot | null;
    /** 编辑三模式的反推入口：对当前底图或结果图跑本地模型，结果追加到当前模式正面提示词。 */
    onReverseTag?: () => void;
    onTranslateMissingPrompts: () => void;
    translationPending?: boolean;
    hasTranslatablePrompts?: boolean;
    onProofreadAllPrompts?: () => void;
    proofreadPending?: boolean;
    hasProofreadablePrompts?: boolean;
    /** 最近一次校对的变动明细；用户继续编辑或撤回后自动清空。 */
    proofreadSummary?: LabProofreadSummary | null;
    proofreadSummaryOpen?: boolean;
    onProofreadSummaryOpenChange?: (open: boolean) => void;
    onUndoProofread?: () => void;
    notify: (msg: string, type?: 'success' | 'error') => void;
    sectionedPrompt?: boolean;
    onSectionedPromptChange?: (enabled: boolean) => void;
    sectionLocks?: LabSectionLocks;
    lockedCharacterCount?: number;
    onToggleSectionLock?: (key: LabSectionLockKey) => void;
    onUnlockAllLocks?: () => void;
}

const GENERATION_MODE_LABELS: Record<GenerationMode, string> = {
    'text-to-image': '文生图',
    'image-to-image': '图生图',
    inpaint: '局部重绘',
    outpaint: '扩图',
};

export const ChainEditorHeader: React.FC<ChainEditorHeaderProps> = ({
    chainId,
    isCharacterMode,
    isOwner,
    isGuest,
    canEdit,
    canSaveActiveModeToLibrary,
    canSaveCurrentChain,
    isUploading,
    hasChanges,
    hasPendingPreviewCover,
    tagAssistEnabled,
    onPromptToolbarSlotChange,
    onTagAssistEnabledChange,
    activeGenerationMode,
    selectGenerationMode,
    isGenerating = false,
    onBack,
    onOpenComic,
    handleReset,
    handleFork,
    handleSaveAll,
    handleImportImage,
    onImportFromClipboard,
    onImportMetadataText,
    onImportMetadataFile,
    copySnapshot = null,
    onReverseTag,
    onTranslateMissingPrompts,
    translationPending = false,
    hasTranslatablePrompts = false,
    onProofreadAllPrompts,
    proofreadPending = false,
    hasProofreadablePrompts = false,
    proofreadSummary = null,
    proofreadSummaryOpen = false,
    onProofreadSummaryOpenChange,
    onUndoProofread,
    notify,
    sectionedPrompt = false,
    onSectionedPromptChange,
    sectionLocks,
    lockedCharacterCount = 0,
    onToggleSectionLock,
    onUnlockAllLocks,
}) => {
  useLanguage();
    const importInputRef = useRef<HTMLInputElement>(null);
    const importAnchorRef = useRef<HTMLDivElement>(null);
    const copyAnchorRef = useRef<HTMLDivElement>(null);
    const proofreadAnchorRef = useRef<HTMLDivElement>(null);
    const headerRef = useRef<HTMLElement>(null);
    const moreAnchorRef = useRef<HTMLDivElement>(null);
    const isPlayground = isPlaygroundChainId(chainId);
    const [actionsOpen, setActionsOpen] = useState(false);
    const closeActions = React.useCallback(() => setActionsOpen(false), []);
    const [importOpen, setImportOpen] = useState(false);
    const closeImport = React.useCallback(() => setImportOpen(false), []);
    const [copyOpen, setCopyOpen] = useState(false);
    const closeCopy = React.useCallback(() => setCopyOpen(false), []);
    const [copyPref, setCopyPref] = useState<LabCopyPreference>(() => readLabCopyPreference());
    const updateCopyPref = (patch: Partial<LabCopyPreference>) => {
        setCopyPref(current => {
            const next = { ...current, ...patch };
            saveLabCopyPreference(next);
            return next;
        });
    };
    const [importingClipboard, setImportingClipboard] = useState(false);
    const [pastingImport, setPastingImport] = useState(false);
    const [pasteDraft, setPasteDraft] = useState('');
    const [copyHistory, setCopyHistory] = useState<LabCopyHistoryEntry[]>(() => readLabCopyHistory());
    React.useEffect(() => subscribeLabCopyHistory(setCopyHistory), []);
    React.useEffect(() => {
        if (importOpen) {
            setCopyHistory(readLabCopyHistory());
        } else {
            setPasteDraft('');
        }
    }, [importOpen]);
    const saveAnchorRef = useRef<HTMLDivElement>(null);
    const [isMobile, setIsMobile] = useState(() => window.innerWidth < 768);
    const [compact, setCompact] = useState(() => window.innerWidth < 1024);
    const promptSlotCleanupRef = useRef<(() => void) | null>(null);
    const setPromptToolbarSlot = React.useCallback((element: HTMLDivElement | null) => {
        promptSlotCleanupRef.current?.();
        promptSlotCleanupRef.current = null;
        if (element) {
            const handleSlotClick = (event: MouseEvent) => {
                const button = (event.target as Element | null)?.closest('button');
                if (button && !button.hasAttribute('disabled')) {
                    // 等待 React 在根节点派发完 Portal 子按钮的 onClick 后再关闭更多菜单。
                    window.setTimeout(() => closeActions(), 0);
                }
            };
            element.addEventListener('click', handleSlotClick);
            promptSlotCleanupRef.current = () => element.removeEventListener('click', handleSlotClick);
        }
        onPromptToolbarSlotChange?.(element ? { element, variant: 'menu' } : null);
    }, [closeActions, onPromptToolbarSlotChange]);
    const [saveActionsOpen, setSaveActionsOpen] = useState(false);
    const closeSaveActions = React.useCallback(() => setSaveActionsOpen(false), []);
    const entityLabel = isCharacterMode ? '自定义角色' : '风格串';
    const activeModeLabel = t(GENERATION_MODE_LABELS[activeGenerationMode]);
    const saveLabel = isUploading ? '正在保存' : `保存${entityLabel}`;
    const forkLabel = isCharacterMode ? t("另存为新角色") : t("另存为新串");
    const saveDetail = hasPendingPreviewCover ? '保存并将当前图片设为封面' : hasChanges ? '保存修改' : '已保存';
    const ownerSaveHighlighted = canSaveCurrentChain && !isUploading;
    const forkSaveHighlighted = (!isPlayground || canSaveCurrentChain) && !isUploading;
    const proofreadHighlighted = hasProofreadablePrompts && !proofreadPending;
    const proofreadChangeCount = proofreadSummary
        ? proofreadSummary.corrections.length + (proofreadSummary.punctuation > 0 ? 1 : 0)
        : 0;
    const hasProofreadSummary = Boolean(proofreadSummary && proofreadChangeCount > 0);
    const closeProofreadSummary = React.useCallback(() => onProofreadSummaryOpenChange?.(false), [onProofreadSummaryOpenChange]);
    const translationHighlighted = hasTranslatablePrompts && !translationPending;
    const handleClipboardImport = async () => {
        if (!onImportFromClipboard || importingClipboard) return;
        setImportingClipboard(true);
        try {
            const applied = await onImportFromClipboard();
            if (applied !== false) closeImport();
        } finally {
            setImportingClipboard(false);
        }
    };
    const handlePasteImport = async (event: React.ClipboardEvent<HTMLInputElement>) => {
        event.stopPropagation();
        event.nativeEvent.stopPropagation();
        if (pastingImport) return;
        const data = event.clipboardData;
        if (!data) return;

        const imageFile = getPastedImageFile(data);
        if (imageFile && onImportMetadataFile) {
            event.preventDefault();
            setPastingImport(true);
            try {
                const applied = await onImportMetadataFile(imageFile, { fromClipboard: true });
                if (applied !== false) {
                    setPasteDraft('');
                    closeImport();
                }
            } finally {
                setPastingImport(false);
            }
            return;
        }

        const jsonFile = Array.from(data.files || []).find(
            file => file.type === 'application/json' || file.name.toLowerCase().endsWith('.json'),
        );
        if (jsonFile && onImportMetadataFile) {
            event.preventDefault();
            setPastingImport(true);
            try {
                const applied = await onImportMetadataFile(jsonFile);
                if (applied !== false) {
                    setPasteDraft('');
                    closeImport();
                }
            } finally {
                setPastingImport(false);
            }
            return;
        }

        const text = data.getData('text/plain') || '';
        event.preventDefault();
        if (!text.trim()) {
            notify(t('粘贴内容为空，请选择图片或 JSON 配置'), 'error');
            return;
        }
        if (!onImportMetadataText) return;
        setPastingImport(true);
        try {
            const applied = await onImportMetadataText(text, '剪贴板粘贴');
            if (applied !== false) {
                setPasteDraft('');
                closeImport();
            }
        } finally {
            setPastingImport(false);
        }
    };
    const handlePasteDraftSubmit = async (rawValue: string) => {
        if (!onImportMetadataText || pastingImport) return;
        const trimmed = rawValue.trim();
        if (!trimmed) return;
        setPastingImport(true);
        try {
            const applied = await onImportMetadataText(trimmed, '剪贴板粘贴');
            if (applied !== false) {
                setPasteDraft('');
                closeImport();
            } else {
                setPasteDraft('');
            }
        } finally {
            setPastingImport(false);
        }
    };
    const handleImportHistoryEntry = async (entry: LabCopyHistoryEntry) => {
        if (!onImportMetadataText || pastingImport) return;
        setPastingImport(true);
        try {
            const applied = await onImportMetadataText(entry.json, '最近复制');
            if (applied !== false) closeImport();
        } finally {
            setPastingImport(false);
        }
    };
    const renderSaveOptions = () => <div className="space-y-1">
        <button type="button" className={`${TOOLBAR_MENU_CLASS} disabled:cursor-not-allowed disabled:opacity-40`} disabled={!canSaveCurrentChain || isUploading} onClick={() => { closeSaveActions(); handleSaveAll(); }}><Save />{saveDetail}</button>
        <button type="button" className={`${TOOLBAR_MENU_CLASS} disabled:cursor-not-allowed disabled:opacity-40`} disabled={isUploading} onClick={() => { closeSaveActions(); handleFork(); }}><Copy />{forkLabel}</button>
    </div>;
    const executeLabCopy = async (selection: LabCopySelection) => {
        if (!copySnapshot) return;
        if (!hasLabCopyableContent(copySnapshot, selection)) {
            notify(t('所选内容为空，暂无可复制项'), 'error');
            return;
        }
        const text = formatLabCopyContent(copySnapshot, selection, copyPref.format);
        if (!text) {
            notify(t('所选内容为空，暂无可复制项'), 'error');
            return;
        }
        try {
            await navigator.clipboard.writeText(text);
            setCopyHistory(recordLabCopyHistory(copySnapshot, selection));
            const desc = describeLabCopySelection(selection);
            notify(copyPref.format === 'json'
                ? t('已复制（JSON）：{0}', [desc])
                : t('已复制：{0}', [desc]));
            closeCopy();
        } catch {
            notify(t('无法写入剪贴板，请检查浏览器权限'), 'error');
        }
    };
    const renderCopyOptions = () => {
        if (!copySnapshot) return null;
        const canCopySelected = hasLabCopyableContent(copySnapshot, copyPref);
        const enabledCharCount = copySnapshot.characters.length;
        return <div data-lab-copy-popover="true" className="space-y-3">
            <div className="space-y-1.5">
                <span className={TOOLBAR_LABEL_CLASS}>{t('复制内容')}</span>
                <div className="grid grid-cols-2 gap-1.5">
                    <FilterToggleButton active={copyPref.positive} onClick={() => updateCopyPref({ positive: !copyPref.positive })}>
                        {t('全局正面')}
                    </FilterToggleButton>
                    <FilterToggleButton active={copyPref.negative} onClick={() => updateCopyPref({ negative: !copyPref.negative })}>
                        {t('全局负面')}
                    </FilterToggleButton>
                    <FilterToggleButton active={copyPref.characters} onClick={() => updateCopyPref({ characters: !copyPref.characters })}>
                        {enabledCharCount > 0 ? `${t('所有角色')} (${enabledCharCount})` : t('所有角色')}
                    </FilterToggleButton>
                    <FilterToggleButton active={copyPref.params} onClick={() => updateCopyPref({ params: !copyPref.params })}>
                        {t('生成参数')}
                    </FilterToggleButton>
                </div>
            </div>
            <div className="space-y-1.5">
                <span className={TOOLBAR_LABEL_CLASS}>{t('复制格式')}</span>
                <div className="appearance-segmented grid grid-cols-2 gap-1 rounded-xl border border-gray-200/80 bg-gray-100/80 p-1 dark:border-gray-700/80 dark:bg-gray-800/70">
                    {([['text', '可读文本'], ['json', 'JSON']] as const).map(([value, label]) => (
                        <button
                            key={value}
                            type="button"
                            aria-pressed={copyPref.format === value}
                            onClick={() => updateCopyPref({ format: value })}
                            className={`mobile-touch h-8 rounded-lg text-xs font-semibold transition-colors ${copyPref.format === value
                                ? 'bg-white text-indigo-600 shadow-xs dark:bg-gray-900 dark:text-indigo-300'
                                : 'text-gray-500 hover:text-gray-800 dark:text-gray-400 dark:hover:text-gray-200'}`}
                        >
                            {t(label)}
                        </button>
                    ))}
                </div>
            </div>
            <div className="flex items-center justify-between gap-2 border-t border-gray-100 pt-3 dark:border-gray-800">
                <button
                    type="button"
                    disabled={enabledCharCount === 0}
                    onClick={() => { void executeLabCopy({ positive: false, negative: false, characters: true, params: false }); }}
                    className="mobile-touch px-1 text-xs font-semibold text-indigo-600 transition-colors hover:text-indigo-700 disabled:cursor-not-allowed disabled:opacity-40 dark:text-indigo-300 dark:hover:text-indigo-200"
                >
                    {t('仅复制角色')}
                </button>
                <button
                    type="button"
                    disabled={!canCopySelected}
                    onClick={() => { void executeLabCopy(copyPref); }}
                    className="mobile-touch inline-flex h-9 items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 text-xs font-semibold text-white transition-colors hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-40 dark:bg-indigo-500 dark:hover:bg-indigo-400"
                >
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    {t('复制所选')}
                </button>
            </div>
        </div>;
    };
    const hasActiveLocks = Boolean(sectionLocks?.positive || sectionLocks?.negative || sectionLocks?.references || sectionLocks?.params || lockedCharacterCount > 0);
    const renderImportOptions = () => <div data-import-metadata-popover="true" className="flex flex-col gap-2">
        <div className="flex flex-col gap-1">
            <ActionRow
                icon={<FolderOpen className="h-4 w-4" />}
                label={t("选择文件")}
                detail="PNG / WebP / JSON"
                onClick={() => {
                    closeImport();
                    importInputRef.current?.click();
                }}
            />
            {onImportFromClipboard && <ActionRow
                icon={<ClipboardPaste className="h-4 w-4" />}
                label={t("从剪贴板导入")}
                detail={importingClipboard ? t("读取中…") : t("最新图片 / JSON")}
                disabled={importingClipboard}
                onClick={() => { void handleClipboardImport(); }}
            />}
        </div>
        {(onImportMetadataText || onImportMetadataFile) && (
            <div className="px-0.5">
                <input
                    type="text"
                    data-lab-import-paste-input="true"
                    value={pasteDraft}
                    disabled={pastingImport}
                    aria-label={t('粘贴图片或 JSON 导入')}
                    placeholder={pastingImport
                        ? t('导入中…')
                        : (isMobile ? t('点此粘贴历史图片或 JSON…') : t('点此按 Win+V / Ctrl+V 自选粘贴…'))}
                    onPaste={event => { void handlePasteImport(event); }}
                    onChange={event => {
                        const value = event.target.value;
                        setPasteDraft(value);
                        const trimmed = value.trim();
                        if (trimmed.startsWith('{') && trimmed.endsWith('}') && isImportableMetadataText(trimmed)) {
                            void handlePasteDraftSubmit(trimmed);
                        }
                    }}
                    onKeyDown={event => {
                        if (event.key === 'Enter' && pasteDraft.trim()) {
                            event.preventDefault();
                            void handlePasteDraftSubmit(pasteDraft);
                        }
                    }}
                    className="mobile-touch h-9 w-full rounded-xl border border-dashed border-gray-300/90 bg-gray-50/70 px-3 text-xs text-gray-700 outline-none transition-colors placeholder:text-gray-400 focus:border-indigo-500 focus:bg-white disabled:opacity-50 dark:border-gray-700 dark:bg-gray-800/60 dark:text-gray-100 dark:placeholder:text-gray-500 dark:focus:border-indigo-400 dark:focus:bg-gray-900"
                />
            </div>
        )}
        {onImportMetadataText && copyHistory.length > 0 && (
            <div data-lab-copy-history="true" className="space-y-1.5 border-t border-gray-100 pt-2.5 dark:border-gray-800">
                <div className="flex items-center justify-between gap-2">
                    <span className={TOOLBAR_LABEL_CLASS}>{t('最近复制')}</span>
                    <button
                        type="button"
                        onClick={() => {
                            clearLabCopyHistory();
                            setCopyHistory([]);
                        }}
                        className="text-micro font-semibold text-gray-400 transition-colors hover:text-gray-600 dark:text-gray-500 dark:hover:text-gray-300"
                    >
                        {t('清空')}
                    </button>
                </div>
                <div className="max-h-44 space-y-1 overflow-y-auto pr-0.5">
                    {copyHistory.map(entry => (
                        <button
                            key={entry.id}
                            type="button"
                            disabled={pastingImport}
                            onClick={() => { void handleImportHistoryEntry(entry); }}
                            className="mobile-touch flex w-full flex-col gap-0.5 rounded-xl border border-gray-200/80 bg-gray-50/70 px-2.5 py-1.5 text-left transition-colors hover:border-indigo-300 hover:bg-indigo-50/60 disabled:opacity-40 dark:border-gray-700/80 dark:bg-gray-800/60 dark:hover:border-indigo-700/70 dark:hover:bg-indigo-950/40"
                        >
                            <div className="flex w-full items-center justify-between gap-2">
                                <span className="min-w-0 truncate text-xs font-semibold text-gray-700 dark:text-gray-200">
                                    {entry.label}
                                    {entry.sourceName && (
                                        <span className="ml-1.5 font-normal text-gray-400 dark:text-gray-500">· {entry.sourceName}</span>
                                    )}
                                </span>
                                {entry.copiedAt > 0 && (
                                    <span className="shrink-0 font-mono text-micro text-gray-400 dark:text-gray-500">
                                        {formatLabCopyTime(entry.copiedAt)}
                                    </span>
                                )}
                            </div>
                            {entry.preview && (
                                <span className="w-full truncate text-micro text-gray-500 dark:text-gray-400">
                                    {entry.preview}
                                </span>
                            )}
                        </button>
                    ))}
                </div>
            </div>
        )}
        {onToggleSectionLock && (
            <div className="space-y-2 border-t border-gray-100 pt-2.5 dark:border-gray-800">
                <div className="flex items-center justify-between gap-2">
                    <span className={TOOLBAR_LABEL_CLASS}>{t('锁定保护')}</span>
                    {hasActiveLocks && onUnlockAllLocks && (
                        <button
                            type="button"
                            onClick={onUnlockAllLocks}
                            className="text-micro font-semibold text-amber-600 hover:text-amber-700 dark:text-amber-400 dark:hover:text-amber-300"
                        >
                            {t('全部解锁')}
                        </button>
                    )}
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                    {([
                        ['positive', '全局正面'],
                        ['negative', '全局负面'],
                        ['references', '参考'],
                        ['params', '生成参数'],
                    ] as const).map(([key, label]) => (
                        <FilterToggleButton
                            key={key}
                            active={Boolean(sectionLocks?.[key])}
                            onClick={() => onToggleSectionLock(key)}
                        >
                            {t(label)}
                        </FilterToggleButton>
                    ))}
                </div>
                {lockedCharacterCount > 0 && (
                    <div className="flex items-center gap-1 text-micro font-medium text-amber-600 dark:text-amber-400">
                        <Lock className="h-3 w-3 shrink-0" aria-hidden="true" />
                        <span>{t('已锁定 {0} 个角色', [lockedCharacterCount])}</span>
                    </div>
                )}
            </div>
        )}
    </div>;
    // 顶栏与编辑／预览共用 Layout 的分栏状态，不能单独提前展开成整行。
    useLayoutEffect(() => {
        const header = headerRef.current;
        if (!header) return;
        const workspace = header.closest('.workspace-container');
        let previousLayout: string | undefined;
        const measure = () => {
            const mobile = window.innerWidth < 768;
            const nextCompact = window.innerWidth < 1024 || Boolean(workspace?.classList.contains('workspace-editor-compact'));
            const layout = `${mobile}/${nextCompact}`;
            setIsMobile(mobile);
            setCompact(nextCompact);
            if (previousLayout !== undefined && previousLayout !== layout) {
                closeActions();
                closeSaveActions();
                closeImport();
                closeCopy();
            }
            previousLayout = layout;
        };
        measure();
        const observer = new MutationObserver(measure);
        if (workspace) observer.observe(workspace, { attributes: true, attributeFilter: ['class'] });
        window.addEventListener('resize', measure);
        return () => { observer.disconnect(); window.removeEventListener('resize', measure); };
    }, [closeActions, closeCopy, closeImport, closeSaveActions]);
    // 切入编辑模式时关闭保存与导入面板，不能从旧面板提交不完整的底图／蒙版配置。
    React.useEffect(() => { closeActions(); closeSaveActions(); closeImport(); closeCopy(); closeProofreadSummary(); }, [activeGenerationMode, closeActions, closeCopy, closeImport, closeProofreadSummary, closeSaveActions]);

    return (
        <>
        <header ref={headerRef} className={`chain-editor-header workspace-command-bar workspace-page-heading relative z-30 grid h-auto flex-shrink-0 items-center overflow-visible border-b border-gray-200 bg-white px-2 py-1 dark:border-gray-800/80 dark:bg-gray-900/90 md:px-4 lg:py-0 ${compact ? 'grid-cols-1' : 'grid-cols-2'}`}>
            <div className={`chain-editor-header-main relative flex min-w-0 items-center gap-1.5 md:gap-2 ${compact ? '' : 'pr-4'}`}>
                <ChainEditorModeHeader
                    isLaboratory={isPlayground}
                    entityLabel={isCharacterMode ? '自定义角色' : '风格串'}
                    activeMode={activeGenerationMode}
                    onSelectMode={selectGenerationMode}
                    isGenerating={isGenerating}
                    onBack={onBack}
                    onOpenComic={onOpenComic}
                />
                {!compact && <div className="lab-header-tabs-slot flex min-w-0 flex-1 basis-[224px] items-center justify-center" />}
                {!compact && (
                    <div
                        aria-hidden="true"
                        className={`lab-header-mirror-spacer hidden min-w-0 shrink-[999] grow-0 lg:block ${isPlayground ? 'basis-[112px]' : 'basis-[154px]'}`}
                    />
                )}
                {compact && !isPlayground && canSaveActiveModeToLibrary && isOwner && <div ref={saveAnchorRef} className="flex-none"><IconButton label={t(saveLabel)} data-icon-highlight={ownerSaveHighlighted ? 'save' : undefined} disabled={isUploading} aria-haspopup="dialog" aria-expanded={saveActionsOpen} onClick={() => { closeActions(); closeImport(); closeCopy(); setSaveActionsOpen(value => !value); }} className="mobile-touch"><Save className={ownerSaveHighlighted ? 'text-emerald-500 dark:text-emerald-400' : undefined} strokeWidth={ownerSaveHighlighted ? 2.2 : 2} /></IconButton></div>}
                {compact && !isPlayground && canSaveActiveModeToLibrary && !isOwner && !isGuest && <IconButton label={forkLabel} data-icon-highlight={!isUploading ? 'save' : undefined} disabled={isUploading} onClick={handleFork} className="mobile-touch"><Save className={!isUploading ? 'text-emerald-500 dark:text-emerald-400' : undefined} strokeWidth={!isUploading ? 2.2 : 2} /></IconButton>}
                {compact && <div ref={moreAnchorRef} className="ml-auto flex-none"><IconButton
                    label={t("更多操作")}
                    data-icon-highlight={actionsOpen ? 'active' : undefined}
                    aria-haspopup="dialog"
                    aria-expanded={actionsOpen}
                    onClick={() => { closeSaveActions(); closeImport(); closeCopy(); setActionsOpen(value => !value); }}
                    className="mobile-touch"
                >
                    <MoreVertical className={`h-5 w-5 ${actionsOpen ? 'text-indigo-500 dark:text-indigo-400' : ''}`} />
                </IconButton></div>}
            </div>

            {!compact && <div className="chain-editor-actions flex min-w-0 items-center justify-end gap-1.5 pl-2">
                {/* 高频输入与提示词库入口（低频辅助开关与重置收进更多菜单） */}
                {canEdit && onReverseTag && <IconButton label={t('从图片反推 Tag')} title={t('上传或粘贴图片，识别后追加到当前模式的正面提示词')} onClick={onReverseTag}><ScanSearch /></IconButton>}
                {canEdit && <div ref={importAnchorRef} className="relative flex-none">
                    <IconButton
                        label={t("导入图片或 JSON 配置")}
                        title={hasActiveLocks
                            ? t("导入配置（当前有板块已锁定保护）")
                            : (activeGenerationMode === 'text-to-image' ? t("导入图片或 JSON 配置（支持直接 Ctrl+V 粘贴）") : t("导入图片或 JSON 配置"))}
                        data-icon-highlight={importOpen ? 'active' : undefined}
                        aria-haspopup="dialog"
                        aria-expanded={importOpen}
                        onClick={() => { closeActions(); closeSaveActions(); closeCopy(); closeProofreadSummary(); setImportOpen(value => !value); }}
                    >
                        <FileInput className={importOpen ? 'text-indigo-500 dark:text-indigo-400' : undefined} strokeWidth={importOpen ? 2.2 : 2} />
                    </IconButton>
                    {hasActiveLocks && (
                        <span
                            aria-hidden="true"
                            className="pointer-events-none absolute -top-0.5 -right-0.5 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-amber-500 text-white shadow-xs"
                        >
                            <Lock className="h-2 w-2" strokeWidth={2.5} />
                        </span>
                    )}
                </div>}
                {copySnapshot && <div ref={copyAnchorRef} className="flex-none">
                    <IconButton
                        label={t("复制提示词与配置")}
                        title={t("按需复制正负面、角色与参数")}
                        data-icon-highlight={copyOpen ? 'active' : undefined}
                        aria-haspopup="dialog"
                        aria-expanded={copyOpen}
                        onClick={() => { closeActions(); closeSaveActions(); closeImport(); closeProofreadSummary(); setCopyOpen(value => !value); }}
                    >
                        <Copy className={copyOpen ? 'text-indigo-500 dark:text-indigo-400' : undefined} strokeWidth={copyOpen ? 2.2 : 2} />
                    </IconButton>
                </div>}
                {canEdit && onProofreadAllPrompts && <div ref={proofreadAnchorRef} className="relative flex-none">
                    <IconButton
                        label={t(proofreadPending
                            ? "正在校对提示词"
                            : (!proofreadHighlighted && hasProofreadSummary
                                ? "查看校对改动明细"
                                : "校对全部提示词 Tag"))}
                        title={proofreadHighlighted
                            ? t("发现可校对的提示词：对齐词库写法并统一英文标点")
                            : hasProofreadSummary
                                ? t("最近一次校对改动了 {0} 处，点击查看变动明细或撤销", [proofreadChangeCount])
                                : t("校对当前模式全部提示词：对齐词库写法并统一英文标点")}
                        data-icon-highlight={proofreadHighlighted ? 'proofread' : proofreadSummaryOpen ? 'active' : undefined}
                        aria-haspopup={hasProofreadSummary ? 'dialog' : undefined}
                        aria-expanded={hasProofreadSummary ? proofreadSummaryOpen : undefined}
                        disabled={proofreadPending}
                        onClick={() => {
                            closeActions();
                            closeSaveActions();
                            closeImport();
                            closeCopy();
                            if (!proofreadHighlighted && hasProofreadSummary && onProofreadSummaryOpenChange) {
                                onProofreadSummaryOpenChange(!proofreadSummaryOpen);
                                return;
                            }
                            onProofreadAllPrompts();
                        }}
                    >
                        {proofreadPending
                            ? <LoaderCircle className="animate-spin text-amber-500 dark:text-amber-400" />
                            : <SpellCheck className={proofreadHighlighted ? 'text-amber-500 dark:text-amber-400' : (hasProofreadSummary ? 'text-emerald-500 dark:text-emerald-400' : undefined)} strokeWidth={proofreadHighlighted || hasProofreadSummary ? 2.2 : 2} />}
                    </IconButton>
                    {!proofreadPending && !proofreadHighlighted && hasProofreadSummary && (
                        <span
                            aria-hidden="true"
                            className="pointer-events-none absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-emerald-500 px-1 font-mono text-[10px] font-bold leading-none text-white shadow-xs"
                        >
                            {proofreadChangeCount > 99 ? '99+' : proofreadChangeCount}
                        </span>
                    )}
                </div>}
                {canEdit && <IconButton
                    label={t(translationPending ? "正在翻译提示词" : "翻译所有未翻译提示词")}
                    title={translationHighlighted ? t("有未翻译的提示词 Tag，点击翻译") : t("翻译所有未翻译提示词")}
                    data-icon-highlight={translationHighlighted ? 'translate' : undefined}
                    disabled={translationPending}
                    onClick={onTranslateMissingPrompts}
                >
                    {translationPending
                        ? <LoaderCircle className="animate-spin text-sky-500 dark:text-sky-400" />
                        : <Languages className={translationHighlighted ? 'text-sky-500 dark:text-sky-400' : undefined} strokeWidth={translationHighlighted ? 2.2 : 2} />}
                </IconButton>}
                {canSaveActiveModeToLibrary && (isPlayground || (!isOwner && !isGuest)) && (
                    isPlayground
                        ? <ToolbarButton aria-label={t("保存到库")} title={t("存为新风格串")} data-icon-highlight={forkSaveHighlighted ? 'save' : undefined} disabled={isUploading} onClick={handleFork} className="!px-2.5 xl:!px-3">
                            <Save className={forkSaveHighlighted ? 'text-emerald-500 dark:text-emerald-400' : undefined} strokeWidth={forkSaveHighlighted ? 2.2 : 2} />
                            <span className="hidden xl:inline">{t("存为风格串")}</span>
                        </ToolbarButton>
                        : <IconButton label={forkLabel} data-icon-highlight={forkSaveHighlighted ? 'save' : undefined} disabled={isUploading} onClick={handleFork}><Save className={forkSaveHighlighted ? 'text-emerald-500 dark:text-emerald-400' : undefined} strokeWidth={forkSaveHighlighted ? 2.2 : 2} /></IconButton>
                )}
                {canSaveActiveModeToLibrary && isOwner && !isPlayground && <div ref={saveAnchorRef} className="flex-none">
                    <IconButton label={t(saveLabel)} title={saveDetail} data-icon-highlight={ownerSaveHighlighted ? 'save' : undefined} disabled={isUploading} aria-haspopup="dialog" aria-expanded={saveActionsOpen} onClick={() => { closeActions(); closeImport(); closeCopy(); setSaveActionsOpen(value => !value); }}><Save className={ownerSaveHighlighted ? 'text-emerald-500 dark:text-emerald-400' : undefined} strokeWidth={ownerSaveHighlighted ? 2.2 : 2} /></IconButton>
                </div>}
                <div ref={moreAnchorRef} className="flex-none">
                    <IconButton
                        label={t("更多操作")}
                        data-icon-highlight={actionsOpen ? 'active' : undefined}
                        aria-haspopup="dialog"
                        aria-expanded={actionsOpen}
                        onClick={() => { closeSaveActions(); closeImport(); closeCopy(); setActionsOpen(value => !value); }}
                    >
                        <MoreVertical className={`h-4 w-4 ${actionsOpen ? 'text-indigo-500 dark:text-indigo-400' : ''}`} />
                    </IconButton>
                </div>
            </div>}
        </header>
        <input aria-label={t("导入图片或 JSON 创作配置")} type="file" ref={importInputRef} className="hidden" accept="image/png,image/webp,image/jpeg,.png,.webp,.jpg,.jpeg,application/json,.json" onChange={handleImportImage} />
        {importOpen && canEdit && (isMobile
            ? <ImagePreviewPortal><MobileBottomSheet open title={t("导入图片或 JSON 配置")} onClose={closeImport}>{renderImportOptions()}</MobileBottomSheet></ImagePreviewPortal>
            : <AnchoredToolbarPopover anchorRef={compact ? moreAnchorRef : importAnchorRef} title={t("导入图片或 JSON 配置")} width={300} onClose={closeImport}>{renderImportOptions()}</AnchoredToolbarPopover>)}
        {copyOpen && copySnapshot && (isMobile
            ? <ImagePreviewPortal><MobileBottomSheet open title={t("复制提示词与配置")} onClose={closeCopy}>{renderCopyOptions()}</MobileBottomSheet></ImagePreviewPortal>
            : <AnchoredToolbarPopover anchorRef={compact ? moreAnchorRef : copyAnchorRef} title={t("复制提示词与配置")} width={300} onClose={closeCopy}>{renderCopyOptions()}</AnchoredToolbarPopover>)}
        {saveActionsOpen && canSaveActiveModeToLibrary && isOwner && !isPlayground && <>
            {isMobile
                ? <ImagePreviewPortal><MobileBottomSheet open title={t("保存{0}", [entityLabel])} onClose={closeSaveActions}>{renderSaveOptions()}</MobileBottomSheet></ImagePreviewPortal>
                : <AnchoredToolbarPopover anchorRef={saveAnchorRef} title={t("保存{0}", [entityLabel])} width={280} onClose={closeSaveActions}>{renderSaveOptions()}</AnchoredToolbarPopover>}
        </>}
        {hasProofreadSummary && proofreadSummaryOpen && proofreadSummary && (isMobile
            ? <ImagePreviewPortal><MobileBottomSheet open title={proofreadSummary.autoTriggered ? t('自动校对 · 这次改动的 Tag') : t('这次改动的 Tag')} onClose={closeProofreadSummary}>{renderProofreadSummary()}</MobileBottomSheet></ImagePreviewPortal>
            : <AnchoredToolbarPopover anchorRef={compact ? moreAnchorRef : proofreadAnchorRef} title={proofreadSummary.autoTriggered ? t('自动校对 · 这次改动的 Tag') : t('这次改动的 Tag')} width={380} allowMobile onClose={closeProofreadSummary}>{renderProofreadSummary()}</AnchoredToolbarPopover>)}
        {actionsOpen && (isMobile
            ? <ImagePreviewPortal><MobileBottomSheet open title={t("更多操作")} onClose={closeActions}>{renderActions()}</MobileBottomSheet></ImagePreviewPortal>
            : <AnchoredToolbarPopover anchorRef={moreAnchorRef} title={t("更多操作")} width={280} onClose={closeActions}>{renderActions()}</AnchoredToolbarPopover>)}
        </>
    );

    function renderProofreadSummary() {
        if (!proofreadSummary) return null;
        const distinctFields = new Set(proofreadSummary.corrections.map(item => item.fieldLabel));
        const showFieldLabel = distinctFields.size > 1;
        return <div className="space-y-3">
            <p className="text-micro leading-relaxed text-gray-500 dark:text-gray-400">
                {proofreadSummary.dictionaryUnavailable
                    ? t('Tag 词库未就绪，仅将 {0} 处中文标点换成英文。', [proofreadSummary.punctuation])
                    : proofreadSummary.corrections.length === 0
                        ? t('没有 Tag 需要改写法，{0} 处中文标点换成英文。', [proofreadSummary.punctuation])
                        : proofreadSummary.punctuation > 0
                            ? t('共校对 {0} 个 Tag；另有 {1} 处中文标点换成英文。', [proofreadSummary.corrections.length, proofreadSummary.punctuation])
                            : t('共校对 {0} 个 Tag。', [proofreadSummary.corrections.length])}
            </p>
            {proofreadSummary.corrections.length > 0 && (
                <ul aria-label={t('改动的 Tag')} className="max-h-64 space-y-1 overflow-y-auto pr-0.5">
                    {proofreadSummary.corrections.map((item, index) => (
                        <li
                            key={`${item.fieldLabel}-${item.from}-${item.to}-${index}`}
                            className="flex items-start gap-1.5 rounded-md border border-gray-200 bg-gray-50 px-2 py-1 text-xs dark:border-gray-700 dark:bg-gray-950"
                        >
                            {showFieldLabel && (
                                <span className="mt-0.5 flex-none rounded bg-gray-200/80 px-1 py-0.2 text-[10px] font-medium text-gray-600 dark:bg-gray-800 dark:text-gray-300">
                                    {t(item.fieldLabel)}
                                </span>
                            )}
                            <span className="min-w-0 break-all font-mono text-gray-500 line-through dark:text-gray-400">{item.from}</span>
                            <span aria-hidden="true" className="flex-none text-gray-400">→</span>
                            <span className="min-w-0 break-all font-mono font-semibold text-gray-800 dark:text-gray-100">{item.to}</span>
                        </li>
                    ))}
                </ul>
            )}
            {onUndoProofread && (
                <div className="border-t border-gray-100 pt-3 dark:border-gray-800">
                    <button
                        type="button"
                        onClick={() => {
                            closeProofreadSummary();
                            onUndoProofread();
                        }}
                        className="mobile-touch inline-flex h-9 w-full items-center justify-center gap-2 rounded-lg border border-gray-200 px-3 text-sm font-semibold text-gray-700 transition-colors hover:bg-gray-50 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-gray-800"
                    >
                        <Undo2 aria-hidden="true" className="h-4 w-4" />
                        {t('撤销校对')}
                    </button>
                </div>
            )}
        </div>;
    }

    function renderActions() {
        return <div className="flex flex-col gap-1">
                {compact && canEdit && onReverseTag && <ActionRow icon={<ScanSearch className="h-4 w-4" />} label={t("从图片反推 Tag")} onClick={() => { closeActions(); onReverseTag(); }} />}
                {compact && canEdit && <ActionRow icon={<FileInput className="h-4 w-4" />} label={t("导入图片或 JSON 配置")} onClick={() => { closeActions(); setImportOpen(true); }} />}
                {compact && copySnapshot && <ActionRow icon={<Copy className="h-4 w-4" />} label={t("复制提示词与配置")} onClick={() => { closeActions(); setCopyOpen(true); }} />}
                <ActionRow
                    icon={<Tags className="h-4 w-4" />}
                    label={t("Tag 辅助")}
                    detail={tagAssistEnabled ? t("已开启") : t("已关闭")}
                    onClick={() => {
                        const enabled = !tagAssistEnabled;
                        onTagAssistEnabledChange(enabled);
                        notify(`Tag 辅助已${enabled ? '开启' : '关闭'}`);
                        closeActions();
                    }}
                />
                {onSectionedPromptChange && <ActionRow icon={<ListTree className="h-4 w-4" />} label={t('提示词细分')} detail={sectionedPrompt ? t('已开启') : t('已关闭')} onClick={() => { onSectionedPromptChange(!sectionedPrompt); closeActions(); }} />}
                {renderPromptTools()}
                {compact && canEdit && onProofreadAllPrompts && <ActionRow icon={proofreadPending ? <LoaderCircle className="h-4 w-4 animate-spin text-amber-500 dark:text-amber-400" /> : <SpellCheck className={`h-4 w-4 ${proofreadHighlighted ? 'text-amber-500 dark:text-amber-400' : (hasProofreadSummary ? 'text-emerald-500 dark:text-emerald-400' : '')}`} />} label={t(proofreadPending ? "正在校对提示词" : (!proofreadHighlighted && hasProofreadSummary ? "查看校对改动明细" : "校对全部提示词 Tag"))} detail={proofreadPending ? t("校对中") : proofreadHighlighted ? t("可校对") : hasProofreadSummary ? t("已改 {0}", [proofreadChangeCount]) : undefined} disabled={proofreadPending} onClick={() => { closeActions(); if (!proofreadHighlighted && hasProofreadSummary && onProofreadSummaryOpenChange) { onProofreadSummaryOpenChange(true); return; } onProofreadAllPrompts(); }} />}
                {compact && canEdit && <ActionRow icon={translationPending ? <LoaderCircle className="h-4 w-4 animate-spin text-sky-500 dark:text-sky-400" /> : <Languages className={`h-4 w-4 ${translationHighlighted ? 'text-sky-500 dark:text-sky-400' : ''}`} />} label={t(translationPending ? "正在翻译提示词" : "翻译所有未翻译提示词")} detail={translationPending ? t("翻译中") : translationHighlighted ? t("可翻译") : undefined} disabled={translationPending} onClick={() => { closeActions(); onTranslateMissingPrompts(); }} />}
                {canEdit && <div className="my-1 border-t border-gray-200/70 dark:border-gray-700/70" />}
                {canEdit && <ActionRow icon={<RotateCcw className="h-4 w-4" />} label={t("重置当前模式")} detail={activeModeLabel} tone="danger" onClick={() => { closeActions(); handleReset(); }} />}
                {compact && canSaveActiveModeToLibrary && isPlayground && <ActionRow icon={<Save className="h-4 w-4" />} label={t("保存到库")} tone={canSaveCurrentChain ? 'primary' : 'default'} disabled={isUploading} onClick={() => { closeActions(); handleFork(); }} />}
            </div>;
    }

    function renderPromptTools() {
        return <div ref={setPromptToolbarSlot} className="flex flex-col gap-1 empty:hidden" />;
    }

};
