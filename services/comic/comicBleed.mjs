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

/** 以旋转后的纸面位置判断出血，返回未旋转的像素坐标，供已有绘图变换直接使用。 */
export function panelFrameSegments(points, width, height, rotation = 0) {
  if (points.length < 3) return [];
  const px = points.map(({ x, y }) => ({ x: x * width, y: y * height }));
  let paper = points;
  if (rotation) {
    const xs = px.map(p => p.x), ys = px.map(p => p.y);
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
    const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
    const angle = rotation * Math.PI / 180, cos = Math.cos(angle), sin = Math.sin(angle);
    paper = px.map(({ x, y }) => ({
      x: (cx + (x - cx) * cos - (y - cy) * sin) / width,
      y: (cy + (x - cx) * sin + (y - cy) * cos) / height,
    }));
  }
  const bleed = paper.map((a, i) => isFullPageBleedEdge(a, paper[(i + 1) % paper.length]));
  const start = bleed.indexOf(true);
  if (start < 0) return [[...px, px[0]]];
  const segments = [];
  let path;
  for (let i = 0; i < px.length; i++) {
    const index = (start + i) % px.length;
    if (bleed[index]) {
      path = undefined;
      continue;
    }
    if (!path) {
      path = [px[index]];
      segments.push(path);
    }
    path.push(px[(index + 1) % px.length]);
  }
  return segments;
}

export function panelFramePath(points, width, height, rotation) {
  return panelFrameSegments(points, width, height, rotation).map(segment => {
    const closed = segment[0] === segment[segment.length - 1];
    return 'M' + (closed ? segment.slice(0, -1) : segment).map(p => p.x + ' ' + p.y).join('L') + (closed ? 'Z' : '');
  }).join('');
}
