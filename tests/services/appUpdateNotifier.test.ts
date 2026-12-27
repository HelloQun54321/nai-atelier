// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  latestPublishedRelease,
  LOCAL_RELEASE_ATOM_PATH,
  parseReleasesAtom,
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
    delete window.atelierShell;
    vi.unstubAllGlobals();
  });

  it.each(['arm64', 'x64'])('macOS %s 仅提示有同架构安装包的官方发布', async arch => {
    window.atelierShell = { platform: 'darwin', arch, setProgress: vi.fn(), onCommand: vi.fn() };
    resetAppUpdateNoticeForTest();
    const other = arch === 'arm64' ? 'x64' : 'arm64';
    const releases = [
      makeRelease('v1.280.0', [{ name: 'NAI-Atelier-Setup-1.280.0-x64.exe' }]),
      makeRelease('v1.279.0', [{ name: `NAI-Atelier-1.279.0-mac-${other}.dmg` }]),
      makeRelease('v1.278.0', [{ name: `NAI-Atelier-1.278.0-mac-${arch}.zip.sha256` }]),
      makeRelease('v1.277.0', [], { assets: [{ name: `NAI-Atelier-1.277.0-mac-${arch}.dmg`, browser_download_url: 'https://example.org/other.dmg' }] }),
      makeRelease('v1.276.0', [{ name: `NAI-Atelier-1.276.0-mac-${arch}.${arch === 'arm64' ? 'dmg' : 'zip'}` }]),
    ];
    const fetchImpl = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => releases });
    const next = await checkAppUpdate({ fetchImpl });
    expect(next.channel).toBe('mac-' + arch);
    expect(next.latestVersion).toBe('1.276.0');
    expect(next.releaseUrl).toBe(RELEASE_PAGE + '/tag/v1.276.0');
    expect(next.downloadUrl).toBe('');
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

  it('falls back to official releases.atom when GitHub API returns 403 rate limit', async () => {
    const atomXml = `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <entry>
    <updated>2026-12-13T04:00:00Z</updated>
    <link rel="alternate" type="text/html" href="${RELEASE_PAGE}/tag/v1.281.0"/>
    <content type="html">&lt;ul&gt;&lt;li&gt;&lt;strong&gt;图生图升级&lt;/strong&gt;：支持轻量画板&lt;/li&gt;&lt;/ul&gt;</content>
  </entry>
  <entry>
    <updated>2026-12-12T04:00:00Z</updated>
    <link rel="alternate" type="text/html" href="${RELEASE_PAGE}/tag/android-v2.0.0"/>
    <content type="html">&lt;p&gt;Android only&lt;/p&gt;</content>
  </entry>
</feed>`;
    const parsed = parseReleasesAtom(atomXml);
    expect(parsed).toHaveLength(2);
    expect(parsed[0].tag_name).toBe('v1.281.0');
    expect(parsed[0].body).toContain('- 图生图升级：支持轻量画板');

    const fetchMock = vi.fn()
      .mockResolvedValueOnce({
        ok: false,
        status: 403,
        headers: { get: (k: string) => (k.toLowerCase() === 'x-ratelimit-remaining' ? '0' : null) },
        text: async () => '{"message":"API rate limit exceeded"}',
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: { get: () => null },
        text: async () => atomXml,
      });

    const result = await checkAppUpdate({ silent: false, force: true, fetchImpl: fetchMock as unknown as typeof fetch });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[1][0]).toBe(LOCAL_RELEASE_ATOM_PATH);
    expect(result.phase).toBe('available');
    expect(result.latestVersion).toBe('1.281.0');
    expect(result.releaseNotes).toContain('图生图升级');
    expect(result.errorMessage).toBe('');
  });

  it('shows a human-readable rate limit error when both API and Atom fallback fail', async () => {
    const resetUnix = Math.floor((Date.now() + 8 * 60 * 1000) / 1000);
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({
        ok: false,
        status: 403,
        headers: {
          get: (k: string) => {
            const lower = k.toLowerCase();
            if (lower === 'x-ratelimit-remaining') return '0';
            if (lower === 'x-ratelimit-reset') return String(resetUnix);
            return null;
          },
        },
        text: async () => '{"message":"API rate limit exceeded"}',
      })
      .mockResolvedValueOnce({
        ok: false,
        status: 502,
        headers: { get: () => null },
      });

    await expect(
      checkAppUpdate({ silent: false, force: true, fetchImpl: fetchMock as unknown as typeof fetch }),
    ).rejects.toThrow(/GitHub 接口限流.*约 \d+ 分钟后恢复/);
    expect(getAppUpdateNoticeSnapshot().phase).toBe('error');
    expect(getAppUpdateNoticeSnapshot().errorMessage).toMatch(/GitHub 接口限流/);
  });
});
