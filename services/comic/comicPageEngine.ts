import type { CharacterParams, NAIParams } from '../../types';
import { getDefaultStepsForModel, isNaiMediumModel } from '../naiModels';
import type { NaiRuntimeConfig } from '../naiRuntime';
import {
  clampAnchorCoord,
  getPanelBoundingBox,
  matchFreeOpusResolution,
  pointInPolygon,
  rectToPolygon,
  rotatePointAround,
} from './comicGeometry';
import {
  getGuidePanelPolygon,
  hasAnySlantedEdge,
  hasSteepDiagonalPanels,
  panelToLayoutGuide,
  resolveEffectiveLayoutPanels,
  resolveLayoutLockConfig,
  type ComicAiZoneRect,
  type ResolvedLayoutLockConfig,
} from './comicLayoutTemplateRenderer';
import {
  COMIC_ANCHOR_HARD_LIMIT,
  COMIC_ANCHOR_SOFT_LIMIT,
} from './comicPromptBuilder';
import {
  assembleV5TextSafePrompt,
  buildComicBubbleSlotPrompt,
  cleanCommaList,
  COMIC_CLEAN_VECTOR_NEGATIVE_TAGS,
  COMIC_CLEAN_VECTOR_POSITIVE_TAGS,
  resolveComicBubblePromptTags,
  resolveComicQualityPreset,
  resolveComicTailDirection,
  sanitizeComicNegativeConflicts,
} from './comicPromptShared';
import {
  resolveComicGenerationReferences,
  resolveComicReferenceCapabilities,
} from './comicReferences';
import type {
  ComicAiGuidePanel,
  ComicAnchor,
  ComicPageDraft,
  ComicPanel,
  ComicPoint,
} from './comicTypes';

export type ComicPageZoneOperation = 'inpaint' | 'image-to-image' | 'text-to-image';

export interface ResolvedComicPageOperation {
  operation: ComicPageZoneOperation;
  lockConfig: ResolvedLayoutLockConfig;
  /** V5 局部重绘暂不支持精准参考时，自动切换为实测通过的图生图锁框以保留精准参考。 */
  usedImg2ImgRefFallback: boolean;
  img2ImgStrength: number;
  img2ImgNoise: number;
}

export interface ComicPageMappedAnchor {
  anchor: ComicAnchor;
  panelId: string;
  /** 整页归一化坐标 0..1 */
  pageX: number;
  pageY: number;
}

export interface ComicPageZonePlan {
  zoneIndex: 0 | 1;
  label: string;
  rect: ComicAiZoneRect;
  resolution: { width: number; height: number };
  panelIds: string[];
  guidePanels: ComicAiGuidePanel[];
  /** 归属本区、已完成整页映射并重映射到本区局部坐标 0..1 的定位点。 */
  zoneAnchors: Array<ComicPageMappedAnchor & { localX: number; localY: number }>;
  activeSlotCount: number;
  mergedGhostBgCount: number;
  guardLevel: 'ok' | 'soft-warning' | 'hard-exceeded';
}

export interface ComicPagePlan {
  effectiveSplit: 'single' | 'dual-vertical' | 'dual-horizontal';
  splitRatio: number;
  autoSplitTriggered: boolean;
  totalPanels: number;
  totalActiveAnchors: number;
  zones: ComicPageZonePlan[];
  overallLevel: 'ok' | 'soft-warning' | 'hard-exceeded';
}

export interface CompiledComicPageZoneRequest {
  operation: ComicPageZoneOperation;
  prompt: string;
  negative: string;
  params: NAIParams;
  warnings: string[];
  lockConfig: ResolvedLayoutLockConfig;
  usedImg2ImgRefFallback: boolean;
  img2ImgStrength: number;
  img2ImgNoise: number;
}

const WHOLE_PAGE_EMPTY_BUBBLE_GLOBAL_NEGATIVE = 'text, speech text, dialogue text, lettering';
/** 明确背景提示词检测：命中的分镜格不再额外注入全页 sceneAtmosphere，避免背景词堆叠。 */
export const EXPLICIT_BACKGROUND_REGEX = /\b(?:background|indoor|outdoor|room|library|classroom|hallway|corridor|street|alley|city|sky|clouds|sunset|night|evening|rain|snow|forest|park|school|cafe|window|sunlight|moonlight|lighting|shadows|scenery|landscape|beach|train|station|rooftop|bridge|bedroom|kitchen)\b/i;

const clamp01 = (v: number): number => Math.min(1, Math.max(0, Number.isFinite(v) ? v : 0.5));

const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const stripDuplicateBubbleDialogue = (prompt: string, bubbleText?: string): string => {
  const literal = (bubbleText || '').trim();
  if (!literal || !prompt.trim()) return prompt.trim();
  const escaped = escapeRegExp(literal);
  const dupPattern = new RegExp(
    `(?:\\b(?:saying|speaking|shouting|whispering|thinking)\\b\\s*)?(?:["'「『]${escaped}["'」』])`,
    'gi',
  );
  return cleanCommaList(prompt.replace(dupPattern, ''));
};

const getPolygonCentroid = (poly: ComicPoint[]): ComicPoint => {
  if (!poly.length) return { x: 0.5, y: 0.5 };
  let sx = 0;
  let sy = 0;
  for (const pt of poly) {
    sx += pt.x;
    sy += pt.y;
  }
  return { x: sx / poly.length, y: sy / poly.length };
};

/** 若点略微越出斜切/异形格多边形，沿质心连线温和拉回格内。 */
const clampPointIntoPolygon = (point: ComicPoint, poly: ComicPoint[]): ComicPoint => {
  if (poly.length < 3 || pointInPolygon(point, poly)) {
    return { x: clampAnchorCoord(point.x), y: clampAnchorCoord(point.y) };
  }
  const centroid = getPolygonCentroid(poly);
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 8; i += 1) {
    const mid = (lo + hi) / 2;
    const candidate = {
      x: centroid.x + (point.x - centroid.x) * mid,
      y: centroid.y + (point.y - centroid.y) * mid,
    };
    if (pointInPolygon(candidate, poly)) lo = mid;
    else hi = mid;
  }
  const safeT = Math.max(0, lo * 0.94);
  return {
    x: clampAnchorCoord(centroid.x + (point.x - centroid.x) * safeT),
    y: clampAnchorCoord(centroid.y + (point.y - centroid.y) * safeT),
  };
};

/**
 * 将格内局部归一化定位点 `(anchor.x, anchor.y)` 精确换算到整页归一化坐标 `0..1`。
 * 旋转计算与 `ComicCanvas` / `panelToLayoutGuide` 完全同源。
 */
export const mapPanelLocalAnchorToPage = (
  panel: ComicPanel,
  anchor: Pick<ComicAnchor, 'x' | 'y'>,
  pageWidth: number,
  pageHeight: number,
): { x: number; y: number } => {
  const rawPoints = panel.points && panel.points.length >= 3
    ? panel.points
    : rectToPolygon(0, 0, 1, 1);
  const rawBounds = getPanelBoundingBox(rawPoints, 1, 1);
  let pt: ComicPoint = {
    x: rawBounds.minX + clamp01(anchor.x) * Math.max(0.01, rawBounds.width),
    y: rawBounds.minY + clamp01(anchor.y) * Math.max(0.01, rawBounds.height),
  };
  const aspect = Math.max(1, pageWidth) / Math.max(1, pageHeight);
  let effectivePoly = rawPoints;
  if (panel.rotation) {
    const center = { x: rawBounds.cx, y: rawBounds.cy };
    pt = rotatePointAround(pt, center, panel.rotation, aspect);
    effectivePoly = rawPoints.map(p => rotatePointAround(p, center, panel.rotation, aspect));
  }
  return clampPointIntoPolygon(pt, effectivePoly);
};

/**
 * 决策当前页面整页生成的底层通道：
 * - 关锁框或无画格 → `text-to-image`（纯文生图自由排版）
 * - 开锁框 + 开启精准参考 + 当前模型局部重绘暂不支持精准参考 → 自动降级为 `image-to-image` 锁框底图以保留精准参考
 * - 其余开锁框场景 → `inpaint`（Variant C+ 精准锁框默认首选）
 */
export const resolveComicPageOperation = (
  page: ComicPageDraft,
  runtime?: NaiRuntimeConfig | null,
): ResolvedComicPageOperation => {
  const lockConfig = resolveLayoutLockConfig(page);
  const effectivePanels = resolveEffectiveLayoutPanels(page);
  const hasDiagonal = hasSteepDiagonalPanels(effectivePanels);
  const img2ImgStrength = hasDiagonal ? 0.8 : 0.85;
  const img2ImgNoise = hasDiagonal ? 0.04 : 0.05;

  if (!lockConfig.enabled) {
    return {
      operation: 'text-to-image',
      lockConfig,
      usedImg2ImgRefFallback: false,
      img2ImgStrength,
      img2ImgNoise,
    };
  }

  const hasActivePreciseRefs = Boolean(
    page.characterReferences?.enabled && page.characterReferences.slots.length > 0,
  );
  const caps = resolveComicReferenceCapabilities(page.v5Model, runtime);
  if (hasActivePreciseRefs && !caps.preciseInpainting && caps.precise) {
    return {
      operation: 'image-to-image',
      lockConfig,
      usedImg2ImgRefFallback: true,
      img2ImgStrength,
      img2ImgNoise,
    };
  }

  return {
    operation: 'inpaint',
    lockConfig,
    usedImg2ImgRefFallback: false,
    img2ImgStrength,
    img2ImgNoise,
  };
};

/** 寻找最贴近 0.5 且尽量不横穿任何格内部的自然分镜缝坐标，并报告该缝横穿的格子数。 */
const findCleanSplitRatio = (
  guidePanels: ComicAiGuidePanel[],
  axis: 'vertical' | 'horizontal',
): { ratio: number; cuts: number } => {
  if (guidePanels.length <= 1) return { ratio: 0.5, cuts: 0 };
  const candidates = new Set<number>([0.5]);
  for (const p of guidePanels) {
    const start = axis === 'vertical' ? p.y : p.x;
    const end = axis === 'vertical' ? p.y + p.height : p.x + p.width;
    if (start > 0.25 && start < 0.75) candidates.add(Math.round(start * 1000) / 1000);
    if (end > 0.25 && end < 0.75) candidates.add(Math.round(end * 1000) / 1000);
  }
  let best = 0.5;
  let bestCuts = 0;
  let bestScore = Infinity;
  for (const rawCandidate of candidates) {
    const c = Math.min(0.72, Math.max(0.28, rawCandidate));
    let cuts = 0;
    let countA = 0;
    let countB = 0;
    for (const p of guidePanels) {
      const start = axis === 'vertical' ? p.y : p.x;
      const end = axis === 'vertical' ? p.y + p.height : p.x + p.width;
      const mid = (start + end) / 2;
      if (start + 0.015 < c && end - 0.015 > c) cuts += 1;
      if (mid < c) countA += 1;
      else countB += 1;
    }
    const imbalance = Math.abs(countA - countB);
    const score = cuts * 10 + imbalance * 1.5 + Math.abs(c - 0.5) * 4;
    if (score < bestScore) {
      bestScore = score;
      best = c;
      bestCuts = cuts;
    }
  }
  return { ratio: best, cuts: bestCuts };
};

const getSortedPanels = (page: ComicPageDraft): ComicPanel[] => {
  const panels = page.panels || [];
  return [...panels]
    .map((panel, index) => ({ panel, index }))
    .sort((a, b) => {
      const az = Number.isFinite(a.panel.zIndex) ? a.panel.zIndex : 0;
      const bz = Number.isFinite(b.panel.zIndex) ? b.panel.zIndex : 0;
      return az - bz || a.index - b.index;
    })
    .map(({ panel }) => panel);
};

/** 同格内若有几乎重合的启用定位点，做轻微水平摊开并保持在格内。 */
const spreadNearCoincidentAnchors = (
  items: ComicPageMappedAnchor[],
  guideById: Map<string, ComicAiGuidePanel>,
): ComicPageMappedAnchor[] => {
  const byPanel = new Map<string, ComicPageMappedAnchor[]>();
  for (const item of items) {
    const list = byPanel.get(item.panelId) || [];
    list.push({ ...item });
    byPanel.set(item.panelId, list);
  }
  const result: ComicPageMappedAnchor[] = [];
  for (const [panelId, list] of byPanel) {
    const guide = guideById.get(panelId);
    const poly = guide ? getGuidePanelPolygon(guide) : [];
    const span = guide ? Math.max(0.04, guide.width * 0.14) : 0.04;
    for (let i = 0; i < list.length; i += 1) {
      for (let j = i + 1; j < list.length; j += 1) {
        const dx = list[j].pageX - list[i].pageX;
        const dy = list[j].pageY - list[i].pageY;
        if (Math.hypot(dx, dy) < 0.03) {
          const offset = Math.min(0.05, span * 0.5);
          const pA = clampPointIntoPolygon({ x: list[i].pageX - offset, y: list[i].pageY }, poly);
          const pB = clampPointIntoPolygon({ x: list[j].pageX + offset, y: list[j].pageY }, poly);
          list[i].pageX = pA.x;
          list[i].pageY = pA.y;
          list[j].pageX = pB.x;
          list[j].pageY = pB.y;
        }
      }
    }
    result.push(...list);
  }
  return result;
};

/**
 * 汇总整页 `page.panels` 的定位点并按格应用防幽灵克隆规则（同格有角色时，把 `no humans` 纯背景点合并进该格主角色）。
 */
const filterMappedAnchorsWithGhostRule = <T extends ComicPageMappedAnchor>(
  mapped: T[],
  dialogueMode: ComicPageDraft['dialogueMode'],
): {
  kept: T[];
  mergedBgNotes: Map<string, string[]>;
  mergedGhostBgCount: number;
} => {
  const active = mapped.filter(
    item => item.anchor.enabled && (dialogueMode !== 'clean-vector' || item.anchor.kind !== 'bubble'),
  );
  const panelsWithChar = new Set<string>();
  for (const item of active) {
    if (item.anchor.kind === 'character') panelsWithChar.add(item.panelId);
  }

  const kept: T[] = [];
  const mergedBgNotes = new Map<string, string[]>();
  let mergedGhostBgCount = 0;

  for (const item of active) {
    if (item.anchor.kind === 'scene' && /\bno\s+humans\b/i.test(item.anchor.prompt)) {
      if (panelsWithChar.has(item.panelId)) {
        mergedGhostBgCount += 1;
        const cleaned = item.anchor.prompt.replace(/\bno\s+humans\b/gi, '').trim();
        if (cleaned) {
          mergedBgNotes.set(item.panelId, [...(mergedBgNotes.get(item.panelId) || []), cleaned]);
        }
        continue;
      }
    }
    kept.push(item);
  }
  return { kept, mergedBgNotes, mergedGhostBgCount };
};

const countImplicitCueSlots = (
  panels: ComicPanel[],
  keptAnchors: ComicPageMappedAnchor[],
): number => {
  const coveredPanelIds = new Set<string>();
  for (const item of keptAnchors) {
    if (item.anchor.kind !== 'bubble') coveredPanelIds.add(item.panelId);
  }
  let implicitCount = 0;
  for (const panel of panels) {
    if (!coveredPanelIds.has(panel.id) && (panel.prompt || '').trim()) {
      implicitCount += 1;
    }
  }
  return implicitCount;
};

/**
 * 基于 `page.panels` 规划整页（或超限时静默自动拆双区）生成任务。
 */
export const planComicPageZones = (page: ComicPageDraft): ComicPagePlan => {
  const sortedPanels = getSortedPanels(page);
  const guidePanels = sortedPanels.map(p => panelToLayoutGuide(p, page.width, page.height));
  const guideById = new Map(guidePanels.map(g => [g.id, g]));
  const panelById = new Map(sortedPanels.map(p => [p.id, p]));

  const rawMapped: ComicPageMappedAnchor[] = [];
  for (const panel of sortedPanels) {
    for (const anchor of panel.anchors || []) {
      if (!anchor.enabled) continue;
      if (page.dialogueMode === 'clean-vector' && anchor.kind === 'bubble') continue;
      const mapped = mapPanelLocalAnchorToPage(panel, anchor, page.width, page.height);
      rawMapped.push({
        anchor,
        panelId: panel.id,
        pageX: mapped.x,
        pageY: mapped.y,
      });
    }
  }
  const allMapped = spreadNearCoincidentAnchors(rawMapped, guideById);
  const wholeFiltered = filterMappedAnchorsWithGhostRule(allMapped, page.dialogueMode);
  const totalImplicit = countImplicitCueSlots(sortedPanels, wholeFiltered.kept);
  const totalActiveAnchors = wholeFiltered.kept.length + totalImplicit;
  const totalPanels = sortedPanels.length;

  const isLandscape = page.width > page.height;
  const maxSinglePanels = isLandscape ? 6 : 5;
  const exceedSweetSpot = totalPanels > maxSinglePanels || totalActiveAnchors > COMIC_ANCHOR_SOFT_LIMIT;

  let effectiveSplit: 'single' | 'dual-vertical' | 'dual-horizontal' = 'single';
  let autoSplitTriggered = false;
  let splitRatio = 0.5;
  if (exceedSweetSpot && totalPanels > 1) {
    const candidate = findCleanSplitRatio(guidePanels, isLandscape ? 'horizontal' : 'vertical');
    // B3：只有存在不横穿任何分镜格的自然缝（cuts === 0）才自动拆双区，绝不把跨线格生生腰斩。
    if (candidate.cuts === 0) {
      effectiveSplit = isLandscape ? 'dual-horizontal' : 'dual-vertical';
      autoSplitTriggered = true;
      splitRatio = candidate.ratio;
    }
  }

  const buildZone = (zoneIndex: 0 | 1, label: string, rect: ComicAiZoneRect): ComicPageZonePlan => {
    const zoneGuides = guidePanels.filter(g => {
      const cx = g.x + g.width / 2;
      const cy = g.y + g.height / 2;
      if (effectiveSplit === 'single') return true;
      if (effectiveSplit === 'dual-vertical') {
        return zoneIndex === 0 ? cy < rect.y + rect.height : cy >= rect.y;
      }
      return zoneIndex === 0 ? cx < rect.x + rect.width : cx >= rect.x;
    });
    const zonePanelIdSet = new Set(zoneGuides.map(g => g.id));
    const zonePanels = zoneGuides
      .map(g => panelById.get(g.id))
      .filter((p): p is ComicPanel => Boolean(p));

    const zoneMapped = allMapped
      .filter(item => {
        if (effectiveSplit === 'single') return true;
        if (zonePanelIdSet.has(item.panelId)) return true;
        if (effectiveSplit === 'dual-vertical') {
          return zoneIndex === 0 ? item.pageY < rect.y + rect.height : item.pageY >= rect.y;
        }
        return zoneIndex === 0 ? item.pageX < rect.x + rect.width : item.pageX >= rect.x;
      })
      .map(item => ({
        ...item,
        localX: clampAnchorCoord((item.pageX - rect.x) / Math.max(0.05, rect.width)),
        localY: clampAnchorCoord((item.pageY - rect.y) / Math.max(0.05, rect.height)),
      }));

    const filtered = filterMappedAnchorsWithGhostRule(zoneMapped, page.dialogueMode);
    const activeSlotCount = filtered.kept.length + countImplicitCueSlots(zonePanels, filtered.kept);
    const guardLevel: ComicPageZonePlan['guardLevel'] = activeSlotCount > COMIC_ANCHOR_HARD_LIMIT
      ? 'hard-exceeded'
      : activeSlotCount > COMIC_ANCHOR_SOFT_LIMIT
        ? 'soft-warning'
        : 'ok';

    const resolution = matchFreeOpusResolution(page.width * rect.width, page.height * rect.height);
    return {
      zoneIndex,
      label,
      rect,
      resolution,
      panelIds: zoneGuides.map(g => g.id),
      guidePanels: zoneGuides,
      zoneAnchors: zoneMapped,
      activeSlotCount,
      mergedGhostBgCount: filtered.mergedGhostBgCount,
      guardLevel,
    };
  };

  let zones: ComicPageZonePlan[];
  if (effectiveSplit === 'single') {
    zones = [buildZone(0, '整页', { x: 0, y: 0, width: 1, height: 1 })];
  } else if (effectiveSplit === 'dual-vertical') {
    zones = [
      buildZone(0, '上半页', { x: 0, y: 0, width: 1, height: splitRatio }),
      buildZone(1, '下半页', { x: 0, y: splitRatio, width: 1, height: 1 - splitRatio }),
    ];
  } else {
    zones = [
      buildZone(0, '左半页', { x: 0, y: 0, width: splitRatio, height: 1 }),
      buildZone(1, '右半页', { x: splitRatio, y: 0, width: 1 - splitRatio, height: 1 }),
    ];
  }

  const overallLevel: ComicPagePlan['overallLevel'] = zones.some(z => z.guardLevel === 'hard-exceeded')
    ? 'hard-exceeded'
    : zones.some(z => z.guardLevel === 'soft-warning')
      ? 'soft-warning'
      : 'ok';

  return {
    effectiveSplit,
    splitRatio,
    autoSplitTriggered,
    totalPanels,
    totalActiveAnchors,
    zones,
    overallLevel,
  };
};

const describeZoneLayoutGeometry = (
  localGuides: ComicAiGuidePanel[],
  isFlashback: boolean,
): string => {
  if (!localGuides.length) return '';
  if (localGuides.length === 1) return 'single full-bleed comic panel';
  const borderCue = isFlashback
    ? 'crisp white panel borders, black gutters, flashback manga page'
    : 'crisp panel borders, clean wide white gutters';
  const hasInset = localGuides.some(p => Boolean(p.inset));
  const hasBorderless = localGuides.some(p => Boolean(p.borderless));
  const hasDiagonal = hasSteepDiagonalPanels(localGuides) || hasAnySlantedEdge(localGuides);

  if (hasInset || hasBorderless || hasDiagonal) {
    if (hasInset) return `manga page with floating inset panel, ${borderCue}`;
    if (hasDiagonal) return `${localGuides.length}-panel dynamic diagonal manga page, ${borderCue}`;
    return `${localGuides.length}-panel manga page, ${borderCue}`;
  }

  const sorted = [...localGuides].sort((a, b) => (Math.abs(a.y - b.y) > 0.08 ? a.y - b.y : a.x - b.x));
  const rowCounts: number[] = [];
  let lastY = sorted[0].y;
  let currentCount = 0;
  for (const p of sorted) {
    if (Math.abs(p.y - lastY) > 0.12 && currentCount > 0) {
      rowCounts.push(currentCount);
      currentCount = 0;
      lastY = p.y;
    }
    currentCount += 1;
  }
  if (currentCount > 0) rowCounts.push(currentCount);
  const pattern = rowCounts.length >= 2 ? `${rowCounts.join('-')} panel arrangement` : `${localGuides.length}-panel layout`;
  return `${pattern}, ${borderCue}`;
};

const describePanelSpatialZone = (guide: ComicAiGuidePanel): string => {
  const poly = getGuidePanelPolygon(guide);
  const centroid = getPolygonCentroid(poly);
  const vBand = centroid.y < 0.34 ? 'upper' : centroid.y > 0.66 ? 'lower' : 'middle';
  const hBand = centroid.x < 0.34 ? 'left' : centroid.x > 0.66 ? 'right' : 'center';
  if (guide.inset) return `overlapping inset panel in ${vBand} ${hBand} area`;
  if (guide.width >= 0.72) return `${vBand} wide panel`;
  return `${vBand} ${hBand} area`;
};

/**
 * 为整页（或自动拆双区之一）编译 V5 请求。
 * - 不注入逐格模式的 `single panel` / 负向 `comic, manga panels` 防裂压制词；
 * - 每格 `panel.prompt` 精准绑到该格主定位点，无定位点则自动补格心场景点防串格；
 * - 所有 `Text:` 通过 `assembleV5TextSafePrompt` 严格置于对应槽末尾。
 */
export const buildComicPageZoneRequest = (
  page: ComicPageDraft,
  zone: ComicPageZonePlan,
  totalZoneCount: number,
  options?: {
    operation?: ComicPageZoneOperation;
    sharedSeed?: number;
    /** 强制置空种子：不读取 page.seed，仅保留显式传入的双区共享 sharedSeed。 */
    forceEmptySeed?: boolean;
    runtime?: NaiRuntimeConfig | null;
  },
): CompiledComicPageZoneRequest => {
  const warnings: string[] = [];
  const resolvedOp = resolveComicPageOperation(page, options?.runtime);
  const operation = options?.operation ?? resolvedOp.operation;
  const lockConfig = resolvedOp.lockConfig;
  const isFreeTxt2Img = operation === 'text-to-image';
  const isInfill = operation === 'inpaint';
  const isFlashback = lockConfig.gutterStyle === 'black-flashback';
  const sceneAtmosphere = (page.aiPage?.sceneAtmosphere || '').trim();

  const panelById = new Map((page.panels || []).map(p => [p.id, p]));
  const localGuides: ComicAiGuidePanel[] = zone.guidePanels.map(g => {
    const poly = getGuidePanelPolygon(g);
    return {
      ...g,
      x: (g.x - zone.rect.x) / Math.max(0.05, zone.rect.width),
      y: (g.y - zone.rect.y) / Math.max(0.05, zone.rect.height),
      width: g.width / Math.max(0.05, zone.rect.width),
      height: g.height / Math.max(0.05, zone.rect.height),
      points: poly.map(pt => ({
        x: (pt.x - zone.rect.x) / Math.max(0.05, zone.rect.width),
        y: (pt.y - zone.rect.y) / Math.max(0.05, zone.rect.height),
      })),
    };
  });

  const panelNumberById = new Map<string, number>();
  localGuides.forEach((g, idx) => panelNumberById.set(g.id, idx + 1));

  const { kept, mergedBgNotes, mergedGhostBgCount } = filterMappedAnchorsWithGhostRule(
    zone.zoneAnchors,
    page.dialogueMode,
  );
  if (mergedGhostBgCount > 0) {
    warnings.push(`${zone.label}已自动合并 ${mergedGhostBgCount} 个同格背景点，避免幽灵克隆`);
  }

  const panelPromptById = new Map<string, string>();
  const panelNegativeById = new Map<string, string>();
  for (const g of localGuides) {
    const panel = panelById.get(g.id);
    const cue = cleanCommaList(panel?.prompt || '');
    if (cue) panelPromptById.set(g.id, cue);
    const neg = cleanCommaList(panel?.negativePrompt || '');
    if (neg) panelNegativeById.set(g.id, neg);
  }

  const panelsCoveredByAnchors = new Set<string>();
  const panelsWithBackgroundCue = new Set<string>();
  for (const g of localGuides) {
    const cue = panelPromptById.get(g.id) || '';
    if (EXPLICIT_BACKGROUND_REGEX.test(cue)) panelsWithBackgroundCue.add(g.id);
  }
  for (const item of kept) {
    if (item.anchor.kind === 'bubble') continue;
    panelsCoveredByAnchors.add(item.panelId);
    if (EXPLICIT_BACKGROUND_REGEX.test(item.anchor.prompt)) {
      panelsWithBackgroundCue.add(item.panelId);
    }
  }

  const activeBubbles = page.dialogueMode === 'ai-bubble'
    ? kept.filter(item => item.anchor.kind === 'bubble')
    : [];
  const hasDialogueText = activeBubbles.some(item => Boolean(item.anchor.bubbleText?.trim()));
  const allBubblesEmpty = activeBubbles.length > 0 && !hasDialogueText;
  const quality = resolveComicQualityPreset(page.qualityPresetId, page.dialogueMode, hasDialogueText);

  const framingTags: string[] = [];
  const negParts: string[] = [sanitizeComicNegativeConflicts(page.globalNegativePrompt || '')];

  // 版式框架词：inpaint 由 1/8 二值掩码精确接管，不写冲突几何词；txt2img 写自然软分镜；img2img 写无冲突网格提示
  if (isFreeTxt2Img) {
    if (localGuides.length > 1) {
      framingTags.push('comic', 'multiple views');
      if (localGuides.some(g => Boolean(g.inset))) {
        framingTags.push('1.4::overlapping panels::');
      }
      if (isFlashback) {
        framingTags.push('black gutters', 'flashback manga page');
      }
      for (const g of localGuides) {
        const cue = panelPromptById.get(g.id);
        const panelNum = panelNumberById.get(g.id);
        if (cue && panelNum !== undefined) {
          framingTags.push(`Panel ${panelNum} (${describePanelSpatialZone(g)}): ${cue}`);
        }
      }
    } else if (isFlashback) {
      framingTags.push('black background', 'flashback manga page');
    }
  } else if (isInfill) {
    if (isFlashback) {
      framingTags.push('black gutters', 'flashback manga page');
    }
  } else {
    // image-to-image 保参考锁框底图
    const geoCue = describeZoneLayoutGeometry(localGuides, isFlashback);
    if (geoCue) framingTags.push(geoCue);
  }

  if (page.dialogueMode === 'clean-vector') {
    framingTags.push(COMIC_CLEAN_VECTOR_POSITIVE_TAGS);
    negParts.push(COMIC_CLEAN_VECTOR_NEGATIVE_TAGS);
  } else if (allBubblesEmpty) {
    negParts.push(WHOLE_PAGE_EMPTY_BUBBLE_GLOBAL_NEGATIVE);
  }

  if (quality.extraQualityTags) {
    framingTags.push(quality.extraQualityTags);
  }

  // 把每格的负面词（剔除与多格漫画冲突的词）安全合并进全局负面
  for (const neg of panelNegativeById.values()) {
    const cleanedNeg = sanitizeComicNegativeConflicts(neg);
    if (cleanedNeg) negParts.push(cleanedNeg);
  }

  if (totalZoneCount > 1 && sceneAtmosphere) {
    framingTags.push(sceneAtmosphere);
  }

  // 定位点编译为 CharacterParams
  const consumedPanelCue = new Set<string>();
  const consumedPanelBg = new Set<string>();
  const consumedPanelAtmosphere = new Set<string>();
  const zoneAnchorByPanelChars = new Map<string, Array<{ x: number; y: number }>>();
  for (const item of kept) {
    if (item.anchor.kind === 'character') {
      const list = zoneAnchorByPanelChars.get(item.panelId) || [];
      list.push({ x: item.localX, y: item.localY });
      zoneAnchorByPanelChars.set(item.panelId, list);
    }
  }

  const capped = kept.slice(0, COMIC_ANCHOR_HARD_LIMIT);
  if (kept.length > COMIC_ANCHOR_HARD_LIMIT) {
    warnings.push(`${zone.label}定位点超过 ${COMIC_ANCHOR_HARD_LIMIT} 槽硬上限，超出部分已被截断`);
  }

  const characters: CharacterParams[] = capped
    .map(item => {
      const { anchor, panelId } = item;
      const localItem = zone.zoneAnchors.find(z => z.anchor.id === anchor.id && z.panelId === panelId);
      const localX = localItem?.localX ?? clampAnchorCoord((item.pageX - zone.rect.x) / Math.max(0.05, zone.rect.width));
      const localY = localItem?.localY ?? clampAnchorCoord((item.pageY - zone.rect.y) / Math.max(0.05, zone.rect.height));
      const panelNum = panelNumberById.get(panelId);
      const panelPrefix = isFreeTxt2Img && localGuides.length > 1 && panelNum !== undefined
        ? `panel ${panelNum}`
        : '';

      if (anchor.kind === 'bubble') {
        const shapeTags = resolveComicBubblePromptTags({ shape: anchor.bubbleShape });
        const literalText = (anchor.bubbleText || '').trim();
        const extraNote = stripDuplicateBubbleDialogue(anchor.prompt || '', literalText);
        const charsInPanel = zoneAnchorByPanelChars.get(panelId) || [];
        let nearestSpeaker: { x: number; y: number } | undefined;
        let bestDist = Infinity;
        for (const sp of charsInPanel) {
          const d = Math.hypot(sp.x - localX, sp.y - localY);
          if (d < bestDist) {
            bestDist = d;
            nearestSpeaker = sp;
          }
        }
        const tailDir = resolveComicTailDirection({ x: localX, y: localY }, nearestSpeaker);
        const tailCue = tailDir ? `bubble tail pointing ${tailDir}` : '';
        const writingCue = literalText && anchor.bubbleWritingMode === 'vertical'
          ? 'tall speech bubble, vertical text'
          : '';
        const bubbleSlot = buildComicBubbleSlotPrompt({
          prefixParts: [panelPrefix],
          shapeTags,
          suffixParts: [writingCue, tailCue, extraNote],
          literalText,
          baseNegative: anchor.negativePrompt || '',
        });
        return {
          id: anchor.id,
          name: anchor.label,
          enabled: true,
          prompt: bubbleSlot.prompt,
          negativePrompt: bubbleSlot.negative,
          x: localX,
          y: localY,
        };
      }

      const parts: string[] = [];
      if (panelPrefix && !/\bpanel\s+\d+\b/i.test(anchor.prompt || '')) {
        parts.push(panelPrefix);
      }
      if (anchor.prompt?.trim()) parts.push(anchor.prompt.trim());

      // 把本分镜格画面词挂到该格第一个角色/场景锚点上，防止跨格串戏
      if (!consumedPanelCue.has(panelId)) {
        const cue = panelPromptById.get(panelId);
        if (cue) {
          parts.push(cue);
          consumedPanelCue.add(panelId);
        }
      }
      // 合并被防幽灵规则吸收的同格场景说明
      if (!consumedPanelBg.has(panelId)) {
        const bgNotes = mergedBgNotes.get(panelId);
        if (bgNotes?.length) {
          parts.push(...bgNotes);
          consumedPanelBg.add(panelId);
        }
      }
      if (sceneAtmosphere && !panelsWithBackgroundCue.has(panelId) && !consumedPanelAtmosphere.has(panelId)) {
        parts.push(sceneAtmosphere);
        consumedPanelAtmosphere.add(panelId);
      }

      const compiledPrompt = assembleV5TextSafePrompt(parts);
      if (!compiledPrompt) return null;
      return {
        id: anchor.id,
        name: anchor.label,
        enabled: true,
        prompt: compiledPrompt,
        negativePrompt: sanitizeComicNegativeConflicts(anchor.negativePrompt || ''),
        x: localX,
        y: localY,
      };
    })
    .filter((c): c is NonNullable<typeof c> => c !== null);

  // 某格写了画面提示词但未放置任何启用的角色/场景定位点时，自动在格心补一个场景定位点承载该格画面词
  for (const g of localGuides) {
    if (characters.length >= COMIC_ANCHOR_HARD_LIMIT) break;
    if (panelsCoveredByAnchors.has(g.id)) continue;
    const cue = panelPromptById.get(g.id);
    if (!cue) continue;
    const panelNum = panelNumberById.get(g.id);
    const panelPrefix = isFreeTxt2Img && localGuides.length > 1 && panelNum !== undefined && !/\bpanel\s+\d+\b/i.test(cue)
      ? `panel ${panelNum}`
      : '';
    const extraAtmosphere = sceneAtmosphere && !EXPLICIT_BACKGROUND_REGEX.test(cue) ? sceneAtmosphere : '';
    const compiledCue = assembleV5TextSafePrompt([panelPrefix, cue, extraAtmosphere]);
    if (!compiledCue) continue;
    const centroid = getPolygonCentroid(getGuidePanelPolygon(g));
    characters.push({
      id: `panel-cue-${g.id}`,
      name: g.label,
      enabled: true,
      prompt: compiledCue,
      negativePrompt: '',
      x: clampAnchorCoord(centroid.x),
      y: clampAnchorCoord(centroid.y),
    });
  }

  const isMedium = isNaiMediumModel(page.v5Model);
  const steps = isMedium ? 14 : (page.steps || getDefaultStepsForModel(page.v5Model));
  const effectiveSeed = options?.forceEmptySeed
    ? options?.sharedSeed
    : (page.seed !== undefined ? page.seed : options?.sharedSeed);
  const referenceParams = resolveComicGenerationReferences(page, {
    inpainting: isInfill,
    runtime: options?.runtime,
  });

  const params: NAIParams = {
    model: page.v5Model,
    width: zone.resolution.width,
    height: zone.resolution.height,
    steps,
    scale: page.scale || 5,
    sampler: isMedium ? 'k_euler_ancestral' : (page.sampler || 'k_euler_ancestral'),
    noiseSchedule: page.noiseSchedule || 'karras',
    cfgRescale: isMedium ? 0 : (page.cfgRescale ?? 0),
    variety: page.variety === true,
    qualityPresetId: quality.qualityPresetId,
    ucPresetId: isMedium ? 'heavy' : (page.ucPresetId || 'light'),
    ...(effectiveSeed !== undefined ? { seed: effectiveSeed } : {}),
    ...referenceParams,
    useCoords: characters.length > 0,
    characters,
  };

  return {
    operation,
    prompt: assembleV5TextSafePrompt([page.globalBasePrompt, ...framingTags]),
    negative: cleanCommaList(negParts.filter(Boolean).join(', ')),
    params,
    warnings,
    lockConfig,
    usedImg2ImgRefFallback: resolvedOp.usedImg2ImgRefFallback && operation === 'image-to-image',
    img2ImgStrength: resolvedOp.img2ImgStrength,
    img2ImgNoise: resolvedOp.img2ImgNoise,
  };
};

const loadImageElement = (url: string): Promise<HTMLImageElement> => new Promise((resolve, reject) => {
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => resolve(img);
  img.onerror = () => reject(new Error('加载分区成图失败'));
  img.src = url;
});

/**
 * 将超限自动拆双区依次生成的两张图片无缝拼合为一张完整漫画整页 PNG Blob。
 */
export const stitchComicZoneImages = async (
  zoneImageUrls: [string, string],
  splitAxis: 'dual-vertical' | 'dual-horizontal',
  splitRatio: number,
  pageWidth: number,
  pageHeight: number,
  backgroundColor = '#ffffff',
  gutterPx = 10,
): Promise<Blob> => {
  const [imgA, imgB] = await Promise.all([
    loadImageElement(zoneImageUrls[0]),
    loadImageElement(zoneImageUrls[1]),
  ]);
  const canvas = document.createElement('canvas');
  canvas.width = pageWidth;
  canvas.height = pageHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('画布初始化失败');

  const pageBg = backgroundColor || '#ffffff';
  ctx.fillStyle = pageBg;
  ctx.fillRect(0, 0, pageWidth, pageHeight);

  // 仅在真实格缝存在时留缝；零/负格缝时两区无缝拼合，不凭空插入白带
  const safeGutterPx = Number.isFinite(gutterPx) ? gutterPx : 10;
  const gap = safeGutterPx > 0 ? Math.min(24, safeGutterPx) : 0;
  const halfGap = gap / 2;

  // 按原始整区目标尺寸 cover 绘制（保持源图比例与页缘不变），仅以 clip 裁掉中缝半宽，
  // 避免按缩小后尺寸 cover 触发居中裁切导致上下/左右错位与页缘被裁
  const drawCover = (
    img: HTMLImageElement,
    dx: number,
    dy: number,
    dw: number,
    dh: number,
    clipX: number,
    clipY: number,
    clipW: number,
    clipH: number,
  ) => {
    ctx.save();
    ctx.beginPath();
    ctx.rect(clipX, clipY, Math.max(0, clipW), Math.max(0, clipH));
    ctx.clip();
    const scale = Math.max(dw / img.naturalWidth, dh / img.naturalHeight);
    const rw = img.naturalWidth * scale;
    const rh = img.naturalHeight * scale;
    ctx.drawImage(img, dx + (dw - rw) / 2, dy + (dh - rh) / 2, rw, rh);
    ctx.restore();
  };

  const splitY = splitAxis === 'dual-vertical' ? Math.round(pageHeight * splitRatio) : 0;
  const splitX = splitAxis === 'dual-horizontal' ? Math.round(pageWidth * splitRatio) : 0;
  if (splitAxis === 'dual-vertical') {
    drawCover(imgA, 0, 0, pageWidth, splitY, 0, 0, pageWidth, Math.max(0, splitY - halfGap));
    drawCover(
      imgB, 0, splitY, pageWidth, pageHeight - splitY,
      0, splitY + halfGap, pageWidth, Math.max(0, pageHeight - splitY - halfGap),
    );
  } else {
    drawCover(imgA, 0, 0, splitX, pageHeight, 0, 0, Math.max(0, splitX - halfGap), pageHeight);
    drawCover(
      imgB, splitX, 0, pageWidth - splitX, pageHeight,
      splitX + halfGap, 0, Math.max(0, pageWidth - splitX - halfGap), pageHeight,
    );
  }

  // 中缝 [split - gap/2, split + gap/2] 回填页面底色，覆盖接缝残边
  if (gap > 0) {
    ctx.fillStyle = pageBg;
    if (splitAxis === 'dual-vertical') {
      const y0 = Math.max(0, splitY - halfGap);
      const y1 = Math.min(pageHeight, splitY + halfGap);
      ctx.fillRect(0, y0, pageWidth, Math.max(0, y1 - y0));
    } else {
      const x0 = Math.max(0, splitX - halfGap);
      const x1 = Math.min(pageWidth, splitX + halfGap);
      ctx.fillRect(x0, 0, Math.max(0, x1 - x0), pageHeight);
    }
  }

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(blob => {
      if (blob) resolve(blob);
      else reject(new Error('整页拼合导出失败'));
    }, 'image/png');
  });
};
