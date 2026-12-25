import {
  createComicBook,
  DEFAULT_COMIC_BOOK_ID,
  DEFAULT_COMIC_BOOK_TITLE,
  type ComicBook,
} from './comicBookshelf';
import { createInitialComicDraft } from './comicGeometry';
import { loadComicDraft, normalizeComicDraft } from './comicStorage';

const LOCAL_BOOKSHELF_KEY = 'nai_comic_bookshelf_v1';
const LOCAL_ACTIVE_POINTER_KEY = 'nai_comic_bookshelf_active_v1';
const CROSS_TAB_CHANNEL_NAME = 'nai_comic_studio_sync_v1';
const CROSS_TAB_STORAGE_KEY = 'nai_comic_studio_sync_ping_v1';

/** 当前标签页/窗口唯一标识（用于过滤自身发出的跨标签页广播） */
export const COMIC_TAB_ID = `tab_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;

export type ComicCrossTabEvent =
  | { type: 'book-saved'; bookId: string; revision: number; updatedAt: number; tabId?: string }
  | { type: 'book-deleted'; bookId: string; tabId?: string }
  | { type: 'templates-changed'; updatedAt: number; tabId?: string }
  | { type: 'assets-changed'; updatedAt: number; tabId?: string };

export interface ComicBookConflictInfo {
  code: 'revision_conflict' | 'history_reference_target_recycled';
  latestBook?: ComicBook;
  currentRevision?: number;
  message: string;
}

export type ComicBookExpectedRevision = number | undefined | (() => number | undefined);

export interface ComicBookSaveOptions {
  expectedRevision?: ComicBookExpectedRevision;
  forceOverwrite?: boolean;
}

export interface ComicBookSaveResult {
  ok: boolean;
  book: ComicBook;
  syncedToServer: boolean;
  conflict?: ComicBookConflictInfo;
  error?: string;
}

interface CrossTabEnvelope {
  eventId: string;
  tabId: string;
  event: ComicCrossTabEvent;
}

type CrossTabListener = (event: ComicCrossTabEvent) => void;

const crossTabListeners = new Set<CrossTabListener>();
const seenEventIds = new Set<string>();
const seenEventOrder: string[] = [];
const MAX_SEEN_EVENT_IDS = 120;
let crossTabSeq = 0;
let sharedBroadcastChannel: BroadcastChannel | null = null;
let transportInitialized = false;

// 已确认落盘的快照指纹（排除 updatedAt/revision），用于跳过内容完全相同的冗余 PUT
const lastConfirmedSnapshots = new Map<string, { revision: number; fingerprint: string }>();

// 每本书本客户端写队列内最近一次成功确认的 revision，以及尚未处理的排队写任务信息。
// 连续保存同源捕获到旧 revision 时，出队可沿本客户端已确认进度自动推进，避免同标签页自撞 409。
const bookKnownRevisionMap = new Map<string, number>();
const bookPendingWriteCount = new Map<string, number>();
const bookQueuedTailRevision = new Map<string, number | undefined>();

const resolveExpectedRevision = (input: ComicBookExpectedRevision): number | undefined => {
  let value: unknown = input;
  if (typeof input === 'function') {
    try {
      value = input();
    } catch {
      return undefined;
    }
  }
  return typeof value === 'number' && Number.isSafeInteger(value) ? value : undefined;
};

const recordSeenEventId = (eventId: string): boolean => {
  if (!eventId) return true;
  if (seenEventIds.has(eventId)) return false;
  seenEventIds.add(eventId);
  seenEventOrder.push(eventId);
  while (seenEventOrder.length > MAX_SEEN_EVENT_IDS) {
    const oldest = seenEventOrder.shift();
    if (oldest) seenEventIds.delete(oldest);
  }
  return true;
};

const handleIncomingEnvelope = (raw: unknown): void => {
  if (!raw || typeof raw !== 'object') return;
  const envelope = raw as Partial<CrossTabEnvelope>;
  if (!envelope.event || typeof envelope.event !== 'object') return;
  const senderTabId = typeof envelope.tabId === 'string' ? envelope.tabId : envelope.event.tabId;
  if (senderTabId && senderTabId === COMIC_TAB_ID) return;
  if (envelope.eventId && !recordSeenEventId(envelope.eventId)) return;

  const evt = envelope.event as ComicCrossTabEvent;
  if (evt.type === 'book-saved' || evt.type === 'book-deleted') {
    const known = lastConfirmedSnapshots.get(evt.bookId);
    if (evt.type === 'book-deleted' || (known && known.revision !== evt.revision)) {
      lastConfirmedSnapshots.delete(evt.bookId);
    }
    // 其他标签页已改写/删除该书：失效本客户端已知 revision，后续保存必须按真实版本校验，绝不静默覆盖外部改动。
    bookKnownRevisionMap.delete(evt.bookId);
  }

  for (const listener of crossTabListeners) {
    try {
      listener(evt);
    } catch {
      // 单个监听器异常不应阻塞其余监听器
    }
  }
};

const ensureCrossTabTransport = (): void => {
  if (transportInitialized) return;
  transportInitialized = true;

  if (typeof BroadcastChannel !== 'undefined') {
    try {
      sharedBroadcastChannel = new BroadcastChannel(CROSS_TAB_CHANNEL_NAME);
      sharedBroadcastChannel.onmessage = (msg: MessageEvent) => {
        handleIncomingEnvelope(msg?.data);
      };
    } catch {
      sharedBroadcastChannel = null;
    }
  }

  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('storage', (ev: StorageEvent) => {
      if (ev.key !== CROSS_TAB_STORAGE_KEY || !ev.newValue) return;
      try {
        handleIncomingEnvelope(JSON.parse(ev.newValue));
      } catch {
        // 忽略损坏的跨标签页 ping
      }
    });
  }
};

/** 向同一浏览器其他标签页/窗口广播漫画工坊变更事件（双通道：BroadcastChannel + storage fallback）。 */
export const broadcastComicCrossTabEvent = (event: ComicCrossTabEvent): void => {
  const stampedEvent: ComicCrossTabEvent = { ...event, tabId: COMIC_TAB_ID };
  const eventId = `${COMIC_TAB_ID}:${Date.now()}:${++crossTabSeq}`;
  const envelope: CrossTabEnvelope = {
    eventId,
    tabId: COMIC_TAB_ID,
    event: stampedEvent,
  };
  recordSeenEventId(eventId);
  ensureCrossTabTransport();

  if (sharedBroadcastChannel) {
    try {
      sharedBroadcastChannel.postMessage(envelope);
    } catch {
      // 忽略已关闭或不支持的 BroadcastChannel
    }
  }

  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(CROSS_TAB_STORAGE_KEY, JSON.stringify(envelope));
    } catch {
      // 忽略存储配额限制
    }
  }
};

/** 订阅其他标签页/窗口的漫画工坊变更事件（自动过滤当前标签页自身事件）。 */
export const subscribeComicCrossTabEvents = (listener: CrossTabListener): (() => void) => {
  ensureCrossTabTransport();
  crossTabListeners.add(listener);
  return () => {
    crossTabListeners.delete(listener);
  };
};

/** 计算作品内容指纹（忽略 revision 与 updatedAt，用于去重冗余 PUT）。 */
export const computeComicBookFingerprint = (book: ComicBook): string => {
  const payload = {
    id: book.id,
    title: book.title,
    description: book.description || '',
    pages: book.pages,
    ...(book.meta ? { meta: book.meta } : {}),
  };
  return JSON.stringify(payload);
};

/** 清空内存中的已确认保存指纹（供切换账户或测试重置使用）。 */
export const clearComicBookshelfSnapshots = (): void => {
  lastConfirmedSnapshots.clear();
  bookKnownRevisionMap.clear();
  bookPendingWriteCount.clear();
  bookQueuedTailRevision.clear();
};

const normalizeBook = (raw: ComicBook): ComicBook => {
  const pages = Array.isArray(raw.pages) && raw.pages.length > 0
    ? raw.pages.map(p => normalizeComicDraft(p))
    : [createInitialComicDraft()];
  return {
    ...raw,
    id: raw.id,
    title: raw.title?.trim() || DEFAULT_COMIC_BOOK_TITLE,
    description: raw.description || '',
    pages,
    revision: Number.isSafeInteger(raw.revision) ? raw.revision : 0,
    createdAt: Number.isFinite(raw.createdAt) ? raw.createdAt : Date.now(),
    updatedAt: Number.isFinite(raw.updatedAt) ? raw.updatedAt : Date.now(),
  };
};

export const readLocalBookshelfCache = (): ComicBook[] => {
  try {
    if (typeof localStorage === 'undefined') return [];
    const text = localStorage.getItem(LOCAL_BOOKSHELF_KEY);
    if (!text) return [];
    const parsed = JSON.parse(text);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(Boolean).map(item => normalizeBook(item as ComicBook));
  } catch {
    return [];
  }
};

export const writeLocalBookshelfCache = (books: ComicBook[]): void => {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(LOCAL_BOOKSHELF_KEY, JSON.stringify(books));
  } catch {
    // 忽略浏览器配额异常
  }
};

/** 安全合并单部作品到本地缓存（先重读最新缓存，避免覆盖其他标签页刚修改的其他作品）。 */
export const upsertBookInLocalCache = (book: ComicBook): ComicBook[] => {
  const latest = readLocalBookshelfCache();
  const idx = latest.findIndex(item => item.id === book.id);
  const next = idx >= 0
    ? latest.map((item, i) => (i === idx ? book : item))
    : [book, ...latest];
  next.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  writeLocalBookshelfCache(next);
  return next;
};

/** 安全从本地缓存移除单部作品（先重读最新缓存，避免覆盖其他标签页新增/修改的作品）。 */
export const removeBookFromLocalCache = (bookId: string): ComicBook[] => {
  const latest = readLocalBookshelfCache();
  const next = latest.filter(item => item.id !== bookId);
  writeLocalBookshelfCache(next);
  return next;
};

export const readActiveBookPointer = (): { bookId?: string; pageId?: string } => {
  try {
    if (typeof localStorage === 'undefined') return {};
    const text = localStorage.getItem(LOCAL_ACTIVE_POINTER_KEY);
    if (!text) return {};
    const parsed = JSON.parse(text);
    return {
      bookId: typeof parsed?.bookId === 'string' ? parsed.bookId : undefined,
      pageId: typeof parsed?.pageId === 'string' ? parsed.pageId : undefined,
    };
  } catch {
    return {};
  }
};

export const writeActiveBookPointer = (bookId: string, pageId: string): void => {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(LOCAL_ACTIVE_POINTER_KEY, JSON.stringify({ bookId, pageId }));
  } catch {
    // 忽略存储异常
  }
};

export const createDefaultSketchbook = (): ComicBook => {
  const initialDraft = loadComicDraft();
  return createComicBook(DEFAULT_COMIC_BOOK_TITLE, [initialDraft], {
    id: DEFAULT_COMIC_BOOK_ID,
    description: '默认随手创作与单页草稿合集',
  });
};

let pendingWrite: Promise<void> = Promise.resolve();

/** 将作品写入串行排队，确保同一页的保存/删除按发起顺序提交，避免旧请求覆盖新状态。 */
function enqueueWrite<T>(write: () => Promise<T>): Promise<T> {
  const next = pendingWrite.then(write);
  pendingWrite = next.then(() => {}, () => {});
  return next;
}

export const comicBookshelfService = {
  /** 从后端 D1 加载书架；后端未重启或离线时自动降级本地缓存并保证自带「速写单页集」。 */
  loadBooks: async (): Promise<{ books: ComicBook[]; syncedToServer: boolean }> => {
    try {
      const response = await fetch('/api/comic-books', { cache: 'no-store' });
      if (response.ok) {
        const data = await response.json() as { books?: ComicBook[] };
        const serverBooks = Array.isArray(data.books) ? data.books.map(normalizeBook) : [];
        if (serverBooks.length > 0) {
          for (const b of serverBooks) {
            lastConfirmedSnapshots.set(b.id, {
              revision: b.revision,
              fingerprint: computeComicBookFingerprint(b),
            });
            bookKnownRevisionMap.set(b.id, b.revision);
          }
          writeLocalBookshelfCache(serverBooks);
          return { books: serverBooks, syncedToServer: true };
        }
        // D1 尚无作品：把本地已有草稿或缓存迁入默认「速写单页集」并持久化到 D1
        const cached = readLocalBookshelfCache();
        const seedBooks = cached.length > 0 ? cached : [createDefaultSketchbook()];
        const savedList: ComicBook[] = [];
        for (const book of seedBooks) {
          const saved = await comicBookshelfService.saveBook(book);
          savedList.push(saved.book);
        }
        writeLocalBookshelfCache(savedList);
        return { books: savedList, syncedToServer: true };
      }
    } catch {
      // 网络不可达或测试环境回落本地缓存
    }

    const cached = readLocalBookshelfCache();
    if (cached.length > 0) {
      return { books: cached, syncedToServer: false };
    }
    const fallback = [createDefaultSketchbook()];
    writeLocalBookshelfCache(fallback);
    return { books: fallback, syncedToServer: false };
  },

  saveBook: (
    book: ComicBook,
    options: ComicBookSaveOptions = {},
  ): Promise<ComicBookSaveResult> => {
    const bookId = book.id;
    const expectedInput = options.expectedRevision;
    const capturedExpected = resolveExpectedRevision(expectedInput);
    const knownBeforeQueue = bookKnownRevisionMap.get(bookId);
    const pendingBeforeQueue = bookPendingWriteCount.get(bookId) ?? 0;
    const tailBeforeQueue = bookQueuedTailRevision.get(bookId);
    const followsQueuedWrite = pendingBeforeQueue > 0
      && capturedExpected !== undefined
      && (capturedExpected === knownBeforeQueue || capturedExpected === tailBeforeQueue);

    bookPendingWriteCount.set(bookId, pendingBeforeQueue + 1);
    bookQueuedTailRevision.set(bookId, capturedExpected);

    return enqueueWrite(async () => {
      try {
        const normalized = normalizeBook(book);
        const fingerprint = computeComicBookFingerprint(normalized);
        const liveExpected = typeof expectedInput === 'function'
          ? resolveExpectedRevision(expectedInput)
          : capturedExpected;
        let expectedRevision = liveExpected ?? capturedExpected;
        if (followsQueuedWrite && expectedRevision !== undefined) {
          const known = bookKnownRevisionMap.get(normalized.id);
          if (known !== undefined && known > expectedRevision) {
            expectedRevision = known;
          }
        }
        const forceOverwrite = options.forceOverwrite === true;

        // 内容与最近一次服务端确认快照完全一致且未要求强制覆盖时，跳过冗余网络请求
        if (!forceOverwrite) {
          const confirmed = lastConfirmedSnapshots.get(normalized.id);
          if (
            confirmed
            && confirmed.fingerprint === fingerprint
            && (expectedRevision === undefined || expectedRevision === confirmed.revision)
          ) {
            return {
              ok: true,
              book: { ...normalized, revision: confirmed.revision },
              syncedToServer: true,
            };
          }
        }

        const hasConcurrencyOpts = expectedRevision !== undefined || forceOverwrite;
        const requestBody = hasConcurrencyOpts
          ? {
            book: normalized,
            ...(expectedRevision !== undefined ? { expectedRevision } : {}),
            ...(forceOverwrite ? { forceOverwrite: true } : {}),
          }
          : normalized;

        try {
          const headers: Record<string, string> = { 'Content-Type': 'application/json' };
          if (expectedRevision !== undefined) {
            headers['X-Expected-Revision'] = String(expectedRevision);
          }
          const response = await fetch(`/api/comic-books/${encodeURIComponent(normalized.id)}`, {
            method: 'PUT',
            headers,
            body: JSON.stringify(requestBody),
          });
          if (response.ok) {
            const data = await response.json() as { book?: ComicBook };
            const saved = data.book ? normalizeBook(data.book) : normalized;
            lastConfirmedSnapshots.set(saved.id, {
              revision: saved.revision,
              fingerprint: computeComicBookFingerprint(saved),
            });
            bookKnownRevisionMap.set(saved.id, saved.revision);
            upsertBookInLocalCache(saved);
            broadcastComicCrossTabEvent({
              type: 'book-saved',
              bookId: saved.id,
              revision: saved.revision,
              updatedAt: saved.updatedAt,
            });
            return { ok: true, book: saved, syncedToServer: true };
          }
          if (response.status === 409) {
            const err = await response.json().catch(() => ({})) as {
              error?: string;
              code?: string;
              currentRevision?: number;
              latestBook?: ComicBook;
            };
            const code: ComicBookConflictInfo['code'] = err.code === 'revision_conflict'
              ? 'revision_conflict'
              : 'history_reference_target_recycled';
            const message = err.error || (code === 'revision_conflict'
              ? '该作品已在其他标签页或窗口更新，请同步最新内容或确认覆盖保存'
              : '漫画书架保存冲突');
            const latestBook = err.latestBook ? normalizeBook(err.latestBook) : undefined;
            return {
              ok: false,
              book: normalized,
              syncedToServer: false,
              conflict: {
                code,
                ...(latestBook ? { latestBook } : {}),
                ...(typeof err.currentRevision === 'number' ? { currentRevision: err.currentRevision } : {}),
                message,
              },
              error: message,
            };
          }
        } catch {
          // 回落本地缓存
        }
        upsertBookInLocalCache(normalized);
        return { ok: false, book: normalized, syncedToServer: false };
      } finally {
        const remaining = (bookPendingWriteCount.get(bookId) ?? 1) - 1;
        if (remaining > 0) {
          bookPendingWriteCount.set(bookId, remaining);
        } else {
          bookPendingWriteCount.delete(bookId);
          bookQueuedTailRevision.delete(bookId);
        }
      }
    });
  },

  deleteBook: async (bookId: string): Promise<boolean> => enqueueWrite(async () => {
    try {
      const response = await fetch(`/api/comic-books/${encodeURIComponent(bookId)}`, {
        method: 'DELETE',
      });
      if (response.ok || response.status === 404) {
        lastConfirmedSnapshots.delete(bookId);
        bookKnownRevisionMap.delete(bookId);
        removeBookFromLocalCache(bookId);
        broadcastComicCrossTabEvent({
          type: 'book-deleted',
          bookId,
        });
        return true;
      }
      return false;
    } catch {
      return false;
    }
  }),
};
