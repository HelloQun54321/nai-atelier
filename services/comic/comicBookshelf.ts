import type { ComicBookSpec, ComicPageDraft, ComicStudioPreferences } from './comicTypes';
import { COMIC_PAPER_PRESETS } from './comicGeometry';
import { DEFAULT_COMIC_PREFERENCES, resolveDraftGutters, resolveDraftMargins, resolveReadingDirection } from './comicPreferences';

export const COMIC_BOOK_KEY_PREFIX = 'comic_book_v1:';
export const DEFAULT_COMIC_BOOK_ID = 'default-sketchbook';
export const DEFAULT_COMIC_BOOK_TITLE = '速写单页集';
export const COMIC_BOOK_MAX_PAGES = 100;
export const COMIC_BOOK_MAX_CHARS = 6_000_000;

export interface ComicBook {
  id: string;
  title: string;
  description: string;
  pages: ComicPageDraft[];
  revision: number;
  createdAt: number;
  updatedAt: number;
  /** 作品原稿默认规格（新建作品时确定；旧作品缺省按首页与工坊偏好推导）。 */
  spec?: ComicBookSpec;
  meta?: Record<string, unknown>;
}

/** 轻量书架列表摘要（用于 ?summary=1 避免每次拉取全部大页面数据） */
export interface ComicBookSummary {
  id: string;
  title: string;
  description: string;
  pageCount: number;
  revision: number;
  createdAt: number;
  updatedAt: number;
  coverUrl?: string;
  meta?: Record<string, unknown>;
}

/** 从完整作品提取轻量摘要信息（保留 meta 扩展字段） */
export const summarizeComicBook = (book: ComicBook): ComicBookSummary => {
  const firstPage = book.pages?.[0];
  let coverUrl: string | undefined;
  if (firstPage) {
    if (firstPage.aiPage?.generatedPageImage?.url) {
      coverUrl = firstPage.aiPage.generatedPageImage.url;
    } else {
      const panelWithImg = (firstPage.panels || []).find(p => p.image?.url);
      coverUrl = panelWithImg?.image?.url;
    }
  }
  return {
    id: book.id,
    title: book.title,
    description: book.description || '',
    pageCount: Array.isArray(book.pages) ? book.pages.length : 0,
    revision: book.revision,
    createdAt: book.createdAt,
    updatedAt: book.updatedAt,
    ...(coverUrl ? { coverUrl } : {}),
    ...(book.meta && typeof book.meta === 'object' ? { meta: book.meta } : {}),
  };
};

export const comicBookKeyPrefix = (userId: string) => `${COMIC_BOOK_KEY_PREFIX}${userId}:`;
export const comicBookStorageKey = (userId: string, bookId: string) => `${comicBookKeyPrefix(userId)}${bookId}`;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value && typeof value === 'object' && !Array.isArray(value));

export function validateComicBook(value: unknown): asserts value is ComicBook {
  if (!isRecord(value)) throw new Error('漫画作品资料无效');
  if (typeof value.id !== 'string' || !/^[a-zA-Z0-9_-]{1,100}$/.test(value.id)) {
    throw new Error('漫画作品 ID 无效');
  }
  if (typeof value.title !== 'string' || !value.title.trim() || value.title.length > 120) {
    throw new Error('漫画作品名称不能为空且不超过 120 字');
  }
  if (value.description !== undefined && (typeof value.description !== 'string' || value.description.length > 500)) {
    throw new Error('漫画作品简介过长');
  }
  if (!Array.isArray(value.pages) || value.pages.length < 1 || value.pages.length > COMIC_BOOK_MAX_PAGES) {
    throw new Error(`每部作品需包含 1～${COMIC_BOOK_MAX_PAGES} 页`);
  }
  for (const page of value.pages) {
    if (!isRecord(page) || typeof page.id !== 'string' || !page.id) {
      throw new Error('漫画页数据结构无效');
    }
  }
  if (!Number.isSafeInteger(Number(value.revision)) || Number(value.revision) < 0) {
    throw new Error('漫画作品版本号无效');
  }
}

/** 按纸张画幅预设推导联动的阅读方向与默认文字方向（日漫右→左+竖排，条漫/方形左→右+横排）。 */
export const getPaperPresetWritingDefaults = (
  paperPresetId: string,
): { readingDirection: ComicBookSpec['readingDirection']; defaultBubbleWritingMode: ComicBookSpec['defaultBubbleWritingMode'] } => {
  if (paperPresetId === 'webtoon-strip' || paperPresetId === 'square-1024') {
    return { readingDirection: 'ltr', defaultBubbleWritingMode: 'horizontal' };
  }
  return { readingDirection: 'rtl', defaultBubbleWritingMode: 'vertical' };
};

/** 构建新建作品时的默认原稿规格。 */
export const buildDefaultComicBookSpec = (
  paperPresetId = 'manga-portrait',
  prefs?: Partial<ComicStudioPreferences>,
): ComicBookSpec => {
  const merged = { ...DEFAULT_COMIC_PREFERENCES, ...(prefs || {}) };
  const preset = COMIC_PAPER_PRESETS.find(p => p.id === paperPresetId) || COMIC_PAPER_PRESETS[0];
  const writing = getPaperPresetWritingDefaults(preset.id);
  return {
    paperPresetId: preset.id,
    width: preset.width,
    height: preset.height,
    creationMode: 'manual',
    colorMode: 'color',
    dialogueMode: 'clean-vector',
    readingDirection: writing.readingDirection,
    marginX: merged.defaultMarginX,
    marginY: merged.marginLinked ? merged.defaultMarginX : merged.defaultMarginY,
    marginLinked: merged.marginLinked,
    gutterX: merged.defaultGutterX,
    gutterY: merged.gutterLinked ? merged.defaultGutterX : merged.defaultGutterY,
    gutterLinked: merged.gutterLinked,
    borderWidth: merged.defaultBorderWidth,
    borderColor: merged.defaultBorderColor,
    backgroundColor: merged.defaultBackgroundColor,
    defaultBubbleWritingMode: writing.defaultBubbleWritingMode,
  };
};

/** 从现有作品（或回退到当前页 + 工坊偏好）解析有效原稿规格。 */
export const extractComicBookSpec = (
  book?: ComicBook,
  fallbackPage?: ComicPageDraft,
  prefs?: Partial<ComicStudioPreferences>,
): ComicBookSpec => {
  const merged = { ...DEFAULT_COMIC_PREFERENCES, ...(prefs || {}) };
  const page = fallbackPage || book?.pages?.[0];
  const base = buildDefaultComicBookSpec(page?.paperPresetId || 'manga-portrait', merged);
  if (book?.spec) {
    return {
      ...base,
      ...book.spec,
    };
  }
  if (!page) return base;
  const { marginX, marginY } = resolveDraftMargins(page, merged);
  const { gutterX, gutterY } = resolveDraftGutters(page);
  const firstPanel = page.panels?.[0];
  return {
    ...base,
    paperPresetId: page.paperPresetId || base.paperPresetId,
    width: page.width || base.width,
    height: page.height || base.height,
    creationMode: page.creationMode || base.creationMode,
    colorMode: page.colorMode || base.colorMode,
    dialogueMode: page.dialogueMode || base.dialogueMode,
    readingDirection: resolveReadingDirection(page, merged),
    marginX,
    marginY,
    marginLinked: Math.abs(marginX - marginY) < 1e-4,
    gutterX,
    gutterY,
    gutterLinked: gutterX === gutterY,
    borderWidth: firstPanel ? firstPanel.borderWidth : merged.defaultBorderWidth,
    borderColor: firstPanel?.borderColor || merged.defaultBorderColor,
    backgroundColor: page.backgroundColor || merged.defaultBackgroundColor,
    defaultBubbleWritingMode: merged.defaultBubbleWritingMode,
    ...(page.styleChainId ? { styleChainId: page.styleChainId } : {}),
    ...(page.globalBasePrompt ? { globalBasePrompt: page.globalBasePrompt } : {}),
    ...(page.globalNegativePrompt ? { globalNegativePrompt: page.globalNegativePrompt } : {}),
  };
};

export const createComicBook = (
  title: string,
  initialPages: ComicPageDraft[],
  options: { id?: string; description?: string; spec?: ComicBookSpec } = {},
): ComicBook => {
  const now = Date.now();
  const safeId = options.id && /^[a-zA-Z0-9_-]{1,100}$/.test(options.id)
    ? options.id
    : `book_${now}_${Math.random().toString(36).slice(2, 8)}`;
  return {
    id: safeId,
    title: title.trim() || DEFAULT_COMIC_BOOK_TITLE,
    description: (options.description || '').trim(),
    pages: initialPages,
    revision: 0,
    createdAt: now,
    updatedAt: now,
    ...(options.spec ? { spec: options.spec } : {}),
  };
};

/** 提取一部漫画作品全部页面所引用的生成历史 ID 与图片 URL（用于书架计数与引用核验）。 */
export const collectComicBookImageRefs = (book: ComicBook): { historyIds: string[]; urls: string[] } => {
  const historyIds = new Set<string>();
  const urls = new Set<string>();
  for (const page of book.pages) {
    for (const panel of page.panels || []) {
      if (panel.image?.historyId) historyIds.add(panel.image.historyId);
      if (panel.image?.url) urls.add(panel.image.url);
    }
    if (page.aiPage?.generatedPageImage?.historyId) {
      historyIds.add(page.aiPage.generatedPageImage.historyId);
    }
    if (page.aiPage?.generatedPageImage?.url) {
      urls.add(page.aiPage.generatedPageImage.url);
    }
    for (const zid of page.aiPage?.generatedPageImage?.zoneHistoryIds || []) {
      if (zid) historyIds.add(zid);
    }
  }
  return {
    historyIds: Array.from(historyIds),
    urls: Array.from(urls),
  };
};
