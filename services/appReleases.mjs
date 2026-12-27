// 只跟随已发布版本；Git 标签、开发提交和文档版本不会单独触发升级。
export const RELEASE_REPOSITORY = 'HelloQun54321/nai-atelier';
export const RELEASE_PAGE = `https://github.com/${RELEASE_REPOSITORY}/releases`;
export const RELEASE_API = `https://api.github.com/repos/${RELEASE_REPOSITORY}/releases`;
export const RELEASE_ATOM = `https://github.com/${RELEASE_REPOSITORY}/releases.atom`;
export const LOCAL_RELEASE_ATOM_PATH = '/api/app-updates/releases.atom';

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
  if (channel === 'mac-arm64' || channel === 'mac-x64') {
    const version = normalizeReleaseTagVersion(item.tag_name, channel);
    if (!version || !Array.isArray(item.assets)) return false;
    const prefix = `NAI-Atelier-${version}-${channel}`;
    return item.assets.some(asset => (asset?.name === prefix + '.dmg' || asset?.name === prefix + '.zip')
      && isOfficialAssetUrl(item.tag_name, asset));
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
 * - `mac-arm64` 与 `mac-x64` 仅提示附有对应架构 DMG 或 ZIP 的正式项目发布；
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

const HTML_NAMED_ENTITIES = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

const decodeXmlEntities = value => String(value || '').replace(
  /&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi,
  (match, entity) => {
    const lower = entity.toLowerCase();
    if (lower in HTML_NAMED_ENTITIES) return HTML_NAMED_ENTITIES[lower];
    if (lower.startsWith('#x')) {
      const code = Number.parseInt(lower.slice(2), 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : match;
    }
    if (lower.startsWith('#')) {
      const code = Number.parseInt(lower.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : match;
    }
    return match;
  },
);

const atomContentToPlainText = html => {
  const decoded = decodeXmlEntities(html);
  return decoded
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|h[1-6]|pre|blockquote|tr)>/gi, '\n')
    .replace(/<li\b[^>]*>/gi, '- ')
    .replace(/<\/li>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
};

/**
 * 解析 GitHub 官方公开只读 `releases.atom`（不消耗 REST API 每小时 60 次匿名配额）。
 * 因 Atom Feed 不包含附件清单，解析结果默认 `assets: []`，仅用于源码版限流兜底。
 */
export function parseReleasesAtom(xmlText) {
  const source = String(xmlText || '');
  if (!/<feed\b/i.test(source)) throw new Error('发行订阅格式无效');
  const tagPrefix = `${RELEASE_PAGE}/tag/`;
  const entries = [];
  const entryRegex = /<entry\b[^>]*>([\s\S]*?)<\/entry>/gi;
  let match;
  while ((match = entryRegex.exec(source)) !== null) {
    const block = match[1];
    const linkMatch = block.match(/<link\b[^>]*\bhref=["']([^"']+)["'][^>]*>/i);
    const htmlUrl = linkMatch ? decodeXmlEntities(linkMatch[1]).trim() : '';
    if (!htmlUrl.startsWith(tagPrefix)) continue;
    const rawTag = htmlUrl.slice(tagPrefix.length).split(/[?#]/)[0];
    let tagName = rawTag;
    try {
      tagName = decodeURIComponent(rawTag);
    } catch {
      // 保留原始 tag 字符串
    }
    if (!tagName) continue;
    const updatedMatch = block.match(/<updated\b[^>]*>([\s\S]*?)<\/updated>/i);
    const contentMatch = block.match(/<content\b[^>]*>([\s\S]*?)<\/content>/i);
    const contentRaw = contentMatch ? contentMatch[1].replace(/^<!\[CDATA\[([\s\S]*?)\]\]>$/, '$1') : '';
    entries.push({
      tag_name: tagName,
      html_url: `${RELEASE_PAGE}/tag/${tagName}`,
      draft: false,
      prerelease: false,
      published_at: updatedMatch ? decodeXmlEntities(updatedMatch[1]).trim() : '',
      body: contentRaw ? atomContentToPlainText(contentRaw) : '',
      assets: [],
    });
  }
  return entries;
}

const isRateLimitedResponse = (response, bodyText = '') => {
  const status = Number(response?.status || 0);
  if (status === 429) return true;
  if (status !== 403) return false;
  const remaining = response?.headers?.get?.('x-ratelimit-remaining');
  if (remaining === '0') return true;
  if (response?.headers?.get?.('x-ratelimit-reset')) return true;
  return /rate limit/i.test(bodyText);
};

export async function formatReleaseHttpError(response) {
  const status = Number(response?.status || 0);
  let bodyText = '';
  if (status === 403 || status === 429) {
    try {
      bodyText = typeof response?.text === 'function' ? await response.text() : '';
    } catch {
      bodyText = '';
    }
  }
  if (isRateLimitedResponse(response, bodyText)) {
    const resetRaw = response?.headers?.get?.('x-ratelimit-reset');
    const resetSec = Number(resetRaw);
    if (Number.isFinite(resetSec) && resetSec > 0) {
      const waitMs = resetSec * 1000 - Date.now();
      if (waitMs > 0 && waitMs <= 2 * 60 * 60 * 1000) {
        const mins = Math.max(1, Math.ceil(waitMs / 60_000));
        return new Error(`GitHub 接口限流（常见于共享代理节点），约 ${mins} 分钟后恢复或切换节点重试`);
      }
    }
    return new Error('GitHub 接口限流（常见于共享代理节点），请稍后重试或切换节点');
  }
  return new Error(`无法检查更新（HTTP ${status}）`);
}

/** 支持 ETag 条件请求的版本查询（304 不扣 GitHub API 未认证限流配额；源码版限流时可回退官方 Atom）。 */
export async function fetchPublishedReleaseWithCache(options = {}) {
  const {
    allowPrerelease = true,
    channel = 'exe',
    etag = '',
    fetchImpl = fetch,
    fallbackAtomUrl = '',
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
  if (!response.ok) {
    if ((response.status === 403 || response.status === 429) && channel === 'source' && fallbackAtomUrl) {
      try {
        const atomResponse = await fetchImpl(fallbackAtomUrl, {
          headers: { Accept: 'application/atom+xml, application/xml;q=0.9, */*;q=0.1' },
          signal: AbortSignal.timeout(15_000),
          cache: 'no-store',
        });
        if (atomResponse?.ok) {
          const xml = await atomResponse.text();
          const releases = parseReleasesAtom(xml);
          return {
            notModified: false,
            etag: '',
            release: latestPublishedRelease(releases, allowPrerelease, channel),
          };
        }
      } catch {
        // 兜底失败时回落到清晰的限流报错
      }
    }
    throw await formatReleaseHttpError(response);
  }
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
