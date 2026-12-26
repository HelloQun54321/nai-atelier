// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import {
  COMIC_BUBBLE_SHAPE_PROMPT_MAP as REEXPORTED_BUBBLE_MAP,
  buildComicPanelGenerationInput,
  evaluateAnchorGuard,
} from '../../services/comic/comicPromptBuilder';
import {
  assembleV5TextSafePrompt,
  cleanCommaList,
  COMIC_AI_BUBBLE_ANTI_SPLIT_NEGATIVE_TAGS,
  COMIC_AI_BUBBLE_ANTI_SPLIT_POSITIVE_TAGS,
  COMIC_AI_BUBBLE_EMPTY_GLOBAL_NEGATIVE_TAGS,
  COMIC_BUBBLE_SHAPE_PROMPT_MAP,
  COMIC_CLEAN_VECTOR_NEGATIVE_TAGS,
  COMIC_CLEAN_VECTOR_POSITIVE_TAGS,
  COMIC_EMPTY_BUBBLE_CAPTION,
  COMIC_EMPTY_BUBBLE_NEGATIVE_TAGS,
  registerComicBubbleShapePromptTags,
  resolveComicBubblePromptTags,
  resolveComicQualityPreset,
  resolveComicTailDirection,
} from '../../services/comic/comicPromptShared';
import { createInitialComicDraft } from '../../services/comic/comicGeometry';
import { normalizeComicDraft } from '../../services/comic/comicStorage';
import {
  buildComicStoryboardSystemPrompt,
  buildComicStoryboardUserMessage,
  parseComicStoryboardResponse,
} from '../../services/comic/comicStoryboardAgent.mjs';
import type { ComicAnchor, ComicBubbleShape } from '../../services/comic/comicTypes';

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

const makeAnchor = (overrides: Partial<ComicAnchor> & { id: string }): ComicAnchor => ({
  kind: 'character',
  label: overrides.id,
  prompt: '',
  negativePrompt: '',
  x: 0.5,
  y: 0.5,
  enabled: true,
  ...overrides,
});

describe('comicPromptShared 12-shape map & bubble appearance recipe', () => {
  it('maps all 12 built-in bubble shapes with black outline + solid white fill and supports extensible registration', () => {
    expect(Object.keys(COMIC_BUBBLE_SHAPE_PROMPT_MAP).sort()).toEqual([...ALL_12_BUBBLE_SHAPES].sort());
    expect(REEXPORTED_BUBBLE_MAP).toBe(COMIC_BUBBLE_SHAPE_PROMPT_MAP);

    for (const shape of ALL_12_BUBBLE_SHAPES) {
      const tags = COMIC_BUBBLE_SHAPE_PROMPT_MAP[shape];
      expect(tags).toContain('black outline, solid white fill');
      expect(resolveComicBubblePromptTags({ shape })).toBe(tags);
    }

    // 未知形状兜底同样带黑描边白底
    expect(resolveComicBubblePromptTags({ shape: 'unknown-legacy-bubble' })).toBe(
      'speech bubble, black outline, solid white fill',
    );

    // 支持动态注册新形状提示词
    registerComicBubbleShapePromptTags('custom-neon-hex', 'hexagonal speech bubble, glowing border');
    expect(resolveComicBubblePromptTags({ shape: 'custom-neon-hex' })).toBe(
      'hexagonal speech bubble, glowing border',
    );
  });

  it('keeps V5 Text: clause strictly at the end and cleans comma lists', () => {
    expect(assembleV5TextSafePrompt(['crimson coat, Text: HI', 'monochrome'], { explicitText: 'WAIT' })).toBe(
      'crimson coat, monochrome\nText: HI\nText: WAIT',
    );
    expect(cleanCommaList('  a , ,  b   c , ')).toBe('a, b c');
  });

  it('仅剥离整句配对引号，保留正文引号、逗号和空行', () => {
    expect(assembleV5TextSafePrompt(['speech bubble, Text: “今晚\r\n\r\n月亮, 真美”'], {
      explicitText: '"今晚\n\n月亮, 真美"',
    })).toBe('speech bubble\nText: 今晚\n\n月亮, 真美');
    expect(assembleV5TextSafePrompt([], { explicitText: 'Text: “他说"好"。”' })).toBe('Text: 他说"好"。');
    expect(assembleV5TextSafePrompt([], { explicitText: '“没说完' })).toBe('Text: “没说完');
    expect(assembleV5TextSafePrompt([], { explicitText: '"不成对”' })).toBe('Text: "不成对”');
  });

  it('only strips quality preset no-text when ai-bubble has dialogue text', () => {
    expect(resolveComicQualityPreset('standard', 'ai-bubble', true)).toEqual({
      qualityPresetId: 'none',
      extraQualityTags: 'very aesthetic, masterpiece',
    });
    expect(resolveComicQualityPreset('light', 'ai-bubble', true)).toEqual({
      qualityPresetId: 'none',
      extraQualityTags: 'very aesthetic, amazing quality',
    });
    expect(resolveComicQualityPreset('standard', 'ai-bubble', false)).toEqual({
      qualityPresetId: 'standard',
      extraQualityTags: '',
    });
    expect(resolveComicQualityPreset('standard', 'clean-vector', false)).toEqual({
      qualityPresetId: 'standard',
      extraQualityTags: '',
    });
  });
});

describe('clean-vector 模式：压死爆泡，忽略气泡锚点，不再注入黑白模式', () => {
  it('adds no speech bubbles/no text framing + negative and ignores bubble anchors in slots & guard', () => {
    const draft = createInitialComicDraft('single-splash');
    draft.dialogueMode = 'clean-vector';
    draft.globalBasePrompt = 'crimson coat, forest';
    draft.panels[0].anchors = [
      makeAnchor({ id: 'hero', kind: 'character', prompt: '1girl, crimson coat, laughing' }),
      makeAnchor({ id: 'b1', kind: 'bubble', prompt: 'ignore me', x: 0.3, y: 0.2 }),
      makeAnchor({ id: 'b2', kind: 'bubble', prompt: 'ignore me too', x: 0.6, y: 0.2 }),
    ];

    const compiled = buildComicPanelGenerationInput(draft, draft.panels[0]);
    expect(compiled.prompt).toContain(COMIC_CLEAN_VECTOR_POSITIVE_TAGS);
    expect(compiled.prompt).toContain('crimson coat');
    expect(compiled.negative).toContain(COMIC_CLEAN_VECTOR_NEGATIVE_TAGS);
    expect(compiled.prompt).not.toContain('Text:');
    expect(compiled.params.characters).toHaveLength(1);
    expect(compiled.params.characters?.[0].id).toBe('hero');
    expect(compiled.guard.activeCount).toBe(1);
    expect(evaluateAnchorGuard(draft.panels[0].anchors, 'clean-vector').activeCount).toBe(1);
  });

  it('does not force monochrome framing or strip color words even when legacy colorMode=monochrome is present', () => {
    const draft = createInitialComicDraft('single-splash');
    draft.colorMode = 'monochrome';
    draft.globalBasePrompt = 'blue sky, crimson coat, colorful festival';
    draft.panels[0].anchors = [
      makeAnchor({ id: 'hero', kind: 'character', prompt: '1girl, crimson coat, blue eyes' }),
    ];

    const compiled = buildComicPanelGenerationInput(draft, draft.panels[0]);
    expect(compiled.prompt).toContain('crimson coat');
    expect(compiled.params.characters?.[0]?.prompt).toContain('blue eyes');
    expect(compiled.prompt).not.toContain('monochrome, greyscale, manga, screentone');
    expect(compiled.negative).not.toContain('vibrant colors');
  });
});

describe('ai-bubble 模式：空泡 / 含字 / 混合 / 抗裂格 / 尾巴自动定向', () => {
  it('computes 8-way tail direction from nearest speaker anchor', () => {
    expect(resolveComicTailDirection({ x: 0.5, y: 0.3 }, { x: 0.3, y: 0.6 })).toBe('down-left');
    expect(resolveComicTailDirection({ x: 0.5, y: 0.3 }, { x: 0.7, y: 0.6 })).toBe('down-right');
    expect(resolveComicTailDirection({ x: 0.5, y: 0.2 }, { x: 0.5, y: 0.7 })).toBe('down');
    expect(resolveComicTailDirection({ x: 0.3, y: 0.3 }, { x: 0.6, y: 0.3 })).toBe('right');
    expect(resolveComicTailDirection({ x: 0.6, y: 0.3 }, { x: 0.3, y: 0.3 })).toBe('left');
    expect(resolveComicTailDirection({ x: 0.5, y: 0.6 }, { x: 0.3, y: 0.3 })).toBe('up-left');
    expect(resolveComicTailDirection({ x: 0.5, y: 0.2 }, undefined)).toBeUndefined();
  });

  it('empty bubble recipe: blank bubble prompt + slot/global text negatives + anti-split, keeps quality preset', () => {
    const draft = createInitialComicDraft('single-splash');
    draft.dialogueMode = 'ai-bubble';
    draft.qualityPresetId = 'standard';
    draft.panels[0].anchors = [
      makeAnchor({ id: 'hero', kind: 'character', prompt: '1girl standing', x: 0.3, y: 0.7 }),
      makeAnchor({
        id: 'b1',
        kind: 'bubble',
        label: '空泡',
        prompt: 'light ink splatter',
        x: 0.6,
        y: 0.3,
        bubbleShape: 'oval',
        bubbleText: '   ',
      }),
    ];

    const compiled = buildComicPanelGenerationInput(draft, draft.panels[0]);
    expect(compiled.prompt).toContain(COMIC_AI_BUBBLE_ANTI_SPLIT_POSITIVE_TAGS);
    expect(compiled.prompt).not.toContain('Text:');

    expect(compiled.negative).toContain(COMIC_AI_BUBBLE_ANTI_SPLIT_NEGATIVE_TAGS);
    expect(compiled.negative).toContain(COMIC_AI_BUBBLE_EMPTY_GLOBAL_NEGATIVE_TAGS);
    expect(compiled.params.qualityPresetId).toBe('standard');

    const bubbleSlot = compiled.params.characters?.find(c => c.id === 'b1');
    expect(bubbleSlot?.prompt).toContain(COMIC_BUBBLE_SHAPE_PROMPT_MAP.oval);
    expect(bubbleSlot?.prompt).toContain(COMIC_EMPTY_BUBBLE_CAPTION);
    expect(bubbleSlot?.prompt).toContain('speech bubble tail pointing down-left toward speaker');
    expect(bubbleSlot?.negativePrompt).toContain(COMIC_EMPTY_BUBBLE_NEGATIVE_TAGS);
  });

  it('text bubble recipe: V5 Text protocol, stripped no-text quality preset, no global text negative', () => {
    const draft = createInitialComicDraft('single-splash');
    draft.dialogueMode = 'ai-bubble';
    draft.qualityPresetId = 'standard';
    draft.panels[0].anchors = [
      makeAnchor({ id: 'hero', kind: 'character', prompt: '1girl waving', x: 0.5, y: 0.7 }),
      makeAnchor({
        id: 'b1',
        kind: 'bubble',
        label: '对白',
        prompt: '',
        x: 0.5,
        y: 0.3,
        bubbleShape: 'shout',
        bubbleText: '  Hello!  ',
      }),
    ];

    const compiled = buildComicPanelGenerationInput(draft, draft.panels[0]);
    expect(compiled.prompt).toContain(COMIC_AI_BUBBLE_ANTI_SPLIT_POSITIVE_TAGS);
    expect(compiled.prompt).toContain('very aesthetic, masterpiece');
    expect(compiled.prompt).not.toContain('Text: Hello!');
    expect(compiled.negative).toContain(COMIC_AI_BUBBLE_ANTI_SPLIT_NEGATIVE_TAGS);
    expect(compiled.negative).not.toContain('speech text');
    expect(compiled.params.qualityPresetId).toBe('none');

    const bubbleSlot = compiled.params.characters?.find(c => c.id === 'b1');
    expect(bubbleSlot?.prompt).toContain(COMIC_BUBBLE_SHAPE_PROMPT_MAP.shout);
    expect(bubbleSlot?.prompt).toContain('speech bubble tail pointing down toward speaker');
    expect(bubbleSlot?.prompt.endsWith('Text: Hello!')).toBe(true);
  });

  it('mixed bubbles: text bubble enables global Text protocol while empty bubble keeps its own text negative', () => {
    const draft = createInitialComicDraft('single-splash');
    draft.dialogueMode = 'ai-bubble';
    draft.qualityPresetId = 'standard';
    draft.panels[0].anchors = [
      makeAnchor({ id: 'hero', kind: 'character', prompt: '1girl', x: 0.2, y: 0.8 }),
      makeAnchor({
        id: 'b-text',
        kind: 'bubble',
        label: '含字',
        prompt: '',
        x: 0.4,
        y: 0.25,
        bubbleShape: 'rounded',
        bubbleText: 'Run!',
      }),
      makeAnchor({
        id: 'b-empty',
        kind: 'bubble',
        label: '空泡',
        prompt: '',
        x: 0.7,
        y: 0.55,
        bubbleShape: 'thought',
        bubbleText: '',
      }),
    ];

    const compiled = buildComicPanelGenerationInput(draft, draft.panels[0]);
    expect(compiled.prompt).toContain('very aesthetic, masterpiece');
    expect(compiled.negative).not.toContain('speech text');
    expect(compiled.params.qualityPresetId).toBe('none');
    expect(compiled.params.characters).toHaveLength(3);

    const textSlot = compiled.params.characters?.find(c => c.id === 'b-text');
    expect(textSlot?.prompt).toContain(COMIC_BUBBLE_SHAPE_PROMPT_MAP.rounded);
    expect(textSlot?.prompt.endsWith('Text: Run!')).toBe(true);

    const emptySlot = compiled.params.characters?.find(c => c.id === 'b-empty');
    expect(emptySlot?.prompt).toContain(COMIC_BUBBLE_SHAPE_PROMPT_MAP.thought);
    expect(emptySlot?.prompt).toContain(COMIC_EMPTY_BUBBLE_CAPTION);
    expect(emptySlot?.negativePrompt).toContain(COMIC_EMPTY_BUBBLE_NEGATIVE_TAGS);
  });

  it('omits tail direction when no character anchor is present and avoids palette-shaped color outline words', () => {
    const draft = createInitialComicDraft('single-splash');
    draft.dialogueMode = 'ai-bubble';
    draft.panels[0].anchors = [
      makeAnchor({ id: 'scene', kind: 'scene', prompt: 'sunset sky', x: 0.5, y: 0.5 }),
      makeAnchor({ id: 'b1', kind: 'bubble', label: '空泡', prompt: '', x: 0.5, y: 0.3, bubbleShape: 'soft' }),
    ];

    const compiled = buildComicPanelGenerationInput(draft, draft.panels[0]);
    const bubbleSlot = compiled.params.characters?.find(c => c.id === 'b1');
    expect(bubbleSlot?.prompt).not.toContain('speech bubble tail pointing');
    expect(bubbleSlot?.prompt).not.toContain('white opaque');
    expect(bubbleSlot?.prompt).toContain('black outline, solid white fill');
  });
});

describe('旧数据迁移与扩展字段保留（comicStorage）', () => {
  it('migrates empty-bubble/ai-text to ai-bubble and ai-page drafts to single-canvas panels preserving legacy full-page image', () => {
    const base = createInitialComicDraft();
    const raw = {
      ...base,
      version: 1,
      dialogueMode: 'empty-bubble',
      colorMode: 'monochrome',
      creationMode: 'ai-page',
      panels: [],
      aiPage: {
        ...base.aiPage,
        generatedPageImage: { url: '/api/assets/legacy-page.png', width: 1080, height: 1920 },
      },
    };

    const migrated = normalizeComicDraft(raw);
    expect(migrated.dialogueMode).toBe('ai-bubble');
    expect(migrated.creationMode).toBe('manual');
    expect(migrated.colorMode).toBe('monochrome');
    expect(migrated.panels).toHaveLength(1);
    expect(migrated.panels[0].bleed).toBe(true);
    expect(migrated.panels[0].borderWidth).toBe(0);
    expect(migrated.panels[0].image).toMatchObject({
      url: '/api/assets/legacy-page.png',
      width: 1080,
      height: 1920,
      offsetX: 0,
      offsetY: 0,
      scale: 1,
    });

    expect(normalizeComicDraft({ ...base, version: 1, dialogueMode: 'ai-text' }).dialogueMode).toBe('ai-bubble');
    expect(normalizeComicDraft({ ...base, version: 1, dialogueMode: 'whatever' }).dialogueMode).toBe('clean-vector');
    // 旧默认底色 #f8fafc 统一归一到 #ffffff
    expect(normalizeComicDraft({ ...base, version: 1, backgroundColor: '#f8fafc' }).backgroundColor).toBe('#ffffff');
  });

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

describe('comicStoryboardAgent polygon/style preservation', () => {
  it('teaches all 12 bubble shapes and two-tier ai-bubble constraints in storyboard prompts', () => {
    const sys = buildComicStoryboardSystemPrompt();
    for (const shape of ALL_12_BUBBLE_SHAPES) {
      expect(sys).toContain(shape);
    }
    expect(sys).toContain('dialogueMode 为 ai-bubble');
    expect(sys).toContain('clean-vector');
    expect(sys).toContain('y ∈ [0.15, 0.35]');

    const aiBubbleMsg = buildComicStoryboardUserMessage({
      storyPrompt: '主角怒吼冲锋',
      dialogueMode: 'ai-bubble',
    });
    expect(aiBubbleMsg).toContain('ai-bubble');
    expect(aiBubbleMsg).toContain('y ∈ [0.15, 0.35]');

    const cleanVectorMsg = buildComicStoryboardUserMessage({
      storyPrompt: '主角怒吼冲锋',
      dialogueMode: 'clean-vector',
    });
    expect(cleanVectorMsg).toContain('clean-vector');
    expect(cleanVectorMsg).not.toContain('bubbleText 留空');
  });

  it('preserves locked panel geometry/style/meta, supports non-locked points, all 12 shapes, and dialogue-mode bubble filtering', () => {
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
          aiPromptTags: 'psychological double border bubble',
          meta: { source: 'ai' },
        },
      ],
    });

    const parsedLocked = parseComicStoryboardResponse(rawLocked, {
      dialogueMode: 'ai-bubble',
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
    }), { dialogueMode: 'ai-bubble', preserveExistingLayout: false });
    expect(nonLocked.guidePanels[0].points).toEqual(poly);
    expect(nonLocked.anchors[0].bubbleShape).toBe('harsh');

    // clean-vector 档位下解析结果必须剔除全部气泡锚点
    const cleanVector = parseComicStoryboardResponse(rawLocked, {
      dialogueMode: 'clean-vector',
      preserveExistingLayout: false,
    });
    expect(cleanVector.anchors.some(anchor => anchor.kind === 'bubble')).toBe(false);
  });
});
