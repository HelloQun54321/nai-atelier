import { pageBleedSide } from './comicBleed.mjs';

const bounded = (value, limit) => Number.isFinite(value) && value >= 0 && value <= limit;
const optionalFlag = value => value === undefined || typeof value === 'boolean';
const color = value => typeof value === 'string' && /^#(?:[\da-f]{3}|[\da-f]{6})$/i.test(value);
const area2 = points => points.reduce((sum, [x, y], i) => {
  const [x2, y2] = points[(i + 1) % points.length];
  return sum + x * y2 - y * x2;
}, 0);

function validPanel(panel) {
  if (!panel || typeof panel.id !== 'string' || !panel.id.length || panel.id.length > 256
    || !bounded(panel.borderWidth, 64) || (panel.borderColor !== undefined && !color(panel.borderColor))
    || !optionalFlag(panel.inset) || (panel.insetHaloPx !== undefined && !bounded(panel.insetHaloPx, 128))) return false;
  const bleed = panel.pageBleedEdges;
  if (bleed !== undefined && (!bleed || typeof bleed !== 'object' || Array.isArray(bleed)
    || !Object.entries(bleed).every(([key, value]) => ['top', 'right', 'bottom', 'left'].includes(key) && optionalFlag(value)))) return false;
  const points = panel.points;
  return Array.isArray(points) && points.length >= 3 && points.length <= 64
    && points.every(p => Array.isArray(p) && p.length === 2 && bounded(p[0], 1) && bounded(p[1], 1))
    && Math.abs(area2(points)) > 1e-10;
}

/** 网关在提交前校验，浏览器与服务端合成时也只接受有界数值和十六进制颜色。 */
export function validatePanelTrimComposition(value) {
  if (!value || !['full-page', 'single-panel-patch'].includes(value.mode)
    || !color(value.gutterColor) || !optionalFlag(value.isFlashback)
    || !Array.isArray(value.panels) || !value.panels.length || value.panels.length > 32
    || (value.mode === 'single-panel-patch' && value.panels.length !== 1)
    || !value.panels.every(validPanel)
    || (value.protectedPanels !== undefined && (value.mode !== 'single-panel-patch'
      || !Array.isArray(value.protectedPanels) || value.protectedPanels.length > 32
      || !value.protectedPanels.every(validPanel)))
    || [value.axisCropPx, value.slantedCropPx].some(n => n !== undefined && !bounded(n, 34))
    || (value.maxCliffScanPx !== undefined && !(Number.isInteger(value.maxCliffScanPx) && bounded(value.maxCliffScanPx, 38)))
    || (value.basePageImage !== undefined && (typeof value.basePageImage !== 'string' || value.basePageImage.length > 28_000_000
      || !/^(?:data:image\/(?:png|jpeg|webp);base64,)?[a-zA-Z0-9+/=\s]+$/.test(value.basePageImage)))) {
    throw Object.assign(new Error('漫画分镜合成参数无效'), { code: 'generation_output_invalid' });
  }
  if (value.basePageImage && !value.basePageImage.startsWith('data:')) {
    const data = value.basePageImage.trim();
    const type = data.startsWith('/9j/') ? 'jpeg' : data.startsWith('UklGR') ? 'webp' : 'png';
    return { ...value, basePageImage: `data:image/${type};base64,${data}` };
  }
  return value;
}

function scanBand({ a, dx, dy, nx, ny }, { rgba, width, height }, flashback, limit = 38) {
  const coverage = [];
  for (let depth = 0; depth <= limit; depth++) {
    let hits = 0;
    for (let i = 0; i < 60; i++) {
      const t = 0.14 + 0.72 * i / 59;
      // 从第一行像素中心起算，反向边的 d=0 也落在格内。
      const x = Math.floor(a.x + dx * t + nx * (depth + 0.5));
      const y = Math.floor(a.y + dy * t + ny * (depth + 0.5));
      if (x < 0 || x >= width || y < 0 || y >= height) continue;
      const k = 4 * (y * width + x);
      const luma = 0.299 * rgba[k] + 0.587 * rgba[k + 1] + 0.114 * rgba[k + 2];
      if (flashback ? luma > 200 : luma < 65) hits++;
    }
    coverage.push(hits / 60);
  }
  const start = coverage.findIndex(v => v >= 0.70);
  if (start < 0 || start > 4) return 0;
  let after = start + 1;
  while (coverage[after] >= 0.70) after++;
  // 扫到尽头仍为暗部，或之后三行平均仍深，不把它当成边框。
  return after + 2 <= limit && (coverage[after] + coverage[after + 1] + coverage[after + 2]) / 3 < 0.72 ? after : 0;
}

const distance = ({ a, nx, ny }, p) => (p.x - a.x) * nx + (p.y - a.y) * ny;
const path = points => `M${points.map(p => `${p.x} ${p.y}`).join('L')}Z`;
const haloRadius = panel => panel.borderWidth && panel.inset ? (panel.insetHaloPx ?? 14) + 2 : 0;
const pixels = (panel, width, height) => panel.points.map(([x, y]) => ({ x: x * width, y: y * height }));

/** 只为可能碰到目标的邻格生成保护区，包含原有框线和上层叠框的隔离光环。 */
export function planPanelProtection(spec, width, height) {
  if (!spec.protectedPanels?.length) return [];
  const target = spec.panels[0];
  const points = pixels(target, width, height);
  const xs = points.map(p => p.x), ys = points.map(p => p.y);
  const left = Math.min(...xs), right = Math.max(...xs), top = Math.min(...ys), bottom = Math.max(...ys);
  const guards = [];
  for (const panel of spec.protectedPanels) {
    const polygon = pixels(panel, width, height);
    const strokeWidth = Math.max(panel.borderWidth, 2 * haloRadius(panel));
    const pad = target.borderWidth + strokeWidth / 2 + 1;
    if (polygon.every(p => p.x < left - pad) || polygon.every(p => p.x > right + pad)
      || polygon.every(p => p.y < top - pad) || polygon.every(p => p.y > bottom + pad)) continue;
    guards.push({ polygon: path(polygon), strokeWidth });
  }
  return guards;
}

function safeSource(dst, edges, center) {
  let left = 0, right = 0, top = 0, bottom = 0;
  for (const { nx, ny, crop } of edges) {
    if (Math.abs(nx) > Math.abs(ny)) {
      if (nx > 0) left = Math.max(left, crop / nx);
      else right = Math.max(right, -crop / nx);
    } else if (ny > 0) top = Math.max(top, crop / ny);
    else bottom = Math.max(bottom, -crop / ny);
  }
  const w = dst.width - left - right, h = dst.height - top - bottom;
  let scale = Math.min(w / dst.width, h / dst.height);
  let x = dst.left + left + (w - dst.width * scale) / 2;
  let y = dst.top + top + (h - dst.height * scale) / 2;
  // 极窄格的短斜边投影可能占满包围盒，直接以重心内收同样满足各边 22% 的上限。
  if (scale <= 0) {
    scale = 0.78;
    x = dst.left + (center.x - dst.left) * (1 - scale);
    y = dst.top + (center.y - dst.top) * (1 - scale);
  }
  // 斜边的包围盒角点不在画格上。逐边核对采样点的法向距离，必要时以重心为锚等比补足。
  let extra = 0;
  for (const edge of edges) {
    const d = distance(edge, {
      x: x + (edge.a.x - dst.left) * scale,
      y: y + (edge.a.y - dst.top) * scale,
    });
    const toCenter = distance(edge, center);
    if (d < edge.crop && toCenter > edge.crop) extra = Math.max(extra, (edge.crop - d) / (toCenter - d));
  }
  x += (center.x - x) * extra;
  y += (center.y - y) * extra;
  scale *= 1 - extra;
  return { left: x, top: y, width: dst.width * scale, height: dst.height * scale };
}

// 无框格在非出血边内缩 5px；纸边留足模糊核，避免满幅处产生白缝。
function featherPath(edges) {
  const offset = edge => edge.bleed ? -16 : 5;
  return path(edges.map((edge, i) => {
    const prev = edges[(i + edges.length - 1) % edges.length];
    const det = prev.nx * edge.ny - prev.ny * edge.nx;
    const d = offset(edge), p = offset(prev);
    let dx = d * edge.nx, dy = d * edge.ny;
    if (Math.abs(det) > 1e-6) {
      dx = (p * edge.ny - d * prev.ny) / det;
      dy = (d * prev.nx - p * edge.nx) / det;
    }
    const k = 32 / Math.max(32, Math.hypot(dx, dy));
    return { x: edge.a.x + dx * k, y: edge.a.y + dy * k };
  }));
}

function planPanel(panel, spec, image) {
  const { width, height } = image;
  const points = pixels(panel, width, height);
  if (area2(panel.points) < 0) points.reverse();
  const xs = points.map(p => p.x), ys = points.map(p => p.y);
  const left = Math.floor(Math.min(...xs)), top = Math.floor(Math.min(...ys));
  const destination = { left, top, width: Math.ceil(Math.max(...xs)) - left, height: Math.ceil(Math.max(...ys)) - top };
  const center = {
    x: xs.reduce((a, b) => a + b) / points.length,
    y: ys.reduce((a, b) => a + b) / points.length,
  };
  const normalized = p => ({ x: p.x / width, y: p.y / height });
  const trim = spec.mode !== 'single-panel-patch' && panel.borderWidth > 0;
  const edges = [];
  for (const [i, a] of points.entries()) {
    const b = points[(i + 1) % points.length];
    const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy);
    if (!len) continue;
    const side = pageBleedSide(normalized(a), normalized(b), 1.5 / Math.min(width, height));
    const bleed = side && panel.pageBleedEdges?.[side] && [a, b].every(p => (
      { left: p.x, right: width - p.x, top: p.y, bottom: height - p.y }[side] <= 1.5
    ));
    const edge = { a, b, dx, dy, nx: -dy / len, ny: dx / len, bleed, crop: 0 };
    if (!bleed && trim) {
      const band = scanBand(edge, image, spec.isFlashback, spec.maxCliffScanPx);
      const base = Math.abs(dx) > 2 && Math.abs(dy) > 2 ? spec.slantedCropPx ?? 10.5 : spec.axisCropPx ?? 6.5;
      edge.crop = Math.max(0, Math.min(Math.max(base, band ? band + 2 : 0), 34, distance(edge, center) * 0.22));
    }
    edges.push(edge);
  }
  const framed = panel.borderWidth > 0;
  return {
    destination,
    source: trim ? safeSource(destination, edges, center) : destination,
    polygon: path(points),
    frame: framed ? edges.filter(e => !e.bleed).map(({ a, b }) => `M${a.x} ${a.y}L${b.x} ${b.y}`).join('') : '',
    borderColor: panel.borderColor ?? (spec.isFlashback ? '#ffffff' : '#0a0a0a'),
    borderWidth: panel.borderWidth,
    halo: spec.mode === 'full-page' ? haloRadius(panel) : 0,
    feather: framed ? undefined : featherPath(edges),
  };
}

export function planPanelTrims(spec, rgba, width, height) {
  const image = { rgba, width, height };
  return [...spec.panels].sort((a, b) => Number(!!a.inset) - Number(!!b.inset)).map(panel => planPanel(panel, spec, image));
}
