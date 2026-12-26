// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { buildNaiGenerationPayload } from '../../services/naiPayload';
import { DEFAULT_NAI_RUNTIME } from '../../services/naiRuntime';
import {
  buildComicBreakoutRequest,
  createComicBreakoutLayer,
  positionBreakoutOnPanel,
} from '../../services/comic/comicBreakout';
import {
  collectComicBookImageRefs,
  createComicBook,
  validateComicBook,
} from '../../services/comic/comicBookshelf';
import { createInitialComicDraft, matchFreeOpusResolution, rectToPolygon } from '../../services/comic/comicGeometry';
import { loadComicDraft, normalizeComicDraft, saveComicDraft } from '../../services/comic/comicStorage';

const foreground = {
  prompt: '1girl, 1.3::jumping, arms up::',
  negativePrompt: 'bad hands',
  imageUrl: '/api/local-history/fg-01/image',
  historyId: 'fg-01',
  seed: 0,
};

describe('破格前景透明文生图', () => {
  it.each(['nai-diffusion-5-full', 'nai-diffusion-5-full-medium', 'nai-diffusion-5-curated'] as const)(
    '%s 在空白格生成原生透明主体，使用当前模型的步数和种子，不带参考',
    model => {
      const page = createInitialComicDraft();
      page.v5Model = model;
      page.steps = 27;
      page.cfgRescale = 0.5;
      page.sampler = 'ddim';
      page.seed = 0;
      page.aiPage.layoutLockMode = 'txt2img';
      page.characterReferences = {
        enabled: true, slots: [{ type: 'style', assetId: 'style', strength: 1, fidelity: 1 }],
      };
      const panel = page.panels[0];
      panel.customWidth = 2048;
      panel.customHeight = 2048;
      panel.points = rectToPolygon(0.25, 0.1, 0.5, 0.8);
      const result = buildComicBreakoutRequest(page, panel, foreground);
      const { prompt, negative, params } = result;
      expect(params).toMatchObject({
        ...matchFreeOpusResolution(page.width * 0.5, page.height * 0.8),
        model, seed: 0, transparent: true, alphaMode: 'straight',
      });
      expect(params.width * params.height).toBeLessThanOrEqual(1_048_576);
      expect(params).toMatchObject(model === 'nai-diffusion-5-full-medium'
        ? { steps: 14, sampler: 'k_euler_ancestral', cfgRescale: 0, ucPresetId: 'heavy' }
        : { steps: 27, sampler: 'ddim', cfgRescale: 0.5, ucPresetId: 'light' });
      const payload = buildNaiGenerationPayload(prompt, negative, params);
      expect(payload.action).toBe('generate');
      expect(payload.parameters).toMatchObject({ tag_hint_transparent_background: true, straight_alpha: true, seed: 0 });
      expect(payload.parameters._local_character_references).toBeUndefined();
      expect(payload.parameters._local_vibes).toBeUndefined();
      expect(payload.input.match(/transparent background/g)).toHaveLength(1);
      expect(payload.input.match(/has alpha/g)).toHaveLength(1);
      expect(payload.input).toContain(foreground.prompt);
      expect(buildComicBreakoutRequest(page, panel, foreground, { forceEmptySeed: true }).params.seed).toBeUndefined();
    },
  );

  it('仅清理继承的整页、气泡、场景词，保留同组画师、网点画风和用户原文', () => {
    const page = createInitialComicDraft();
    page.globalBasePrompt = '1.2::artist:sky, manga page, monochrome::, {{rooftop, screentone}}, [panel border, lineart], speech bubbles, city background, Text: old';
    page.globalNegativePrompt = 'lowres, transparent background, 1.5::bad feet, frame::';
    page.aiPage.sceneAtmosphere = 'sunset';
    page.panels[0].prompt = 'castle';
    const original = structuredClone(page);
    const input = { prompt: 'solo, 1girl, sky blue hair, jumping, Text: Hello\nWorld', negativePrompt: 'extra legs, border' };
    const result = buildComicBreakoutRequest(page, page.panels[0], input);
    expect(result.prompt).toContain('1.2::artist:sky, monochrome::');
    expect(result.prompt).toContain('{{screentone}}');
    expect(result.prompt).toContain('[lineart]');
    expect(result.prompt).toContain('solo, 1girl, sky blue hair, jumping');
    expect(result.prompt.match(/\bsolo\b/g)).toHaveLength(1);
    expect(result.prompt.endsWith('Text: Hello\nWorld')).toBe(true);
    expect(result.prompt).not.toMatch(/manga page|rooftop|panel border|speech bubbles|city background|old|castle|sunset/);
    expect(result.negative).toContain('lowres, 1.5::bad feet, frame::');
    expect(result.negative).toContain(input.negativePrompt);
    expect(result.negative).not.toContain('transparent background');
    for (const tag of ['background', 'scenery', 'panel', 'border', 'ground shadow', 'grey background', 'screentone background']) {
      expect(result.negative.split(', ').filter(part => part === tag)).toHaveLength(1);
    }
    expect(page).toEqual(original);
  });

  it('模型未开放透明通道或没有主体时在生成前拒绝', () => {
    const page = createInitialComicDraft();
    const runtime = {
      ...DEFAULT_NAI_RUNTIME,
      modelCapabilities: {
        ...DEFAULT_NAI_RUNTIME.modelCapabilities,
        [page.v5Model]: { ...DEFAULT_NAI_RUNTIME.modelCapabilities[page.v5Model], supportsTransparentBackground: false },
      },
    };
    expect(() => buildComicBreakoutRequest(page, page.panels[0], foreground, { runtime }))
      .toThrow('当前模型不支持透明背景');
    expect(() => buildComicBreakoutRequest(page, page.panels[0], { prompt: '  ' })).toThrow('请输入前景提示词');
  });
});

describe('破格前景图层与作品持久化', () => {
  afterEach(() => localStorage.clear());

  it('初始位置按旋转后格框中心略偏上，重新指派可沿用同一位置计算', () => {
    const page = createInitialComicDraft();
    const panel = page.panels[0];
    panel.points = rectToPolygon(0.2, 0.25, 0.4, 0.5);
    const layer = createComicBreakoutLayer(page, panel, foreground);
    expect(layer).toMatchObject({
      ...foreground, homePanelId: panel.id, scale: 1, rotation: 0,
      allowBreakoutSides: { top: true }, rimMode: 'smart', rimWidthPx: 2.5, visible: true,
    });
    expect(layer.x).toBeCloseTo(0.4);
    expect(layer.y).toBeCloseTo(0.45);
    const rotated = positionBreakoutOnPanel(page, { ...panel, rotation: 90 });
    expect(rotated.x).toBeCloseTo(0.4);
    expect(rotated.y).toBeCloseTo(0.5 - 0.04 * page.width / page.height);
  });

  it('保留隐藏前景、原画格 ID、种子和引用，未使用前景的旧页不新增字段', () => {
    const page = createInitialComicDraft();
    expect(normalizeComicDraft(page).aiPage).not.toHaveProperty('breakoutLayers');
    const layer = {
      ...createComicBreakoutLayer(page, page.panels[0], foreground),
      rimMode: 'full' as const, allowBreakoutSides: { top: false, left: true }, visible: false,
    };
    page.aiPage.breakoutLayers = [layer];
    page.panels = [];
    expect(saveComicDraft(page)).toBe(true);
    const loaded = loadComicDraft();
    expect(loaded.aiPage.breakoutLayers).toEqual([layer]);
    const book = createComicBook('破格', [loaded, structuredClone(loaded)]);
    expect(collectComicBookImageRefs(book)).toEqual({ urls: [foreground.imageUrl], historyIds: [foreground.historyId] });
  });

  it('规范化大小、角度、位置和描边，保留关闭全部破格方向的选择', () => {
    const page = createInitialComicDraft();
    const layer = createComicBreakoutLayer(page, page.panels[0], foreground);
    page.aiPage.breakoutLayers = [
      { ...layer, x: -1, y: 2, rotation: 250, scale: 7, rimWidthPx: NaN, allowBreakoutSides: {} },
      { ...layer, x: Infinity, y: NaN, rotation: -270, scale: -1, rimMode: 'none' },
    ];
    const layers = normalizeComicDraft(page).aiPage.breakoutLayers!;
    expect(layers[0]).toMatchObject({ x: 0, y: 1, rotation: 180, scale: 5, rimWidthPx: 2.5, allowBreakoutSides: {} });
    expect(layers[1]).toMatchObject({ x: 0.5, y: 0.5, rotation: -180, scale: 0.1, rimMode: 'none' });
    expect(layers[0].id).not.toBe(layers[1].id);
  });

  it.each(['data:image/png;base64,AA==', 'blob:local-image', ''])('不保存未落盘的前景地址 %s', imageUrl => {
    const page = createInitialComicDraft();
    expect(() => createComicBreakoutLayer(page, page.panels[0], { ...foreground, imageUrl })).toThrow('破格前景图片地址无效');
    const layer = createComicBreakoutLayer(page, page.panels[0], foreground);
    page.aiPage.breakoutLayers = [{ ...layer, imageUrl }];
    expect(() => validateComicBook(createComicBook('破格', [page]))).toThrow('破格前景图片地址无效');
    expect(saveComicDraft(page)).toBe(false);
    expect(normalizeComicDraft(page).aiPage.breakoutLayers).toEqual([]);
  });
});
