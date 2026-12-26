// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { OPUS_FREE_PIXEL_LIMIT } from '../../services/aspectRatio';
import {
  buildTemplatePanelsForScope,
  COMIC_LAYOUT_TEMPLATES,
  COMIC_LAYOUT_TEMPLATE_CATEGORIES,
  createGuidePanelsFromTemplate,
  createInitialComicDraft,
  getPanelBoundingBox,
  hitTestPanel,
  isDefaultComicPageTitle,
  matchFreeOpusResolution,
  polygonArea,
  rectToPolygon,
  resolvePanelEdgeResizeCursor,
  rotatePointAround,
  slicePolygonByLine,
  snapComicPoint,
  syncDefaultComicPageTitles,
  toPanelLocalPoint,
} from '../../services/comic/comicGeometry';
import {
  carvePanelsForActivePolygon,
  carvePanelsForNewRect,
  evaluateSegmentCutOnPolygon,
  evaluateSegmentSliceAcrossPanels,
  getCutSnapThreshold,
  isAxisAlignedRectangle,
  isPointStrictlyInsidePolygonPx,
  isUsablePolygonPx,
  moveNormalizedEdgeWithLinkedSiblings,
  moveNormalizedPolygonEdge,
  moveNormalizedPolygonVertex,
  placeComicPanelBadgePx,
  preservePanelImageAfterSplit,
  rescaleNormalizedPointsOnCanvasResize,
  sliceAnyPolygonByLine,
  snapComicPanelAngle,
  snapComicPanelDrag,
  snapCutPointToPanels,
  snapSmartNewPanelPoint,
  splitNormalizedPolygonAlongPath,
  subtractPolygonFromNormalizedPolygon,
  subtractRectFromNormalizedPolygon,
} from '../../services/comic/comicSnapping';
import {
  assembleV5TextSafePrompt,
  buildComicPanelGenerationInput,
  COMIC_ANCHOR_HARD_LIMIT,
  COMIC_ANCHOR_SOFT_LIMIT,
  COMIC_CLEAN_VECTOR_POSITIVE_TAGS,
  encodeDanbooruCastId,
  evaluateAnchorGuard,
  parseDanbooruCastId,
  resolveComicQualityPreset,
} from '../../services/comic/comicPromptBuilder';
import {
  compressBubbleImageToDataUrl,
  computeNormalizedAssetBox,
  parseSvgViewBoxSize,
  resolveBubbleTextBox,
} from '../../services/comic/comicAssets';
import {
  applyDeterministicSelectiveGrain,
  buildReversePixelLockMaskAlpha,
  computeSafeBubbleHoleEllipse,
  getGuidePanelPolygon,
  hasAnySlantedEdge,
  hasSteepDiagonalPanels,
  insetLockPolygonForWideGutter,
  LAYOUT_LOCK_COLORS,
  LAYOUT_LOCK_DEFAULTS,
  LAYOUT_LOCK_PANEL_GRADIENTS,
  mapPagePointToZonePixels,
  quantizeCoverageBlockMaskRgba,
  renderComicZoneLayoutTemplate,
  resolveInfillMaskGeometryParams,
  resolveLayoutLockConfig,
} from '../../services/comic/comicLayoutTemplateRenderer';
import {
  buildComicBubbleRenderModel,
  buildCurvedTailPath,
  buildOrganicBubbleSvgPath,
  COMIC_BUBBLE_SHAPES,
  computeAutoFitFontSize,
} from '../../services/comic/comicArtwork';
import {
  deleteCustomComicTemplate,
  duplicateComicTemplateToCustom,
  exportComicTemplatesBundle,
  importComicTemplatesBundle,
  instantiateCustomTemplatePanels,
  loadComicTemplateLibraryPrefs,
  loadCustomComicTemplates,
  mergeComicTemplateLibraries,
  overwriteCustomComicTemplatePanels,
  pushComicTemplateLibraryToServer,
  restoreAllHiddenComicTemplates,
  saveCustomComicTemplate,
  syncComicTemplateLibraryFromServer,
  toggleHideComicTemplate,
  togglePinComicTemplate,
  updateCustomComicTemplate,
  type ComicCustomTemplatePanel,
  type ComicTemplateLibraryData,
} from '../../services/comic/comicCustomTemplates';
import {
  buildComicStoryboardSystemPrompt,
  parseComicStoryboardResponse,
} from '../../services/comic/comicStoryboardAgent.mjs';
import { loadComicDraft, normalizeComicDraft, saveComicDraft } from '../../services/comic/comicStorage';
import {
  buildDefaultComicBookSpec,
  createComicBook,
  getPaperPresetLayoutDefaults,
  getPaperPresetWritingDefaults,
  type ComicBook,
} from '../../services/comic/comicBookshelf';
import {
  clearComicBookshelfSnapshots,
  comicBookshelfService,
  readLocalBookshelfCache,
} from '../../services/comic/comicBookshelfService';
import {
  appendStrokeToDrawingLayer,
  createDrawingLayerInDraft,
  createGroupLayerInDraft,
  createImageLayerInDraft,
  deleteLayerInDraft,
  duplicateLayerInDraft,
  mergeLayerDownInDraft,
  reorderLayerStack,
  resolveEffectiveLayerProps,
  syncComicLayerStack,
} from '../../services/comic/comicLayers';
import type { ComicAiGuidePanel, ComicAiLayoutLockMode, ComicAnchor, ComicPanel, ComicPoint, ComicStroke } from '../../services/comic/comicTypes';

const createMockBookshelfServer = (baseBook: ComicBook, initialRevision: number) => {
  let revision = initialRevision;
  let title = baseBook.title;
  const expectedSeen: Array<number | undefined> = [];
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const method = init?.method || 'GET';
    if (method === 'PUT' && String(input).startsWith('/api/comic-books/')) {
      const payload = JSON.parse(String(init?.body || '{}')) as {
        book?: ComicBook;
        expectedRevision?: number;
      };
      const expected = typeof payload.expectedRevision === 'number' ? payload.expectedRevision : undefined;
      expectedSeen.push(expected);
      if (expected !== undefined && expected !== revision) {
        return {
          ok: false,
          status: 409,
          json: async () => ({
            error: '该作品已在其他标签页或窗口更新',
            code: 'revision_conflict',
            currentRevision: revision,
            latestBook: { ...baseBook, title, revision, updatedAt: 1000 + revision },
          }),
        };
      }
      revision += 1;
      title = payload.book?.title || title;
      return {
        ok: true,
        status: 200,
        json: async () => ({
          book: { ...(payload.book as ComicBook), title, revision, updatedAt: 1000 + revision },
        }),
      };
    }
    return { ok: true, status: 200, json: async () => ({ books: [] }) };
  }) as unknown as typeof fetch;
  return { fetchMock, expectedSeen, getRevision: () => revision };
};

const makeGuidePanelFixture = (
  id: string,
  label: string,
  rect: { x: number; y: number; width: number; height: number },
  extra: Partial<ComicAiGuidePanel> = {},
): ComicAiGuidePanel => ({
  id,
  label,
  summary: '',
  x: rect.x,
  y: rect.y,
  width: rect.width,
  height: rect.height,
  ...extra,
});

const makeFullRenderZone = (page: { width: number; height: number }) => ({
  resolution: { width: page.width, height: page.height },
  rect: { x: 0, y: 0, width: 1, height: 1 },
});

describe('comicGeometry & free Opus resolution matching', () => {
  it('matches Opus-free 64-aligned resolutions for portrait, landscape, square, and extreme strip panels', () => {
    const cases: Array<[number, number]> = [
      [400, 600],
      [800, 300],
      [500, 500],
      [200, 900],
      [1200, 260],
    ];
    for (const [w, h] of cases) {
      const matched = matchFreeOpusResolution(w, h);
      expect(matched.width % 64).toBe(0);
      expect(matched.height % 64).toBe(0);
      expect(matched.width * matched.height).toBeLessThanOrEqual(OPUS_FREE_PIXEL_LIMIT);
      expect(matched.width).toBeGreaterThanOrEqual(256);
      expect(matched.height).toBeGreaterThanOrEqual(256);
      // 纵横方向必须与目标画框一致
      if (w > h) expect(matched.width).toBeGreaterThan(matched.height);
      if (h > w) expect(matched.height).toBeGreaterThan(matched.width);
    }
  });

  it('slices a rectangular panel diagonally with gutter spacing and does not cut untouched panels', () => {
    const rect = rectToPolygon(0.1, 0.1, 0.8, 0.3);
    const untouchedBottom = rectToPolygon(0.1, 0.6, 0.8, 0.3);
    const result = slicePolygonByLine(rect, { x: 0.5, y: 0.08 }, { x: 0.5, y: 0.42 }, 0.02, 0.02);
    expect(result).not.toBeNull();
    const [polyA, polyB] = result!;
    expect(polyA.length).toBeGreaterThanOrEqual(3);
    expect(polyB.length).toBeGreaterThanOrEqual(3);
    // 线段只划过上方格，下方格绝不能被误切
    expect(slicePolygonByLine(untouchedBottom, { x: 0.5, y: 0.08 }, { x: 0.5, y: 0.42 }, 0.02, 0.02)).toBeNull();
  });

  it('snaps points to page margins and sibling panel edges when enabled', () => {
    const draft = createInitialComicDraft('grid-2x2');
    const bottomRowTopY = draft.panels[2].points[0].y;
    const snapped = snapComicPoint({ x: 0.045, y: bottomRowTopY + 0.002 }, draft.panels, true);
    expect(snapped.point.x).toBeCloseTo(0.04, 3);
    expect(snapped.point.y).toBeCloseTo(bottomRowTopY, 3);
    expect(snapped.guideX).toBeDefined();
    expect(snapped.guideY).toBeDefined();
  });

  it('computes accurate normalized bounding boxes (0..1) without clamping width/height to 1', () => {
    const draft = createInitialComicDraft('classic-4-121');
    const panel1Bounds = getPanelBoundingBox(draft.panels[0].points, 1, 1);
    expect(panel1Bounds.width).toBeCloseTo(0.92, 2);
    expect(panel1Bounds.height).toBeGreaterThan(0.2);
    expect(panel1Bounds.height).toBeLessThan(0.35);
    expect(panel1Bounds.cy).toBeLessThan(0.25);

    const guides = createGuidePanelsFromTemplate('classic-4-121', 832, 1216, 14);
    expect(guides).toHaveLength(4);
    expect(guides[0].height).toBeLessThan(0.35);
    expect(guides[1].width).toBeLessThan(0.5);
  });

  it('restores rotated panel local point with normalized center and page aspect for eyedropper sampling', () => {
    const pageW = 832;
    const pageH = 1216;
    const aspect = pageW / pageH;
    const points = rectToPolygon(0.12, 0.2, 0.4, 0.3);
    const panel = { points, rotation: 90 } as ComicPanel;
    const normBounds = getPanelBoundingBox(points, 1, 1);
    const center = { x: normBounds.cx, y: normBounds.cy };
    const source = { x: 0.2, y: 0.28 };
    const rotatedPoint = rotatePointAround(source, center, panel.rotation, aspect);

    expect(hitTestPanel(rotatedPoint, panel, pageW, pageH)).toBe(true);
    const restored = toPanelLocalPoint(rotatedPoint, panel, pageW, pageH);
    expect(restored.x).toBeCloseTo(source.x, 6);
    expect(restored.y).toBeCloseTo(source.y, 6);
    // 还原结果必须留在归一化画格范围内（像素量纲混用会落到页外）
    expect(restored.x).toBeGreaterThan(normBounds.minX);
    expect(restored.x).toBeLessThan(normBounds.maxX);
    expect(restored.y).toBeGreaterThan(normBounds.minY);
    expect(restored.y).toBeLessThan(normBounds.maxY);
  });
});

describe('comicPromptBuilder V5 guardrails', () => {
  it('ignores bubble anchors in clean-vector mode and does not force monochrome rewriting', () => {
    const original = '1girl, silver hair, blue eyes, red ribbon, navy sailor uniform, smiling';
    const draft = createInitialComicDraft('single-splash');
    draft.colorMode = 'monochrome';
    draft.globalBasePrompt = 'vibrant colors, masterpiece';
    draft.globalNegativePrompt = 'lowres, blurry';
    const panel = draft.panels[0];
    panel.prompt = 'standing in sunlit classroom';
    panel.anchors = [
      {
        id: 'c1',
        kind: 'character',
        label: '女主',
        prompt: original,
        negativePrompt: '',
        x: 0.4,
        y: 0.5,
        enabled: true,
      },
      {
        id: 'b1',
        kind: 'bubble',
        label: '气泡',
        prompt: 'should be ignored',
        negativePrompt: '',
        x: 0.7,
        y: 0.2,
        enabled: true,
        bubbleShape: 'oval',
        bubbleText: 'Hello',
      },
    ];

    const compiled = buildComicPanelGenerationInput(draft, panel);
    expect(compiled.prompt).toContain(COMIC_CLEAN_VECTOR_POSITIVE_TAGS);
    expect(compiled.params.characters?.[0]?.prompt).toContain('blue eyes');
    expect(compiled.prompt.toLowerCase()).not.toContain('screentone');
    expect(compiled.params.characters).toHaveLength(1);
    expect(compiled.guard.activeCount).toBe(1);
    // 原草稿角色词绝不被修改
    expect(panel.anchors[0].prompt).toBe(original);
  });

  it('merges no-humans background slots into panel description when a character anchor exists (anti-ghost-clone rule)', () => {
    const draft = createInitialComicDraft('single-splash');
    const panel = draft.panels[0];
    panel.anchors = [
      { id: 'c1', kind: 'character', label: '女主', prompt: '1girl, waving', negativePrompt: '', x: 0.35, y: 0.5, enabled: true },
      { id: 'bg1', kind: 'scene', label: '走廊背景', prompt: 'no humans, school hallway, sunset light', negativePrompt: '', x: 0.5, y: 0.5, enabled: true },
    ];

    const compiled = buildComicPanelGenerationInput(draft, panel);
    expect(compiled.params.characters).toHaveLength(1);
    expect(compiled.prompt).toContain('school hallway');
    expect(compiled.prompt.toLowerCase()).not.toContain('no humans');
    expect(compiled.warnings.length).toBeGreaterThan(0);
  });

  it('enforces 12-slot soft warning and 24-slot hard limit', () => {
    const makeAnchors = (count: number): ComicAnchor[] =>
      Array.from({ length: count }, (_, idx) => ({
        id: `a-${idx}`,
        kind: 'character',
        label: `角色 ${idx + 1}`,
        prompt: '1girl',
        negativePrompt: '',
        x: 0.5,
        y: 0.5,
        enabled: true,
      }));

    expect(evaluateAnchorGuard(makeAnchors(COMIC_ANCHOR_SOFT_LIMIT)).level).toBe('ok');
    expect(evaluateAnchorGuard(makeAnchors(COMIC_ANCHOR_SOFT_LIMIT + 1)).level).toBe('soft-warning');
    expect(evaluateAnchorGuard(makeAnchors(COMIC_ANCHOR_HARD_LIMIT)).level).toBe('soft-warning');
    expect(evaluateAnchorGuard(makeAnchors(COMIC_ANCHOR_HARD_LIMIT + 1)).level).toBe('hard-exceeded');
  });

  it('enforces V5 Medium 14 steps & zero cfgRescale automatically', () => {
    const draft = createInitialComicDraft('single-splash');
    draft.v5Model = 'nai-diffusion-5-full-medium';
    draft.steps = 28;
    draft.cfgRescale = 0.5;
    const compiled = buildComicPanelGenerationInput(draft, draft.panels[0]);
    expect(compiled.params.model).toBe('nai-diffusion-5-full-medium');
    expect(compiled.params.steps).toBe(14);
    expect(compiled.params.cfgRescale).toBe(0);
  });

  it('漫画旧草稿只恢复画风选择，按框线出图时不提交参考', () => {
    const draft = createInitialComicDraft('single-splash');
    draft.characterReferences = {
      enabled: true,
      slots: [
        { assetId: 'ref-1', assetName: '女主参考', type: 'character', strength: 1, fidelity: 1 },
        { assetId: 'style-1', type: 'style', strength: 1, fidelity: 1 },
      ],
    };
    draft.vibes = {
      enabled: true,
      normalizeStrengths: true,
      slots: [{ vibeId: 'vibe-1', encodingId: 'enc-1', informationExtracted: 0.6, strength: 0.6 }],
    };

    const manual = buildComicPanelGenerationInput(draft, draft.panels[0]);
    expect(manual.params.characterReferences).toBeUndefined();
    expect(manual.params.vibes).toBeUndefined();
    const restored = normalizeComicDraft(JSON.parse(JSON.stringify(draft)));
    expect(restored.characterReferences?.slots.map(slot => slot.assetId)).toEqual(['style-1']);
    restored.aiPage.layoutLockMode = 'txt2img';
    expect(buildComicPanelGenerationInput(restored, restored.panels[0]).params.characterReferences).toEqual(restored.characterReferences);
    expect(restored.vibes?.slots[0]?.vibeId).toBe('vibe-1');
  });
});

describe('comicStorage auto-draft isolation', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('persists and restores comic draft without touching lab session keys', () => {
    localStorage.setItem('nai_lab_workspace_session_playground', '{"untouched":true}');
    const draft = createInitialComicDraft('dynamic-l-shape');
    draft.title = '第 1 话草稿';
    draft.colorMode = 'monochrome';
    draft.colorPreference = 'color';
    expect(saveComicDraft(draft)).toBe(true);

    const loaded = loadComicDraft();
    expect(loaded.title).toBe('第 1 话草稿');
    expect(loaded.colorMode).toBe('monochrome');
    expect(loaded.colorPreference).toBe('color');
    expect(normalizeComicDraft({ ...loaded, colorPreference: 'invalid' }).colorPreference).toBeUndefined();
    expect(loaded.panels).toHaveLength(4);
    expect(localStorage.getItem('nai_lab_workspace_session_playground')).toBe('{"untouched":true}');
  });

  it('persists and restores aiPage storyboard plan & anchors safely', () => {
    const draft = createInitialComicDraft('4-manga');
    draft.aiPage.storyPrompt = '雨夜车站重逢';
    draft.aiPage.splitMode = 'dual-vertical';
    draft.aiPage.anchors = [
      {
        id: 'ai-1',
        kind: 'character',
        label: '女主-格1',
        prompt: '1girl, silver hair, holding umbrella',
        negativePrompt: '',
        x: 0.35,
        y: 0.22,
        enabled: true,
      },
    ];
    expect(saveComicDraft(draft)).toBe(true);
    const loaded = loadComicDraft();
    expect(loaded.creationMode).toBe('manual');
    expect(loaded.aiPage.storyPrompt).toBe('雨夜车站重逢');
    expect(loaded.aiPage.splitMode).toBe('dual-vertical');
    expect(loaded.aiPage.anchors).toHaveLength(1);
    expect(loaded.aiPage.anchors[0].label).toBe('女主-格1');
  });

  it('auto-repairs corrupted overflowing guidePanels cached in localStorage', () => {
    const draft = createInitialComicDraft('classic-4-121');
    draft.aiPage.guidePanels = [
      { id: 'bad-1', label: '第 1 格', summary: '', x: 0.04, y: 0.04, width: 1, height: 1 },
      { id: 'bad-2', label: '第 2 格', summary: '', x: 0.51, y: 0.35, width: 1, height: 1 },
    ];
    expect(saveComicDraft(draft)).toBe(true);
    const loaded = loadComicDraft();
    expect(loaded.aiPage.guidePanels.every(g => g.x + g.width <= 1.0 && g.y + g.height <= 1.0)).toBe(true);
  });
});

describe('comicStoryboardAgent (Phase 2)', () => {
  it('parses fenced JSON storyboard responses, clamps coords, and strips bubble anchors in clean-vector mode', () => {
    const raw = [
      '```json',
      JSON.stringify({
        title: '雨中递伞',
        layoutHint: '4-panel manga page, clean white gutters',
        guidePanels: [
          { label: '第 1 格', summary: '雨中教室门口', x: 0.04, y: 0.04, width: 0.92, height: 0.44 },
          { label: '第 2 格', summary: '递出透明雨伞', x: 0.04, y: 0.52, width: 0.92, height: 0.44 },
        ],
        anchors: [
          { kind: 'character', label: '女主-格1', prompt: '1girl, black hair, rain', x: 1.5, y: 0.22 },
          { kind: 'bubble', label: '台词-格2', prompt: 'tail pointing left', x: 0.72, y: 0.65, bubbleShape: 'oval', bubbleText: '一起走吧' },
        ],
      }),
      '```',
    ].join('\n');

    const emptyBubbleParsed = parseComicStoryboardResponse(raw, { dialogueMode: 'ai-bubble' });
    expect(emptyBubbleParsed.title).toBe('雨中递伞');
    expect(emptyBubbleParsed.guidePanels).toHaveLength(2);
    expect(emptyBubbleParsed.anchors).toHaveLength(2);
    expect(emptyBubbleParsed.anchors[0].x).toBeLessThanOrEqual(0.96);
    expect(emptyBubbleParsed.anchors[1].bubbleText).toBe('一起走吧');

    const cleanVectorParsed = parseComicStoryboardResponse(raw, { dialogueMode: 'clean-vector' });
    expect(cleanVectorParsed.anchors).toHaveLength(1);
    expect(cleanVectorParsed.anchors[0].kind).toBe('character');
  });
});

describe('Comic Studio polish upgrades (layout preservation, visualNote, artwork, templates)', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('locks existing canvas guidePanels when preserveExistingLayout is true', () => {
    const existingGuidePanels = [
      { label: '第 1 格', x: 0.04, y: 0.04, width: 0.92, height: 0.30 },
      { label: '第 2 格', x: 0.04, y: 0.38, width: 0.92, height: 0.56 },
    ];
    const llmRaw = JSON.stringify({
      title: '雨夜交汇',
      layoutHint: '2-panel manga page, clean white gutters',
      guidePanels: [
        { label: '第 1 格', summary: '雨滴打在窗玻璃上', visualNote: 'extreme close-up, rain drops on classroom window, moody blue backlight', x: 0.1, y: 0.1, width: 0.5, height: 0.5 },
        { label: '第 2 格', summary: '少女撑伞回眸', visualNote: 'medium shot, low angle, wet street reflection', x: 0.2, y: 0.6, width: 0.6, height: 0.3 },
      ],
      anchors: [
        { kind: 'character', label: '少女-格2', prompt: '1girl, silver hair, holding umbrella', x: 0.5, y: 0.66 },
      ],
    });
    const parsed = parseComicStoryboardResponse(llmRaw, {
      dialogueMode: 'clean-vector',
      existingGuidePanels,
      preserveExistingLayout: true,
    });
    // 严格锁定用户画布参考框几何，不被大模型坐标覆盖
    expect(parsed.guidePanels[0].x).toBe(0.04);
    expect(parsed.guidePanels[0].height).toBe(0.30);
    expect(parsed.guidePanels[0].visualNote).toContain('rain drops');
    expect(parsed.guidePanels[1].height).toBe(0.56);
  });

  it('auto-fits long dialogue text, generates hand-drawn bubble/tail paths, custom templates, and Danbooru cast IDs', () => {
    const shortSize = computeAutoFitFontSize('你好', 26, 140, 90, 'horizontal');
    const longSize = computeAutoFitFontSize('这是一段非常非常长的漫画台词测试内容用来确认不会溢出截断', 26, 140, 90, 'horizontal');
    expect(shortSize).toBe(26);
    expect(longSize).toBeLessThan(shortSize);
    expect(longSize).toBeGreaterThanOrEqual(10);

    expect(COMIC_BUBBLE_SHAPES).toHaveLength(12);
    for (const shapeMeta of COMIC_BUBBLE_SHAPES) {
      const model = buildComicBubbleRenderModel(100, 60, 90, 50, shapeMeta.id, 'seed-1', {
        enabled: true,
        tx: 165,
        ty: 145,
      });
      expect(model.bodyPath.startsWith('M ')).toBe(true);
      expect(buildOrganicBubbleSvgPath(100, 60, 90, 50, shapeMeta.id, 'seed-1')).toBe(model.bodyPath);
      if (shapeMeta.id === 'concentration') expect(model.radialLines?.length).toBeGreaterThan(50);
      if (shapeMeta.id === 'strokes' || shapeMeta.id === 'double-strokes') expect(model.overrunLines?.length).toBeGreaterThan(4);
      if (shapeMeta.isMindTrail) expect(model.trailPaths).toHaveLength(4);
      else if (shapeMeta.supportsTail) expect(model.tailPath).toContain('Q ');
    }
    const tail = buildCurvedTailPath(100, 60, 90, 50, 150, 140);
    expect(tail).toContain('Q ');

    const draft = createInitialComicDraft('classic-4-121');
    const savedList = saveCustomComicTemplate('我的动作分镜', draft.panels);
    expect(savedList).toHaveLength(1);
    expect(loadCustomComicTemplates()).toHaveLength(1);
    const instantiated = instantiateCustomTemplatePanels(savedList[0]);
    expect(instantiated).toHaveLength(draft.panels.length);
    expect(instantiated[0].id).not.toBe(draft.panels[0].id);
    expect(deleteCustomComicTemplate(savedList[0].id)).toHaveLength(0);

    const encoded = encodeDanbooruCastId('hatsune_miku', '初音未来');
    const parsed = parseDanbooruCastId(encoded);
    expect(parsed).toEqual({ tag: 'hatsune_miku', label: '初音未来', prompt: 'hatsune miku' });
    expect(parseDanbooruCastId('custom-chain-1')).toBeNull();
  });
});

describe('PS-style independent comicLayers engine', () => {
  it('migrates legacy strokes into drawingLayers, synchronizes stack nodes, and cascades group properties', () => {
    const legacyStroke: ComicStroke = {
      id: 'st-1',
      tool: 'brush',
      color: '#111827',
      size: 4,
      opacity: 1,
      points: [{ x: 0.1, y: 0.1 }, { x: 0.4, y: 0.4 }],
    };
    const base = createInitialComicDraft('classic-4-121');
    base.strokes = [legacyStroke];
    base.drawingLayers = undefined;
    base.layerStack = undefined;

    const synced = syncComicLayerStack(base);
    expect(synced.drawingLayers).toHaveLength(1);
    expect(synced.drawingLayers?.[0].strokes).toHaveLength(1);
    expect(synced.layerStack?.some(n => n.kind === 'panels')).toBe(true);
    expect(synced.layerStack?.some(n => n.kind === 'drawing')).toBe(true);

    // 新建第二个手绘图层、导入图片图层与图层组
    const { draft: d2, drawingId: draw2Id, layer: draw2Node } = createDrawingLayerInDraft(synced, '网点层');
    expect(d2.drawingLayers).toHaveLength(2);
    const d2WithStroke = appendStrokeToDrawingLayer(d2, draw2Id, { ...legacyStroke, id: 'st-2' });
    expect(d2WithStroke.drawingLayers?.find(dl => dl.id === draw2Id)?.strokes).toHaveLength(1);

    const { draft: d3, layer: imgNode } = createImageLayerInDraft(d2WithStroke, {
      name: '集中线素材',
      url: 'data:image/png;base64,AAA',
      width: 0.5,
      height: 0.5,
    });
    expect(d3.imageLayers).toHaveLength(1);

    const { draft: d4, group } = createGroupLayerInDraft(d3, imgNode.id);
    const updatedStack = (d4.layerStack || []).map(n => (
      n.id === group.id ? { ...n, opacity: 0.5, blendMode: 'multiply' as const, locked: true } : n
    ));
    const childInGroup = updatedStack.find(n => n.id === imgNode.id)!;
    expect(childInGroup.parentId).toBe(group.id);
    const eff = resolveEffectiveLayerProps(childInGroup, updatedStack);
    expect(eff.opacity).toBeCloseTo(0.5, 4);
    expect(eff.blendMode).toBe('multiply');
    expect(eff.locked).toBe(true);
    expect(eff.depth).toBe(1);

    // 拖拽排序：把 draw2Node 移进组内，且禁止把组移入自身子孙
    const movedIntoGroup = reorderLayerStack(updatedStack, draw2Node.id, group.id, 'inside');
    expect(movedIntoGroup.find(n => n.id === draw2Node.id)?.parentId).toBe(group.id);
    const selfNestBlocked = reorderLayerStack(movedIntoGroup, group.id, draw2Node.id, 'inside');
    expect(selfNestBlocked.find(n => n.id === group.id)?.parentId).toBeUndefined();
  });

  it('duplicates, merges drawing layers down, and protects base panels and last drawing layer from deletion', () => {
    const base = syncComicLayerStack(createInitialComicDraft('classic-4-121'));
    const panelsNode = base.layerStack!.find(n => n.kind === 'panels')!;
    const draw1Node = base.layerStack!.find(n => n.kind === 'drawing')!;

    // 底图不可删除；删除最后一个手绘层时自动保留一个空白默认手绘层，确保画笔不失效
    expect(deleteLayerInDraft(base, panelsNode.id).deleted).toBe(false);
    const resetDraw = deleteLayerInDraft(base, draw1Node.id);
    expect(resetDraw.draft.drawingLayers).toHaveLength(1);
    expect(resetDraw.draft.drawingLayers?.[0].strokes).toHaveLength(0);

    // 写入笔画 -> 复制手绘图层 -> 向下合并两个相邻手绘图层
    const s1: ComicStroke = { id: 'a', tool: 'brush', color: '#000', size: 3, opacity: 1, points: [{ x: 0.2, y: 0.2 }] };
    const withStroke = appendStrokeToDrawingLayer(base, draw1Node.refId!, s1);
    const dup = duplicateLayerInDraft(withStroke, draw1Node.id);
    expect(dup.newLayer).toBeTruthy();
    expect(dup.draft.drawingLayers).toHaveLength(2);

    const merged = mergeLayerDownInDraft(dup.draft, dup.newLayer!.id);
    expect(merged.merged).toBe(true);
    expect(merged.draft.drawingLayers).toHaveLength(1);
    expect(merged.draft.drawingLayers?.[0].strokes).toHaveLength(2);
  });

  it('keeps default layer order panels → drawing → bubble → text and inserts new drawing layers below annotations', () => {
    const draft = createInitialComicDraft('classic-4-121');
    draft.bubbles = [{
      id: 'b1',
      shape: 'soft',
      x: 0.5,
      y: 0.3,
      width: 0.2,
      height: 0.1,
      hasTail: false,
      tailX: 0.5,
      tailY: 0.4,
      text: 'hi',
      writingMode: 'horizontal',
      fontSize: 18,
      textColor: '#000',
      fillColor: '#fff',
      strokeColor: '#000',
      strokeWidth: 2,
      rotation: 0,
    }];
    draft.texts = [{
      id: 't1',
      x: 0.5,
      y: 0.7,
      text: 'SFX',
      writingMode: 'horizontal',
      fontSize: 20,
      color: '#000',
      strokeColor: '#fff',
      rotation: 0,
      bold: true,
    }];
    const synced = syncComicLayerStack(draft);
    expect(synced.layerStack!.map(n => n.kind)).toEqual(['panels', 'drawing', 'bubble', 'text']);

    const created = createDrawingLayerInDraft(synced, '涂抹遮字');
    expect(created.draft.layerStack!.map(n => n.kind)).toEqual(['panels', 'drawing', 'drawing', 'bubble', 'text']);
  });
});

describe('V5 img2img hard-lock layout template renderer upgrades', () => {
  it('applies deterministic selective grain without touching pure white gutters or pure black borders', () => {
    // 像素 0: 纯白格缝 (255,255,255); 像素 1: 纯黑边框 (10,10,10); 像素 2: 格内中性灰 (182,185,192)
    const bufA = new Uint8ClampedArray([
      255, 255, 255, 255,
      10, 10, 10, 255,
      182, 185, 192, 255,
      182, 185, 192, 255,
    ]);
    const bufB = new Uint8ClampedArray(bufA);

    applyDeterministicSelectiveGrain(bufA, 2026, LAYOUT_LOCK_DEFAULTS.grainAmplitude);
    applyDeterministicSelectiveGrain(bufB, 2026, LAYOUT_LOCK_DEFAULTS.grainAmplitude);

    // 确定性复现
    expect(Array.from(bufA)).toEqual(Array.from(bufB));
    // 纯白格缝与纯黑边框必须纹丝不动
    expect(Array.from(bufA.slice(0, 4))).toEqual([255, 255, 255, 255]);
    expect(Array.from(bufA.slice(4, 8))).toEqual([10, 10, 10, 255]);
    // 中性灰格内像素叠加 ±13 内亮度颗粒且保持 RGB 同步偏移
    const delta2 = bufA[8] - 182;
    expect(Math.abs(delta2)).toBeLessThanOrEqual(LAYOUT_LOCK_DEFAULTS.grainAmplitude);
    expect(bufA[9] - 185).toBe(delta2);
    expect(bufA[10] - 192).toBe(delta2);
  });

  it('insets bubble white-hole ellipses by >= 3% inside containing panel and maps dual-zone coordinates accurately', () => {
    const panels = [
      { id: 'p1', label: '第 1 格', summary: '', x: 0.04, y: 0.04, width: 0.92, height: 0.44 },
      { id: 'p2', label: '第 2 格', summary: '', x: 0.04, y: 0.52, width: 0.92, height: 0.44, bleed: true },
    ];
    // 故意把气泡点贴近第 1 格左上黑边框
    const edgeBubble: ComicAnchor = {
      id: 'b1',
      kind: 'bubble',
      label: '贴边气泡',
      prompt: '',
      negativePrompt: '',
      x: 0.05,
      y: 0.05,
      enabled: true,
      bubbleWidth: 0.3,
      bubbleHeight: 0.16,
    };

    const hole = computeSafeBubbleHoleEllipse(edgeBubble, panels, { x: 0, y: 0, width: 1, height: 1 }, 832, 1216);
    expect(hole).not.toBeNull();
    // 椭圆外沿必须严格内缩 >= 3% 远离面板边框（0.04 + 0.03 = 0.07）
    expect(hole!.normCx - hole!.normRx).toBeGreaterThanOrEqual(0.04 + 0.03 - 1e-6);
    expect(hole!.normCy - hole!.normRy).toBeGreaterThanOrEqual(0.04 + 0.03 - 1e-6);
    expect(hole!.normCx + hole!.normRx).toBeLessThanOrEqual(0.96 - 0.03 + 1e-6);
    expect(hole!.normCy + hole!.normRy).toBeLessThanOrEqual(0.48 - 0.03 + 1e-6);

    // 出血格紧贴页面边（0 / 1）
    const bleedPoly = getGuidePanelPolygon(panels[1]);
    expect(Math.min(...bleedPoly.map(p => p.x))).toBe(0);
    expect(Math.max(...bleedPoly.map(p => p.x))).toBe(1);
    expect(Math.max(...bleedPoly.map(p => p.y))).toBe(1);

    // 双区下半页坐标投影精确映射
    const mapped = mapPagePointToZonePixels({ x: 0.5, y: 0.75 }, { x: 0, y: 0.5, width: 1, height: 0.5 }, 832, 640);
    expect(mapped.x).toBeCloseTo(416, 1);
    expect(mapped.y).toBeCloseTo(320, 1);
  });

  it('renders black-flashback, inset double-borders, bubble holes, and breakout zones in exact layer order', () => {
    const draft = createInitialComicDraft('action-slash');
    // 清空统一画布分镜，仅验证旧 guidePanels 草稿的回退渲染兼容
    draft.panels = [];
    draft.aiPage.gutterStyle = 'black-flashback';
    draft.aiPage.carveBubbleHoles = true;
    draft.aiPage.guidePanels = [
      {
        id: 'g1',
        label: '斜切格1',
        summary: '',
        x: 0.04,
        y: 0.04,
        width: 0.92,
        height: 0.44,
        points: [{ x: 0.04, y: 0.04 }, { x: 0.96, y: 0.04 }, { x: 0.96, y: 0.42 }, { x: 0.04, y: 0.50 }],
        speedlines: true,
      },
      {
        id: 'g2',
        label: '画中画',
        summary: '',
        x: 0.55,
        y: 0.54,
        width: 0.36,
        height: 0.36,
        inset: true,
      },
    ];
    draft.aiPage.anchors = [
      { id: 'ab1', kind: 'bubble', label: '台词', prompt: '', negativePrompt: '', x: 0.25, y: 0.22, enabled: true },
    ];
    draft.aiPage.breakoutZones = [
      { id: 'bz1', label: '破格主角', x: 0.3, y: 0.2, width: 0.4, height: 0.55 },
    ];

    const ops: Array<{ op: string; style?: string; width?: number }> = [];
    const mockCtx = {
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 0,
      lineJoin: 'miter',
      lineCap: 'butt',
      globalAlpha: 1,
      font: '',
      textAlign: 'left',
      textBaseline: 'alphabetic',
      save: () => {},
      restore: () => {},
      beginPath: () => {},
      closePath: () => {},
      moveTo: () => {},
      lineTo: () => {},
      quadraticCurveTo: () => {},
      clip: () => {},
      translate: () => {},
      rotate: () => {},
      fillRect: () => ops.push({ op: 'fillRect', style: mockCtx.fillStyle }),
      fill: () => ops.push({ op: 'fill', style: mockCtx.fillStyle }),
      stroke: () => ops.push({ op: 'stroke', style: mockCtx.strokeStyle, width: mockCtx.lineWidth }),
      ellipse: () => ops.push({ op: 'ellipse' }),
      strokeText: () => {},
      fillText: () => {},
      getImageData: (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }),
      putImageData: () => {},
    };
    const mockCanvas = {
      width: 0,
      height: 0,
      getContext: () => mockCtx,
      toDataURL: () => 'data:image/png;base64,MOCK',
    } as unknown as HTMLCanvasElement;

    const rendered = renderComicZoneLayoutTemplate(draft, makeFullRenderZone(draft), { canvas: mockCanvas, seed: 42 });

    expect(rendered.dataUrl).toBe('data:image/png;base64,MOCK');
    expect(rendered.panelCount).toBe(1);
    expect(rendered.insetCount).toBe(1);
    expect(rendered.bubbleHoleCount).toBe(1);
    expect(rendered.breakoutCount).toBe(1);
    // 1. 黑底回忆杀底色
    expect(ops[0]).toEqual({ op: 'fillRect', style: LAYOUT_LOCK_COLORS.gutterFlashback });
    // 2. 画中画叠框先描 14px*2 白外边再描 5px 黑内框
    expect(ops.some(o => o.op === 'stroke' && o.style === LAYOUT_LOCK_COLORS.insetOuterBorderColor && o.width === LAYOUT_LOCK_DEFAULTS.insetOuterBorderWidth * 2)).toBe(true);
    expect(ops.some(o => o.op === 'stroke' && o.style === LAYOUT_LOCK_COLORS.insetInnerBorderColor && o.width === LAYOUT_LOCK_DEFAULTS.insetInnerBorderWidth)).toBe(true);
    // 3. 破格前景块 11px*2 白外边在最上层
    expect(ops.some(o => o.op === 'stroke' && o.style === LAYOUT_LOCK_COLORS.breakoutBorderColor && o.width === LAYOUT_LOCK_DEFAULTS.breakoutBorderWidth * 2)).toBe(true);
  });

  it('enforces V5 Text: tail-only syntax and legacy layout-lock mode defaults', () => {
    // V5 Text: 永远位于整段 caption 绝对末尾
    const sfxCompiled = assembleV5TextSafePrompt(
      ['dynamic impact, red sparks, Text: BAM!', 'monochrome, greyscale'],
    );
    expect(sfxCompiled.endsWith('Text: BAM!')).toBe(true);
    expect(sfxCompiled).not.toMatch(/Text:.*monochrome/i);
    expect(sfxCompiled).toContain('monochrome');

    const draft = createInitialComicDraft('classic-4-121');
    expect(draft.dialogueMode).toBe('clean-vector');
    expect(draft.creationMode).toBe('manual');
    expect(draft.colorMode).toBeUndefined();
    expect(draft.backgroundColor).toBe('#ffffff');

    // 验证默认 infill 精准锁框、单大格 0.95、旧版 img2img 平滑迁入 infill 以及 txt2img 自由构图关闭锁框
    const defaultDraft = createInitialComicDraft('classic-4-121');
    expect(resolveLayoutLockConfig(defaultDraft)).toMatchObject({
      mode: 'infill',
      enabled: true,
      autoTrimFrames: true,
      strength: 1.0,
      noise: 0,
      addOriginalImage: false,
    });
    const splashDraft = createInitialComicDraft('single-splash');
    splashDraft.aiPage.guidePanels = createGuidePanelsFromTemplate('single-splash', 832, 1216, 14);
    expect(resolveLayoutLockConfig(splashDraft)).toMatchObject({
      mode: 'infill',
      enabled: true,
      strength: 0.95,
      noise: 0.02,
      addOriginalImage: false,
    });
    const legacyDraft = createInitialComicDraft('classic-4-121');
    legacyDraft.aiPage.layoutLockMode = 'img2img' as unknown as ComicAiLayoutLockMode;
    expect(resolveLayoutLockConfig(legacyDraft)).toMatchObject({
      mode: 'infill',
      enabled: true,
      strength: 1.0,
      noise: 0,
      addOriginalImage: false,
    });
    legacyDraft.aiPage.layoutLockMode = 'txt2img';
    expect(resolveLayoutLockConfig(legacyDraft)).toMatchObject({
      mode: 'txt2img',
      enabled: false,
    });
  });

  it('migrates legacy drafts without points or with img2img layoutLockMode backward-compatibly in comicStorage', () => {
    const legacyRaw = {
      version: 1,
      id: 'legacy-page-1',
      title: '旧版AI页',
      width: 832,
      height: 1216,
      creationMode: 'ai-page',
      aiPage: {
        storyPrompt: '旧版剧情',
        targetPanelCount: 2,
        castCharacterIds: ['c1'],
        splitMode: 'single',
        layoutHint: '2-panel manga page',
        guidePanels: [
          { id: 'gp-1', label: '第 1 格', summary: '上格', x: 0.04, y: 0.04, width: 0.92, height: 0.44 },
          { id: 'gp-2', label: '第 2 格', summary: '下格', x: 0.04, y: 0.52, width: 0.92, height: 0.44 },
        ],
        anchors: [],
        showGuideOverlay: true,
      },
    };
    const migrated = normalizeComicDraft(legacyRaw);
    expect(migrated.creationMode).toBe('manual');
    expect(migrated.dialogueMode).toBe('clean-vector');
    expect(migrated.aiPage.layoutLockMode).toBe('infill');
    expect(migrated.aiPage.autoTrimFrames).toBe(true);
    expect(normalizeComicDraft({ ...legacyRaw, aiPage: { ...legacyRaw.aiPage, layoutLockMode: 'img2img' } }).aiPage.layoutLockMode).toBe('infill');
    expect(normalizeComicDraft({ ...legacyRaw, aiPage: { ...legacyRaw.aiPage, layoutLockMode: 'txt2img' } }).aiPage.layoutLockMode).toBe('txt2img');
    expect(migrated.aiPage.gutterStyle).toBe('white');
    expect(migrated.aiPage.breakoutZones).toEqual([]);
    expect(migrated.aiPage.guidePanels).toHaveLength(2);
    expect(migrated.aiPage.guidePanels[0].points).toBeUndefined();
    // 即使旧矩形无 points，底图渲染器也能无缝转成 4 点多边形
    expect(getGuidePanelPolygon(migrated.aiPage.guidePanels[0])).toHaveLength(4);
  });

  it('keeps the default layout, unique ids and valid categorized presets', () => {
    const ids = COMIC_LAYOUT_TEMPLATES.map(tpl => tpl.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toEqual(expect.arrayContaining([
      'classic-4-121',
      'grid-2x2',
      'single-splash',
      'two-horizontal',
      'two-vertical',
      'three-horizontal',
      'hero-top',
      'hero-right',
      'dynamic-l-shape',
      'fp-orthodox-2',
      'opening-panorama',
      'grid-six',
      'bleed-slanted-4',
      'bleed-inset',
      'bleed-open-4',
    ]));
    expect(ids[0]).toBe('classic-4-121');
    expect(ids).toContain('hero-right');
    for (const removedId of ['slanted-action-5', 'inset-overlay', 'fp-single-bleed', 'open-hero', 'borderless-pair', 'triangle-impact', 'yonkoma-vertical']) {
      expect(ids).not.toContain(removedId);
    }

    const validCategories = new Set(COMIC_LAYOUT_TEMPLATE_CATEGORIES.map(c => c.id));
    const gx = 14 / 832;
    const gy = 14 / 1216;
    for (const tpl of COMIC_LAYOUT_TEMPLATES) {
      expect(validCategories.has(tpl.category)).toBe(true);
      const panels = tpl.buildPanels(gx, gy);
      expect(panels).toHaveLength(tpl.panelCount);
      for (const panel of panels) {
        expect(panel.points.length).toBeGreaterThanOrEqual(3);
        expect(polygonArea(panel.points)).toBeGreaterThan(0.005);
        for (const pt of panel.points) {
          expect(Number.isFinite(pt.x)).toBe(true);
          expect(Number.isFinite(pt.y)).toBe(true);
          expect(pt.x).toBeGreaterThanOrEqual(-0.001);
          expect(pt.x).toBeLessThanOrEqual(1.001);
          expect(pt.y).toBeGreaterThanOrEqual(-0.001);
          expect(pt.y).toBeLessThanOrEqual(1.001);
        }
      }
    }
  });

  it('renders inset, bleed, and borderless guide panel flags and skips borderless strokes in img2img lock templates', () => {
    const insetGuides = [
      makeGuidePanelFixture('g-inset-0', '第 1 格', { x: 0.04, y: 0.04, width: 0.92, height: 0.92 }),
      makeGuidePanelFixture('g-inset-1', '第 2 格', { x: 0.55, y: 0.08, width: 0.38, height: 0.28 }, { inset: true }),
      makeGuidePanelFixture('g-inset-2', '第 3 格', { x: 0.08, y: 0.56, width: 0.34, height: 0.28 }, { inset: true }),
    ];
    const insetDraft = createInitialComicDraft('classic-4-121');
    insetDraft.aiPage.guidePanels = insetGuides;
    expect(insetDraft.aiPage.guidePanels.filter(panel => panel.inset)).toHaveLength(2);

    const bleedGuide = makeGuidePanelFixture(
      'g-bleed',
      '第 1 格',
      { x: 0.04, y: 0.04, width: 0.92, height: 0.92 },
      { bleed: true, borderless: true },
    );
    const bleedPoly = getGuidePanelPolygon(bleedGuide);
    expect(Math.min(...bleedPoly.map(pt => pt.x))).toBe(0);
    expect(Math.max(...bleedPoly.map(pt => pt.x))).toBe(1);
    expect(Math.min(...bleedPoly.map(pt => pt.y))).toBe(0);
    expect(Math.max(...bleedPoly.map(pt => pt.y))).toBe(1);

    const openHeroGuides = [
      makeGuidePanelFixture('g-open-1', '第 1 格', { x: 0.04, y: 0.04, width: 0.92, height: 0.42 }, { borderless: true }),
      makeGuidePanelFixture('g-open-2', '第 2 格', { x: 0.04, y: 0.52, width: 0.44, height: 0.44 }),
      makeGuidePanelFixture('g-open-3', '第 3 格', { x: 0.52, y: 0.52, width: 0.44, height: 0.44 }),
    ];

    const makeMockCanvas = () => {
      const ops: Array<{ op: string; style?: string; width?: number }> = [];
      const mockCtx = {
        fillStyle: '',
        strokeStyle: '',
        lineWidth: 0,
        lineJoin: 'miter',
        save: () => {},
        restore: () => {},
        beginPath: () => {},
        closePath: () => {},
        moveTo: () => {},
        lineTo: () => {},
        fillRect: () => ops.push({ op: 'fillRect', style: mockCtx.fillStyle }),
        fill: () => ops.push({ op: 'fill', style: mockCtx.fillStyle }),
        stroke: () => ops.push({ op: 'stroke', style: mockCtx.strokeStyle, width: mockCtx.lineWidth }),
      };
      const canvas = {
        width: 0,
        height: 0,
        getContext: () => mockCtx,
        toDataURL: () => 'data:image/png;base64,MOCK',
      } as unknown as HTMLCanvasElement;
      return { ops, canvas };
    };

    const borderlessDraft = createInitialComicDraft('classic-4-121');
    borderlessDraft.panels = [];
    borderlessDraft.aiPage.guidePanels = [
      makeGuidePanelFixture('g-borderless-1', '第 1 格', { x: 0.04, y: 0.04, width: 0.44, height: 0.92 }, { borderless: true }),
      makeGuidePanelFixture('g-borderless-2', '第 2 格', { x: 0.52, y: 0.04, width: 0.44, height: 0.92 }, { borderless: true }),
    ];
    const mock1 = makeMockCanvas();
    const res1 = renderComicZoneLayoutTemplate(borderlessDraft, makeFullRenderZone(borderlessDraft), { canvas: mock1.canvas, seed: 11 });
    expect(res1.panelCount).toBe(2);
    expect(mock1.ops.filter(o => o.op === 'stroke')).toHaveLength(0);

    const openDraft = createInitialComicDraft('classic-4-121');
    openDraft.panels = [];
    openDraft.aiPage.guidePanels = openHeroGuides;
    const mock2 = makeMockCanvas();
    const res2 = renderComicZoneLayoutTemplate(openDraft, makeFullRenderZone(openDraft), { canvas: mock2.canvas, seed: 11 });
    expect(res2.panelCount).toBe(3);
    expect(mock2.ops.filter(o => o.op === 'stroke')).toHaveLength(2);
  });

  it('uses distinct per-panel gradients, widens narrow internal lock gutters, and keeps diagonal strength at 1.0', () => {
    // 1. 内缩扩缝算法：外页边距 (x=0.04) 纹丝不动，内部细切边向内收缩并保住安全面积
    const topLeftPanel = [
      { x: 0.04 * 832, y: 0.04 * 1216 },
      { x: 0.49 * 832, y: 0.04 * 1216 },
      { x: 0.49 * 832, y: 0.48 * 1216 },
      { x: 0.04 * 832, y: 0.48 * 1216 },
    ];
    const widened = insetLockPolygonForWideGutter(topLeftPanel, 5, 832, 1216, false);
    expect(widened[0].x).toBeCloseTo(topLeftPanel[0].x, 4);
    expect(widened[0].y).toBeCloseTo(topLeftPanel[0].y, 4);
    expect(widened[2].x).toBeCloseTo(topLeftPanel[2].x - 5, 3);
    expect(widened[2].y).toBeCloseTo(topLeftPanel[2].y - 5, 3);

    // 2. 分区渐变色阶与高反差破格填充
    const gradientsCreated: Array<Array<{ offset: number; color: string }>> = [];
    const fillStylesUsed: unknown[] = [];
    const gradCtx = {
      fillStyle: '' as unknown,
      strokeStyle: '',
      lineWidth: 0,
      lineJoin: 'miter',
      save: () => {},
      restore: () => {},
      beginPath: () => {},
      closePath: () => {},
      moveTo: () => {},
      lineTo: () => {},
      quadraticCurveTo: () => {},
      createLinearGradient: () => {
        const stops: Array<{ offset: number; color: string }> = [];
        gradientsCreated.push(stops);
        return { addColorStop: (offset: number, color: string) => stops.push({ offset, color }) };
      },
      fillRect: () => {},
      fill: () => fillStylesUsed.push(gradCtx.fillStyle),
      stroke: () => {},
    };
    const gradCanvas = {
      width: 0,
      height: 0,
      getContext: () => gradCtx,
      toDataURL: () => 'data:image/png;base64,MOCK',
    } as unknown as HTMLCanvasElement;

    const gradDraft = createInitialComicDraft('classic-4-121');
    gradDraft.aiPage.splitMode = 'single';
    gradDraft.aiPage.guidePanels = createGuidePanelsFromTemplate('classic-4-121', 832, 1216, 14);
    gradDraft.aiPage.breakoutZones = [{ id: 'bz', label: '破格', x: 0.2, y: 0.2, width: 0.3, height: 0.5 }];
    renderComicZoneLayoutTemplate(gradDraft, makeFullRenderZone(gradDraft), { canvas: gradCanvas, seed: 77 });
    // 4 个分格应使用彼此区分的相邻渐变色带，而非全页同色平灰
    expect(gradientsCreated).toHaveLength(4);
    expect(gradientsCreated[0]).toEqual([
      { offset: 0, color: LAYOUT_LOCK_PANEL_GRADIENTS.color[0][0] },
      { offset: 1, color: LAYOUT_LOCK_PANEL_GRADIENTS.color[0][1] },
    ]);
    expect(gradientsCreated[1]).toEqual([
      { offset: 0, color: LAYOUT_LOCK_PANEL_GRADIENTS.color[1][0] },
      { offset: 1, color: LAYOUT_LOCK_PANEL_GRADIENTS.color[1][1] },
    ]);
    expect(fillStylesUsed).toContain(LAYOUT_LOCK_COLORS.breakoutFillWhite);

    // 3. 大角度交叉三角夹具：版式锁框强度保持 1.0
    const triDraft = createInitialComicDraft('classic-4-121');
    triDraft.aiPage.splitMode = 'single';
    triDraft.aiPage.guidePanels = [
      makeGuidePanelFixture('g-triangle', '第 1 格', { x: 0.04, y: 0.04, width: 0.92, height: 0.84 }, {
        points: [
          { x: 0.04, y: 0.04 },
          { x: 0.96, y: 0.04 },
          { x: 0.04, y: 0.88 },
        ],
      }),
      makeGuidePanelFixture('g-triangle-side', '第 2 格', { x: 0.52, y: 0.56, width: 0.44, height: 0.40 }),
    ];
    expect(hasSteepDiagonalPanels(triDraft.aiPage.guidePanels)).toBe(true);
    expect(hasAnySlantedEdge(triDraft.aiPage.guidePanels)).toBe(true);
    expect(resolveLayoutLockConfig(triDraft).strength).toBe(1.0);

    // 4. ai-bubble 质量预设：含台词剥离 no text，空泡保持原预设
    expect(resolveComicQualityPreset('standard', 'ai-bubble', true)).toEqual({
      qualityPresetId: 'none',
      extraQualityTags: 'very aesthetic, masterpiece',
    });
    expect(resolveComicQualityPreset('standard', 'ai-bubble', false)).toEqual({
      qualityPresetId: 'standard',
      extraQualityTags: '',
    });
  });

  it('quantizes 1/8 binary masks strictly opaque and locks mask=0 pixels with alpha=0', () => {
    // 1. 严格 1/8 覆盖率二值化：32x16 图分左格 [0..8) 与右格 [22..32)，中间 14px 窄缝在 1/8 (4x2 块) 中严格分离不粘连
    const w = 32;
    const h = 16;
    const src = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const idx = (y * w + x) * 4;
        const active = x < 8 || x >= 22;
        src[idx] = active ? 255 : 0;
        src[idx + 1] = active ? 255 : 0;
        src[idx + 2] = active ? 255 : 0;
        src[idx + 3] = 255;
      }
    }
    const regularParams = resolveInfillMaskGeometryParams(14);
    expect(regularParams).toEqual({
      guideOutPx: 8,
      seamWidth: 2,
      maskExpandPx: 2.5,
      covThreshold: 0.24,
      borderWidth: 2,
    });
    expect(resolveInfillMaskGeometryParams(12)).toEqual(regularParams);
    expect(resolveInfillMaskGeometryParams(24)).toEqual(regularParams);
    expect(resolveInfillMaskGeometryParams(10)).toEqual({
      guideOutPx: 6,
      seamWidth: 2,
      maskExpandPx: 1,
      covThreshold: 0.28,
      borderWidth: 2,
    });

    const { maskBinary, maskRgba } = quantizeCoverageBlockMaskRgba(src, w, h, regularParams.covThreshold);
    // 绝不允许出现灰阶像素或半透明像素
    for (let i = 0; i < w * h; i++) {
      const p = i * 4;
      expect(maskRgba[p] === 0 || maskRgba[p] === 255).toBe(true);
      expect(maskRgba[p + 3]).toBe(255);
    }
    // 左块 [0..7] 活跃，中间块 [8..15] 全黑隔离，右块 [24..31] 活跃
    expect(maskBinary[0]).toBe(1);
    expect(maskBinary[10]).toBe(0);
    expect(maskBinary[26]).toBe(1);

    // 2. 逆向像素锁 Alpha：maskBinary===0 区域像素 alpha 严格为 0，边界内侧紧凑线性羽化
    const revAlpha = buildReversePixelLockMaskAlpha(maskBinary, w, h, 2);
    for (let i = 0; i < w * h; i++) {
      if (maskBinary[i] === 0) expect(revAlpha[i]).toBe(0);
    }
    expect(revAlpha[4]).toBeGreaterThan(0);

  });
});

describe('comicSnapping geometry, polyline slicing, smart snapping, and spread scoping', () => {
  it('validates polygon usability, rejects self-intersection / collapse on vertex & edge drag, and keeps pixel size on canvas resize', () => {
    // 非退化矩形可用，微小边/自交多边形不可用
    expect(isUsablePolygonPx([{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }])).toBe(true);
    expect(isUsablePolygonPx([{ x: 0, y: 0 }, { x: 100, y: 100 }, { x: 100, y: 0 }, { x: 0, y: 100 }])).toBe(false);

    const rect = rectToPolygon(0.1, 0.1, 0.4, 0.4);
    // 把左上角拖拽跨过底边造成自交 -> 返回 null 拒绝
    expect(moveNormalizedPolygonVertex(rect, 0, { x: 0.4, y: 0.7 }, 1000, 1000)).toBeNull();
    // 合法斜角拖拽 -> 成功更新第 0 点
    const validVertex = moveNormalizedPolygonVertex(rect, 0, { x: 0.15, y: 0.08 }, 1000, 1000);
    expect(validVertex).not.toBeNull();
    expect(validVertex![0].x).toBeCloseTo(0.15, 2);

    // 整边向外推移 -> 扩大高度；向内推穿对边 -> 返回 null
    const movedEdge = moveNormalizedPolygonEdge(rect, 2, { x: 0, y: 0.1 }, 1000, 1000);
    expect(movedEdge).not.toBeNull();
    expect(movedEdge![2].y).toBeCloseTo(0.6, 2);
    expect(moveNormalizedPolygonEdge(rect, 0, { x: 0, y: 0.4 }, 1000, 1000)).toBeNull();
    expect(moveNormalizedPolygonEdge(rect, 0, { x: 0, y: 0.5 }, 1000, 1000)).toBeNull();

    // 画幅扩大为 2 倍时保持原像素尺寸（归一化坐标减半）
    const rescaled = rescaleNormalizedPointsOnCanvasResize(
      [{ x: 0.5, y: 0.5 }],
      800,
      1000,
      1600,
      1000,
    );
    expect(rescaled[0].x).toBeCloseTo(0.25, 3);
    expect(rescaled[0].y).toBeCloseTo(0.5, 3);
  });

  it('prioritizes nearby panel vertices when cutting and falls back to edge projection away from corners', () => {
    const pageW = 1000;
    const pageH = 1000;
    const panel = { id: 'p1', points: rectToPolygon(0.1, 0.1, 0.8, 0.8) };

    // 距左上角约 5.66px、距两条边各 4px：旧逻辑会被边投影抢走
    const nearCorner = snapCutPointToPanels([panel], { x: 0.104, y: 0.104 }, pageW, pageH, 8);
    expect(nearCorner).not.toBeNull();
    expect(nearCorner!.isVertex).toBe(true);
    expect(nearCorner!.vertexIndex).toBe(0);
    expect(nearCorner!.point.x).toBeCloseTo(0.1, 5);
    expect(nearCorner!.point.y).toBeCloseTo(0.1, 5);

    const nearEdge = snapCutPointToPanels([panel], { x: 0.5, y: 0.106 }, pageW, pageH, 8);
    expect(nearEdge).not.toBeNull();
    expect(nearEdge!.isVertex).toBe(false);
    expect(nearEdge!.edgeIndex).toBe(0);
    expect(nearEdge!.point.x).toBeCloseTo(0.5, 5);
    expect(nearEdge!.point.y).toBeCloseTo(0.1, 5);
  });

  it('splits diagonal, near-corner diagonal, and concave L diagonal cuts with exact half-gutter clearance', () => {
    const pageW = 1000;
    const pageH = 1000;
    const gutterPx = 14;
    const half = gutterPx / 2;
    const rect = rectToPolygon(0.1, 0.1, 0.8, 0.8);

    const expectValidGutterSplit = (
      result: [ComicPoint[], ComicPoint[]] | null,
      start: ComicPoint,
      end: ComicPoint,
    ) => {
      expect(result).not.toBeNull();
      const [polyA, polyB] = result!;
      const ax = start.x * pageW;
      const ay = start.y * pageH;
      const dx = (end.x - start.x) * pageW;
      const dy = (end.y - start.y) * pageH;
      const len = Math.hypot(dx, dy);
      const nx = -dy / len;
      const ny = dx / len;
      const signedDists = (poly: ComicPoint[]) => poly.map(pt => (
        (pt.x * pageW - ax) * nx + (pt.y * pageH - ay) * ny
      ));

      for (const poly of [polyA, polyB]) {
        expect(poly.length).toBeGreaterThanOrEqual(3);
        expect(isUsablePolygonPx(poly.map(pt => ({ x: pt.x * pageW, y: pt.y * pageH })))).toBe(true);
        const dists = signedDists(poly);
        expect(Math.min(...dists) >= half - 0.35 || Math.max(...dists) <= -half + 0.35).toBe(true);
        expect(Math.min(...dists.map(d => Math.abs(d)))).toBeCloseTo(half, 0);
      }
      const distsA = signedDists(polyA);
      const distsB = signedDists(polyB);
      const aPos = Math.min(...distsA) >= half - 0.35;
      const bPos = Math.min(...distsB) >= half - 0.35;
      const aNeg = Math.max(...distsA) <= -half + 0.35;
      const bNeg = Math.max(...distsB) <= -half + 0.35;
      expect((aPos && bNeg) || (aNeg && bPos)).toBe(true);
    };

    // 角到角对角切
    expectValidGutterSplit(
      splitNormalizedPolygonAlongPath(rect, [{ x: 0.1, y: 0.1 }, { x: 0.9, y: 0.9 }], gutterPx, pageW, pageH),
      { x: 0.1, y: 0.1 },
      { x: 0.9, y: 0.9 },
    );
    // 离角 2px / 5px / 8px 的近角斜切
    for (const offsetPx of [2, 5, 8]) {
      const start = { x: 0.1, y: (100 + offsetPx) / pageH };
      const end = { x: 0.9, y: (900 - offsetPx) / pageH };
      expectValidGutterSplit(
        splitNormalizedPolygonAlongPath(rect, [start, end], gutterPx, pageW, pageH),
        start,
        end,
      );
    }

    // 穿过凹顶点的 L 形对角切（B -> D 经过凹顶点 F）不得再失败
    const concaveL = [
      { x: 0.5, y: 0.1 },
      { x: 0.9, y: 0.1 },
      { x: 0.9, y: 0.9 },
      { x: 0.1, y: 0.9 },
      { x: 0.1, y: 0.5 },
      { x: 0.5, y: 0.5 },
    ];
    // 严格引擎完整返回凹形多连通块；旧 tuple 包装无法容纳 3 块时返回 null
    const lDiagonal = evaluateSegmentCutOnPolygon(
      concaveL,
      { x: 0.9, y: 0.1 },
      { x: 0.1, y: 0.9 },
      gutterPx,
      pageW,
      pageH,
    );
    expect(lDiagonal).not.toBeNull();
    expect(lDiagonal!.pieces.length).toBeGreaterThanOrEqual(2);
    for (const poly of lDiagonal!.pieces) {
      expect(poly.length).toBeGreaterThanOrEqual(3);
      expect(isUsablePolygonPx(poly.map(pt => ({ x: pt.x * pageW, y: pt.y * pageH })))).toBe(true);
    }
  });

  it('collapses L-shaped elbowed edges into a clean 4-vertex rectangle when dragged flat', () => {
    const pageW = 1000;
    const pageH = 1000;
    const lShape: ComicPoint[] = [
      { x: 0.5, y: 0.1 },
      { x: 0.9, y: 0.1 },
      { x: 0.9, y: 0.9 },
      { x: 0.1, y: 0.9 },
      { x: 0.1, y: 0.5 },
      { x: 0.5, y: 0.5 },
    ];

    // 拖外侧右边与内凹竖边 x=0.5 对齐 -> 塌缩为左下 4 顶点矩形
    const flattenedRight = moveNormalizedPolygonEdge(lShape, 1, { x: -0.4, y: 0 }, pageW, pageH);
    expect(flattenedRight).not.toBeNull();
    expect(flattenedRight).toHaveLength(4);
    expect(isAxisAlignedRectangle(flattenedRight!)).toBe(true);
    expect(polygonArea(flattenedRight!)).toBeCloseTo(0.16, 4);
    expect(Math.min(...flattenedRight!.map(p => p.x))).toBeCloseTo(0.1, 4);
    expect(Math.max(...flattenedRight!.map(p => p.x))).toBeCloseTo(0.5, 4);
    expect(Math.min(...flattenedRight!.map(p => p.y))).toBeCloseTo(0.5, 4);
    expect(Math.max(...flattenedRight!.map(p => p.y))).toBeCloseTo(0.9, 4);

    // 拖短横台阶边与底边 y=0.9 对齐 -> 塌缩为右上 4 顶点矩形
    const flattenedStep = moveNormalizedPolygonEdge(lShape, 4, { x: 0, y: 0.4 }, pageW, pageH);
    expect(flattenedStep).not.toBeNull();
    expect(flattenedStep).toHaveLength(4);
    expect(isAxisAlignedRectangle(flattenedStep!)).toBe(true);
    expect(polygonArea(flattenedStep!)).toBeCloseTo(0.32, 4);
    expect(Math.min(...flattenedStep!.map(p => p.x))).toBeCloseTo(0.5, 4);
    expect(Math.max(...flattenedStep!.map(p => p.x))).toBeCloseTo(0.9, 4);
    expect(Math.min(...flattenedStep!.map(p => p.y))).toBeCloseTo(0.1, 4);
    expect(Math.max(...flattenedStep!.map(p => p.y))).toBeCloseTo(0.9, 4);
  });

  it('snaps to real margin guides instead of hardcoded 4% when bounds are unlocked', () => {
    const pageW = 1000;
    const pageH = 1000;
    const bounds = { minX: 0, minY: 0, maxX: 1, maxY: 1 };
    const marginGuides = { minX: 0.08, minY: 0.08, maxX: 0.92, maxY: 0.92 };
    const points = rectToPolygon(0.082, 0.2, 0.3, 0.3);

    const snapped = snapComicPanelDrag({
      points,
      kind: 'move',
      deltaNorm: { x: 0, y: 0 },
      siblingPolygons: [],
      pageW,
      pageH,
      thresholdPx: 4,
      bounds,
      marginGuides,
    });
    expect(snapped.delta.x).toBeCloseTo(-0.002, 4);
    expect(points[0].x + snapped.delta.x).toBeCloseTo(0.08, 4);
    expect(snapped.guides.some(g => Math.abs(g.a.x - 0.08) < 1e-4 && Math.abs(g.b.x - 0.08) < 1e-4)).toBe(true);

    const smart = snapSmartNewPanelPoint({
      point: { x: 0.083, y: 0.3 },
      siblingPolygons: [],
      pageW,
      pageH,
      gutterX: 14,
      gutterY: 14,
      bounds,
      marginGuides,
      thresholdPx: 4,
    });
    expect(smart.point.x).toBeCloseTo(0.08, 4);
    expect(smart.guideX).toBeCloseTo(0.08, 4);
  });

  it('supports polyline L-bend cutting, concave polygon slicing, and concave-safe badge placement', () => {
    const pageW = 1000;
    const pageH = 1000;
    const square = rectToPolygon(0.1, 0.1, 0.8, 0.8);

    // 1. 直线两刀点折线切分（沿边框进出，带 20px 格缝）
    const straight = splitNormalizedPolygonAlongPath(
      square,
      [{ x: 0.1, y: 0.5 }, { x: 0.9, y: 0.5 }],
      20,
      pageW,
      pageH,
    );
    expect(straight).not.toBeNull();
    const boxA = getPanelBoundingBox(straight![0], pageW, pageH);
    const boxB = getPanelBoundingBox(straight![1], pageW, pageH);
    expect(Math.abs(Math.min(boxA.maxY, boxB.maxY) - Math.max(boxA.minY, boxB.minY))).toBeGreaterThan(18);

    // 2. 格内拐一次弯的 L 形折线切分（顶边 -> 中心折点 -> 右边）
    const bent = splitNormalizedPolygonAlongPath(
      square,
      [{ x: 0.4, y: 0.1 }, { x: 0.5, y: 0.5 }, { x: 0.9, y: 0.6 }],
      16,
      pageW,
      pageH,
    );
    expect(bent).not.toBeNull();
    expect(bent!.some(poly => poly.length >= 4)).toBe(true);

    // 穿出画框到框外拐点后再穿回 -> 必须返回 null
    const invalidBent = splitNormalizedPolygonAlongPath(
      square,
      [{ x: 0.4, y: 0.1 }, { x: 0.02, y: 0.5 }, { x: 0.9, y: 0.6 }],
      16,
      pageW,
      pageH,
    );
    expect(invalidBent).toBeNull();

    // 3. 凹 L 形多边形：左上缺口 [0.1..0.5, 0.1..0.5]
    const concaveL = [
      { x: 0.5, y: 0.1 },
      { x: 0.9, y: 0.1 },
      { x: 0.9, y: 0.9 },
      { x: 0.1, y: 0.9 },
      { x: 0.1, y: 0.5 },
      { x: 0.5, y: 0.5 },
    ];
    // 角标定位必须避开外框左上角空洞，严格落入凹多边形实体像素内部
    const badge = placeComicPanelBadgePx(concaveL, pageW, pageH, 30, 20);
    expect(badge).not.toBeNull();
    const badgeCenterPx = {
      x: badge!.x + 15 * badge!.scale,
      y: badge!.y + 10 * badge!.scale,
    };
    expect(isPointStrictlyInsidePolygonPx(concaveL.map(p => ({ x: p.x * pageW, y: p.y * pageH })), badgeCenterPx)).toBe(true);

    // 凹多边形直线斜切仍成功产出两块合法分镜（上半保留 6 顶点凹 L 形，下半为梯形）
    const concaveSplit = sliceAnyPolygonByLine(
      concaveL,
      { x: 0.05, y: 0.75 },
      { x: 0.95, y: 0.55 },
      12,
      pageW,
      pageH,
    );
    expect(concaveSplit).not.toBeNull();
    expect(concaveSplit!.some(poly => poly.length === 6)).toBe(true);
  });

  it('provides equal-gutter measure guides, parallelogram symmetry snap, oblique snap, Shift axis lock, and angle snap', () => {
    const pageW = 1000;
    const pageH = 1000;
    const leftSibling = rectToPolygon(0.1, 0.2, 0.2, 0.4); // x: [100..300]
    const rightSibling = rectToPolygon(0.7, 0.2, 0.2, 0.4); // x: [700..900]
    const middleBox = rectToPolygon(0.396, 0.2, 0.2, 0.4); // center=496px, 居中应到 400..600 -> dx=+0.004 (4px)

    const equalGapSnap = snapComicPanelDrag({
      points: middleBox,
      kind: 'move',
      deltaNorm: { x: 0, y: 0 },
      siblingPolygons: [leftSibling, rightSibling],
      pageW,
      pageH,
      thresholdPx: 8,
    });
    expect(equalGapSnap.delta.x * pageW).toBeCloseTo(4, 1);
    expect(equalGapSnap.guides.some(g => g.measure)).toBe(true);

    // 平行四边形对称第 4 点吸附：顶边 (100,100)->(300,100), 右下 (340,300), 左下原 (100,300) 拖向 (143,302) 吸附到 (140,300)
    const almostParallelogram = [
      { x: 0.1, y: 0.1 },
      { x: 0.3, y: 0.1 },
      { x: 0.34, y: 0.3 },
      { x: 0.143, y: 0.302 },
    ];
    const paraSnap = snapComicPanelDrag({
      points: almostParallelogram,
      kind: 'vertex',
      index: 3,
      deltaNorm: { x: 0, y: 0 },
      siblingPolygons: [],
      pageW,
      pageH,
      thresholdPx: 7,
    });
    expect((almostParallelogram[3].x + paraSnap.delta.x) * pageW).toBeCloseTo(140, 1);
    expect((almostParallelogram[3].y + paraSnap.delta.y) * pageH).toBeCloseTo(300, 1);

    // Shift 轴锁定
    const shiftLocked = snapComicPanelDrag({
      points: middleBox,
      kind: 'move',
      deltaNorm: { x: 0.05, y: 0.01 },
      siblingPolygons: [],
      pageW,
      pageH,
      shift: true,
      enabled: false,
    });
    expect(shiftLocked.delta.y).toBe(0);

    // Shift 旋转 15° 吸附 & 邻框斜边角度对齐吸附
    expect(snapComicPanelAngle(14, [], pageW, pageH, true)).toEqual({ angle: 15, snapped: true });
    const diagSibling = [
      { x: 0.1, y: 0.1 },
      { x: 0.5, y: 0.5 }, // 45 deg
      { x: 0.5, y: 0.9 },
      { x: 0.1, y: 0.9 },
    ];
    const angleSnap = snapComicPanelAngle(43.5, [diagSibling], pageW, pageH, false, true);
    expect(angleSnap.snapped).toBe(true);
    expect(angleSnap.angle).toBeCloseTo(45, 1);
  });

  it('preserves image continuity after splitting and remaps spread half-page templates to left/right bounds', () => {
    const parent = rectToPolygon(0.1, 0.1, 0.8, 0.8);
    const upper = rectToPolygon(0.1, 0.1, 0.8, 0.38);
    const lower = rectToPolygon(0.1, 0.52, 0.8, 0.38);
    const origImg = {
      url: 'data:image/png;base64,AAA',
      width: 800,
      height: 800,
      scale: 1,
      offsetX: 0,
      offsetY: 0,
    };

    const topImg = preservePanelImageAfterSplit(origImg, parent, upper, 1000, 1000);
    const bottomImg = preservePanelImageAfterSplit(origImg, parent, lower, 1000, 1000);
    // 原图中心在 (500,500)，上半格中心 (500,290) -> offsetY > 0；下半格中心 (500,710) -> offsetY < 0
    expect(topImg.offsetY).toBeGreaterThan(0.4);
    expect(bottomImg.offsetY).toBeLessThan(-0.4);
    expect(topImg.scale).toBeCloseTo(1, 2);

    // 对开页左/右半页模板映射：所有顶点严格留在各自半区不跨中缝
    const leftPanels = buildTemplatePanelsForScope('classic-4-121', 1216, 832, 16, 'left');
    const rightPanels = buildTemplatePanelsForScope('classic-4-121', 1216, 832, 16, 'right');
    expect(leftPanels.every(p => p.points.every(pt => pt.x < 0.5))).toBe(true);
    expect(rightPanels.every(p => p.points.every(pt => pt.x > 0.5))).toBe(true);
  });

  it('keeps storyboard action syntax and clamps out-of-bounds anchors inside polygon guide panels', () => {
    // 分镜编排提示词规范 & 锚点防越界：白边/斜切三角形外部的越界锚点被拉回多边形内
    const sysPrompt = buildComicStoryboardSystemPrompt();
    expect(sysPrompt).toContain('source#<action>');
    expect(sysPrompt).toContain('target#<action>');
    expect(sysPrompt).toContain('mutual#<action>');
    expect(sysPrompt).toContain('dutch angle');

    const trianglePoly = [
      { x: 0.04, y: 0.04 },
      { x: 0.96, y: 0.04 },
      { x: 0.04, y: 0.88 },
    ];
    const parsedOutOfBounds = parseComicStoryboardResponse(JSON.stringify({
      title: '斜切钳位',
      layoutHint: '1-panel diagonal manga page',
      guidePanels: [
        { label: '第 1 格', summary: '三角冲击格', visualNote: 'dutch angle', x: 0.04, y: 0.04, width: 0.92, height: 0.84 },
      ],
      anchors: [
        { kind: 'character', label: '右下越界角色', prompt: '1girl, jumping', x: 0.86, y: 0.82 },
      ],
    }), {
      dialogueMode: 'clean-vector',
      preserveExistingLayout: true,
      existingGuidePanels: [
        { label: '第 1 格', x: 0.04, y: 0.04, width: 0.92, height: 0.84, points: trianglePoly },
      ],
    });
    expect(parsedOutOfBounds.anchors).toHaveLength(1);
    const clampedAnchor = parsedOutOfBounds.anchors[0];
    expect(isPointStrictlyInsidePolygonPx(trianglePoly.map(p => ({ x: p.x * 1000, y: p.y * 1000 })), { x: clampedAnchor.x * 1000, y: clampedAnchor.y * 1000 })).toBe(true);
  });
});

describe('comicAssets & custom bubble/transparent image layers', () => {
  it('parses SVG dimensions from viewBox and computes aspect-preserving normalized boxes', () => {
    expect(parseSvgViewBoxSize('<svg viewBox="0 0 800 400"></svg>')).toEqual({ width: 800, height: 400 });
    expect(parseSvgViewBoxSize('<svg width="320px" height="240px" viewBox="0 0 100 100"></svg>')).toEqual({ width: 320, height: 240 });
    expect(parseSvgViewBoxSize('<div>not svg</div>')).toBeNull();

    // 横图 2:1 放入竖页 832x1216 时，应保留原始纵横比而不是强行拉成正方形
    const box = computeNormalizedAssetBox(800, 400, 832, 1216, 0.5);
    expect(box.width).toBe(0.5);
    expect(box.height).toBeLessThan(0.2);
  });

  it('computes safe text box for custom bubbles and preserves flip/inset/aspect props when duplicating layers', () => {
    const defaultBox = resolveBubbleTextBox({ customImageUrl: undefined }, 100, 200, 50, 40);
    expect(defaultBox).toEqual({ x: 100 - 38.5, y: 200 - 30.8, width: 77, height: 61.6, cx: 100, cy: 200 });

    const customBox = resolveBubbleTextBox({
      customImageUrl: '/api/assets/comic-assets/u/b1.png',
      textInsetX: 0.2,
      textInsetY: 0.25,
      textOffsetX: 0.1,
      textOffsetY: -0.1,
    }, 100, 200, 50, 40);
    expect(customBox.width).toBe(60);
    expect(customBox.height).toBe(40);
    expect(customBox.cx).toBe(110);
    expect(customBox.cy).toBe(192);

    const draft = createInitialComicDraft('classic-4-121');
    const created = createImageLayerInDraft(draft, {
      name: '透明特效',
      url: '/api/assets/comic-assets/u/fx.png',
      width: 0.4,
      height: 0.3,
      assetId: 'ca_fx1',
      naturalWidth: 800,
      naturalHeight: 600,
      lockAspect: true,
      flipX: true,
    });
    expect(created.imageItem.assetId).toBe('ca_fx1');
    expect(created.imageItem.flipX).toBe(true);
    expect(created.imageItem.lockAspect).toBe(true);

    const dupImg = duplicateLayerInDraft(created.draft, created.layer.id);
    const copiedImg = dupImg.draft.imageLayers?.find(item => item.id === dupImg.newLayer?.refId);
    expect(copiedImg?.flipX).toBe(true);
    expect(copiedImg?.assetId).toBe('ca_fx1');
  });

  it('syncs default page titles to page order while preserving custom titles', () => {
    const base = createInitialComicDraft();
    const pages = [
      { ...base, id: 'p1', title: '第 3 页' },
      { ...base, id: 'p2', title: '封面' },
      { ...base, id: 'p3', title: '第 2 页' },
    ];
    expect(isDefaultComicPageTitle('第 2 页')).toBe(true);
    expect(isDefaultComicPageTitle('封面')).toBe(false);
    const synced = syncDefaultComicPageTitles(pages);
    expect(synced.map(page => page.title)).toEqual(['第 1 页', '封面', '第 3 页']);
    expect(synced[1]).toBe(pages[1]);
    expect(syncDefaultComicPageTitles(synced)).toBe(synced);
  });

  it('resolves resize cursors for panel edges by their screen direction', () => {
    // 水平边上下缩放（↑↓），垂直边左右缩放（←→）
    expect(resolvePanelEdgeResizeCursor({ x: 0, y: 0 }, { x: 1, y: 0 })).toBe('cursor-ns-resize');
    expect(resolvePanelEdgeResizeCursor({ x: 1, y: 0 }, { x: 1, y: 1 })).toBe('cursor-ew-resize');
    // 斜边按法线方向取斜向光标
    expect(resolvePanelEdgeResizeCursor({ x: 0, y: 0 }, { x: 1, y: 1 })).toBe('cursor-nesw-resize');
    expect(resolvePanelEdgeResizeCursor({ x: 0, y: 0 }, { x: 1, y: -1 })).toBe('cursor-nwse-resize');
    // 非正方形页面按像素纵横比判断边方向：同一归一化斜率在竖版页面上更接近水平边
    expect(resolvePanelEdgeResizeCursor({ x: 0, y: 0 }, { x: 1, y: 0.6 }, 1)).toBe('cursor-nesw-resize');
    expect(resolvePanelEdgeResizeCursor({ x: 0, y: 0 }, { x: 1, y: 0.6 }, 2)).toBe('cursor-ns-resize');
    expect(resolvePanelEdgeResizeCursor({ x: 0, y: 0 }, { x: 0.1, y: 1 }, 2)).toBe('cursor-ew-resize');
    expect(resolvePanelEdgeResizeCursor({ x: 0.2, y: 0.2 }, { x: 0.2, y: 0.2 })).toBe('cursor-move');
  });

  it('compresses bubble images to WebP with longest side <= 512 and falls back to PNG', async () => {
    const originalImage = globalThis.Image;
    const originalCreateElement = document.createElement.bind(document);
    const originalCreateObjectURL = URL.createObjectURL;
    const originalRevokeObjectURL = URL.revokeObjectURL;
    let webpSupported = true;
    const drawnSizes: Array<{ width: number; height: number }> = [];

    class FakeImage {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      naturalWidth = 1600;
      naturalHeight = 800;
      set src(_value: string) {
        queueMicrotask(() => this.onload?.());
      }
    }

    try {
      globalThis.Image = FakeImage as unknown as typeof Image;
      Object.defineProperty(URL, 'createObjectURL', { value: () => 'blob:mock-bubble', configurable: true, writable: true });
      Object.defineProperty(URL, 'revokeObjectURL', { value: () => {}, configurable: true, writable: true });
      document.createElement = ((tagName: string) => {
        if (tagName.toLowerCase() !== 'canvas') return originalCreateElement(tagName);
        const canvas = {
          width: 0,
          height: 0,
          getContext: () => ({
            imageSmoothingEnabled: true,
            imageSmoothingQuality: 'high',
            clearRect: () => {},
            drawImage: () => {},
          }),
          toDataURL: (mime: string) => {
            drawnSizes.push({ width: canvas.width, height: canvas.height });
            if (mime === 'image/webp' && webpSupported) return 'data:image/webp;base64,AAA';
            return 'data:image/png;base64,BBB';
          },
        };
        return canvas as unknown as HTMLCanvasElement;
      }) as typeof document.createElement;

      const file = new File(['bubble'], 'bubble.png', { type: 'image/png' });
      const webp = await compressBubbleImageToDataUrl(file, 512);
      expect(webp.dataUrl).toBe('data:image/webp;base64,AAA');
      expect(webp.width).toBe(512);
      expect(webp.height).toBe(256);
      expect(drawnSizes[0]).toEqual({ width: 512, height: 256 });

      webpSupported = false;
      const png = await compressBubbleImageToDataUrl(file, 512);
      expect(png.dataUrl).toBe('data:image/png;base64,BBB');
      expect(png.width).toBe(512);
      expect(png.height).toBe(256);
    } finally {
      globalThis.Image = originalImage;
      document.createElement = originalCreateElement;
      Object.defineProperty(URL, 'createObjectURL', { value: originalCreateObjectURL, configurable: true, writable: true });
      Object.defineProperty(URL, 'revokeObjectURL', { value: originalRevokeObjectURL, configurable: true, writable: true });
    }
  });
});

describe('comicBookshelf 按纸张画幅的默认版式', () => {
  it('returns per-preset writing direction and full layout defaults for all four paper presets', () => {
    expect(getPaperPresetWritingDefaults('manga-portrait')).toEqual({ readingDirection: 'rtl', defaultBubbleWritingMode: 'vertical' });
    expect(getPaperPresetWritingDefaults('manga-spread')).toEqual({ readingDirection: 'rtl', defaultBubbleWritingMode: 'vertical' });
    expect(getPaperPresetWritingDefaults('webtoon-strip')).toEqual({ readingDirection: 'ltr', defaultBubbleWritingMode: 'horizontal' });
    expect(getPaperPresetWritingDefaults('webtoon-vertical')).toEqual({ readingDirection: 'ltr', defaultBubbleWritingMode: 'horizontal' });
    // square-page 为几何预设中的正确 ID；历史错配 ID square-1024 继续兼容
    expect(getPaperPresetWritingDefaults('square-page')).toEqual({ readingDirection: 'ltr', defaultBubbleWritingMode: 'horizontal' });
    expect(getPaperPresetWritingDefaults('square-1024')).toEqual({ readingDirection: 'ltr', defaultBubbleWritingMode: 'horizontal' });

    expect(getPaperPresetLayoutDefaults('manga-portrait')).toEqual({
      readingDirection: 'rtl',
      defaultBubbleWritingMode: 'vertical',
      marginX: 0.04,
      marginY: 0.04,
      marginLinked: true,
      gutterX: 14,
      gutterY: 14,
      gutterLinked: true,
      borderWidth: 2,
      borderColor: '#111827',
    });
    expect(getPaperPresetLayoutDefaults('manga-spread')).toEqual({
      readingDirection: 'rtl',
      defaultBubbleWritingMode: 'vertical',
      marginX: 0.035,
      marginY: 0.035,
      marginLinked: true,
      gutterX: 14,
      gutterY: 14,
      gutterLinked: true,
      borderWidth: 2,
      borderColor: '#111827',
    });
    expect(getPaperPresetLayoutDefaults('webtoon-vertical')).toEqual({
      readingDirection: 'ltr',
      defaultBubbleWritingMode: 'horizontal',
      marginX: 0.03,
      marginY: 0.03,
      marginLinked: true,
      gutterX: 12,
      gutterY: 22,
      gutterLinked: false,
      borderWidth: 2,
      borderColor: '#111827',
    });
    expect(getPaperPresetLayoutDefaults('webtoon-strip')).toEqual(getPaperPresetLayoutDefaults('webtoon-vertical'));
    expect(getPaperPresetLayoutDefaults('square-page')).toEqual({
      readingDirection: 'ltr',
      defaultBubbleWritingMode: 'horizontal',
      marginX: 0.04,
      marginY: 0.04,
      marginLinked: true,
      gutterX: 14,
      gutterY: 14,
      gutterLinked: true,
      borderWidth: 2,
      borderColor: '#111827',
    });
    expect(getPaperPresetLayoutDefaults('square-1024')).toEqual(getPaperPresetLayoutDefaults('square-page'));
    // 未知画幅回退日漫竖页默认
    expect(getPaperPresetLayoutDefaults('custom')).toEqual(getPaperPresetLayoutDefaults('manga-portrait'));
  });

  it('builds default book specs from the selected paper preset layout while honoring mode overrides', () => {
    const portrait = buildDefaultComicBookSpec('manga-portrait');
    expect(portrait).toMatchObject({
      paperPresetId: 'manga-portrait',
      width: 832,
      height: 1216,
      creationMode: 'manual',
      dialogueMode: 'clean-vector',
      readingDirection: 'rtl',
      defaultBubbleWritingMode: 'vertical',
      marginX: 0.04,
      marginY: 0.04,
      marginLinked: true,
      gutterX: 14,
      gutterY: 14,
      gutterLinked: true,
      borderWidth: 2,
      borderColor: '#111827',
      backgroundColor: '#ffffff',
    });
    expect('colorMode' in portrait).toBe(false);

    const webtoon = buildDefaultComicBookSpec('webtoon-strip');
    expect(webtoon).toMatchObject({
      paperPresetId: 'webtoon-strip',
      width: 832,
      height: 2048,
      readingDirection: 'ltr',
      defaultBubbleWritingMode: 'horizontal',
      marginX: 0.03,
      marginY: 0.03,
      marginLinked: true,
      gutterX: 12,
      gutterY: 22,
      gutterLinked: false,
      borderWidth: 2,
      borderColor: '#111827',
      backgroundColor: '#ffffff',
    });

    const square = buildDefaultComicBookSpec('square-page');
    expect(square).toMatchObject({
      paperPresetId: 'square-page',
      width: 1024,
      height: 1024,
      readingDirection: 'ltr',
      defaultBubbleWritingMode: 'horizontal',
      marginX: 0.04,
      marginY: 0.04,
      marginLinked: true,
      gutterX: 14,
      gutterY: 14,
      gutterLinked: true,
      borderWidth: 2,
      borderColor: '#111827',
      backgroundColor: '#ffffff',
    });

    const spread = buildDefaultComicBookSpec('manga-spread', {
      dialogueMode: 'ai-bubble',
    });
    expect(spread).toMatchObject({
      paperPresetId: 'manga-spread',
      width: 1216,
      height: 832,
      creationMode: 'manual',
      dialogueMode: 'ai-bubble',
      readingDirection: 'rtl',
      defaultBubbleWritingMode: 'vertical',
      marginX: 0.035,
      marginY: 0.035,
      marginLinked: true,
      gutterX: 14,
      gutterY: 14,
      gutterLinked: true,
      borderWidth: 2,
      borderColor: '#111827',
      backgroundColor: '#ffffff',
    });
    expect('colorMode' in spread).toBe(false);
    // 历史三档气泡方式在规格构建时平滑迁移为 2 档
    expect(buildDefaultComicBookSpec('manga-portrait', { dialogueMode: 'ai-text' as never }).dialogueMode).toBe('ai-bubble');
    expect(buildDefaultComicBookSpec('manga-portrait', { dialogueMode: 'empty-bubble' as never }).dialogueMode).toBe('ai-bubble');
  });
});

describe('comic 加格几何避让（旧格自动收缩 / 消除）', () => {
  const PAGE_W = 832;
  const PAGE_H = 1216;
  const GUTTER = 14;
  const GX = GUTTER / PAGE_W;
  const GY = GUTTER / PAGE_H;
  const boundsOf = (points: ReadonlyArray<{ x: number; y: number }>) => ({
    minX: Math.min(...points.map(p => p.x)),
    maxX: Math.max(...points.map(p => p.x)),
    minY: Math.min(...points.map(p => p.y)),
    maxY: Math.max(...points.map(p => p.y)),
  });
  const build2x2 = () => {
    const margin = 0.04;
    const cellW = (1 - margin * 2 - GX) / 2;
    const cellH = (1 - margin * 2 - GY) / 2;
    const colX = [margin, margin + cellW + GX];
    const rowY = [margin, margin + cellH + GY];
    const panels = [
      { id: 'tl', rect: { x: colX[0], y: rowY[0], width: cellW, height: cellH } },
      { id: 'tr', rect: { x: colX[1], y: rowY[0], width: cellW, height: cellH } },
      { id: 'bl', rect: { x: colX[0], y: rowY[1], width: cellW, height: cellH } },
      { id: 'br', rect: { x: colX[1], y: rowY[1], width: cellW, height: cellH } },
    ].map(item => ({
      id: item.id,
      rect: item.rect,
      points: rectToPolygon(item.rect.x, item.rect.y, item.rect.width, item.rect.height),
    }));
    return { panels, colX, rowY, cellW, cellH, margin };
  };

  it('2×2 四宫格：在右下格内画框会消除右下格，其余格不动', () => {
    const { panels } = build2x2();
    const br = panels.find(p => p.id === 'br')!;
    const carved = carvePanelsForNewRect(panels, boundsOf(br.points), {
      gutterX: GUTTER, gutterY: GUTTER, pageW: PAGE_W, pageH: PAGE_H,
    });
    expect(carved.has('tl')).toBe(false);
    expect(carved.has('tr')).toBe(false);
    expect(carved.has('bl')).toBe(false);
    expect(carved.get('br')).toEqual([]);
  });

  it('2×2 四宫格：画宽一点侵占左下格右侧 → 左下格自动收缩并精确保持全局 gutterX', () => {
    const { panels, rowY } = build2x2();
    const newRect = { minX: 0.44, maxX: 0.85, minY: rowY[1], maxY: 0.96 };
    const carved = carvePanelsForNewRect(panels, newRect, {
      gutterX: GUTTER, gutterY: GUTTER, pageW: PAGE_W, pageH: PAGE_H,
    });
    expect(carved.has('tl')).toBe(false);
    expect(carved.has('tr')).toBe(false);
    const blResult = carved.get('bl');
    expect(blResult).toHaveLength(1);
    expect(blResult![0]).toHaveLength(4);
    const blBounds = boundsOf(blResult![0]);
    expect(blBounds.minX).toBeCloseTo(0.04, 5);
    expect(blBounds.maxX).toBeCloseTo(newRect.minX - GX, 5);
    expect((newRect.minX - blBounds.maxX) * PAGE_W).toBeCloseTo(GUTTER, 3);
    expect(blBounds.minY).toBeCloseTo(rowY[1], 5);
    expect(blBounds.maxY).toBeCloseTo(0.96, 5);
  });

  it('2×2 四宫格：侵占右上格底部 → 右上格自动收缩并精确保持全局 gutterY', () => {
    const { panels, colX, rowY } = build2x2();
    const topRightBottom = rowY[0] + ((1 - 0.04 * 2 - GY) / 2);
    const newRect = {
      minX: colX[1],
      maxX: 0.96,
      minY: topRightBottom - 0.075,
      maxY: topRightBottom - 0.005,
    };
    const carved = carvePanelsForNewRect(panels, newRect, {
      gutterX: GUTTER, gutterY: GUTTER, pageW: PAGE_W, pageH: PAGE_H,
    });
    expect(carved.has('tl')).toBe(false);
    expect(carved.has('tr')).toBe(true);
    expect(carved.has('bl')).toBe(false);
    expect(carved.has('br')).toBe(false);
    const result = carved.get('tr')!;
    expect(result).toHaveLength(1);
    expect(result[0]).toHaveLength(4);
    const b = boundsOf(result[0]);
    expect(b.minY).toBeCloseTo(0.04, 5);
    expect(b.maxY).toBeCloseTo(newRect.minY - GY, 5);
    expect((newRect.minY - b.maxY) * PAGE_H).toBeCloseTo(GUTTER, 3);
    expect(b.minX).toBeCloseTo(colX[1], 5);
    expect(b.maxX).toBeCloseTo(0.96, 5);
  });

  it('视频 1 场景：新格向左拓宽连续压到上下两旧格 → 各自单边整退保持凸矩形并留出完整全局格缝', () => {
    const makeScene = () => [
      { id: 'p2', points: rectToPolygon(0.04, 0.04, 0.55, 0.44) },
      { id: 'p3', points: rectToPolygon(0.04, 0.50, 0.55, 0.46) },
    ];
    const jitters = [0, -0.0002, 0.0002, -0.0005, 0.0005];
    for (const jitter of jitters) {
      const newRect = { minX: 0.55 + jitter, maxX: 0.96, minY: 0.04, maxY: 0.96 };
      const carved = carvePanelsForNewRect(makeScene(), newRect, {
        gutterX: GUTTER, gutterY: GUTTER, pageW: PAGE_W, pageH: PAGE_H,
      });
      for (const id of ['p2', 'p3']) {
        const pieces = carved.get(id);
        expect(pieces).toBeDefined();
        expect(pieces).toHaveLength(1);
        const piece = pieces![0];
        expect(piece).toHaveLength(4);
        expect(isAxisAlignedRectangle(piece)).toBe(true);
        const b = boundsOf(piece);
        expect(b.maxX).toBeCloseTo(newRect.minX - GX, 5);
        expect((newRect.minX - b.maxX) * PAGE_W).toBeCloseTo(GUTTER, 3);
        expect(b.minX).toBeCloseTo(0.04, 5);
        if (id === 'p2') {
          expect(b.minY).toBeCloseTo(0.04, 5);
          expect(b.maxY).toBeCloseTo(0.48, 5);
        } else {
          expect(b.minY).toBeCloseTo(0.50, 5);
          expect(b.maxY).toBeCloseTo(0.96, 5);
        }
      }
    }
  });

  it('仅相隔 1×gutter 或 0.2px 浮点误差的邻居绝不误触避让', () => {
    const subject = [{ id: 'p', points: rectToPolygon(0.04, 0.04, 0.36, 0.46) }];
    const exactTouch = carvePanelsForNewRect(
      subject,
      { minX: 0.40 + GX, maxX: 0.80, minY: 0.04, maxY: 0.50 },
      { gutterX: GUTTER, gutterY: GUTTER, pageW: PAGE_W, pageH: PAGE_H },
    );
    expect(exactTouch.has('p')).toBe(false);

    const roundingTouch = carvePanelsForNewRect(
      subject,
      { minX: 0.40 + GX - 0.2 / PAGE_W, maxX: 0.80, minY: 0.04, maxY: 0.50 },
      { gutterX: GUTTER, gutterY: GUTTER, pageW: PAGE_W, pageH: PAGE_H },
    );
    expect(roundingTouch.has('p')).toBe(false);

    const unchanged = subtractRectFromNormalizedPolygon(subject[0].points, {
      minX: 0.40,
      maxX: 0.80,
      minY: 0.02,
      maxY: 0.52,
    }, { pageW: PAGE_W, pageH: PAGE_H });
    expect(unchanged).toHaveLength(1);
    expect(unchanged[0]).toEqual(subject[0].points);
  });

  it('新格完整覆盖旧格或只剩 <20px 残条 → 旧格让位消失；30px 正常窄条不被误吞', () => {
    const fullCover = carvePanelsForNewRect(
      [{ id: 'p', points: rectToPolygon(0.10, 0.10, 0.20, 0.20) }],
      { minX: 0.08, maxX: 0.32, minY: 0.08, maxY: 0.32 },
      { gutterX: GUTTER, gutterY: GUTTER, pageW: PAGE_W, pageH: PAGE_H },
    );
    expect(fullCover.get('p')).toEqual([]);

    const tinyLeft = carvePanelsForNewRect(
      [{ id: 'p', points: rectToPolygon(0.10, 0.10, 0.20, 0.20) }],
      { minX: 0.10 + (15 + GUTTER) / PAGE_W, maxX: 0.60, minY: 0.08, maxY: 0.32 },
      { gutterX: GUTTER, gutterY: GUTTER, pageW: PAGE_W, pageH: PAGE_H },
    );
    expect(tinyLeft.get('p')).toEqual([]);

    const wideStrip = carvePanelsForNewRect(
      [{ id: 'p', points: rectToPolygon(0.10, 0.10, 0.20, 0.20) }],
      { minX: 0.10 + (30 + GUTTER) / PAGE_W, maxX: 0.60, minY: 0.08, maxY: 0.32 },
      { gutterX: GUTTER, gutterY: GUTTER, pageW: PAGE_W, pageH: PAGE_H },
    );
    const stripPieces = wideStrip.get('p')!;
    expect(stripPieces).toHaveLength(1);
    expect(stripPieces[0]).toHaveLength(4);
    expect(isAxisAlignedRectangle(stripPieces[0])).toBe(true);
    const stripBox = boundsOf(stripPieces[0]);
    expect((stripBox.maxX - stripBox.minX) * PAGE_W).toBeCloseTo(30, 2);
    expect(stripBox.minY).toBeCloseTo(0.10, 5);
    expect(stripBox.maxY).toBeCloseTo(0.30, 5);
  });

  it('斜切三角形被新矩形压到斜边 → 保持凸多边形整边退让', () => {
    const triangle = [
      { x: 0.20, y: 0.10 },
      { x: 0.85, y: 0.10 },
      { x: 0.52, y: 0.85 },
    ];
    const carved = carvePanelsForNewRect(
      [{ id: 'tri', points: triangle }],
      { minX: 0.55, maxX: 0.90, minY: 0.05, maxY: 0.40 },
      { gutterX: GUTTER, gutterY: GUTTER, pageW: PAGE_W, pageH: PAGE_H },
    );
    const pieces = carved.get('tri')!;
    expect(pieces).toHaveLength(1);
    const piece = pieces[0];
    expect(piece.length).toBeGreaterThanOrEqual(3);
    expect(isUsablePolygonPx(piece.map(pt => ({ x: pt.x * PAGE_W, y: pt.y * PAGE_H })))).toBe(true);
    // 全部非零转角同向 → 仍为凸多边形
    let turnSign = 0;
    for (let i = 0; i < piece.length; i++) {
      const a = piece[i];
      const b = piece[(i + 1) % piece.length];
      const c = piece[(i + 2) % piece.length];
      const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
      if (Math.abs(cross) <= 1e-9) continue;
      const sign = Math.sign(cross);
      if (turnSign === 0) turnSign = sign;
      else expect(sign).toBe(turnSign);
    }
  });

  it('单个大格右下角画框 → 单边整退保持凸矩形并保持全局 gutterX / gutterY', () => {
    const bigPoints = rectToPolygon(0.04, 0.04, 0.92, 0.92);
    const newRect = { minX: 0.65, maxX: 0.96, minY: 0.60, maxY: 0.96 };
    const carved = carvePanelsForNewRect(
      [{ id: 'big', points: bigPoints }],
      newRect,
      { gutterX: GUTTER, gutterY: GUTTER, pageW: PAGE_W, pageH: PAGE_H },
    );
    const pieces = carved.get('big');
    expect(pieces).toHaveLength(1);
    const piece = pieces![0];
    expect(piece).toHaveLength(4);
    expect(isAxisAlignedRectangle(piece)).toBe(true);
    const b = boundsOf(piece);
    // 保留面积最大的一整块左侧凸矩形，让出完整 gutterX，不产出 L 形凹口
    expect(b.minX).toBeCloseTo(0.04, 5);
    expect(b.maxX).toBeCloseTo(newRect.minX - GX, 5);
    expect(b.minY).toBeCloseTo(0.04, 5);
    expect(b.maxY).toBeCloseTo(0.96, 5);
    expect((newRect.minX - b.maxX) * PAGE_W).toBeCloseTo(GUTTER, 3);
    expect(polygonArea(piece)).toBeCloseTo((newRect.minX - GX - 0.04) * 0.92, 4);
  });

  it('历史遗留 L 形旧草稿被新格避让 → 安全整边退让、不崩溃不蒸发', () => {
    const legacyL = [
      { x: 0.04, y: 0.04 },
      { x: 0.96, y: 0.04 },
      { x: 0.96, y: 0.578 },
      { x: 0.633, y: 0.578 },
      { x: 0.633, y: 0.96 },
      { x: 0.04, y: 0.96 },
    ];
    const newRect = { minX: 0.50, maxX: 0.90, minY: 0.04, maxY: 0.40 };
    const carved = carvePanelsForNewRect(
      [{ id: 'legacy', points: legacyL }],
      newRect,
      { gutterX: GUTTER, gutterY: GUTTER, pageW: PAGE_W, pageH: PAGE_H },
    );
    const pieces = carved.get('legacy');
    expect(pieces).toBeDefined();
    expect(pieces!.length).toBeGreaterThanOrEqual(1);
    const piece = pieces![0];
    expect(isUsablePolygonPx(piece.map(pt => ({ x: pt.x * PAGE_W, y: pt.y * PAGE_H })))).toBe(true);
    expect(polygonArea(piece)).toBeGreaterThan(0.0025);
    expect(polygonArea(piece)).toBeLessThan(polygonArea(legacyL));
  });

  it('4 点矩形拖边/拖角不会被短边合并折叠成 3 点三角形；联动冲突安全返回 null', () => {
    const rect = rectToPolygon(0.1, 0.1, 0.3, 0.3);
    // 拖边压成 <20px 窄条 → 拒绝，绝不产出 3 点三角形
    expect(moveNormalizedPolygonEdge(rect, 1, { x: -0.3, y: 0 }, 1000, 1000)).toBeNull();
    // 拖角与相邻顶点重合/近乎重合 → 拒绝而非折叠成三角形
    expect(moveNormalizedPolygonVertex(rect, 0, { x: 0.4, y: 0.1 }, 1000, 1000)).toBeNull();
    expect(moveNormalizedPolygonVertex(rect, 0, { x: 0.399, y: 0.1 }, 1000, 1000)).toBeNull();
    // 自由顶点模式关闭矩形保角约束后，允许合并角点折叠成 3 点三角形
    const freeTriangle = moveNormalizedPolygonVertex(rect, 0, { x: 0.4, y: 0.1 }, 1000, 1000, undefined, false);
    expect(freeTriangle).toHaveLength(3);

    // 退化矩形判定：零面积 / 重复顶点必须不是轴对齐矩形
    expect(isAxisAlignedRectangle([
      { x: 0.1, y: 0.2 },
      { x: 0.4, y: 0.2 },
      { x: 0.7, y: 0.2 },
      { x: 0.4, y: 0.2 },
    ])).toBe(false);
    expect(isAxisAlignedRectangle([
      { x: 0.1, y: 0.1 },
      { x: 0.4, y: 0.1 },
      { x: 0.4, y: 0.4 },
      { x: 0.4, y: 0.1 },
    ])).toBe(false);

    const tinyTarget = rectToPolygon(0.1, 0.1, 0.02, 0.3);
    const tinySibling = rectToPolygon(0.134, 0.1, 0.01, 0.3);
    const conflict = moveNormalizedEdgeWithLinkedSiblings({
      targetId: 't',
      origPoints: tinyTarget,
      edgeIndex: 1,
      deltaNorm: { x: 0, y: 0 },
      siblings: [{ id: 's', points: tinySibling }],
      pageW: 1000,
      pageH: 1000,
      gutterX: 14,
      gutterY: 14,
      linkedResize: true,
    });
    expect(conflict).toBeNull();
  });

  it('在已有 L 形格子的凹槽空白里再画不重叠新格 → 原 L 形格完全不受影响', () => {
    const lShape = [
      { x: 0.04, y: 0.04 },
      { x: 0.96, y: 0.04 },
      { x: 0.96, y: 0.578 },
      { x: 0.633, y: 0.578 },
      { x: 0.633, y: 0.96 },
      { x: 0.04, y: 0.96 },
    ];
    const notchNew = { minX: 0.65 + GX + 0.05, maxX: 0.93, minY: 0.60 + GY + 0.05, maxY: 0.93 };
    const carved = carvePanelsForNewRect(
      [{ id: 'L', points: lShape }],
      notchNew,
      { gutterX: GUTTER, gutterY: GUTTER, pageW: PAGE_W, pageH: PAGE_H },
    );
    expect(carved.size).toBe(0);
    const unchanged = subtractRectFromNormalizedPolygon(lShape, {
      minX: notchNew.minX - GX,
      maxX: notchNew.maxX + GX,
      minY: notchNew.minY - GY,
      maxY: notchNew.maxY + GY,
    }, { pageW: PAGE_W, pageH: PAGE_H });
    expect(unchanged).toHaveLength(1);
    expect(unchanged[0]).toEqual(lShape);
  });

  it('贴近外边缘画框 → 按像素阈值整边退让，不留窄毛刺也不吞并正常块', () => {
    const p = rectToPolygon(0.04, 0.04, 0.92, 0.92);
    const newRect = { minX: 0.06, maxX: 0.36, minY: 0.06, maxY: 0.36 };
    const pieces = carvePanelsForNewRect(
      [{ id: 'p', points: p }],
      newRect,
      { gutterX: GUTTER, gutterY: GUTTER, pageW: PAGE_W, pageH: PAGE_H },
    ).get('p');
    expect(pieces).toHaveLength(1);
    const result = pieces![0];
    expect(result).toHaveLength(4);
    expect(isAxisAlignedRectangle(result)).toBe(true);
    const b = boundsOf(result);
    // 左侧 / 顶部 2.6px / 10.3px 窄条均不达 20px 被淘汰；保留面积更大的下方完整大矩形
    expect(b.minX).toBeCloseTo(0.04, 5);
    expect(b.maxX).toBeCloseTo(0.96, 5);
    expect(b.minY).toBeCloseTo(newRect.maxY + GY, 5);
    expect(b.maxY).toBeCloseTo(0.96, 5);
    expect(newRect.maxY - b.minY).toBeLessThan(0);
    expect((b.minY - newRect.maxY) * PAGE_H).toBeCloseTo(GUTTER, 3);
    expect(result.some(pt => pt.x > 0.04 && pt.x < newRect.minX - GX + 1e-6)).toBe(false);
    expect(result.some(pt => pt.y > 0.04 && pt.y < newRect.minY - GY + 1e-6)).toBe(false);
  });

  it('偏侧贯通新格只做单边整退，保留面积最大单块凸多边形', () => {
    const p = rectToPolygon(0.04, 0.04, 0.92, 0.92);
    const newRect = { minX: 0.30, maxX: 0.38, minY: 0.02, maxY: 0.98 };
    const pieces = carvePanelsForNewRect(
      [{ id: 'p', points: p }],
      newRect,
      { gutterX: GUTTER, gutterY: GUTTER, pageW: PAGE_W, pageH: PAGE_H },
    ).get('p')!;
    expect(pieces).toHaveLength(1);
    const piece = pieces[0];
    expect(piece).toHaveLength(4);
    expect(isAxisAlignedRectangle(piece)).toBe(true);
    const b = boundsOf(piece);
    // 右侧大块面积更大，整边左退保留右侧完整矩形
    expect(b.minX).toBeCloseTo(newRect.maxX + GX, 5);
    expect(b.maxX).toBeCloseTo(0.96, 5);
    expect(b.minY).toBeCloseTo(0.04, 5);
    expect(b.maxY).toBeCloseTo(0.96, 5);
    expect(polygonArea(piece)).toBeCloseTo((0.96 - (newRect.maxX + GX)) * 0.92, 4);
  });

  it('正中内洞只保留面积最大的单边整退凸块，不拆成四块外部区域', () => {
    const p = rectToPolygon(0.04, 0.04, 0.92, 0.92);
    const newRect = { minX: 0.40, maxX: 0.60, minY: 0.40, maxY: 0.60 };
    const pieces = carvePanelsForNewRect(
      [{ id: 'p', points: p }],
      newRect,
      { gutterX: GUTTER, gutterY: GUTTER, pageW: PAGE_W, pageH: PAGE_H },
    ).get('p')!;
    expect(pieces).toHaveLength(1);
    const piece = pieces[0];
    expect(piece).toHaveLength(4);
    expect(isAxisAlignedRectangle(piece)).toBe(true);
    const b = boundsOf(piece);
    expect(b.minX).toBeCloseTo(0.04, 5);
    expect(b.maxX).toBeCloseTo(0.96, 5);
    expect(b.minY).toBeCloseTo(0.04, 5);
    expect(b.maxY).toBeCloseTo(newRect.minY - GY, 5);
    expect(polygonArea(piece)).toBeCloseTo(0.92 * (newRect.minY - GY - 0.04), 4);
    expect(isPointStrictlyInsidePolygonPx(
      piece.map(pt => ({ x: pt.x * PAGE_W, y: pt.y * PAGE_H })),
      { x: 0.5 * PAGE_W, y: 0.5 * PAGE_H },
    )).toBe(false);
  });

  it('斜切梯形避让保持斜边', () => {
    const trapezoid = [
      { x: 0.10, y: 0.10 },
      { x: 0.90, y: 0.10 },
      { x: 0.75, y: 0.90 },
      { x: 0.25, y: 0.90 },
    ];
    const newRect = { minX: 0.02, maxX: 0.30, minY: 0.02, maxY: 0.50 };
    const pieces = carvePanelsForNewRect(
      [{ id: 'trap', points: trapezoid }],
      newRect,
      { gutterX: GUTTER, gutterY: GUTTER, pageW: PAGE_W, pageH: PAGE_H },
    ).get('trap')!;
    expect(pieces).toHaveLength(1);
    const merged = pieces.flat();
    expect(merged.some(pt => Math.abs(pt.x - 0.90) < 1e-5 && Math.abs(pt.y - 0.10) < 1e-5)).toBe(true);
    expect(isUsablePolygonPx(merged.map(pt => ({ x: pt.x * PAGE_W, y: pt.y * PAGE_H })))).toBe(true);
    expect(merged.some(pt => Math.abs(pt.x - 0.75) < 1e-5 && Math.abs(pt.y - 0.90) < 1e-5)).toBe(true);
    for (const piece of pieces) {
      expect(piece.length).toBeGreaterThanOrEqual(4);
      expect(polygonArea(piece)).toBeGreaterThan(0.0025);
    }
  });

  it('非对称全局格间距 gutterX=12 / gutterY=24 精确生效', () => {
    const p = rectToPolygon(0.04, 0.04, 0.50, 0.50);
    const horizontalNew = { minX: 0.40, maxX: 0.70, minY: 0.04, maxY: 0.54 };
    const gx = 12 / PAGE_W;
    const gy = 24 / PAGE_H;
    const carvedH = carvePanelsForNewRect(
      [{ id: 'p', points: p }],
      horizontalNew,
      { gutterX: 12, gutterY: 24, pageW: PAGE_W, pageH: PAGE_H },
    ).get('p')!;
    expect(carvedH).toHaveLength(1);
    const hb = boundsOf(carvedH[0]);
    expect(hb.maxX).toBeCloseTo(horizontalNew.minX - gx, 5);
    expect((horizontalNew.minX - hb.maxX) * PAGE_W).toBeCloseTo(12, 3);

    const verticalNew = { minX: 0.04, maxX: 0.54, minY: 0.45, maxY: 0.70 };
    const carvedV = carvePanelsForNewRect(
      [{ id: 'p', points: p }],
      verticalNew,
      { gutterX: 12, gutterY: 24, pageW: PAGE_W, pageH: PAGE_H },
    ).get('p')!;
    expect(carvedV).toHaveLength(1);
    const vb = boundsOf(carvedV[0]);
    expect(vb.maxY).toBeCloseTo(verticalNew.minY - gy, 5);
    expect((verticalNew.minY - vb.maxY) * PAGE_H).toBeCloseTo(24, 3);
  });

  it('仅贴着格间距边界相切时不误裁旧格', () => {
    const p = rectToPolygon(0.04, 0.04, 0.30, 0.50);
    const touchingNew = { minX: 0.34 + GX, maxX: 0.70, minY: 0.04, maxY: 0.54 };
    const carved = carvePanelsForNewRect(
      [{ id: 'p', points: p }],
      touchingNew,
      { gutterX: GUTTER, gutterY: GUTTER, pageW: PAGE_W, pageH: PAGE_H },
    );
    expect(carved.size).toBe(0);
    const same = subtractRectFromNormalizedPolygon(p, {
      minX: 0.34,
      maxX: 0.70,
      minY: 0.02,
      maxY: 0.56,
    });
    expect(same).toHaveLength(1);
    expect(same[0]).toEqual(p);
  });

  it('inset / locked 对应 skip 标记一律跳过不避让', () => {
    const p = rectToPolygon(0.04, 0.04, 0.40, 0.40);
    const newRect = { minX: 0.10, maxX: 0.30, minY: 0.10, maxY: 0.30 };
    const carved = carvePanelsForNewRect(
      [
        { id: 'inset', points: p, skip: true },
        { id: 'locked', points: p, skip: true },
        { id: 'normal', points: p },
      ],
      newRect,
      { gutterX: GUTTER, gutterY: GUTTER, pageW: PAGE_W, pageH: PAGE_H },
    );
    expect(carved.has('inset')).toBe(false);
    expect(carved.has('locked')).toBe(false);
    expect(carved.has('normal')).toBe(true);
  });

  it('旋转格发生真实重叠时按视觉轮廓避让，无重叠时保持不动', () => {
    const rotatedPanel = {
      id: 'rot',
      points: rectToPolygon(0.30, 0.30, 0.30, 0.30),
      rotation: 45,
    };
    const hit = carvePanelsForNewRect(
      [rotatedPanel],
      { minX: 0.45, maxX: 0.75, minY: 0.45, maxY: 0.75 },
      { gutterX: GUTTER, gutterY: GUTTER, pageW: PAGE_W, pageH: PAGE_H },
    );
    expect(hit.has('rot')).toBe(true);
    expect(hit.get('rot')!.length).toBeGreaterThanOrEqual(1);
    const miss = carvePanelsForNewRect(
      [rotatedPanel],
      { minX: 0.78, maxX: 0.92, minY: 0.78, maxY: 0.92 },
      { gutterX: GUTTER, gutterY: GUTTER, pageW: PAGE_W, pageH: PAGE_H },
    );
    expect(miss.has('rot')).toBe(false);
  });

  it('carvePanelsForActivePolygon 对斜切梯形按全局方向格缝精确变形兄弟格', () => {
    const PAGE = 1000;
    const GUTTER_X = 20;
    const GUTTER_Y = 30;
    const gx = GUTTER_X / PAGE;
    const gy = GUTTER_Y / PAGE;
    const trapezoid: ComicPoint[] = [
      { x: 0.30, y: 0.20 },
      { x: 0.70, y: 0.20 },
      { x: 0.78, y: 0.80 },
      { x: 0.22, y: 0.80 },
    ];
    const rightSibling = rectToPolygon(0.70, 0.25, 0.25, 0.50);
    const carved = carvePanelsForActivePolygon(
      [{ id: 'right', points: rightSibling }],
      trapezoid,
      { gutterX: GUTTER_X, gutterY: GUTTER_Y, pageW: PAGE, pageH: PAGE },
    );
    const pieces = carved.get('right');
    expect(pieces).toBeDefined();
    expect(pieces).toHaveLength(1);
    const piece = pieces![0];
    expect(piece.length).toBeGreaterThanOrEqual(4);
    expect(isUsablePolygonPx(piece.map(pt => ({ x: pt.x * PAGE, y: pt.y * PAGE })))).toBe(true);

    // 原梯形右斜边 (0.7,0.2)->(0.78,0.8) 的外法线与方向格距
    const edgeDx = 0.78 - 0.70;
    const edgeDy = 0.80 - 0.20;
    const edgeLen = Math.hypot(edgeDx, edgeDy);
    const nx = edgeDy / edgeLen;
    const ny = -edgeDx / edgeLen;
    const expectedDist = Math.hypot(nx * gx, ny * gy);
    const signedDist = (pt: ComicPoint) => (pt.x - 0.70) * nx + (pt.y - 0.20) * ny;
    const dists = piece.map(signedDist);
    expect(Math.min(...dists)).toBeCloseTo(expectedDist, 3);
    expect(Math.min(...dists)).toBeGreaterThan(expectedDist - 1e-4);

  });

  it('carvePanelsForActivePolygon 对 L 形画格按 gutterX 收缩重叠兄弟格且不误裁凹槽空白', () => {
    const lShape: ComicPoint[] = [
      { x: 0.5, y: 0.1 },
      { x: 0.9, y: 0.1 },
      { x: 0.9, y: 0.9 },
      { x: 0.1, y: 0.9 },
      { x: 0.1, y: 0.5 },
      { x: 0.5, y: 0.5 },
    ];
    const rightSibling = rectToPolygon(0.85, 0.15, 0.13, 0.70);
    const notchSibling = rectToPolygon(0.15, 0.15, 0.20, 0.20);
    const carved = carvePanelsForActivePolygon(
      [
        { id: 'right', points: rightSibling },
        { id: 'notch', points: notchSibling },
      ],
      lShape,
      { gutterX: GUTTER, gutterY: GUTTER, pageW: PAGE_W, pageH: PAGE_H },
    );
    expect(carved.has('notch')).toBe(false);
    const rightPieces = carved.get('right');
    expect(rightPieces).toHaveLength(1);
    const rightPiece = rightPieces![0];
    expect(rightPiece).toHaveLength(4);
    expect(isAxisAlignedRectangle(rightPiece)).toBe(true);
    const rb = boundsOf(rightPiece);
    expect(rb.minX).toBeCloseTo(0.9 + GX, 5);
    expect((rb.minX - 0.9) * PAGE_W).toBeCloseTo(GUTTER, 3);
    expect(rb.maxX).toBeCloseTo(0.98, 5);
    expect(rb.minY).toBeCloseTo(0.15, 5);
    expect(rb.maxY).toBeCloseTo(0.85, 5);
  });

  it('subtractPolygonFromNormalizedPolygon 支持贴边相切不误裁与内洞单边整退留最大块', () => {
    const subject = rectToPolygon(0.1, 0.1, 0.8, 0.8);
    const touching = rectToPolygon(0.9, 0.1, 0.2, 0.8);
    const untouched = subtractPolygonFromNormalizedPolygon(subject, touching);
    expect(untouched).toHaveLength(1);
    expect(untouched[0]).toEqual(subject);

    const hole = [
      { x: 0.35, y: 0.35 },
      { x: 0.55, y: 0.35 },
      { x: 0.55, y: 0.55 },
      { x: 0.35, y: 0.55 },
    ];
    const holePieces = subtractPolygonFromNormalizedPolygon(subject, hole, {
      pageW: PAGE_W,
      pageH: PAGE_H,
    });
    expect(holePieces).toHaveLength(1);
    const piece = holePieces[0];
    expect(piece).toHaveLength(4);
    expect(isAxisAlignedRectangle(piece)).toBe(true);
    expect(isUsablePolygonPx(piece.map(pt => ({ x: pt.x * PAGE_W, y: pt.y * PAGE_H })))).toBe(true);
    // 左右大块中面积最大的单块（0.35 × 0.8）整边退让保留
    expect(polygonArea(piece)).toBeCloseTo(0.28, 4);
    const b = boundsOf(piece);
    expect(b.minX).toBeCloseTo(0.55, 5);
    expect(b.maxX).toBeCloseTo(0.9, 5);
    expect(b.minY).toBeCloseTo(0.1, 5);
    expect(b.maxY).toBeCloseTo(0.9, 5);
  });
});

describe('严格有限线段切格引擎与跨格连续切', () => {
  const PW = 1000;
  const PH = 1000;
  const GUTTER = 14;
  const square = rectToPolygon(0.1, 0.1, 0.8, 0.8);

  const halfGutterViolation = (piece: ComicPoint[], start: ComicPoint, end: ComicPoint): number => {
    const ax = start.x * PW;
    const ay = start.y * PH;
    const dx = (end.x - start.x) * PW;
    const dy = (end.y - start.y) * PH;
    const len = Math.hypot(dx, dy);
    const nx = -dy / len;
    const ny = dx / len;
    const dists = piece.map(pt => (pt.x * PW - ax) * nx + (pt.y * PH - ay) * ny);
    const half = GUTTER / 2;
    const onPosSide = Math.min(...dists) >= half - 0.35;
    const onNegSide = Math.max(...dists) <= -half + 0.35;
    if (!onPosSide && !onNegSide) return Infinity;
    return 0;
  };

  it('严格贯穿才允许切开：格内短线 / 仅碰一侧 / 同边贴边 / 仅擦一角 / 端点距边 3px 均返回 null', () => {
    // 完整对角贯穿（顶点到顶点）
    const diagonal = evaluateSegmentCutOnPolygon(
      square, { x: 0.1, y: 0.1 }, { x: 0.9, y: 0.9 }, GUTTER, PW, PH,
    );
    expect(diagonal).not.toBeNull();
    expect(diagonal!.pieces).toHaveLength(2);
    expect(diagonal!.entry.x).toBeCloseTo(0.1, 4);
    expect(diagonal!.entry.y).toBeCloseTo(0.1, 4);
    expect(diagonal!.exit.x).toBeCloseTo(0.9, 4);
    expect(diagonal!.exit.y).toBeCloseTo(0.9, 4);
    for (const piece of diagonal!.pieces) {
      expect(isUsablePolygonPx(piece.map(pt => ({ x: pt.x * PW, y: pt.y * PH })))).toBe(true);
      expect(halfGutterViolation(piece, { x: 0.1, y: 0.1 }, { x: 0.9, y: 0.9 })).toBe(0);
    }

    // 对边横切 + 邻边切角
    const horizontal = evaluateSegmentCutOnPolygon(square, { x: 0.05, y: 0.5 }, { x: 0.95, y: 0.5 }, GUTTER, PW, PH);
    expect(horizontal).not.toBeNull();
    expect(horizontal!.pieces).toHaveLength(2);
    const cornerCut = evaluateSegmentCutOnPolygon(square, { x: 0.5, y: 0.1 }, { x: 0.9, y: 0.5 }, GUTTER, PW, PH);
    expect(cornerCut).not.toBeNull();
    expect(cornerCut!.pieces).toHaveLength(2);
    for (const piece of cornerCut!.pieces) {
      expect(isUsablePolygonPx(piece.map(pt => ({ x: pt.x * PW, y: pt.y * PH })))).toBe(true);
    }

    // 近角斜切仍可按全局格缝修边
    const nearCorner = evaluateSegmentCutOnPolygon(
      square, { x: 0.1, y: 0.105 }, { x: 0.9, y: 0.895 }, GUTTER, PW, PH,
    );
    expect(nearCorner).not.toBeNull();
    expect(nearCorner!.pieces).toHaveLength(2);
    for (const piece of nearCorner!.pieces) {
      expect(halfGutterViolation(piece, { x: 0.1, y: 0.105 }, { x: 0.9, y: 0.895 })).toBe(0);
    }

    // 格内短线
    expect(evaluateSegmentCutOnPolygon(square, { x: 0.3, y: 0.3 }, { x: 0.5, y: 0.5 }, GUTTER, PW, PH)).toBeNull();
    // 仅从一侧边进入并停在格内
    expect(evaluateSegmentCutOnPolygon(square, { x: 0.1, y: 0.5 }, { x: 0.5, y: 0.5 }, GUTTER, PW, PH)).toBeNull();
    // 沿同一条外边贴边滑行
    expect(evaluateSegmentCutOnPolygon(square, { x: 0.1, y: 0.2 }, { x: 0.1, y: 0.8 }, GUTTER, PW, PH)).toBeNull();
    // 仅擦过一个角点
    expect(evaluateSegmentCutOnPolygon(square, { x: 0.05, y: 0.15 }, { x: 0.15, y: 0.05 }, GUTTER, PW, PH)).toBeNull();
    // 端点停在格内距边仅 3px（不得被暴力吸附到边上）
    expect(evaluateSegmentCutOnPolygon(square, { x: 0.103, y: 0.5 }, { x: 0.9, y: 0.5 }, GUTTER, PW, PH)).toBeNull();
    // 线段太短 < 4px
    expect(evaluateSegmentCutOnPolygon(square, { x: 0.5, y: 0.5 }, { x: 0.503, y: 0.5 }, GUTTER, PW, PH)).toBeNull();
  });

  it('视频 2 场景：右侧窄格里的短斜线不会产生剑气切到远处画格', () => {
    const panels = [
      { id: 'right', points: rectToPolygon(0.72, 0.08, 0.24, 0.84) },
      { id: 'leftTop', points: rectToPolygon(0.04, 0.06, 0.26, 0.34) },
      { id: 'leftBottom', points: rectToPolygon(0.04, 0.60, 0.26, 0.34) },
      { id: 'centerBottom', points: rectToPolygon(0.40, 0.78, 0.24, 0.16) },
    ];
    const start = { x: 0.76, y: 0.30 };
    const end = { x: 0.82, y: 0.42 };
    expect(evaluateSegmentSliceAcrossPanels({
      panels, start, end, gutterPx: GUTTER, pageW: PW, pageH: PH,
    })).toEqual([]);
    for (const panel of panels) {
      // 即使把这条线的无限延长线指向其他画格，有限线段引擎也绝不切开对方
      expect(sliceAnyPolygonByLine(panel.points, start, end, GUTTER, PW, PH)).toBeNull();
    }
  });

  it('一条完整长线连续穿过 3 个画格 → 3 格全部命中，未触及第 4 格不动', () => {
    const panels = [
      { id: 'g1', points: rectToPolygon(0.05, 0.15, 0.25, 0.50) },
      { id: 'g2', points: rectToPolygon(0.35, 0.15, 0.25, 0.50) },
      { id: 'g3', points: rectToPolygon(0.65, 0.15, 0.30, 0.50) },
      { id: 'far', points: rectToPolygon(0.35, 0.72, 0.25, 0.22) },
    ];
    const hits = evaluateSegmentSliceAcrossPanels({
      panels,
      start: { x: 0.02, y: 0.40 },
      end: { x: 0.98, y: 0.40 },
      gutterPx: GUTTER,
      pageW: PW,
      pageH: PH,
    });
    expect(hits.map(hit => hit.panelId).sort()).toEqual(['g1', 'g2', 'g3']);
    for (const hit of hits) {
      expect(hit.pieces).toHaveLength(2);
      for (const piece of hit.pieces) {
        expect(isUsablePolygonPx(piece.map(pt => ({ x: pt.x * PW, y: pt.y * PH })))).toBe(true);
      }
    }
  });

  it('线穿通格 1 后停在格 2 内部未穿出 → 只切格 1，格 2 保持完好', () => {
    const panels = [
      { id: 'g1', points: rectToPolygon(0.05, 0.10, 0.25, 0.80) },
      { id: 'g2', points: rectToPolygon(0.35, 0.10, 0.25, 0.80) },
    ];
    const hits = evaluateSegmentSliceAcrossPanels({
      panels,
      start: { x: 0.02, y: 0.50 },
      end: { x: 0.45, y: 0.50 },
      gutterPx: GUTTER,
      pageW: PW,
      pageH: PH,
    });
    expect(hits.map(hit => hit.panelId)).toEqual(['g1']);
    // 终点停在 g2 内部 100px 处：绝不能把 g2 吸附到左边界再切
    expect(evaluateSegmentCutOnPolygon(
      panels[1].points, { x: 0.02, y: 0.50 }, { x: 0.45, y: 0.50 }, GUTTER, PW, PH,
    )).toBeNull();
  });

  it('历史遗留凹 L 形对角线完整贯穿仍能产出全部合法凸块', () => {
    const concaveL = [
      { x: 0.5, y: 0.1 },
      { x: 0.9, y: 0.1 },
      { x: 0.9, y: 0.9 },
      { x: 0.1, y: 0.9 },
      { x: 0.1, y: 0.5 },
      { x: 0.5, y: 0.5 },
    ];
    const cut = evaluateSegmentCutOnPolygon(
      concaveL, { x: 0.9, y: 0.1 }, { x: 0.1, y: 0.9 }, GUTTER, PW, PH,
    );
    expect(cut).not.toBeNull();
    expect(cut!.pieces.length).toBeGreaterThanOrEqual(2);
    for (const piece of cut!.pieces) {
      expect(isUsablePolygonPx(piece.map(pt => ({ x: pt.x * PW, y: pt.y * PH })))).toBe(true);
    }
  });

  it('切格吸附阈值按鼠标/触摸区分并在低缩放封顶', () => {
    expect(getCutSnapThreshold('mouse', 1)).toBeCloseTo(14, 4);
    expect(getCutSnapThreshold('touch', 1)).toBeCloseTo(22, 4);
    expect(getCutSnapThreshold('mouse', 0.25)).toBeCloseTo(24, 4);
    expect(getCutSnapThreshold('touch', 0.25)).toBeCloseTo(32, 4);
    expect(getCutSnapThreshold('mouse', 2)).toBeCloseTo(7, 4);
  });
});

describe('comicCustomTemplates library persistence, import/export, merge, and remote sync', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  const panelFixture = (overrides: Partial<ComicCustomTemplatePanel> = {}): ComicCustomTemplatePanel => ({
    name: '第 1 格',
    points: rectToPolygon(0.04, 0.04, 0.92, 0.44),
    rotation: 0,
    zIndex: 1,
    borderWidth: 3,
    bleed: true,
    inset: true,
    borderless: true,
    speedlines: true,
    fillColor: '#fde68a',
    meta: { source: 'fixture' },
    ...overrides,
  });

  const templateAt = (id: string, label: string, updatedAt: number) => ({
    id,
    label,
    createdAt: 1,
    updatedAt,
    panels: [panelFixture()],
  });

  it('preserves panel flags, renames, overwrites current-page panels, and duplicates without duplicate labels', () => {
    const saved = saveCustomComicTemplate('原始模板', [panelFixture()]);
    expect(saved).toHaveLength(1);
    expect(saved[0].panels[0]).toMatchObject({
      bleed: true,
      inset: true,
      borderless: true,
      speedlines: true,
      fillColor: '#fde68a',
      meta: { source: 'fixture' },
    });

    const instantiated = instantiateCustomTemplatePanels(saved[0]);
    expect(instantiated[0]).toMatchObject({
      bleed: true,
      inset: true,
      borderless: true,
      borderWidth: 0,
      speedlines: true,
      fillColor: '#fde68a',
      backgroundColor: '#fde68a',
    });

    const templateId = saved[0].id;
    const renamed = updateCustomComicTemplate(templateId, { label: '重命名模板' });
    expect(renamed[0].label).toBe('重命名模板');
    expect(loadCustomComicTemplates()[0].label).toBe('重命名模板');

    const overwritten = overwriteCustomComicTemplatePanels(templateId, [
      panelFixture({ name: '上格', points: rectToPolygon(0.04, 0.04, 0.92, 0.42) }),
      panelFixture({ name: '下格', points: rectToPolygon(0.04, 0.54, 0.92, 0.42), fillColor: '#bae6fd' }),
    ]);
    expect(overwritten[0].label).toBe('重命名模板');
    expect(overwritten[0].panels).toHaveLength(2);
    expect(overwritten[0].panels[1]).toMatchObject({ name: '下格', fillColor: '#bae6fd' });

    const duplicateOnce = duplicateComicTemplateToCustom('重命名模板', overwritten[0].panels);
    expect(duplicateOnce).toHaveLength(2);
    expect(duplicateOnce[0].label).toBe('重命名模板 副本');
    const duplicateTwice = duplicateComicTemplateToCustom('重命名模板', overwritten[0].panels);
    expect(duplicateTwice).toHaveLength(3);
    expect(duplicateTwice[0].label).toBe('重命名模板 副本 2');
    expect(new Set(duplicateTwice.map(tpl => tpl.label)).size).toBe(3);
  });

  it('toggles pin/hide, restores all hidden templates, and removes deleted custom template IDs from prefs', () => {
    const saved = saveCustomComicTemplate('偏好模板', [panelFixture()]);
    const templateId = saved[0].id;

    let prefs = togglePinComicTemplate(templateId);
    expect(prefs.pinnedIds).toEqual([templateId]);
    prefs = togglePinComicTemplate('classic-4-121');
    expect(prefs.pinnedIds).toEqual([templateId, 'classic-4-121']);
    prefs = togglePinComicTemplate(templateId);
    expect(prefs.pinnedIds).toEqual(['classic-4-121']);

    prefs = toggleHideComicTemplate(templateId);
    expect(prefs.hiddenIds).toEqual([templateId]);
    prefs = toggleHideComicTemplate('hero-right');
    expect(prefs.hiddenIds).toEqual([templateId, 'hero-right']);
    const restored = restoreAllHiddenComicTemplates();
    expect(restored.hiddenIds).toEqual([]);
    expect(loadComicTemplateLibraryPrefs().hiddenIds).toEqual([]);

    togglePinComicTemplate(templateId);
    toggleHideComicTemplate(templateId);
    toggleHideComicTemplate('hero-right');
    const afterDelete = deleteCustomComicTemplate(templateId);
    expect(afterDelete).toHaveLength(0);
    expect(loadCustomComicTemplates()).toHaveLength(0);
    const cleaned = loadComicTemplateLibraryPrefs();
    expect(cleaned.pinnedIds).not.toContain(templateId);
    expect(cleaned.hiddenIds).toEqual(['hero-right']);
  });

  it('exports/imports JSON bundles, reassigns conflicting IDs, and rejects invalid payloads with clear errors', () => {
    const buildBundle = (id: string, label: string, includePrefs = true) => JSON.stringify({
      version: 1,
      exportedAt: 1700000000000,
      customTemplates: [{
        id,
        label,
        createdAt: 1700000000000,
        panels: [panelFixture()],
      }],
      ...(includePrefs ? {
        prefs: { pinnedIds: [id], hiddenIds: [id], updatedAt: 1700000000000 },
      } : {}),
    });

    const first = importComicTemplatesBundle(buildBundle('seed-id', '导入一'));
    expect(first.importedCount).toBe(1);
    expect(first.templates).toHaveLength(1);
    expect(first.templates[0]).toMatchObject({ id: 'seed-id', label: '导入一' });
    expect(first.prefs.pinnedIds).toEqual(['seed-id']);
    expect(first.prefs.hiddenIds).toEqual(['seed-id']);

    toggleHideComicTemplate('hero-right');
    const second = importComicTemplatesBundle(buildBundle('seed-id', '导入二'));
    expect(second.importedCount).toBe(1);
    expect(second.templates).toHaveLength(2);
    const importedSecond = second.templates.find(tpl => tpl.label === '导入二');
    expect(importedSecond).toBeTruthy();
    expect(importedSecond!.id).not.toBe('seed-id');
    expect(new Set(second.templates.map(tpl => tpl.id)).size).toBe(2);
    expect(new Set(second.prefs.pinnedIds).size).toBe(2);
    expect(second.prefs.pinnedIds).toContain('seed-id');
    expect(second.prefs.pinnedIds).toContain(importedSecond!.id);
    expect(new Set(second.prefs.hiddenIds).size).toBe(second.prefs.hiddenIds.length);
    expect(second.prefs.hiddenIds).toEqual(expect.arrayContaining([
      'seed-id',
      'hero-right',
      importedSecond!.id,
    ]));

    const exported = JSON.parse(exportComicTemplatesBundle()) as {
      version: number;
      exportedAt: number;
      customTemplates: Array<{ id: string; label: string }>;
      prefs: { pinnedIds: string[] };
    };
    expect(exported.version).toBe(1);
    expect(exported.exportedAt).toBeGreaterThan(0);
    expect(exported.customTemplates.map(tpl => tpl.label)).toEqual(expect.arrayContaining(['导入一', '导入二']));
    expect(exported.prefs).toEqual(loadComicTemplateLibraryPrefs());
    // 导出后再导入到空库应完整还原
    localStorage.clear();
    const reimported = importComicTemplatesBundle(JSON.stringify(exported));
    expect(reimported.importedCount).toBe(2);
    expect(reimported.templates).toHaveLength(2);
    expect(reimported.prefs.hiddenIds).toEqual(expect.arrayContaining([
      'seed-id',
      'hero-right',
      importedSecond!.id,
    ]));

    expect(() => importComicTemplatesBundle('not json')).toThrow('导入失败：JSON 格式无效');
    expect(() => importComicTemplatesBundle(JSON.stringify({ version: 2, exportedAt: 1, customTemplates: [] }))).toThrow(/版本 1/);
    expect(() => importComicTemplatesBundle(JSON.stringify({
      version: 1,
      exportedAt: 1,
      customTemplates: [{
        id: 'bad-points',
        label: '坏模板',
        panels: [{ name: '第 1 格', points: [{ x: 0, y: 0 }, { x: 1.2, y: 0 }, { x: 0, y: 1 }] }],
      }],
    }))).toThrow(/坐标越界/);
    expect(() => importComicTemplatesBundle(JSON.stringify({
      version: 1,
      exportedAt: 1,
      customTemplates: [],
      prefs: { pinnedIds: 'bad', hiddenIds: [], updatedAt: 1 },
    }))).toThrow(/pinnedIds/);
  });

  it('merges local and remote template libraries with newest-wins templates and preference timestamps', () => {
    const local: ComicTemplateLibraryData = {
      updatedAt: 100,
      customTemplates: [templateAt('shared', '本地旧版', 100), templateAt('local-only', '仅本地', 150)],
      prefs: { pinnedIds: ['local-only'], hiddenIds: [], updatedAt: 100 },
    };
    const remote: ComicTemplateLibraryData = {
      updatedAt: 200,
      customTemplates: [templateAt('shared', '远端新版', 200), templateAt('remote-only', '仅远端', 180)],
      prefs: { pinnedIds: ['remote-only'], hiddenIds: ['shared'], updatedAt: 200 },
    };

    const merged = mergeComicTemplateLibraries(local, remote);
    expect(merged.updatedAt).toBe(200);
    expect(merged.prefs).toEqual(remote.prefs);
    expect(merged.customTemplates.map(tpl => tpl.id)).toEqual(['shared', 'local-only', 'remote-only']);
    expect(merged.customTemplates.find(tpl => tpl.id === 'shared')?.label).toBe('远端新版');

    const localNewer: ComicTemplateLibraryData = {
      updatedAt: 300,
      customTemplates: [templateAt('shared', '本地更新版', 300), templateAt('local-only', '仅本地', 150)],
      prefs: { pinnedIds: ['local-only'], hiddenIds: [], updatedAt: 300 },
    };
    const mergedNewer = mergeComicTemplateLibraries(localNewer, remote);
    expect(mergedNewer.updatedAt).toBe(300);
    expect(mergedNewer.customTemplates.find(tpl => tpl.id === 'shared')?.label).toBe('本地更新版');
    expect(mergedNewer.prefs).toEqual(localNewer.prefs);
  });

  it('degrades silently on 401, network failures, and successful sync merges into local storage', async () => {
    const originalFetch = globalThis.fetch;
    try {
      globalThis.fetch = vi.fn(async () => ({ ok: false, status: 401 })) as unknown as typeof fetch;
      expect(await pushComicTemplateLibraryToServer([], loadComicTemplateLibraryPrefs())).toBe(false);
      expect(await syncComicTemplateLibraryFromServer()).toBeNull();

      globalThis.fetch = vi.fn(async () => { throw new Error('offline'); }) as unknown as typeof fetch;
      expect(await pushComicTemplateLibraryToServer([], loadComicTemplateLibraryPrefs())).toBe(false);
      expect(await syncComicTemplateLibraryFromServer()).toBeNull();

      const remoteTemplates = [
        templateAt('remote-sync', '远端同步模板', 500),
        { id: 'remote-dirty', label: '脏模板', createdAt: 1, updatedAt: 1, panels: [] },
      ];
      globalThis.fetch = vi.fn(async () => ({
        ok: true,
        json: async () => ({
          library: {
            version: 1,
            updatedAt: 500,
            customTemplates: remoteTemplates,
            prefs: { pinnedIds: ['remote-sync'], hiddenIds: ['hero-right'], updatedAt: 500 },
          },
        }),
      })) as unknown as typeof fetch;
      const snapshot = await syncComicTemplateLibraryFromServer();
      expect(snapshot?.customTemplates.map(tpl => tpl.id)).toEqual(['remote-sync']);
      expect(loadCustomComicTemplates().map(tpl => tpl.label)).toEqual(['远端同步模板']);
      expect(loadComicTemplateLibraryPrefs()).toMatchObject({
        pinnedIds: ['remote-sync'],
        hiddenIds: ['hero-right'],
        updatedAt: 500,
      });
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('uploads the local library on first sync when the remote library is missing', async () => {
    const originalFetch = globalThis.fetch;
    try {
      const saved = saveCustomComicTemplate('首次迁移模板', [panelFixture()]);
      togglePinComicTemplate(saved[0].id);
      toggleHideComicTemplate('hero-right');
      const puts: Array<{
        customTemplates: Array<{ label: string }>;
        prefs: { pinnedIds: string[]; hiddenIds: string[] };
      }> = [];
      globalThis.fetch = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method === 'PUT') {
          puts.push(JSON.parse(String(init.body)));
          return { ok: true };
        }
        return { ok: true, json: async () => ({ library: null }) };
      }) as unknown as typeof fetch;

      expect(await syncComicTemplateLibraryFromServer()).toBeNull();
      expect(puts).toHaveLength(1);
      expect(puts[0].customTemplates[0].label).toBe('首次迁移模板');
      expect(puts[0].prefs.pinnedIds).toEqual([saved[0].id]);
      expect(puts[0].prefs.hiddenIds).toEqual(['hero-right']);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('serializes rapid pushes and sends only the latest pending snapshot after the in-flight PUT', async () => {
    const originalFetch = globalThis.fetch;
    try {
      const puts: Array<{ customTemplates: Array<{ label: string }> }> = [];
      const resolvers: Array<(value: { ok: boolean }) => void> = [];
      globalThis.fetch = vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method === 'PUT') {
          puts.push(JSON.parse(String(init.body)));
          const { promise, resolve } = Promise.withResolvers<{ ok: boolean }>();
          resolvers.push(resolve);
          return promise;
        }
        return Promise.resolve({ ok: true });
      }) as unknown as typeof fetch;
      const makePrefs = (ids: string[]) => ({ pinnedIds: ids, hiddenIds: [], updatedAt: 1 });

      const first = pushComicTemplateLibraryToServer([templateAt('a', '旧快照', 1)], makePrefs(['a']));
      await Promise.resolve();
      expect(puts).toHaveLength(1);
      expect(puts[0].customTemplates[0].label).toBe('旧快照');

      const second = pushComicTemplateLibraryToServer([templateAt('b', '中间快照', 2)], makePrefs(['b']));
      const third = pushComicTemplateLibraryToServer([templateAt('c', '最新快照', 3)], makePrefs(['c']));
      await Promise.resolve();
      expect(puts).toHaveLength(1);

      resolvers.shift()!({ ok: true });
      await Promise.resolve();
      await Promise.resolve();
      expect(puts).toHaveLength(2);
      expect(puts[1].customTemplates[0].label).toBe('最新快照');

      resolvers.shift()!({ ok: true });
      expect(await Promise.all([first, second, third])).toEqual([true, true, true]);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});

describe('comicBookshelfService 串行写队列版本推进与原图留底', () => {
  beforeEach(() => {
    localStorage.clear();
    clearComicBookshelfSnapshots();
  });

  it('advances captured stale expectedRevision across queued saves on the same book without 409', async () => {
    const originalFetch = globalThis.fetch;
    try {
      const page = createInitialComicDraft('classic-4-121');
      const baseBook = createComicBook('初始', [page], { id: 'queue-book' });
      const server = createMockBookshelfServer(baseBook, 1);
      globalThis.fetch = server.fetchMock;

      const first = comicBookshelfService.saveBook(
        { ...baseBook, title: '并发保存A', revision: 1 },
        { expectedRevision: 1 },
      );
      const second = comicBookshelfService.saveBook(
        { ...baseBook, title: '并发保存B', revision: 1 },
        { expectedRevision: 1 },
      );
      const third = comicBookshelfService.saveBook(
        { ...baseBook, title: '并发保存C', revision: 1 },
        { expectedRevision: () => 1 },
      );

      const results = await Promise.all([first, second, third]);
      expect(results.map(res => res.ok)).toEqual([true, true, true]);
      expect(results.map(res => res.conflict)).toEqual([undefined, undefined, undefined]);
      expect(results.map(res => res.book.revision)).toEqual([2, 3, 4]);
      expect(server.expectedSeen).toEqual([1, 2, 3]);
      expect(server.getRevision()).toBe(4);
      expect(results[2].book.title).toBe('并发保存C');
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('surfaces external 409 conflicts without swallowing them and keeps the queue usable afterward', async () => {
    const originalFetch = globalThis.fetch;
    try {
      const page = createInitialComicDraft('classic-4-121');
      const baseBook = createComicBook('其他标签页版本', [page], { id: 'conflict-book' });
      const server = createMockBookshelfServer(baseBook, 5);
      globalThis.fetch = server.fetchMock;

      const first = comicBookshelfService.saveBook(
        { ...baseBook, title: '本页旧版本A', revision: 1 },
        { expectedRevision: 1 },
      );
      const second = comicBookshelfService.saveBook(
        { ...baseBook, title: '本页旧版本B', revision: 1 },
        { expectedRevision: 1 },
      );
      const [firstResult, secondResult] = await Promise.all([first, second]);

      for (const res of [firstResult, secondResult]) {
        expect(res.ok).toBe(false);
        expect(res.syncedToServer).toBe(false);
        expect(res.conflict?.code).toBe('revision_conflict');
        expect(res.conflict?.currentRevision).toBe(5);
        expect(res.conflict?.latestBook?.title).toBe('其他标签页版本');
      }
      expect(server.expectedSeen).toEqual([1, 1]);

      const recovered = await comicBookshelfService.saveBook(
        { ...baseBook, title: '按最新版本恢复保存', revision: 5 },
        { expectedRevision: 5 },
      );
      expect(recovered.ok).toBe(true);
      expect(recovered.book.revision).toBe(6);
      expect(server.expectedSeen).toEqual([1, 1, 5]);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('preserves originalGeneratedPageImage independently across normalize, save, reload and local cache', async () => {
    const originalFetch = globalThis.fetch;
    try {
      const page = createInitialComicDraft('classic-4-121');
      const sharedImage = { url: '/api/assets/shared-page.png', historyId: 'hist-shared', width: 832, height: 1216 };
      const sharedNormalized = normalizeComicDraft({
        ...page,
        aiPage: {
          ...page.aiPage,
          generatedPageImage: sharedImage,
          originalGeneratedPageImage: sharedImage,
        },
      });
      expect(sharedNormalized.aiPage.generatedPageImage).toEqual(sharedImage);
      expect(sharedNormalized.aiPage.originalGeneratedPageImage).toEqual(sharedImage);
      expect(sharedNormalized.aiPage.generatedPageImage).not.toBe(sharedNormalized.aiPage.originalGeneratedPageImage);

      const generated = { url: '/api/assets/page-current.png', historyId: 'hist-current', width: 832, height: 1216 };
      const original = { url: '/api/assets/page-original.png', historyId: 'hist-original', width: 832, height: 1216 };
      const pageWithImages = {
        ...page,
        aiPage: {
          ...page.aiPage,
          generatedPageImage: generated,
          originalGeneratedPageImage: original,
        },
      };
      const book = createComicBook('原图留底', [pageWithImages], { id: 'orig-book' });
      let storedBook: ComicBook = { ...book, revision: 1 };
      globalThis.fetch = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method === 'PUT') {
          const body = JSON.parse(String(init.body)) as { book: ComicBook };
          storedBook = { ...body.book, revision: storedBook.revision + 1, updatedAt: Date.now() };
          return { ok: true, status: 200, json: async () => ({ book: storedBook }) };
        }
        return { ok: true, status: 200, json: async () => ({ books: [storedBook] }) };
      }) as unknown as typeof fetch;

      const saved = await comicBookshelfService.saveBook(book, { expectedRevision: 0 });
      expect(saved.ok).toBe(true);
      expect(storedBook.pages[0].aiPage?.generatedPageImage).toEqual(generated);
      expect(storedBook.pages[0].aiPage?.originalGeneratedPageImage).toEqual(original);
      expect(storedBook.pages[0].aiPage?.generatedPageImage).not.toBe(storedBook.pages[0].aiPage?.originalGeneratedPageImage);

      const loaded = await comicBookshelfService.loadBooks();
      const loadedBook = loaded.books.find(b => b.id === 'orig-book');
      expect(loadedBook?.pages[0].aiPage?.generatedPageImage).toEqual(generated);
      expect(loadedBook?.pages[0].aiPage?.originalGeneratedPageImage).toEqual(original);
      expect(loadedBook?.pages[0].aiPage?.generatedPageImage).not.toBe(loadedBook?.pages[0].aiPage?.originalGeneratedPageImage);

      const cached = readLocalBookshelfCache().find(b => b.id === 'orig-book');
      expect(cached?.pages[0].aiPage?.generatedPageImage).toEqual(generated);
      expect(cached?.pages[0].aiPage?.originalGeneratedPageImage).toEqual(original);
      expect(cached?.pages[0].aiPage?.generatedPageImage).not.toBe(cached?.pages[0].aiPage?.originalGeneratedPageImage);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});
