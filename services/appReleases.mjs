// 只跟随已发布版本；Git 标签、开发提交和文档版本不会单独触发升级。
export const RELEASE_REPOSITORY = 'HelloQun54321/nai-atelier';
export const RELEASE_PAGE = `https://github.com/${RELEASE_REPOSITORY}/releases`;
export const RELEASE_API = `https://api.github.com/repos/${RELEASE_REPOSITORY}/releases`;

export function releaseVersion(value) {
  const match = /^v?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.exec(String(value));
  const parts = match?.slice(1).map(Number);
  return parts?.every(Number.isSafeInteger) ? parts : null;
}

/** 兼容标准 `vX.Y.Z` 与 Android 独立标签 `android-vX.Y.Z` 的版本号解析。 */
export function channelReleaseVersion(value, channel = 'exe') {
  const raw = String(value || '').trim();
  if (channel === 'apk') {
    const stripped = raw.replace(/^android-/i, '');
    return releaseVersion(stripped);
  }
  return releaseVersion(raw);
}

export function normalizeReleaseTagVersion(tagName, channel = 'exe') {
  const parts = channelReleaseVersion(tagName, channel);
  return parts ? parts.join('.') : '';
}

export function compareReleaseVersions(left, right) {
  const a = releaseVersion(left), b = releaseVersion(right);
  if (!a || !b) throw new Error('发行版本号无效');
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] > b[i] ? 1 : -1;
  return 0;
}

const isOfficialReleaseUrl = item =>
  item && typeof item.tag_name === 'string'
  && item.html_url === `${RELEASE_PAGE}/tag/${item.tag_name}`;

const isOfficialAssetUrl = (tagName, asset) =>
  Boolean(asset && typeof asset.name === 'string'
    && asset.browser_download_url === `https://github.com/${RELEASE_REPOSITORY}/releases/download/${tagName}/${asset.name}`);

const hasWindowsInstallerAsset = item => {
  const ver = normalizeReleaseTagVersion(item.tag_name, 'exe');
  if (!ver) return false;
  const expectedName = `NAI-Atelier-Setup-${ver}-x64.exe`;
  return Array.isArray(item.assets) && item.assets.some(asset => asset.name === expectedName && isOfficialAssetUrl(item.tag_name, asset));
};

export function findApkAsset(item) {
  if (!item || !Array.isArray(item.assets)) return null;
  return item.assets.find(asset => /\.apk$/i.test(String(asset?.name || '')) && isOfficialAssetUrl(item.tag_name, asset)) || null;
}

const matchesChannelRelease = (item, channel = 'exe') => {
  if (!item || item.draft || !isOfficialReleaseUrl(item)) return false;
  if (channel === 'exe') {
    return Boolean(releaseVersion(item.tag_name) && hasWindowsInstallerAsset(item));
  }
  if (channel === 'apk') {
    return Boolean(channelReleaseVersion(item.tag_name, 'apk') && findApkAsset(item));
  }
  if (channel === 'source') {
    if (!releaseVersion(item.tag_name)) return false;
    const assets = Array.isArray(item.assets) ? item.assets : [];
    // 若某个 Release 仅附带 .apk 文件，视为 Android 专用包，不打扰源码版用户。
    if (assets.length > 0 && assets.every(asset => /\.apk$/i.test(String(asset?.name || '')))) return false;
    return true;
  }
  return false;
};

/**
 * 按渠道筛选最新已发布版本：
 * - `exe`（默认，保持桌面安装包契约）：仅认包含 `NAI-Atelier-Setup-<ver>-x64.exe` 附件的 Release；
 * - `source`（源码版）：接受纯文本 Release 或含桌面资源的标准 `vX.Y.Z` Release（排除仅 APK 与 `android-v*`）；
 * - `apk`（Android 独立版）：仅认附带官方 `.apk` 附件的 `android-vX.Y.Z` 或 `vX.Y.Z` Release。
 */
export function latestPublishedRelease(releases, allowPrerelease = true, channel = 'exe') {
  if (!Array.isArray(releases)) throw new Error('发行信息格式无效');
  return releases
    .filter(item => (allowPrerelease || !item.prerelease) && matchesChannelRelease(item, channel))
    .sort((a, b) => compareReleaseVersions(
      normalizeReleaseTagVersion(b.tag_name, channel),
      normalizeReleaseTagVersion(a.tag_name, channel),
    ))[0] || null;
}

/** 支持 ETag 条件请求的版本查询（304 不扣 GitHub API 未认证限流配额）。 */
export async function fetchPublishedReleaseWithCache(options = {}) {
  const {
    allowPrerelease = true,
    channel = 'exe',
    etag = '',
    fetchImpl = fetch,
  } = options;
  const headers = { Accept: 'application/vnd.github+json' };
  if (etag) headers['If-None-Match'] = etag;
  const response = await fetchImpl(`${RELEASE_API}?per_page=100`, {
    headers,
    signal: AbortSignal.timeout(15_000),
    cache: 'no-store',
  });
  const nextEtag = response.headers?.get?.('etag') || etag;
  if (response.status === 304) {
    return { notModified: true, etag: nextEtag, release: null };
  }
  if (!response.ok) throw new Error(`无法检查更新（HTTP ${response.status}）`);
  const releases = await response.json();
  return {
    notModified: false,
    etag: nextEtag,
    release: latestPublishedRelease(releases, allowPrerelease, channel),
  };
}

export async function fetchPublishedRelease(allowPrerelease = true, fetchImpl = fetch, channel = 'exe') {
  const { release } = await fetchPublishedReleaseWithCache({ allowPrerelease, fetchImpl, channel });
  return release;
}
