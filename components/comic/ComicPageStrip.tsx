import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  Copy,
  ImagePlus,
  Maximize2,
  Plus,
  Trash2,
} from 'lucide-react';
import { t, useLanguage } from '../../services/i18n';
import type { ComicBook } from '../../services/comic/comicBookshelf';
import type { ComicNewPageOptions, ComicPageDraft } from '../../services/comic/comicTypes';
import { ImageLightbox } from '../ImageLightbox';
import { PressRevealSurface } from '../PressRevealSurface';

interface ComicPageStripProps {
  book?: ComicBook;
  activePageId: string;
  notify?: (message: string, type?: 'success' | 'error') => void;
  onSelectPage: (bookId: string, pageId: string) => void;
  onAddPage: (bookId: string, options?: ComicNewPageOptions) => void;
  onOpenInsertPage?: (bookId: string) => void;
  onDuplicatePage: (bookId: string, pageId: string) => void;
  onDeletePage: (bookId: string, pageId: string) => void;
  onOpenBookshelf: () => void;
}

/** 提取某页可直接在大图查看器里展示的已生成原图（AI 整页优先，其次首个已出图分镜）。 */
function resolvePagePreviewUrl(page: ComicPageDraft): string | undefined {
  if (page.creationMode === 'ai-page' && page.aiPage.generatedPageImage?.url) {
    return page.aiPage.generatedPageImage.url;
  }
  return page.panels.find(panel => panel.image?.url)?.image?.url;
}

export const ComicPageThumbVisual: React.FC<{ page: ComicPageDraft }> = ({ page }) => {
  const aiUrl = page.creationMode === 'ai-page' ? page.aiPage.generatedPageImage?.url : undefined;
  if (aiUrl) {
    return (
      <img
        src={aiUrl}
        alt={page.title || t('未命名漫画页')}
        draggable={false}
        className="h-full w-full object-cover"
      />
    );
  }
  const isFlashbackThumb = page.creationMode === 'ai-page'
    ? page.aiPage.gutterStyle === 'black-flashback'
    : page.backgroundColor?.toLowerCase() === '#0f172a';
  const isDarkThumbSurface = page.creationMode === 'ai-page' && isFlashbackThumb;
  const isMonoThumb = page.colorMode === 'monochrome';
  const thumbBg = page.creationMode === 'ai-page' && isFlashbackThumb
    ? '#08080a'
    : page.backgroundColor || '#ffffff';
  const halftoneId = `comic-thumb-halftone-${page.id}`;
  const halftoneSize = Math.max(24, page.width * 0.02);
  return (
    <svg
      viewBox={`0 0 ${page.width} ${page.height}`}
      className="h-full w-full"
      style={{ backgroundColor: thumbBg }}
      aria-hidden="true"
    >
      {isMonoThumb && (
        <defs>
          <pattern id={halftoneId} width={halftoneSize} height={halftoneSize} patternUnits="userSpaceOnUse" patternTransform="rotate(15)">
            <circle cx={halftoneSize * 0.25} cy={halftoneSize * 0.25} r={halftoneSize * 0.11} fill={isDarkThumbSurface ? '#e5e7eb' : '#475569'} fillOpacity={isDarkThumbSurface ? 0.28 : 0.26} />
          </pattern>
        </defs>
      )}
      {page.creationMode === 'ai-page' ? (
        page.aiPage.guidePanels.map(gp => (
          <g key={gp.id}>
            <rect
              x={gp.x * page.width}
              y={gp.y * page.height}
              width={gp.width * page.width}
              height={gp.height * page.height}
              style={{
                fill: isMonoThumb
                  ? (isFlashbackThumb ? 'rgba(63, 69, 82, 0.72)' : 'rgba(100, 116, 139, 0.10)')
                  : 'color-mix(in srgb, var(--color-indigo-500) 8%, transparent)',
                stroke: isMonoThumb ? (isFlashbackThumb ? '#e5e7eb' : '#4b5563') : 'var(--color-indigo-500)',
              }}
              strokeWidth={Math.max(4, page.width * 0.008)}
              strokeDasharray="14 8"
            />
            {isMonoThumb && (
              <rect
                x={gp.x * page.width}
                y={gp.y * page.height}
                width={gp.width * page.width}
                height={gp.height * page.height}
                fill={`url(#${halftoneId})`}
                stroke="none"
                data-halftone-thumb="guide"
              />
            )}
          </g>
        ))
      ) : (
        page.panels.map(panel => {
          const pts = panel.points.map(p => `${p.x * page.width},${p.y * page.height}`).join(' ');
          const clipId = `comic-strip-clip-${page.id}-${panel.id}`;
          const xs = panel.points.map(p => p.x * page.width);
          const ys = panel.points.map(p => p.y * page.height);
          const minX = Math.min(...xs);
          const minY = Math.min(...ys);
          const boxW = Math.max(1, Math.max(...xs) - minX);
          const boxH = Math.max(1, Math.max(...ys) - minY);
          return (
            <g key={panel.id}>
              {panel.image?.url && (
                <>
                  <defs>
                    <clipPath id={clipId}>
                      <polygon points={pts} />
                    </clipPath>
                  </defs>
                  <image
                    href={panel.image.url}
                    x={minX}
                    y={minY}
                    width={boxW}
                    height={boxH}
                    preserveAspectRatio="xMidYMid slice"
                    clipPath={`url(#${clipId})`}
                  />
                </>
              )}
              <polygon
                points={pts}
                fill={panel.image?.url ? 'none' : (panel.backgroundColor || '#f8fafc')}
                stroke={panel.borderWidth > 0 ? (panel.borderColor || '#1e293b') : 'none'}
                strokeWidth={panel.borderWidth > 0 ? Math.max(4, panel.borderWidth * 1.5) : 0}
              />
              {isMonoThumb && !panel.image?.url && (
                <polygon
                  points={pts}
                  fill={`url(#${halftoneId})`}
                  stroke="none"
                  data-halftone-thumb="panel"
                />
              )}
            </g>
          );
        })
      )}
    </svg>
  );
};

/**
 * 左侧竖向作品组漫画滚动展示条：
 * - 直接浏览、切换、复制与移除本作品组内留存的漫画页（移出本组不影响全局生成历史原图）；
 * - 复用 Atelier 统一的 PressRevealSurface / ImageCardActions 图片悬浮操作与 ImageLightbox 大图查看器。
 */
export const ComicPageStrip: React.FC<ComicPageStripProps> = ({
  book,
  activePageId,
  notify,
  onSelectPage,
  onAddPage,
  onOpenInsertPage,
  onDuplicatePage,
  onDeletePage,
  onOpenBookshelf: _onOpenBookshelf,
}) => {
  useLanguage();
  const [lightboxPageId, setLightboxPageId] = useState<string | null>(null);
  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const addMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!addMenuOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      if (addMenuRef.current && !addMenuRef.current.contains(event.target as Node)) {
        setAddMenuOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setAddMenuOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [addMenuOpen]);
  const pages = book?.pages || [];

  const viewablePages = useMemo(
    () => pages
      .map((page, idx) => ({ page, idx, src: resolvePagePreviewUrl(page) }))
      .filter((item): item is { page: ComicPageDraft; idx: number; src: string } => Boolean(item.src)),
    [pages],
  );

  const lightboxIndex = lightboxPageId
    ? viewablePages.findIndex(item => item.page.id === lightboxPageId)
    : -1;
  const activeLightbox = lightboxIndex >= 0 ? viewablePages[lightboxIndex] : null;

  if (!book) return null;

  return (
    <>
      <aside
        aria-label={t('作品组漫画列表')}
        className="appearance-panel hidden h-full w-[136px] flex-none flex-col border-r border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900 md:flex 2xl:w-[152px]"
      >
        {/* 顶栏：页面标题 + 数量 + 新建/导入图标按钮（页条开关固定在顶栏左侧） */}
        <div className="flex h-10 flex-none items-center gap-1.5 pl-3 pr-2">
          <span className="text-xs font-bold text-gray-800 dark:text-gray-100">{t('页面')}</span>
          <span className="text-micro tabular-nums text-gray-400">{pages.length}</span>
          <div className="ml-auto flex items-center gap-0.5">
            <div ref={addMenuRef} className="relative flex items-center">
              <button
                type="button"
                aria-label={t('新建页')}
                title={t('新建页')}
                onClick={() => onAddPage(book.id)}
                className="inline-flex h-7 w-7 flex-none items-center justify-center rounded-lg text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-900 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-white"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-label={t('选择新建页样式')}
                title={t('选择新建页样式')}
                aria-haspopup="menu"
                aria-expanded={addMenuOpen}
                onClick={() => setAddMenuOpen(open => !open)}
                className="-ml-0.5 inline-flex h-7 w-4 flex-none items-center justify-center rounded-lg text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-700 dark:hover:bg-gray-800 dark:hover:text-gray-200"
              >
                <ChevronDown className="h-3 w-3" aria-hidden="true" />
              </button>
              {addMenuOpen && (
                <div
                  role="menu"
                  aria-label={t('新建页样式')}
                  className="absolute right-0 top-full z-[2100] mt-1 flex w-[124px] flex-col gap-0.5 rounded-xl border border-gray-200 bg-white p-1 shadow-xl dark:border-gray-800 dark:bg-gray-900"
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => { onAddPage(book.id, { layout: 'classic-4-121' }); setAddMenuOpen(false); }}
                    className="rounded-lg px-2 py-1.5 text-left text-xs font-medium text-gray-600 transition-colors hover:bg-gray-100 hover:text-gray-900 dark:text-gray-300 dark:hover:bg-gray-800 dark:hover:text-white"
                  >
                    {t('经典四格')}
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => { onAddPage(book.id, { layout: 'single-frame' }); setAddMenuOpen(false); }}
                    className="rounded-lg px-2 py-1.5 text-left text-xs font-medium text-gray-600 transition-colors hover:bg-gray-100 hover:text-gray-900 dark:text-gray-300 dark:hover:bg-gray-800 dark:hover:text-white"
                  >
                    {t('满框底格')}
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => { onAddPage(book.id, { layout: 'blank' }); setAddMenuOpen(false); }}
                    className="rounded-lg px-2 py-1.5 text-left text-xs font-medium text-gray-600 transition-colors hover:bg-gray-100 hover:text-gray-900 dark:text-gray-300 dark:hover:bg-gray-800 dark:hover:text-white"
                  >
                    {t('空白画布')}
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => { onAddPage(book.id, { paperPresetId: 'manga-spread' }); setAddMenuOpen(false); }}
                    className="rounded-lg px-2 py-1.5 text-left text-xs font-medium text-gray-600 transition-colors hover:bg-gray-100 hover:text-gray-900 dark:text-gray-300 dark:hover:bg-gray-800 dark:hover:text-white"
                  >
                    {t('跨页横版')}
                  </button>
                </div>
              )}
            </div>
            {onOpenInsertPage && (
              <button
                type="button"
                aria-label={t('导入插页')}
                title={t('导入外部图片或历史成图，统一调整画幅后作为插页/封面')}
                onClick={() => onOpenInsertPage(book.id)}
                className="inline-flex h-7 w-7 flex-none items-center justify-center rounded-lg text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-900 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-white"
              >
                <ImagePlus className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        {/* 竖向滚动缩略图列表 */}
        <div className="min-h-0 flex-1 space-y-2 overflow-y-auto px-2 pb-2">
          {pages.map((page, index) => {
            const isActive = page.id === activePageId;
            const previewUrl = resolvePagePreviewUrl(page);
            const pageNum = String(index + 1).padStart(2, '0');
            const pageTag = `P${pageNum}`;
            return (
              <PressRevealSurface
                key={page.id}
                as="article"
                className={`group relative rounded-xl border p-1.5 transition-colors ${isActive ? 'border-indigo-300 ring-2 ring-indigo-500/15 dark:border-indigo-700' : 'border-gray-200 hover:border-gray-300 dark:border-gray-800 dark:hover:border-gray-700'}`}
              >
                <button
                  type="button"
                  aria-label={t('切换到 {0}', [pageTag])}
                  aria-current={isActive ? 'page' : undefined}
                  data-agent-action="browse"
                  className="block w-full cursor-pointer overflow-hidden rounded-lg border-0 bg-white p-0 text-left ring-1 ring-black/5 focus-visible:outline-offset-[-3px] dark:bg-gray-900"
                  style={{ aspectRatio: `${page.width} / ${page.height}` }}
                  onClick={() => onSelectPage(book.id, page.id)}
                >
                  <ComicPageThumbVisual page={page} />
                </button>

                {/* 缩略图下方：页码 + 悬停操作 */}
                <div className="mt-1 flex h-5 items-center px-0.5">
                  <span className={`text-micro font-semibold tabular-nums ${isActive ? 'text-indigo-600 dark:text-indigo-300' : 'text-gray-400'}`}>
                    {pageNum}
                  </span>
                  <div className="ml-auto flex items-center gap-0.5 opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100">
                    {previewUrl && (
                      <button
                        type="button"
                        aria-label={t('放大查看 {0}', [page.title || `P${pageNum}`])}
                        title={t('放大查看原图')}
                        onClick={event => {
                          event.stopPropagation();
                          setLightboxPageId(page.id);
                        }}
                        className="inline-flex h-5 w-5 items-center justify-center rounded text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-700 dark:hover:bg-gray-800 dark:hover:text-gray-200"
                      >
                        <Maximize2 className="h-3 w-3" aria-hidden="true" />
                      </button>
                    )}
                    <button
                      type="button"
                      aria-label={t('复制 {0}', [page.title || `P${pageNum}`])}
                      title={t('复制此页')}
                      onClick={event => {
                        event.stopPropagation();
                        onDuplicatePage(book.id, page.id);
                      }}
                      className="inline-flex h-5 w-5 items-center justify-center rounded text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-700 dark:hover:bg-gray-800 dark:hover:text-gray-200"
                    >
                      <Copy className="h-3 w-3" aria-hidden="true" />
                    </button>
                    {pages.length > 1 && (
                      <button
                        type="button"
                        aria-label={t('从作品组移除 {0}', [page.title || `P${pageNum}`])}
                        title={t('从本作品组移除（历史记录原图保留）')}
                        onClick={event => {
                          event.stopPropagation();
                          onDeletePage(book.id, page.id);
                        }}
                        className="inline-flex h-5 w-5 items-center justify-center rounded text-gray-400 transition-colors hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/35 dark:hover:text-red-400"
                      >
                        <Trash2 className="h-3 w-3" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>
              </PressRevealSurface>
            );
          })}
        </div>

      </aside>

      {/* 复用 Atelier 大图预览查看器（带缩放、下载、复制、翻页） */}
      {activeLightbox && (
        <ImageLightbox
          src={activeLightbox.src}
          alt={activeLightbox.page.title || `P${activeLightbox.idx + 1}`}
          filename={`${activeLightbox.page.title || `comic-p${activeLightbox.idx + 1}`}.png`}
          notify={notify}
          pager={viewablePages.length > 1 ? {
            index: lightboxIndex,
            count: viewablePages.length,
            onChange: next => {
              const target = viewablePages[next];
              if (target) setLightboxPageId(target.page.id);
            },
          } : undefined}
          onClose={() => setLightboxPageId(null)}
        />
      )}
    </>
  );
};
