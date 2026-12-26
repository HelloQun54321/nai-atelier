import {
  COMIC_BOOK_MAX_CHARS,
  comicBookKeyPrefix,
  comicBookStorageKey,
  summarizeComicBook,
  validateComicBook,
  type ComicBook,
} from '../../services/comic/comicBookshelf';
import { ensureHistoryRecycleSchema } from './historyRecycleSchema';
import { error, json, type RouteContext } from './types';

const parseExpectedRevision = (value: unknown): number | undefined => {
  if (value === undefined || value === null || value === '') return undefined;
  const num = Number(value);
  return Number.isSafeInteger(num) && num >= 0 ? num : undefined;
};

const COMIC_TEMPLATES_KEY_PREFIX = 'comic_templates_v1:';
const COMIC_TEMPLATES_MAX_BYTES = 512 * 1024;
const COMIC_TEMPLATES_MAX_TEMPLATES = 100;
const COMIC_TEMPLATES_MAX_PREF_IDS = 500;
const COMIC_TEMPLATES_MAX_ID_CHARS = 128;
const COMIC_TEMPLATES_MAX_LABEL_CHARS = 120;
const COMIC_TEMPLATES_MAX_PANEL_NAME_CHARS = 80;
const COMIC_TEMPLATES_MAX_DESCRIPTION_CHARS = 400;
const textEncoder = new TextEncoder();

const isPlainRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value);

const isFiniteNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

const positiveTimestamp = (value: unknown): number | null => {
  if (!isFiniteNumber(value) || value <= 0) return null;
  const floored = Math.floor(value);
  return floored > 0 ? floored : null;
};

type NormalizedComicTemplatePanel = {
  name: string;
  points: Array<{ x: number; y: number }>;
  rotation: number;
  zIndex: number;
  borderWidth: number;
  bleed?: boolean;
  inset?: boolean;
  borderless?: boolean;
  speedlines?: boolean;
  fillColor?: string;
  meta?: Record<string, unknown>;
};

type NormalizedComicTemplate = {
  id: string;
  label: string;
  createdAt: number;
  updatedAt: number;
  aiDescription?: string;
  meta?: Record<string, unknown>;
  panels: NormalizedComicTemplatePanel[];
};

const cleanComicTemplatePanel = (value: unknown, index: number): NormalizedComicTemplatePanel | null => {
  if (!isPlainRecord(value) || !Array.isArray(value.points) || value.points.length < 3) return null;
  const points: Array<{ x: number; y: number }> = [];
  for (const rawPoint of value.points) {
    if (
      !isPlainRecord(rawPoint)
      || !isFiniteNumber(rawPoint.x)
      || !isFiniteNumber(rawPoint.y)
      || rawPoint.x < 0
      || rawPoint.x > 1
      || rawPoint.y < 0
      || rawPoint.y > 1
    ) return null;
    points.push({ x: rawPoint.x, y: rawPoint.y });
  }

  const panel: NormalizedComicTemplatePanel = {
    name: typeof value.name === 'string' && value.name.trim()
      ? value.name.trim().slice(0, COMIC_TEMPLATES_MAX_PANEL_NAME_CHARS)
      : `第 ${index + 1} 格`,
    points,
    rotation: isFiniteNumber(value.rotation) ? value.rotation : 0,
    zIndex: isFiniteNumber(value.zIndex) ? value.zIndex : index + 1,
    borderWidth: isFiniteNumber(value.borderWidth) && value.borderWidth >= 0 ? value.borderWidth : 3,
  };
  if (value.bleed === true) panel.bleed = true;
  if (value.inset === true) panel.inset = true;
  if (value.borderless === true) panel.borderless = true;
  if (value.speedlines === true) panel.speedlines = true;
  if (typeof value.fillColor === 'string' && value.fillColor.trim()) {
    panel.fillColor = value.fillColor.trim().slice(0, 64);
  }
  if (isPlainRecord(value.meta)) panel.meta = value.meta;
  return panel;
};

const cleanComicTemplate = (value: unknown, now: number): NormalizedComicTemplate | null => {
  if (!isPlainRecord(value)) return null;
  if (typeof value.id !== 'string' || typeof value.label !== 'string') return null;
  const id = value.id.trim();
  const label = value.label.trim();
  if (!id || id.length > COMIC_TEMPLATES_MAX_ID_CHARS || !label) return null;
  if (!Array.isArray(value.panels) || value.panels.length === 0) return null;

  const panels: NormalizedComicTemplatePanel[] = [];
  for (let index = 0; index < value.panels.length; index++) {
    const panel = cleanComicTemplatePanel(value.panels[index], index);
    if (!panel) return null;
    panels.push(panel);
  }

  const createdAt = positiveTimestamp(value.createdAt) ?? now;
  const template: NormalizedComicTemplate = {
    id,
    label: label.slice(0, COMIC_TEMPLATES_MAX_LABEL_CHARS),
    createdAt,
    updatedAt: positiveTimestamp(value.updatedAt) ?? createdAt,
    panels,
  };
  if (typeof value.aiDescription === 'string' && value.aiDescription.trim()) {
    template.aiDescription = value.aiDescription.trim().slice(0, COMIC_TEMPLATES_MAX_DESCRIPTION_CHARS);
  }
  if (isPlainRecord(value.meta)) template.meta = value.meta;
  return template;
};

const cleanComicTemplatePrefIds = (value: unknown): string[] | null => {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) return null;
  const seen = new Set<string>();
  const ids: string[] = [];
  for (const rawId of value) {
    if (typeof rawId !== 'string') continue;
    const id = rawId.trim();
    if (!id || id.length > COMIC_TEMPLATES_MAX_ID_CHARS || seen.has(id)) continue;
    seen.add(id);
    ids.push(id);
    if (ids.length >= COMIC_TEMPLATES_MAX_PREF_IDS) break;
  }
  return ids;
};

/**
 * 漫画模板库（自定义模板 + 置顶/隐藏偏好）D1 持久化路由。
 * 单键存入 settings 表（comic_templates_v1:<userId>），零新表、零迁移。
 */
async function handleComicTemplateLibraryRoute({
  method,
  request,
  db,
  currentUser,
}: Pick<RouteContext, 'method' | 'request' | 'db' | 'currentUser'>): Promise<Response> {
  if (!currentUser || typeof currentUser.id !== 'string' || !currentUser.id) {
    return error('未登录无法访问漫画模板库', 401);
  }
  if (currentUser.role === 'guest') return error('访客无法访问漫画模板库', 403);
  const key = COMIC_TEMPLATES_KEY_PREFIX + currentUser.id;

  if (method === 'GET') {
    const row = await db.prepare('SELECT value FROM settings WHERE key = ?').bind(key).first<{ value: string }>();
    if (!row) return json({ library: null });
    try {
      const library: unknown = JSON.parse(row.value);
      return json({ library: isPlainRecord(library) ? library : null });
    } catch {
      return json({ library: null });
    }
  }

  if (method !== 'PUT') return error('Method not allowed', 405);

  const raw = await request.text();
  if (textEncoder.encode(raw).byteLength > COMIC_TEMPLATES_MAX_BYTES) {
    return error('漫画模板库资料过大', 413);
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return error('漫画模板库资料无效', 400);
  }
  if (!isPlainRecord(parsed)) return error('漫画模板库资料无效', 400);

  let source: Record<string, unknown> = parsed;
  if ('library' in parsed) {
    if (!isPlainRecord(parsed.library)) return error('漫画模板库资料无效', 400);
    source = parsed.library;
  }

  let rawTemplates: unknown[] = [];
  if (source.customTemplates !== undefined && source.customTemplates !== null) {
    if (!Array.isArray(source.customTemplates)) return error('漫画模板列表无效', 400);
    rawTemplates = source.customTemplates.slice(0, COMIC_TEMPLATES_MAX_TEMPLATES);
  }

  const now = Date.now();
  const customTemplates: NormalizedComicTemplate[] = [];
  for (const rawTemplate of rawTemplates) {
    const template = cleanComicTemplate(rawTemplate, now);
    if (!template) return error('漫画模板资料无效', 400);
    customTemplates.push(template);
  }

  let rawPrefs: Record<string, unknown> = {};
  if (source.prefs !== undefined && source.prefs !== null) {
    if (!isPlainRecord(source.prefs)) return error('漫画模板偏好无效', 400);
    rawPrefs = source.prefs;
  }
  const pinnedIds = cleanComicTemplatePrefIds(rawPrefs.pinnedIds);
  const hiddenIds = cleanComicTemplatePrefIds(rawPrefs.hiddenIds);
  if (!pinnedIds || !hiddenIds) return error('漫画模板偏好无效', 400);

  const library = {
    version: 1,
    updatedAt: positiveTimestamp(source.updatedAt) ?? now,
    customTemplates,
    prefs: {
      pinnedIds,
      hiddenIds,
      updatedAt: positiveTimestamp(rawPrefs.updatedAt) ?? 0,
    },
  };

  const serialized = JSON.stringify(library);
  if (textEncoder.encode(serialized).byteLength > COMIC_TEMPLATES_MAX_BYTES) {
    return error('漫画模板库资料过大', 413);
  }

  await db
    .prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)')
    .bind(key, serialized)
    .run();
  return json({ ok: true, library });
}

/**
 * 漫画两级书架（作品/话 → 页序列表）D1 持久化路由。
 * 复用私人 settings 表（键前缀 comic_book_v1:<userId>:<bookId>），零破坏性表结构迁移，
 * 并自动受历史回收站引用保护（historyRecycleRoutes 的 comic 引用检查与 SQL 触发器）。
 */
export async function handleComicBookshelfRoute({
  path,
  method,
  request,
  url,
  db,
  env,
  currentUser,
}: RouteContext): Promise<Response | null> {
  if (path === '/api/comic-templates') {
    return handleComicTemplateLibraryRoute({ method, request, db, currentUser });
  }

  const isCollection = path === '/api/comic-books';
  const itemMatch = path.match(/^\/api\/comic-books\/([^/]+)$/);
  if (!isCollection && !itemMatch) return null;
  if (currentUser.role === 'guest') return error('访客无法访问漫画书架', 403);

  const prefix = comicBookKeyPrefix(currentUser.id);

  if (isCollection) {
    if (method === 'GET') {
      const rows = await db
        .prepare('SELECT value FROM settings WHERE key >= ? AND key < ?')
        .bind(prefix, prefix + '\uffff')
        .all<{ value: string }>();
      const books: ComicBook[] = [];
      for (const row of rows.results || []) {
        try {
          const parsed: unknown = JSON.parse(row.value);
          validateComicBook(parsed);
          books.push(parsed);
        } catch {
          // 跳过单条损坏记录，避免阻塞其余作品加载
        }
      }
      books.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
      const wantSummary = url.searchParams.get('summary') === '1' || url.searchParams.get('summary') === 'true';
      return json({ books: wantSummary ? books.map(summarizeComicBook) : books });
    }
    if (method !== 'POST') return error('Method not allowed', 405);

    const raw = await request.text();
    if (raw.length > COMIC_BOOK_MAX_CHARS) {
      return error('单部漫画作品资料过大，请拆分新话保存', 413);
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return error('漫画作品资料无效', 400);
    }
    const envelope = isPlainRecord(parsed) ? parsed : null;
    const candidateRaw = envelope && envelope.book && typeof envelope.book === 'object' ? envelope.book : parsed;
    if (!isPlainRecord(candidateRaw)) return error('漫画作品资料无效', 400);

    const now = Date.now();
    const candidate: Record<string, unknown> = { ...candidateRaw };
    if (typeof candidate.id !== 'string' || !candidate.id.trim()) {
      candidate.id = `book_${now}_${Math.random().toString(36).slice(2, 8)}`;
    }
    if (candidate.revision === undefined || candidate.revision === null) candidate.revision = 0;
    if (typeof candidate.createdAt !== 'number' || !Number.isFinite(candidate.createdAt)) candidate.createdAt = now;
    if (typeof candidate.updatedAt !== 'number' || !Number.isFinite(candidate.updatedAt)) candidate.updatedAt = now;

    let incoming: ComicBook;
    try {
      validateComicBook(candidate);
      incoming = candidate;
    } catch (cause) {
      return error(cause instanceof Error ? cause.message : '漫画作品资料无效', 400);
    }

    const key = comicBookStorageKey(currentUser.id, incoming.id);
    const existingRow = await db.prepare('SELECT key FROM settings WHERE key = ?').bind(key).first<{ key: string }>();
    if (existingRow) {
      return json({ error: 'Comic book already exists', code: 'book_already_exists' }, 409);
    }

    const {
      expectedRevision: _ignoredExpectedRevision,
      forceOverwrite: _ignoredForceOverwrite,
      ...bookFields
    } = incoming as ComicBook & { expectedRevision?: unknown; forceOverwrite?: unknown };

    const saved: ComicBook = {
      ...bookFields,
      id: incoming.id,
      title: incoming.title.trim(),
      description: (incoming.description || '').trim(),
      pages: incoming.pages,
      revision: (incoming.revision ?? 0) + 1,
      createdAt: incoming.createdAt ?? now,
      updatedAt: now,
    };

    try {
      await ensureHistoryRecycleSchema(db);
      await db
        .prepare('INSERT INTO settings (key, value) VALUES (?, ?)')
        .bind(key, JSON.stringify(saved))
        .run();
    } catch (cause) {
      const msg = cause instanceof Error ? cause.message : String(cause);
      if (msg.includes('history_reference_target_recycled')) {
        return json({
          error: '该漫画页引用了已移入回收站的历史原图，请先从回收站恢复该图后再保存',
          code: 'history_reference_target_recycled',
        }, 409);
      }
      if (/UNIQUE constraint failed/i.test(msg)) {
        return json({ error: 'Comic book already exists', code: 'book_already_exists' }, 409);
      }
      throw cause;
    }

    return json({ book: saved }, 201);
  }

  const bookId = decodeURIComponent(itemMatch![1]);
  if (!/^[a-zA-Z0-9_-]{1,100}$/.test(bookId)) {
    return error('漫画作品 ID 无效', 400);
  }
  const key = comicBookStorageKey(currentUser.id, bookId);

  if (method === 'GET') {
    const row = await db.prepare('SELECT value FROM settings WHERE key = ?').bind(key).first<{ value: string }>();
    if (!row) return error('漫画作品不存在', 404);
    try {
      const parsed: unknown = JSON.parse(row.value);
      validateComicBook(parsed);
      return json({ book: parsed });
    } catch {
      return error('漫画作品资料读取失败', 500);
    }
  }

  if (method === 'DELETE') {
    const row = await db.prepare('SELECT key FROM settings WHERE key = ?').bind(key).first<{ key: string }>();
    if (!row) return error('漫画作品不存在', 404);
    await db.prepare('DELETE FROM settings WHERE key = ?').bind(key).run();
    return json({ deleted: bookId });
  }

  if (method !== 'PUT') return error('Method not allowed', 405);

  const raw = await request.text();
  if (raw.length > COMIC_BOOK_MAX_CHARS) {
    return error('单部漫画作品资料过大，请拆分新话保存', 413);
  }

  let incoming: ComicBook;
  let expectedRevision = parseExpectedRevision(request.headers.get('X-Expected-Revision'));
  let forceOverwrite = false;

  try {
    const parsed: unknown = JSON.parse(raw);
    const envelope = parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? parsed as Record<string, unknown>
      : null;
    const candidate = envelope && envelope.book && typeof envelope.book === 'object'
      ? envelope.book
      : parsed;

    if (envelope) {
      const bodyExpected = parseExpectedRevision(envelope.expectedRevision);
      if (bodyExpected !== undefined) expectedRevision = bodyExpected;
      if (envelope.forceOverwrite === true) forceOverwrite = true;
    }

    validateComicBook(candidate);
    if (candidate.id !== bookId) {
      throw new Error('作品 ID 与请求路径不一致');
    }
    incoming = candidate;
  } catch (cause) {
    return error(cause instanceof Error ? cause.message : '漫画作品资料无效', 400);
  }

  await ensureHistoryRecycleSchema(db);
  const existingRow = await db.prepare('SELECT value FROM settings WHERE key = ?').bind(key).first<{ value: string }>();
  let previous: ComicBook | undefined;
  if (existingRow) {
    try {
      const parsed: unknown = JSON.parse(existingRow.value);
      validateComicBook(parsed);
      previous = parsed;
    } catch {
      previous = undefined;
    }
  }

  // 乐观版本锁：避免多标签页/多窗口静默覆盖他人已保存的版本
  if (
    previous
    && !forceOverwrite
    && typeof expectedRevision === 'number'
    && previous.revision !== expectedRevision
  ) {
    return json({
      error: '该作品已在其他标签页或窗口更新，请同步最新内容或确认覆盖保存',
      code: 'revision_conflict',
      currentRevision: previous.revision,
      latestBook: previous,
    }, 409);
  }

  const now = Date.now();
  // 保留未知扩展字段（如 meta），同时剔除可能直接挂在顶层的并发控制字段
  const {
    expectedRevision: _ignoredExpectedRevision,
    forceOverwrite: _ignoredForceOverwrite,
    ...bookFields
  } = incoming as ComicBook & { expectedRevision?: unknown; forceOverwrite?: unknown };

  const saved: ComicBook = {
    ...bookFields,
    id: bookId,
    title: incoming.title.trim(),
    description: (incoming.description || '').trim(),
    pages: incoming.pages,
    revision: (previous?.revision ?? incoming.revision ?? 0) + 1,
    createdAt: previous?.createdAt ?? incoming.createdAt ?? now,
    updatedAt: now,
  };

  try {
    await db
      .prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
      .bind(key, JSON.stringify(saved))
      .run();
  } catch (cause) {
    const msg = cause instanceof Error ? cause.message : String(cause);
    if (msg.includes('history_reference_target_recycled')) {
      return json({
        error: '该漫画页引用了已移入回收站的历史原图，请先从回收站恢复该图后再保存',
        code: 'history_reference_target_recycled',
      }, 409);
    }
    throw cause;
  }

  return json({ book: saved });
}
