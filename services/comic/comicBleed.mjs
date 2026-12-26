/** 只有整条边贴合原纸才出血。两区生成时先对整页判定，不能拿子图边界代替纸边。 */
export function pageBleedSide(a, b, eps = 0.002) {
  if (a.x === b.x && a.y === b.y) return undefined;
  const near = (v, target) => Math.abs(v - target) <= eps;
  if (Math.abs(a.x - b.x) >= Math.abs(a.y - b.y)) {
    if (near(a.y, 0) && near(b.y, 0)) return 'top';
    if (near(a.y, 1) && near(b.y, 1)) return 'bottom';
  } else {
    if (near(a.x, 0) && near(b.x, 0)) return 'left';
    if (near(a.x, 1) && near(b.x, 1)) return 'right';
  }
  return undefined;
}

export const isFullPageBleedEdge = (a, b, eps) => pageBleedSide(a, b, eps) !== undefined;

export function getPageBleedEdges(points, eps) {
  const edges = { top: false, right: false, bottom: false, left: false };
  points.forEach((a, index) => {
    const side = pageBleedSide(a, points[(index + 1) % points.length], eps);
    if (side) edges[side] = true;
  });
  return edges;
}

/** 旧版默认深色框跟随黑白格缝换色，用户自选色保持不变。 */
export function resolveComicFrameColor(color, isFlashback) {
  const value = color?.trim().toLowerCase();
  if (value && value !== '#111827' && /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/.test(value)) return value;
  return isFlashback ? '#ffffff' : '#0a0a0a';
}
