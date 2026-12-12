import { HISTORY_ALL, ensureHistoryRecycleSchema, claimHistoryWrite } from './historyRecycleSchema';
import { handleRecycleRoute, moveHistoryRows } from './historyRecycleRoutes';
import { ARTIST_DICTIONARY_UNAVAILABLE, ensureArtistHistoryIndex, recordArtistHistory, deactivateArtistHistory, readArtistHistorySnapshots, readArtistGenerationCounts, loadArtistUsageDictionary } from './artistUsageIndex';
import { ensureArtistChainUsage, readArtistChainCounts } from './artistChainUsage';
// Local generation history (D1 + R2), inspiration boards/library, and the
// lightweight agent overview endpoints.
// Moved verbatim from worker/index.ts during the domain split; behavior unchanged.
import { json, error, addColumnIfMissing, clampInt, parseStoredJson, MAX_MANAGED_IMAGE_BYTES, type D1Database, type D1Result, type Env, type RouteContext } from './types';
import { parseImageData, parseUploadedImage, exactArrayBuffer, ensureVibeSchema, ensureCharacterReferenceSchema } from './vibeRoutes';
import { deleteR2File, deleteR2Files, processImageUpload } from './settingsRoutes';
import { normalizeChainTags } from '../../services/chainTags';
import { shuffleHistoryIds } from '../../services/historyBrowse';
import { applyCollectionBoardUpdates, getCollectionBoardIds, normalizeCollectionTagNames } from '../../services/inspirationUtils';
import type { Inspiration } from '../../types';
import { collectionBoardTreeKey, projectCollectionBoardTree, readCollectionBoardTree, removeCollectionBoardTreeNode, type CollectionBoardTree } from '../../services/collectionBoardTree';
import { readPromptLibraryTagNames } from '../../services/promptLibraryTags';
import { archiveArtistSampleHistory } from './artistSampleRoutes';
import { archivePromptLibraryCoverHistory } from './promptLibraryCoverRoutes';
import {
  deletePromptLibraryLinksByHistory, ensurePromptLibraryLinkSchema, promptLibraryHistoryText, promptLibraryLinkHint,
  syncPromptLibraryCover, writePromptLibraryLinks, type PromptLibraryLinkHint,
} from './promptLibraryLinkRoutes';
import { readNaiKeyUsage } from './naiUsageStats';
import { readCreationFootprintAssets } from './creationFootprintAssets';

// 同一数据库的并发入口共用初始化，失败后允许下一次请求重试。
const inspirationSchemas = new WeakMap<D1Database, Promise<void>>();

interface HistoryBrowseMetaCacheEntry {
  models: string[];
  sources: Array<{ id: string; name: string }>;
  expiresAt: number;
}
const HISTORY_BROWSE_META_TTL_MS = 30_000;
const historyBrowseMetaCache = new WeakMap<D1Database, Map<string, HistoryBrowseMetaCacheEntry>>();

/** 历史表发生增删改、归并或回收站移入恢复后立即失效浏览筛选项缓存。 */
export function invalidateHistoryBrowseMeta(db: D1Database, userId?: string) {
  const byUser = historyBrowseMetaCache.get(db);
  if (!byUser) return;
  if (userId) byUser.delete(userId);
  else byUser.clear();
}

function readCachedHistoryBrowseMeta(db: D1Database, userId: string): HistoryBrowseMetaCacheEntry | null {
  const entry = historyBrowseMetaCache.get(db)?.get(userId);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    historyBrowseMetaCache.get(db)?.delete(userId);
    return null;
  }
  return entry;
}

function writeCachedHistoryBrowseMeta(db: D1Database, userId: string, models: string[], sources: Array<{ id: string; name: string }>) {
  let byUser = historyBrowseMetaCache.get(db);
  if (!byUser) {
    byUser = new Map();
    historyBrowseMetaCache.set(db, byUser);
  }
  byUser.set(userId, { models, sources, expiresAt: Date.now() + HISTORY_BROWSE_META_TTL_MS });
}
function ensureInspirationSchema(db: D1Database): Promise<void> {
  const existing = inspirationSchemas.get(db);
  if (existing) return existing;
  const pending = initializeInspirationSchema(db).catch(cause => {
    inspirationSchemas.delete(db);
    throw cause;
  });
  inspirationSchemas.set(db, pending);
  return pending;
}

async function initializeInspirationSchema(db: D1Database) {
  await db.prepare(`CREATE TABLE IF NOT EXISTS inspiration_boards (
    id TEXT PRIMARY KEY, user_id TEXT NOT NULL, name TEXT NOT NULL,
    color TEXT DEFAULT '#6366f1', sort_order INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
  )`).run();
  const columns = new Set((await db.prepare('PRAGMA table_info(inspirations)').all<{ name: string }>()).results.map(column => column.name));
  for (const statement of [
    "ALTER TABLE inspirations ADD COLUMN board_id TEXT",
    "ALTER TABLE inspirations ADD COLUMN notes TEXT DEFAULT ''",
    "ALTER TABLE inspirations ADD COLUMN tags TEXT DEFAULT '[]'",
    "ALTER TABLE inspirations ADD COLUMN source_type TEXT",
    "ALTER TABLE inspirations ADD COLUMN source_id TEXT",
    "ALTER TABLE inspirations ADD COLUMN source_url TEXT",
    "ALTER TABLE inspirations ADD COLUMN rating INTEGER NOT NULL DEFAULT 0",
    "ALTER TABLE inspirations ADD COLUMN is_pinned INTEGER NOT NULL DEFAULT 0",
    "ALTER TABLE inspirations ADD COLUMN archived INTEGER NOT NULL DEFAULT 0",
    "ALTER TABLE inspirations ADD COLUMN last_used_at INTEGER",
    "ALTER TABLE inspirations ADD COLUMN use_count INTEGER NOT NULL DEFAULT 0",
    "ALTER TABLE inspirations ADD COLUMN parent_id TEXT",
    "ALTER TABLE inspirations ADD COLUMN analysis TEXT DEFAULT '{}'",
    "ALTER TABLE inspirations ADD COLUMN image_key TEXT",
    "ALTER TABLE inspirations ADD COLUMN image_type TEXT",
    "ALTER TABLE inspirations ADD COLUMN updated_at INTEGER",
  ]) {
    if (!columns.has(statement.split(' ')[5])) await addColumnIfMissing(db, statement);
  }
  await db.prepare('CREATE INDEX IF NOT EXISTS idx_inspirations_board ON inspirations(user_id, board_id, archived, is_pinned, created_at DESC)').run();
  await db.prepare('CREATE INDEX IF NOT EXISTS idx_inspirations_source ON inspirations(user_id, source_type, source_id)').run();
  await db.prepare('CREATE INDEX IF NOT EXISTS idx_inspirations_image_key ON inspirations(image_key)').run();
  await db.prepare('CREATE INDEX IF NOT EXISTS idx_inspirations_image_url ON inspirations(image_url)').run();
  await db.prepare('CREATE INDEX IF NOT EXISTS idx_inspirations_source_url ON inspirations(source_url)').run();
  await db.prepare('CREATE INDEX IF NOT EXISTS idx_inspirations_source_type_id ON inspirations(source_type, source_id)').run();
  await db.prepare('CREATE INDEX IF NOT EXISTS idx_inspiration_boards_sort ON inspiration_boards(user_id, sort_order, created_at)').run();
}

const storedInspirationAnalysis = "CASE WHEN json_valid(analysis) THEN CASE WHEN json_type(analysis) = 'object' THEN analysis ELSE '{}' END ELSE '{}' END";
const storedCollectionBoardIds = `CASE WHEN json_type(${storedInspirationAnalysis}, '$.collectionBoardIds') = 'array'
  THEN json_extract(${storedInspirationAnalysis}, '$.collectionBoardIds')
  ELSE CASE WHEN board_id IS NULL OR board_id = '' THEN '[]' ELSE json_array(board_id) END END`;

/** 直接基于当前行增删归属，批量操作和迟到的来源编辑不会覆盖其他收藏夹。 */
function collectionBoardIdsStatement(updates: any) {
  let sql = storedCollectionBoardIds;
  const values: any[] = [];
  if (updates.boardIds !== undefined) { sql = '?'; values.push(JSON.stringify(updates.boardIds)); }
  else if (updates.boardId !== undefined) {
    sql = `CASE WHEN board_id IS ? THEN ${sql} ELSE ? END`;
    values.push(updates.boardId || null, JSON.stringify(updates.boardId ? [updates.boardId] : []));
  }
  sql = `(SELECT json_group_array(value) FROM (
    SELECT DISTINCT value FROM (SELECT value, type FROM json_each(${sql}) UNION ALL SELECT value, type FROM json_each(?))
    WHERE type = 'text' AND trim(value) <> '' AND value NOT IN (SELECT value FROM json_each(?))))`;
  values.push(JSON.stringify(updates.addBoardIds || []), JSON.stringify(updates.removeBoardIds || []));
  return { sql, values };
}

async function validateCollectionBoardUpdates(db: D1Database, userId: string, updates: any): Promise<string | null> {
  if (!updates || typeof updates !== 'object' || Array.isArray(updates)) return '收藏更新无效';
  const ids: string[] = [];
  for (const key of ['boardIds', 'addBoardIds', 'removeBoardIds']) {
    if (updates[key] === undefined) continue;
    if (!Array.isArray(updates[key]) || updates[key].length > 500 || updates[key].some((id: unknown) => typeof id !== 'string' || !id.trim() || id.length > 200)) return '收藏夹归属无效';
    ids.push(...updates[key]);
  }
  if (updates.boardId !== undefined && updates.boardId !== null && updates.boardId !== '') {
    if (typeof updates.boardId !== 'string' || !updates.boardId.trim() || updates.boardId.length > 200) return '收藏夹归属无效';
    ids.push(updates.boardId);
  }
  if (ids.length) {
    const boards = await db.prepare('SELECT id FROM inspiration_boards WHERE user_id = ?').bind(userId).all<{ id: string }>();
    const allowed = new Set(boards.results.map(board => board.id));
    if (ids.some(id => !allowed.has(id))) return '收藏夹不存在或无权访问';
  }
  return null;
}

/** 构建灵感字段更新的 SET 子句与绑定值；无任何可更新字段时返回 null。 */
function buildInspirationSetStatements(updates: any): { assignments: string[]; values: any[] } | null {
  const assignments: string[] = [];
  const values: any[] = [];
  const stringFields: Record<string, string> = {
    title: 'title', prompt: 'prompt', negativePrompt: 'negative_prompt', notes: 'notes',
    sourceType: 'source_type', sourceId: 'source_id', sourceUrl: 'source_url', parentId: 'parent_id',
  };
  for (const [key, column] of Object.entries(stringFields)) {
    if (updates[key] !== undefined) { assignments.push(`${column} = ?`); values.push(updates[key] || null); }
  }
  if (updates.tags !== undefined) { assignments.push('tags = ?'); values.push(JSON.stringify(Array.isArray(updates.tags) ? updates.tags.slice(0, 80) : [])); }
  if (updates.params !== undefined) { assignments.push('params = ?'); values.push(updates.params ? JSON.stringify(updates.params) : null); }
  const changesBoards = ['boardIds', 'boardId', 'addBoardIds', 'removeBoardIds'].some(key => updates[key] !== undefined);
  if (changesBoards || updates.analysis !== undefined) {
    const boards = collectionBoardIdsStatement(updates);
    if (changesBoards) { assignments.push(`board_id = json_extract(${boards.sql}, '$[0]')`); values.push(...boards.values); }
    const analysis = updates.analysis && typeof updates.analysis === 'object' && !Array.isArray(updates.analysis) ? updates.analysis : {};
    assignments.push(`analysis = json_set(${updates.analysis !== undefined ? '?' : storedInspirationAnalysis}, '$.collectionBoardIds', json(${boards.sql}))`);
    if (updates.analysis !== undefined) values.push(JSON.stringify(analysis));
    values.push(...boards.values);
  }
  if (updates.rating !== undefined) { assignments.push('rating = ?'); values.push(Math.max(0, Math.min(5, Math.floor(Number(updates.rating) || 0)))); }
  if (updates.isPinned !== undefined) { assignments.push('is_pinned = ?'); values.push(updates.isPinned ? 1 : 0); }
  if (updates.archived !== undefined) { assignments.push('archived = ?'); values.push(updates.archived ? 1 : 0); }
  if (!assignments.length) return null;
  return { assignments, values };
}

// 进程内标记：DDL 幂等但昂贵，同一实例只在首个请求跑一次，不再每个请求都重复整套语句。
const localHistorySchemasEnsured = new WeakSet<object>();
export async function ensureLocalHistorySchema(db: D1Database) {
  await ensureHistoryRecycleSchema(db);
  if (localHistorySchemasEnsured.has(db)) return;
  await db.prepare(`
    CREATE TABLE IF NOT EXISTS local_generation_history (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      image_key TEXT NOT NULL,
      image_type TEXT DEFAULT 'image/png',
      prompt TEXT DEFAULT '',
      negative_prompt TEXT DEFAULT '',
      params TEXT DEFAULT '{}',
      base_prompt TEXT DEFAULT '',
      subject_prompt TEXT DEFAULT '',
      modules TEXT DEFAULT '[]',
      structure_version INTEGER NOT NULL DEFAULT 0,
      source_chain_id TEXT,
      source_chain_name TEXT,
      source_chain_type TEXT,
      external_source TEXT,
      external_id TEXT,
      is_favorite INTEGER NOT NULL DEFAULT 0,
      favorite_at INTEGER,
      created_at INTEGER NOT NULL
    )
  `).run();
  for (const statement of [
    'ALTER TABLE local_generation_history ADD COLUMN external_source TEXT',
    'ALTER TABLE local_generation_history ADD COLUMN external_id TEXT',
    "ALTER TABLE local_generation_history ADD COLUMN base_prompt TEXT DEFAULT ''",
    "ALTER TABLE local_generation_history ADD COLUMN subject_prompt TEXT DEFAULT ''",
    "ALTER TABLE local_generation_history ADD COLUMN modules TEXT DEFAULT '[]'",
    'ALTER TABLE local_generation_history ADD COLUMN structure_version INTEGER NOT NULL DEFAULT 0',
    'ALTER TABLE local_generation_history ADD COLUMN is_favorite INTEGER NOT NULL DEFAULT 0',
    'ALTER TABLE local_generation_history ADD COLUMN favorite_at INTEGER',
  ]) {
    await addColumnIfMissing(db, statement);
  }
  await db.prepare(`CREATE INDEX IF NOT EXISTS idx_local_history_user_created
    ON local_generation_history(user_id, created_at DESC)`).run();
  await db.prepare(`CREATE INDEX IF NOT EXISTS idx_local_history_image_key
    ON local_generation_history(image_key)`).run();
  await db.prepare(`CREATE UNIQUE INDEX IF NOT EXISTS idx_local_history_external
    ON local_generation_history(user_id, external_source, external_id)`).run();
  await db.prepare(`CREATE INDEX IF NOT EXISTS idx_local_history_user_favorite_created
    ON local_generation_history(user_id, is_favorite, created_at DESC)`).run();
  await db.prepare(`CREATE TABLE IF NOT EXISTS local_usage_events (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    category TEXT NOT NULL,
    action TEXT NOT NULL,
    target TEXT,
    amount INTEGER NOT NULL DEFAULT 0,
    value REAL,
    meta TEXT DEFAULT '{}',
    created_at INTEGER NOT NULL
  )`).run();
  await db.prepare(`CREATE INDEX IF NOT EXISTS idx_local_usage_events_user_created
    ON local_usage_events(user_id, created_at DESC)`).run();
  await db.prepare(`CREATE INDEX IF NOT EXISTS idx_local_usage_events_category
    ON local_usage_events(user_id, category, action, created_at)`).run();
  // Rows written before structured history existed have migration defaults
  // (empty strings and []).  They must continue to import their full prompt.
  // Preserve any older row that demonstrably contains structured information.
  await db.prepare(`UPDATE local_generation_history
    SET structure_version = 1
    WHERE COALESCE(structure_version, 0) = 0
      AND (
        TRIM(COALESCE(base_prompt, '')) != ''
        OR TRIM(COALESCE(subject_prompt, '')) != ''
        OR TRIM(COALESCE(modules, '')) NOT IN ('', '[]', 'null')
      )`).run();
  localHistorySchemasEnsured.add(db);
}

export function localHistoryEnabled(env: Env) {
  return env.LOCAL_HISTORY_ENABLED === 'true';
}

export function localHistoryImageUrl(row: any) {
  return (row.external_source === 'st-chatu8' || row.external_source === 'st-baibai') && row.external_id
    ? `/api/integrations/${row.external_source}/history/${encodeURIComponent(row.external_id)}/image`
    : `/api/local-history/${encodeURIComponent(row.id)}/image`;
}

function localHistoryEditMaskKey(userId: string, historyId: string) {
  return `local-history/${userId}/${historyId}.edit-mask`;
}

function sanitizeLocalHistoryEdit(edit: any) {
  if (!edit || typeof edit !== 'object') return undefined;
  const { maskData, actualCost, ...rest } = edit;
  return {
    ...rest,
    ...(rest.estimatedCost === undefined && Number.isFinite(Number(actualCost)) ? { estimatedCost: Number(actualCost) } : {}),
    ...(rest.maskAvailable === undefined && typeof maskData === 'string' && maskData.length > 0 ? { maskAvailable: true } : {}),
  };
}

export function mapLocalHistoryRow(row: any) {
  const hasStructuredPrompt = Number(row.structure_version || 0) >= 1;
  const storedParams = parseStoredJson(row.params, {});
  const mappedParams = storedParams && typeof storedParams === 'object'
    ? (() => {
      const { _local_edit: _ignoredEdit, ...rest } = storedParams;
      return rest;
    })()
    : {};
  const rawDurationMs = Number(storedParams?._local_generation_duration_ms);
  const generationDurationMs = Number.isFinite(rawDurationMs) && rawDurationMs > 0 ? Math.round(rawDurationMs) : undefined;
  return {
    id: row.id,
    imageUrl: localHistoryImageUrl(row),
    isFavorite: Number(row.is_favorite || 0) === 1,
    favoriteAt: row.favorite_at ? Number(row.favorite_at) : undefined,
    prompt: row.prompt || '',
    negativePrompt: row.negative_prompt || '',
    params: mappedParams,
    edit: sanitizeLocalHistoryEdit(storedParams?._local_edit),
    ...(generationDurationMs !== undefined ? { generationDurationMs } : {}),
    ...(hasStructuredPrompt ? {
      basePrompt: row.base_prompt || '',
      subjectPrompt: row.subject_prompt || '',
      modules: parseStoredJson(row.modules, []),
    } : {}),
    sourceChainId: row.source_chain_id || undefined,
    sourceChainName: row.source_chain_name || undefined,
    sourceChainType: row.source_chain_type || undefined,
    externalSource: row.external_source || undefined,
    externalId: row.external_id || undefined,
    createdAt: Number(row.created_at || 0),
  };
}

function inspirationImageUrl(row: any) {
  return row.image_key ? `/api/inspirations/${encodeURIComponent(row.id)}/image` : row.image_url;
}

function mapInspirationRow(row: any) {
  const analysis = parseStoredJson(row.analysis, {});
  return {
    id: row.id,
    userId: row.user_id,
    username: row.username,
    title: row.title || '未命名灵感',
    imageUrl: inspirationImageUrl(row),
    prompt: row.prompt || '',
    negativePrompt: row.negative_prompt || '',
    params: parseStoredJson(row.params, undefined),
    boardId: row.board_id || undefined,
    boardIds: getCollectionBoardIds({ boardId: row.board_id, analysis }),
    notes: row.notes || '',
    tags: parseStoredJson(row.tags, []),
    sourceType: row.source_type || undefined,
    sourceId: row.source_id || undefined,
    sourceUrl: row.source_url || undefined,
    rating: Number(row.rating || 0),
    isPinned: Number(row.is_pinned || 0) === 1,
    archived: Number(row.archived || 0) === 1,
    lastUsedAt: row.last_used_at ? Number(row.last_used_at) : undefined,
    useCount: Number(row.use_count || 0),
    parentId: row.parent_id || undefined,
    analysis,
    createdAt: Number(row.created_at || 0),
    updatedAt: Number(row.updated_at || row.created_at || 0),
  };
}

function mapInspirationBoardRow(row: any) {
  return {
    id: row.id,
    userId: row.user_id,
    name: row.name,
    color: row.color || '#6366f1',
    sortOrder: Number(row.sort_order || 0),
    createdAt: Number(row.created_at || 0),
    updatedAt: Number(row.updated_at || 0),
  };
}

async function loadCollectionBoardTree(db: D1Database, userId: string) {
  const key = collectionBoardTreeKey(userId);
  // 单条查询同时读取目录和收藏夹，空库也保留 settings 哨兵，避免并发读取混合两个版本。
  const rows = await db.prepare(`SELECT b.*, tree.key AS tree_key, tree.value AS tree_value
    FROM (SELECT ? AS requested_key) request LEFT JOIN settings tree ON tree.key = request.requested_key
    LEFT JOIN inspiration_boards b ON b.user_id = ? ORDER BY b.sort_order ASC, b.created_at ASC`).bind(key, userId).all<any>();
  const boards = rows.results.filter(row => row.id !== null).map(mapInspirationBoardRow);
  const raw = rows.results[0]?.tree_key === null ? null : rows.results[0]?.tree_value;
  if (raw !== null && typeof raw !== 'string') throw Error('收藏夹目录数据无效');
  const tree = readCollectionBoardTree(raw, boards);
  return { key, raw, tree, boards: projectCollectionBoardTree(boards, tree) };
}

async function commitCollectionBoardTree(db: D1Database, snapshot: Awaited<ReturnType<typeof loadCollectionBoardTree>>, next: CollectionBoardTree, statements: Parameters<D1Database['batch']>[0]) {
  try {
    await db.batch([
      // CAS 不匹配必须使整个事务失败；仅 UPDATE 0 行会继续执行后面的作品和收藏夹更新。
      db.prepare(`SELECT CASE WHEN (SELECT COUNT(*) FROM settings WHERE key = ?) = ? AND
        (SELECT value FROM settings WHERE key = ?) IS ? THEN 1 ELSE json('collection-board-tree-conflict') END`)
        .bind(snapshot.key, snapshot.raw === null ? 0 : 1, snapshot.key, snapshot.raw),
      ...statements,
      db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value WHERE settings.value IS ?')
        .bind(snapshot.key, JSON.stringify(next), snapshot.raw),
    ]);
  } catch (cause) {
    const current = await db.prepare('SELECT value FROM settings WHERE key = ?').bind(snapshot.key).first<{ value: string }>();
    if ((current ? current.value : null) !== snapshot.raw) return error('收藏夹已在其他窗口更新，请按最新目录重试', 409);
    throw cause;
  }
  return null;
}

// Lightweight project summary for the local Agent. Keep image/base64
// fields out of the response and let SQLite perform all counts.
export async function handleAgentRoute(ctx: RouteContext): Promise<Response | null> {
  const { request, db, path, method } = ctx;

  if (path === '/api/agent/project-overview' && method === 'GET') {
      // 概览直接 COUNT vibe/角色参考等表：恢复自旧备份的库可能缺这些表，先确保 schema 存在
      await ensureInspirationSchema(db);
      await ensureVibeSchema(db);
      await ensureCharacterReferenceSchema(db);
      const [chains, inspirations, artists, vibes, groups, characterReferences, history] = await Promise.all([
          db.prepare(`SELECT COUNT(*) AS total, SUM(CASE WHEN type = 'character' THEN 1 ELSE 0 END) AS characters,
            SUM(CASE WHEN COALESCE(type, 'style') = 'style' THEN 1 ELSE 0 END) AS styles FROM chains`).first<any>(),
          db.prepare('SELECT COUNT(*) AS total FROM inspirations').first<any>(),
          db.prepare('SELECT COUNT(*) AS total FROM artists').first<any>(),
          db.prepare('SELECT COUNT(*) AS total FROM vibe_assets').first<any>(),
          db.prepare('SELECT COUNT(*) AS total FROM vibe_groups').first<any>(),
          db.prepare('SELECT COUNT(*) AS total FROM character_reference_assets WHERE archived = 0').first<any>(),
          db.prepare(`SELECT id, prompt, negative_prompt, params, source_chain_id, source_chain_name, source_chain_type, created_at FROM local_generation_history ORDER BY created_at DESC LIMIT 5`).all<any>(),
      ]);
      const characterCount = Number(chains?.characters || 0);
      return json({
          styleChains: Number(chains?.styles || 0),
          promptLibraryItems: Math.max(0, Number(chains?.total || 0) - characterCount - Number(chains?.styles || 0)),
          characterChains: characterCount,
          inspirations: Number(inspirations?.total || 0),
          artists: Number(artists?.total || 0),
          vibes: Number(vibes?.total || 0),
          vibeGroups: Number(groups?.total || 0),
          characterReferences: Number(characterReferences?.total || 0),
          recentHistory: (history.results || []).map((item: any) => ({
              id: item.id,
              prompt: item.prompt,
              negativePrompt: item.negative_prompt,
              params: parseStoredJson(item.params, {}),
              sourceChainId: item.source_chain_id,
              sourceChainName: item.source_chain_name,
              sourceChainType: item.source_chain_type,
              createdAt: item.created_at,
          })),
      });
  }

  if (path === '/api/agent/library' && method === 'GET') {
      await ensureInspirationSchema(db);
      const params = new URL(request.url).searchParams;
      const kind = params.get('kind') || 'all';
      if (!['all', 'chains', 'inspirations', 'artists'].includes(kind)) return error('资料类型无效', 400);
      const limit = clampInt(params.get('limit'), 30, 1, 100);
      const page = clampInt(params.get('page'), 0, 0, 100000);
      const pattern = '%' + (params.get('q') || '').slice(0, 300).replace(/[\\%_]/g, value => '\\' + value) + '%';
      const output: any = { page, limit, hasMore: {} };
      // 查询只返回摘要；长 Prompt、参数和分析在详情接口按需读取。
      if (kind === 'all' || kind === 'chains') {
          const rows = await db.prepare(`SELECT id, type, substr(name,1,160) AS name, substr(description,1,300) AS description, tags, updated_at FROM chains WHERE (name || ' ' || COALESCE(description,'') || ' ' || COALESCE(tags,'') || ' ' || COALESCE(base_prompt,'')) LIKE ? ESCAPE '\\' ORDER BY updated_at DESC, id LIMIT ? OFFSET ?`).bind(pattern, limit + 1, page * limit).all<any>();
          output.hasMore.chains = rows.results.length > limit;
          output.chains = rows.results.slice(0, limit).map((item: any) => ({ id: item.id, type: item.type, name: item.name, description: item.description, tags: normalizeChainTags(parseStoredJson(item.tags, [])).slice(0, 40), updatedAt: item.updated_at }));
      }
      if (kind === 'all' || kind === 'inspirations') {
          const rows = await db.prepare(`SELECT id, substr(title,1,160) AS title, substr(notes,1,300) AS notes, tags, rating, is_pinned, archived, updated_at FROM inspirations WHERE (title || ' ' || COALESCE(notes,'') || ' ' || COALESCE(tags,'') || ' ' || COALESCE(prompt,'')) LIKE ? ESCAPE '\\' ORDER BY is_pinned DESC, created_at DESC, id LIMIT ? OFFSET ?`).bind(pattern, limit + 1, page * limit).all<any>();
          output.hasMore.inspirations = rows.results.length > limit;
          output.inspirations = rows.results.slice(0, limit).map((item: any) => ({ id: item.id, title: item.title, notes: item.notes, tags: parseStoredJson(item.tags, []).slice(0, 40), rating: item.rating, isPinned: Boolean(item.is_pinned), archived: Boolean(item.archived), updatedAt: item.updated_at }));
      }
      if (kind === 'all' || kind === 'artists') {
          const rows = await db.prepare(`SELECT id, substr(name,1,160) AS name FROM artists WHERE name LIKE ? ESCAPE '\\' ORDER BY name ASC, id LIMIT ? OFFSET ?`).bind(pattern, limit + 1, page * limit).all<any>();
          output.hasMore.artists = rows.results.length > limit;
          output.artists = rows.results.slice(0, limit);
      }
      return json(output);
  }

  return null;
}

// /api/local-history/* and /api/inspiration-* /api/inspirations/* routes.
export async function handleHistoryRoute(ctx: RouteContext): Promise<Response | null> {
  const { request, env, url, path, method, db, currentUser } = ctx;

  if (path === '/api/artist-usage' && method === 'GET') {
    await ensureLocalHistorySchema(db);
    const known = await loadArtistUsageDictionary(env);
    if (known === null) return error(ARTIST_DICTIONARY_UNAVAILABLE, 503);
    await Promise.all([ensureArtistHistoryIndex(db, currentUser.id, env), ensureArtistChainUsage(db, known)]);
    const [generated, chainCounts, count] = await Promise.all([
      readArtistGenerationCounts(db, currentUser.id), readArtistChainCounts(db),
      db.prepare(`SELECT COUNT(*) AS total FROM ${HISTORY_ALL} WHERE user_id = ?`).bind(currentUser.id).first<{ total: number }>(),
    ]);
    const artists = new Map(generated.map(row => [row.name, { ...row, chains: chainCounts[row.name] || 0 }]));
    for (const [name, chains] of Object.entries(chainCounts)) if (!artists.has(name)) artists.set(name, { name, chains, images: 0, lastAt: 0 });
    return json({ artists: [...artists.values()], indexed: Number(count?.total || 0), total: Number(count?.total || 0), complete: true });
  }

  if (path === '/api/local-history/status' && method === 'GET') {
    const enabled = localHistoryEnabled(env) && Boolean(env.BUCKET);
    if (enabled) await ensureLocalHistorySchema(db);
    return json({ enabled });
  }

  if (path === '/api/local-usage/assets' && method === 'GET') {
    await ensureVibeSchema(db);
    return json(await readCreationFootprintAssets(db, currentUser.id));
  }

  if (path === '/api/local-usage/events' && method === 'POST') {
    await ensureLocalHistorySchema(db);
    const body = await request.json().catch(() => null) as any;
    const list = Array.isArray(body?.events) ? body.events : body && typeof body === 'object' ? [body] : [];
    if (!list.length || list.length > 50) return error('Invalid usage events', 400);
    const now = Date.now();
    const statements = [];
    for (const item of list) {
      const category = String(item?.category || '').trim().slice(0, 32);
      const action = String(item?.action || '').trim().slice(0, 32);
      if (!category || !action) return error('Invalid usage event category', 400);
      const amount = Math.max(0, Math.min(1_000_000, Math.trunc(Number(item?.amount) || 0)));
      const parsedValue = Number(item?.value);
      const value = category === 'nai' && !item.meta?.billingKnown ? null : Number.isFinite(parsedValue) ? Math.max(0, parsedValue) : null;
      const target = item?.target ? String(item.target).slice(0, 200) : null;
      if (category === 'nai' && (!/^[a-f0-9]{64}$/.test(target || '')
        || !['generation', 'encoding'].includes(action)
        || !Number.isSafeInteger(item.amount) || item.amount < 0 || item.amount > 1_000_000
        || (action === 'generation' ? item.amount < 1 : item.amount !== 0)
        || typeof item.meta?.model !== 'string' || !item.meta.model || item.meta.model.length > 160
        || typeof item.meta?.billingKnown !== 'boolean'
        || (item.meta.billingKnown && (!Number.isFinite(item.value) || item.value < 0
          || !Number.isSafeInteger(item.meta.opusImages) || item.meta.opusImages < 0 || item.meta.opusImages > amount)))) {
        return error('Invalid Key usage event', 400);
      }
      const meta = category === 'nai'
        ? JSON.stringify({ model: item.meta.model, billingKnown: item.meta.billingKnown, opusImages: item.meta.billingKnown ? item.meta.opusImages : null })
        : item?.meta && typeof item.meta === 'object' ? JSON.stringify(item.meta).slice(0, 2000) : '{}';
      statements.push(db.prepare(`INSERT INTO local_usage_events
        (id, user_id, category, action, target, amount, value, meta, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .bind(crypto.randomUUID(), currentUser.id, category, action, target, amount, value, meta, now));
    }
    for (const statement of statements) await statement.run();
    return json({ success: true, inserted: statements.length });
  }

  if (path === '/api/local-usage/stats' && method === 'GET') {
    await ensureLocalHistorySchema(db);
    const tzOffsetMinutes = Math.max(-840, Math.min(840, Math.trunc(Number(url.searchParams.get('tzOffset')) || 0)));
    const offsetSeconds = tzOffsetMinutes * 60;
    const rawDays = url.searchParams.get('days') || '30';
    const monthParam = url.searchParams.get('month') || '';
    const yearParam = url.searchParams.get('year') || '';
    const monthMatch = /^(\d{4})-(\d{2})$/.exec(monthParam);
    const yearMatch = /^(\d{4})$/.exec(yearParam);
    const isMonth = rawDays === 'month' && Boolean(monthMatch);
    const isYear = Boolean(yearMatch);
    const now = Math.trunc(Number(url.searchParams.get('to')) || Date.now());
    let from = 0;
    let to = now;
    if (isYear) {
      const year = Number(yearMatch![1]);
      from = Date.UTC(year, 0, 1) - offsetSeconds * 1000;
      to = Math.min(now, Date.UTC(year + 1, 0, 1) - offsetSeconds * 1000 - 1);
    } else if (isMonth) {
      const year = Number(monthMatch![1]);
      const month = Number(monthMatch![2]);
      if (month < 1 || month > 12) return error('Invalid usage month', 400);
      from = Date.UTC(year, month - 1, 1) - offsetSeconds * 1000;
      to = Math.min(now, Date.UTC(year, month, 1) - offsetSeconds * 1000 - 1);
    } else {
      const days = rawDays === 'all' ? null : [7, 30, 365].includes(Number(rawDays)) ? Number(rawDays) : 30;
      from = days === null ? 0 : now - days * 86400000;
    }
    const where = 'user_id = ? AND created_at >= ? AND created_at <= ?';
    const rawFrom = url.searchParams.get('from');
    if (rawFrom !== null) {
      const parsedFrom = Number(rawFrom);
      const parsedTo = Number(url.searchParams.get('to'));
      from = Number.isFinite(parsedFrom) ? Math.max(0, Math.trunc(parsedFrom)) : 0;
      to = Number.isFinite(parsedTo) && parsedTo > 0 ? Math.trunc(parsedTo) : now;
    }
    const [totals, daily, keyUsage] = await Promise.all([
      db.prepare(`SELECT category, action, COUNT(*) AS count,
        COALESCE(SUM(amount), 0) AS amount, COALESCE(SUM(value), 0) AS value
        FROM local_usage_events WHERE ${where}
        GROUP BY category, action ORDER BY category, action`)
        .bind(currentUser.id, from, to).all<{ category: string; action: string; count: number; amount: number; value: number }>(),
      db.prepare(`SELECT date(created_at / 1000 + ?, 'unixepoch') AS day, category, action,
        COUNT(*) AS count, COALESCE(SUM(amount), 0) AS amount, COALESCE(SUM(value), 0) AS value
        FROM local_usage_events WHERE ${where}
        GROUP BY day, category, action ORDER BY day`)
        .bind(offsetSeconds, currentUser.id, from, to).all<{ day: string; category: string; action: string; count: number; amount: number; value: number }>(),
      readNaiKeyUsage(db, currentUser.id, from, to),
    ]);
    return json({
      totals: totals.results.map(row => ({ category: row.category, action: row.action, count: Number(row.count) || 0, amount: Number(row.amount) || 0, value: Number(row.value) || 0 })),
      daily: daily.results.map(row => ({ date: row.day, category: row.category, action: row.action, count: Number(row.count) || 0, amount: Number(row.amount) || 0, value: Number(row.value) || 0 })),
      keys: keyUsage.keys,
      keyUsageFirstAt: keyUsage.firstAt,
      generatedAt: now,
    });
  }

  if (path.startsWith('/api/local-history')) {
    if (!localHistoryEnabled(env)) return error('Local history is disabled', 404);
    if (!env.BUCKET) return error('Local history storage is unavailable', 503);
    await ensureLocalHistorySchema(db);
    await ensureInspirationSchema(db);
    try {

    const importingBin = path === '/api/local-history/recycle-bin/import' && method === 'POST';
    const importingActive = path === '/api/local-history/import' && method === 'POST';
    const importing = importingBin || importingActive;
    const recycleResponse = importingBin ? null : await handleRecycleRoute(ctx);
    if (recycleResponse) return recycleResponse;
    const deleteHistoryRows = (rows: any[]) => moveHistoryRows(ctx, rows);

    if (path === '/api/local-history/media-index' && method === 'GET') {
      const page = clampInt(url.searchParams.get('page'), 0, 0, 1000000);
      const pageSize = clampInt(url.searchParams.get('pageSize'), 100, 1, 250);
      const includeCount = url.searchParams.get('includeCount') !== '0';
      const count = includeCount
        ? await db.prepare('SELECT COUNT(*) AS count FROM local_generation_history WHERE user_id = ?')
            .bind(currentUser.id).first<{count: number}>()
        : null;
      const result = await db.prepare(`
        SELECT id, external_source, external_id
        FROM local_generation_history
        WHERE user_id = ? ORDER BY created_at DESC LIMIT ? OFFSET ?
      `).bind(currentUser.id, pageSize, page * pageSize).all<any>();
      return json({
        items: result.results.map(row => ({ id: row.id, imageUrl: localHistoryImageUrl(row) })),
        ...(includeCount ? { count: Number(count?.count || 0) } : {}),
      });
    }

    if (path === '/api/local-history/day-preview' && method === 'GET') {
      const rawFrom = Number(url.searchParams.get('from'));
      const rawTo = Number(url.searchParams.get('to'));
      if (!Number.isFinite(rawFrom) || !Number.isFinite(rawTo) || rawTo < rawFrom) {
        return error('Invalid preview date range', 400);
      }
      const from = Math.max(0, Math.trunc(rawFrom));
      const to = Math.trunc(rawTo);
      const limit = clampInt(url.searchParams.get('limit'), 8, 1, 16);
      const dayWhere = "user_id = ? AND created_at >= ? AND created_at <= ? AND COALESCE(source_chain_id, '') NOT LIKE 'artist-sample:%'";
      const [rows, summary, topChain] = await Promise.all([
        db.prepare(`SELECT id, external_source, external_id, is_favorite, created_at, source_chain_name,
          CASE WHEN json_valid(params) THEN json_extract(params, '$.model') END AS model,
          CASE WHEN json_valid(params) THEN CAST(json_extract(params, '$.width') AS INTEGER) END AS width,
          CASE WHEN json_valid(params) THEN CAST(json_extract(params, '$.height') AS INTEGER) END AS height
          FROM local_generation_history WHERE ${dayWhere}
          ORDER BY is_favorite DESC, created_at DESC LIMIT ?`)
          .bind(currentUser.id, from, to, limit).all<any>(),
        db.prepare(`SELECT COUNT(*) AS total,
          COALESCE(SUM(CASE WHEN is_favorite = 1 THEN 1 ELSE 0 END), 0) AS favoriteCount
          FROM ${HISTORY_ALL} WHERE ${dayWhere}`)
          .bind(currentUser.id, from, to).first<{ total: number; favoriteCount: number }>(),
        db.prepare(`SELECT COALESCE(NULLIF(source_chain_name, ''), '') AS name, COUNT(*) AS images
          FROM ${HISTORY_ALL} WHERE ${dayWhere}
            AND COALESCE(NULLIF(source_chain_id, ''), 'playground') NOT IN ('playground', 'comic')
            AND COALESCE(source_chain_type, '') NOT IN ('playground', 'comic')
            AND COALESCE(source_chain_id, '') NOT LIKE 'style-roll:%'
            AND COALESCE(source_chain_id, '') NOT LIKE 'roll:%'
            AND COALESCE(source_chain_id, '') NOT LIKE 'prompt-library-cover:%'
            AND COALESCE(source_chain_name, '') NOT IN ('', '生图实验室', 'Playground')
            AND COALESCE(source_chain_name, '') NOT LIKE '%.png'
            AND COALESCE(source_chain_name, '') NOT LIKE '%.jpg'
            AND COALESCE(source_chain_name, '') NOT LIKE '%.jpeg'
            AND COALESCE(source_chain_name, '') NOT LIKE '%.webp'
            AND COALESCE(source_chain_name, '') NOT LIKE '%.gif'
          GROUP BY name ORDER BY images DESC LIMIT 1`)
          .bind(currentUser.id, from, to).first<{ name: string; images: number }>(),
      ]);
      return json({
        items: rows.results.map(row => ({
          id: row.id,
          imageUrl: localHistoryImageUrl(row),
          isFavorite: Number(row.is_favorite || 0) === 1,
          createdAt: Number(row.created_at) || 0,
          chainName: typeof row.source_chain_name === 'string' ? row.source_chain_name : '',
          model: typeof row.model === 'string' ? row.model : '',
          width: Number(row.width) || 0,
          height: Number(row.height) || 0,
        })),
        total: Number(summary?.total || 0),
        favoriteCount: Number(summary?.favoriteCount || 0),
        topChainName: topChain?.name || '',
      });
    }

    if (path === '/api/local-history/stats' && method === 'GET') {
      // 足迹只读取本地历史聚合，不暴露完整 Prompt，也不写入任何记录。
      const tzOffsetMinutes = Math.max(-840, Math.min(840, Math.trunc(Number(url.searchParams.get('tzOffset')) || 0)));
      const offsetSeconds = tzOffsetMinutes * 60;
      const rawDays = url.searchParams.get('days') || '30';
      const monthParam = url.searchParams.get('month') || '';
      const yearParam = url.searchParams.get('year') || '';
      const monthMatch = /^(\d{4})-(\d{2})$/.exec(monthParam);
      const yearMatch = /^(\d{4})$/.exec(yearParam);
      const isMonth = rawDays === 'month' && Boolean(monthMatch);
      const isYear = Boolean(yearMatch);
      const now = Math.trunc(Number(url.searchParams.get('to')) || Date.now());
      let from = 0;
      let to = now;
      if (isYear) {
        const year = Number(yearMatch![1]);
        from = Date.UTC(year, 0, 1) - offsetSeconds * 1000;
        to = Math.min(now, Date.UTC(year + 1, 0, 1) - offsetSeconds * 1000 - 1);
      } else if (isMonth) {
        const year = Number(monthMatch![1]);
        const month = Number(monthMatch![2]);
        if (month < 1 || month > 12) return error('Invalid history month', 400);
        from = Date.UTC(year, month - 1, 1) - offsetSeconds * 1000;
        to = Math.min(now, Date.UTC(year, month, 1) - offsetSeconds * 1000 - 1);
      } else {
        const days = rawDays === 'all' ? null : [7, 30, 365].includes(Number(rawDays)) ? Number(rawDays) : 30;
        from = days === null ? 0 : now - days * 86400000;
      }
      const dayExpr = "date(created_at / 1000 + ?, 'unixepoch')";
      const rangeWhere = 'user_id = ? AND created_at >= ? AND created_at <= ?';
      const rawFrom = url.searchParams.get('from');
      if (rawFrom !== null) {
        const parsedFrom = Number(rawFrom);
        const parsedTo = Number(url.searchParams.get('to'));
        from = Number.isFinite(parsedFrom) ? Math.max(0, Math.trunc(parsedFrom)) : 0;
        to = Number.isFinite(parsedTo) && parsedTo > 0 ? Math.trunc(parsedTo) : now;
      }
      // 画师样张补全是辅助生成，不参与“最常用风格串/画师”，避免把补图当成创作配方。
      const creativeWhere = `${rangeWhere} AND COALESCE(source_chain_id, '') NOT LIKE 'artist-sample:%'`;
      // 风格串排行只承认真正的风格串来源：自由实验室、Roll 实验记录、提示词库封面、未绑定漫画格与导入文件名都不是单一风格串。
      const chainWhere = `${creativeWhere}
        AND COALESCE(NULLIF(source_chain_id, ''), 'playground') NOT IN ('playground', 'comic')
        AND COALESCE(source_chain_type, '') NOT IN ('playground', 'comic')
        AND COALESCE(source_chain_id, '') NOT LIKE 'style-roll:%'
        AND COALESCE(source_chain_id, '') NOT LIKE 'roll:%'
        AND COALESCE(source_chain_id, '') NOT LIKE 'prompt-library-cover:%'
        AND COALESCE(source_chain_name, '') NOT IN ('生图实验室', 'Playground')
        AND COALESCE(source_chain_name, '') NOT LIKE '%.png'
        AND COALESCE(source_chain_name, '') NOT LIKE '%.jpg'
        AND COALESCE(source_chain_name, '') NOT LIKE '%.jpeg'
        AND COALESCE(source_chain_name, '') NOT LIKE '%.webp'
        AND COALESCE(source_chain_name, '') NOT LIKE '%.gif'`;
      const rangeValues = [currentUser.id, from, to];

      const includeVisuals = url.searchParams.get('visuals') === '1';

      await ensureArtistHistoryIndex(db, currentUser.id, env);
      const [
        totals,
        dailyResult,
        chainsResult,
        uniqueChains,
        parameterGroups,
        artistRows,
        highlightsResult,
        dailyCoversResult,
        rhythmResult,
      ] = await Promise.all([
        db.prepare(`SELECT COUNT(*) AS images,
          COUNT(DISTINCT ${dayExpr}) AS activeDays,
          COALESCE(SUM(CASE WHEN is_favorite = 1 THEN 1 ELSE 0 END), 0) AS favoriteImages,
          MIN(created_at) AS firstAt, MAX(created_at) AS lastAt
          FROM ${HISTORY_ALL} WHERE ${creativeWhere}`)
          .bind(offsetSeconds, ...rangeValues).first<any>(),
        // 足迹页需要跨年切换；日报返回全部日期，前端按 7/30/365/年份截取。
        db.prepare(`SELECT ${dayExpr} AS day, COUNT(*) AS images,
          COALESCE(SUM(CASE WHEN is_favorite = 1 THEN 1 ELSE 0 END), 0) AS favs
          FROM ${HISTORY_ALL}
          WHERE user_id = ? AND created_at <= ?
          AND COALESCE(source_chain_id, '') NOT LIKE 'artist-sample:%'
          GROUP BY day ORDER BY day`)
          .bind(offsetSeconds, currentUser.id, now).all<{ day: string; images: number; favs: number }>(),
        db.prepare(`SELECT COALESCE(NULLIF(source_chain_id, ''), 'playground') AS id,
          COALESCE(MAX(NULLIF(source_chain_name, '')), '') AS name,
          COUNT(*) AS images, MAX(created_at) AS lastAt
          FROM ${HISTORY_ALL} WHERE ${chainWhere}
          GROUP BY COALESCE(NULLIF(source_chain_id, ''), 'playground') ORDER BY images DESC, lastAt DESC LIMIT 12`)
          .bind(...rangeValues).all<{ id: string; name: string; images: number; lastAt: number }>(),
        db.prepare(`SELECT COUNT(DISTINCT COALESCE(NULLIF(source_chain_name, ''), COALESCE(NULLIF(source_chain_id, ''), 'playground'))) AS count
          FROM ${HISTORY_ALL} WHERE ${chainWhere}`)
          .bind(...rangeValues).first<{ count: number }>(),
        // 参数只扫描一遍，按组合聚合后在内存累加，避免每项指标重复解析整份 JSON。
        db.prepare(`SELECT CASE WHEN json_valid(params) THEN json_array(
          json_extract(params, '$.model'), CAST(json_extract(params, '$.width') AS INTEGER),
          CAST(json_extract(params, '$.height') AS INTEGER), CAST(json_extract(params, '$.steps') AS INTEGER),
          COALESCE(json_extract(params, '$._local_edit.operation'), 'text-to-image'),
          COALESCE(json_array_length(params, '$.characters'), 0),
          json_extract(params, '$.vibes.enabled') = 1, COALESCE(json_array_length(params, '$.vibes.slots'), 0),
          json_extract(params, '$.characterReferences.enabled') = 1, COALESCE(json_array_length(params, '$.characterReferences.slots'), 0)
          ) ELSE '[null,null,null,null,"text-to-image",0,0,0,0,0]' END AS attributes, COUNT(*) AS images
          FROM ${HISTORY_ALL} WHERE ${creativeWhere}
          GROUP BY attributes`)
          .bind(...rangeValues).all<{ attributes: string; images: number }>(),
        readArtistHistorySnapshots(db, currentUser.id, from, to).then(results => ({ results })),
        // 精选作品胶片带与每日封面仅在 visuals=1 时读取活跃历史，保持默认统计接口对回收站操作严格中性。
        includeVisuals
          ? db.prepare(`SELECT id, external_source AS es, external_id AS ei, is_favorite AS fav, created_at AS at,
              COALESCE(source_chain_name, '') AS cn, ${dayExpr} AS day
              FROM local_generation_history WHERE ${creativeWhere}
              ORDER BY is_favorite DESC, created_at DESC LIMIT 24`)
            .bind(offsetSeconds, ...rangeValues).all<{ id: string; es: string | null; ei: string | null; fav: number; at: number; cn: string; day: string }>()
          : Promise.resolve({ results: [] as { id: string; es: string | null; ei: string | null; fav: number; at: number; cn: string; day: string }[] }),
        includeVisuals
          ? db.prepare(`SELECT day, id, es, ei FROM (
              SELECT ${dayExpr} AS day, id, external_source AS es, external_id AS ei,
                ROW_NUMBER() OVER (PARTITION BY ${dayExpr} ORDER BY is_favorite DESC, created_at DESC) AS rn
              FROM local_generation_history WHERE ${creativeWhere}
            ) WHERE rn = 1 ORDER BY day DESC LIMIT 420`)
            .bind(offsetSeconds, offsetSeconds, ...rangeValues).all<{ day: string; id: string; es: string | null; ei: string | null }>()
          : Promise.resolve({ results: [] as { day: string; id: string; es: string | null; ei: string | null }[] }),
        // 7x24 作息节律矩阵（星期 × 小时）。
        db.prepare(`SELECT
          CAST(strftime('%w', created_at / 1000 + ?, 'unixepoch') AS INTEGER) AS dow,
          CAST(strftime('%H', created_at / 1000 + ?, 'unixepoch') AS INTEGER) AS hour,
          COUNT(*) AS images
          FROM ${HISTORY_ALL} WHERE ${creativeWhere}
          GROUP BY dow, hour`)
          .bind(offsetSeconds, offsetSeconds, ...rangeValues).all<{ dow: number; hour: number; images: number }>(),
      ]);

      const modelMap = new Map<string, { model: string; images: number }>();
      const sizeMap = new Map<string, { width: number; height: number; images: number }>();
      const stepsMap = new Map<number, { steps: number; images: number }>();
      const operationMap = new Map<string, { operation: string; images: number }>();
      const characterUsage = { images: 0, slots: 0 }, vibeUsage = { images: 0, slots: 0 }, referenceUsage = { images: 0, slots: 0 };
      for (const group of parameterGroups.results) {
        const [model, width, height, steps, operation, characterSlots, vibeEnabled, vibeSlots, referenceEnabled, referenceSlots] = JSON.parse(group.attributes) as
          [string | null, number | null, number | null, number | null, string, number, number, number, number, number];
        const row = { model, width, height, steps, operation, characterSlots, vibeEnabled, vibeSlots, referenceEnabled, referenceSlots, images: group.images };
        if (row.model !== null) {
          const current = modelMap.get(row.model) || { model: row.model, images: 0 };
          current.images += row.images; modelMap.set(row.model, current);
        }
        if (row.width !== null && row.height !== null) {
          const key = `${row.width}x${row.height}`;
          const current = sizeMap.get(key) || { width: row.width, height: row.height, images: 0 };
          current.images += row.images; sizeMap.set(key, current);
        }
        if (row.steps !== null) {
          const current = stepsMap.get(row.steps) || { steps: row.steps, images: 0 };
          current.images += row.images; stepsMap.set(row.steps, current);
        }
        const operationUsage = operationMap.get(row.operation) || { operation: row.operation, images: 0 };
        operationUsage.images += row.images; operationMap.set(row.operation, operationUsage);
        if (row.characterSlots > 0) { characterUsage.images += row.images; characterUsage.slots += row.images * row.characterSlots; }
        if (row.vibeEnabled === 1) { vibeUsage.images += row.images; vibeUsage.slots += row.images * row.vibeSlots; }
        if (row.referenceEnabled === 1) { referenceUsage.images += row.images; referenceUsage.slots += row.images * row.referenceSlots; }
      }

      const pushCandidate = (list: { id: string; at: number }[], id: string | undefined, at: number) => {
        if (!id) return;
        if (list.length < 3) {
          list.push({ id, at });
          list.sort((a, b) => b.at - a.at);
        } else if (at > list[list.length - 1].at) {
          list[list.length - 1] = { id, at };
          list.sort((a, b) => b.at - a.at);
        }
      };

      const artistMap = new Map<string, { name: string; images: number; lastAt: number; sampleIds: { id: string; at: number }[] }>();
      for (const row of artistRows.results) for (const name of row.artists) {
        let current = artistMap.get(name);
        if (current) { current.images++; current.lastAt = Math.max(current.lastAt, row.at); }
        else { current = { name, images: 1, lastAt: row.at, sampleIds: [] }; artistMap.set(name, current); }
        pushCandidate(current.sampleIds, row.historyId, row.at);
      }
      const topArtistsWithSamples = [...artistMap.values()]
        .sort((left, right) => right.images - left.images || right.lastAt - left.lastAt)
        .slice(0, 12);
      const artists = topArtistsWithSamples.map(({ name, images, lastAt }) => ({ name, images, lastAt }));
      const tagMap = new Map<string, { name: string; images: number }>();
      for (const row of artistRows.results) for (const name of row.tags) {
        const current = tagMap.get(name);
        if (current) current.images++;
        else tagMap.set(name, { name, images: 1 });
      }
      const tags = [...tagMap.values()]
        .sort((left, right) => right.images - left.images || left.name.localeCompare(right.name))
        .slice(0, 48);

      // 结构化角色存在 params.characters；按角色提示词派生，不依赖历史来源是否为角色库。
      const characterMap = new Map<string, { id: string; name: string; images: number; lastAt: number; sampleIds: { id: string; at: number }[] }>();
      for (const row of artistRows.results) for (const character of row.characters) {
        let current = characterMap.get(character.name);
        if (current) { current.images++; current.lastAt = Math.max(current.lastAt, row.at); }
        else { current = { ...character, images: 1, lastAt: row.at, sampleIds: [] }; characterMap.set(character.name, current); }
        pushCandidate(current.sampleIds, row.historyId, row.at);
      }
      const topCharactersWithSamples = [...characterMap.values()]
        .sort((left, right) => right.images - left.images || right.lastAt - left.lastAt)
        .slice(0, 12);
      const derivedCharacters = topCharactersWithSamples.map(({ id, name, images, lastAt }) => ({ id, name, images, lastAt }));

      // 仅在 visuals=1 时对 Top 12 风格串 / 画师 / 角色 解析活跃封面地址（不暴露回收站记录）。
      const topChainIds = includeVisuals ? chainsResult.results.map(row => row.id).filter(Boolean) : [];
      const candidateHistoryIds = includeVisuals
        ? [...new Set([
          ...topArtistsWithSamples.flatMap(item => item.sampleIds.map(sample => sample.id)),
          ...topCharactersWithSamples.flatMap(item => item.sampleIds.map(sample => sample.id)),
        ])]
        : [];
      const [chainCoverRows, entityCoverRows] = await Promise.all([
        topChainIds.length
          ? db.prepare(`SELECT cid, id, es, ei FROM (
              SELECT source_chain_id AS cid, id, external_source AS es, external_id AS ei,
                ROW_NUMBER() OVER (PARTITION BY source_chain_id ORDER BY is_favorite DESC, created_at DESC) AS rn
              FROM local_generation_history
              WHERE ${creativeWhere} AND source_chain_id IN (${topChainIds.map(() => '?').join(',')})
            ) WHERE rn = 1`).bind(...rangeValues, ...topChainIds).all<{ cid: string; id: string; es: string | null; ei: string | null }>()
          : Promise.resolve({ results: [] as { cid: string; id: string; es: string | null; ei: string | null }[] }),
        candidateHistoryIds.length
          ? db.prepare(`SELECT id, external_source AS es, external_id AS ei
              FROM local_generation_history
              WHERE user_id = ? AND id IN (${candidateHistoryIds.map(() => '?').join(',')})`)
            .bind(currentUser.id, ...candidateHistoryIds).all<{ id: string; es: string | null; ei: string | null }>()
          : Promise.resolve({ results: [] as { id: string; es: string | null; ei: string | null }[] }),
      ]);

      const activeEntityUrl = new Map<string, string>();
      for (const row of entityCoverRows.results) {
        activeEntityUrl.set(row.id, localHistoryImageUrl({ id: row.id, external_source: row.es, external_id: row.ei }));
      }
      const chainCovers: Record<string, string> = {};
      for (const row of chainCoverRows.results) {
        if (row.cid) chainCovers[row.cid] = localHistoryImageUrl({ id: row.id, external_source: row.es, external_id: row.ei });
      }
      const artistCovers: Record<string, string> = {};
      for (const item of topArtistsWithSamples) {
        const hit = item.sampleIds.find(sample => activeEntityUrl.has(sample.id));
        if (hit) artistCovers[item.name] = activeEntityUrl.get(hit.id)!;
      }
      const characterCovers: Record<string, string> = {};
      for (const item of topCharactersWithSamples) {
        const hit = item.sampleIds.find(sample => activeEntityUrl.has(sample.id));
        if (hit) characterCovers[item.name] = activeEntityUrl.get(hit.id)!;
      }

      // 从 24 条候选里优先挑出跨日期/跨配方的 8 张代表作，避免同一批次连拍塞满胶片带。
      const selectedHighlights: typeof highlightsResult.results = [];
      const seenDays = new Set<string>();
      const seenIds = new Set<string>();
      for (const row of highlightsResult.results) {
        if (selectedHighlights.length >= 8) break;
        if (!seenDays.has(row.day)) {
          seenDays.add(row.day);
          seenIds.add(row.id);
          selectedHighlights.push(row);
        }
      }
      for (const row of highlightsResult.results) {
        if (selectedHighlights.length >= 8) break;
        if (!seenIds.has(row.id)) {
          seenIds.add(row.id);
          selectedHighlights.push(row);
        }
      }
      const highlights = selectedHighlights.map(row => ({
        id: row.id,
        imageUrl: localHistoryImageUrl({ id: row.id, external_source: row.es, external_id: row.ei }),
        createdAt: Number(row.at) || 0,
        isFavorite: Number(row.fav || 0) === 1,
        chainName: row.cn || '',
      }));

      const dailyCovers: Record<string, string> = {};
      for (const row of dailyCoversResult.results) {
        if (row.day) dailyCovers[row.day] = localHistoryImageUrl({ id: row.id, external_source: row.es, external_id: row.ei });
      }
      const dailyFavorites: Record<string, number> = {};
      for (const row of dailyResult.results) {
        const favs = Number(row.favs) || 0;
        if (favs > 0) dailyFavorites[row.day] = favs;
      }

      const weekdayHours = Array.from({ length: 168 }, () => 0);
      let peakWeekday = 0;
      let peakHour = 0;
      let peakCount = 0;
      for (const row of rhythmResult.results) {
        const dow = Number(row.dow);
        const hour = Number(row.hour);
        const count = Number(row.images) || 0;
        if (!Number.isInteger(dow) || !Number.isInteger(hour) || dow < 0 || dow > 6 || hour < 0 || hour > 23) continue;
        const mondayIndex = (dow + 6) % 7;
        const slot = mondayIndex * 24 + hour;
        weekdayHours[slot] += count;
        if (weekdayHours[slot] > peakCount) {
          peakCount = weekdayHours[slot];
          peakWeekday = mondayIndex;
          peakHour = hour;
        }
      }

      const daySet = new Set(dailyResult.results.map(row => row.day));
      const localNow = new Date(now + offsetSeconds * 1000);
      let currentStreak = 0;
      for (let index = 0; index < 370; index++) {
        const key = new Date(localNow.getTime() - index * 86400000).toISOString().slice(0, 10);
        if (daySet.has(key)) currentStreak += 1;
        else if (index === 0) continue;
        else break;
      }

      return json({
        totals: {
          images: Number(totals?.images || 0),
          activeDays: Number(totals?.activeDays || 0),
          favoriteImages: Number(totals?.favoriteImages || 0),
          firstAt: totals?.firstAt ?? null,
          lastAt: totals?.lastAt ?? null,
          currentStreak,
        },
        daily: dailyResult.results.map(row => ({ date: row.day, images: Number(row.images) || 0 })),
        dailyCovers,
        dailyFavorites,
        highlights,
        rhythm: { weekdayHours, peakWeekday, peakHour, peakCount },
        covers: { chains: chainCovers, artists: artistCovers, characters: characterCovers },
        chains: chainsResult.results.map(row => ({
          id: row.id,
          name: row.name || '',
          images: Number(row.images) || 0,
          lastAt: Number(row.lastAt) || 0,
        })),
        artists,
        characters: derivedCharacters,
        tags,
        characterUsage: { images: Number(characterUsage?.images || 0), slots: Number(characterUsage?.slots || 0) },
        vibeUsage: { images: Number(vibeUsage?.images || 0), slots: Number(vibeUsage?.slots || 0) },
        referenceUsage: { images: Number(referenceUsage?.images || 0), slots: Number(referenceUsage?.slots || 0) },
        uniqueCharacters: characterMap.size,
        models: [...modelMap.values()].sort((a, b) => b.images - a.images || String(a.model).localeCompare(String(b.model))).slice(0, 8),
        sizes: [...sizeMap.values()].sort((a, b) => b.images - a.images || a.width - b.width || a.height - b.height).slice(0, 8),
        steps: [...stepsMap.values()].sort((a, b) => b.images - a.images || a.steps - b.steps).slice(0, 8),
        operations: [...operationMap.values()].sort((a, b) => b.images - a.images || String(a.operation).localeCompare(String(b.operation))),
        uniqueChains: Number(uniqueChains?.count || 0),
        uniqueArtists: artistMap.size,
        artistScan: { scanned: artistRows.results.length, truncated: false },
        generatedAt: now,
      });
    }

    const imageMatch = path.match(/^\/api\/local-history\/([^/]+)\/image$/);
    if (imageMatch && method === 'GET') {
      const id = decodeURIComponent(imageMatch[1]);
      const row = await db.prepare('SELECT image_key FROM local_generation_history WHERE id = ? AND user_id = ?')
        .bind(id, currentUser.id).first<{image_key: string}>();
      if (!row) return error('History image not found', 404);
      if (!row.image_key) return error('External history image is served by the local gateway', 404);
      const object = await env.BUCKET.get(row.image_key);
      if (!object) return error('History image file not found', 404);
      const headers = new Headers();
      object.writeHttpMetadata(headers);
      headers.set('etag', object.httpEtag);
      headers.set('Cache-Control', 'private, max-age=31536000, immutable');
      return new Response(object.body, { headers });
    }

    const editMaskMatch = path.match(/^\/api\/local-history\/([^/]+)\/edit-mask$/);
    if (editMaskMatch && method === 'GET') {
      const id = decodeURIComponent(editMaskMatch[1]);
      const row = await db.prepare('SELECT params FROM local_generation_history WHERE id = ? AND user_id = ?')
        .bind(id, currentUser.id).first<{params: string}>();
      if (!row) return error('History edit mask not found', 404);
      const object = await env.BUCKET!.get(localHistoryEditMaskKey(currentUser.id, id));
      if (object) {
        const headers = new Headers();
        object.writeHttpMetadata(headers);
        headers.set('etag', object.httpEtag);
        headers.set('Cache-Control', 'private, max-age=31536000, immutable');
        return new Response(object.body, { headers });
      }
      const storedParams = parseStoredJson(row.params, {});
      const legacyEdit = storedParams?._local_edit;
      const legacyMask = legacyEdit?.maskData;
      if (typeof legacyMask === 'string' && legacyMask.startsWith('data:image/')) {
        try {
          const parsed = parseImageData(legacyMask);
          return new Response(exactArrayBuffer(parsed.bytes), {
            headers: {
              'Content-Type': parsed.contentType,
              'Cache-Control': 'private, max-age=31536000, immutable',
              'X-Content-Type-Options': 'nosniff',
            },
          });
        } catch { /* 旧蒙版损坏时按不存在处理。 */ }
      }
      return error('History edit mask not found', 404);
    }

    // 浏览索引只返回 ID 与筛选选项；本次会话固定顺序，原图/参数仍按页读取。
    if (path === '/api/local-history/browse' && method === 'GET') {
      const where = ['user_id = ?'];
      const values: (string | number)[] = [currentUser.id];
      for (const [key, operator] of [['from', '>='], ['to', '<=']] as const) {
        const timestamp = Number(url.searchParams.get(key));
        if (Number.isFinite(timestamp) && timestamp > 0) { where.push(`created_at ${operator} ?`); values.push(timestamp); }
      }
      const favoriteParam = url.searchParams.get('favorite');
      const favorite = favoriteParam === '1';
      if (favoriteParam === '1') where.push('COALESCE(is_favorite, 0) = 1');
      else if (favoriteParam === '0') where.push('COALESCE(is_favorite, 0) = 0');
      const modelExpr = "CASE WHEN json_valid(params) THEN json_extract(params, '$.model') END";
      const operationExpr = "COALESCE(CASE WHEN json_valid(params) THEN json_extract(params, '$._local_edit.operation') END, 'text-to-image')";
      const model = url.searchParams.get('model');
      const operation = url.searchParams.get('operation');
      const source = url.searchParams.get('source');
      if (model) { where.push(`${modelExpr} = ?`); values.push(model.slice(0, 200)); }
      if (operation) { where.push(`${operationExpr} = ?`); values.push(operation.slice(0, 50)); }
      if (source) { where.push("COALESCE(NULLIF(source_chain_id, ''), 'playground') = ?"); values.push(source.slice(0, 200)); }
      const search = (url.searchParams.get('search') || '').trim().slice(0, 500);
      if (search) {
        const escaped = `%${search.replace(/[\\%_]/g, char => `\\${char}`)}%`;
        where.push("(prompt LIKE ? ESCAPE '\\' OR negative_prompt LIKE ? ESCAPE '\\' OR source_chain_name LIKE ? ESCAPE '\\')");
        values.push(escaped, escaped, escaped);
      }
      const sort = url.searchParams.get('sort');
      const ordering = sort === 'oldest' ? 'created_at ASC, id ASC'
        : sort === 'favorite' && favorite ? 'COALESCE(favorite_at, created_at) DESC, created_at DESC, id DESC'
        : 'created_at DESC, id DESC';
      const cachedMeta = readCachedHistoryBrowseMeta(db, currentUser.id);
      const [rows, meta] = await Promise.all([
        db.prepare(`SELECT id FROM local_generation_history WHERE ${where.join(' AND ')} ORDER BY ${ordering}`).bind(...values).all<{id: string}>(),
        cachedMeta
          ? Promise.resolve(cachedMeta)
          : Promise.all([
              db.prepare(`SELECT DISTINCT ${modelExpr} AS model FROM local_generation_history WHERE user_id = ? ORDER BY model`).bind(currentUser.id).all<{model: string | null}>(),
              db.prepare("SELECT COALESCE(NULLIF(source_chain_id, ''), 'playground') AS id, MAX(source_chain_name) AS name FROM local_generation_history WHERE user_id = ? GROUP BY COALESCE(NULLIF(source_chain_id, ''), 'playground') ORDER BY name").bind(currentUser.id).all<{id: string; name: string | null}>(),
            ]).then(([modelsRes, sourcesRes]) => {
              const resolvedModels = modelsRes.results.map(row => row.model).filter((value): value is string => Boolean(value));
              const resolvedSources = sourcesRes.results.map(row => ({ id: row.id, name: row.name || (row.id === 'playground' ? '自由实验室' : '已移除的预设') }));
              writeCachedHistoryBrowseMeta(db, currentUser.id, resolvedModels, resolvedSources);
              return { models: resolvedModels, sources: resolvedSources };
            }),
      ]);
      const ids = rows.results.map(row => row.id);
      return json({
        ids: sort === 'random' ? shuffleHistoryIds(ids, (url.searchParams.get('seed') || '').slice(0, 200)) : ids,
        models: meta.models,
        sources: meta.sources,
      });
    }

    // POST 仅承载只读批量查询，绑定当前用户且最多一页，不读取或写入 R2。
    if (path === '/api/local-history/browse-page' && method === 'POST') {
      const body = await request.json() as { ids?: unknown };
      if (!Array.isArray(body.ids) || body.ids.length > 100 || body.ids.some(id => typeof id !== 'string' || id.length > 200)) {
        return error('Invalid history page IDs', 400);
      }
      const ids = [...new Set(body.ids as string[])];
      if (!ids.length) return json({ items: [] });
      const pages = await Promise.all([ids.slice(0, 99), ids.slice(99)].filter(page => page.length).map(page =>
        db.prepare(`SELECT * FROM local_generation_history WHERE user_id = ? AND id IN (${page.map(() => '?').join(',')})`)
          .bind(currentUser.id, ...page).all<any>(),
      ));
      const rows = new Map(pages.flatMap(result => result.results).map(row => [row.id, mapLocalHistoryRow(row)]));
      return json({ items: ids.flatMap(id => rows.has(id) ? [rows.get(id)] : []) });
    }

    if (path === '/api/local-history' && method === 'GET') {
      const sourceChainId = url.searchParams.get('sourceChainId');
      if (sourceChainId) {
        const limit = clampInt(url.searchParams.get('limit'), 80, 1, 200);
        const result = await db.prepare(`
          SELECT * FROM local_generation_history
          WHERE user_id = ? AND source_chain_id = ?
          ORDER BY created_at DESC LIMIT ?
        `).bind(currentUser.id, sourceChainId, limit).all<any>();
        return json({ items: result.results.map(mapLocalHistoryRow) });
      }

      const page = clampInt(url.searchParams.get('page'), 0, 0, 1000000);
      const pageSize = clampInt(url.searchParams.get('pageSize'), 20, 1, 100);
      const from = Number(url.searchParams.get('from') || 0);
      const to = Number(url.searchParams.get('to') || 0);
      const includeCount = url.searchParams.get('includeCount') !== '0';
      const favoriteParam = url.searchParams.get('favorite');
      const dateWhere = from || to ? ` AND created_at >= ? AND created_at <= ?` : '';
      const favoriteWhere = favoriteParam === '1'
        ? ' AND COALESCE(is_favorite, 0) = 1'
        : favoriteParam === '0'
          ? ' AND COALESCE(is_favorite, 0) = 0'
          : '';
      const dateValues = from || to ? [from || 0, to || Number.MAX_SAFE_INTEGER] : [];
      const count = includeCount
        ? await db.prepare(`SELECT COUNT(*) AS count FROM local_generation_history WHERE user_id = ?${dateWhere}${favoriteWhere}`)
            .bind(currentUser.id, ...dateValues).first<{count: number}>()
        : null;
      const result = await db.prepare(`
        SELECT * FROM local_generation_history
        WHERE user_id = ?${dateWhere}${favoriteWhere} ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?
      `).bind(currentUser.id, ...dateValues, pageSize, page * pageSize).all<any>();
      return json({ items: result.results.map(mapLocalHistoryRow), ...(includeCount ? { count: Number(count?.count || 0) } : {}) });
    }

    if (path === '/api/local-history/count' && method === 'GET') {
      const from = Number(url.searchParams.get('from') || 0);
      const to = Number(url.searchParams.get('to') || 0);
      const favoriteParam = url.searchParams.get('favorite');
      const dateWhere = from || to ? ' AND created_at >= ? AND created_at <= ?' : '';
      const favoriteWhere = favoriteParam === '1'
        ? ' AND COALESCE(is_favorite, 0) = 1'
        : favoriteParam === '0'
          ? ' AND COALESCE(is_favorite, 0) = 0'
          : '';
      const dateValues = from || to ? [from || 0, to || Number.MAX_SAFE_INTEGER] : [];
      const result = await db.prepare(`SELECT COUNT(*) AS count FROM local_generation_history WHERE user_id = ?${dateWhere}${favoriteWhere}`)
        .bind(currentUser.id, ...dateValues).first<{count: number}>();
      return json({ count: Number(result?.count || 0) });
    }

    if (path === '/api/local-history/favorites' && method === 'POST') {
      const body = await request.json() as any;
      const ids = Array.from(new Set(
        (Array.isArray(body.ids) ? body.ids : [])
          .slice(0, 200)
          .map((id: any) => String(id || '').trim())
          .filter(Boolean)
      )) as string[];
      if (!ids.length) return json({ updatedCount: 0 });
      const favorite = Boolean(body.favorite);
      const placeholders = ids.map(() => '?').join(',');
      const result = await db.prepare(`
        UPDATE local_generation_history
        SET is_favorite = ?, favorite_at = ?
        WHERE user_id = ? AND id IN (${placeholders})
      `).bind(favorite ? 1 : 0, favorite ? Date.now() : null, currentUser.id, ...ids).run();
      return json({ updatedCount: Number(result.meta?.changes || 0), favorite });
    }

    if ((path === '/api/local-history' || importing) && method === 'POST') {
      if (currentUser.role === 'guest') return error('Forbidden',403);
      const multipart = request.headers.get('Content-Type')?.includes('multipart/form-data');
      const form = multipart ? await request.formData() : null;
      let body: any;
      try {
        body = multipart ? JSON.parse(String(form?.get('metadata') || '{}')) : await request.json();
      } catch {
        return error('Invalid history metadata', 400);
      }
      const id = String(body.id || crypto.randomUUID());
      const hasStructuredInput = typeof body.basePrompt === 'string' ||
        typeof body.subjectPrompt === 'string' || Array.isArray(body.modules);
      let bytes: Uint8Array;
      let imageType: string;
      let extension: string;
      let width: number;
      let height: number;
      let editMask: { bytes: Uint8Array; contentType: string } | null = null;
      if (multipart) {
        let parsed;
        try { parsed = await parseUploadedImage(form?.get('image') || null, MAX_MANAGED_IMAGE_BYTES); } catch (e: any) { return error(e.message, 400); }
        bytes = parsed.bytes;
        imageType = parsed.contentType;
        extension = parsed.format;
        width = parsed.width;
        height = parsed.height;
        const editMaskFile = form?.get('editMask');
        if (editMaskFile instanceof File) {
          try {
            const parsedMask = await parseUploadedImage(editMaskFile, MAX_MANAGED_IMAGE_BYTES);
            editMask = { bytes: parsedMask.bytes, contentType: parsedMask.contentType };
          } catch (e: any) {
            return error(`编辑蒙版无效：${e.message}`, 400);
          }
        }
      } else {
        let parsed;
        try { parsed = parseImageData(String(body.imageUrl || '')); } catch (e: any) { return error(e.message, 400); }
        bytes = parsed.bytes;
        imageType = parsed.contentType;
        extension = parsed.format;
        width = parsed.width;
        height = parsed.height;
      }
      if (bytes.byteLength > MAX_MANAGED_IMAGE_BYTES) {
        return error(`历史图片不能超过 ${Math.floor(MAX_MANAGED_IMAGE_BYTES / 1024 / 1024)}MB`, 413);
      }
      // 以图片真实尺寸为准覆盖宽高；保留 steps/scale/sampler/seed 等其他生成参数
      const rawParams = body.params && typeof body.params === 'object' && !Array.isArray(body.params) ? body.params : {};
      const { _local_edit: rawLegacyEdit, ...restRawParams } = rawParams;
      const normalizedEdit = sanitizeLocalHistoryEdit(body.edit)
        ?? (importing ? sanitizeLocalHistoryEdit(rawLegacyEdit) : undefined);
      const editWithAvailability = normalizedEdit
        ? { ...normalizedEdit, ...(editMask ? { maskAvailable: true } : {}) }
        : undefined;
      const normalizedParams: any = {
        ...restRawParams,
        width,
        height,
        ...(editWithAvailability ? { _local_edit: editWithAvailability } : {}),
      };
      // 提示词库归属识别：命中后记关联、允许时改写主来源。
      // 识别/写入失败只记日志，历史保存本身不能因为关联推断而失败。
      let linkHint: PromptLibraryLinkHint | null = null;
      try {
        if (importing) throw new Error('import-preserves-links');
        linkHint = await promptLibraryLinkHint(db, promptLibraryHistoryText({
          prompt: body.prompt, base_prompt: body.basePrompt, subject_prompt: body.subjectPrompt, params: normalizedParams,
        }), { sourceChainType: body.sourceChainType, sourceChainId: body.sourceChainId });
        if (linkHint) {
          // 与既有 _promptLibrary（中文对照/参考图）合并，不丢字段。
          const previousMeta = rawParams._promptLibrary;
          normalizedParams._promptLibrary = {
            ...(previousMeta && typeof previousMeta === 'object' && !Array.isArray(previousMeta) ? previousMeta : {}),
            ...linkHint.meta,
          };
          if (linkHint.primary) {
            body.sourceChainId = linkHint.primary.id;
            body.sourceChainName = linkHint.primary.name;
            body.sourceChainType = linkHint.primary.kind;
          }
        }
      } catch (cause) {
        if (!importing) console.error('提示词库关联识别失败，生成历史按原样保存', cause);
      }
      let imageKey = `local-history/${currentUser.id}/${id}.${extension}`;
      const existing = await db.prepare('SELECT * FROM local_generation_history WHERE id = ? AND user_id = ?')
        .bind(id, currentUser.id).first<{image_key: string, is_favorite: number, favorite_at: number | null, external_source: string | null, external_id: string | null}>();
      const isFavorite = body.isFavorite === undefined ? Number(existing?.is_favorite || 0) === 1 : Boolean(body.isFavorite);
      const favoriteAt = isFavorite ? Number(body.favoriteAt || existing?.favorite_at || Date.now()) : null;

      const releaseWrite = await claimHistoryWrite(db, id, currentUser.id, body.externalSource || existing?.external_source, body.externalId || existing?.external_id);
      if (!releaseWrite) return error('History write conflict', 409);
      try {
      const equalBytes = (left:Uint8Array,right:Uint8Array) => left.length===right.length && left.every((value,index)=>value===right[index]);
      const lockedExisting=await db.prepare('SELECT * FROM local_generation_history WHERE id = ? AND user_id = ?').bind(id,currentUser.id).first<any>();
      if (lockedExisting) {
       const original=await env.BUCKET.get(lockedExisting.image_key);
       if (!original || !equalBytes(new Uint8Array(await new Response(original.body).arrayBuffer()),bytes)) return error('已有历史不能替换原图，请使用新的历史 ID',409);
       const legacyMask = parseStoredJson(lockedExisting.params,{})._local_edit?.maskData;
       if (!editMask && typeof legacyMask === 'string' && legacyMask.startsWith('data:image/')) return error('已有历史含内联蒙版，不能隐式移除，请使用新的历史 ID',409);
       const oldMask=await env.BUCKET.get(localHistoryEditMaskKey(currentUser.id,id));
       const oldMaskBytes=oldMask?new Uint8Array(await new Response(oldMask.body).arrayBuffer()):null;
       if ((oldMaskBytes && (!editMask || !equalBytes(oldMaskBytes,editMask.bytes))) || (!oldMaskBytes && editMask)) return error('已有历史不能替换或移除蒙版，请使用新的历史 ID',409);
      }
      const importFingerprint = importing ? Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify({body,image:Array.from(bytes),mask:editMask?Array.from(editMask.bytes):null})))),n=>n.toString(16).padStart(2,'0')).join('') : '';
      const importReceiptKey = 'history_import_v1:' + (importingBin ? 'bin:' : 'active:') + currentUser.id + ':' + id;
      if (importing) {
       const importedRow = await db.prepare(`SELECT * FROM ${importingBin ? 'local_generation_recycle_bin' : 'local_generation_history'} WHERE id = ? AND user_id = ?`).bind(id,currentUser.id).first<any>();
       if (importedRow) {
        const receipt = await db.prepare('SELECT value FROM settings WHERE key = ?').bind(importReceiptKey).first<{value:string}>();
        const proof = parseStoredJson(receipt?.value,null);
        const currentRowProof = JSON.stringify(importedRow);
        if (!proof || proof.request !== importFingerprint || proof.row !== currentRowProof) return error('History import identity conflict; local source retained',409);
        const original = await env.BUCKET.get(importedRow.image_key);
        if (!original || !equalBytes(new Uint8Array(await new Response(original.body).arrayBuffer()),bytes)) return error('History import asset conflict; local source retained',409);
        const storedMask=await env.BUCKET.get(localHistoryEditMaskKey(currentUser.id,id));
        if ((storedMask && (!editMask || !equalBytes(new Uint8Array(await new Response(storedMask.body).arrayBuffer()),editMask.bytes))) || (!storedMask && editMask)) return error('History import mask conflict; local source retained',409);
        return json({item:{...mapLocalHistoryRow(importedRow),...(importingBin?{movedAt:importedRow.moved_at,imageUrl:`/api/local-history/recycle-bin/${encodeURIComponent(id)}/image`}:{})},replayed:true});
       }
      }
      const binConflict = await db.prepare('SELECT id FROM local_generation_recycle_bin WHERE id = ? OR (user_id = ? AND external_source = ? AND external_id = ?)').bind(id,currentUser.id,body.externalSource || existing?.external_source || null,body.externalId || existing?.external_id || null).first();
      const activeOwner = await db.prepare('SELECT user_id FROM local_generation_history WHERE id = ?').bind(id).first<{user_id:string}>();
      if (binConflict || (activeOwner && (importing || activeOwner.user_id !== currentUser.id))) return error('History identity conflict',409);
      if (lockedExisting) imageKey=lockedExisting.image_key;
      else await env.BUCKET.put(imageKey, exactArrayBuffer(bytes), { httpMetadata: { contentType: imageType } });
      const editMaskKey = localHistoryEditMaskKey(currentUser.id, id);
      if (editMask && !lockedExisting) {
        await env.BUCKET.put(editMaskKey, exactArrayBuffer(editMask.bytes), { httpMetadata: { contentType: editMask.contentType } });
      }
      const createdAt = Number.isFinite(Number(body.createdAt)) ? Number(body.createdAt) : Date.now();
      let artistDictionary: ReadonlySet<string> | null = null;
      try {
        artistDictionary = await loadArtistUsageDictionary(env);
        if (existing && artistDictionary) await recordArtistHistory(db, currentUser.id, existing, artistDictionary);
      } catch (cause) { console.error('画师统计暂不可用，历史保存继续', cause); }
      await db.prepare(`
        INSERT ${importing ? '' : 'OR REPLACE '}INTO ${importingBin ? 'local_generation_recycle_bin' : 'local_generation_history'} (
          id, user_id, image_key, image_type, prompt, negative_prompt, params,
          base_prompt, subject_prompt, modules, structure_version,
          source_chain_id, source_chain_name, source_chain_type, is_favorite, favorite_at, created_at,
          external_source, external_id${importingBin ? ',moved_at,move_nonce' : ''}
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?${importingBin ? ',?,?' : ''})
      `).bind(
        id, currentUser.id, imageKey, imageType, body.prompt || '', body.negativePrompt || '',
        JSON.stringify(normalizedParams), body.basePrompt || '', body.subjectPrompt || '', JSON.stringify(body.modules || []),
        hasStructuredInput ? 1 : 0,
        body.sourceChainId || null, body.sourceChainName || null, body.sourceChainType || null,
        isFavorite ? 1 : 0, favoriteAt,
        createdAt,
        // INSERT OR REPLACE 是整行删除重插：外部来源行（st-chatu8 索引）重存时必须回填，
        // 否则外链被抹掉、图片指向不存在的 R2 对象
        body.externalSource || existing?.external_source || null,
        body.externalId || existing?.external_id || null,
        ...(importingBin ? [Number.isFinite(Number(body.movedAt)) ? Number(body.movedAt) : Date.now(),crypto.randomUUID()] : [])
      ).run();
      if (importing) {
       const importedRow = await db.prepare(`SELECT * FROM ${importingBin ? 'local_generation_recycle_bin' : 'local_generation_history'} WHERE id = ? AND user_id = ?`).bind(id,currentUser.id).first<any>();
       await db.prepare('INSERT INTO settings (key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').bind(importReceiptKey,JSON.stringify({request:importFingerprint,row:JSON.stringify(importedRow)})).run();
      }
      // 统计与提示词归属互不依赖；两支都完成后才继续清理资源、交付保存回执。
      await Promise.all([(async () => {
        try { if (artistDictionary) await recordArtistHistory(db, currentUser.id, {
          id, prompt: body.prompt || '', base_prompt: body.basePrompt || '', subject_prompt: body.subjectPrompt || '',
          params: normalizedParams, created_at: createdAt, source_chain_id: body.sourceChainId,
          external_source: body.externalSource || existing?.external_source,
        }, artistDictionary); }
        catch (cause) { console.error('画师统计写入失败，生成历史已保存', cause); }
      })(), (async () => {
        try {
          if (importing) return;
          // 重存同一条历史时，本次没命中也要清掉过期归属（INSERT OR REPLACE 会留下旧行）。
          if (linkHint) {
            await writePromptLibraryLinks(db, linkHint, id, createdAt);
            // 命中的库条目如果还没有封面，用最早关联到的那张图补上（手动换过的封面不动）。
            await syncPromptLibraryCover(db, (linkHint.meta?.sources || []).map(source => source.id));
          } else {
            await deletePromptLibraryLinksByHistory(db, id);
          }
        } catch (cause) {
          console.error('提示词库关联写入失败，生成历史已保存', cause);
        }
      })()]);
      if (existing?.image_key && existing.image_key !== imageKey) await deleteR2File(env, `/api/assets/${encodeURIComponent(existing.image_key)}`, db);
      if (!editMask && !lockedExisting) await env.BUCKET.delete(editMaskKey);
      const item = mapLocalHistoryRow({
        id, image_key: imageKey, prompt: body.prompt, negative_prompt: body.negativePrompt,
        params: JSON.stringify(normalizedParams), base_prompt: body.basePrompt, subject_prompt: body.subjectPrompt,
        modules: JSON.stringify(body.modules || []), structure_version: hasStructuredInput ? 1 : 0, source_chain_id: body.sourceChainId,
        source_chain_name: body.sourceChainName, source_chain_type: body.sourceChainType,
        is_favorite: isFavorite ? 1 : 0, favorite_at: favoriteAt,
        created_at: createdAt
      });
      if (importingBin) return json({item:{...item,imageUrl:`/api/local-history/recycle-bin/${encodeURIComponent(id)}/image`,movedAt:Number(body.movedAt)||Date.now()}});
      if (importingActive) return json({item});
      try { await archiveArtistSampleHistory(ctx, item, imageKey); }
      // 样张失败仍交付已保存的历史，前端仅重试入库，不能再次消费生成。
      catch (cause) { console.error('画师样张自动保存失败，生成历史已保留', cause); }
      try { await archivePromptLibraryCoverHistory(ctx, item, imageKey); }
      // 封面失败仍交付已保存的历史，前端仅重试写封面，不能再次消费生成。
      catch (cause) { console.error('提示词库封面自动写入失败，生成历史已保留', cause); }
      return json({ item });
      } finally { await releaseWrite(); }
    }

    if (path === '/api/local-history' && method === 'DELETE') {
      const result = await db.prepare('SELECT * FROM local_generation_history WHERE user_id = ?')
        .bind(currentUser.id).all<{id: string, image_key: string}>();
      return json(await deleteHistoryRows(result.results));
    }

    if (path === '/api/local-history/cleanup' && method === 'POST') {
      const body = await request.json() as any;
      let result: D1Result<{id: string, image_key: string}>;
      if (Number.isFinite(body.days)) {
        const cutoff = Date.now() - Math.max(1, Math.floor(body.days)) * 86400000;
        result = await db.prepare('SELECT * FROM local_generation_history WHERE user_id = ? AND created_at < ?')
          .bind(currentUser.id, cutoff).all<{id: string, image_key: string}>();
      } else {
        const requestedCount = body.keepCount ?? 1;
        if (!['number', 'string'].includes(typeof requestedCount) || !Number.isFinite(Number(requestedCount))) {
          return error('保留数量必须是有效数字', 400);
        }
        const keepCount = Math.min(Number.MAX_SAFE_INTEGER, Math.max(1, Math.floor(Number(requestedCount))));
        result = await db.prepare(`
          SELECT * FROM local_generation_history WHERE user_id = ?
          ORDER BY created_at DESC,id DESC LIMIT -1 OFFSET ?
        `).bind(currentUser.id, keepCount).all<{id: string, image_key: string}>();
      }
      return json(await deleteHistoryRows(result.results));
    }

    if (path === '/api/local-history/count-older' && method === 'GET') {
      const days = clampInt(url.searchParams.get('days'), 7, 1, 36500);
      const cutoff = Date.now() - days * 86400000;
      const result = await db.prepare('SELECT COUNT(*) AS count FROM local_generation_history WHERE user_id = ? AND created_at < ?')
        .bind(currentUser.id, cutoff).first<{count: number}>();
      return json({ count: Number(result?.count || 0) });
    }

    if (path === '/api/local-history/link-source' && method === 'POST') {
      if (currentUser.role === 'guest') return error('Forbidden', 403);
      const body = await request.json() as any;
      const rawIds = Array.isArray(body?.ids) ? body.ids : [];
      if (!rawIds.length || rawIds.length > 500 || rawIds.some((id: unknown) => typeof id !== 'string' || !id.trim() || id.length > 200)) {
        return error('历史记录 ID 无效（每批最多 500 项）', 400);
      }
      const ids: string[] = Array.from(new Set((rawIds as string[]).map(id => id.trim())));
      const sourceChainId = typeof body?.sourceChainId === 'string' ? body.sourceChainId.trim() : '';
      if (!sourceChainId || sourceChainId.length > 200) return error('目标风格串无效', 400);

      const chain = await db.prepare('SELECT id, name, type FROM chains WHERE id = ?')
        .bind(sourceChainId).first<{ id: string; name: string; type: string | null }>();
      if (!chain) return error('目标风格串不存在', 404);
      if ((chain.type || 'style') !== 'style') return error('只能添加到风格串', 400);

      // 保护系统托管来源（Roll 候选原图、画师样张、提示词库封面），避免破坏引用保护与统计隔离。
      const isSystemSource = (value: string | null | undefined) => {
        const text = String(value || '');
        return text.startsWith('style-roll:') || text.startsWith('roll:') || text.startsWith('artist-sample:') || text.startsWith('prompt-library-cover:');
      };
      const eligibleIds: string[] = [];
      const skippedIds: string[] = [];
      for (let offset = 0; offset < ids.length; offset += 99) {
        const slice = ids.slice(offset, offset + 99);
        const { results } = await db.prepare(`SELECT id, source_chain_id FROM local_generation_history WHERE user_id = ? AND id IN (${slice.map(() => '?').join(',')})`)
          .bind(currentUser.id, ...slice).all<{ id: string; source_chain_id: string | null }>();
        const found = new Map(results.map(row => [row.id, row]));
        for (const id of slice) {
          const row = found.get(id);
          if (!row || isSystemSource(row.source_chain_id)) skippedIds.push(id);
          else eligibleIds.push(id);
        }
      }

      let updatedCount = 0;
      for (let offset = 0; offset < eligibleIds.length; offset += 95) {
        const slice = eligibleIds.slice(offset, offset + 95);
        const result = await db.prepare(`
          UPDATE local_generation_history
          SET source_chain_id = ?, source_chain_name = ?, source_chain_type = 'style'
          WHERE user_id = ? AND id IN (${slice.map(() => '?').join(',')})
        `).bind(chain.id, chain.name, currentUser.id, ...slice).run();
        updatedCount += Number(result.meta?.changes || 0);
      }

      return json({
        updatedCount,
        skippedCount: skippedIds.length,
        updatedIds: eligibleIds,
        skippedIds,
        sourceChainId: chain.id,
        sourceChainName: chain.name,
        sourceChainType: 'style',
      });
    }

    if (path === '/api/local-history/unlink-source' && method === 'POST') {
      const { sourceChainId } = await request.json() as any;
      const result = await db.prepare(`
        UPDATE local_generation_history SET source_chain_id = NULL, source_chain_name = NULL, source_chain_type = NULL
        WHERE user_id = ? AND source_chain_id = ?
      `).bind(currentUser.id, sourceChainId).run();
      // 解除来源后这些图片不再归属于该库条目，关联一并清掉（仅限本人图片）。
      if (typeof sourceChainId === 'string' && sourceChainId) {
        await ensurePromptLibraryLinkSchema(db);
        await db.prepare(`DELETE FROM prompt_library_links
          WHERE chain_id = ? AND history_id IN (SELECT id FROM local_generation_history WHERE user_id = ?)`)
          .bind(sourceChainId, currentUser.id).run();
      }
      return json({ count: Number(result.meta?.changes || 0) });
    }

    const unlinkMatch = path.match(/^\/api\/local-history\/([^/]+)\/unlink$/);
    if (unlinkMatch && method === 'PUT') {
      const id = decodeURIComponent(unlinkMatch[1]);
      await db.prepare(`
        UPDATE local_generation_history SET source_chain_id = NULL, source_chain_name = NULL, source_chain_type = NULL
        WHERE id = ? AND user_id = ?
      `).bind(id, currentUser.id).run();
      // 单条解除视为放弃该图的库归属：清掉这张图的所有关联。
      await deletePromptLibraryLinksByHistory(db, id);
      const row = await db.prepare('SELECT * FROM local_generation_history WHERE id = ? AND user_id = ?')
        .bind(id, currentUser.id).first<any>();
      return json({ item: row ? mapLocalHistoryRow(row) : null });
    }

    const deleteMatch = path.match(/^\/api\/local-history\/([^/]+)$/);
    if (deleteMatch && method === 'GET') {
      const id = decodeURIComponent(deleteMatch[1]);
      const row = await db.prepare('SELECT * FROM local_generation_history WHERE id = ? AND user_id = ?')
        .bind(id, currentUser.id).first<any>();
      return row ? json({ item: mapLocalHistoryRow(row) }) : error('History item not found', 404);
    }
    if (deleteMatch && method === 'DELETE') {
      const id = decodeURIComponent(deleteMatch[1]);
      const row = await db.prepare('SELECT * FROM local_generation_history WHERE id = ? AND user_id = ?')
        .bind(id, currentUser.id).first<{id: string, image_key: string}>();
      if (!row) return json({ success: true });
      const result = await deleteHistoryRows([row]);
      return json(result, result.skippedCount ? 409 : 200);
    }
    } finally {
      if (method !== 'GET' && path !== '/api/local-history/browse-page') {
        invalidateHistoryBrowseMeta(db, currentUser.id);
      }
    }
  }

  if (path === '/api/prompt-library-tags') {
    const key = `prompt_library_tags_v1:${currentUser.id}`;
    if (method === 'GET') {
      const row = await db.prepare('SELECT value FROM settings WHERE key = ?').bind(key).first<{ value: string }>();
      try { return json({ tags: row ? readPromptLibraryTagNames(JSON.parse(row.value)) : [] }); }
      catch { return error('组合分类目录读取失败', 500); }
    }
    if (method !== 'PUT') return error('Method not allowed', 405);
    if (currentUser.role === 'guest') return error('Forbidden', 403);
    const body = await request.json().catch(() => null) as { tags?: unknown } | null;
    let tags: string[];
    try { tags = readPromptLibraryTagNames(body?.tags); }
    catch { return error('组合分类目录无效', 400); }
    await db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').bind(key, JSON.stringify(tags)).run();
    return json({ tags });
  }

  // Inspiration boards and curated inspiration library
  // 未使用的标签落既有 settings 表，读取不创建记录，也不改图片或数据库结构。
  if (path === '/api/collection-tags') {
    const key = `collection_tags_v1:${currentUser.id}`;
    if (method === 'GET') {
      const row = await db.prepare('SELECT value FROM settings WHERE key = ?').bind(key).first<{ value: string }>();
      return json({ tags: normalizeCollectionTagNames(parseStoredJson(row?.value, [])) });
    }
    if (method !== 'PUT') return error('Method not allowed', 405);
    if (currentUser.role === 'guest') return error('Forbidden', 403);
    const body = await request.json().catch(() => null) as { tags?: unknown } | null;
    if (!Array.isArray(body?.tags) || body.tags.length > 1000 || body.tags.some(tag => typeof tag !== 'string' || tag.length > 200)) return error('标签目录无效', 400);
    const tags = normalizeCollectionTagNames(body.tags);
    await db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').bind(key, JSON.stringify(tags)).run();
    return json({ tags });
  }

  if (path.startsWith('/api/inspiration-boards') || path.startsWith('/api/inspirations')) {
    await ensureInspirationSchema(db);
  }

  let boardSnapshot: Awaited<ReturnType<typeof loadCollectionBoardTree>> | undefined;
  if (path.startsWith('/api/inspiration-boards')) {
    try { boardSnapshot = await loadCollectionBoardTree(db, currentUser.id); }
    catch { return error('收藏夹目录无法读取，请保留现有数据并检查备份', 503); }
  }

  if (path === '/api/inspiration-boards' && method === 'GET') {
    return json({ items: boardSnapshot!.boards, treeRevision: boardSnapshot!.tree.revision });
  }
  if (path === '/api/inspiration-boards' && method === 'POST') {
    if (currentUser.role === 'guest') return error('Forbidden', 403);
    const body = await request.json() as any;
    const now = Date.now();
    const id = String(body.id || crypto.randomUUID());
    const name = String(body.name || '').trim().slice(0, 80);
    if (!name) return error('Board name is required', 400);
    if (!id.trim() || id.length > 200) return error('收藏夹 ID 无效', 400);
    const snapshot = boardSnapshot!;
    if (snapshot.boards.some(board => board.id === id)) return error('收藏夹 ID 已存在', 409);
    const board = { id, userId: currentUser.id, name, color: String(body.color || '#6366f1'), sortOrder: Number(body.sortOrder || 0), createdAt: now, updatedAt: now };
    const next = { revision: snapshot.tree.revision + 1, parents: { ...snapshot.tree.parents, [id]: body.parentId ?? null } };
    try { readCollectionBoardTree(JSON.stringify(next), [...snapshot.boards, board]); }
    catch { return error('收藏夹上级无效，不能指向自身、后代或其他用户的收藏夹', 400); }
    const conflict = await commitCollectionBoardTree(db, snapshot, next, [db.prepare(`INSERT INTO inspiration_boards (id, user_id, name, color, sort_order, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)`)
      .bind(id, currentUser.id, name, board.color, board.sortOrder, now, now)]);
    if (conflict) return conflict;
    return json({ item: { ...board, parentId: next.parents[id] }, treeRevision: next.revision });
  }
  const boardMatch = path.match(/^\/api\/inspiration-boards\/([^/]+)$/);
  if (boardMatch && method === 'PUT') {
    if (currentUser.role === 'guest') return error('Forbidden', 403);
    const id = decodeURIComponent(boardMatch[1]);
    const body = await request.json() as any;
    const snapshot = boardSnapshot!;
    const current = snapshot.boards.find(board => board.id === id);
    if (!current) return error('Not Found', 404);
    const next = { revision: snapshot.tree.revision + 1, parents: { ...snapshot.tree.parents, ...(body.parentId !== undefined ? { [id]: body.parentId } : {}) } };
    try { readCollectionBoardTree(JSON.stringify(next), snapshot.boards); }
    catch { return error('收藏夹上级无效，不能指向自身、后代或其他用户的收藏夹', 400); }
    const conflict = await commitCollectionBoardTree(db, snapshot, next, [db.prepare('UPDATE inspiration_boards SET name = ?, color = ?, sort_order = ?, updated_at = ? WHERE id = ? AND user_id = ?')
      .bind(
        typeof body.name === 'string' && body.name.trim() ? body.name.trim().slice(0, 80) : current.name,
        typeof body.color === 'string' ? body.color : current.color,
        Number.isFinite(body.sortOrder) ? Number(body.sortOrder) : current.sortOrder,
        Date.now(), id, currentUser.id,
      )]);
    if (conflict) return conflict;
    return json({ success: true, treeRevision: next.revision });
  }
  if (boardMatch && method === 'DELETE') {
    if (currentUser.role === 'guest') return error('Forbidden', 403);
    const id = decodeURIComponent(boardMatch[1]);
    const snapshot = boardSnapshot!;
    const board = snapshot.boards.find(item => item.id === id);
    if (!board) return error('Not Found', 404);
    const built = buildInspirationSetStatements({ removeBoardIds: [id] })!;
    const next = removeCollectionBoardTreeNode(snapshot.tree, id);
    const conflict = await commitCollectionBoardTree(db, snapshot, next, [
      db.prepare(`UPDATE inspirations SET ${built.assignments.join(', ')}, updated_at = ? WHERE user_id = ? AND
        (board_id = ? OR EXISTS (SELECT 1 FROM json_each(${storedCollectionBoardIds}) WHERE value = ?))`)
        .bind(...built.values, Date.now(), currentUser.id, id, id),
      db.prepare('DELETE FROM inspiration_boards WHERE id = ? AND user_id = ?').bind(id, currentUser.id),
    ]);
    if (conflict) return conflict;
    return json({ success: true, treeRevision: next.revision });
  }

  const updateInspirationFields = async (id: string, updates: any) => {
    const built = buildInspirationSetStatements(updates);
    if (!built) return 0;
    const result = await db.prepare(`UPDATE inspirations SET ${built.assignments.join(', ')}, updated_at = ? WHERE id = ? AND user_id = ?`)
      .bind(...built.values, Date.now(), id, currentUser.id).run();
    return Number(result.meta?.changes || 0);
  };

  const deleteInspirationAsset = async (item: any) => {
    try {
      if (item.image_key) {
        await deleteR2File(env, `/api/assets/${encodeURIComponent(item.image_key)}`, db);
      } else if (item.image_url) {
        await deleteR2File(env, item.image_url, db);
      }
    } catch (cause) { console.error('收藏原图清理失败', item.id, cause); }
  };

  const inspirationImageMatch = path.match(/^\/api\/inspirations\/([^/]+)\/image$/);
  if (inspirationImageMatch && method === 'GET') {
    const id = decodeURIComponent(inspirationImageMatch[1]);
    const row = await db.prepare('SELECT image_key, image_type FROM inspirations WHERE id = ?').bind(id).first<any>();
    if (!row?.image_key || !env.BUCKET) return error('Inspiration image not found', 404);
    const object = await env.BUCKET.get(row.image_key);
    if (!object) return error('Inspiration image file not found', 404);
    const headers = new Headers();
    object.writeHttpMetadata(headers);
    headers.set('Content-Type', row.image_type || headers.get('Content-Type') || 'image/png');
    headers.set('etag', object.httpEtag);
    headers.set('Cache-Control', 'private, max-age=31536000, immutable');
    return new Response(object.body, { headers });
  }

  if (path === '/api/inspirations' && method === 'GET') {
    const sourceType = url.searchParams.get('sourceType');
    const sourceId = url.searchParams.get('sourceId');
    if ((url.searchParams.has('sourceType') || url.searchParams.has('sourceId')) && (!['pixiv', 'danbooru'].includes(sourceType || '') || !sourceId || sourceId.length > 100)) return error('无效的图片来源', 400);
    const result = sourceType && sourceId
      ? await db.prepare('SELECT * FROM inspirations WHERE user_id = ? AND source_type = ? AND source_id = ? ORDER BY is_pinned DESC, created_at DESC').bind(currentUser.id, sourceType, sourceId).all<any>()
      : await db.prepare('SELECT * FROM inspirations ORDER BY is_pinned DESC, created_at DESC').all<any>();
    return json(result.results.map(mapInspirationRow));
  }
  if (path === '/api/inspirations' && method === 'POST') {
    if (currentUser.role === 'guest') return error('Forbidden', 403);
    const body = await request.json() as any;
    const id = String(body.id || crypto.randomUUID());
    const existing = await db.prepare('SELECT id, user_id, board_id, analysis FROM inspirations WHERE id = ?').bind(id).first<any>();
    if (/^agent-[a-f0-9]{64}$/.test(id)) {
      if (existing) return existing.user_id === currentUser.id ? json({ id, replayed: true }) : error('操作 ID 冲突', 409);
    }
    if (existing && existing.user_id !== currentUser.id) return error('Permission Denied', 403);
    const invalidBoards = await validateCollectionBoardUpdates(db, currentUser.id, body);
    if (invalidBoards) return error(invalidBoards, 400);
    const collection = applyCollectionBoardUpdates({ boardId: existing?.board_id || undefined, analysis: parseStoredJson(existing?.analysis, {}) } as Inspiration, body);
    const now = Number(body.createdAt || Date.now());
    let imageUrl = body.imageUrl || null;
    let imageKey: string | null = null;
    let imageType: string | null = null;
    if (body.sourceType === 'history' && body.sourceId) {
      const history = await db.prepare('SELECT image_key, image_type FROM local_generation_history WHERE id = ? AND user_id = ?')
        .bind(String(body.sourceId), currentUser.id).first<any>();
      if (history?.image_key) {
        imageKey = history.image_key;
        imageType = history.image_type || 'image/png';
        imageUrl = null;
      }
    }
    if (imageUrl && String(imageUrl).startsWith('data:')) {
      try { imageUrl = await processImageUpload(env, imageUrl, 'inspirations', id, currentUser); }
      catch (e: any) { return error(e.message, 413); }
    }
    // 同 ID 保存可能等待上传；冲突更新按落库时的归属计算，不回写上传前的旧快照。
    const memberships = buildInspirationSetStatements({
      boardId: body.boardId, boardIds: body.boardIds, addBoardIds: body.addBoardIds || [], removeBoardIds: body.removeBoardIds,
      analysis: body.analysis,
    })!;
    const replacedColumns = ['user_id', 'username', 'title', 'image_url', 'image_key', 'image_type', 'prompt', 'negative_prompt', 'params',
      'notes', 'tags', 'source_type', 'source_id', 'source_url', 'rating', 'is_pinned', 'archived', 'last_used_at', 'use_count', 'parent_id', 'created_at', 'updated_at'];
    const saved = await db.prepare(`INSERT INTO inspirations (
      id, user_id, username, title, image_url, image_key, image_type, prompt, negative_prompt, params,
      board_id, notes, tags, source_type, source_id, source_url, rating, is_pinned, archived,
      last_used_at, use_count, parent_id, analysis, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET ${replacedColumns.map(column => `${column} = excluded.${column}`).join(', ')}, ${memberships.assignments.join(', ')}
    WHERE inspirations.user_id = excluded.user_id`)
      .bind(
        id, currentUser.id, currentUser.username, String(body.title || '未命名灵感').slice(0, 160), imageUrl, imageKey, imageType,
        String(body.prompt || ''), String(body.negativePrompt || ''), body.params ? JSON.stringify(body.params) : null,
        collection.boardId || null, String(body.notes || ''), JSON.stringify(Array.isArray(body.tags) ? body.tags.slice(0, 80) : []),
        body.sourceType || 'other', body.sourceId || null,
        // 外链只接受 https，防止 javascript: 等任意 scheme 入库后渲染为 <a href>
        typeof body.sourceUrl === 'string' && /^https:\/\//i.test(body.sourceUrl) ? body.sourceUrl : null,
        Math.max(0, Math.min(5, Math.floor(Number(body.rating) || 0))), body.isPinned ? 1 : 0, body.archived ? 1 : 0,
        body.lastUsedAt || null, Number.isFinite(Number(body.useCount)) ? Number(body.useCount) : 0, body.parentId || null, JSON.stringify(collection.analysis), now,
        Number.isFinite(Number(body.updatedAt)) ? Number(body.updatedAt) : now,
        ...memberships.values,
      ).run();
    if (Number(saved.meta?.changes) === 0) return error('Permission Denied', 403);
    const row = await db.prepare('SELECT * FROM inspirations WHERE id = ?').bind(id).first<any>();
    return json({ success: true, id, item: mapInspirationRow(row) });
  }
  if (path === '/api/inspirations/bulk-update' && method === 'POST') {
    if (currentUser.role === 'guest') return error('Forbidden', 403);
    const body = await request.json() as any;
    const ids = Array.from(new Set((Array.isArray(body.ids) ? body.ids : []).slice(0, 500).map((id: any) => String(id)).filter(Boolean))) as string[];
    // 同一组字段更新 N 条：一次构建 SET 子句，db.batch 单往返执行，替代 N 次串行 UPDATE
    const updates = body.updates || {};
    const invalidBoards = await validateCollectionBoardUpdates(db, currentUser.id, updates);
    if (invalidBoards) return error(invalidBoards, 400);
    const built = buildInspirationSetStatements(updates);
    if (!built || !ids.length) return json({ success: true, updatedCount: 0 });
    const results = await db.batch(ids.map(id =>
      db.prepare(`UPDATE inspirations SET ${built.assignments.join(', ')}, updated_at = ? WHERE id = ? AND user_id = ?`)
        .bind(...built.values, Date.now(), id, currentUser.id)));
    const updatedCount = results.reduce((sum, result) => sum + Number((result.meta as any)?.changes || 0), 0);
    return json({ success: true, updatedCount });
  }
  if (path === '/api/inspirations/bulk-delete' && method === 'POST') {
    if (currentUser.role === 'guest') return error('Forbidden', 403);
    const body = await request.json() as any;
    const ids = Array.from(new Set((Array.isArray(body.ids) ? body.ids : []).slice(0, 500).map((id: any) => String(id)).filter(Boolean))) as string[];
    // 分块 IN 查询（D1 单查询绑定参数上限）+ 批量 DELETE，替代 N 次 SELECT + N 次 DELETE 的串行往返
    const rows: any[] = [];
    for (let index = 0; index < ids.length; index += 90) {
      const chunk = ids.slice(index, index + 90);
      const found = await db.prepare(`SELECT * FROM inspirations WHERE id IN (${chunk.map(() => '?').join(',')})`).bind(...chunk).all<any>();
      rows.push(...found.results);
    }
    const valid = rows.filter(item => currentUser.role === 'admin' || item.user_id === currentUser.id);
    if (valid.length) {
      await db.batch(valid.map(item => db.prepare('DELETE FROM inspirations WHERE id = ?').bind(item.id)));
      const urls = valid
        .map(item => item.image_key ? `/api/assets/${encodeURIComponent(item.image_key)}` : item.image_url)
        .filter((value): value is string => typeof value === 'string' && value.length > 0);
      if (urls.length) {
        try { await deleteR2Files(env, urls, db, { tolerateDeleteErrors: true }); }
        catch (cause) { console.error('收藏批量原图清理失败', cause); }
      }
    }
    return json({ success: true, deletedCount: valid.length });
  }
  const inspirationUseMatch = path.match(/^\/api\/inspirations\/([^/]+)\/use$/);
  if (inspirationUseMatch && method === 'POST') {
    const id = decodeURIComponent(inspirationUseMatch[1]);
    await db.prepare('UPDATE inspirations SET use_count = COALESCE(use_count, 0) + 1, last_used_at = ?, updated_at = ? WHERE id = ?')
      .bind(Date.now(), Date.now(), id).run();
    return json({ success: true });
  }
  const inspirationMatch = path.match(/^\/api\/inspirations\/([^/]+)$/);
  if (inspirationMatch && method === 'GET') {
    const id = decodeURIComponent(inspirationMatch[1]);
    const row = await db.prepare('SELECT * FROM inspirations WHERE id = ? AND user_id = ?')
      .bind(id, currentUser.id).first<any>();
    return row ? json({ item: mapInspirationRow(row) }) : error('Inspiration item not found', 404);
  }
  if (inspirationMatch && method === 'PUT') {
    if (currentUser.role === 'guest') return error('Forbidden', 403);
    const id = decodeURIComponent(inspirationMatch[1]);
    const item = await db.prepare('SELECT user_id FROM inspirations WHERE id = ?').bind(id).first<any>();
    if (!item) return error('Not Found', 404);
    if (item.user_id !== currentUser.id && currentUser.role !== 'admin') return error('Permission Denied', 403);
    const updates = await request.json() as any;
    if (currentUser.role === 'admin' && item.user_id !== currentUser.id) {
      const ownerId = item.user_id;
      const statements: string[] = [];
      const values: any[] = [];
      if (typeof updates.title === 'string') { statements.push('title = ?'); values.push(updates.title.slice(0, 160)); }
      if (typeof updates.prompt === 'string') { statements.push('prompt = ?'); values.push(updates.prompt); }
      if (typeof updates.negativePrompt === 'string') { statements.push('negative_prompt = ?'); values.push(updates.negativePrompt); }
      if (statements.length) await db.prepare(`UPDATE inspirations SET ${statements.join(', ')}, updated_at = ? WHERE id = ? AND user_id = ?`).bind(...values, Date.now(), id, ownerId).run();
    } else {
      const invalidBoards = await validateCollectionBoardUpdates(db, currentUser.id, updates);
      if (invalidBoards) return error(invalidBoards, 400);
      await updateInspirationFields(id, updates);
    }
    return json({ success: true });
  }
  if (inspirationMatch && method === 'DELETE') {
    if (currentUser.role === 'guest') return error('Forbidden', 403);
    const id = decodeURIComponent(inspirationMatch[1]);
    const item = await db.prepare('SELECT * FROM inspirations WHERE id = ?').bind(id).first<any>();
    if (!item) return json({ success: true });
    if (item.user_id !== currentUser.id && currentUser.role !== 'admin') return error('Permission Denied', 403);
    await db.prepare('DELETE FROM inspirations WHERE id = ?').bind(id).run();
    await deleteInspirationAsset(item);
    return json({ success: true });
  }

  return null;
}
