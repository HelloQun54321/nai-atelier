import { buildComicBreakoutRequest } from '../../services/comic/comicBreakout';
// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import {
  buildComicPageZoneRequest,
  mapPanelLocalAnchorToPage,
  planComicPageZones,
  resolveComicPageOperation,
} from '../../services/comic/comicPageEngine';
import { buildComicPanelInpaintRequest, planComicPanelInpaint } from '../../services/comic/comicInpaintEngine';
import {
  filterComicStyleReferences,
  resolveComicGenerationReferences,
} from '../../services/comic/comicReferences';
import { buildNaiGenerationPayload } from '../../services/naiPayload';
import { collectComicBookImageRefs, createComicBook } from '../../services/comic/comicBookshelf';
import { createInitialComicDraft, pointInPolygon, rectToPolygon } from '../../services/comic/comicGeometry';
import {
  resolveInfillMaskGeometryParams,
  resolveInfillTrimGeometryParams,
} from '../../services/comic/comicLayoutTemplateRenderer';
import {
  COMIC_BUBBLE_NO_PERSON_NEGATIVE_TAGS,
  COMIC_INFILL_BORDER_SUPPRESSION_NEGATIVE_TAGS,
  COMIC_EMPTY_BUBBLE_CAPTION,
  COMIC_EMPTY_BUBBLE_NEGATIVE_TAGS,
  COMIC_TEXT_BUBBLE_CAPTION,
} from '../../services/comic/comicPromptShared';
import {
  DEFAULT_NAI_RUNTIME,
  type NaiModelRuntimeCapability,
  type NaiRuntimeConfig,
} from '../../services/naiRuntime';
import type { ComicAnchor, ComicPageDraft, ComicPanel } from '../../services/comic/comicTypes';

const makePanel = (
  id: string,
  rect: { x: number; y: number; width: number; height: number },
  extra: Partial<ComicPanel> = {},
): ComicPanel => ({
  id,
  name: id,
  points: rectToPolygon(rect.x, rect.y, rect.width, rect.height),
  rotation: 0,
  zIndex: 1,
  borderColor: '#111827',
  borderWidth: 3,
  backgroundColor: '#ffffff',
  prompt: '',
  negativePrompt: '',
  anchors: [],
  useCoords: true,
  ...extra,
});

const makeAnchor = (
  overrides: Partial<ComicAnchor> & Pick<ComicAnchor, 'id' | 'kind' | 'label'>,
): ComicAnchor => ({
  prompt: '',
  negativePrompt: '',
  x: 0.5,
  y: 0.5,
  enabled: true,
  ...overrides,
});

const makeStackedPanels = (count: number): ComicPanel[] => {
  const margin = 0.04;
  const gap = 0.02;
  const usable = 1 - margin * 2;
  const height = (usable - gap * (count - 1)) / count;
  return Array.from({ length: count }, (_, index) => makePanel(
    `panel-${index + 1}`,
    { x: margin, y: margin + index * (height + gap), width: usable, height },
    { zIndex: index + 1 },
  ));
};

const makeDraftWithPanels = (panels: ComicPanel[]): ComicPageDraft => {
  const draft = createInitialComicDraft();
  draft.panels = panels;
  draft.aiPage.guidePanels = [];
  return draft;
};

const makeV5Runtime = (overrides: Partial<NaiModelRuntimeCapability> = {}): NaiRuntimeConfig => {
  const base = DEFAULT_NAI_RUNTIME.modelCapabilities['nai-diffusion-5-full']!;
  return {
    ...DEFAULT_NAI_RUNTIME,
    modelCapabilities: {
      ...DEFAULT_NAI_RUNTIME.modelCapabilities,
      'nai-diffusion-5-full': {
        ...base,
        supportsCharacterReferences: true,
        supportsCharacterReferenceInpainting: false,
        ...overrides,
      },
    },
  };
};

const makePreciseRefs = () => ({
  enabled: true,
  slots: (['character', 'style', 'costume', 'character_style', 'delta'] as const).map(type => ({
    assetId: 'ref-' + type, type, strength: 0.75, fidelity: 0.55,
  })),
});

describe('comicPageEngine 整页映射与通道决策', () => {
  it('mapPanelLocalAnchorToPage 映射普通格与旋转格坐标，并把越界点拉回斜切多边形', () => {
    const normal = makePanel('normal', { x: 0.1, y: 0.2, width: 0.4, height: 0.3 });
    const normalPoint = mapPanelLocalAnchorToPage(normal, { x: 0.5, y: 0.5 }, 832, 1216);
    expect(normalPoint.x).toBeCloseTo(0.3, 5);
    expect(normalPoint.y).toBeCloseTo(0.35, 5);

    const rotated = makePanel('rotated', { x: 0.2, y: 0.2, width: 0.4, height: 0.2 }, { rotation: 90 });
    const aspect = 832 / 1216;
    const rotatedPoint = mapPanelLocalAnchorToPage(rotated, { x: 0.25, y: 0.5 }, 832, 1216);
    expect(rotatedPoint.x).toBeCloseTo(0.4, 2);
    expect(rotatedPoint.y).toBeCloseTo(0.3 - 0.1 * aspect, 2);

    const triangle = makePanel('triangle', { x: 0, y: 0, width: 1, height: 1 }, {
      points: [{ x: 0.1, y: 0.1 }, { x: 0.9, y: 0.1 }, { x: 0.9, y: 0.9 }],
    });
    const clamped = mapPanelLocalAnchorToPage(triangle, { x: 0, y: 1 }, 832, 1216);
    expect(pointInPolygon(clamped, triangle.points)).toBe(true);
    expect(clamped.x).toBeGreaterThan(0.3);
    expect(clamped.y).toBeLessThan(0.7);
    expect(clamped.x).toBeGreaterThanOrEqual(0.02);
    expect(clamped.y).toBeLessThanOrEqual(0.98);
  });

  it('精准参考不会改变锁框与自由排版的生成通道', () => {
    const page = createInitialComicDraft();
    page.characterReferences = makePreciseRefs();
    expect(resolveComicPageOperation(page)).toMatchObject({ operation: 'inpaint', lockConfig: { enabled: true } });
    page.aiPage.layoutLockMode = 'txt2img';
    expect(resolveComicPageOperation(page)).toMatchObject({ operation: 'text-to-image', lockConfig: { enabled: false } });
  });
});

describe('comicPageEngine 整页分区规划与请求编译', () => {
  it('planComicPageZones 仅在超过 12 槽且有格缝时拆区', () => {
    const fivePanels = makeStackedPanels(5);
    const anchorCounts = [3, 3, 2, 2, 2];
    fivePanels.forEach((panel, index) => {
      panel.anchors = Array.from({ length: anchorCounts[index] }, (_, i) => makeAnchor({
        id: `${panel.id}-a${i}`,
        kind: 'character',
        label: `角色${index}-${i}`,
        x: 0.2 + (i % 3) * 0.3,
        y: 0.3 + Math.floor(i / 3) * 0.35,
      }));
    });
    const single = planComicPageZones(makeDraftWithPanels(fivePanels));
    expect(single.totalPanels).toBe(5);
    expect(single.totalActiveAnchors).toBe(12);
    expect(single.effectiveSplit).toBe('single');
    expect(single.autoSplitTriggered).toBe(false);
    expect(single.zones).toHaveLength(1);
    expect(single.zones[0].panelIds).toEqual(fivePanels.map(panel => panel.id));
    expect(single.zones[0].guardLevel).toBe('ok');

    for (const count of [6, 8]) {
      const draft = makeDraftWithPanels(makeStackedPanels(count));
      expect(planComicPageZones(draft).zones).toHaveLength(1);
      draft.panels.forEach(p => { p.points = p.points.map(({ x, y }) => ({ x: y, y: x })); });
      expect(planComicPageZones({ ...draft, width: 1216, height: 832 }).zones).toHaveLength(1);
    }

    const threePanels = makeStackedPanels(3);
    threePanels.forEach((panel, index) => {
      panel.anchors = Array.from({ length: 5 }, (_, i) => makeAnchor({
        id: `${panel.id}-b${i}`,
        kind: 'character',
        label: `角色${index}-${i}`,
        x: 0.1 + i * 0.18,
        y: 0.5,
      }));
    });
    const splitBySlots = planComicPageZones(makeDraftWithPanels(threePanels));
    expect(splitBySlots.totalActiveAnchors).toBe(15);
    expect(splitBySlots.effectiveSplit).toBe('dual-vertical');
    expect(splitBySlots.autoSplitTriggered).toBe(true);
    expect(splitBySlots.zones).toHaveLength(2);
  });

  it('仅在真实空隙中线拆分，不把相交不到 1.5% 的分镜切出细片', () => {
    const panels = Array.from({ length: 6 }, (_, i) => makePanel(String(i), {
      x: (i % 3) / 3, y: i < 3 ? 0 : 0.49, width: 1 / 3, height: 0.51,
    }));
    panels.forEach(p => {
      p.anchors = Array.from({ length: 3 }, (_, i) => makeAnchor({
        id: p.id + '-' + i, kind: 'character', label: '角色', prompt: 'hero', x: 0.2 + i * 0.3, y: 0.5,
      }));
    });
    const draft = makeDraftWithPanels(panels);
    expect(planComicPageZones(draft).effectiveSplit).toBe('single');
    for (const p of panels.slice(0, 3)) {
      p.points = p.points.map(pt => ({ x: pt.x, y: pt.y > 0 ? 0.478 : 0 }));
    }
    const plan = planComicPageZones(draft);
    expect(plan.effectiveSplit).toBe('dual-vertical');
    expect(plan.splitRatio).toBeCloseTo(0.484, 6);
    expect(plan.zones[0].panelIds).toEqual(['0', '1', '2']);
    expect(plan.zones[1].panelIds).toEqual(['3', '4', '5']);
  });

  it('planComicPageZones 为格内提示词补隐式场景点，并合并同格 no humans 防幽灵克隆', () => {
    const twoPanels = makeStackedPanels(2);
    twoPanels[0] = { ...twoPanels[0], prompt: 'rainy alley, neon signs' };
    const implicitDraft = makeDraftWithPanels(twoPanels);
    const implicitPlan = planComicPageZones(implicitDraft);
    expect(implicitPlan.totalActiveAnchors).toBe(1);
    const implicitRequest = buildComicPageZoneRequest(
      implicitDraft,
      implicitPlan.zones[0],
      implicitPlan.zones.length,
      { runtime: makeV5Runtime() },
    );
    const implicitSlot = implicitRequest.params.characters?.find(
      character => character.id === `panel-cue-${twoPanels[0].id}`,
    );
    expect(implicitSlot).toBeTruthy();
    expect(implicitSlot?.prompt).toContain('rainy alley, neon signs');

    const ghostPanel = makePanel('ghost-panel', { x: 0.04, y: 0.04, width: 0.92, height: 0.92 }, {
      anchors: [
        makeAnchor({ id: 'char-1', kind: 'character', label: '女主', prompt: '1girl, silver hair', x: 0.35, y: 0.5 }),
        makeAnchor({
          id: 'scene-1',
          kind: 'scene',
          label: '空教室',
          prompt: 'no humans, empty classroom, rain outside window',
          x: 0.7,
          y: 0.35,
        }),
      ],
    });
    const ghostDraft = makeDraftWithPanels([ghostPanel]);
    const ghostPlan = planComicPageZones(ghostDraft);
    expect(ghostPlan.totalActiveAnchors).toBe(1);
    expect(ghostPlan.zones[0].mergedGhostBgCount).toBe(1);
    const ghostRequest = buildComicPageZoneRequest(
      ghostDraft,
      ghostPlan.zones[0],
      ghostPlan.zones.length,
      { runtime: makeV5Runtime() },
    );
    expect(ghostRequest.params.characters).toHaveLength(1);
    expect(ghostRequest.params.characters?.[0].prompt).toContain('empty classroom');
    expect(ghostRequest.params.characters?.[0].prompt).not.toMatch(/\bno humans\b/i);
    expect(ghostRequest.warnings.some(warning => warning.includes('避免幽灵克隆'))).toBe(true);
  });

  it('buildComicPageZoneRequest 不注入逐格防裂词，clean-vector 跳过气泡锚点，ai-bubble 的 Text: 严格置尾', () => {
    const panel = makePanel('p1', { x: 0.04, y: 0.04, width: 0.92, height: 0.92 }, {
      prompt: 'rainy night alley',
      anchors: [
        makeAnchor({ id: 'char-1', kind: 'character', label: '女主', prompt: '1girl, silver hair', x: 0.3, y: 0.55 }),
        makeAnchor({
          id: 'bubble-1',
          kind: 'bubble',
          label: '台词',
          prompt: 'loud shout',
          bubbleText: 'HELLO',
          x: 0.7,
          y: 0.25,
        }),
      ],
    });

    const cleanDraft = makeDraftWithPanels([panel]);
    cleanDraft.dialogueMode = 'clean-vector';
    cleanDraft.globalBasePrompt = 'artist:test, anime coloring';
    cleanDraft.globalNegativePrompt = 'lowres, bad anatomy';
    const cleanPlan = planComicPageZones(cleanDraft);
    expect(cleanPlan.totalActiveAnchors).toBe(1);
    const cleanRequest = buildComicPageZoneRequest(
      cleanDraft,
      cleanPlan.zones[0],
      cleanPlan.zones.length,
      { runtime: makeV5Runtime() },
    );
    expect(cleanRequest.prompt).not.toContain('single panel, continuous scene');
    expect(cleanRequest.negative).not.toMatch(/(?:^|, )(?:comic|2koma|4koma|manga panels)(?:,|$)/i);
    expect(cleanRequest.params.characters?.map(character => character.id)).toEqual(['char-1']);

    const aiDraft = makeDraftWithPanels([{ ...panel, anchors: panel.anchors.map(anchor => ({ ...anchor })) }]);
    aiDraft.dialogueMode = 'ai-bubble';
    aiDraft.globalBasePrompt = 'artist:test, anime coloring';
    aiDraft.globalNegativePrompt = 'lowres, bad anatomy';
    const aiPlan = planComicPageZones(aiDraft);
    const aiRequest = buildComicPageZoneRequest(
      aiDraft,
      aiPlan.zones[0],
      aiPlan.zones.length,
      { runtime: makeV5Runtime() },
    );
    expect(aiRequest.prompt).not.toContain('single panel, continuous scene');
    expect(aiRequest.negative).not.toMatch(/(?:^|, )(?:comic|2koma|4koma|manga panels)(?:,|$)/i);
    const bubble = aiRequest.params.characters?.find(character => character.id === 'bubble-1');
    expect(bubble).toBeTruthy();
    expect(bubble?.prompt.endsWith('Text: HELLO')).toBe(true);
    expect(bubble?.prompt.match(/Text:/gi)).toHaveLength(1);
  });

  it('ai-bubble 的气泡定位槽（空泡与带词泡）均强制去人物/头像，且带词泡不误加去字负面', () => {
    const panel = makePanel('p-bubble', { x: 0.04, y: 0.04, width: 0.92, height: 0.92 }, {
      prompt: 'rooftop at dusk',
      anchors: [
        makeAnchor({ id: 'char-1', kind: 'character', label: '女主', prompt: '1girl, silver hair', x: 0.3, y: 0.6 }),
        makeAnchor({
          id: 'b-empty',
          kind: 'bubble',
          label: '空泡',
          negativePrompt: 'lowres, manga',
          x: 0.7,
          y: 0.25,
          bubbleShape: 'oval',
          bubbleText: '',
        }),
        makeAnchor({
          id: 'b-text',
          kind: 'bubble',
          label: '对白',
          x: 0.7,
          y: 0.4,
          bubbleShape: 'shout',
          bubbleText: '你好，世界！Hello こんにちは',
        }),
      ],
    });
    const draft = makeDraftWithPanels([panel]);
    draft.dialogueMode = 'ai-bubble';
    draft.globalBasePrompt = 'artist:test';
    const plan = planComicPageZones(draft);
    const compiled = buildComicPageZoneRequest(draft, plan.zones[0], plan.zones.length, {
      runtime: makeV5Runtime(),
    });
    const slots = compiled.params.characters || [];
    const emptySlot = slots.find(slot => slot.id === 'b-empty');
    const textSlot = slots.find(slot => slot.id === 'b-text');
    expect(emptySlot).toBeTruthy();
    expect(textSlot).toBeTruthy();

    // 空泡与带词泡负面词都必须包含全部去人物 / 去头像抑制词
    const noPersonTags = COMIC_BUBBLE_NO_PERSON_NEGATIVE_TAGS.split(', ');
    for (const slot of [emptySlot, textSlot]) {
      const negTags = (slot?.negativePrompt || '').split(', ');
      for (const tag of noPersonTags) {
        expect(negTags).toContain(tag);
      }
    }

    // 空泡：正面明确空泡且无人物；负面保留去字词，并沿用冲突词 sanitize
    expect(emptySlot?.prompt).toContain(COMIC_EMPTY_BUBBLE_CAPTION);
    expect(emptySlot?.prompt).toContain('no person inside');
    const emptyNegTags = (emptySlot?.negativePrompt || '').split(', ');
    for (const tag of COMIC_EMPTY_BUBBLE_NEGATIVE_TAGS.split(', ')) {
      expect(emptyNegTags).toContain(tag);
    }
    expect(emptySlot?.negativePrompt).toContain('lowres');
    expect(emptySlot?.negativePrompt).not.toMatch(/\bmanga\b/i);

    // 带词泡：正面只有文字，Text: 严格置尾且兼容中英日文；负面绝不混入去字词
    expect(textSlot?.prompt).toContain(COMIC_TEXT_BUBBLE_CAPTION);
    expect(textSlot?.prompt.endsWith('Text: 你好，世界！Hello こんにちは')).toBe(true);
    expect(textSlot?.prompt.match(/Text:/g)).toHaveLength(1);
    const textNegTags = (textSlot?.negativePrompt || '').split(', ');
    for (const forbidden of ['text', 'letters', 'words', 'writing', 'dialogue', 'signature', 'watermark']) {
      expect(textNegTags).not.toContain(forbidden);
    }
    expect(textSlot?.negativePrompt).not.toMatch(/\btext\b/i);
  });

  it('Variant C+ trim 外清覆盖 guideOutPx 护城河带，且每格只保留一根矢量单框', () => {
    for (const gutterPx of [10, 12, 14, 18, 24, 32]) {
      const mask = resolveInfillMaskGeometryParams(gutterPx);
      const trim = resolveInfillTrimGeometryParams(mask);
      // 单框外半宽之外还要完整覆盖 guideOutPx 护城河带 + 1px 安全边，杜绝双框白缝
      expect(trim.outerClearPx - trim.frameWidthPx / 2).toBeGreaterThanOrEqual(mask.guideOutPx + 1);
      expect(trim.outerClearPx).toBeGreaterThan(mask.guideOutPx);
      // 唯一矢量单框：线宽与 mask 参数一致
      expect(trim.frameWidthPx).toBe(mask.borderWidth);
    }
  });

  it('满页叠框只在锁框请求中强调连续主画面，保留自由排版与原词', () => {
    const draft = createInitialComicDraft('bleed-inset');
    draft.globalBasePrompt = 'sunset';
    const compile = () => buildComicPageZoneRequest(draft, planComicPageZones(draft).zones[0], 1, { runtime: makeV5Runtime() });
    expect(compile().prompt).toContain('continuous background');
    expect(draft.globalBasePrompt).toBe('sunset');
    draft.aiPage.layoutLockMode = 'txt2img';
    expect(compile().prompt).toContain('overlapping panels');
    expect(compile().prompt).not.toContain('continuous background');
  });

  it('buildComicPageZoneRequest 对 Medium 模型固定 14 步与 cfgRescale: 0', () => {
    const draft = createInitialComicDraft();
    draft.v5Model = 'nai-diffusion-5-full-medium';
    draft.steps = 42;
    draft.cfgRescale = 0.65;
    draft.sampler = 'ddim';
    draft.ucPresetId = 'none';
    draft.globalBasePrompt = 'artist:test';
    const plan = planComicPageZones(draft);
    const compiled = buildComicPageZoneRequest(draft, plan.zones[0], plan.zones.length, {
      runtime: makeV5Runtime(),
    });
    expect(compiled.params.steps).toBe(14);
    expect(compiled.params.cfgRescale).toBe(0);
    expect(compiled.params.sampler).toBe('k_euler_ancestral');
    expect(compiled.params.ucPresetId).toBe('heavy');
  });

  it.each([true, false])('局部重绘能力标志=%s，锁框和单格都不送参考，自由排版仅送画风', supported => {
    const draft = createInitialComicDraft();
    draft.characterReferences = makePreciseRefs();
    const runtime = makeV5Runtime({ supportsCharacterReferenceInpainting: supported });
    const zone = planComicPageZones(draft).zones[0];
    const locked = buildComicPageZoneRequest(draft, zone, 1, { runtime });
    expect(locked.operation).toBe('inpaint');
    expect(locked.params.characterReferences).toBeUndefined();
    expect(resolveComicGenerationReferences(draft, { runtime })).toBeUndefined();
    draft.aiPage.layoutLockMode = 'txt2img';
    expect(resolveComicGenerationReferences(draft, { runtime, inpainting: true })).toBeUndefined();
    expect(buildComicPanelInpaintRequest(draft, draft.panels[0], { runtime }).params.characterReferences).toBeUndefined();
    const unlocked = buildComicPageZoneRequest(draft, zone, 1, { runtime });
    expect(unlocked.operation).toBe('text-to-image');
    expect(unlocked.params.characterReferences).toEqual({ enabled: true, slots: [makePreciseRefs().slots[1]] });
    expect(draft.characterReferences).toEqual(makePreciseRefs());
  });

  it('无画风、未启用或模型不支持时不携带参考，关闭时保留所选画风', () => {
    const draft = createInitialComicDraft();
    draft.aiPage.layoutLockMode = 'txt2img';
    const refs = makePreciseRefs();
    draft.characterReferences = refs;
    expect(resolveComicGenerationReferences(draft, {
      runtime: makeV5Runtime({ supportsCharacterReferences: false }),
    })).toBeUndefined();
    refs.enabled = false;
    expect(filterComicStyleReferences(refs)).toEqual({ enabled: false, slots: [refs.slots[1]] });
    expect(resolveComicGenerationReferences(draft, { runtime: makeV5Runtime() })).toBeUndefined();
    refs.enabled = true;
    refs.slots = refs.slots.filter(s => s.type !== 'style');
    expect(filterComicStyleReferences(refs)).toBeUndefined();
    expect(resolveComicGenerationReferences(draft, { runtime: makeV5Runtime() })).toBeUndefined();
  });

  it('黑白默认使用轻度负面，锁框和重绘仅补齐一次边框抑制词，自由排版不补', () => {
    const draft = createInitialComicDraft();
    draft.colorMode = 'monochrome';
    draft.globalNegativePrompt = 'Bad anatomy, FRAME, white border, screentone, halftone';
    const panel = draft.panels[0];
    panel.negativePrompt = 'frame, black border, white border';
    const zone = planComicPageZones(draft).zones[0];
    for (const compiled of [buildComicPageZoneRequest(draft, zone, 1), buildComicPanelInpaintRequest(draft, panel)]) {
      expect(compiled.params.ucPresetId).toBe('light');
      expect(compiled.negative).toContain('Bad anatomy');
      expect(compiled.negative).not.toMatch(/screentone|halftone/);
      const tags = compiled.negative.toLowerCase().split(', ');
      for (const tag of COMIC_INFILL_BORDER_SUPPRESSION_NEGATIVE_TAGS.split(', ')) {
        expect(tags.filter(t => t === tag)).toHaveLength(1);
      }
    }
    draft.aiPage.layoutLockMode = 'txt2img';
    const free = buildComicPageZoneRequest(draft, zone, 1);
    expect(free.negative).not.toContain('thick border');
    expect(free.negative).toContain('white border');
  });

  it('整页与单格均按每泡一个坐标槽直出台词，保留断行并移除外层引号', () => {
    const draft = createInitialComicDraft();
    draft.dialogueMode = 'ai-bubble';
    const panel = draft.panels[0];
    panel.anchors = [
      makeAnchor({ id: 'a', kind: 'bubble', label: 'A', x: 0.25, bubbleText: '"今晚的\r\n月亮真美"' }),
      makeAnchor({ id: 'b', kind: 'bubble', label: 'B', x: 0.75, bubbleText: '“你说“真的”\n吗？”' }),
    ];
    const zone = planComicPageZones(draft).zones[0];
    for (const compiled of [buildComicPageZoneRequest(draft, zone, 1), buildComicPanelInpaintRequest(draft, panel)]) {
      const payload = buildNaiGenerationPayload(compiled.prompt, compiled.negative, compiled.params);
      expect(compiled.prompt).not.toMatch(/今晚|真的|Text:/);
      const v4 = payload.parameters.v4_prompt as {
        caption: { char_captions: { char_caption: string; centers: { x: number }[] }[] };
      };
      const slots = v4.caption.char_captions;
      expect(slots).toHaveLength(2);
      expect(slots[0].char_caption).toMatch(/Text: 今晚的\n月亮真美$/);
      expect(slots[1].char_caption).toMatch(/Text: 你说“真的”\n吗？$/);
      expect(slots[0].centers[0].x).toBeLessThan(slots[1].centers[0].x);
    }
  });
});

describe('comicInpaintEngine 原生整页单格重绘', () => {
  it.each([0, 0.15, 0.78, 0.979, 0.98, 1])('强度 %s 保持连续，只有达到 0.98 才清空原图', strength => {
    const page = createInitialComicDraft();
    const panel = makePanel('p1', { x: 0, y: 0.25, width: 1, height: 0.5 }, { borderWidth: 2 });
    expect(buildComicPanelInpaintRequest(page, panel, { strength }).strength).toBe(strength);
    const input = { baseWidth: 1600, baseHeight: 1200, pageWidth: 800, pageHeight: 1200, panel, panels: [panel], strength };
    const plan = planComicPanelInpaint({ ...input, isFlashback: false });
    expect(plan.clearInterior).toBe(strength >= 0.98);
    expect(plan.guideColor).toBe('#0a0a0a');
    expect(plan.params).toMatchObject({ guideOutPx: 8, seamWidth: 2, maskExpandPx: 2.5, covThreshold: 0.24 });
    expect(plan.target.spec).toMatchObject({
      id: 'p1',
      points: [[0.25, 0.25], [0.75, 0.25], [0.75, 0.75], [0.25, 0.75]],
      pageBleedEdges: { left: true, right: true, top: false, bottom: false },
      borderWidth: 2,
    });
    const flashback = planComicPanelInpaint({ ...input, isFlashback: true });
    expect(flashback.guideColor).toBe('#ffffff');
    expect(flashback.target.spec.borderColor).toBe('#ffffff');
  });

  it('重绘主格保护相接邻格和叠框，重绘叠框仅保护位于其上的叠框', () => {
    const base = makePanel('base', { x: 0, y: 0, width: 0.5, height: 1 });
    const neighbour = makePanel('neighbour', { x: 0.5, y: 0, width: 0.5, height: 1 });
    const inset = makePanel('inset', { x: 0.2, y: 0.25, width: 0.45, height: 0.5 }, { inset: true, zIndex: 2 });
    const top = { ...inset, id: 'top', zIndex: 3 };
    const panels = [base, neighbour, top, inset];
    const getProtectedIds = (panel: ComicPanel) => planComicPanelInpaint({
      baseWidth: 832, baseHeight: 1216, pageWidth: 832, pageHeight: 1216, panel, panels, strength: 1, isFlashback: false,
    }).protectedPanels.map(p => p.id);
    expect(getProtectedIds(base)).toEqual(['neighbour', 'top', 'inset']);
    expect(getProtectedIds(inset)).toEqual(['top']);
    expect(getProtectedIds(top)).toEqual([]);
  });

  it('旋转格按纸边裁切并保留自定义框色和宽度', () => {
    const panel = makePanel('rotated', { x: 0, y: 0, width: 0.5, height: 0.5 },
      { rotation: 45, borderColor: '#fc3', borderWidth: 4 });
    const { target } = planComicPanelInpaint({
      baseWidth: 832, baseHeight: 1216, pageWidth: 832, pageHeight: 1216, panel, panels: [panel], strength: 1, isFlashback: true,
    });
    expect(target.spec).toMatchObject({ borderColor: '#fc3', borderWidth: 4 });
    expect(target.spec.points.length).toBeGreaterThan(4);
    expect(target.spec.points.flat().every(x => x >= 0 && x <= 1)).toBe(true);
  });

  it.each(['monochrome', 'color'] as const)('整页、单格和前景统一使用 %s，自动模式保持原词', mode => {
    const page = createInitialComicDraft();
    const panel = makePanel('p1', { x: 0, y: 0, width: 1, height: 1 }, { prompt: 'street' });
    page.panels = [panel];
    page.globalBasePrompt = 'artist:test';
    page.aiPage.generatedPageImage = { url: '/base.png', width: 832, height: 1216 };
    const requests = () => [
      buildComicPageZoneRequest(page, planComicPageZones(page).zones[0], 1, { runtime: makeV5Runtime() }),
      buildComicPanelInpaintRequest(page, panel, { runtime: makeV5Runtime() }),
      buildComicBreakoutRequest(page, panel, { prompt: '1girl' }),
    ].map(({ prompt, negative }) => ({ prompt, negative }));
    const original = requests();
    page.colorPreference = mode;
    for (const result of requests()) {
      expect(result.prompt).toContain(mode === 'color' ? 'full color' : 'monochrome');
      expect(result.negative).toContain(mode === 'color' ? 'monochrome' : 'full color');
    }
    page.colorPreference = undefined;
    expect(requests()).toEqual(original);
  });

  it('破格角色只在所属格重绘时排除，保留原始定位点', () => {
    const page = createInitialComicDraft();
    const panel = makePanel('p1', { x: 0, y: 0, width: 1, height: 1 }, {
      anchors: ['a', 'b'].map(id => makeAnchor({ id, label: id, kind: 'character', prompt: id })),
    });
    page.panels = [panel];
    page.aiPage.generatedPageImage = { url: '/base.png', width: 832, height: 1216 };
    page.aiPage.breakoutLayers = [{
      id: 'f', homePanelId: panel.id, imageUrl: '/f.png', x: 0, y: 0, scale: 1, rotation: 0,
      prompt: 'a', rimMode: 'smart', rimWidthPx: 2, excludeAnchorIdsOnRedraw: ['a'],
    }];
    const ids = () => buildComicPanelInpaintRequest(page, panel, { runtime: makeV5Runtime() }).params.characters?.map(c => c.id);
    expect(ids()).toEqual(['b']);
    page.aiPage.breakoutLayers[0].homePanelId = 'p2';
    expect(ids()).toEqual(['a', 'b']);
  });

  it('buildComicPanelInpaintRequest 使用原生成品尺寸及整页坐标，禁用参考且无防裂词', () => {
    const page = createInitialComicDraft();
    const panel = makePanel('p1', { x: 0.2, y: 0.3, width: 0.4, height: 0.2 }, {
      prompt: 'rainy alley',
      anchors: [
        makeAnchor({ id: 'char-1', kind: 'character', label: '女主', prompt: '1girl, silver hair', x: 0.5, y: 0.25 }),
        makeAnchor({ id: 'bubble-1', kind: 'bubble', label: '旧气泡', bubbleText: 'ignored', x: 0.7, y: 0.2 }),
      ],
    });
    page.width = 1000;
    page.height = 1500;
    page.panels = [panel];
    page.dialogueMode = 'clean-vector';
    page.globalBasePrompt = 'artist:test, anime coloring';
    page.characterReferences = makePreciseRefs();
    page.aiPage.generatedPageImage = {
      url: 'https://example.invalid/page.png',
      width: 1000,
      height: 1500,
    };

    const compiled = buildComicPanelInpaintRequest(page, panel, {
      runtime: makeV5Runtime({ supportsCharacterReferenceInpainting: false }),
    });

    expect(compiled.rect).toEqual({ x: 0.2, y: 0.3, width: 0.4, height: 0.2 });
    expect(compiled.params).toMatchObject({ width: 1000, height: 1500 });
    expect(compiled.params.characters).toHaveLength(1);
    expect(compiled.params.characters?.[0]).toMatchObject({ id: 'char-1', x: 0.4, y: 0.35 });
    expect(compiled.params.characterReferences).toBeUndefined();
    expect(compiled.prompt).not.toMatch(/\bsingle panel\b/i);
    expect(compiled.negative).not.toMatch(/\bsingle panel\b/i);
    for (const character of compiled.params.characters || []) {
      expect(character.prompt).not.toMatch(/\bsingle panel\b/i);
    }
    expect(compiled.prompt).toContain('rainy alley');
  });

  it('非等比例整页底图按画布 cover 视口对齐重绘选区与定位点坐标', () => {
    const page = createInitialComicDraft();
    page.width = 800;
    page.height = 1200;
    const panel = makePanel('p1', { x: 0, y: 0.25, width: 1, height: 0.5 }, {
      prompt: 'center hero shot',
      anchors: [
        makeAnchor({ id: 'char-center', kind: 'character', label: '主角', prompt: '1boy', x: 0.5, y: 0.5 }),
      ],
    });
    page.panels = [panel];
    // 1600x1200 横图以 cover 方式铺进 800x1200 竖页时，左右各裁 400px，可见区为 x=[0.25, 0.75]
    page.aiPage.generatedPageImage = {
      url: 'https://example.invalid/wide-upload.png',
      width: 1600,
      height: 1200,
    };

    const compiled = buildComicPanelInpaintRequest(page, panel, {
      baseWidth: 1600,
      baseHeight: 1200,
      runtime: makeV5Runtime({ supportsCharacterReferenceInpainting: false }),
    });

    expect(compiled.rect).toEqual({ x: 0.25, y: 0.25, width: 0.5, height: 0.5 });
    expect(compiled.params.characters?.[0]).toMatchObject({ id: 'char-center', x: 0.5, y: 0.5 });
  });
});

describe('comicBookshelf 图片引用收集', () => {
  it('collectComicBookImageRefs 覆盖整页原图与双区成图', () => {
    const page = createInitialComicDraft();
    page.panels[0] = {
      ...page.panels[0],
      image: { url: 'https://example.invalid/panel.png', offsetX: 0, offsetY: 0, scale: 1 },
    };
    page.aiPage.generatedPageImage = {
      url: 'https://example.invalid/page.png',
      historyId: 'hist-page',
      width: 832,
      height: 1216,
      zoneHistoryIds: ['hist-zone-0', 'hist-zone-1'],
    };
    page.aiPage.originalGeneratedPageImage = {
      url: 'https://example.invalid/page-original.png',
      historyId: 'hist-original',
      width: 832,
      height: 1216,
    };
    page.aiPage.zoneImages = {
      '0': { url: 'https://example.invalid/zone-0.png', historyId: 'hist-zone-image-0', width: 832, height: 608 },
      '1': { url: 'https://example.invalid/zone-1.png', historyId: 'hist-zone-image-1', width: 832, height: 608 },
    };

    const book = createComicBook('引用收集', [page], { id: 'book-refs' });
    const refs = collectComicBookImageRefs(book);
    expect(refs.urls).toEqual(expect.arrayContaining([
      'https://example.invalid/panel.png',
      'https://example.invalid/page.png',
      'https://example.invalid/page-original.png',
      'https://example.invalid/zone-0.png',
      'https://example.invalid/zone-1.png',
    ]));
    expect(refs.historyIds).toEqual(expect.arrayContaining([
      'hist-page',
      'hist-original',
      'hist-zone-image-0',
      'hist-zone-image-1',
      'hist-zone-0',
      'hist-zone-1',
    ]));
  });
});
