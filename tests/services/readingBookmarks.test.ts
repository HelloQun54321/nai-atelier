// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import {
  addManualReadingBookmark,
  getReadingBookmarksSnapshot,
  READING_BOOKMARKS_STORAGE_KEY,
  removeReadingBookmark,
  renameReadingBookmark,
  resetReadingBookmarksForTest,
  saveAutoReadingBookmark,
  shuffleBySeed,
  subscribeReadingBookmarks,
  toggleCardReadingBookmark,
} from '../../services/readingBookmarks';

describe('readingBookmarks service', () => {
  beforeEach(() => {
    localStorage.clear();
    resetReadingBookmarksForTest();
  });

  it('persists auto and manual bookmarks per scope with deduplication and rename/delete', () => {
    saveAutoReadingBookmark('list', {
      label: '赛博霓虹',
      anchorId: 'chain-1',
      previewImage: '/api/assets/c1.png',
      summary: '全部',
      state: { folder: '*', sortOption: 'updated_desc' },
    });

    const autoSnap = getReadingBookmarksSnapshot('list');
    expect(autoSnap.auto?.anchorId).toBe('chain-1');
    expect(autoSnap.auto?.label).toBe('赛博霓虹');
    expect(getReadingBookmarksSnapshot('history').auto).toBeNull();

    const first = addManualReadingBookmark('list', {
      label: '赛博霓虹',
      anchorId: 'chain-1',
      state: { folder: '*', sortOption: 'updated_desc' },
    });
    expect(first).not.toBeNull();
    // 相同锚点+筛选状态不重复堆叠
    addManualReadingBookmark('list', {
      label: '赛博霓虹-更新',
      anchorId: 'chain-1',
      state: { folder: '*', sortOption: 'updated_desc' },
    });
    expect(getReadingBookmarksSnapshot('list').manual).toHaveLength(1);
    expect(getReadingBookmarksSnapshot('list').manual[0].label).toBe('赛博霓虹-更新');

    renameReadingBookmark('list', first!.id, '重点参考位置');
    expect(getReadingBookmarksSnapshot('list').manual[0].label).toBe('重点参考位置');

    removeReadingBookmark('list', 'auto');
    expect(getReadingBookmarksSnapshot('list').auto).toBeNull();

    removeReadingBookmark('list', first!.id);
    expect(getReadingBookmarksSnapshot('list').manual).toHaveLength(0);
  });

  it('toggles card bookmarks cleanly and isolates scopes', () => {
    const added = toggleCardReadingBookmark('history', {
      label: '第 3 页',
      anchorId: 'hist-99',
      state: { page: 3 },
    });
    expect(added.added).toBe(true);
    expect(getReadingBookmarksSnapshot('history').manual).toHaveLength(1);

    const removed = toggleCardReadingBookmark('history', {
      label: '第 3 页',
      anchorId: 'hist-99',
      state: { page: 3 },
    });
    expect(removed.added).toBe(false);
    expect(getReadingBookmarksSnapshot('history').manual).toHaveLength(0);
  });

  it('syncs across tabs via storage event', () => {
    let notified = 0;
    const unsub = subscribeReadingBookmarks(() => { notified++; });
    try {
      const payload = {
        version: 1,
        scopes: {
          inspiration: {
            auto: null,
            manual: [{
              id: 'bm-remote',
              scope: 'inspiration',
              kind: 'manual',
              label: '远端窗口书签',
              anchorId: 'work-7',
              state: { collection: 'all' },
              createdAt: 1000,
              updatedAt: 2000,
            }],
          },
        },
      };
      localStorage.setItem(READING_BOOKMARKS_STORAGE_KEY, JSON.stringify(payload));
      window.dispatchEvent(new StorageEvent('storage', { key: READING_BOOKMARKS_STORAGE_KEY }));
      expect(notified).toBeGreaterThan(0);
      expect(getReadingBookmarksSnapshot('inspiration').manual[0]?.label).toBe('远端窗口书签');
    } finally {
      unsub();
    }
  });

  it('produces deterministic random order with shuffleBySeed', () => {
    const items = Array.from({ length: 25 }, (_, i) => ({ id: `id-${i}` }));
    const a = shuffleBySeed(items, x => x.id, 'seed-alpha').map(x => x.id);
    const b = shuffleBySeed(items, x => x.id, 'seed-alpha').map(x => x.id);
    const c = shuffleBySeed(items, x => x.id, 'seed-beta').map(x => x.id);
    expect(a).toEqual(b);
    expect(a).not.toEqual(c);
  });
});
