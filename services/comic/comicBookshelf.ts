import type { ComicBookCastMember, ComicBookSpec, ComicPageDraft, ComicStudioPreferences } from './comicTypes';
import type { CharacterReferenceSelection } from '../../types';
import {
  COMIC_PAPER_PRESETS,
  normalizeComicCreationMode,
  normalizeComicDialogueMode,
} from './comicGeometry';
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

const CAST_REFERENCE_TYPES: Record<CharacterReferenceSelection['type'], true> = {
  character: true,
  style: true,
  costume: true,
  character_style: true,
  delta: true,
};

const normalizeCastMemberReference = (value: unknown): CharacterReferenceSelection | undefined => {
  if (!isRecord(value)) return undefined;
  const assetId = typeof value.assetId === 'string' ? value.assetId.trim() : '';
  if (!assetId) return undefined;
  const reference: CharacterReferenceSelection = {
    assetId,
    type: typeof value.type === 'string' && CAST_REFERENCE_TYPES[value.type as CharacterReferenceSelection['type']] === true
      ? value.type as CharacterReferenceSelection['type']
      : 'character_style',
    strength: typeof value.strength === 'number' && Number.isFinite(value.strength) ? value.strength : 1,
    fidelity: typeof value.fidelity === 'number' && Number.isFinite(value.fidelity) ? value.fidelity : 1,
  };
  if (typeof value.assetName === 'string' && value.assetName.trim()) reference.assetName = value.assetName.trim();
  if (typeof value.preferSameOutfit === 'boolean') reference.preferSameOutfit = value.preferSameOutfit;
  if (typeof value.informationExtracted === 'number' && Number.isFinite(value.informationExtracted)) {
    reference.informationExtracted = value.informationExtracted;
  }
  return reference;
};

/** 清洗本话出场角色表：仅保留对象项，清洗字段、去重同 id 并最多保留 24 人。 */
export const normalizeComicBookCastMembers = (raw: unknown): ComicBookCastMember[] => {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const castMembers: ComicBookCastMember[] = [];
  for (let index = 0; index < raw.length && castMembers.length < 24; index++) {
    const item = raw[index];
    if (!isRecord(item)) continue;
    const label = typeof item.label === 'string' ? item.label.trim().slice(0, 60) : '';
    if (!label) continue;
    const explicitId = typeof item.id === 'string' ? item.id.trim().slice(0, 80) : '';
    const id = explicitId || `cast_${index + 1}`;
    if (seen.has(id)) continue;
    seen.add(id);
    const prompt = typeof item.prompt === 'string' ? item.prompt.trim().slice(0, 2000) : '';
    const negativePrompt = typeof item.negativePrompt === 'string' ? item.negativePrompt.trim().slice(0, 1000) : '';
    const characterChainId = typeof item.characterChainId === 'string' ? item.characterChainId.trim() : '';
    const reference = normalizeCastMemberReference(item.reference);
    castMembers.push({
      id,
      label,
      prompt,
      ...(negativePrompt ? { negativePrompt } : {}),
      ...(characterChainId ? { characterChainId } : {}),
      ...(reference ? { reference } : {}),
    });
  }
  return castMembers;
};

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

/** 各纸张画幅的原稿版式默认值（阅读方向、气泡文字方向、边距、格距与默认框线）。 */
export interface ComicPaperLayoutDefaults {
  readingDirection: ComicBookSpec['readingDirection'];
  defaultBubbleWritingMode: ComicBookSpec['defaultBubbleWritingMode'];
  marginX: number;
  marginY: number;
  marginLinked: boolean;
  gutterX: number;
  gutterY: number;
  gutterLinked: boolean;
  borderWidth: number;
  borderColor: string;
}

const PAPER_PRESET_LAYOUT_DEFAULTS: Record<string, ComicPaperLayoutDefaults> = {
  'manga-portrait': {
    readingDirection: 'rtl',
    defaultBubbleWritingMode: 'vertical',
    marginX: 0.04,
    marginY: 0.04,
    marginLinked: true,
    gutterX: 14,
    gutterY: 14,
    gutterLinked: true,
    borderWidth: 3,
    borderColor: '#111827',
  },
  'manga-spread': {
    readingDirection: 'rtl',
    defaultBubbleWritingMode: 'vertical',
    marginX: 0.035,
    marginY: 0.035,
    marginLinked: true,
    gutterX: 14,
    gutterY: 14,
    gutterLinked: true,
    borderWidth: 3,
    borderColor: '#111827',
  },
  // 竖条漫在几何预设中为 webtoon-strip；兼容历史/外部传入的 webtoon-vertical 别名。
  'webtoon-strip': {
    readingDirection: 'ltr',
    defaultBubbleWritingMode: 'horizontal',
    marginX: 0.03,
    marginY: 0.03,
    marginLinked: true,
    gutterX: 12,
    gutterY: 22,
    gutterLinked: false,
    borderWidth: 2,
    borderColor: '#111827',
  },
  'webtoon-vertical': {
    readingDirection: 'ltr',
    defaultBubbleWritingMode: 'horizontal',
    marginX: 0.03,
    marginY: 0.03,
    marginLinked: true,
    gutterX: 12,
    gutterY: 22,
    gutterLinked: false,
    borderWidth: 2,
    borderColor: '#111827',
  },
  'square-page': {
    readingDirection: 'ltr',
    defaultBubbleWritingMode: 'horizontal',
    marginX: 0.04,
    marginY: 0.04,
    marginLinked: true,
    gutterX: 14,
    gutterY: 14,
    gutterLinked: true,
    borderWidth: 3,
    borderColor: '#111827',
  },
  // 历史 ID 兼容（方形画幅正确 ID 为 square-page）。
  'square-1024': {
    readingDirection: 'ltr',
    defaultBubbleWritingMode: 'horizontal',
    marginX: 0.04,
    marginY: 0.04,
    marginLinked: true,
    gutterX: 14,
    gutterY: 14,
    gutterLinked: true,
    borderWidth: 3,
    borderColor: '#111827',
  },
};

export const getPaperPresetLayoutDefaults = (presetId: string): ComicPaperLayoutDefaults => {
  const preset = PAPER_PRESET_LAYOUT_DEFAULTS[presetId] || PAPER_PRESET_LAYOUT_DEFAULTS['manga-portrait'];
  return { ...preset };
};

/** 按纸张画幅预设推导联动的阅读方向与默认文字方向（日漫右→左+竖排，条漫/方形左→右+横排）。 */
export const getPaperPresetWritingDefaults = (
  paperPresetId: string,
): { readingDirection: ComicBookSpec['readingDirection']; defaultBubbleWritingMode: ComicBookSpec['defaultBubbleWritingMode'] } => {
  const { readingDirection, defaultBubbleWritingMode } = getPaperPresetLayoutDefaults(paperPresetId);
  return { readingDirection, defaultBubbleWritingMode };
};

/** 构建新建作品时的默认原稿规格（版式按画幅匹配，兼容偏好中的气泡方式覆盖；不再强推色彩模式）。 */
export const buildDefaultComicBookSpec = (
  paperPresetId = 'manga-portrait',
  prefs?: Partial<ComicStudioPreferences> & {
    creationMode?: ComicBookSpec['creationMode'];
    dialogueMode?: ComicBookSpec['dialogueMode'];
    castMembers?: unknown;
  },
): ComicBookSpec => {
  const preset = COMIC_PAPER_PRESETS.find(p => p.id === paperPresetId) || COMIC_PAPER_PRESETS[0];
  const layout = getPaperPresetLayoutDefaults(preset.id);
  return {
    paperPresetId: preset.id,
    width: preset.width,
    height: preset.height,
    creationMode: 'manual',
    dialogueMode: normalizeComicDialogueMode(prefs?.dialogueMode),
    readingDirection: layout.readingDirection,
    marginX: layout.marginX,
    marginY: layout.marginY,
    marginLinked: layout.marginLinked,
    gutterX: layout.gutterX,
    gutterY: layout.gutterY,
    gutterLinked: layout.gutterLinked,
    borderWidth: layout.borderWidth,
    borderColor: layout.borderColor,
    backgroundColor: '#ffffff',
    defaultBubbleWritingMode: layout.defaultBubbleWritingMode,
    ...(prefs?.castMembers !== undefined ? { castMembers: normalizeComicBookCastMembers(prefs.castMembers) } : {}),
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
    const { castMembers: rawCastMembers, ...specRest } = book.spec;
    return {
      ...base,
      ...specRest,
      creationMode: normalizeComicCreationMode(book.spec.creationMode),
      dialogueMode: normalizeComicDialogueMode(book.spec.dialogueMode),
      ...(book.spec.colorMode ? { colorMode: book.spec.colorMode } : {}),
      ...(rawCastMembers !== undefined ? { castMembers: normalizeComicBookCastMembers(rawCastMembers) } : {}),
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
    creationMode: normalizeComicCreationMode(page.creationMode),
    dialogueMode: normalizeComicDialogueMode(page.dialogueMode),
    ...(page.colorMode ? { colorMode: page.colorMode } : {}),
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
  const normalizedSpec = options.spec
    ? (options.spec.castMembers !== undefined
        ? { ...options.spec, castMembers: normalizeComicBookCastMembers(options.spec.castMembers) }
        : options.spec)
    : undefined;
  return {
    id: safeId,
    title: title.trim() || DEFAULT_COMIC_BOOK_TITLE,
    description: (options.description || '').trim(),
    pages: initialPages,
    revision: 0,
    createdAt: now,
    updatedAt: now,
    ...(normalizedSpec ? { spec: normalizedSpec } : {}),
  };
};

/** 提取一部漫画作品全部页面所引用的生成历史 ID 与图片 URL（用于书架计数与引用核验）。 */
export const collectComicBookImageRefs = (book: ComicBook): { historyIds: string[]; urls: string[] } => {
  const historyIds = new Set<string>();
  const urls = new Set<string>();
  const collectImage = (image?: { historyId?: string; url?: string }) => {
    if (image?.historyId) historyIds.add(image.historyId);
    if (image?.url) urls.add(image.url);
  };
  for (const page of book.pages) {
    for (const panel of page.panels || []) {
      collectImage(panel.image);
    }
    collectImage(page.aiPage?.generatedPageImage);
    collectImage(page.aiPage?.originalGeneratedPageImage);
    collectImage(page.aiPage?.zoneImages?.['0']);
    collectImage(page.aiPage?.zoneImages?.['1']);
    for (const zid of page.aiPage?.generatedPageImage?.zoneHistoryIds || []) {
      if (zid) historyIds.add(zid);
    }
  }
  return {
    historyIds: Array.from(historyIds),
    urls: Array.from(urls),
  };
};
