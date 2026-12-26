export interface PanelTrimPolygonSpec {
  id: string;
  /** 画格顶点，归一化到本次生图的画布。 */
  points: Array<[number, number]>;
  borderWidth: number;
  borderColor?: string;
  inset?: boolean;
  insetHaloPx?: number;
  /** 只允许整页真实纸边出血，分区中缝不在此列。 */
  pageBleedEdges?: { top?: boolean; right?: boolean; bottom?: boolean; left?: boolean };
}

export interface PanelTrimComposition {
  mode: 'full-page' | 'single-panel-patch';
  gutterColor: string;
  isFlashback?: boolean;
  basePageImage?: string;
  panels: PanelTrimPolygonSpec[];
  /** 单格回贴时保持不变的邻格及上层叠框。 */
  protectedPanels?: PanelTrimPolygonSpec[];
  axisCropPx?: number;
  slantedCropPx?: number;
  maxCliffScanPx?: number;
}

interface TrimRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

interface PanelTrimPlan {
  source: TrimRect;
  destination: TrimRect;
  polygon: string;
  frame: string;
  borderColor: string;
  borderWidth: number;
  halo: number;
  feather?: string;
}

export function validatePanelTrimComposition(value: unknown): PanelTrimComposition;
export function planPanelProtection(
  spec: PanelTrimComposition,
  width: number,
  height: number,
): Array<{ polygon: string; strokeWidth: number }>;
export function planPanelTrims(
  spec: PanelTrimComposition,
  rgba: Uint8Array | Uint8ClampedArray,
  width: number,
  height: number,
): PanelTrimPlan[];
