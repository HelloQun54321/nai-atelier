import type {
  ComicExportFormat,
  ComicNewPageLayout,
  ComicPageDraft,
  ComicReadingDirection,
  ComicStudioPreferences,
} from './comicTypes';

export const COMIC_PREFERENCES_STORAGE_KEY = 'nai_comic_studio_prefs_v1';

export const DEFAULT_COMIC_MARGIN = 0.04;
export const DEFAULT_COMIC_GUTTER = 14;

export const DEFAULT_COMIC_PREFERENCES: ComicStudioPreferences = {
  defaultMarginX: DEFAULT_COMIC_MARGIN,
  defaultMarginY: DEFAULT_COMIC_MARGIN,
  marginLinked: true,
  defaultGutterX: DEFAULT_COMIC_GUTTER,
  defaultGutterY: DEFAULT_COMIC_GUTTER,
  gutterLinked: true,
  readingDirection: 'rtl',
  defaultBorderWidth: 2,
  defaultBorderColor: '#111827',
  defaultBackgroundColor: '#ffffff',
  newPagePaperMode: 'current',
  newPageLayout: 'classic-4-121',
  constrainToMargins: true,
  showMarginGuides: true,
  linkedGutterResize: true,
  autoAvoidPanels: true,
  allowFreeVertexEdit: false,
  defaultBubbleWritingMode: 'vertical',
  exportScale: 1,
  exportFormat: 'png',
};

const clampMargin = (value: unknown, fallback = DEFAULT_COMIC_MARGIN): number => {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.round(Math.max(0, Math.min(0.2, n)) * 10000) / 10000;
};

const clampGutter = (value: unknown, fallback = DEFAULT_COMIC_GUTTER): number => {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.round(Math.max(0, Math.min(64, n)));
};

const clampBorderWidth = (value: unknown, fallback = DEFAULT_COMIC_PREFERENCES.defaultBorderWidth): number => {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.round(Math.max(0, Math.min(10, n)) * 2) / 2;
};

const isColorString = (value: unknown): value is string =>
  typeof value === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(value.trim());

export const normalizeComicPreferences = (raw: unknown): ComicStudioPreferences => {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ...DEFAULT_COMIC_PREFERENCES };
  }
  const src = raw as Partial<Record<keyof ComicStudioPreferences, unknown>>;
  const marginLinked = src.marginLinked !== false;
  const defaultMarginX = clampMargin(src.defaultMarginX, DEFAULT_COMIC_PREFERENCES.defaultMarginX);
  const defaultMarginY = marginLinked
    ? defaultMarginX
    : clampMargin(src.defaultMarginY, defaultMarginX);

  const gutterLinked = src.gutterLinked !== false;
  const defaultGutterX = clampGutter(src.defaultGutterX, DEFAULT_COMIC_PREFERENCES.defaultGutterX);
  const defaultGutterY = gutterLinked
    ? defaultGutterX
    : clampGutter(src.defaultGutterY, defaultGutterX);

  const readingDirection: ComicReadingDirection = src.readingDirection === 'ltr' ? 'ltr' : 'rtl';
  const newPageLayout: ComicNewPageLayout = (
    src.newPageLayout === 'single-frame' || src.newPageLayout === 'blank'
  ) ? src.newPageLayout : 'classic-4-121';
  const exportFormat: ComicExportFormat = src.exportFormat === 'webp' ? 'webp' : 'png';
  const exportScale: 1 | 2 = Number(src.exportScale) === 2 ? 2 : 1;

  return {
    defaultMarginX,
    defaultMarginY,
    marginLinked,
    defaultGutterX,
    defaultGutterY,
    gutterLinked,
    readingDirection,
    defaultBorderWidth: clampBorderWidth(src.defaultBorderWidth, DEFAULT_COMIC_PREFERENCES.defaultBorderWidth),
    defaultBorderColor: isColorString(src.defaultBorderColor) ? src.defaultBorderColor.trim() : DEFAULT_COMIC_PREFERENCES.defaultBorderColor,
    defaultBackgroundColor: isColorString(src.defaultBackgroundColor) ? src.defaultBackgroundColor.trim() : DEFAULT_COMIC_PREFERENCES.defaultBackgroundColor,
    newPagePaperMode: typeof src.newPagePaperMode === 'string' && src.newPagePaperMode.trim()
      ? src.newPagePaperMode.trim()
      : 'current',
    newPageLayout,
    constrainToMargins: src.constrainToMargins !== false,
    showMarginGuides: src.showMarginGuides !== false,
    linkedGutterResize: src.linkedGutterResize !== false,
    autoAvoidPanels: src.autoAvoidPanels !== false,
    allowFreeVertexEdit: src.allowFreeVertexEdit === true,
    defaultBubbleWritingMode: src.defaultBubbleWritingMode === 'horizontal' ? 'horizontal' : 'vertical',
    exportScale,
    exportFormat,
  };
};

export const loadComicPreferences = (): ComicStudioPreferences => {
  try {
    if (typeof localStorage === 'undefined') return { ...DEFAULT_COMIC_PREFERENCES };
    const text = localStorage.getItem(COMIC_PREFERENCES_STORAGE_KEY);
    if (!text) return { ...DEFAULT_COMIC_PREFERENCES };
    return normalizeComicPreferences(JSON.parse(text));
  } catch {
    return { ...DEFAULT_COMIC_PREFERENCES };
  }
};

export const saveComicPreferences = (prefs: ComicStudioPreferences): boolean => {
  try {
    if (typeof localStorage === 'undefined') return false;
    localStorage.setItem(COMIC_PREFERENCES_STORAGE_KEY, JSON.stringify(normalizeComicPreferences(prefs)));
    return true;
  } catch {
    return false;
  }
};

export interface ResolvedDraftMargins {
  marginX: number;
  marginY: number;
  bounds: { minX: number; minY: number; maxX: number; maxY: number };
}

export const resolveDraftMargins = (
  draft: Pick<ComicPageDraft, 'marginX' | 'marginY'>,
  prefs?: Pick<ComicStudioPreferences, 'defaultMarginX' | 'defaultMarginY'>,
): ResolvedDraftMargins => {
  const mx = draft.marginX !== undefined
    ? clampMargin(draft.marginX, DEFAULT_COMIC_MARGIN)
    : clampMargin(prefs?.defaultMarginX, DEFAULT_COMIC_MARGIN);
  const my = draft.marginY !== undefined
    ? clampMargin(draft.marginY, mx)
    : clampMargin(prefs?.defaultMarginY, mx);
  return {
    marginX: mx,
    marginY: my,
    bounds: {
      minX: mx,
      minY: my,
      maxX: Math.round((1 - mx) * 10000) / 10000,
      maxY: Math.round((1 - my) * 10000) / 10000,
    },
  };
};

export const resolveDraftGutters = (
  draft: Pick<ComicPageDraft, 'gutterPx' | 'gutterX' | 'gutterY'>,
): { gutterX: number; gutterY: number } => {
  const base = clampGutter(draft.gutterPx, DEFAULT_COMIC_GUTTER);
  return {
    gutterX: draft.gutterX !== undefined ? clampGutter(draft.gutterX, base) : base,
    gutterY: draft.gutterY !== undefined ? clampGutter(draft.gutterY, base) : base,
  };
};

export const resolveReadingDirection = (
  draft: Pick<ComicPageDraft, 'readingDirection'>,
  prefs?: Pick<ComicStudioPreferences, 'readingDirection'>,
): ComicReadingDirection => {
  if (draft.readingDirection === 'ltr' || draft.readingDirection === 'rtl') {
    return draft.readingDirection;
  }
  return prefs?.readingDirection === 'ltr' ? 'ltr' : 'rtl';
};
