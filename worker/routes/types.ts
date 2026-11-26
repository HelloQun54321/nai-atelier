// Shared types and helpers for the worker route modules.
// Original definitions lived in worker/index.ts before the domain split;
// names and behavior are unchanged.

// Add missing D1 type definitions locally
export interface D1Result<T = unknown> {
  results: T[];
  success: boolean;
  error?: string;
  meta: any;
}

export interface D1PreparedStatement {
  bind(...values: any[]): D1PreparedStatement;
  first<T = unknown>(colName?: string): Promise<T | null>;
  run<T = unknown>(): Promise<D1Result<T>>;
  all<T = unknown>(): Promise<D1Result<T>>;
  raw<T = unknown>(): Promise<T[]>;
}

export interface D1Database {
  prepare(query: string): D1PreparedStatement;
  dump(): Promise<ArrayBuffer>;
  batch<T = unknown>(statements: D1PreparedStatement[]): Promise<D1Result<T>[]>;
  exec<T = unknown>(query: string): Promise<D1Result<T>>;
}

// R2 Type Definitions
export interface R2ObjectBody {
  body: ReadableStream;
  writeHttpMetadata(headers: Headers): void;
  httpEtag: string;
}

export interface R2Bucket {
    put(key: string, body: ReadableStream | ArrayBuffer | string, options?: any): Promise<any>;
    get(key: string): Promise<R2ObjectBody | null>;
    delete(key: string): Promise<void>;
}

export interface Env {
  ASSETS: { fetch: (request: Request) => Promise<Response> };
  DB?: D1Database;
  BUCKET?: R2Bucket; // R2 Binding
  R2_PUBLIC_URL?: string; // Kept for legacy compatibility if needed
  LOCAL_HISTORY_ENABLED?: string;
  PERSONAL_MODE_ENABLED?: string;
  LAN_ACCESS_PIN?: string;
  LAN_ACCESS_SECRET?: string;
  AITAG_LOCAL_PROXY_URL?: string;
  DANBOORU_LOCAL_PROXY_URL?: string;
  TAG_DICTIONARY_LOCAL_ORIGIN?: string;
  // GUEST_PASSCODE removed, now stored in DB
}

export interface WorkerContext {
  waitUntil(promise: Promise<any>): void;
}

export const json = (data: any, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(data), {
    headers: { 'Content-Type': 'application/json', ...headers },
    status 
  });

export const error = (msg: string, status = 500) =>
  new Response(JSON.stringify({ error: msg }), { headers: { 'Content-Type': 'application/json' }, status });

export const clampInt = (value: string | null, fallback: number, min: number, max: number) => {
  const parsed = Number.parseInt(value || '', 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
};

export const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

export async function addColumnIfMissing(db: D1Database, statement: string) {
  try { await db.prepare(statement).run(); }
  catch (error) {
    // 旧库重复初始化只忽略已存在列；磁盘、权限与 SQL 错误必须交给调用方。
    if (!(error instanceof Error) || !/duplicate column name\s*:/i.test(error.message)) throw error;
  }
}

export function parseStoredJson(value: string | null | undefined, fallback: any) {
  try { return value ? JSON.parse(value) : fallback; } catch { return fallback; }
}

export const MAX_MANAGED_IMAGE_BYTES = 12 * 1024 * 1024;

// Shared context handed to every route handler. The fields mirror the
// variables that the original fetch() body closed over.
export interface RouteContext {
  request: Request;
  env: Env;
  url: URL;
  path: string;
  method: string;
  db: D1Database;
  currentUser: any;
  initDB: () => Promise<void>;
  ctx?: WorkerContext;
}

// Full initial database schema (originally const INIT_SQL in worker/index.ts).
export const INIT_SQL = `
CREATE TABLE IF NOT EXISTS local_generation_recycle_bin (
 id TEXT PRIMARY KEY, user_id TEXT NOT NULL, image_key TEXT NOT NULL, image_type TEXT DEFAULT 'image/png',
 prompt TEXT DEFAULT '', negative_prompt TEXT DEFAULT '', params TEXT DEFAULT '{}',
 base_prompt TEXT DEFAULT '', subject_prompt TEXT DEFAULT '', modules TEXT DEFAULT '[]', structure_version INTEGER NOT NULL DEFAULT 0,
 source_chain_id TEXT, source_chain_name TEXT, source_chain_type TEXT, external_source TEXT, external_id TEXT,
 is_favorite INTEGER NOT NULL DEFAULT 0, favorite_at INTEGER, created_at INTEGER NOT NULL, moved_at INTEGER NOT NULL, move_nonce TEXT
);
CREATE INDEX IF NOT EXISTS idx_history_bin_moved ON local_generation_recycle_bin(user_id,moved_at DESC,id DESC);
CREATE INDEX IF NOT EXISTS idx_history_bin_created ON local_generation_recycle_bin(user_id,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_history_bin_image_key ON local_generation_recycle_bin(image_key);
CREATE UNIQUE INDEX IF NOT EXISTS idx_history_bin_external ON local_generation_recycle_bin(user_id,external_source,external_id);

  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    username TEXT UNIQUE NOT NULL,
    password TEXT NOT NULL,
    role TEXT DEFAULT 'user',
    created_at INTEGER
  );
  CREATE TABLE IF NOT EXISTS chains (
    id TEXT PRIMARY KEY,
    user_id TEXT, 
    username TEXT, 
    type TEXT DEFAULT 'style',
    name TEXT NOT NULL,
    description TEXT,
    tags TEXT,
    preview_image TEXT,
    base_prompt TEXT DEFAULT '',
    negative_prompt TEXT DEFAULT '',
    modules TEXT DEFAULT '[]',
    params TEXT DEFAULT '{}',
    variable_values TEXT DEFAULT '{}',
    guest_hidden INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER,
    updated_at INTEGER
  );
  CREATE INDEX IF NOT EXISTS idx_chains_preview_image ON chains(preview_image);
  CREATE TABLE IF NOT EXISTS artists (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    image_url TEXT,
    preview_url TEXT,
    benchmarks TEXT
  );
  CREATE TABLE IF NOT EXISTS inspirations (
    id TEXT PRIMARY KEY,
    user_id TEXT,
    username TEXT,
    title TEXT NOT NULL,
    image_url TEXT,
    prompt TEXT,
    negative_prompt TEXT DEFAULT '',
    params TEXT,
    board_id TEXT,
    notes TEXT DEFAULT '',
    tags TEXT DEFAULT '[]',
    source_type TEXT,
    source_id TEXT,
    source_url TEXT,
    rating INTEGER NOT NULL DEFAULT 0,
    is_pinned INTEGER NOT NULL DEFAULT 0,
    archived INTEGER NOT NULL DEFAULT 0,
    last_used_at INTEGER,
    use_count INTEGER NOT NULL DEFAULT 0,
    parent_id TEXT,
    analysis TEXT DEFAULT '{}',
    image_key TEXT,
    image_type TEXT,
    created_at INTEGER,
    updated_at INTEGER
  );
  CREATE INDEX IF NOT EXISTS idx_inspirations_image_key ON inspirations(image_key);
  CREATE INDEX IF NOT EXISTS idx_inspirations_image_url ON inspirations(image_url);
  CREATE INDEX IF NOT EXISTS idx_inspirations_source_url ON inspirations(source_url);
  CREATE INDEX IF NOT EXISTS idx_inspirations_source_type_id ON inspirations(source_type, source_id);
  CREATE TABLE IF NOT EXISTS inspiration_boards (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    name TEXT NOT NULL,
    color TEXT DEFAULT '#6366f1',
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT
  );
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
  );
  CREATE INDEX IF NOT EXISTS idx_local_history_user_created
    ON local_generation_history(user_id, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_local_history_image_key
    ON local_generation_history(image_key);
  CREATE TABLE IF NOT EXISTS vibe_assets (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    source_hash TEXT NOT NULL UNIQUE,
    original_key TEXT,
    original_type TEXT,
    thumbnail_key TEXT,
    thumbnail_type TEXT,
    default_strength REAL NOT NULL DEFAULT 0.6,
    archived INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS vibe_encodings (
    id TEXT PRIMARY KEY,
    vibe_id TEXT NOT NULL,
    model TEXT NOT NULL,
    model_key TEXT NOT NULL,
    information_extracted REAL NOT NULL,
    encoding_key TEXT NOT NULL,
    encoding_hash TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    parameters TEXT,
    information_known INTEGER NOT NULL DEFAULT 1,
    UNIQUE(vibe_id, model, information_extracted)
  );
  CREATE TABLE IF NOT EXISTS vibe_encoding_variants (
    id TEXT PRIMARY KEY,
    vibe_id TEXT NOT NULL,
    model TEXT NOT NULL,
    model_key TEXT NOT NULL,
    information_extracted REAL NOT NULL,
    encoding_key TEXT NOT NULL,
    encoding_hash TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    parameters TEXT,
    information_known INTEGER NOT NULL DEFAULT 1,
    parameter_key TEXT NOT NULL,
    UNIQUE(vibe_id, model, parameter_key)
  );
  CREATE VIEW IF NOT EXISTS vibe_encodings_all AS
    SELECT id, vibe_id, model, model_key, information_extracted, encoding_key, encoding_hash, created_at, parameters, information_known FROM vibe_encodings
    UNION ALL
    SELECT id, vibe_id, model, model_key, information_extracted, encoding_key, encoding_hash, created_at, parameters, information_known FROM vibe_encoding_variants;
  CREATE TABLE IF NOT EXISTS vibe_groups (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    slots TEXT NOT NULL DEFAULT '[]',
    normalize_strengths INTEGER NOT NULL DEFAULT 1,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS character_reference_assets (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    source_hash TEXT NOT NULL UNIQUE,
    original_key TEXT NOT NULL,
    original_type TEXT NOT NULL,
    thumbnail_key TEXT,
    thumbnail_type TEXT,
    default_strength REAL NOT NULL DEFAULT 0.6,
    default_fidelity REAL NOT NULL DEFAULT 0.6,
    archived INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS local_usage_events (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    category TEXT NOT NULL,
    action TEXT NOT NULL,
    target TEXT,
    amount INTEGER NOT NULL DEFAULT 0,
    value REAL,
    meta TEXT DEFAULT '{}',
    created_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_local_usage_events_user_created
    ON local_usage_events(user_id, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_local_usage_events_category
    ON local_usage_events(user_id, category, action, created_at);
  CREATE TABLE IF NOT EXISTS prompt_library_links (
    history_id TEXT NOT NULL,
    chain_id TEXT NOT NULL,
    kind TEXT NOT NULL,
    chain_name TEXT,
    matched_length INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    PRIMARY KEY (history_id, chain_id)
  );
  CREATE INDEX IF NOT EXISTS idx_prompt_library_links_chain ON prompt_library_links(chain_id, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_prompt_library_links_history ON prompt_library_links(history_id);
`;
