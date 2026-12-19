import { useId, useLayoutEffect, type RefObject } from 'react';
import { isSidebarTransitioning, subscribeSidebarTransition } from '../services/sidebarTransition';

export interface GlassRefractionEdges {
  top?: boolean;
  right?: boolean;
  bottom?: boolean;
  left?: boolean;
}

export interface GlassRefractionRadii {
  topLeft: number;
  topRight: number;
  bottomRight: number;
  bottomLeft: number;
}

export interface GlassRefractionOptions {
  edges?: GlassRefractionEdges;
  enabled?: boolean;
}

interface NormalizedEdges {
  top: boolean;
  right: boolean;
  bottom: boolean;
  left: boolean;
}

const MAX_TEXTURE_AREA = 262144; // 512 * 512：按面积封顶，宽工具栏也能保留 1:1 边缘像素。
const MAX_CACHE_ENTRIES = 32;
const RESIZE_DEBOUNCE_MS = 120;

const textureCache = new Map<string, string>();

const normalizeEdges = (edges?: GlassRefractionEdges): NormalizedEdges => ({
  top: edges?.top !== false,
  right: edges?.right !== false,
  bottom: edges?.bottom !== false,
  left: edges?.left !== false,
});

const normalizeRadii = (
  width: number,
  height: number,
  radius: number | GlassRefractionRadii,
  edges: NormalizedEdges,
): GlassRefractionRadii => {
  const raw = typeof radius === 'number'
    ? { topLeft: radius, topRight: radius, bottomRight: radius, bottomLeft: radius }
    : radius;
  const maxCorner = Math.min(width, height) / 2;
  const safe = (value: number) => (Number.isFinite(value) ? Math.max(0, value) : 0);
  // 与拼接缝相邻的圆角强制归零，避免开缝一侧出现弧形畸变。
  let topLeft = edges.top && edges.left ? safe(raw.topLeft) : 0;
  let topRight = edges.top && edges.right ? safe(raw.topRight) : 0;
  let bottomRight = edges.bottom && edges.right ? safe(raw.bottomRight) : 0;
  let bottomLeft = edges.bottom && edges.left ? safe(raw.bottomLeft) : 0;

  // 按 CSS border-radius 比例缩放避免相邻圆角重叠，同时不超过半短边。
  const scale = Math.min(
    1,
    topLeft + topRight > width && topLeft + topRight > 0 ? width / (topLeft + topRight) : 1,
    bottomLeft + bottomRight > width && bottomLeft + bottomRight > 0 ? width / (bottomLeft + bottomRight) : 1,
    topLeft + bottomLeft > height && topLeft + bottomLeft > 0 ? height / (topLeft + bottomLeft) : 1,
    topRight + bottomRight > height && topRight + bottomRight > 0 ? height / (topRight + bottomRight) : 1,
  );
  topLeft = Math.min(maxCorner, topLeft * scale);
  topRight = Math.min(maxCorner, topRight * scale);
  bottomRight = Math.min(maxCorner, bottomRight * scale);
  bottomLeft = Math.min(maxCorner, bottomLeft * scale);

  return { topLeft, topRight, bottomRight, bottomLeft };
};

const parseCornerRadius = (value: string, width: number, height: number): number => {
  const token = value.trim().split(/\s+/)[0] || '';
  if (!token) return 0;
  const numeric = parseFloat(token);
  if (!Number.isFinite(numeric) || numeric <= 0) return 0;
  if (token.endsWith('%')) {
    return (numeric / 100) * Math.min(width, height);
  }
  return numeric;
};

const readCornerRadii = (style: CSSStyleDeclaration, width: number, height: number): GlassRefractionRadii => ({
  topLeft: parseCornerRadius(style.borderTopLeftRadius, width, height),
  topRight: parseCornerRadius(style.borderTopRightRadius, width, height),
  bottomRight: parseCornerRadius(style.borderBottomRightRadius, width, height),
  bottomLeft: parseCornerRadius(style.borderBottomLeftRadius, width, height),
});

const getCachedTexture = (key: string): string | undefined => {
  const hit = textureCache.get(key);
  if (hit === undefined) return undefined;
  // LRU：命中后移到末尾。
  textureCache.delete(key);
  textureCache.set(key, hit);
  return hit;
};

const setCachedTexture = (key: string, dataUrl: string) => {
  if (textureCache.has(key)) textureCache.delete(key);
  textureCache.set(key, dataUrl);
  while (textureCache.size > MAX_CACHE_ENTRIES) {
    const oldest = textureCache.keys().next().value;
    if (oldest === undefined) break;
    textureCache.delete(oldest);
  }
};

/** 仅用于测试重置全局共享纹理缓存。 */
export const clearGlassDisplacementCache = () => {
  textureCache.clear();
};

/**
 * 按实际像素距离生成圆角矩形向内采样法线图（凸透镜边缘感）。
 * 正 scale 下 feDisplacementMap 会向元件内部取样，避免拉取盒外像素或在视口边缘涂抹。
 */
export const createGlassDisplacementMap = (
  width: number,
  height: number,
  radius: number | GlassRefractionRadii,
  edges?: GlassRefractionEdges,
) => {
  const normalizedEdges = normalizeEdges(edges);
  const ratio = Math.min(1, Math.sqrt(MAX_TEXTURE_AREA / Math.max(1, width * height)));
  const mapWidth = Math.max(1, Math.round(width * ratio));
  const mapHeight = Math.max(1, Math.round(height * ratio));
  const pixels = new Uint8ClampedArray(mapWidth * mapHeight * 4);
  const radii = normalizeRadii(width, height, radius, normalizedEdges);
  const maxRadius = Math.max(radii.topLeft, radii.topRight, radii.bottomRight, radii.bottomLeft);
  const band = Math.min(16, Math.max(6, maxRadius * 0.8), Math.min(width, height) / 3);
  const halfW = width / 2;
  const halfH = height / 2;

  for (let y = 0; y < mapHeight; y++) {
    const py = (y + 0.5) * height / mapHeight - halfH;
    const sy = py < 0 ? -1 : 1;
    const vActive = sy < 0 ? normalizedEdges.top : normalizedEdges.bottom;
    for (let x = 0; x < mapWidth; x++) {
      const px = (x + 0.5) * width / mapWidth - halfW;
      const sx = px < 0 ? -1 : 1;
      const hActive = sx < 0 ? normalizedEdges.left : normalizedEdges.right;
      const i = (y * mapWidth + x) * 4;

      if (!hActive && !vActive) {
        pixels[i] = 128;
        pixels[i + 1] = 128;
        pixels[i + 2] = 128;
        pixels[i + 3] = 255;
        continue;
      }

      const r = sy < 0
        ? (sx < 0 ? radii.topLeft : radii.topRight)
        : (sx < 0 ? radii.bottomLeft : radii.bottomRight);
      const qx = hActive ? Math.abs(px) - halfW + r : -Infinity;
      const qy = vActive ? Math.abs(py) - halfH + r : -Infinity;
      const ox = Math.max(qx, 0);
      const oy = Math.max(qy, 0);
      const corner = Math.hypot(ox, oy);
      const depth = r - corner - Math.min(Math.max(qx, qy), 0);
      const strength = band > 0 ? Math.max(0, 1 - Math.max(0, depth) / band) ** 2 : 0;

      // 向内采样法线 = -向外法线（左侧 +X，右侧 -X，顶部 +Y，底部 -Y）。
      let outNx = 0;
      let outNy = 0;
      if (corner > 0) {
        outNx = sx * ox / corner;
        outNy = sy * oy / corner;
      } else if (qx > qy) {
        outNx = sx;
      } else {
        outNy = sy;
      }

      pixels[i] = Math.round(127.5 - outNx * strength * 127.5);
      pixels[i + 1] = Math.round(127.5 - outNy * strength * 127.5);
      pixels[i + 2] = 128;
      pixels[i + 3] = 255;
    }
  }
  return { width: mapWidth, height: mapHeight, pixels };
};

const buildTextureKey = (
  width: number,
  height: number,
  radii: GlassRefractionRadii,
  edges: NormalizedEdges,
) => {
  const q = (v: number) => Math.round(v * 2) / 2;
  const edgeMask = `${edges.top ? 1 : 0}${edges.right ? 1 : 0}${edges.bottom ? 1 : 0}${edges.left ? 1 : 0}`;
  return `${Math.round(width)}:${Math.round(height)}:${q(radii.topLeft)},${q(radii.topRight)},${q(radii.bottomRight)},${q(radii.bottomLeft)}:${edgeMask}`;
};

const isLayoutPaused = (root: HTMLElement) =>
  root.dataset.agentResizing === 'true' || root.dataset.sidebarTransitioning === 'true' || isSidebarTransitioning();

/** 只在挂载、尺寸或主题改变时更新背景透镜，不追踪鼠标，也不采样作品。 */
export const useGlassRefraction = (
  ref: RefObject<HTMLElement | null>,
  options?: GlassRefractionOptions,
) => {
  const id = 'nai-glass-contour-' + useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const edgeTop = options?.edges?.top !== false;
  const edgeRight = options?.edges?.right !== false;
  const edgeBottom = options?.edges?.bottom !== false;
  const edgeLeft = options?.edges?.left !== false;
  const enabled = options?.enabled !== false;

  useLayoutEffect(() => {
    const element = ref.current;
    if (!enabled || !element || typeof CSS === 'undefined' || !CSS.supports?.('backdrop-filter', 'url("#nai-glass-lens")')) return;
    const root = document.documentElement;
    const edges: NormalizedEdges = { top: edgeTop, right: edgeRight, bottom: edgeBottom, left: edgeLeft };
    let svg: SVGSVGElement | undefined;
    let geometry = '';
    let lastScale: string | null = null;
    let resizeTimer: number | null = null;
    let deferredRefresh = false;

    const cancelPendingResize = () => {
      if (resizeTimer !== null) {
        window.clearTimeout(resizeTimer);
        resizeTimer = null;
      }
      deferredRefresh = false;
    };

    const clear = () => {
      cancelPendingResize();
      svg?.remove();
      svg = undefined;
      geometry = '';
      lastScale = null;
      element.style.removeProperty('--nai-glass-contour');
    };

    const update = () => {
      if (root.dataset.themeMaterial !== 'glass' || root.dataset.themeRefraction !== 'true') {
        clear();
        return;
      }
      const scaleRaw = getComputedStyle(root).getPropertyValue('--nai-glass-refraction').trim();
      const scaleNum = parseFloat(scaleRaw);
      if (!scaleRaw || !Number.isFinite(scaleNum) || scaleNum <= 0) {
        clear();
        return;
      }
      const width = element.offsetWidth;
      const height = element.offsetHeight;
      if (!width || !height) return;

      const radii = normalizeRadii(width, height, readCornerRadii(getComputedStyle(element), width, height), edges);
      const next = buildTextureKey(width, height, radii, edges);
      if (next !== geometry) {
        let dataUrl = getCachedTexture(next);
        if (!dataUrl) {
          const map = createGlassDisplacementMap(width, height, radii, edges);
          const canvas = document.createElement('canvas');
          canvas.width = map.width;
          canvas.height = map.height;
          const context = canvas.getContext('2d');
          if (!context) return;
          const image = context.createImageData(map.width, map.height);
          image.data.set(map.pixels);
          context.putImageData(image, 0, 0);
          dataUrl = canvas.toDataURL();
          setCachedTexture(next, dataUrl);
        }
        if (!svg) {
          svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
          svg.setAttribute('aria-hidden', 'true');
          svg.style.cssText = 'position:fixed;width:0;height:0;pointer-events:none';
          svg.innerHTML = `<defs><filter id="${id}" filterUnits="userSpaceOnUse" primitiveUnits="userSpaceOnUse" x="0" y="0" color-interpolation-filters="sRGB"><feImage x="0" y="0" preserveAspectRatio="none" result="contour"/><feDisplacementMap in="SourceGraphic" in2="contour" xChannelSelector="R" yChannelSelector="G"/></filter></defs>`;
          document.body.append(svg);
          lastScale = null;
        }
        // 固定实际采样范围，避免按背景重绘矩形重新解释百分比透镜。
        for (const node of [svg.querySelector('filter')!, svg.querySelector('feImage')!]) {
          node.setAttribute('width', String(width));
          node.setAttribute('height', String(height));
        }
        svg.querySelector('feImage')!.setAttribute('href', dataUrl);
        geometry = next;
        element.style.setProperty('--nai-glass-contour', `url("#${id}")`);
      }

      if (scaleRaw !== lastScale) {
        svg?.querySelector('feDisplacementMap')?.setAttribute('scale', scaleRaw);
        lastScale = scaleRaw;
      }
    };

    const flushDeferred = () => {
      if (!deferredRefresh || isLayoutPaused(root)) return;
      deferredRefresh = false;
      update();
    };

    const onResize = () => {
      if (isLayoutPaused(root)) {
        if (resizeTimer !== null) {
          window.clearTimeout(resizeTimer);
          resizeTimer = null;
        }
        deferredRefresh = true;
        return;
      }
      // 首次从 0 尺寸展开立即生成；后续尺寸变化防抖，避免拖动或过渡每帧编码 PNG。
      if (!geometry) {
        update();
        return;
      }
      if (resizeTimer !== null) window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(() => {
        resizeTimer = null;
        if (isLayoutPaused(root)) {
          deferredRefresh = true;
          return;
        }
        update();
      }, RESIZE_DEBOUNCE_MS);
    };

    const onThemeChange = () => {
      if (isLayoutPaused(root)) {
        deferredRefresh = true;
        return;
      }
      update();
    };

    update();
    const resize = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(onResize);
    resize?.observe(element);
    const unsubscribeSidebar = subscribeSidebarTransition(active => {
      if (!active) flushDeferred();
    });
    window.addEventListener('nai-theme-change', onThemeChange);
    // 不监听 root.style，避免拖动助手面板宽度等高频样式写入触发无关折射重算。
    const observer = new MutationObserver(mutations => {
      let sawThemeAttr = false;
      let sawLayoutState = false;
      for (const m of mutations) {
        if (m.attributeName === 'data-agent-resizing' || m.attributeName === 'data-sidebar-transitioning') {
          sawLayoutState = true;
        } else {
          sawThemeAttr = true;
        }
      }
      if (sawLayoutState && !isLayoutPaused(root)) {
        flushDeferred();
      }
      if (sawThemeAttr && !isLayoutPaused(root)) {
        update();
      } else if (sawThemeAttr) {
        deferredRefresh = true;
      }
    });
    observer.observe(root, {
      attributes: true,
      attributeFilter: ['class', 'data-theme-material', 'data-theme-refraction', 'data-agent-resizing', 'data-sidebar-transitioning'],
    });

    return () => {
      window.removeEventListener('nai-theme-change', onThemeChange);
      unsubscribeSidebar();
      resize?.disconnect();
      observer.disconnect();
      clear();
    };
  }, [id, ref, enabled, edgeTop, edgeRight, edgeBottom, edgeLeft]);
};
