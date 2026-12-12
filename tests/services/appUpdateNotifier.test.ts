// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  latestPublishedRelease,
  RELEASE_PAGE,
  RELEASE_REPOSITORY,
} from '../../services/appReleases.mjs';
import {
  checkAppUpdate,
  getAppUpdateNoticeSnapshot,
  markAppUpdateSeen,
  resetAppUpdateNoticeForTest,
} from '../../services/appUpdateNotifier';

const makeRelease = (tag: string, assets: Array<{ name: string }> = [], patch: Record<string, unknown> = {}) => ({
  tag_name: tag,
  html_url: `${RELEASE_PAGE}/tag/${tag}`,
  published_at: '2026-12-12T10:00:00Z',
  body: `Release notes for ${tag}`,
  assets: assets.map(asset => ({
    name: asset.name,
    browser_download_url: `https://github.com/${RELEASE_REPOSITORY}/releases/download/${tag}/${asset.name}`,
  })),
  ...patch,
});

describe('appReleases multi-channel filtering', () => {
  it('isolates source, exe, and apk releases strictly by channel', () => {
    const releases = [
      makeRelease('v1.70.1', [{ name: 'NAI-Atelier-Setup-1.70.1-x64.exe' }]),
      makeRelease('v1.276.0', []),
      makeRelease('android-v1.5.0', [{ name: 'NAI-Atelier-1.5.0.apk' }]),
      makeRelease('v1.277.0', [{ name: 'NAI-Atelier-1.277.0.apk' }]),
    ];

    // Windows exe only sees releases with matching Windows installer
    expect(latestPublishedRelease(releases, true, 'exe')?.tag_name).toBe('v1.70.1');

    // Source accepts pure-text Release (no exe needed), ignores android-v* and apk-only releases
    expect(latestPublishedRelease(releases, true, 'source')?.tag_name).toBe('v1.276.0');

    // Android apk accepts both android-v* and v* releases that include an official .apk asset
    expect(latestPublishedRelease(releases, true, 'apk')?.tag_name).toBe('v1.277.0');
  });
});

describe('appUpdateNotifier', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    vi.stubGlobal('__APP_VERSION__', '1.275.0');
    resetAppUpdateNoticeForTest();
  });

  afterEach(() => {
    delete window.atelierUpdate;
    vi.unstubAllGlobals();
  });

  it('lights unread NEW notice on newer source release, clears on seen, and supports 304 ETag cache', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: { get: (k: string) => (k.toLowerCase() === 'etag' ? '"etag-1"' : null) },
        json: async () => [makeRelease('v1.276.0', [], { body: '新增多标签工作台' })],
      })
      .mockResolvedValueOnce({
        ok: false,
        status: 304,
        headers: { get: (k: string) => (k.toLowerCase() === 'etag' ? '"etag-1"' : null) },
      });

    const first = await checkAppUpdate({ silent: true, force: true, fetchImpl: fetchMock as unknown as typeof fetch });
    expect(first.channel).toBe('source');
    expect(first.latestVersion).toBe('1.276.0');
    expect(first.hasAvailableUpdate).toBe(true);
    expect(first.hasUnreadUpdate).toBe(true);
    expect(first.releaseNotes).toBe('新增多标签工作台');

    markAppUpdateSeen('1.276.0');
    expect(getAppUpdateNoticeSnapshot().hasUnreadUpdate).toBe(false);
    expect(getAppUpdateNoticeSnapshot().hasAvailableUpdate).toBe(true);

    // Silent check within 12h cooldown skips network call
    await checkAppUpdate({ silent: true, fetchImpl: fetchMock as unknown as typeof fetch });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // Forced silent check after clearing cooldown or explicit ETag test
    const stored = JSON.parse(localStorage.getItem('nai_app_update_notice_v1') || '{}');
    stored.lastCheckedAt = Date.now() - 13 * 60 * 60 * 1000;
    localStorage.setItem('nai_app_update_notice_v1', JSON.stringify(stored));
    resetAppUpdateNoticeForTest();

    const after304 = await checkAppUpdate({ silent: true, fetchImpl: fetchMock as unknown as typeof fetch });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(after304.latestVersion).toBe('1.276.0');
    expect(after304.hasUnreadUpdate).toBe(false);
  });

  it('silently ignores network failures during background auto-check', async () => {
    const failingFetch = vi.fn(async () => ({ ok: false, status: 403, headers: { get: () => null } }));
    const result = await checkAppUpdate({ silent: true, force: true, fetchImpl: failingFetch as unknown as typeof fetch });
    expect(result.errorMessage).toBe('');
    expect(result.hasUnreadUpdate).toBe(false);
  });
});
