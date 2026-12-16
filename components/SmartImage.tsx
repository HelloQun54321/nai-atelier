import { t, useLanguage } from '../services/i18n';
import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { isSidebarTransitioning, subscribeSidebarTransition } from '../services/sidebarTransition';
import { findScrollRootFast, observeIntersection, observeResize } from '../services/sharedObservers';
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
const loadedImageUrls = new Set<string>();
const loadedDisplayBySourceKey = new Map<string, { url: string; variantWidth: number }>();

const buildLoadedSourceKey = (
  src: string,
  thumbnailVariant?: string,
  previewTransform?: string,
  pin?: boolean,
): string => `${src}\0${thumbnailVariant || ''}\0${previewTransform || ''}\0${pin ? '1' : '0'}`;

const isImageUrlLoaded = (url: string): boolean => Boolean(url) && !url.startsWith('blob:') && loadedImageUrls.has(url);

const markImageUrlLoaded = (url: string, sourceKey?: string, variantWidth = 0) => {
  if (!url || url.startsWith('blob:')) return;
  loadedImageUrls.delete(url);
  loadedImageUrls.add(url);
  if (loadedImageUrls.size > MAX_LOADED_IMAGE_CACHE) {
    const oldest = loadedImageUrls.values().next().value;
    if (oldest !== undefined) loadedImageUrls.delete(oldest);
  }
  if (sourceKey) {
    loadedDisplayBySourceKey.delete(sourceKey);
    loadedDisplayBySourceKey.set(sourceKey, { url, variantWidth });
    if (loadedDisplayBySourceKey.size > MAX_LOADED_IMAGE_CACHE) {
      const oldestKey = loadedDisplayBySourceKey.keys().next().value;
      if (oldestKey !== undefined) loadedDisplayBySourceKey.delete(oldestKey);
    }
  }
};

const forgetImageUrlLoaded = (url: string, sourceKey?: string) => {
  if (url) loadedImageUrls.delete(url);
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
  loadedImageUrls.clear();
  loadedDisplayBySourceKey.clear();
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
  /** 同一图片切换到本地缓存时，保留已显示画面直到新地址加载完成。 */
  retainWhileLoading?: boolean;
  /** 请求缩略图时附加 pin=1：网关将该图标记为固定保留，不参与 LRU 淘汰（封面图持久本地化）。 */
  pin?: boolean;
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
  retainWhileLoading = false,
  className = 'h-full w-full object-cover',
  containerClassName = 'relative h-full w-full overflow-hidden bg-gray-200 dark:bg-gray-900',
  onError,
  onLoad,
  pin = false,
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
  const [displaySrc, setDisplaySrc] = useState(() => initialCached?.url ?? '');
  const displaySrcRef = useRef(initialCached?.url ?? '');
  const [variantWidth, setVariantWidth] = useState(() => {
    const base = ratchetVariantWidth(0, 160 * Math.max(1, window.devicePixelRatio || 1));
    return initialCached && initialCached.variantWidth > base ? initialCached.variantWidth : base;
  });
  const variantFloorRef = useRef(variantWidth);
  const [loaded, setLoaded] = useState(() => Boolean(initialCached));
  const [lastLoadedSrc, setLastLoadedSrc] = useState(() => initialCached?.url ?? '');
  const [failed, setFailed] = useState(false);
  const [useOriginal, setUseOriginal] = useState(false);
  const [retryToken, setRetryToken] = useState(0);
  const [upgradeActivatedSrc, setUpgradeActivatedSrc] = useState('');
  const [upgradeDisplaySrc, setUpgradeDisplaySrc] = useState('');
  const [upgradeLoaded, setUpgradeLoaded] = useState(false);
  const [upgradeFailed, setUpgradeFailed] = useState(false);
  const previousResetDepsRef = useRef({ src, previewTransform, retryToken });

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
      displaySrcRef.current = cached.url;
      setDisplaySrc(cached.url);
      setActivatedSrc(src);
      setLoaded(true);
      setFailed(false);
      setUseOriginal(false);
      return;
    }
    setLoaded(false);
    setFailed(false);
    setUseOriginal(false);
    setDisplaySrc('');
    displaySrcRef.current = '';
    setActivatedSrc('');
  }, [src, previewTransform, retryToken, thumbnailVariant, pin, viewActive]);

  // 懒加载激活：仅在页面可见时挂载共享观察器；隐藏期间不激活任何新图片。
  useEffect(() => {
    if (!viewActive || !src || activatedSrc === src) return;
    const node = containerRef.current;
    if (!node || eager || !('IntersectionObserver' in window)) {
      setActivatedSrc(src);
      return;
    }
    const root = findScrollRootFast(node);
    // 提前约 0.75 屏预取缩略图：滚到时已就绪，又不会一次性发出过多并发请求堵塞 6 连接池。
    const preloadDistance = Math.min(900, Math.max(480, Math.round((root?.clientHeight || window.innerHeight || 800) * 0.75)));
    let unobserve = () => {};
    unobserve = observeIntersection(node, { root, rootMargin: `${preloadDistance}px 0px` }, entries => {
      // 同一目标可能在一批内先离开再进入；不能漏掉后续的进入记录。
      if (!entries.some(entry => entry.isIntersecting)) return;
      setActivatedSrc(src);
      unobserve();
    });
    return () => unobserve();
  }, [eager, src, viewActive, activatedSrc]);

  // 页面隐藏时已激活的图保持展示（见上方激活 effect）；只有真正激活过的源才算可渲染。
  const activated = eager || activatedSrc === src;
  const upgradeTarget = upgradeSrc && upgradeSrc !== src ? upgradeSrc : undefined;

  // 升级源随目标变化重置；页面隐藏/显示不重置（与主图同样保留已显示内容）。
  useEffect(() => {
    setUpgradeActivatedSrc('');
    setUpgradeDisplaySrc('');
    setUpgradeLoaded(false);
    setUpgradeFailed(false);
  }, [upgradeTarget, retryToken]);

  // 升级源懒加载激活：仅在页面可见时进行。
  useEffect(() => {
    if (!viewActive || !upgradeTarget || upgradeActivatedSrc === upgradeTarget) return;
    const node = containerRef.current;
    if (!node || eager || !('IntersectionObserver' in window)) {
      setUpgradeActivatedSrc(upgradeTarget);
      return;
    }
    const root = findScrollRootFast(node);
    // 升级源只在卡片接近/进入视口时触发，避免与低清首屏同时抢带宽。
    const upgradeDistance = Math.max(root?.clientHeight ? Math.round(root.clientHeight * 0.2) : 0, 160);
    let unobserve = () => {};
    unobserve = observeIntersection(node, { root, rootMargin: `${upgradeDistance}px 0px` }, entries => {
      if (!entries.some(entry => entry.isIntersecting)) return;
      setUpgradeActivatedSrc(upgradeTarget);
      unobserve();
    });
    return () => unobserve();
  }, [eager, upgradeTarget, viewActive, upgradeActivatedSrc]);

  const upgradeActivated = Boolean(upgradeTarget) && (eager || upgradeActivatedSrc === upgradeTarget);

  useEffect(() => {
    if (!activated || !src) {
      displaySrcRef.current = '';
      setDisplaySrc('');
      return;
    }
    const showImage = (url: string) => {
      // 原图回退或非网关源的地址不随缩略档位变化；同地址不会再触发 load，不能重置为透明。
      if (displaySrcRef.current === url) return;
      displaySrcRef.current = url;
      setLoaded(retryToken === 0 && isImageUrlLoaded(url));
      setFailed(false);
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
    const displayUrl = pin && thumbnailUrl.startsWith('/api/media') ? `${thumbnailUrl}&pin=1` : thumbnailUrl;
    if (!isMobileViewport()) {
      showImage(displayUrl);
      return;
    }
    const resource = acquireMobileThumbnailUrl(displayUrl);
    let active = true;
    resource.promise.then(objectUrl => {
      if (active) showImage(objectUrl);
    }).catch(error => {
      if (active && error?.name !== 'AbortError') setUseOriginal(true);
    });
    return () => {
      active = false;
      resource.release();
    };
  }, [activated, pin, src, useOriginal, thumbnailVariant, variantWidth, previewTransform, retryToken]);

  useEffect(() => {
    if (!upgradeActivated || !upgradeTarget) {
      setUpgradeDisplaySrc('');
      return;
    }
    setUpgradeLoaded(false);
    setUpgradeFailed(false);
    if (!canUseMediaGateway(upgradeTarget)) {
      setUpgradeLoaded(retryToken === 0 && isImageUrlLoaded(upgradeTarget));
      setUpgradeDisplaySrc(upgradeTarget);
      return;
    }
    const upgradeUrl = buildMediaUrl(upgradeTarget, upgradeVariant ?? 'thumb-960', previewTransform);
    if (!isMobileViewport()) {
      setUpgradeLoaded(retryToken === 0 && isImageUrlLoaded(upgradeUrl));
      setUpgradeDisplaySrc(upgradeUrl);
      return;
    }
    const resource = acquireMobileThumbnailUrl(upgradeUrl);
    let active = true;
    resource.promise.then(objectUrl => {
      if (active) setUpgradeDisplaySrc(objectUrl);
    }).catch(() => {
      // 移动端缓存失败时回退到网关 URL，不再尝试直连远程源。
      if (active) setUpgradeDisplaySrc(upgradeUrl);
    });
    return () => {
      active = false;
      resource.release();
    };
  }, [upgradeActivated, upgradeTarget, upgradeVariant, previewTransform, retryToken]);

  const handleImageError = () => {
    forgetImageUrlLoaded(displaySrcRef.current, sourceCacheKey);
    if (!useOriginal && canUseMediaGateway(src)) {
      setUseOriginal(true);
      return;
    }
    setFailed(true);
    onErrorRef.current?.();
  };

  const imageSources = activated && displaySrc && !failed ? [displaySrc] : [];
  const showRetained = retainWhileLoading && Boolean(lastLoadedSrc) && !loaded && !failed;
  if (showRetained && lastLoadedSrc !== displaySrc) imageSources.unshift(lastLoadedSrc);

  return (
    <div ref={containerRef} className={containerClassName}>
      {imageSources.map(imageSrc => (
        <img
          key={`${imageSrc}:${retryToken}`}
          src={imageSrc}
          data-agent-original-src={getMobileOriginalUrl(src)}
          alt={imageSrc === displaySrc ? alt : ''}
          aria-hidden={imageSrc !== displaySrc || undefined}
          className={`${className} ${loaded || (showRetained && imageSrc === lastLoadedSrc) ? 'opacity-100' : 'opacity-0'} ${imageSrc !== displaySrc ? 'absolute inset-0 pointer-events-none' : ''}`}
          onLoad={event => {
            if (imageSrc !== displaySrc) return;
            if (event.currentTarget.naturalWidth > 0) markImageUrlLoaded(displaySrc, sourceCacheKey, variantFloorRef.current);
            setLoaded(true);
            if (retainWhileLoading) setLastLoadedSrc(displaySrc);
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
            if (event.currentTarget.naturalWidth > 0) markImageUrlLoaded(upgradeDisplaySrc);
            setUpgradeLoaded(true);
          }}
          onError={() => {
            forgetImageUrlLoaded(upgradeDisplaySrc);
            setUpgradeFailed(true);
          }}
          decoding="async"
          loading="eager"
        />
      )}
      {activated && !loaded && !failed && !upgradeLoaded && !(retainWhileLoading && lastLoadedSrc) && <div className="smart-image-shimmer absolute inset-0 flex items-center justify-center text-xs text-gray-400"><span className="animate-pulse">{t("加载中…")}</span></div>}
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
      data-agent-original-src={gatewaySrc}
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
