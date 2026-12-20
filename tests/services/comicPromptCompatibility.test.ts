// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { createInitialComicDraft } from '../../services/comic/comicGeometry';
import { buildComicInpaintRequest } from '../../services/comic/comicInpaintEngine';
import { buildAiPageZoneRequest, planComicAiZones } from '../../services/comic/comicAiPageEngine';
import {
  buildComicPanelGenerationInput,
  COMIC_BUBBLE_SHAPE_PROMPT_MAP as REEXPORTED_BUBBLE_MAP,
  MONOCHROME_NEGATIVE_TAGS as REEXPORTED_MONO_NEG,
} from '../../services/comic/comicPromptBuilder';
import {
  assembleV5TextSafePrompt,
  buildComicCustomAssetCatalogForAi,
  cleanCommaList,
  COMIC_BUBBLE_SHAPE_PROMPT_MAP,
  MONOCHROME_NEGATIVE_TAGS,
  registerComicBubbleShapePromptTags,
  resolveComicAssetPromptTags,
  resolveComicBubblePromptTags,
  type ComicAssetLookup,
} from '../../services/comic/comicPromptShared';
import { normalizeComicDraft } from '../../services/comic/comicStorage';
import {
  buildComicStoryboardSystemPrompt,
  buildComicStoryboardUserMessage,
  parseComicStoryboardResponse,
} from '../../services/comic/comicStoryboardAgent.mjs';
import type { ComicBubbleShape } from '../../services/comic/comicTypes';

const ALL_12_BUBBLE_SHAPES: ComicBubbleShape[] = [
  'soft',
  'oval',
  'rounded',
  'caption',
  'shout',
  'harsh',
  'thought',
  'ellipse-mind',
  'polygon',
  'concentration',
  'strokes',
  'double-strokes',
];

describe('comicPromptShared 12-shape map, custom asset resolution & re-exports', () => {
  it('maps all 12 built-in bubble shapes and supports extensible registration', () => {
    expect(Object.keys(COMIC_BUBBLE_SHAPE_PROMPT_MAP).sort()).toEqual([...ALL_12_BUBBLE_SHAPES].sort());
    expect(REEXPORTED_BUBBLE_MAP).toBe(COMIC_BUBBLE_SHAPE_PROMPT_MAP);
    expect(REEXPORTED_MONO_NEG).toBe(MONOCHROME_NEGATIVE_TAGS);

    for (const shape of ALL_12_BUBBLE_SHAPES) {
      const tags = resolveComicBubblePromptTags({ shape });
      expect(tags.length).toBeGreaterThan(5);
      expect(tags).toBe(COMIC_BUBBLE_SHAPE_PROMPT_MAP[shape]);
    }

    // 未知形状兜底为 'speech bubble'
    expect(resolveComicBubblePromptTags({ shape: 'unknown-legacy-bubble' })).toBe('speech bubble');

    // 支持动态注册新形状提示词
    registerComicBubbleShapePromptTags('custom-neon-hex', 'hexagonal speech bubble, glowing border');
    expect(resolveComicBubblePromptTags({ shape: 'custom-neon-hex' })).toBe(
      'hexagonal speech bubble, glowing border',
    );
  });

  it('resolves bubble and asset tags in strict priority order without leaking pure CJK tags', () => {
    const assets = new Map([
      ['ca_full', { id: 'ca_full', kind: 'bubble', name: '心形气泡', aiPromptTags: 'heart shaped speech bubble, pastel pink', tags: ['love'] }],
      ['ca_tags_only', { id: 'ca_tags_only', kind: 'bubble', name: '中文气泡', tags: ['可爱', 'vintage parchment frame', '边框'] }],
      ['ca_cjk_only', { id: 'ca_cjk_only', kind: 'bubble', name: '纯中文素材', tags: ['纯中文'] }],
      ['ca_mixed_name', { id: 'ca_mixed_name', kind: 'image', name: '复古星尘 star dust overlay.png' }],
    ]);
    const lookup: ComicAssetLookup = id => assets.get(id);

    // 1. 显式 aiPromptTags 优先级最高
    expect(resolveComicBubblePromptTags({
      shape: 'shout',
      customAssetId: 'ca_full',
      aiPromptTags: '  custom jagged bubble , ink splatter  ',
      assetLookup: lookup,
    })).toBe('custom jagged bubble, ink splatter');

    // 2. 自定义素材 aiPromptTags
    expect(resolveComicBubblePromptTags({
      shape: 'oval',
      customAssetId: 'ca_full',
      assetLookup: lookup,
    })).toBe('heart shaped speech bubble, pastel pink');

    // 3. 自定义素材 tags 仅提取英文安全线索
    expect(resolveComicBubblePromptTags({
      shape: 'oval',
      customAssetId: 'ca_tags_only',
      assetLookup: lookup,
    })).toBe('vintage parchment frame');

    // 4. 纯中文素材无英文线索时自动回退到形状映射
    expect(resolveComicBubblePromptTags({
      shape: 'harsh',
      customAssetId: 'ca_cjk_only',
      assetLookup: lookup,
    })).toBe(COMIC_BUBBLE_SHAPE_PROMPT_MAP.harsh);

    // 5. 通用素材解析可安全提取混合文件名中的英文词
    expect(resolveComicAssetPromptTags(assets.get('ca_mixed_name'))).toBe('star dust overlay');
    expect(resolveComicAssetPromptTags(undefined)).toBe('');
    expect(cleanCommaList('  a , ,  b   c , ')).toBe('a, b c');

    // 6. AI 目录摘要过滤无效项并保留结构化信息
    const catalog = buildComicCustomAssetCatalogForAi([
      { id: 'ca_full', kind: 'bubble', name: '心形气泡', aiDescription: '告白专用气泡', aiPromptTags: 'heart shaped speech bubble', tags: ['love', '告白'] },
      { id: '', name: '无效素材' },
      { id: 'ca_mixed_name', kind: 'image', name: '复古星尘 star dust overlay.png' },
    ]);
    expect(catalog).toHaveLength(2);
    expect(catalog[0]).toEqual({
      id: 'ca_full',
      kind: 'bubble',
      name: '心形气泡',
      aiDescription: '告白专用气泡',
      aiPromptTags: 'heart shaped speech bubble',
      tags: ['love', '告白'],
    });
  });
});

describe('unified V5 compilers & inpaint Text: tail-only bug fix', () => {
  const assetLookup: ComicAssetLookup = id => {
    if (id === 'ca_heart') {
      return { id: 'ca_heart', kind: 'bubble', name: '心形气泡', aiPromptTags: 'heart shaped speech bubble, red border' };
    }
    if (id === 'ca_frame') {
      return { id: 'ca_frame', kind: 'image', name: '花纹框', aiPromptTags: 'ornate floral border frame, golden' };
    }
    return undefined;
  };

  it('recognizes all 12 shapes and custom assets in manual panel, AI page, and inpaint compilers', () => {
    const manual = createInitialComicDraft('single-splash');
    manual.dialogueMode = 'empty-bubble';
    manual.panels[0].customAssetId = 'ca_frame';
    manual.panels[0].anchors = [
      { id: 'b1', kind: 'bubble', label: '尖刺', prompt: '', negativePrompt: '', x: 0.3, y: 0.2, enabled: true, bubbleShape: 'harsh' },
      { id: 'b2', kind: 'bubble', label: '自定义', prompt: '', negativePrompt: '', x: 0.6, y: 0.2, enabled: true, bubbleShape: 'oval', customAssetId: 'ca_heart' },
      { id: 'b3', kind: 'bubble', label: '覆盖', prompt: '', negativePrompt: '', x: 0.8, y: 0.2, enabled: true, bubbleShape: 'oval', customAssetId: 'ca_heart', aiPromptTags: 'diamond bubble' },
    ];
    const manualCompiled = buildComicPanelGenerationInput(manual, manual.panels[0], { assetLookup });
    expect(manualCompiled.prompt).toContain('ornate floral border frame');
    expect(manualCompiled.params.characters?.find(c => c.id === 'b1')?.prompt).toContain('spiky starburst speech bubble');
    expect(manualCompiled.params.characters?.find(c => c.id === 'b2')?.prompt).toContain('heart shaped speech bubble');
    expect(manualCompiled.params.characters?.find(c => c.id === 'b3')?.prompt).toContain('diamond bubble');

    // AI 整页自由构图同样识别自定义气泡与非内置默认形状
    const aiDraft = createInitialComicDraft('classic-4-121');
    aiDraft.creationMode = 'ai-page';
    aiDraft.dialogueMode = 'ai-text';
    aiDraft.aiPage.layoutLockMode = 'txt2img';
    aiDraft.aiPage.splitMode = 'single';
    aiDraft.aiPage.guidePanels = [{ id: 'g1', label: '第 1 格', summary: '', x: 0.04, y: 0.04, width: 0.92, height: 0.92 }];
    aiDraft.aiPage.anchors = [
      { id: 'ab1', kind: 'bubble', label: '双线', prompt: '', negativePrompt: '', x: 0.3, y: 0.25, enabled: true, bubbleShape: 'double-strokes', bubbleText: 'Hmm...' },
      { id: 'ab2', kind: 'bubble', label: '心形', prompt: '', negativePrompt: '', x: 0.7, y: 0.25, enabled: true, bubbleShape: 'oval', customAssetId: 'ca_heart', bubbleText: 'Love!' },
    ];
    const zone = planComicAiZones(aiDraft).zones[0];
    const aiReq = buildAiPageZoneRequest(aiDraft, zone, 1, { assetLookup });
    expect(aiReq.params.characters?.find(c => c.id === 'ab1')?.prompt).toContain('double-outlined speech bubble');
    expect(aiReq.params.characters?.find(c => c.id === 'ab1')?.prompt.endsWith('Text: Hmm...')).toBe(true);
    expect(aiReq.params.characters?.find(c => c.id === 'ab2')?.prompt).toContain('heart shaped speech bubble');
    expect(aiReq.params.characters?.find(c => c.id === 'ab2')?.prompt.endsWith('Text: Love!')).toBe(true);
  });

  it('fixes comicInpaintEngine Text: placement so Text: stays strictly at the end in monochrome + quality framing', () => {
    const draft = createInitialComicDraft('single-splash');
    draft.creationMode = 'ai-page';
    draft.colorMode = 'monochrome';
    draft.dialogueMode = 'ai-text';
    draft.qualityPresetId = 'standard';
    draft.globalBasePrompt = 'blue sky, manga page, Text: CH1';

    const compiled = buildComicInpaintRequest(
      draft,
      {
        rect: { x: 0.1, y: 0.1, width: 0.8, height: 0.8 },
        prompt: 'red explosion, dynamic angle, Text: BOOM!',
        negativePrompt: '',
        strength: 0.85,
        focused: false,
        anchors: [
          {
            id: 'ib1',
            kind: 'bubble',
            label: '心形气泡',
            prompt: 'blue sparkles, tail pointing left, Text: Wait!',
            negativePrompt: '',
            x: 0.4,
            y: 0.4,
            enabled: true,
            bubbleShape: 'concentration',
            bubbleText: 'Wait!',
            customAssetId: 'ca_heart',
          },
          {
            id: 'ic1',
            kind: 'character',
            label: '角色',
            prompt: '1girl, crimson coat, shouting, Text: RUN!',
            negativePrompt: '',
            x: 0.5,
            y: 0.6,
            enabled: true,
            aiPromptTags: 'dramatic rim lighting',
          },
        ],
      },
      { assetLookup },
    );

    // 主提示词：monochrome / greyscale / 质量词必须在 Text: 前面，且红蓝等色相词已剥离
    expect(compiled.prompt).toContain('monochrome');
    expect(compiled.prompt).toContain('very aesthetic, masterpiece');
    expect(compiled.prompt.toLowerCase()).not.toContain('red');
    expect(compiled.prompt.toLowerCase()).not.toContain('blue');
    expect(compiled.prompt.indexOf('monochrome')).toBeLessThan(compiled.prompt.indexOf('Text: CH1'));
    expect(compiled.prompt.endsWith('Text: BOOM!')).toBe(true);

    // 气泡锚点：自定义心形素材已识别 + 色相词剥离 + Text: 严格位于末尾
    const bubbleChar = compiled.params.characters?.find(c => c.id === 'ib1')?.prompt || '';
    expect(bubbleChar).toContain('heart shaped speech bubble');
    expect(bubbleChar.toLowerCase()).not.toContain('red');
    expect(bubbleChar.toLowerCase()).not.toContain('blue');
    expect(bubbleChar.endsWith('Text: Wait!')).toBe(true);

    // 角色锚点：aiPromptTags 生效 + Text: 严格位于末尾
    const heroChar = compiled.params.characters?.find(c => c.id === 'ic1')?.prompt || '';
    expect(heroChar).toContain('dramatic rim lighting');
    expect(heroChar.toLowerCase()).not.toContain('crimson');
    expect(heroChar.endsWith('Text: RUN!')).toBe(true);

    // 校验底层 assembleV5TextSafePrompt 行为一致
    expect(assembleV5TextSafePrompt(['red scarf, Text: HI', 'monochrome'], { monochrome: true })).toBe(
      'scarf, monochrome\nText: HI',
    );
  });

  it('resolves customAssetId and aiPromptTags on non-bubble anchors, ComicPanel, and ComicAiGuidePanel across all three compilers', () => {
    const assets = new Map([
      ['ca_overlay', { id: 'ca_overlay', kind: 'image', name: '雪花叠层', aiPromptTags: 'falling snow overlay, sparkle' }],
      ['ca_prop', { id: 'ca_prop', kind: 'image', name: '古书道具', aiPromptTags: 'ancient leather grimoire' }],
      ['ca_inset_fx', { id: 'ca_inset_fx', kind: 'image', name: '闪光框', aiPromptTags: 'radial shimmer border' }],
      ['ca_panel_bg', { id: 'ca_panel_bg', kind: 'image', name: '复古花框', aiPromptTags: 'vintage floral border' }],
    ]);
    const lookup: ComicAssetLookup = id => assets.get(id);

    // 1. 手动模式：ComicPanel + character/scene/inset 锚点均识别自定义素材与显式 aiPromptTags
    const manual = createInitialComicDraft('single-splash');
    manual.panels[0].customAssetId = 'ca_panel_bg';
    manual.panels[0].anchors = [
      { id: 'c1', kind: 'character', label: '角色', prompt: '1girl', negativePrompt: '', x: 0.3, y: 0.5, enabled: true, customAssetId: 'ca_overlay' },
      { id: 's1', kind: 'scene', label: '道具', prompt: 'on wooden desk', negativePrompt: '', x: 0.6, y: 0.6, enabled: true, customAssetId: 'ca_prop' },
      { id: 'i1', kind: 'inset', label: '特写', prompt: 'close-up eyes', negativePrompt: '', x: 0.8, y: 0.25, enabled: true, customAssetId: 'ca_inset_fx', aiPromptTags: 'dramatic lens flare' },
    ];
    const manualRes = buildComicPanelGenerationInput(manual, manual.panels[0], { assetLookup: lookup });
    expect(manualRes.prompt).toContain('vintage floral border');
    expect(manualRes.params.characters?.find(c => c.id === 'c1')?.prompt).toContain('falling snow overlay');
    expect(manualRes.params.characters?.find(c => c.id === 's1')?.prompt).toContain('ancient leather grimoire');
    expect(manualRes.params.characters?.find(c => c.id === 'i1')?.prompt).toContain('dramatic lens flare');

    // 2. AI 整页模式：ComicAiGuidePanel 的 customAssetId（无锚点自动合成 & 注入现有锚点）与非气泡锚点
    const aiDraft = createInitialComicDraft('classic-4-121');
    aiDraft.creationMode = 'ai-page';
    aiDraft.aiPage.splitMode = 'single';
    aiDraft.aiPage.layoutLockMode = 'txt2img';
    aiDraft.aiPage.guidePanels = [
      { id: 'gp-empty', label: '第 1 格', summary: '', x: 0.04, y: 0.04, width: 0.92, height: 0.42, customAssetId: 'ca_panel_bg' },
      { id: 'gp-with-char', label: '第 2 格', summary: '', x: 0.04, y: 0.52, width: 0.92, height: 0.42, aiPromptTags: 'moody lantern glow' },
    ];
    aiDraft.aiPage.anchors = [
      { id: 'ac2', kind: 'character', label: '女主', prompt: '1girl', negativePrompt: '', x: 0.5, y: 0.72, enabled: true, customAssetId: 'ca_prop' },
    ];
    const aiZone = planComicAiZones(aiDraft).zones[0];
    const aiRes = buildAiPageZoneRequest(aiDraft, aiZone, 1, { assetLookup: lookup });
    expect(aiRes.prompt).toContain('vintage floral border');
    expect(aiRes.prompt).toContain('moody lantern glow');
    // 第 1 格无锚点但关联了自定义素材，自动合成带素材特征的场景引导槽
    expect(aiRes.params.characters?.find(c => c.id === 'guide-cue-gp-empty')?.prompt).toContain('vintage floral border');
    // 第 2 格角色同时合并引导格 aiPromptTags 与自身 customAssetId
    const char2Prompt = aiRes.params.characters?.find(c => c.id === 'ac2')?.prompt || '';
    expect(char2Prompt).toContain('ancient leather grimoire');
    expect(char2Prompt).toContain('moody lantern glow');

    // 3. 局部重绘模式：inpaint.guidePanelId 关联的 ComicAiGuidePanel + 非气泡锚点 customAssetId
    const inpaintRes = buildComicInpaintRequest(
      aiDraft,
      {
        rect: { x: 0.04, y: 0.04, width: 0.92, height: 0.42 },
        guidePanelId: 'gp-empty',
        prompt: 'soft vignette',
        negativePrompt: '',
        strength: 0.85,
        focused: false,
        anchors: [
          { id: 'is1', kind: 'scene', label: '书', prompt: 'table', negativePrompt: '', x: 0.5, y: 0.5, enabled: true, customAssetId: 'ca_prop' },
          { id: 'ii1', kind: 'inset', label: '闪光', prompt: 'eyes', negativePrompt: '', x: 0.8, y: 0.3, enabled: true, customAssetId: 'ca_inset_fx' },
        ],
      },
      { assetLookup: lookup },
    );
    expect(inpaintRes.prompt).toContain('vintage floral border');
    expect(inpaintRes.params.characters?.find(c => c.id === 'is1')?.prompt).toContain('ancient leather grimoire');
    expect(inpaintRes.params.characters?.find(c => c.id === 'ii1')?.prompt).toContain('radial shimmer border');
  });
});

describe('comicStoryboardAgent polygon/style preservation & custom asset awareness', () => {
  it('teaches all 12 bubble shapes and injects custom assets catalog into storyboard prompts', () => {
    const customAssets = [
      { id: 'ca_b1', kind: 'bubble', name: '尖刺爆裂', aiDescription: '吼叫专用', aiPromptTags: 'spiky shout bubble', tags: ['action'] },
    ];
    const sys = buildComicStoryboardSystemPrompt({ customAssets });
    for (const shape of ALL_12_BUBBLE_SHAPES) {
      expect(sys).toContain(shape);
    }
    expect(sys).toContain('ca_b1');

    const userMsg = buildComicStoryboardUserMessage({
      storyPrompt: '主角怒吼冲锋',
      dialogueMode: 'ai-text',
      customAssets,
    });
    expect(userMsg).toContain('用户自定义素材库');
    expect(userMsg).toContain('id="ca_b1"');
    expect(userMsg).toContain('用途=吼叫专用');
    expect(userMsg).toContain('tags_en=spiky shout bubble');
  });

  it('preserves locked panel geometry/style/meta, supports non-locked points, all 12 shapes, and anchor customAssetId', () => {
    const poly = [
      { x: 0.04, y: 0.04 },
      { x: 0.96, y: 0.08 },
      { x: 0.92, y: 0.46 },
      { x: 0.04, y: 0.40 },
    ];
    const existingGuidePanels = [
      {
        id: 'gp-locked-1',
        label: '原格1',
        x: 0.04,
        y: 0.04,
        width: 0.92,
        height: 0.42,
        points: poly,
        bleed: true,
        inset: true,
        borderless: true,
        speedlines: true,
        fillColor: '#6d7380',
        meta: { originTemplate: 'action-slash', extraFlag: 42 },
        futurePanelProp: 'keep-me',
      },
    ];
    const rawLocked = JSON.stringify({
      title: '斜切保留',
      layoutHint: '1-panel diagonal page',
      guidePanels: [
        { label: '新格1', summary: '速度线冲击特写', visualNote: 'dutch angle, speedlines', x: 0.2, y: 0.2, width: 0.5, height: 0.5 },
      ],
      anchors: [
        {
          kind: 'bubble',
          label: '意识放射',
          prompt: 'tail pointing down',
          x: 0.5,
          y: 0.22,
          bubbleShape: 'double-strokes',
          bubbleText: '不对…',
          customAssetId: 'ca_b1',
          aiPromptTags: 'psychological double border bubble',
          meta: { source: 'ai' },
        },
      ],
    });

    const parsedLocked = parseComicStoryboardResponse(rawLocked, {
      dialogueMode: 'ai-text',
      preserveExistingLayout: true,
      existingGuidePanels,
    });
    const gp = parsedLocked.guidePanels[0] as Record<string, unknown>;
    expect(gp.id).toBe('gp-locked-1');
    expect(gp.label).toBe('新格1');
    expect(gp.summary).toBe('速度线冲击特写');
    expect(gp.visualNote).toBe('dutch angle, speedlines');
    expect(gp.points).toEqual(poly);
    expect(gp.bleed).toBe(true);
    expect(gp.inset).toBe(true);
    expect(gp.borderless).toBe(true);
    expect(gp.speedlines).toBe(true);
    expect(gp.fillColor).toBe('#6d7380');
    expect(gp.meta).toEqual({ originTemplate: 'action-slash', extraFlag: 42 });
    expect(gp.futurePanelProp).toBe('keep-me');

    expect(parsedLocked.anchors[0].bubbleShape).toBe('double-strokes');
    expect(parsedLocked.anchors[0].customAssetId).toBe('ca_b1');
    expect(parsedLocked.anchors[0].aiPromptTags).toBe('psychological double border bubble');
    expect(parsedLocked.anchors[0].meta).toEqual({ source: 'ai' });

    // 非锁定 AI 面板允许返回合法 points
    const nonLocked = parseComicStoryboardResponse(JSON.stringify({
      guidePanels: [
        { label: 'AI斜格', summary: '自由多边形', x: 0.04, y: 0.04, width: 0.92, height: 0.5, points: poly },
      ],
      anchors: [
        { kind: 'bubble', label: '尖刺', prompt: '', x: 0.4, y: 0.2, bubbleShape: 'harsh', bubbleText: '啊!' },
      ],
    }), { dialogueMode: 'ai-text', preserveExistingLayout: false });
    expect(nonLocked.guidePanels[0].points).toEqual(poly);
    expect(nonLocked.anchors[0].bubbleShape).toBe('harsh');
  });
});

describe('comicStorage forward/backward extension field preservation', () => {
  it('preserves unknown extension fields and meta across draft, panels, guidePanels, anchors, bubbles, texts, stickers, and imageLayers', () => {
    const raw = {
      version: 1,
      schemaVersion: 2,
      id: 'ext-page',
      title: '扩展字段测试',
      width: 832,
      height: 1216,
      meta: { draftSource: 'plugin-x' },
      futureDraftField: { nested: true },
      panels: [
        {
          id: 'p1',
          name: '第 1 格',
          points: [{ x: 0.04, y: 0.04 }, { x: 0.96, y: 0.04 }, { x: 0.96, y: 0.96 }, { x: 0.04, y: 0.96 }],
          rotation: 0,
          zIndex: 0,
          borderColor: '#000',
          borderWidth: 3,
          backgroundColor: '#fff',
          prompt: 'scene',
          negativePrompt: '',
          useCoords: true,
          customAssetId: 'ca_panel_1',
          aiPromptTags: 'ink frame',
          meta: { pMeta: 1 },
          futurePanelKey: 'ok',
          anchors: [
            {
              id: 'pa1',
              kind: 'bubble',
              label: 'b',
              prompt: '',
              negativePrompt: '',
              x: 0.5,
              y: 0.5,
              enabled: true,
              customAssetId: 'ca_b1',
              aiPromptTags: 'oval bubble',
              meta: { aMeta: 'v' },
              futureAnchorKey: true,
            },
          ],
        },
      ],
      aiPage: {
        storyPrompt: 'story',
        targetPanelCount: 1,
        castCharacterIds: [],
        splitMode: 'single',
        layoutHint: '1-panel',
        showGuideOverlay: true,
        futureAiPageKey: 'keep-ai-page',
        guidePanels: [
          {
            id: 'gp1',
            label: '格1',
            summary: '',
            x: 0.04,
            y: 0.04,
            width: 0.92,
            height: 0.92,
            points: [{ x: 0.04, y: 0.04 }, { x: 0.96, y: 0.04 }, { x: 0.92, y: 0.96 }, { x: 0.04, y: 0.96 }],
            bleed: true,
            inset: true,
            borderless: true,
            speedlines: true,
            fillColor: '#6d7380',
            customAssetId: 'ca_gp1',
            aiPromptTags: 'slash frame',
            aiDescription: '斜切冲击格',
            meta: { gpMeta: 2 },
            futureGuideKey: 'keep-guide',
          },
        ],
        anchors: [
          {
            id: 'aa1',
            kind: 'bubble',
            label: 'b',
            prompt: '',
            negativePrompt: '',
            x: 0.3,
            y: 0.3,
            enabled: true,
            bubbleShape: 'ellipse-mind',
            customAssetId: 'ca_aa1',
            aiPromptTags: 'mind bubble',
            meta: { aaMeta: 3 },
            futureAiAnchorKey: 'keep-aa',
          },
        ],
        breakoutZones: [
          { id: 'bz1', label: '破格', x: 0.2, y: 0.2, width: 0.3, height: 0.4, futureBzKey: 'keep-bz' },
        ],
      },
      bubbles: [
        {
          id: 'bu1',
          shape: 'soft',
          x: 0.5,
          y: 0.5,
          width: 0.2,
          height: 0.1,
          hasTail: true,
          tailX: 0.4,
          tailY: 0.6,
          text: 'hi',
          writingMode: 'horizontal',
          fontSize: 20,
          textColor: '#000',
          fillColor: '#fff',
          strokeColor: '#000',
          strokeWidth: 2,
          rotation: 0,
          customAssetId: 'ca_bu1',
          aiPromptTags: 'soft bubble',
          meta: { buMeta: 4 },
          futureBubbleKey: 'keep-bu',
        },
      ],
      texts: [
        { id: 't1', x: 0.5, y: 0.5, text: 'SFX', writingMode: 'horizontal', fontSize: 24, color: '#000', strokeColor: '#fff', rotation: 0, bold: true, meta: { tMeta: 5 }, futureTextKey: 'keep-t' },
      ],
      stickers: [
        { id: 's1', kind: 'sparkle', x: 0.3, y: 0.3, width: 0.1, height: 0.1, rotation: 0, color: '#fff', opacity: 0.8, meta: { sMeta: 6 }, futureStickerKey: 'keep-s' },
      ],
      imageLayers: [
        { id: 'i1', name: 'net', url: '/api/assets/x.png', x: 0.5, y: 0.5, width: 0.4, height: 0.4, rotation: 0, customAssetId: 'ca_i1', aiPromptTags: 'halftone texture', meta: { iMeta: 7 }, futureImageKey: 'keep-i' },
      ],
    };

    const normalized = normalizeComicDraft(raw) as unknown as Record<string, any>;
    expect(normalized.version).toBe(1);
    expect(normalized.schemaVersion).toBe(2);
    expect(normalized.meta).toEqual({ draftSource: 'plugin-x' });
    expect(normalized.futureDraftField).toEqual({ nested: true });

    expect(normalized.panels[0].customAssetId).toBe('ca_panel_1');
    expect(normalized.panels[0].meta).toEqual({ pMeta: 1 });
    expect(normalized.panels[0].futurePanelKey).toBe('ok');
    expect(normalized.panels[0].anchors[0].futureAnchorKey).toBe(true);
    expect(normalized.panels[0].anchors[0].meta).toEqual({ aMeta: 'v' });

    expect(normalized.aiPage.futureAiPageKey).toBe('keep-ai-page');
    expect(normalized.aiPage.guidePanels[0].bleed).toBe(true);
    expect(normalized.aiPage.guidePanels[0].inset).toBe(true);
    expect(normalized.aiPage.guidePanels[0].borderless).toBe(true);
    expect(normalized.aiPage.guidePanels[0].speedlines).toBe(true);
    expect(normalized.aiPage.guidePanels[0].fillColor).toBe('#6d7380');
    expect(normalized.aiPage.guidePanels[0].customAssetId).toBe('ca_gp1');
    expect(normalized.aiPage.guidePanels[0].aiPromptTags).toBe('slash frame');
    expect(normalized.aiPage.guidePanels[0].aiDescription).toBe('斜切冲击格');
    expect(normalized.aiPage.guidePanels[0].meta).toEqual({ gpMeta: 2 });
    expect(normalized.aiPage.guidePanels[0].futureGuideKey).toBe('keep-guide');

    expect(normalized.aiPage.anchors[0].bubbleShape).toBe('ellipse-mind');
    expect(normalized.aiPage.anchors[0].futureAiAnchorKey).toBe('keep-aa');
    expect(normalized.aiPage.breakoutZones[0].futureBzKey).toBe('keep-bz');

    expect(normalized.bubbles[0].futureBubbleKey).toBe('keep-bu');
    expect(normalized.texts[0].futureTextKey).toBe('keep-t');
    expect(normalized.stickers[0].futureStickerKey).toBe('keep-s');
    expect(normalized.imageLayers[0].futureImageKey).toBe('keep-i');
    expect(normalized.imageLayers[0].aiPromptTags).toBe('halftone texture');
  });
});
