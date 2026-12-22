import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  Copy,
  Download,
  Edit3,
  Eye,
  FileJson,
  FolderPlus,
  ImagePlus,
  Layers,
  Pencil,
  Plus,
  SlidersHorizontal,
  Trash2,
  Upload,
} from 'lucide-react';
import { t, useLanguage } from '../../services/i18n';
import type { ComicBook } from '../../services/comic/comicBookshelf';
import { renderComicPageToBlob } from '../../services/comic/comicExporter';
import type { ComicPageDraft } from '../../services/comic/comicTypes';
import { CloseButton, InlineSpinner, SegmentedControl, ToolbarButton } from '../DesignSystem';

interface ComicBookshelfModalProps {
  open: boolean;
  books: ComicBook[];
  activeBookId: string;
  activePageId: string;
  syncedToServer: boolean;
  conflictBookId?: string | null;
  exportingZip: boolean;
  zipProgressText: string;
  onClose: () => void;
  onSelectBook: (bookId: string) => void;
  onSelectPage: (bookId: string, pageId: string) => void;
  onCreateBook: (title: string) => void;
  onOpenCreateBook?: () => void;
  onOpenBookSpec?: (bookId: string) => void;
  onRenameBook: (bookId: string, nextTitle: string) => void;
  onDeleteBook: (bookId: string) => void;
  onAddPage: (bookId: string) => void;
  onOpenInsertPage?: (bookId: string) => void;
  onDuplicatePage: (bookId: string, pageId: string) => void;
  onDeletePage: (bookId: string, pageId: string) => void;
  onReorderPage: (bookId: string, fromIndex: number, toIndex: number) => void;
  onExportBookZip: (book: ComicBook) => void;
  onExportBookProject: (book: ComicBook) => void;
  onImportBookProject: (file: File) => void;
}

/** 细描边次级按钮：承载工程级与作品级低频操作，避免与主操作争夺视觉焦点。 */
const SECONDARY_BUTTON_CLASS =
  'inline-flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white/80 px-2.5 py-1.5 text-xs font-semibold text-gray-700 transition hover:border-gray-300 hover:bg-white hover:text-gray-900 disabled:cursor-not-allowed disabled:opacity-40 dark:border-gray-700 dark:bg-gray-900/80 dark:text-gray-200 dark:hover:border-gray-600 dark:hover:bg-gray-800 dark:hover:text-white';

/** 实心主色主操作按钮：仅用于作品内最高频入口。 */
const PRIMARY_BUTTON_CLASS =
  'inline-flex items-center gap-1.5 rounded-lg border border-indigo-700 bg-indigo-700 px-3 py-1.5 text-xs font-semibold text-white shadow-sm shadow-indigo-500/15 transition hover:border-indigo-600 hover:bg-indigo-600 disabled:cursor-not-allowed disabled:opacity-40 dark:border-indigo-400/25 dark:bg-indigo-600 dark:hover:bg-indigo-500';

const PageThumbnail: React.FC<{ page: ComicPageDraft }> = ({ page }) => {
  const aiUrl = page.creationMode === 'ai-page' ? page.aiPage.generatedPageImage?.url : undefined;
  const singleInsertUrl = page.creationMode === 'manual'
    && page.panels.length === 1
    && page.panels[0].borderWidth === 0
    && page.panels[0].image?.url
    ? page.panels[0].image.url
    : undefined;
  const firstPanelUrl = page.panels.find(p => p.image?.url)?.image?.url;
  if (aiUrl || singleInsertUrl) {
    return <img src={aiUrl || singleInsertUrl} alt={page.title} className="h-full w-full object-cover" />;
  }
  return (
    <svg viewBox={`0 0 ${page.width} ${page.height}`} className="h-full w-full bg-white bg-gradient-to-b from-white to-gray-100 dark:from-slate-50 dark:to-slate-200">
      {page.creationMode === 'ai-page' ? (
        page.aiPage.guidePanels.map(gp => (
          <rect
            key={gp.id}
            x={gp.x * page.width}
            y={gp.y * page.height}
            width={gp.width * page.width}
            height={gp.height * page.height}
            fill="#f8fafc"
            stroke="var(--color-indigo-500, #6366f1)"
            strokeWidth={Math.max(4, page.width * 0.008)}
            strokeDasharray="14 8"
          />
        ))
      ) : (
        page.panels.map(panel => (
          <g key={panel.id}>
            <polygon
              points={panel.points.map(p => `${p.x * page.width},${p.y * page.height}`).join(' ')}
              fill={panel.image?.url ? '#e2e8f0' : (panel.backgroundColor || '#f8fafc')}
              stroke={panel.borderColor || '#111827'}
              strokeWidth={Math.max(4, panel.borderWidth * 1.6)}
            />
          </g>
        ))
      )}
      {firstPanelUrl && page.creationMode === 'manual' && (
        <text
          x={page.width / 2}
          y={page.height - 28}
          textAnchor="middle"
          fontSize={Math.max(24, page.width * 0.04)}
          fontWeight={700}
          fill="var(--color-indigo-600, #4f46e5)"
        >
          {`${page.panels.filter(p => p.image?.url).length}/${page.panels.length}`}
        </text>
      )}
    </svg>
  );
};

export const ComicBookshelfModal: React.FC<ComicBookshelfModalProps> = ({
  open,
  books,
  activeBookId,
  activePageId,
  syncedToServer,
  conflictBookId = null,
  exportingZip,
  zipProgressText,
  onClose,
  onSelectBook,
  onSelectPage,
  onCreateBook,
  onOpenCreateBook,
  onOpenBookSpec,
  onRenameBook,
  onDeleteBook,
  onAddPage,
  onOpenInsertPage,
  onDuplicatePage,
  onDeletePage,
  onReorderPage,
  onExportBookZip,
  onExportBookProject,
  onImportBookProject,
}) => {
  useLanguage();
  const importInputRef = useRef<HTMLInputElement>(null);
  const [viewMode, setViewMode] = useState<'shelf' | 'reader'>('shelf');
  const [readerLayout, setReaderLayout] = useState<'scroll' | 'single'>('scroll');
  const [readerIndex, setReaderIndex] = useState(0);
  const [readerUrls, setReaderUrls] = useState<string[]>([]);
  const [renderingReader, setRenderingReader] = useState(false);

  const [creatingBook, setCreatingBook] = useState(false);
  const [newBookTitle, setNewBookTitle] = useState('');
  const [renamingBookId, setRenamingBookId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [draggingPageIndex, setDraggingPageIndex] = useState<number | null>(null);

  const selectedBook = books.find(b => b.id === activeBookId) || books[0];

  // 切换到连续阅读器时，按原画幅合成每一页预览图（含所有气泡、文字、贴纸与手绘层）
  useEffect(() => {
    if (!open || viewMode !== 'reader' || !selectedBook) return;
    let cancelled = false;
    const createdUrls: string[] = [];
    setRenderingReader(true);
    (async () => {
      try {
        for (const page of selectedBook.pages) {
          if (cancelled) break;
          const blob = await renderComicPageToBlob(page);
          createdUrls.push(URL.createObjectURL(blob));
        }
        if (!cancelled) setReaderUrls(createdUrls);
      } catch {
        if (!cancelled) setReaderUrls([]);
      } finally {
        if (!cancelled) setRenderingReader(false);
      }
    })();
    return () => {
      cancelled = true;
      createdUrls.forEach(url => URL.revokeObjectURL(url));
    };
  }, [open, viewMode, selectedBook]);

  // 单页阅读模式支持左右方向键翻页与 Esc 关闭
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (viewMode === 'reader') setViewMode('shelf');
        else onClose();
      } else if (viewMode === 'reader' && readerLayout === 'single' && selectedBook) {
        if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
          setReaderIndex(idx => Math.min(selectedBook.pages.length - 1, idx + 1));
        } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
          setReaderIndex(idx => Math.max(0, idx - 1));
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, viewMode, readerLayout, selectedBook, onClose]);

  if (!open || !selectedBook) return null;

  // 页面与作品默认创作模式不一致时，才在页卡上显示紧凑例外角标。
  const defaultCreationMode = selectedBook.spec?.creationMode ?? selectedBook.pages[0]?.creationMode ?? 'manual';

  const submitCreateBook = () => {
    const clean = newBookTitle.trim();
    if (!clean) return;
    onCreateBook(clean);
    setNewBookTitle('');
    setCreatingBook(false);
  };

  const submitRename = (bookId: string) => {
    const clean = renameDraft.trim();
    if (clean) onRenameBook(bookId, clean);
    setRenamingBookId(null);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t('漫画书架与整话阅读')}
      className="fixed inset-0 z-[1500] flex items-center justify-center bg-black/60 p-3 backdrop-blur-xs md:p-6"
      onClick={onClose}
    >
      <div
        className="flex h-[88vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-2xl dark:border-gray-800 dark:bg-gray-900"
        onClick={e => e.stopPropagation()}
      >
        {/* 弹窗顶栏（书架全局） */}
        <div data-region="shelf-topbar" className="flex flex-none items-center justify-between gap-3 border-b border-gray-200 px-4 py-3 dark:border-gray-800">
          <div className="flex min-w-0 items-center gap-2.5">
            <BookOpen className="h-4.5 w-4.5 flex-none text-indigo-500" />
            <h2 className="truncate text-sm font-bold text-gray-900 dark:text-gray-100">
              {viewMode === 'reader' ? `${t('整话阅读')} · ${selectedBook.title}` : t('漫画书架')}
            </h2>
            {!syncedToServer && (
              <span className="hidden shrink-0 items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-meta font-medium text-amber-700 dark:bg-amber-950/50 dark:text-amber-300 sm:inline-flex">
                <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                {t('仅本地暂存')}
              </span>
            )}
          </div>

          <div className="flex flex-none items-center gap-1.5">
            {viewMode === 'reader' ? (
              <>
                <SegmentedControl<'scroll' | 'single'>
                  mode="buttons"
                  size="sm"
                  ariaLabel={t('阅读模式')}
                  value={readerLayout}
                  onChange={setReaderLayout}
                  options={[
                    { value: 'scroll', label: '连续条漫' },
                    { value: 'single', label: '单页翻阅' },
                  ]}
                />
                <ToolbarButton
                  onClick={() => setViewMode('shelf')}
                  className="text-xs"
                >
                  <ArrowLeft /> {t('返回书架')}
                </ToolbarButton>
              </>
            ) : (
              <>
                <input
                  ref={importInputRef}
                  type="file"
                  accept=".json,.comic.json,application/json"
                  className="hidden"
                  onChange={e => {
                    const file = e.target.files?.[0];
                    if (file) onImportBookProject(file);
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  data-appearance="control"
                  data-tone="neutral"
                  onClick={() => importInputRef.current?.click()}
                  title={t('导入可继续编辑的 .comic.json 工程文件')}
                  aria-label={t('导入工程')}
                  className={SECONDARY_BUTTON_CLASS}
                >
                  <Upload className="h-3.5 w-3.5 text-indigo-500" />
                  <span className="hidden sm:inline">{t('导入工程')}</span>
                </button>
                <button
                  type="button"
                  data-appearance="control"
                  data-tone="neutral"
                  onClick={() => onExportBookProject(selectedBook)}
                  title={t('导出可重新打开编辑的 .comic.json 工程包')}
                  aria-label={t('导出工程')}
                  className={SECONDARY_BUTTON_CLASS}
                >
                  <FileJson className="h-3.5 w-3.5 text-gray-500 dark:text-gray-400" />
                  <span className="hidden sm:inline">{t('导出工程')}</span>
                </button>
              </>
            )}

            <CloseButton size="sm" label="关闭书架" onClick={onClose} />
          </div>
        </div>

        {/* 主内容区：书架两栏 vs 整话连续阅读器 */}
        {viewMode === 'shelf' ? (
          <div className="flex min-h-0 flex-1 flex-col md:flex-row">
            {/* 左栏：作品书架 */}
            <div className="flex w-full flex-none flex-col border-b border-gray-200 bg-gray-50 p-3 dark:border-gray-800 dark:bg-gray-950/40 md:w-64 md:border-r md:border-b-0">
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-gray-600 dark:text-gray-300">{t('作品')} ({books.length})</span>
                <button
                  type="button"
                  data-appearance="control"
                  data-tone="neutral"
                  onClick={() => (onOpenCreateBook ? onOpenCreateBook() : setCreatingBook(open => !open))}
                  className="inline-flex items-center gap-1 rounded-md border border-gray-200 bg-white/80 px-2 py-1 text-meta font-semibold text-gray-600 transition hover:border-gray-300 hover:bg-white hover:text-gray-900 dark:border-gray-700 dark:bg-gray-900/80 dark:text-gray-300 dark:hover:border-gray-600 dark:hover:bg-gray-800 dark:hover:text-white"
                >
                  <FolderPlus className="h-3 w-3" /> {t('新建作品')}
                </button>
              </div>

              {!onOpenCreateBook && creatingBook && (
                <div className="mb-2 flex items-center gap-1 rounded-lg border border-indigo-300 bg-white p-1.5 dark:border-indigo-700 dark:bg-gray-900">
                  <input
                    type="text"
                    autoFocus
                    aria-label={t('新作品名称')}
                    value={newBookTitle}
                    onChange={e => setNewBookTitle(e.target.value)}
                    onKeyDown={e => { if (e.key === 'Enter') submitCreateBook(); }}
                    placeholder={t('例如：第 1 话 雨中重逢')}
                    className="min-w-0 flex-1 bg-transparent px-1 text-xs text-gray-800 outline-none dark:text-gray-100"
                  />
                  <button
                    type="button"
                    data-appearance="control"
                    data-tone="primary"
                    onClick={submitCreateBook}
                    className="rounded bg-indigo-600 px-2 py-1 text-meta font-semibold text-white hover:bg-indigo-500"
                  >
                    {t('创建')}
                  </button>
                </div>
              )}

              <div className="flex-1 space-y-1 overflow-y-auto">
                {books.map(book => {
                  const isActive = book.id === selectedBook.id;
                  const isRenaming = renamingBookId === book.id;
                  const coverPage = book.pages[0];
                  const coverThumb = (
                    <span
                      aria-hidden="true"
                      className="h-12 w-9 shrink-0 overflow-hidden rounded border border-gray-200 bg-white shadow-sm ring-1 ring-black/5 dark:border-gray-600 dark:bg-gray-900 dark:ring-white/10"
                    >
                      {coverPage ? (
                        <PageThumbnail page={coverPage} />
                      ) : (
                        <span className="flex h-full w-full items-center justify-center bg-gray-50 text-gray-400 dark:bg-gray-800">
                          <BookOpen className="h-4 w-4" />
                        </span>
                      )}
                    </span>
                  );
                  return (
                    <div
                      key={book.id}
                      className={`group flex items-center gap-1.5 rounded-xl border p-1.5 text-xs transition ${isActive ? 'border-indigo-200 bg-indigo-50 text-indigo-700 dark:border-indigo-800 dark:bg-indigo-950/40 dark:text-indigo-300' : 'border-transparent bg-white/80 text-gray-700 hover:border-gray-200 dark:bg-gray-900/60 dark:text-gray-200 dark:hover:border-gray-700'}`}
                    >
                      {isRenaming ? (
                        <>
                          {coverThumb}
                          <div className="flex min-w-0 flex-1 items-center gap-1">
                            <input
                              type="text"
                              autoFocus
                              value={renameDraft}
                              onChange={e => setRenameDraft(e.target.value)}
                              onBlur={() => submitRename(book.id)}
                              onKeyDown={e => { if (e.key === 'Enter') submitRename(book.id); }}
                              className="min-w-0 flex-1 rounded border border-indigo-400 bg-white px-1.5 py-0.5 text-xs text-gray-900 outline-none dark:bg-gray-800 dark:text-white"
                            />
                            <button
                              type="button"
                              aria-label={t('重命名作品 {0}', [book.title])}
                              onClick={() => submitRename(book.id)}
                              className="rounded p-0.5 text-indigo-600 dark:text-indigo-300"
                            >
                              <Check className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => onSelectBook(book.id)}
                            className="flex min-w-0 flex-1 items-center gap-2 text-left"
                          >
                            {coverThumb}
                            <span className="flex min-w-0 flex-1 flex-col">
                              <span className="truncate font-semibold">{book.title}</span>
                              <span className="mt-0.5 flex flex-wrap items-center gap-1.5 text-micro text-gray-400">
                                <span>{t('共 {0} 页', [book.pages.length])}</span>
                                {conflictBookId === book.id && (
                                  <span className="rounded bg-amber-100 px-1 py-0 text-mini font-semibold text-amber-700 dark:bg-amber-950/70 dark:text-amber-300">
                                    {t('版本冲突')}
                                  </span>
                                )}
                              </span>
                            </span>
                          </button>
                          <div className="flex flex-none items-center gap-0.5 transition-opacity sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100">
                            <button
                              type="button"
                              aria-label={t('重命名作品 {0}', [book.title])}
                              onClick={() => { setRenamingBookId(book.id); setRenameDraft(book.title); }}
                              className="rounded p-1 text-gray-400 transition hover:bg-gray-100 hover:text-indigo-600 focus-visible:opacity-100 dark:hover:bg-gray-800 dark:hover:text-indigo-300"
                            >
                              <Pencil className="h-3 w-3" />
                            </button>
                            {books.length > 1 && (
                              <button
                                type="button"
                                aria-label={t('删除作品 {0}', [book.title])}
                                onClick={() => onDeleteBook(book.id)}
                                className="rounded p-1 text-gray-400 transition hover:bg-red-50 hover:text-red-600 focus-visible:opacity-100 dark:hover:bg-red-950/60 dark:hover:text-red-400"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            )}
                          </div>
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* 右栏：当前作品页序网格（支持拖拽排页、新增、复制、删除与点击编辑） */}
            <div className="flex min-h-0 flex-1 flex-col p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="truncate text-sm font-bold text-gray-800 dark:text-gray-100">{selectedBook.title}</h3>
                  <p className="text-meta text-gray-400">{t('共 {0} 页', [selectedBook.pages.length])}</p>
                </div>
                <div data-region="book-actions" className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    data-appearance="control"
                    data-tone="neutral"
                    onClick={() => { setReaderIndex(0); setViewMode('reader'); }}
                    className={SECONDARY_BUTTON_CLASS}
                  >
                    <Eye className="h-3.5 w-3.5 text-indigo-500" /> {t('连续阅读')}
                  </button>
                  <button
                    type="button"
                    data-appearance="control"
                    data-tone="neutral"
                    disabled={exportingZip}
                    onClick={() => onExportBookZip(selectedBook)}
                    className={SECONDARY_BUTTON_CLASS}
                  >
                    {exportingZip ? <InlineSpinner className="text-indigo-500" /> : <Download className="h-3.5 w-3.5 text-gray-500 dark:text-gray-400" />}
                    <span>{exportingZip ? (zipProgressText || t('打包中…')) : t('打包导出 ZIP')}</span>
                  </button>
                  {onOpenInsertPage && (
                    <button
                      type="button"
                      data-appearance="control"
                      data-tone="neutral"
                      onClick={() => onOpenInsertPage(selectedBook.id)}
                      className={SECONDARY_BUTTON_CLASS}
                    >
                      <ImagePlus className="h-3.5 w-3.5 text-gray-500 dark:text-gray-400" /> {t('导入插页')}
                    </button>
                  )}
                  {onOpenBookSpec && (
                    <button
                      type="button"
                      data-appearance="control"
                      data-tone="neutral"
                      onClick={() => onOpenBookSpec(selectedBook.id)}
                      className={SECONDARY_BUTTON_CLASS}
                    >
                      <SlidersHorizontal className="h-3.5 w-3.5 text-gray-500 dark:text-gray-400" /> {t('作品规格')}
                    </button>
                  )}
                  <button
                    type="button"
                    data-appearance="control"
                    data-tone="primary"
                    onClick={() => onAddPage(selectedBook.id)}
                    className={PRIMARY_BUTTON_CLASS}
                  >
                    <Plus className="h-3.5 w-3.5" /> {t('新增一页')}
                  </button>
                </div>
              </div>

              <div className="grid min-h-0 flex-1 auto-rows-max grid-cols-2 gap-3 overflow-y-auto pr-1 sm:grid-cols-3 lg:grid-cols-4">
                {selectedBook.pages.map((page, index) => {
                  const isCurrent = selectedBook.id === activeBookId && page.id === activePageId;
                  const isModeException = page.creationMode !== defaultCreationMode;
                  return (
                    <div
                      key={page.id}
                      draggable
                      onDragStart={() => setDraggingPageIndex(index)}
                      onDragOver={e => e.preventDefault()}
                      onDrop={() => {
                        if (draggingPageIndex !== null && draggingPageIndex !== index) {
                          onReorderPage(selectedBook.id, draggingPageIndex, index);
                        }
                        setDraggingPageIndex(null);
                      }}
                      className={`group flex flex-col overflow-hidden rounded-xl border bg-white transition dark:bg-gray-800/70 ${isCurrent ? 'border-indigo-400 ring-2 ring-indigo-500/20 dark:border-indigo-600' : 'border-gray-200 hover:border-indigo-300 dark:border-gray-700'}`}
                    >
                      <button
                        type="button"
                        onClick={() => { onSelectPage(selectedBook.id, page.id); onClose(); }}
                        className="relative aspect-[3/4] w-full overflow-hidden bg-gray-100 ring-1 ring-inset ring-black/5 dark:bg-gray-900 dark:ring-white/10"
                      >
                        <PageThumbnail page={page} />
                        {isModeException && (
                          <span className="absolute top-2 right-2 rounded-md bg-gray-100/95 px-1.5 py-0.5 text-micro font-semibold text-gray-600 ring-1 ring-gray-200/80 backdrop-blur-xs dark:bg-gray-900/90 dark:text-gray-300 dark:ring-gray-700/80">
                            {page.creationMode === 'ai-page' ? t('AI 整页') : t('逐格')}
                          </span>
                        )}
                      </button>
                      <div className="flex items-center justify-between gap-1.5 border-t border-gray-100 px-2 py-1.5 text-xs dark:border-gray-700/80">
                        <span className="flex flex-none items-center gap-1">
                          <span className={`text-micro font-semibold tabular-nums ${isCurrent ? 'text-indigo-600 dark:text-indigo-400' : 'text-gray-400'}`}>
                            {String(index + 1).padStart(2, '0')}
                          </span>
                          {isCurrent && <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-indigo-500 dark:bg-indigo-400" />}
                        </span>
                        <span className="min-w-0 flex-1 truncate font-medium text-gray-700 dark:text-gray-200">
                          {page.title || t('第 {0} 页', [index + 1])}
                        </span>
                        <div className="flex flex-none items-center gap-0.5 transition-opacity sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100">
                          <button
                            type="button"
                            aria-label={t('前移第 {0} 页', [index + 1])}
                            disabled={index === 0}
                            onClick={() => onReorderPage(selectedBook.id, index, index - 1)}
                            className="rounded p-1 text-gray-400 transition enabled:hover:bg-gray-100 enabled:hover:text-gray-700 disabled:cursor-not-allowed disabled:opacity-20 dark:enabled:hover:bg-gray-700 dark:enabled:hover:text-gray-200"
                          >
                            <ArrowLeft className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            aria-label={t('后移第 {0} 页', [index + 1])}
                            disabled={index === selectedBook.pages.length - 1}
                            onClick={() => onReorderPage(selectedBook.id, index, index + 1)}
                            className="rounded p-1 text-gray-400 transition enabled:hover:bg-gray-100 enabled:hover:text-gray-700 disabled:cursor-not-allowed disabled:opacity-20 dark:enabled:hover:bg-gray-700 dark:enabled:hover:text-gray-200"
                          >
                            <ArrowRight className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            aria-label={t('复制第 {0} 页', [index + 1])}
                            onClick={() => onDuplicatePage(selectedBook.id, page.id)}
                            className="rounded p-1 text-gray-400 transition hover:bg-gray-100 hover:text-indigo-600 dark:hover:bg-gray-700 dark:hover:text-indigo-300"
                          >
                            <Copy className="h-3 w-3" />
                          </button>
                          {selectedBook.pages.length > 1 && (
                            <>
                              <span aria-hidden="true" className="mx-0.5 h-3.5 w-px bg-gray-200 dark:bg-gray-700" />
                              <button
                                type="button"
                                aria-label={t('删除第 {0} 页', [index + 1])}
                                onClick={() => onDeletePage(selectedBook.id, page.id)}
                                className="rounded p-1 text-gray-400 transition hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/60 dark:hover:text-red-400"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
                <button
                  type="button"
                  data-appearance="control"
                  data-tone="neutral"
                  onClick={() => onAddPage(selectedBook.id)}
                  className="flex aspect-[3/4] w-full flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-gray-300 bg-gray-50/60 text-gray-400 transition hover:border-indigo-400 hover:bg-indigo-50/50 hover:text-indigo-600 dark:border-gray-700 dark:bg-gray-900/30 dark:hover:border-indigo-500 dark:hover:bg-indigo-950/20 dark:hover:text-indigo-300"
                >
                  <Plus className="h-5 w-5" />
                  <span className="text-micro font-semibold">{t('新增一页')}</span>
                </button>
              </div>
            </div>
          </div>
        ) : (
          /* 整话连续阅读视图 */
          <div className="flex min-h-0 flex-1 flex-col bg-gray-950">
            {renderingReader ? (
              <div className="flex flex-1 flex-col items-center justify-center gap-2 text-xs text-gray-300">
                <InlineSpinner className="text-indigo-400" />
                <span>{t('正在合成整话高清预览…')}</span>
              </div>
            ) : readerLayout === 'scroll' ? (
              <div className="min-h-0 flex-1 space-y-6 overflow-y-auto px-4 py-6">
                {selectedBook.pages.map((page, idx) => (
                  <div key={page.id} className="mx-auto flex max-w-3xl flex-col items-center gap-2">
                    <div className="flex w-full items-center justify-between text-xs text-gray-400">
                      <span>P{String(idx + 1).padStart(2, '0')} · {page.title || t('未命名漫画页')}</span>
                      <button
                        type="button"
                        data-appearance="control"
                        data-tone="neutral"
                        onClick={() => { onSelectPage(selectedBook.id, page.id); onClose(); }}
                        className="inline-flex items-center gap-1 rounded-md border border-gray-700 bg-gray-900 px-2 py-0.5 text-meta font-medium text-gray-200 hover:border-indigo-400"
                      >
                        <Edit3 className="h-3 w-3" /> {t('编辑此页')}
                      </button>
                    </div>
                    {readerUrls[idx] ? (
                      <img src={readerUrls[idx]} alt={page.title} className="w-full rounded-sm shadow-2xl" />
                    ) : (
                      <div className="flex h-64 w-full items-center justify-center rounded bg-gray-900 text-xs text-gray-500">
                        <Layers className="mr-1.5 h-4 w-4" /> {t('空白漫画页')}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <div className="flex min-h-0 flex-1 flex-col items-center justify-between p-4">
                <div className="flex min-h-0 w-full flex-1 items-center justify-center overflow-hidden">
                  {readerUrls[readerIndex] && (
                    <img
                      src={readerUrls[readerIndex]}
                      alt={selectedBook.pages[readerIndex]?.title || ''}
                      className="max-h-full max-w-full rounded-sm object-contain shadow-2xl"
                    />
                  )}
                </div>
                <div className="mt-3 flex items-center gap-3 text-xs text-gray-200">
                  <button
                    type="button"
                    data-appearance="control"
                    data-tone="neutral"
                    disabled={readerIndex <= 0}
                    onClick={() => setReaderIndex(i => Math.max(0, i - 1))}
                    className="rounded-lg border border-gray-700 bg-gray-900 px-3 py-1.5 font-semibold disabled:opacity-40"
                  >
                    {t('上一页')}
                  </button>
                  <span className="font-mono">{readerIndex + 1} / {selectedBook.pages.length}</span>
                  <button
                    type="button"
                    data-appearance="control"
                    data-tone="neutral"
                    disabled={readerIndex >= selectedBook.pages.length - 1}
                    onClick={() => setReaderIndex(i => Math.min(selectedBook.pages.length - 1, i + 1))}
                    className="rounded-lg border border-gray-700 bg-gray-900 px-3 py-1.5 font-semibold disabled:opacity-40"
                  >
                    {t('下一页')}
                  </button>
                  <ToolbarButton
                    tone="primary"
                    onClick={() => {
                      const pg = selectedBook.pages[readerIndex];
                      if (pg) { onSelectPage(selectedBook.id, pg.id); onClose(); }
                    }}
                    className="ml-2 text-xs"
                  >
                    <Edit3 /> {t('编辑此页')}
                  </ToolbarButton>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
