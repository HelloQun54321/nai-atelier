import { describe, expect, it } from 'vitest';
import {
  buildCharacterCopyChainData,
  CHARACTER_CATALOG_MARKER,
  composeCharacterCopyPrompts,
  getCharacterCopyMeta,
  getCharacterCopyParts,
  getCharacterParentRef,
  indexCharacterCopies,
  isCatalogOverrideCharacter,
  isCustomCharacterChain,
  normalizeCharacterCatalogKey,
  type CharacterCopyPart,
} from '../../services/characterCopies';
import {
  compilePromptLibraryCoverRequest,
  getDefaultPromptLibraryCoverTemplate,
  promptLibraryCoverContent,
  type PromptLibraryCoverTemplate,
} from '../../services/promptLibraryCoverTemplate';
import type { CharacterParams, NAIParams, PromptChain } from '../../types';

const makeChain = (overrides: Partial<PromptChain> & { id: string }): PromptChain => ({
  userId: 'u1',
  type: 'character',
  name: overrides.id,
  description: '',
  tags: [],
  basePrompt: '',
  negativePrompt: '',
  modules: [],
  params: {} as NAIParams,
  createdAt: 1000,
  updatedAt: 1000,
  ...overrides,
});

const makeActor = (id: string, prompt: string): CharacterParams => ({
  id,
  name: id,
  enabled: true,
  prompt,
  negativePrompt: '',
  x: 0.5,
  y: 0.5,
});

const makeCoverTemplate = (overrides: Partial<PromptLibraryCoverTemplate> = {}): PromptLibraryCoverTemplate => {
  const base = getDefaultPromptLibraryCoverTemplate();
  return {
    ...base,
    prompt: 'masterpiece, {character}, {content}, soft lighting',
    characterPrompt: '1girl, legacy lead actor',
    negativePrompt: 'lowres, bad anatomy',
    ...overrides,
    params: {
      ...base.params,
      characters: [
        makeActor('lead', '1girl, silver hair, amber eyes'),
        makeActor('partner', '1boy, black hair'),
      ],
      ...(overrides.params || {}),
    },
  };
};

describe('normalizeCharacterCatalogKey', () => {
  it('统一大小写、首尾空格、全角字符与下划线/多空格差异', () => {
    expect(normalizeCharacterCatalogKey('2b (nier:automata)')).toBe('2b (nier:automata)');
    expect(normalizeCharacterCatalogKey('2b_(nier:automata)')).toBe('2b (nier:automata)');
    expect(normalizeCharacterCatalogKey('  2B___ (Nier:Automata)  ')).toBe('2b (nier:automata)');
    expect(normalizeCharacterCatalogKey('２Ｂ_(Ｎｉｅｒ:Ａｕｔｏｍａｔａ)')).toBe('2b (nier:automata)');
  });
});

describe('isCatalogOverrideCharacter / isCustomCharacterChain', () => {
  it('准确区分词库覆写、自定义角色与其他类型链', () => {
    const override = makeChain({ id: 'ov', tags: [CHARACTER_CATALOG_MARKER, '常用'] });
    const custom = makeChain({ id: 'oc', tags: ['原创'] });
    const style = makeChain({ id: 'st', type: 'style' });

    expect(isCatalogOverrideCharacter(override)).toBe(true);
    expect(isCustomCharacterChain(override)).toBe(false);

    expect(isCatalogOverrideCharacter(custom)).toBe(false);
    expect(isCustomCharacterChain(custom)).toBe(true);

    expect(isCatalogOverrideCharacter(style)).toBe(false);
    expect(isCustomCharacterChain(style)).toBe(false);
  });
});

describe('getCharacterParentRef / getCharacterCopyParts / getCharacterCopyMeta', () => {
  it('兼容旧自定义角色并容错忽略损坏数据', () => {
    const legacy = makeChain({ id: 'legacy', basePrompt: '1girl, bob cut' });
    expect(getCharacterParentRef(legacy)).toBeNull();
    expect(getCharacterCopyParts(legacy)).toEqual([]);
    expect(getCharacterCopyMeta(legacy)).toEqual({
      parent: null,
      baseTag: '',
      includeParentPrompt: true,
      parts: [],
      extraPrompt: '',
    });

    const malformed = makeChain({
      id: 'bad',
      params: {
        _characterParentType: 'invalid',
        _characterParentId: '2b',
        _characterParts: [null, 42, { kind: 'unknown' }, { id: 'p1', kind: 'custom', label: '服装', prompt: 'black dress', purpose: 'clothing' }],
      } as unknown as NAIParams,
    });
    expect(getCharacterParentRef(malformed)).toBeNull();
    expect(getCharacterCopyParts(malformed)).toEqual([
      { id: 'p1', kind: 'custom', label: '服装', prompt: 'black dress', purpose: 'clothing' },
    ]);
  });

  it('读取 catalog 副本缺省 _characterBaseTag 时回退母角色 id', () => {
    const copy = makeChain({
      id: 'c1',
      params: {
        _characterParentType: 'catalog',
        _characterParentId: '2b_(nier:automata)',
        _characterParentLabel: '2B',
      } as unknown as NAIParams,
    });
    const meta = getCharacterCopyMeta(copy);
    expect(meta.parent).toEqual({ type: 'catalog', id: '2b_(nier:automata)', label: '2B' });
    expect(meta.baseTag).toBe('2b_(nier:automata)');
    expect(meta.includeParentPrompt).toBe(true);
  });
});

describe('composeCharacterCopyPrompts', () => {
  const parts: CharacterCopyPart[] = [
    { id: 'p1', kind: 'fragment', fragmentId: 'f1', purpose: 'clothing', label: '礼服', prompt: 'black evening dress', negativePrompt: 'casual' },
    { id: 'p2', kind: 'custom', label: '空白段', prompt: '   ', negativePrompt: '  ' },
    { id: 'p3', kind: 'custom', label: '重复段', prompt: 'BLACK EVENING DRESS', negativePrompt: 'CASUAL' },
    { id: 'p4', kind: 'fragment', fragmentId: 'f2', purpose: 'pose', label: '姿势', prompt: '{1.2::sitting, looking back::}', negativePrompt: 'standing' },
  ];

  it('按顺序拼接母词、成分与补充词，去空并大小写无关去重且保留权重组', () => {
    const result = composeCharacterCopyPrompts({
      baseTag: '2b (nier:automata)',
      includeParentPrompt: true,
      parts,
      extraPrompt: 'silver hair',
      extraNegative: 'blurry',
    });
    expect(result.prompt).toBe('2b (nier:automata), black evening dress, {1.2::sitting, looking back::}, silver hair');
    expect(result.negativePrompt).toBe('casual, standing, blurry');
  });

  it('关闭 includeParentPrompt 时不拼入母词', () => {
    const result = composeCharacterCopyPrompts({
      baseTag: '2b (nier:automata)',
      includeParentPrompt: false,
      parts: [parts[0]],
    });
    expect(result.prompt).toBe('black evening dress');
    expect(result.negativePrompt).toBe('casual');
  });
});

describe('buildCharacterCopyChainData', () => {
  it('构造标准 character 载荷并保留既有封面、标签、变量与非副本地参数', () => {
    const existing = makeChain({
      id: 'copy-1',
      name: '旧名',
      description: '旧描述',
      tags: ['常用', CHARACTER_CATALOG_MARKER],
      previewImage: '/api/assets/cover.png',
      modules: [{ id: 'm1', name: '附加', content: 'smile', isActive: true }],
      variableValues: { subject: 'red eyes' },
      params: {
        width: 832,
        height: 1216,
        _characterParentType: 'catalog',
        _characterParentId: '2b',
        _characterParentLabel: '2B',
      } as unknown as NAIParams,
    });

    const data = buildCharacterCopyChainData({
      name: '  2B 礼服版  ',
      description: '  晚宴造型 ',
      parent: { type: 'catalog', id: '2b_(nier:automata)', label: '2B' },
      baseTag: '2b_(nier:automata)',
      includeParentPrompt: true,
      parts: [
        { id: 'p1', kind: 'fragment', fragmentId: 'frag-1', purpose: 'clothing', label: '礼服', prompt: 'evening gown', negativePrompt: 'armor' },
      ],
      extraPrompt: 'chandelier',
      extraNegative: 'lowres',
      existing,
    });

    expect(data.type).toBe('character');
    expect(data.name).toBe('2B 礼服版');
    expect(data.description).toBe('晚宴造型');
    expect(data.basePrompt).toBe('2b_(nier:automata), evening gown, chandelier');
    expect(data.negativePrompt).toBe('armor, lowres');
    expect(data.previewImage).toBe('/api/assets/cover.png');
    expect(data.tags).toEqual(['常用']);
    expect(data.modules).toEqual(existing.modules);
    expect(data.variableValues).toEqual({ subject: 'red eyes' });

    const params = data.params as unknown as Record<string, unknown>;
    expect(params.width).toBe(832);
    expect(params.height).toBe(1216);
    expect(params._characterParentType).toBe('catalog');
    expect(params._characterParentId).toBe('2b_(nier:automata)');
    expect(params._characterParentLabel).toBe('2B');
    expect(params._characterBaseTag).toBe('2b_(nier:automata)');
    expect(params._characterIncludeParentPrompt).toBe(true);
    expect(params._characterExtraPrompt).toBe('chandelier');
    expect(params._characterParts).toEqual([
      { id: 'p1', kind: 'fragment', fragmentId: 'frag-1', purpose: 'clothing', label: '礼服', prompt: 'evening gown', negativePrompt: 'armor' },
    ]);
  });

  it('解除母角色归属时清理 parent 相关键', () => {
    const existing = makeChain({
      id: 'copy-2',
      params: {
        _characterParentType: 'custom',
        _characterParentId: 'oc-1',
        _characterParentLabel: '阿露',
        _characterBaseTag: '1girl, horns',
        _characterExtraPrompt: 'old extra',
      } as unknown as NAIParams,
    });

    const data = buildCharacterCopyChainData({
      name: '独立角色',
      parent: null,
      parts: [{ id: 'p1', kind: 'custom', label: '外貌', prompt: '1girl, silver hair' }],
      existing,
    });

    const params = data.params as unknown as Record<string, unknown>;
    expect(params._characterParentType).toBeUndefined();
    expect(params._characterParentId).toBeUndefined();
    expect(params._characterParentLabel).toBeUndefined();
    expect(params._characterBaseTag).toBeUndefined();
    expect(params._characterExtraPrompt).toBeUndefined();
    expect(params._characterIncludeParentPrompt).toBe(true);
    expect(data.basePrompt).toBe('1girl, silver hair');
  });
});

describe('indexCharacterCopies', () => {
  it('同时索引词库母角色与 OC 母角色的多个副本，按 updatedAt 降序排列并排除词库覆写', () => {
    const chains: PromptChain[] = [
      makeChain({ id: 'style-1', type: 'style', updatedAt: 9999 }),
      makeChain({ id: 'override-2b', tags: [CHARACTER_CATALOG_MARKER], updatedAt: 9000 }),
      makeChain({
        id: 'copy-2b-old',
        name: '2B 常服',
        updatedAt: 2000,
        params: { _characterParentType: 'catalog', _characterParentId: '2b (nier:automata)' } as unknown as NAIParams,
      }),
      makeChain({
        id: 'copy-2b-new',
        name: '2B 礼服',
        updatedAt: 5000,
        params: { _characterParentType: 'catalog', _characterParentId: '2b_(nier:automata)' } as unknown as NAIParams,
      }),
      makeChain({ id: 'oc-root', name: 'OC 主角', updatedAt: 3000 }),
      makeChain({
        id: 'oc-copy-1',
        name: 'OC 战斗服',
        updatedAt: 4000,
        params: { _characterParentType: 'custom', _characterParentId: 'oc-root' } as unknown as NAIParams,
      }),
      makeChain({
        id: 'oc-copy-2',
        name: 'OC 泳装',
        updatedAt: 6000,
        params: { _characterParentType: 'custom', _characterParentId: 'oc-root' } as unknown as NAIParams,
      }),
    ];

    const index = indexCharacterCopies(chains);
    expect(index.byCatalogKey.get('2b (nier:automata)')?.map(c => c.id)).toEqual(['copy-2b-new', 'copy-2b-old']);
    expect(index.byCustomParentId.get('oc-root')?.map(c => c.id)).toEqual(['oc-copy-2', 'oc-copy-1']);
    expect(index.rootCustomCharacters.map(c => c.id)).toEqual(['oc-root']);
    expect(index.allCopies.map(c => c.id)).toEqual(['oc-copy-2', 'copy-2b-new', 'oc-copy-1', 'copy-2b-old']);
  });

  it('防御孤儿引用、自引用与循环引用，保证没有任何角色消失或重复', () => {
    const chains: PromptChain[] = [
      makeChain({
        id: 'orphan',
        updatedAt: 100,
        params: { _characterParentType: 'custom', _characterParentId: 'deleted-parent' } as unknown as NAIParams,
      }),
      makeChain({
        id: 'self',
        updatedAt: 200,
        params: { _characterParentType: 'custom', _characterParentId: 'self' } as unknown as NAIParams,
      }),
      makeChain({
        id: 'cyc-a',
        updatedAt: 300,
        params: { _characterParentType: 'custom', _characterParentId: 'cyc-b' } as unknown as NAIParams,
      }),
      makeChain({
        id: 'cyc-b',
        updatedAt: 400,
        params: { _characterParentType: 'custom', _characterParentId: 'cyc-a' } as unknown as NAIParams,
      }),
      makeChain({
        id: 'tail',
        updatedAt: 500,
        params: { _characterParentType: 'custom', _characterParentId: 'cyc-a' } as unknown as NAIParams,
      }),
      makeChain({
        id: 'tri-1',
        updatedAt: 600,
        params: { _characterParentType: 'custom', _characterParentId: 'tri-2' } as unknown as NAIParams,
      }),
      makeChain({
        id: 'tri-2',
        updatedAt: 700,
        params: { _characterParentType: 'custom', _characterParentId: 'tri-3' } as unknown as NAIParams,
      }),
      makeChain({
        id: 'tri-3',
        updatedAt: 800,
        params: { _characterParentType: 'custom', _characterParentId: 'tri-1' } as unknown as NAIParams,
      }),
    ];

    const index = indexCharacterCopies(chains);
    expect(index.rootCustomCharacters.map(c => c.id)).toEqual([
      'tri-3', 'tri-2', 'tri-1', 'cyc-b', 'cyc-a', 'self', 'orphan',
    ]);
    expect(index.byCustomParentId.get('cyc-a')?.map(c => c.id)).toEqual(['tail']);
    expect(index.allCopies.map(c => c.id)).toEqual(['tail']);

    // 确认所有 8 个自定义角色恰好出现一次
    const allIds = [...index.rootCustomCharacters, ...index.allCopies].map(c => c.id).sort();
    expect(allIds).toEqual(chains.map(c => c.id).sort());
  });
});

describe('角色封面提示词编译', () => {
  it('promptLibraryCoverContent 编译角色正文、变量主体与启用模块', () => {
    const basic = makeChain({ id: 'oc-basic', basePrompt: '1girl, elf, white hair' });
    expect(promptLibraryCoverContent(basic)).toBe('1girl, elf, white hair');

    const withSubject = makeChain({
      id: 'oc-subj',
      basePrompt: '1girl, elf',
      variableValues: { subject: 'emerald eyes, smiling' },
      modules: [
        { id: 'm1', name: 'pre', content: 'solo', position: 'pre', isActive: true },
        { id: 'm2', name: 'off', content: 'hidden', isActive: false },
        { id: 'm3', name: 'post', content: 'cape', isActive: true },
      ],
    });
    expect(promptLibraryCoverContent(withSubject)).toBe('1girl, elf, solo, emerald eyes, smiling, cape');
  });

  it('compilePromptLibraryCoverRequest 对 character 绝不注入模板默认主角，即使关闭 autoAdaptByPurpose', () => {
    const template = makeCoverTemplate({ autoAdaptByPurpose: true });
    const originalChars = structuredClone(template.params.characters);

    const oc = makeChain({ id: 'oc-1', basePrompt: '1boy, dark skin, white hair, mage robe' });
    const compiled = compilePromptLibraryCoverRequest(template, oc);
    expect(compiled.params.characters).toEqual([]);
    expect(compiled.prompt).toBe('masterpiece, 1boy, dark skin, white hair, mage robe, soft lighting');
    expect(compiled.prompt).not.toContain('legacy lead actor');
    expect(compiled.prompt).not.toContain('{character}');
    expect(template.params.characters).toEqual(originalChars);

    const copy = makeChain({
      id: 'copy-1',
      basePrompt: '2b_(nier:automata), wedding dress',
      params: {
        _characterParentType: 'catalog',
        _characterParentId: '2b_(nier:automata)',
      } as unknown as NAIParams,
    });
    const compiledDisabled = compilePromptLibraryCoverRequest(
      makeCoverTemplate({ autoAdaptByPurpose: false }),
      copy,
    );
    expect(compiledDisabled.params.characters).toEqual([]);
    expect(compiledDisabled.prompt).toBe('masterpiece, 2b_(nier:automata), wedding dress, soft lighting');
    expect(compiledDisabled.prompt).not.toContain('legacy lead actor');
  });
});
