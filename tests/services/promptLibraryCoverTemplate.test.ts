import { describe, expect, it } from 'vitest';
import {
  buildPromptLibraryCoverPrompt, compilePromptLibraryCoverRequest,
  getDefaultPromptLibraryCoverTemplate, promptLibraryCoverContent,
  validatePromptLibraryCoverTemplate, type PromptLibraryCoverTemplate,
} from '../../services/promptLibraryCoverTemplate';
import { createCombinationData } from '../../services/promptLibraryEntries';
import { createDefaultPromptLibraryTree } from '../../services/promptLibraryTree.mjs';
import type { CharacterParams, PromptChain } from '../../types';

const makeActor = (id: string, prompt: string, overrides: Partial<CharacterParams> = {}): CharacterParams => ({
  id,
  name: id,
  enabled: true,
  prompt,
  negativePrompt: '',
  x: 0.5,
  y: 0.5,
  ...overrides,
});

const makeFragment = (basePrompt: string, purposes?: string[], extraParams: Record<string, unknown> = {}): PromptChain => ({
  id: 'frag-1',
  name: '测试片段',
  type: 'preset',
  basePrompt,
  tags: [],
  params: {
    _collectedCategory: 'general',
    ...(purposes ? { _promptLibraryPurposes: purposes } : {}),
    ...extraParams,
  },
} as unknown as PromptChain);

const makeTemplate = (overrides: Partial<PromptLibraryCoverTemplate> = {}): PromptLibraryCoverTemplate => {
  const base = getDefaultPromptLibraryCoverTemplate();
  return {
    ...base,
    prompt: 'masterpiece, {character}, {content}',
    characterPrompt: '',
    ...overrides,
    params: {
      ...base.params,
      characters: [
        makeActor('lead', '1girl, silver hair, amber eyes'),
        makeActor('partner', '1boy, short black hair, blue eyes'),
      ],
      ...(overrides.params || {}),
    },
  };
};

it('默认模板把 {style} 换成恰好一个 {content}，并启用按用途自动适配与空镜默认模式', () => {
  const template = getDefaultPromptLibraryCoverTemplate();
  expect(template.prompt.split('{content}')).toHaveLength(2);
  expect(template.prompt).not.toContain('{style}');
  expect(template.autoAdaptByPurpose).toBe(true);
  expect(template.sceneCoverMode).toBe('empty');
  expect(() => validatePromptLibraryCoverTemplate(template)).not.toThrow();
});

it('片段用 basePrompt 填 {content}，条目负面不覆盖模板 UC', () => {
  const template = { ...getDefaultPromptLibraryCoverTemplate(), negativePrompt: 'template-uc', characterPrompt: '1girl' };
  const prompt = buildPromptLibraryCoverPrompt(template, 'soft light, outdoors');
  expect(prompt).toContain('soft light, outdoors');
  expect(prompt).toContain('1girl');
  expect(prompt).not.toContain('{content}');
});

it('组合把已填栏位正词拼进 {content}，空正文拒绝生成', () => {
  const combination = { id: 'combo', ...createCombinationData('夜景', {
    scene: { kind: 'scene', filled: true, text: 'night sky' },
    camera: { kind: 'camera', filled: true, text: 'from below' },
  }) } as PromptChain;
  expect(promptLibraryCoverContent(combination)).toBe('night sky, from below');
  expect(promptLibraryCoverContent({ id: 'empty', type: 'preset', basePrompt: '  ', tags: [], params: {} } as unknown as PromptChain)).toBe('');
  expect(() => buildPromptLibraryCoverPrompt(getDefaultPromptLibraryCoverTemplate(), '  ')).toThrow('还没有正文');
});

it('公共正向必须恰好一个 {content}，角色栏、适配开关、场景模式与多角色槽均受校验', () => {
  const template = getDefaultPromptLibraryCoverTemplate();
  expect(() => validatePromptLibraryCoverTemplate({ ...template, prompt: 'no placeholder' })).toThrow('{content}');
  expect(() => validatePromptLibraryCoverTemplate({ ...template, prompt: '{content} and {content}' })).toThrow('{content}');
  expect(() => validatePromptLibraryCoverTemplate({ ...template, characterPrompt: '{content}' })).toThrow('角色提示词');
  expect(() => validatePromptLibraryCoverTemplate({ ...template, autoAdaptByPurpose: 'yes' as unknown as boolean })).toThrow('自动适配');
  expect(() => validatePromptLibraryCoverTemplate({ ...template, sceneCoverMode: 'auto' as unknown as 'empty' })).toThrow('场景封面模式');
  expect(() => validatePromptLibraryCoverTemplate({
    ...template,
    params: { ...template.params, characters: 'bad' as unknown as CharacterParams[] },
  })).toThrow('角色提示词列表');
  expect(() => validatePromptLibraryCoverTemplate({
    ...template,
    params: {
      ...template.params,
      characters: Array.from({ length: 7 }, (_, i) => makeActor(`c${i}`, `1girl, tag${i}`)),
    },
  })).toThrow('6');
  expect(() => validatePromptLibraryCoverTemplate({
    ...template,
    params: { ...template.params, characters: [makeActor('c1', '1girl, {content}')] },
  })).toThrow('替换位');
  expect(() => validatePromptLibraryCoverTemplate({
    ...template,
    params: { ...template.params, characters: [makeActor('c1', '1girl', { negativePrompt: '{character}' })] },
  })).toThrow('替换位');
  expect(() => validatePromptLibraryCoverTemplate({
    ...template,
    params: { ...template.params, characters: [makeActor('c1', 'a'.repeat(32_001))] },
  })).toThrow('角色提示词列表');
  expect(() => validatePromptLibraryCoverTemplate({
    ...template,
    params: {
      ...template.params,
      characters: Array.from({ length: 6 }, (_, i) => makeActor(`c${i}`, `1girl, tag${i}`)),
    },
  })).not.toThrow();
});

describe('compilePromptLibraryCoverRequest', () => {
  it('覆盖全部 7 类单用途片段的底板与角色槽编译', () => {
    const template = makeTemplate();

    // 1. 纯 appearance：撤掉演员、不强塞衣服、无背景词时补素背景与半身像，且不误伤瞳色/发色词
    const appearanceNoBg = compilePromptLibraryCoverRequest(
      template,
      makeFragment('1girl, sky blue eyes, forest green hair, pointed ears', ['appearance']),
    );
    expect(appearanceNoBg.params.characters).toEqual([]);
    expect(appearanceNoBg.prompt).toBe('masterpiece, 1girl, sky blue eyes, forest green hair, pointed ears, simple clean neutral background, upper body portrait');
    expect(appearanceNoBg.prompt).not.toContain('{character}');
    expect(appearanceNoBg.prompt).not.toContain(', ,');

    // 纯 appearance 正文已带背景词时不重复补背景
    const appearanceWithBg = compilePromptLibraryCoverRequest(
      template,
      makeFragment('1girl, red hair, white background', ['appearance']),
    );
    expect(appearanceWithBg.params.characters).toEqual([]);
    expect(appearanceWithBg.prompt).toBe('masterpiece, 1girl, red hair, white background');

    // 2. 纯 clothing：仅用主角槽 + 全身立绘素棚底板
    const clothing = compilePromptLibraryCoverRequest(template, makeFragment('gothic lolita dress', ['clothing']));
    expect(clothing.params.characters).toHaveLength(1);
    expect(clothing.params.characters?.[0].prompt).toBe('1girl, silver hair, amber eyes');
    expect(clothing.prompt).toBe('masterpiece, full body standing pose, simple clean studio background, gothic lolita dress');

    // 3. 纯 pose：仅用主角槽 + 素背景
    const pose = compilePromptLibraryCoverRequest(template, makeFragment('sitting on chair, looking back', ['pose']));
    expect(pose.params.characters).toHaveLength(1);
    expect(pose.params.characters?.[0].id).toBe('lead');
    expect(pose.prompt).toBe('masterpiece, simple clean neutral background, sitting on chair, looking back');

    // 4. 含 interaction：>=2 有效演员时使用原生多角色槽；不足 2 人时清空不硬塞单人
    const interactionMulti = compilePromptLibraryCoverRequest(template, makeFragment('holding hands, back to back', ['interaction']));
    expect(interactionMulti.params.characters?.map(c => c.id)).toEqual(['lead', 'partner']);
    expect(interactionMulti.prompt).toBe('masterpiece, simple clean neutral background, holding hands, back to back');

    const singleActorTemplate = makeTemplate({
      params: { ...getDefaultPromptLibraryCoverTemplate().params, characters: [makeActor('lead', '1girl, solo')] },
    });
    const interactionSingle = compilePromptLibraryCoverRequest(singleActorTemplate, makeFragment('holding hands', ['interaction']));
    expect(interactionSingle.params.characters).toEqual([]);
    expect(interactionSingle.prompt).toBe('masterpiece, simple clean neutral background, holding hands');

    // 5. 纯 place：默认 empty 清场空镜 vs with-lead 带主角背影参照
    const placeEmpty = compilePromptLibraryCoverRequest(
      makeTemplate({ sceneCoverMode: 'empty' }),
      makeFragment('ancient stone shrine in autumn woods', ['place']),
    );
    expect(placeEmpty.params.characters).toEqual([]);
    expect(placeEmpty.prompt).toBe('masterpiece, no humans, scenery, wide atmospheric view, ancient stone shrine in autumn woods');

    const placeWithLead = compilePromptLibraryCoverRequest(
      makeTemplate({ sceneCoverMode: 'with-lead' }),
      makeFragment('ancient stone shrine in autumn woods', ['place']),
    );
    expect(placeWithLead.params.characters).toHaveLength(1);
    expect(placeWithLead.params.characters?.[0].id).toBe('lead');
    expect(placeWithLead.prompt).toBe('masterpiece, wide scenic view, solitary figure from behind as scale reference, ancient stone shrine in autumn woods');

    // 6. 纯 atmosphere：带主角 + 极简石材建筑底板
    const atmosphere = compilePromptLibraryCoverRequest(template, makeFragment('golden hour, volumetric light', ['atmosphere']));
    expect(atmosphere.params.characters).toHaveLength(1);
    expect(atmosphere.params.characters?.[0].id).toBe('lead');
    expect(atmosphere.prompt).toBe('masterpiece, minimal stone architectural backdrop, golden hour, volumetric light');

    // 7. 纯 camera：带主角 + 极简建筑空间底板
    const camera = compilePromptLibraryCoverRequest(template, makeFragment('dutch angle, low angle shot', ['camera']));
    expect(camera.params.characters).toHaveLength(1);
    expect(camera.params.characters?.[0].id).toBe('lead');
    expect(camera.prompt).toBe('masterpiece, minimal architectural space backdrop, dutch angle, low angle shot');
  });

  it('无显式用途标签时可依据目录树推导用途', () => {
    const tree = createDefaultPromptLibraryTree();
    const fragment = makeFragment('maid outfit', undefined, { _promptLibraryDirectoryIds: ['person-wardrobe'] });
    const compiled = compilePromptLibraryCoverRequest(makeTemplate(), fragment, tree);
    expect(compiled.params.characters).toHaveLength(1);
    expect(compiled.prompt).toContain('full body standing pose, simple clean studio background, maid outfit');
  });

  it('组合与多用途混合条目按是否缺人、是否含场景智能补位', () => {
    const template = makeTemplate();

    // 已含 appearance 的组合：撤掉默认演员，直接拼正文
    const fullCombo = {
      id: 'combo-full',
      ...createCombinationData('完整人设', {
        'purpose:appearance': { kind: 'purpose:appearance', scope: 'character', filled: true, text: '1girl, blonde hair' },
        'purpose:clothing': { kind: 'purpose:clothing', scope: 'character', filled: true, text: 'school uniform' },
        'purpose:place': { kind: 'purpose:place', scope: 'global', filled: true, text: 'classroom' },
      }),
    } as PromptChain;
    const compiledFull = compilePromptLibraryCoverRequest(template, fullCombo);
    expect(compiledFull.params.characters).toEqual([]);
    expect(compiledFull.prompt).toBe('masterpiece, 1girl, blonde hair, school uniform, classroom');

    // 已含 interaction 的组合：撤掉默认演员，直接拼正文
    const interactionCombo = {
      id: 'combo-interaction',
      ...createCombinationData('双人场景', {
        'purpose:interaction': { kind: 'purpose:interaction', scope: 'global', filled: true, text: 'two girls sharing umbrella' },
        'purpose:place': { kind: 'purpose:place', scope: 'global', filled: true, text: 'rainy street' },
      }),
    } as PromptChain;
    const compiledInteractionCombo = compilePromptLibraryCoverRequest(template, interactionCombo);
    expect(compiledInteractionCombo.params.characters).toEqual([]);
    expect(compiledInteractionCombo.prompt).toBe('masterpiece, two girls sharing umbrella, rainy street');

    // 缺人半成品组合（服饰 + 动作，缺外貌/互动）：自动补主角槽，直接拼正文
    const halfCombo = {
      id: 'combo-half',
      ...createCombinationData('穿搭姿势', {
        'purpose:clothing': { kind: 'purpose:clothing', scope: 'character', filled: true, text: 'red kimono' },
        'purpose:pose': { kind: 'purpose:pose', scope: 'character', filled: true, text: 'holding folding fan' },
      }),
    } as PromptChain;
    const compiledHalf = compilePromptLibraryCoverRequest(template, halfCombo);
    expect(compiledHalf.params.characters).toHaveLength(1);
    expect(compiledHalf.params.characters?.[0].id).toBe('lead');
    expect(compiledHalf.prompt).toBe('masterpiece, red kimono, holding folding fan');

    // 仅场景 + 镜头组合：empty 模式清场补 no humans, scenery；with-lead 模式带主角
    const sceneCombo = {
      id: 'combo-scene',
      ...createCombinationData('夜景', {
        scene: { kind: 'scene', filled: true, text: 'night sky' },
        camera: { kind: 'camera', filled: true, text: 'from below' },
      }),
    } as PromptChain;
    const compiledSceneEmpty = compilePromptLibraryCoverRequest(makeTemplate({ sceneCoverMode: 'empty' }), sceneCombo);
    expect(compiledSceneEmpty.params.characters).toEqual([]);
    expect(compiledSceneEmpty.prompt).toBe('masterpiece, no humans, scenery, night sky, from below');

    const compiledSceneLead = compilePromptLibraryCoverRequest(makeTemplate({ sceneCoverMode: 'with-lead' }), sceneCombo);
    expect(compiledSceneLead.params.characters).toHaveLength(1);
    expect(compiledSceneLead.prompt).toBe('masterpiece, night sky, from below');

    // 仅光影 + 镜头混合（不含 place/clothing/pose）：带主角直接拼正文
    const moodCamera = makeFragment('rim lighting, close-up', ['atmosphere', 'camera']);
    const compiledMoodCamera = compilePromptLibraryCoverRequest(template, moodCamera);
    expect(compiledMoodCamera.params.characters).toHaveLength(1);
    expect(compiledMoodCamera.prompt).toBe('masterpiece, rim lighting, close-up');
  });

  it('无用途标记、旧 characterPrompt 兼容、空演员素模兜底与开关关闭回退均正确工作', () => {
    // 无用途标记 + 配置了演员 -> 保留主角；无演员 -> 不强塞素模
    const unmarked = makeFragment('mysterious glowing orb');
    const unmarkedWithActor = compilePromptLibraryCoverRequest(makeTemplate(), unmarked);
    expect(unmarkedWithActor.params.characters?.map(c => c.id)).toEqual(['lead']);
    expect(unmarkedWithActor.prompt).toBe('masterpiece, mysterious glowing orb');

    const noActorTemplate = makeTemplate({
      characterPrompt: '',
      params: { ...getDefaultPromptLibraryCoverTemplate().params, characters: [] },
    });
    const unmarkedNoActor = compilePromptLibraryCoverRequest(noActorTemplate, unmarked);
    expect(unmarkedNoActor.params.characters).toEqual([]);

    // 空演员时，需要单人模特的用途回退中性素模 1girl, solo
    const fallbackLead = compilePromptLibraryCoverRequest(noActorTemplate, makeFragment('trench coat', ['clothing']));
    expect(fallbackLead.params.characters).toHaveLength(1);
    expect(fallbackLead.params.characters?.[0].prompt).toBe('1girl, solo');

    // 旧 characterPrompt 兼容（当 params.characters 无有效启用角色时回退为单人主角）
    const legacyTemplate = makeTemplate({
      characterPrompt: '1girl, twin tails, green eyes',
      params: {
        ...getDefaultPromptLibraryCoverTemplate().params,
        characters: [makeActor('disabled', '1boy', { enabled: false })],
      },
    });
    const legacyCompiled = compilePromptLibraryCoverRequest(legacyTemplate, makeFragment('jumping joyfully', ['pose']));
    expect(legacyCompiled.params.characters).toHaveLength(1);
    expect(legacyCompiled.params.characters?.[0].prompt).toBe('1girl, twin tails, green eyes');
    expect(legacyCompiled.prompt).toBe('masterpiece, simple clean neutral background, jumping joyfully');

    // autoAdaptByPurpose === false 时保持旧拼接与原 params.characters，且深拷贝不污染原模板
    const disabledAdaptTemplate = makeTemplate({
      autoAdaptByPurpose: false,
      prompt: 'masterpiece, {character}, {content}',
      characterPrompt: '1girl, legacy',
    });
    const originalCharactersSnapshot = structuredClone(disabledAdaptTemplate.params.characters);
    const disabledCompiled = compilePromptLibraryCoverRequest(disabledAdaptTemplate, makeFragment('forest', ['place']));
    expect(disabledCompiled.prompt).toBe('masterpiece, 1girl, legacy, forest');
    expect(disabledCompiled.params.characters).toEqual(originalCharactersSnapshot);
    disabledCompiled.params.characters![0].prompt = 'mutated';
    expect(disabledAdaptTemplate.params.characters![0].prompt).toBe('1girl, silver hair, amber eyes');
  });
});
