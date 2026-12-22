import { t, useLanguage } from '../services/i18n';
import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { isSidebarTransitioning, subscribeSidebarTransition } from '../services/sidebarTransition';
import { findScrollRootFast, observeIntersection, observeResize } from '../services/sharedObservers';
import { isFastScrolling, subscribeFastScroll } from '../services/scrollActivity';
import {
  clearImagePreloadCache,
  forgetLoadedDisplayUrl,
  isDisplayUrlLoaded,
  recordLoadedDisplayUrl,
} from '../services/imagePreload';
export { findLoadedDisplayUrl, prefetchImageUrl, useNeighborImagePreload, createCardImagePrefetchController } from '../services/imagePreload';
import {
  acquireMobileThumbnailUrl,
  buildMediaUrl,
  canUseMediaGateway,
  getMobileOriginalUrl,
  isMobileViewport,
  type MediaPreviewTransform,
  type MediaVariant,
  ratchetVariantWidth,
  selectThumbnailVariant,
} from '../services/mobileImageCache';

export const ImageActivityContext = createContext(true);

export const ImageActivityProvider: React.FC<React.PropsWithChildren<{ active: boolean }>> = ({ active, children }) => (
  <ImageActivityContext.Provider value={active}>{children}</ImageActivityContext.Provider>
);

const MAX_LOADED_IMAGE_CACHE = 4000;
/** 快速甩屏时延迟激活未缓存图片，避免滑过视口的卡片瞬间占满 HTTP/1.1 并发连接池。 */
const SCROLL_ACTIVATE_DEFER_MS = 75;

const loadedDisplayBySourceKey = new Map<string, { url: string; variantWidth: number }>();

const buildLoadedSourceKey = (
  src: string,
  thumbnailVariant?: string,
  previewTransform?: string,
  pin?: boolean,
): string => `${src}\0${thumbnailVariant || ''}\0${previewTransform || ''}\0${pin ? '1' : '0'}`;

const isImageUrlLoaded = isDisplayUrlLoaded;

const markImageUrlLoaded = (url: string, sourceKey?: string, variantWidth = 0, baseSrc?: string) => {
  if (!url || url.startsWith('blob:')) return;
  recordLoadedDisplayUrl(url, variantWidth, baseSrc);
  if (sourceKey) {
    loadedDisplayBySourceKey.delete(sourceKey);
    loadedDisplayBySourceKey.set(sourceKey, { url, variantWidth });
    if (loadedDisplayBySourceKey.size > MAX_LOADED_IMAGE_CACHE) {
      const oldestKey = loadedDisplayBySourceKey.keys().next().value;
      if (oldestKey !== undefined) loadedDisplayBySourceKey.delete(oldestKey);
    }
  }
};

const forgetImageUrlLoaded = (url: string, sourceKey?: string, baseSrc?: string) => {
  forgetLoadedDisplayUrl(url, baseSrc);
  if (sourceKey && loadedDisplayBySourceKey.get(sourceKey)?.url === url) {
    loadedDisplayBySourceKey.delete(sourceKey);
  }
};

const resolveCachedLoadedDisplay = (
  src: string,
  thumbnailVariant?: string,
  previewTransform?: string,
  pin?: boolean,
  viewActive = true,
): { url: string; variantWidth: number } | null => {
  if (!viewActive || !src || isMobileViewport()) return null;
  const entry = loadedDisplayBySourceKey.get(buildLoadedSourceKey(src, thumbnailVariant, previewTransform, pin));
  if (!entry || !isImageUrlLoaded(entry.url)) return null;
  return entry;
};

export const clearLoadedImageCache = () => {
  loadedDisplayBySourceKey.clear();
  clearImagePreloadCache();
};

interface SmartImageProps {
  src: string;
  alt: string;
  eager?: boolean;
  thumbnailVariant?: Exclude<MediaVariant, 'original'>;
  previewTransform?: MediaPreviewTransform;
  /** 渐进升级：低清 src 先显示，卡片接近/进入视口（或 eager 详情）后叠加更清晰源，加载完成淡入、失败静默保留低清。 */
  upgradeSrc?: string;
  upgradeVariant?: MediaVariant;
  /** 详情首帧复用：列表已解码的缩略图地址，主图完成前 0ms 垫底展示，不闪加载中占位。 */
  placeholderSrc?: string;
  /** 同一图片切换到本地缓存时，保留已显示画面直到新地址加载完成。 */
  retainWhileLoading?: boolean;
  /** 请求缩略图时附加 pin=1：网关将该图标记为固定保留，不参与 LRU 淘汰（封面图持久本地化）。 */
  pin?: boolean;
  /** 外部手动重试计数（>0 时在 /api/media 上附带 retry 参数，绕过网关单图冷却立即重拉）。 */
  retryAttempt?: number;
  className?: string;
  containerClassName?: string;
  onError?: () => void;
  onLoad?: React.ReactEventHandler<HTMLImageElement>;
}

export const SmartImage: React.FC<SmartImageProps> = React.memo(({
  src,
  alt,
  eager = false,
  thumbnailVariant,
  previewTransform,
  upgradeSrc,
  upgradeVariant,
  placeholderSrc,
  retainWhileLoading = false,
  className = 'h-full w-full object-cover',
  containerClassName = 'relative h-full w-full overflow-hidden bg-gray-200 dark:bg-gray-900',
  onError,
  onLoad,
  pin = false,
  retryAttempt = 0,
}) => {
  useLanguage();
  const viewActive = useContext(ImageActivityContext);
  const containerRef = useRef<HTMLDivElement>(null);
  const onErrorRef = useRef(onError);
  const sourceCacheKey = buildLoadedSourceKey(src, thumbnailVariant, previewTransform, pin);
  const initialCachedRef = useRef<{ url: string; variantWidth: number } | null | undefined>(undefined);
  if (initialCachedRef.current === undefined) {
    initialCachedRef.current = resolveCachedLoadedDisplay(src, thumbnailVariant, previewTransform, pin, viewActive);
  }
  const initialCached = initialCachedRef.current;
  const [activatedSrc, setActivatedSrc] = useState(() => (initialCached ? src : ''));
  const activatedSrcRef = useRef(initialCached ? src : '');
  const [displaySrc, setDisplaySrc] = useState(() => initialCached?.url ?? '');
  const displaySrcRef = useRef(initialCached?.url ?? '');
  const [variantWidth, setVariantWidth] = useState(() => {
    const base = ratchetVariantWidth(0, 160 * Math.max(1, window.devicePixelRatio || 1));
    return initialCached && initialCached.variantWidth > base ? initialCached.variantWidth : base;
  });
  const variantFloorRef = useRef(variantWidth);
  const [loaded, setLoaded] = useState(() => Boolean(initialCached));
  const loadedRef = useRef(Boolean(initialCached));
  const [lastLoadedSrc, setLastLoadedSrc] = useState(() => initialCached?.url ?? '');
  const lastLoadedSrcRef = useRef(initialCached?.url ?? '');
  const [failed, setFailed] = useState(false);
  const failedRef = useRef(false);
  const [useOriginal, setUseOriginal] = useState(false);
  const useOriginalRef = useRef(false);
  const [retryToken, setRetryToken] = useState(0);
  const [upgradeActivatedSrc, setUpgradeActivatedSrc] = useState('');
  const upgradeActivatedSrcRef = useRef('');
  const [upgradeDisplaySrc, setUpgradeDisplaySrc] = useState('');
  const upgradeDisplaySrcRef = useRef('');
  const [upgradeLoaded, setUpgradeLoaded] = useState(false);
  const upgradeLoadedRef = useRef(false);
  const [upgradeFailed, setUpgradeFailed] = useState(false);
  const upgradeFailedRef = useRef(false);
  const previousResetDepsRef = useRef({ src, previewTransform, retryToken });

  // 同步 refs，用于在回调与 effect 中跳过无意义的 setState。
  activatedSrcRef.current = activatedSrc;
  loadedRef.current = loaded;
  lastLoadedSrcRef.current = lastLoadedSrc;
  failedRef.current = failed;
  useOriginalRef.current = useOriginal;
  upgradeActivatedSrcRef.current = upgradeActivatedSrc;
  upgradeDisplaySrcRef.current = upgradeDisplaySrc;
  upgradeLoadedRef.current = upgradeLoaded;
  upgradeFailedRef.current = upgradeFailed;

  const previousUpgradeResetRef = useRef({ upgradeTarget: upgradeSrc && upgradeSrc !== src ? upgradeSrc : undefined, retryToken });

  useEffect(() => { onErrorRef.current = onError; }, [onError]);

  useEffect(() => {
    if (!viewActive || thumbnailVariant || useOriginal || !canUseMediaGateway(src)) return;
    const node = containerRef.current;
    if (!node) return;
    let deferredForSidebar = false;
    const updateWidth = (entry?: ResizeObserverEntry, fromObserver = false) => {
      if (fromObserver && isSidebarTransitioning()) {
        deferredForSidebar = true;
        return;
      }
      const width = entry?.contentRect.width ?? node.clientWidth;
      const next = ratchetVariantWidth(variantFloorRef.current, width * Math.max(1, window.devicePixelRatio || 1));
      // 只在需要更高清的缩略档位时更新，侧栏挤压不让每张图片逐像素重渲染。
      if (next === variantFloorRef.current) return;
      variantFloorRef.current = next;
      setVariantWidth(next);
    };
    updateWidth();
    if (!('ResizeObserver' in window)) return;
    const unobserve = observeResize(node, entry => updateWidth(entry, true));
    const unsubscribe = subscribeSidebarTransition(active => {
      if (!active && deferredForSidebar) {
        deferredForSidebar = false;
        updateWidth();
      }
    });
    return () => {
      unobserve();
      unsubscribe();
    };
  }, [viewActive, thumbnailVariant, src, useOriginal]);

  // 换图或手动重试时重置展示状态。页面隐藏/显示的切换刻意不在此列：
  // 切走时保留已显示的 <img>（display:none 不产生任何流量），切回瞬时完整呈现，
  // 不再整列表闪现"加载中"；图片字节本就走浏览器/网关的永久缓存。
  useEffect(() => {
    const prev = previousResetDepsRef.current;
    if (prev.src === src && prev.previewTransform === previewTransform && prev.retryToken === retryToken) {
      return;
    }
    previousResetDepsRef.current = { src, previewTransform, retryToken };
    const cached = retryToken === 0 ? resolveCachedLoadedDisplay(src, thumbnailVariant, previewTransform, pin, viewActive) : null;
    if (cached) {
      if (cached.variantWidth > variantFloorRef.current) {
        variantFloorRef.current = cached.variantWidth;
        setVariantWidth(cached.variantWidth);
      }
      if (displaySrcRef.current !== cached.url) {
        displaySrcRef.current = cached.url;
        setDisplaySrc(cached.url);
      }
      if (activatedSrcRef.current !== src) {
        activatedSrcRef.current = src;
        setActivatedSrc(src);
      }
      if (!loadedRef.current) { loadedRef.current = true; setLoaded(true); }
      if (failedRef.current) { failedRef.current = false; setFailed(false); }
      if (useOriginalRef.current) { useOriginalRef.current = false; setUseOriginal(false); }
      return;
    }
    if (loadedRef.current) { loadedRef.current = false; setLoaded(false); }
    if (failedRef.current) { failedRef.current = false; setFailed(false); }
    if (useOriginalRef.current) { useOriginalRef.current = false; setUseOriginal(false); }
    if (displaySrcRef.current) { displaySrcRef.current = ''; setDisplaySrc(''); }
    if (activatedSrcRef.current) { activatedSrcRef.current = ''; setActivatedSrc(''); }
  }, [src, previewTransform, retryToken, thumbnailVariant, pin, viewActive]);

  // 懒加载与甩屏保护：图片未加载完成前持续跟踪视口相交。
  // - 快速甩屏时延迟激活（~75ms），停稳或已命中缓存立即激活；
  // - 尚未加载完成即离开预取区时回退激活态，中止在途 HTTP/1.1 请求避免堵死 6 连接池。
  useEffect(() => {
    if (!viewActive || !src || loaded || failed) return;
    const node = containerRef.current;
    if (!node || eager || !('IntersectionObserver' in window)) {
      if (activatedSrcRef.current !== src) {
        activatedSrcRef.current = src;
        setActivatedSrc(src);
      }
      return;
    }
    const cached = retryToken === 0 ? resolveCachedLoadedDisplay(src, thumbnailVariant, previewTransform, pin, viewActive) : null;
    if (cached) {
      if (activatedSrcRef.current !== src) {
        activatedSrcRef.current = src;
        setActivatedSrc(src);
      }
      return;
    }
    const root = findScrollRootFast(node);
    // 提前约 0.75 屏预取缩略图：滚到时已就绪，又不会一次性发出过多并发请求堵塞 6 连接池。
    const preloadDistance = Math.min(900, Math.max(480, Math.round((root?.clientHeight || window.innerHeight || 800) * 0.75)));
    let inPreloadZone = false;
    let deferTimer: number | null = null;
    const clearDefer = () => {
      if (deferTimer !== null) {
        window.clearTimeout(deferTimer);
        deferTimer = null;
      }
    };
    const activateNow = () => {
      clearDefer();
      if (activatedSrcRef.current !== src) {
        activatedSrcRef.current = src;
        setActivatedSrc(src);
      }
    };
    const unobserve = observeIntersection(node, { root, rootMargin: `${preloadDistance}px 0px` }, entries => {
      const latest = entries[entries.length - 1];
      if (!latest) return;
      if (latest.isIntersecting) {
        inPreloadZone = true;
        if (activatedSrcRef.current === src) return;
        // 仅在高速甩屏时延迟激活；中键匀速自动滚动与正常浏览 0 延迟立刻预加载，避免卡片滚进视口后才高度变化。
        if (!isFastScrolling()) {
          activateNow();
          return;
        }
        if (deferTimer === null) {
          deferTimer = window.setTimeout(() => {
            deferTimer = null;
            if (inPreloadZone) activateNow();
          }, SCROLL_ACTIVATE_DEFER_MS);
        }
        return;
      }
      inPreloadZone = false;
      clearDefer();
      // 尚未解码完成就已甩出视口：撤回激活以释放 HTTP/1.1 在途连接。
      if (activatedSrcRef.current === src && !loadedRef.current && !failedRef.current) {
        activatedSrcRef.current = '';
        setActivatedSrc('');
      }
    });
    const unsubscribeScroll = subscribeFastScroll(active => {
      if (!active && inPreloadZone && activatedSrcRef.current !== src) {
        activateNow();
      }
    });
    return () => {
      clearDefer();
      unobserve();
      unsubscribeScroll();
    };
  }, [eager, src, viewActive, loaded, failed, retryToken, thumbnailVariant, previewTransform, pin]);

  // 页面隐藏时已激活的图保持展示（见上方激活 effect）；只有真正激活过的源才算可渲染。
  const activated = eager || activatedSrc === src;
  const upgradeTarget = upgradeSrc && upgradeSrc !== src ? upgradeSrc : undefined;

  // 升级源随目标变化重置；页面隐藏/显示不重置（与主图同样保留已显示内容）。
  useEffect(() => {
    const prev = previousUpgradeResetRef.current;
    if (prev.upgradeTarget === upgradeTarget && prev.retryToken === retryToken) return;
    previousUpgradeResetRef.current = { upgradeTarget, retryToken };
    if (upgradeActivatedSrcRef.current) { upgradeActivatedSrcRef.current = ''; setUpgradeActivatedSrc(''); }
    if (upgradeDisplaySrcRef.current) { upgradeDisplaySrcRef.current = ''; setUpgradeDisplaySrc(''); }
    if (upgradeLoadedRef.current) { upgradeLoadedRef.current = false; setUpgradeLoaded(false); }
    if (upgradeFailedRef.current) { upgradeFailedRef.current = false; setUpgradeFailed(false); }
  }, [upgradeTarget, retryToken]);

  // 升级源懒加载激活：同样带未完成离屏撤回与甩屏延迟。
  useEffect(() => {
    if (!viewActive || !upgradeTarget || upgradeLoaded || upgradeFailed) return;
    const node = containerRef.current;
    if (!node || eager || !('IntersectionObserver' in window)) {
      if (upgradeActivatedSrcRef.current !== upgradeTarget) {
        upgradeActivatedSrcRef.current = upgradeTarget;
        setUpgradeActivatedSrc(upgradeTarget);
      }
      return;
    }
    const root = findScrollRootFast(node);
    // 升级源只在卡片接近/进入视口时触发，避免与低清首屏同时抢带宽。
    const upgradeDistance = Math.max(root?.clientHeight ? Math.round(root.clientHeight * 0.2) : 0, 160);
    let inUpgradeZone = false;
    let deferTimer: number | null = null;
    const clearDefer = () => {
      if (deferTimer !== null) {
        window.clearTimeout(deferTimer);
        deferTimer = null;
      }
    };
    const activateNow = () => {
      clearDefer();
      if (upgradeActivatedSrcRef.current !== upgradeTarget) {
        upgradeActivatedSrcRef.current = upgradeTarget;
        setUpgradeActivatedSrc(upgradeTarget);
      }
    };
    const unobserve = observeIntersection(node, { root, rootMargin: `${upgradeDistance}px 0px` }, entries => {
      const latest = entries[entries.length - 1];
      if (!latest) return;
      if (latest.isIntersecting) {
        inUpgradeZone = true;
        if (upgradeActivatedSrcRef.current === upgradeTarget) return;
        if (!isFastScrolling()) {
          activateNow();
          return;
        }
        if (deferTimer === null) {
          deferTimer = window.setTimeout(() => {
            deferTimer = null;
            if (inUpgradeZone) activateNow();
          }, SCROLL_ACTIVATE_DEFER_MS);
        }
        return;
      }
      inUpgradeZone = false;
      clearDefer();
      if (upgradeActivatedSrcRef.current === upgradeTarget && !upgradeLoadedRef.current && !upgradeFailedRef.current) {
        upgradeActivatedSrcRef.current = '';
        setUpgradeActivatedSrc('');
      }
    });
    const unsubscribeScroll = subscribeFastScroll(active => {
      if (!active && inUpgradeZone && upgradeActivatedSrcRef.current !== upgradeTarget) {
        activateNow();
      }
    });
    return () => {
      clearDefer();
      unobserve();
      unsubscribeScroll();
    };
  }, [eager, upgradeTarget, viewActive, upgradeLoaded, upgradeFailed]);

  const upgradeActivated = Boolean(upgradeTarget) && (eager || upgradeActivatedSrc === upgradeTarget);

  useEffect(() => {
    if (!activated || !src) {
      if (displaySrcRef.current) { displaySrcRef.current = ''; setDisplaySrc(''); }
      return;
    }
    // 移动端隐藏保活标签页时主动释放 ObjectURL，避免 4~5 个页面常驻内存；切回时从 IDB 无感恢复。
    if (!viewActive) {
      if (isMobileViewport() && displaySrcRef.current.startsWith('blob:')) {
        displaySrcRef.current = '';
        setDisplaySrc('');
        if (loadedRef.current) { loadedRef.current = false; setLoaded(false); }
      }
      return;
    }
    const showImage = (url: string) => {
      // 原图回退或非网关源的地址不随缩略档位变化；同地址不会再触发 load，不能重置为透明。
      if (displaySrcRef.current === url) return;
      displaySrcRef.current = url;
      const nextLoaded = retryToken === 0 && isImageUrlLoaded(url);
      if (loadedRef.current !== nextLoaded) { loadedRef.current = nextLoaded; setLoaded(nextLoaded); }
      if (failedRef.current) { failedRef.current = false; setFailed(false); }
      setDisplaySrc(url);
    };
    if (useOriginal || !canUseMediaGateway(src)) {
      showImage(getMobileOriginalUrl(src));
      return;
    }

    // 测宽已排队更新档位时，等下一次渲染再请求，避免先下载默认的小图。
    if (!thumbnailVariant && variantWidth !== variantFloorRef.current) return;
    const variant = thumbnailVariant ?? selectThumbnailVariant(variantWidth);
    const thumbnailUrl = buildMediaUrl(src, variant, previewTransform);
    const effectiveRetry = retryToken + retryAttempt;
    let displayUrl = pin && thumbnailUrl.startsWith('/api/media') ? `${thumbnailUrl}&pin=1` : thumbnailUrl;
    if (effectiveRetry > 0 && displayUrl.startsWith('/api/media')) {
      displayUrl = `${displayUrl}&retry=${effectiveRetry}`;
    }
    if (!isMobileViewport()) {
      showImage(displayUrl);
      return;
    }
    const resource = acquireMobileThumbnailUrl(displayUrl);
    let active = true;
    resource.promise.then(objectUrl => {
      if (active) showImage(objectUrl);
    }).catch(error => {
      if (active && error?.name !== 'AbortError' && !useOriginalRef.current) {
        useOriginalRef.current = true;
        setUseOriginal(true);
      }
    });
    return () => {
      active = false;
      resource.release();
    };
  }, [activated, viewActive, pin, src, useOriginal, thumbnailVariant, variantWidth, previewTransform, retryToken, retryAttempt]);

  useEffect(() => {
    if (!upgradeActivated || !upgradeTarget) {
      if (upgradeDisplaySrcRef.current) { upgradeDisplaySrcRef.current = ''; setUpgradeDisplaySrc(''); }
      return;
    }
    if (!viewActive) {
      if (isMobileViewport() && upgradeDisplaySrcRef.current.startsWith('blob:')) {
        upgradeDisplaySrcRef.current = '';
        setUpgradeDisplaySrc('');
        if (upgradeLoadedRef.current) { upgradeLoadedRef.current = false; setUpgradeLoaded(false); }
      }
      return;
    }
    const showUpgrade = (url: string) => {
      if (upgradeDisplaySrcRef.current === url) return;
      upgradeDisplaySrcRef.current = url;
      const nextLoaded = retryToken === 0 && isImageUrlLoaded(url);
      if (upgradeLoadedRef.current !== nextLoaded) { upgradeLoadedRef.current = nextLoaded; setUpgradeLoaded(nextLoaded); }
      if (upgradeFailedRef.current) { upgradeFailedRef.current = false; setUpgradeFailed(false); }
      setUpgradeDisplaySrc(url);
    };
    if (!canUseMediaGateway(upgradeTarget)) {
      showUpgrade(upgradeTarget);
      return;
    }
    const upgradeUrl = buildMediaUrl(upgradeTarget, upgradeVariant ?? 'thumb-960', previewTransform);
    if (!isMobileViewport()) {
      showUpgrade(upgradeUrl);
      return;
    }
    const resource = acquireMobileThumbnailUrl(upgradeUrl);
    let active = true;
    resource.promise.then(objectUrl => {
      if (active) showUpgrade(objectUrl);
    }).catch(() => {
      // 移动端缓存失败时回退到网关 URL，不再尝试直连远程源。
      if (active) showUpgrade(upgradeUrl);
    });
    return () => {
      active = false;
      resource.release();
    };
  }, [upgradeActivated, viewActive, upgradeTarget, upgradeVariant, previewTransform, retryToken]);

  const handleImageError = () => {
    forgetImageUrlLoaded(displaySrcRef.current, sourceCacheKey, src);
    if (!useOriginalRef.current && canUseMediaGateway(src)) {
      useOriginalRef.current = true;
      setUseOriginal(true);
      return;
    }
    if (!failedRef.current) { failedRef.current = true; setFailed(true); }
    onErrorRef.current?.();
  };

  const imageSources = activated && displaySrc && !failed ? [displaySrc] : [];
  const showRetained = retainWhileLoading && Boolean(lastLoadedSrc) && !loaded && !failed;
  if (showRetained && lastLoadedSrc !== displaySrc) imageSources.unshift(lastLoadedSrc);
  const showPlaceholder = Boolean(placeholderSrc && placeholderSrc !== displaySrc && !loaded && !failed && !upgradeLoaded);

  return (
    <div ref={containerRef} className={containerClassName}>
      {showPlaceholder && (
        <img
          src={placeholderSrc}
          alt=""
          aria-hidden="true"
          draggable={false}
          className={`${className} opacity-100`}
        />
      )}
      {imageSources.map(imageSrc => (
        <img
          key={`${imageSrc}:${retryToken}`}
          src={imageSrc}
          alt={imageSrc === displaySrc ? alt : ''}
          aria-hidden={imageSrc !== displaySrc || undefined}
          className={`${className} ${loaded || (showRetained && imageSrc === lastLoadedSrc) ? 'opacity-100' : 'opacity-0'} ${(imageSrc !== displaySrc || (showPlaceholder && !loaded)) ? 'absolute inset-0 pointer-events-none' : ''}`}
          onLoad={event => {
            if (imageSrc !== displaySrc) return;
            if (event.currentTarget.naturalWidth > 0) markImageUrlLoaded(displaySrc, sourceCacheKey, variantFloorRef.current, src);
            if (!loadedRef.current) { loadedRef.current = true; setLoaded(true); }
            if (retainWhileLoading && lastLoadedSrcRef.current !== displaySrc) {
              lastLoadedSrcRef.current = displaySrc;
              setLastLoadedSrc(displaySrc);
            }
            onLoad?.(event);
          }}
          onError={imageSrc === displaySrc ? handleImageError : undefined}
          decoding="async"
          loading="eager"
          fetchPriority={eager ? 'high' : 'auto'}
        />
      ))}
      {upgradeActivated && upgradeDisplaySrc && !upgradeFailed && (
        <img
          key={`${upgradeDisplaySrc}:${retryToken}`}
          src={upgradeDisplaySrc}
          alt={alt}
          aria-hidden="true"
          className={`${className} absolute inset-0 pointer-events-none transition-opacity duration-300 ${upgradeLoaded ? 'opacity-100' : 'opacity-0'}`}
          onLoad={event => {
            if (event.currentTarget.naturalWidth > 0) markImageUrlLoaded(upgradeDisplaySrc, undefined, 960, upgradeTarget);
            if (!upgradeLoadedRef.current) { upgradeLoadedRef.current = true; setUpgradeLoaded(true); }
          }}
          onError={() => {
            forgetImageUrlLoaded(upgradeDisplaySrc, undefined, upgradeTarget);
            if (!upgradeFailedRef.current) { upgradeFailedRef.current = true; setUpgradeFailed(true); }
          }}
          decoding="async"
          loading="eager"
        />
      )}
      {activated && !loaded && !failed && !upgradeLoaded && !showPlaceholder && !(retainWhileLoading && lastLoadedSrc) && <div className="smart-image-shimmer absolute inset-0 flex items-center justify-center text-xs text-gray-400"><span>{t("加载中…")}</span></div>}
      {activated && failed && !upgradeLoaded && (
        <button
          type="button"
          className="absolute inset-0 flex flex-col items-center justify-center gap-1 bg-transparent px-2 text-micro text-gray-500 dark:text-gray-400"
          onClick={event => { event.stopPropagation(); setRetryToken(value => value + 1); }}
        >
          <span className="text-lg opacity-70">▧</span><span>{t("加载失败 · 重试")}</span>
        </button>
      )}
    </div>
  );
});

interface OriginalImageProps extends React.ImgHTMLAttributes<HTMLImageElement> {
  src: string;
  /** 切换远程大图时保留当前已解码画面，待新图预解码后再无缝切换，消除出图落盘与胶片条切图闪白。 */
  retainWhileLoading?: boolean;
}

export const OriginalImage: React.FC<OriginalImageProps> = React.memo(({ src, decoding = 'async', retainWhileLoading = false, onError, ...props }) => {
  useLanguage();
  const viewActive = useContext(ImageActivityContext);
  const gatewaySrc = getMobileOriginalUrl(src);
  const [displaySrc, setDisplaySrc] = useState(gatewaySrc);
  const displaySrcRef = useRef(gatewaySrc);

  useEffect(() => {
    displaySrcRef.current = displaySrc;
  }, [displaySrc]);

  useEffect(() => {
    if (displaySrcRef.current === gatewaySrc) return;
    const immediate = !retainWhileLoading
      || !displaySrcRef.current
      || gatewaySrc.startsWith('data:')
      || gatewaySrc.startsWith('blob:')
      || typeof Image === 'undefined';
    if (immediate) {
      setDisplaySrc(gatewaySrc);
      return;
    }
    let cancelled = false;
    const preloader = new Image();
    const commit = () => {
      if (cancelled) return;
      setDisplaySrc(gatewaySrc);
    };
    preloader.onload = () => {
      if (typeof preloader.decode === 'function') {
        preloader.decode().then(commit, commit);
      } else {
        commit();
      }
    };
    preloader.onerror = commit;
    preloader.src = gatewaySrc;
    return () => {
      cancelled = true;
      preloader.onload = null;
      preloader.onerror = null;
    };
  }, [gatewaySrc, retainWhileLoading]);
  if (!viewActive) return null;

  return (
    <img
      src={displaySrc}

      decoding={decoding}
      onError={event => {
        if (displaySrc !== src) {
          setDisplaySrc(src);
          return;
        }
        onError?.(event);
      }}
      {...props}
    />
  );
});
