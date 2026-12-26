import { createUuid } from '../id';
import type { ComicPanel, ComicPoint } from './comicTypes';

export type ComicLayoutTemplateCategory = 'narrative' | 'hero' | 'strip';

export interface ComicLayoutTemplateCategoryMeta {
  id: ComicLayoutTemplateCategory;
  label: string;
}

export const COMIC_LAYOUT_TEMPLATE_CATEGORIES: ComicLayoutTemplateCategoryMeta[] = [
  { id: 'narrative', label: '常用叙事' },
  { id: 'hero', label: '主次焦点' },
  { id: 'strip', label: '多格叙事' },
];

export interface ComicLayoutTemplate {
  id: string;
  label: string;
  description: string;
  category: ComicLayoutTemplateCategory;
  panelCount: number;
  buildPanels: (gutterX: number, gutterY: number) => ComicPanel[];
}

export const rectToPolygon = (x: number, y: number, w: number, h: number): ComicPoint[] => [
  { x, y },
  { x: x + w, y },
  { x: x + w, y: y + h },
  { x, y: y + h },
];

const makePanel = (name: string, points: ComicPoint[], zIndex: number): ComicPanel => ({
  id: createUuid(),
  name,
  points,
  rotation: 0,
  zIndex,
  borderColor: '#111827',
  borderWidth: 2,
  backgroundColor: '#ffffff',
  prompt: '',
  negativePrompt: '',
  anchors: [],
  useCoords: true,
});

const buildRowGridPanels = (
  rowHeights: number[],
  rowCols: number[][],
  gx: number,
  gy: number,
): ComicPanel[] => {
  const margin = 0.04;
  const usableW = Math.max(0.1, 1 - margin * 2);
  const usableH = Math.max(0.1, 1 - margin * 2);
  const totalHWeight = rowHeights.reduce((sum, v) => sum + v, 0) || 1;
  const availH = Math.max(0.1, usableH - gy * Math.max(0, rowHeights.length - 1));

  const panels: ComicPanel[] = [];
  let cursorY = margin;
  let idx = 0;
  for (let r = 0; r < rowHeights.length; r++) {
    const h = (rowHeights[r] / totalHWeight) * availH;
    const cols = rowCols[r];
    const totalWWeight = cols.reduce((sum, v) => sum + v, 0) || 1;
    const availW = Math.max(0.1, usableW - gx * Math.max(0, cols.length - 1));
    let cursorX = margin;
    for (let c = 0; c < cols.length; c++) {
      const w = (cols[c] / totalWWeight) * availW;
      panels.push(makePanel(`第 ${idx + 1} 格`, rectToPolygon(cursorX, cursorY, w, h), idx + 1));
      cursorX += w + gx;
      idx += 1;
    }
    cursorY += h + gy;
  }
  return panels;
};

export const COMIC_LAYOUT_TEMPLATES: ComicLayoutTemplate[] = [
  {
    id: 'classic-4-121',
    label: '经典 4 格（1-2-1）',
    description: '上宽格引入、中双格对切、下宽格收尾',
    category: 'narrative',
    panelCount: 4,
    buildPanels: (gx, gy) =>
      buildRowGridPanels([0.30, 0.36, 0.34], [[1], [0.5, 0.5], [1]], gx, gy),
  },
  {
    id: 'grid-2x2',
    label: '均衡 2×2 四格',
    description: '四等分叙事页，节奏平稳',
    category: 'narrative',
    panelCount: 4,
    buildPanels: (gx, gy) =>
      buildRowGridPanels([0.5, 0.5], [[0.5, 0.5], [0.5, 0.5]], gx, gy),
  },
  {
    id: 'single-splash',
    label: '单格满页跨幅',
    description: '空白单格，适合自由一刀切分',
    category: 'narrative',
    panelCount: 1,
    buildPanels: () => [makePanel('第 1 格', rectToPolygon(0.04, 0.04, 0.92, 0.92), 1)],
  },
  {
    id: 'two-horizontal',
    label: '双横格',
    description: '上下对半双景，适合对话或场景对比',
    category: 'narrative',
    panelCount: 2,
    buildPanels: (gx, gy) => buildRowGridPanels([0.5, 0.5], [[1], [1]], gx, gy),
  },
  {
    id: 'two-vertical',
    label: '双竖格',
    description: '左右对半双竖格，适合人物并立或对峙',
    category: 'narrative',
    panelCount: 2,
    buildPanels: (gx, gy) => buildRowGridPanels([1], [[0.5, 0.5]], gx, gy),
  },
  {
    id: 'three-horizontal',
    label: '三段叙事',
    description: '三行均分横格，依次推进动作或时间',
    category: 'narrative',
    panelCount: 3,
    buildPanels: (gx, gy) => buildRowGridPanels([1, 1, 1], [[1], [1], [1]], gx, gy),
  },
  {
    id: 'hero-top',
    label: '上方主镜头',
    description: '上方大画幅主镜头 + 下方双格接续',
    category: 'hero',
    panelCount: 3,
    buildPanels: (gx, gy) =>
      buildRowGridPanels([0.62, 0.38], [[1], [0.5, 0.5]], gx, gy),
  },
  {
    id: 'hero-right',
    label: '右侧主镜头',
    description: '日漫右起主格 + 左上下双格',
    category: 'hero',
    panelCount: 3,
    buildPanels: (gx, gy) => {
      const m = 0.04;
      const usableW = 1 - m * 2;
      const usableH = 1 - m * 2;
      const leftW = (usableW - gx) * 0.38;
      const rightW = usableW - gx - leftW;
      const leftH = (usableH - gy) / 2;
      return [
        makePanel('第 1 格', rectToPolygon(m, m, leftW, leftH), 1),
        makePanel('第 2 格', rectToPolygon(m, m + leftH + gy, leftW, leftH), 2),
        makePanel('第 3 格', rectToPolygon(m + leftW + gx, m, rightW, usableH), 3),
      ];
    },
  },
  {
    id: 'dynamic-l-shape',
    label: '动感 L 型 4 格',
    description: '左高立绘格 + 右侧三连特写',
    category: 'hero',
    panelCount: 4,
    buildPanels: (gx, gy) => {
      const m = 0.04;
      const usableW = 1 - m * 2;
      const usableH = 1 - m * 2;
      const leftW = (usableW - gx) * 0.44;
      const rightW = usableW - gx - leftW;
      const rightH = (usableH - gy * 2) / 3;
      return [
        makePanel('主立绘格', rectToPolygon(m, m, leftW, usableH), 1),
        makePanel('右上格', rectToPolygon(m + leftW + gx, m, rightW, rightH), 2),
        makePanel('右中格', rectToPolygon(m + leftW + gx, m + rightH + gy, rightW, rightH), 3),
        makePanel('右下格', rectToPolygon(m + leftW + gx, m + (rightH + gy) * 2, rightW, rightH), 4),
      ];
    },
  },
  {
    id: 'fp-orthodox-2',
    label: '日漫右竖左双 4 格',
    description: '上宽格引出，下层右高竖格配左双小格',
    category: 'hero',
    panelCount: 4,
    buildPanels: (gx, gy) => {
      const m = 0.04;
      const usableW = 1 - m * 2;
      const usableH = 1 - m * 2;
      const topH = (usableH - gy) / 3;
      const bottomH = usableH - gy - topH;
      const colW = (usableW - gx) / 2;
      const leftSmallH = (bottomH - gy) / 2;
      return [
        makePanel('第 1 格', rectToPolygon(m, m, usableW, topH), 1),
        makePanel('第 2 格', rectToPolygon(m + colW + gx, m + topH + gy, colW, bottomH), 2),
        makePanel('第 3 格', rectToPolygon(m, m + topH + gy, colW, leftSmallH), 3),
        makePanel('第 4 格', rectToPolygon(m, m + topH + gy + leftSmallH + gy, colW, leftSmallH), 4),
      ];
    },
  },
  {
    id: 'opening-panorama',
    label: '开场全景',
    description: '顶部宽幅定场，下方四格展开剧情',
    category: 'narrative',
    panelCount: 5,
    buildPanels: (gx, gy) =>
      buildRowGridPanels([0.30, 0.35, 0.35], [[1], [0.5, 0.5], [0.5, 0.5]], gx, gy),
  },
  {
    id: 'grid-six',
    label: '六格叙事',
    description: '工整 2×3 六格，适合稳步推进长剧情',
    category: 'strip',
    panelCount: 6,
    buildPanels: (gx, gy) =>
      buildRowGridPanels([1, 1, 1], [[0.5, 0.5], [0.5, 0.5], [0.5, 0.5]], gx, gy),
  },
  {
    id: 'bleed-slanted-4',
    label: '上下出血斜切四格',
    description: '顶底满幅，中排斜切双格',
    category: 'narrative',
    panelCount: 4,
    buildPanels: (gx, gy) => {
      const top = 0.30;
      const bottom = 0.65;
      // 底格斜边外延至纸边，中排两格沿同一斜率让出格缝。
      const slant = (x: number) => bottom + (x - 0.5) * 0.08;
      const left = 0.44 - gx / 2;
      const right = 0.44 + gx / 2;
      return [
        { ...makePanel('第 1 格', rectToPolygon(0, 0, 1, top), 1), bleed: true },
        makePanel('第 2 格', [
          { x: 0.56 + gx / 2, y: top + gy }, { x: 0.96, y: top + gy },
          { x: 0.96, y: slant(0.96) - gy }, { x: right, y: slant(right) - gy },
        ], 2),
        makePanel('第 3 格', [
          { x: 0.04, y: top + gy }, { x: 0.56 - gx / 2, y: top + gy },
          { x: left, y: slant(left) - gy }, { x: 0.04, y: slant(0.04) - gy },
        ], 3),
        { ...makePanel('第 4 格', [
          { x: 0, y: slant(0) }, { x: 1, y: slant(1) }, { x: 1, y: 1 }, { x: 0, y: 1 },
        ], 4), bleed: true },
      ];
    },
  },
  {
    id: 'bleed-inset',
    label: '满页出血叠框',
    description: '全页主镜头，右上叠框',
    category: 'hero',
    panelCount: 2,
    buildPanels: () => [
      { ...makePanel('第 1 格', rectToPolygon(0, 0, 1, 1), 1), bleed: true },
      { ...makePanel('第 2 格', rectToPolygon(0.58, 0.06, 0.36, 0.26), 2), inset: true },
    ],
  },
  {
    id: 'bleed-open-4',
    label: '单侧出血与无框格',
    description: '右上出血，左下无框',
    category: 'hero',
    panelCount: 4,
    buildPanels: (gx, gy) => {
      const [topLeft, topRight, bottomLeft, bottomRight] =
        buildRowGridPanels([0.55, 0.45], [[0.40, 0.60], [0.55, 0.45]], gx, gy);
      const { x, y } = topRight.points[3];
      return [
        { ...topRight, name: '第 1 格', zIndex: 1, points: rectToPolygon(x, 0, 1 - x, y), bleed: true },
        { ...topLeft, name: '第 2 格', zIndex: 2 },
        { ...bottomLeft, borderWidth: 0 },
        bottomRight,
      ];
    },
  },
];
