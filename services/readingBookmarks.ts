import { useSyncExternalStore } from 'react';
import { createUuid } from './id';

export type ReadingBookmarkScope = 'list' | 'history' | 'inspiration' | 'content-library' | 'roll';

export interface ReadingBookmarkEntry<TState = Record<string, unknown>> {
  id: string;
  scope: ReadingBookmarkScope;
  kind: 'auto' | 'manual';
  label: string;
  anchorId: string;
  previewImage?: string;
  summary?: string;
  state: TState;
  createdAt: number;
  updatedAt: number;
}

export interface ReadingBookmarkDraft<TState = Record<string, unknown>> {
  label: string;
  anchorId: string;
  previewImage?: string;
  summary?: string;
  state: TState;
}

interface ScopeBucket {
  auto: ReadingBookmarkEntry | null;
  manual: ReadingBookmarkEntry[];
}

interface BookmarkStoreData {
  version: 1;
  scopes: Partial<Record<ReadingBookmarkScope, ScopeBucket>>;
}

export const READING_BOOKMARKS_STORAGE_KEY = 'nai_reading_bookmarks_v1';
const MAX_MANUAL_BOOKMARKS_PER_SCOPE = 30;
const AUTO_BOOKMARK_ID = 'auto';

const EMPTY_BUCKET: ScopeBucket = Object.freeze({ auto: null, manual: [] });

const isValidScope = (value: unknown): value is ReadingBookmarkScope =>
  value === 'list'
  || value === 'history'
  || value === 'inspiration'
  || value === 'content-library'
  || value === 'roll';

const normalizeEntry = (raw: unknown, scope: ReadingBookmarkScope, kind: 'auto' | 'manual'): ReadingBookmarkEntry | null => {
  if (!raw || typeof raw !== 'object') return null;
  const item = raw as Partial<ReadingBookmarkEntry>;
  const anchorId = typeof item.anchorId === 'string' ? item.anchorId.trim() : '';
  if (!anchorId) return null;
  const label = typeof item.label === 'string' && item.label.trim() ? item.label.trim().slice(0, 80) : anchorId.slice(0, 40);
  const now = Date.now();
  return {
    id: kind === 'auto' ? AUTO_BOOKMARK_ID : (typeof item.id === 'string' && item.id.trim() ? item.id.trim() : createUuid()),
    scope,
    kind,
    label,
    anchorId,
    previewImage: typeof item.previewImage === 'string' && item.previewImage ? item.previewImage : undefined,
    summary: typeof item.summary === 'string' && item.summary.trim() ? item.summary.trim().slice(0, 80) : undefined,
    state: item.state && typeof item.state === 'object' ? (item.state as Record<string, unknown>) : {},
    createdAt: Number.isFinite(item.createdAt) ? Number(item.createdAt) : now,
    updatedAt: Number.isFinite(item.updatedAt) ? Number(item.updatedAt) : now,
  };
};

const readStoreFromStorage = (): BookmarkStoreData => {
  if (typeof window === 'undefined') return { version: 1, scopes: {} };
  try {
    const raw = window.localStorage.getItem(READING_BOOKMARKS_STORAGE_KEY);
    if (!raw) return { version: 1, scopes: {} };
    const parsed = JSON.parse(raw) as Partial<BookmarkStoreData>;
    if (!parsed || typeof parsed !== 'object' || !parsed.scopes || typeof parsed.scopes !== 'object') {
      return { version: 1, scopes: {} };
    }
    const scopes: Partial<Record<ReadingBookmarkScope, ScopeBucket>> = {};
    for (const [key, bucket] of Object.entries(parsed.scopes)) {
      if (!isValidScope(key) || !bucket || typeof bucket !== 'object') continue;
      const auto = normalizeEntry((bucket as ScopeBucket).auto, key, 'auto');
      const manualRaw = Array.isArray((bucket as ScopeBucket).manual) ? (bucket as ScopeBucket).manual : [];
      const manual: ReadingBookmarkEntry[] = [];
      const seenIds = new Set<string>();
      for (const item of manualRaw) {
        const normalized = normalizeEntry(item, key, 'manual');
        if (!normalized || seenIds.has(normalized.id)) continue;
        seenIds.add(normalized.id);
        manual.push(normalized);
        if (manual.length >= MAX_MANUAL_BOOKMARKS_PER_SCOPE) break;
      }
      scopes[key] = { auto, manual };
    }
    return { version: 1, scopes };
  } catch {
    return { version: 1, scopes: {} };
  }
};

let storeData: BookmarkStoreData = readStoreFromStorage();
let storageListenerAttached = false;
const listeners = new Set<() => void>();

const emitChange = () => {
  listeners.forEach(listener => listener());
};

const persistStore = (next: BookmarkStoreData) => {
  storeData = next;
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(READING_BOOKMARKS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // 忽略隐私模式或配额异常，保持内存态可用
    }
  }
  emitChange();
};

const ensureStorageSync = () => {
  if (storageListenerAttached || typeof window === 'undefined') return;
  storageListenerAttached = true;
  window.addEventListener('storage', event => {
    if (event.key !== READING_BOOKMARKS_STORAGE_KEY) return;
    storeData = readStoreFromStorage();
    emitChange();
  });
};

const getBucket = (scope: ReadingBookmarkScope): ScopeBucket => storeData.scopes[scope] || EMPTY_BUCKET;

const updateBucket = (scope: ReadingBookmarkScope, updater: (bucket: ScopeBucket) => ScopeBucket) => {
  const current = getBucket(scope);
  const nextBucket = updater(current);
  if (nextBucket === current) return;
  persistStore({
    version: 1,
    scopes: {
      ...storeData.scopes,
      [scope]: nextBucket,
    },
  });
};

const safeSerialize = (value: unknown): string => {
  try {
    return JSON.stringify(value ?? {});
  } catch {
    return '';
  }
};

export const subscribeReadingBookmarks = (listener: () => void) => {
  ensureStorageSync();
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};

export const getReadingBookmarksSnapshot = (scope: ReadingBookmarkScope): ScopeBucket => getBucket(scope);

export const useReadingBookmarks = <TState = Record<string, unknown>>(scope: ReadingBookmarkScope): {
  auto: ReadingBookmarkEntry<TState> | null;
  manual: ReadingBookmarkEntry<TState>[];
} => {
  const bucket = useSyncExternalStore(
    subscribeReadingBookmarks,
    () => getReadingBookmarksSnapshot(scope),
    () => EMPTY_BUCKET,
  );
  return bucket as { auto: ReadingBookmarkEntry<TState> | null; manual: ReadingBookmarkEntry<TState>[] };
};

/** 更新某页面的「上次看到」自动书签；相同锚点与状态时不重复写入。 */
export const saveAutoReadingBookmark = <TState = Record<string, unknown>>(
  scope: ReadingBookmarkScope,
  draft: ReadingBookmarkDraft<TState>,
): void => {
  const anchorId = String(draft.anchorId || '').trim();
  if (!anchorId) return;
  const label = String(draft.label || '').trim().slice(0, 80) || anchorId.slice(0, 40);
  const summary = typeof draft.summary === 'string' && draft.summary.trim() ? draft.summary.trim().slice(0, 80) : undefined;
  const previewImage = draft.previewImage || undefined;
  const current = getBucket(scope).auto;
  if (
    current
    && current.anchorId === anchorId
    && current.label === label
    && current.summary === summary
    && current.previewImage === previewImage
    && safeSerialize(current.state) === safeSerialize(draft.state)
  ) {
    return;
  }
  const now = Date.now();
  const nextAuto: ReadingBookmarkEntry = {
    id: AUTO_BOOKMARK_ID,
    scope,
    kind: 'auto',
    label,
    anchorId,
    previewImage,
    summary,
    state: (draft.state ?? {}) as Record<string, unknown>,
    createdAt: current?.createdAt || now,
    updatedAt: now,
  };
  updateBucket(scope, bucket => ({ ...bucket, auto: nextAuto }));
};

/** 新增一条手动书签（同锚点且同筛选状态已存在时更新时间戳并置顶，避免重复堆叠）。 */
export const addManualReadingBookmark = <TState = Record<string, unknown>>(
  scope: ReadingBookmarkScope,
  draft: ReadingBookmarkDraft<TState>,
): ReadingBookmarkEntry<TState> | null => {
  const anchorId = String(draft.anchorId || '').trim();
  if (!anchorId) return null;
  const label = String(draft.label || '').trim().slice(0, 80) || anchorId.slice(0, 40);
  const summary = typeof draft.summary === 'string' && draft.summary.trim() ? draft.summary.trim().slice(0, 80) : undefined;
  const previewImage = draft.previewImage || undefined;
  const serializedState = safeSerialize(draft.state);
  const now = Date.now();
  let saved: ReadingBookmarkEntry | null = null;

  updateBucket(scope, bucket => {
    const existingIndex = bucket.manual.findIndex(
      item => item.anchorId === anchorId && safeSerialize(item.state) === serializedState,
    );
    if (existingIndex >= 0) {
      const existing = bucket.manual[existingIndex];
      saved = {
        ...existing,
        label,
        previewImage,
        summary,
        state: (draft.state ?? {}) as Record<string, unknown>,
        updatedAt: now,
      };
      const rest = bucket.manual.filter((_, index) => index !== existingIndex);
      return { ...bucket, manual: [saved, ...rest] };
    }
    saved = {
      id: createUuid(),
      scope,
      kind: 'manual',
      label,
      anchorId,
      previewImage,
      summary,
      state: (draft.state ?? {}) as Record<string, unknown>,
      createdAt: now,
      updatedAt: now,
    };
    return {
      ...bucket,
      manual: [saved, ...bucket.manual].slice(0, MAX_MANUAL_BOOKMARKS_PER_SCOPE),
    };
  });

  return saved as ReadingBookmarkEntry<TState> | null;
};

/** 卡片悬停快捷书签开关：已存在该锚点的手动书签则移除，否则新增。 */
export const toggleCardReadingBookmark = <TState = Record<string, unknown>>(
  scope: ReadingBookmarkScope,
  draft: ReadingBookmarkDraft<TState>,
): { added: boolean; entry: ReadingBookmarkEntry<TState> | null } => {
  const anchorId = String(draft.anchorId || '').trim();
  if (!anchorId) return { added: false, entry: null };
  const bucket = getBucket(scope);
  const existing = bucket.manual.find(item => item.anchorId === anchorId);
  if (existing) {
    removeReadingBookmark(scope, existing.id);
    return { added: false, entry: null };
  }
  const entry = addManualReadingBookmark(scope, draft);
  return { added: Boolean(entry), entry };
};

export const renameReadingBookmark = (scope: ReadingBookmarkScope, id: string, nextLabel: string): void => {
  const trimmed = String(nextLabel || '').trim().slice(0, 80);
  if (!trimmed) return;
  updateBucket(scope, bucket => {
    if (!bucket.manual.some(item => item.id === id)) return bucket;
    return {
      ...bucket,
      manual: bucket.manual.map(item => (item.id === id ? { ...item, label: trimmed, updatedAt: Date.now() } : item)),
    };
  });
};

export const removeReadingBookmark = (scope: ReadingBookmarkScope, id: string): void => {
  updateBucket(scope, bucket => {
    if (id === AUTO_BOOKMARK_ID) {
      if (!bucket.auto) return bucket;
      return { ...bucket, auto: null };
    }
    const nextManual = bucket.manual.filter(item => item.id !== id);
    if (nextManual.length === bucket.manual.length) return bucket;
    return { ...bucket, manual: nextManual };
  });
};

export const resetReadingBookmarksForTest = (): void => {
  storeData = readStoreFromStorage();
  emitChange();
};

/** 确定性字符串洗牌（用于风格串等随机浏览书签复现）。 */
export const shuffleBySeed = <T,>(items: readonly T[], getKey: (item: T) => string, seed: string): T[] => {
  const score = (id: string) => {
    const input = `${seed}:${id}`;
    let h = 2166136261;
    for (let i = 0; i < input.length; i++) {
      h ^= input.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  };
  return [...items].sort((a, b) => score(getKey(a)) - score(getKey(b)));
};
