import { useSyncExternalStore } from 'react';
import { desktopUpdateBridge, type AppUpdateState } from './appUpdate';
import {
  compareReleaseVersions,
  fetchPublishedReleaseWithCache,
  findApkAsset,
  LOCAL_RELEASE_ATOM_PATH,
  normalizeReleaseTagVersion,
  RELEASE_PAGE,
  releaseVersion,
} from './appReleases.mjs';
import { isAndroidApp } from './platform';

export type AppDistributionChannel = 'exe' | 'source' | 'apk' | 'mac-arm64' | 'mac-x64';

export interface AppUpdateNoticeSnapshot {
  channel: AppDistributionChannel;
  currentVersion: string;
  allowPrerelease: boolean;
  phase: AppUpdateState['phase'];
  latestVersion: string;
  releaseNotes: string;
  releaseUrl: string;
  downloadUrl: string;
  publishedAt: string;
  lastCheckedAt: number;
  seenVersion: string;
  hasAvailableUpdate: boolean;
  hasUnreadUpdate: boolean;
  errorMessage: string;
}

interface StoredUpdateNotice {
  channel: AppDistributionChannel;
  allowPrerelease: boolean;
  lastCheckedAt: number;
  etag?: string;
  latestVersion: string;
  releaseNotes: string;
  releaseUrl: string;
  downloadUrl: string;
  publishedAt: string;
  seenVersion: string;
}

export const UPDATE_NOTICE_STORAGE_KEY = 'nai_app_update_notice_v1';
export const INITIAL_AUTO_CHECK_DELAY_MS = 8_000;
export const AUTO_CHECK_INTERVAL_MS = 12 * 60 * 60 * 1000;

export const CHANNEL_LABELS: Record<AppDistributionChannel, string> = {
  exe: '桌面安装版',
  source: '源码版',
  apk: 'Android 版',
  'mac-arm64': 'macOS (Apple Silicon)',
  'mac-x64': 'macOS (Intel)',
};

export const detectAppDistributionChannel = (): AppDistributionChannel => {
  if (typeof window !== 'undefined' && desktopUpdateBridge()) return 'exe';
  if (typeof window !== 'undefined' && window.atelierShell?.platform === 'darwin') {
    return window.atelierShell.arch === 'x64' ? 'mac-x64' : 'mac-arm64';
  }
  if (isAndroidApp()) return 'apk';
  return 'source';
};

const getCurrentAppVersion = (): string => {
  try {
    return typeof __APP_VERSION__ === 'string' && __APP_VERSION__ ? __APP_VERSION__ : '0.0.0';
  } catch {
    return '0.0.0';
  }
};

const isVersionNewer = (candidate: string, current: string): boolean => {
  if (!candidate || !current) return false;
  if (!releaseVersion(candidate) || !releaseVersion(current)) return false;
  return compareReleaseVersions(candidate, current) > 0;
};

const readStoredNotice = (channel: AppDistributionChannel): StoredUpdateNotice | null => {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(UPDATE_NOTICE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredUpdateNotice>;
    if (!parsed || parsed.channel !== channel) return null;
    return {
      channel,
      allowPrerelease: typeof parsed.allowPrerelease === 'boolean' ? parsed.allowPrerelease : true,
      lastCheckedAt: Number.isFinite(parsed.lastCheckedAt) ? Number(parsed.lastCheckedAt) : 0,
      etag: typeof parsed.etag === 'string' ? parsed.etag : undefined,
      latestVersion: typeof parsed.latestVersion === 'string' ? parsed.latestVersion : '',
      releaseNotes: typeof parsed.releaseNotes === 'string' ? parsed.releaseNotes : '',
      releaseUrl: typeof parsed.releaseUrl === 'string' ? parsed.releaseUrl : RELEASE_PAGE,
      downloadUrl: typeof parsed.downloadUrl === 'string' ? parsed.downloadUrl : '',
      publishedAt: typeof parsed.publishedAt === 'string' ? parsed.publishedAt : '',
      seenVersion: typeof parsed.seenVersion === 'string' ? parsed.seenVersion : '',
    };
  } catch {
    return null;
  }
};

const writeStoredNotice = (stored: StoredUpdateNotice) => {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(UPDATE_NOTICE_STORAGE_KEY, JSON.stringify(stored));
  } catch {
    // 忽略隐私模式/配额异常，保留内存态。
  }
};

const listeners = new Set<() => void>();
let currentEtag = '';
let inFlightCheck: Promise<AppUpdateNoticeSnapshot> | null = null;

const buildSnapshot = (
  base: Omit<AppUpdateNoticeSnapshot, 'hasAvailableUpdate' | 'hasUnreadUpdate'>,
): AppUpdateNoticeSnapshot => {
  const hasAvailableUpdate = isVersionNewer(base.latestVersion, base.currentVersion);
  const hasUnreadUpdate = hasAvailableUpdate && base.seenVersion !== base.latestVersion;
  return { ...base, hasAvailableUpdate, hasUnreadUpdate };
};

const createInitialSnapshot = (): AppUpdateNoticeSnapshot => {
  const channel = detectAppDistributionChannel();
  const currentVersion = getCurrentAppVersion();
  const stored = readStoredNotice(channel);
  currentEtag = stored?.etag || '';
  const latestVersion = stored?.latestVersion || '';
  const hasUpdate = isVersionNewer(latestVersion, currentVersion);
  return buildSnapshot({
    channel,
    currentVersion,
    allowPrerelease: stored?.allowPrerelease ?? true,
    phase: hasUpdate ? 'available' : 'idle',
    latestVersion: hasUpdate ? latestVersion : '',
    releaseNotes: hasUpdate ? (stored?.releaseNotes || '') : '',
    releaseUrl: stored?.releaseUrl || RELEASE_PAGE,
    downloadUrl: hasUpdate ? (stored?.downloadUrl || '') : '',
    publishedAt: hasUpdate ? (stored?.publishedAt || '') : '',
    lastCheckedAt: stored?.lastCheckedAt || 0,
    seenVersion: stored?.seenVersion || '',
    errorMessage: '',
  });
};

let snapshot: AppUpdateNoticeSnapshot = createInitialSnapshot();

const persistCurrentSnapshot = () => {
  writeStoredNotice({
    channel: snapshot.channel,
    allowPrerelease: snapshot.allowPrerelease,
    lastCheckedAt: snapshot.lastCheckedAt,
    etag: currentEtag || undefined,
    latestVersion: snapshot.latestVersion,
    releaseNotes: snapshot.releaseNotes,
    releaseUrl: snapshot.releaseUrl,
    downloadUrl: snapshot.downloadUrl,
    publishedAt: snapshot.publishedAt,
    seenVersion: snapshot.seenVersion,
  });
};

const setSnapshot = (
  patch: Partial<Omit<AppUpdateNoticeSnapshot, 'hasAvailableUpdate' | 'hasUnreadUpdate'>>,
  persist = true,
) => {
  snapshot = buildSnapshot({ ...snapshot, ...patch });
  if (persist) persistCurrentSnapshot();
  listeners.forEach(listener => listener());
};

/** 测试或渠道变化时重置内存缓存。 */
export const resetAppUpdateNoticeForTest = () => {
  currentEtag = '';
  inFlightCheck = null;
  snapshot = createInitialSnapshot();
  listeners.forEach(listener => listener());
};

export const subscribeAppUpdateNotice = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};

export const getAppUpdateNoticeSnapshot = (): AppUpdateNoticeSnapshot => {
  const channel = detectAppDistributionChannel();
  const currentVersion = getCurrentAppVersion();
  if (snapshot.channel !== channel || snapshot.currentVersion !== currentVersion) {
    currentEtag = '';
    snapshot = createInitialSnapshot();
  }
  return snapshot;
};

export const useAppUpdateNotice = (): AppUpdateNoticeSnapshot =>
  useSyncExternalStore(subscribeAppUpdateNotice, getAppUpdateNoticeSnapshot, getAppUpdateNoticeSnapshot);

/** 同步桌面端 Electron 更新器状态到全局通知（确保 exe 渠道也同步点亮/消除 NEW 徽标）。 */
export const syncDesktopBridgeUpdateState = (state: AppUpdateState) => {
  const version = state.version || '';
  const hasNew = isVersionNewer(version, state.currentVersion || snapshot.currentVersion);
  setSnapshot({
    channel: 'exe',
    currentVersion: state.currentVersion || snapshot.currentVersion,
    allowPrerelease: state.allowPrerelease,
    phase: state.phase,
    latestVersion: hasNew ? version : (state.phase === 'latest' ? '' : snapshot.latestVersion),
    releaseNotes: hasNew ? (state.releaseNotes || '') : (state.phase === 'latest' ? '' : snapshot.releaseNotes),
    releaseUrl: hasNew ? `${RELEASE_PAGE}/tag/v${version}` : RELEASE_PAGE,
    lastCheckedAt: ['available', 'latest', 'downloaded'].includes(state.phase) ? Date.now() : snapshot.lastCheckedAt,
    errorMessage: state.phase === 'error' ? state.message : '',
  });
};

export const setAppUpdateAllowPrerelease = (allowPrerelease: boolean) => {
  currentEtag = '';
  setSnapshot({
    allowPrerelease,
    phase: 'idle',
    latestVersion: '',
    releaseNotes: '',
    downloadUrl: '',
    publishedAt: '',
    errorMessage: '',
  });
};

/** 标记当前可用版本为已读/已忽略：立即熄灭左下角 NEW，直到出现更高版本再重新点亮。 */
export const markAppUpdateSeen = (version = snapshot.latestVersion) => {
  if (!version || snapshot.seenVersion === version) return;
  setSnapshot({ seenVersion: version });
};

/**
 * 执行一次版本检查：
 * - `silent: true`（后台自动检查）：遵守 12 小时冷却间隔，网络/限流失败完全静默，不弹窗不报红；
 * - `silent: false`（用户手动点检查）：忽略冷却间隔，失败向上抛错并写入 errorMessage。
 */
export const checkAppUpdate = async (options?: {
  silent?: boolean;
  force?: boolean;
  fetchImpl?: typeof fetch;
}): Promise<AppUpdateNoticeSnapshot> => {
  const silent = options?.silent === true;
  const force = options?.force === true || !silent;
  const channel = detectAppDistributionChannel();
  const currentVersion = getCurrentAppVersion();
  if (snapshot.channel !== channel || snapshot.currentVersion !== currentVersion) {
    snapshot = createInitialSnapshot();
  }

  if (!force && snapshot.lastCheckedAt > 0 && Date.now() - snapshot.lastCheckedAt < AUTO_CHECK_INTERVAL_MS) {
    return snapshot;
  }
  if (inFlightCheck) return inFlightCheck;

  const task = (async () => {
    const bridge = desktopUpdateBridge();
    if (bridge) {
      try {
        const current = await bridge.status();
        if (silent && ['checking', 'downloading', 'downloaded', 'installing'].includes(current.phase)) {
          syncDesktopBridgeUpdateState(current);
          return snapshot;
        }
        const next = await bridge.check();
        syncDesktopBridgeUpdateState(next);
        return snapshot;
      } catch (error) {
        if (!silent) throw error;
        return snapshot;
      }
    }

    if (!silent) {
      setSnapshot({ phase: 'checking', errorMessage: '' }, false);
    }

    try {
      const canUseLocalAtomFallback =
        channel === 'source'
        && typeof window !== 'undefined'
        && /^https?:$/i.test(window.location?.protocol || '');
      const { notModified, etag, release } = await fetchPublishedReleaseWithCache({
        allowPrerelease: snapshot.allowPrerelease,
        channel,
        // 手动检查同样保留 ETag：仓库未发布新版本时 GitHub 返回 304，不消耗每小时 60 次匿名配额。
        etag: currentEtag,
        fetchImpl: options?.fetchImpl,
        fallbackAtomUrl: canUseLocalAtomFallback ? LOCAL_RELEASE_ATOM_PATH : '',
      });
      if (etag) currentEtag = etag;
      if (notModified) {
        setSnapshot({
          lastCheckedAt: Date.now(),
          phase: snapshot.hasAvailableUpdate ? 'available' : 'latest',
          errorMessage: '',
        });
        return snapshot;
      }

      const version = release ? normalizeReleaseTagVersion(release.tag_name, channel) : '';
      const hasNew = isVersionNewer(version, currentVersion);
      const apkAsset = channel === 'apk' && release ? findApkAsset(release) : null;
      setSnapshot({
        channel,
        currentVersion,
        phase: hasNew ? 'available' : 'latest',
        latestVersion: hasNew ? version : '',
        releaseNotes: hasNew ? String(release?.body || '').slice(0, 8000) : '',
        releaseUrl: hasNew && release?.html_url ? String(release.html_url) : RELEASE_PAGE,
        downloadUrl: hasNew && apkAsset?.browser_download_url ? String(apkAsset.browser_download_url) : '',
        publishedAt: hasNew && release?.published_at ? String(release.published_at) : '',
        lastCheckedAt: Date.now(),
        errorMessage: '',
      });
      return snapshot;
    } catch (error) {
      const message = error instanceof Error ? error.message : '更新失败，请稍后重试';
      if (!silent) {
        setSnapshot({ phase: 'error', errorMessage: message }, false);
        throw error;
      }
      return snapshot;
    }
  })();

  inFlightCheck = task;
  try {
    return await task;
  } finally {
    if (inFlightCheck === task) inFlightCheck = null;
  }
};

/** 启动后台静默更新检查（启动 8 秒后检查一次 + 每 12 小时定时检查），返回清理函数。 */
export const startAppUpdateAutoCheck = (): (() => void) => {
  if (typeof window === 'undefined') return () => {};
  const bridge = desktopUpdateBridge();
  let unsubscribeBridge: (() => void) | undefined;
  if (bridge) {
    unsubscribeBridge = bridge.onStatus(syncDesktopBridgeUpdateState);
    void bridge.status().then(syncDesktopBridgeUpdateState).catch(() => {});
  }
  const initialTimer = window.setTimeout(() => {
    void checkAppUpdate({ silent: true });
  }, INITIAL_AUTO_CHECK_DELAY_MS);
  const intervalTimer = window.setInterval(() => {
    void checkAppUpdate({ silent: true });
  }, AUTO_CHECK_INTERVAL_MS);
  return () => {
    window.clearTimeout(initialTimer);
    window.clearInterval(intervalTimer);
    unsubscribeBridge?.();
  };
};
