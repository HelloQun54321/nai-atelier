import { describe, expect, it } from 'vitest';
import type { NAIParams, PromptChain } from '../../types';
import { applyCombinationPicksToCharacter, applyLibraryText, buildDirectoryMoveUpdates, characterSlotFromLibraryChain, combinationPicks, createCharacterDataFromCombinationPicks, createCombinationData, createFragmentData, getPromptCardBadges, getPromptEntryCopyText, isPromptLibraryCharacterProjection, librarySectionOf, libraryEntryText, libraryFieldText, libraryNegativeFallbackText, projectCustomCharacterAsCombination, promptLibraryEntryLabel, searchLibraryEntries, workspacePicks, parsePromptLibraryTags, PROMPT_LIBRARY_CHARACTER_SOURCE_KEY } from '../../services/promptLibraryEntries';
import { createDefaultPromptLibraryTree } from '../../services/promptLibraryTree.mjs';
import { getEntryPurposes } from '../../services/promptPurposes.mjs';
import { prepareCollectedPrompt } from '../../services/collectedPrompt';
import { applyLibrarySelection, planLibrarySelection, type PromptLibraryWorkspaceState } from '../../services/promptLibraryApply';

const chain = (data: Partial<PromptChain>, id = 'entry') => ({ id, name: '雨夜', ...data } as PromptChain);
const combo = chain(createCombinationData('雨夜搭配', {
  wardrobe: { kind: 'wardrobe', filled: true, text: 'white dress', negative: 'black dress' },
  scene: { kind: 'scene', filled: true, text: 'rainy night', negative: 'daylight' },
}));
const state = (): PromptLibraryWorkspaceState => ({ classified: true, base: 'artist:someone', subject: 'handwritten', negative: 'lowres', params: {
  model: 'nai-diffusion-4-5-full', seed: 123, steps: 28,
  characters: [
    { id: 'one', prompt: 'first', x: 0.2, y: 0.5 },
    { id: 'two', prompt: 'second', x: 0.8, y: 0.5, sections: { wardrobe: 'old dress' }, sectionNegatives: { wardrobe: 'old negative' } },
  ],
} as NAIParams });

describe('提示词库的对象边界与定向取用', () => {
  it('组合只保存用户填写的标签，去掉空白和重复且允许不分类', () => {
    expect(parsePromptLibraryTags(' 雨夜，动作\n雨夜, , 动作\r\n个人分类 ')).toEqual(['雨夜', '动作', '个人分类']);
    expect(parsePromptLibraryTags(' ,，\n')).toEqual([]);
    const picks = { scene: { kind: 'scene', filled: true, text: 'rain' } };
    expect(createCombinationData('雨夜', picks, [' 夜景 ', '夜景']).tags).toEqual(['夜景']);
    expect(createCombinationData('雨夜', picks).tags).toEqual([]);
  });
  it('原文、通用片段、六类片段和组合分开归属，旧记录无需搬移', () => {
    expect(librarySectionOf(chain(prepareCollectedPrompt(' a\r\nb ')))).toBe('originals');
    expect(librarySectionOf(chain(createFragmentData('a prop', '', 'general')))).toBe('items');
    expect(librarySectionOf(chain(createFragmentData('a dress', '', 'wardrobe')))).toBe('items');
    expect(librarySectionOf(combo)).toBe('saved');
    expect(librarySectionOf(chain({ type: 'style', basePrompt: 'a dress' }))).toBeNull();
  });
  it('负面栏位没有负面内容时回退正文，组合与纯语义不受影响', () => {
    const onlyPositive = chain(createFragmentData('lowres, blurry', '低质量', 'general'));
    expect(libraryEntryText(onlyPositive, { negative: true })).toBe('');
    expect(libraryNegativeFallbackText(onlyPositive, { negative: true })).toBe('lowres, blurry');
    expect(libraryFieldText(onlyPositive, { negative: true })).toBe('lowres, blurry');
    expect(libraryFieldText(onlyPositive, {})).toBe('lowres, blurry');
    expect(libraryNegativeFallbackText(onlyPositive, {})).toBe('');
    expect(searchLibraryEntries([onlyPositive], '低', { negative: true })).toHaveLength(1);
    const negativeEntry = chain({ basePrompt: 'lowres', params: { _promptLibraryPolarity: 'negative' } as unknown as NAIParams });
    expect(libraryFieldText(negativeEntry, { negative: true })).toBe('lowres');
    expect(libraryNegativeFallbackText(negativeEntry, { negative: true })).toBe('');
    expect(libraryFieldText(negativeEntry, {})).toBe('');
    expect(libraryFieldText(combo, { negative: true })).toContain('black dress');
    expect(libraryNegativeFallbackText(combo, { negative: true })).toBe('');
  });
  it('自定义角色投影为「角色」夹内组合卡片，同 id 含封面，不另存副本', () => {
    const character = chain({
      type: 'character', name: 'Qun', basePrompt: 'boy, short hair', negativePrompt: 'blurry',
      previewImage: '/api/chains/agent-qun/image',
      variableValues: { subject: 'green eyes' },
      params: { characters: [{ id: 'role', enabled: true, sections: { wardrobe: 'jacket' }, sectionNegatives: { wardrobe: 'dress' } }] } as NAIParams,
    }, 'agent-qun');
    const projected = projectCustomCharacterAsCombination(character, '角色');
    expect(isPromptLibraryCharacterProjection(projected)).toBe(true);
    expect(projected.id).toBe('agent-qun');
    expect(projected.type).toBe('preset');
    expect(projected.previewImage).toBe('/api/chains/agent-qun/image');
    expect(projected.tags).toEqual(['角色']);
    expect((projected.params as unknown as Record<string, unknown>)[PROMPT_LIBRARY_CHARACTER_SOURCE_KEY]).toBe('agent-qun');
    expect(librarySectionOf(projected)).toBe('saved');
    expect(promptLibraryEntryLabel(projected)).toBe('自定义角色');
    const picks = combinationPicks(projected);
    expect(picks.appearance?.text).toBe('boy, short hair, green eyes');
    expect(picks.appearance?.negative).toBe('blurry');
    expect(picks.wardrobe?.text).toBe('jacket');
    expect(picks.wardrobe?.negative).toBe('dress');
    expect(character.type).toBe('character');
    const empty = projectCustomCharacterAsCombination(chain({ type: 'character', name: '空角色', basePrompt: '', negativePrompt: 'only-negative', params: { characters: [] } as unknown as NAIParams }, 'empty'), '角色');
    expect(librarySectionOf(empty)).toBe('saved');
    expect(combinationPicks(empty).appearance?.text).toBe('空角色');
    expect(combinationPicks(empty).appearance?.negative).toBe('only-negative');

    const modern = chain({
      type: 'character', name: '现代分栏角色', basePrompt: 'silver hair, blue eyes', negativePrompt: 'lowres',
      params: { characters: [{ id: 'role', enabled: true, sections: {
        'purpose:appearance': 'silver hair, blue eyes',
        'purpose:clothing': 'black coat',
        'purpose:object': 'crystal staff',
        'purpose:creature': 'cat ears',
        'purpose:style': 'artist:ignore_me',
        'custom:weapon': 'greatsword',
      }, sectionMeta: { 'custom:weapon': { directoryName: '武器栏' } } }] } as unknown as NAIParams,
    }, 'modern-char');
    const modernPicks = combinationPicks(projectCustomCharacterAsCombination(modern, '角色'));
    expect(modernPicks.appearance?.text).toBe('silver hair, blue eyes');
    expect(modernPicks.wardrobe?.text).toBe('black coat');
    expect(modernPicks['character:purpose:place']?.text).toBe('crystal staff, cat ears');
    expect(modernPicks['character:purpose:place']?.directoryName).toBe('场景地点');
    expect(modernPicks['character:custom:weapon']).toMatchObject({ text: 'greatsword', directoryName: '武器栏' });
    expect(modernPicks['character:purpose:style']).toBeUndefined();
  });
  it('组合 picks 写回同一自定义角色，封面保留；挂「角色」新建落成角色', () => {
    const existing = chain({
      type: 'character', name: 'Qun', basePrompt: 'old look', negativePrompt: 'old bad',
      previewImage: '/cover/qun.png',
      params: { characters: [{ id: 'role', enabled: true, prompt: 'old extra', sections: { wardrobe: 'old jacket' }, sectionNegatives: { wardrobe: 'dress' } }] } as NAIParams,
    }, 'agent-qun');
    const patched = applyCombinationPicksToCharacter(existing, 'Qun 改', {
      'directory:person-appearance': { kind: 'directory:person-appearance', scope: 'character', filled: true, text: 'boy, short hair', negative: 'blurry' },
      'directory:person-wardrobe': { kind: 'directory:person-wardrobe', scope: 'character', filled: true, text: 'jacket', negative: 'skirt' },
      'character:extra': { kind: 'extra', scope: 'character', filled: true, text: 'holding book', negative: '' },
      scene: { kind: 'scene', scope: 'global', filled: true, text: 'night city', negative: 'daylight' },
    });
    expect(patched).toMatchObject({
      name: 'Qun 改', type: 'character', basePrompt: 'boy, short hair', negativePrompt: 'blurry',
      previewImage: '/cover/qun.png',
    });
    expect(patched.params?.characters?.[0]).toMatchObject({
      id: 'role', prompt: 'holding book',
      sections: expect.objectContaining({ appearance: 'boy, short hair', wardrobe: 'jacket' }),
      sectionNegatives: expect.objectContaining({ appearance: 'blurry', wardrobe: 'skirt' }),
    });
    expect(JSON.stringify(patched.params)).not.toContain('night city');
    const created = createCharacterDataFromCombinationPicks('新角色', {
      appearance: { kind: 'appearance', scope: 'character', filled: true, text: 'girl, long hair', negative: 'lowres' },
      pose: { kind: 'pose', scope: 'character', filled: true, text: 'standing', negative: '' },
    }, ['角色', '个人']);
    expect(created).toMatchObject({ name: '新角色', type: 'character', basePrompt: 'girl, long hair', negativePrompt: 'lowres', tags: ['个人'] });
    expect(created.params?.characters?.[0]?.sections).toMatchObject({ appearance: 'girl, long hair', pose: 'standing' });
    const roundTrip = projectCustomCharacterAsCombination({ id: 'agent-qun', ...patched } as PromptChain, '角色');
    expect(roundTrip.previewImage).toBe('/cover/qun.png');
    expect(combinationPicks(roundTrip).appearance?.text).toBe('boy, short hair');
    expect(combinationPicks(roundTrip).wardrobe?.text).toBe('jacket');
  });
  it('原文取用逐字保留换行和权重，不把已有原文重新拆词', () => {
    const original = '  {{snow}}\r\n1.2::hair, eyes::  ';
    expect(applyLibraryText('', original, 'append', true)).toBe(original);
    expect(applyLibraryText('original', original, 'replace', true)).toBe(original);
    expect(applyLibraryText('stay', original, 'fill-missing', true)).toBe('stay');
  });
  it('名称支持中文、@和同名记录；只检索个人提示词，不把风格串混进来', () => {
    const matches = searchLibraryEntries([combo, chain(createFragmentData('rain', '雨夜', 'scene'), 'second'), chain({ name: '雨夜', type: 'style' }, 'style')], '@雨夜');
    expect(matches.map(item => item.id).sort()).toEqual(['entry', 'second']);
  });
  it('角色二取用只改变该角色所选类别与负面，不改角色一、场景、画风和参数', () => {
    const before = state();
    const after = applyLibrarySelection(planLibrarySelection(before, combo, { mode: 'existing', id: 'two' }, 'replace', { roleId: 'two', kind: 'wardrobe' }));
    expect(after.params.characters![0]).toEqual(before.params.characters![0]);
    expect(after.params.characters![1]).toMatchObject({ id: 'two', x: 0.8, prompt: 'second', sections: { wardrobe: 'white dress' }, sectionNegatives: { wardrobe: 'black dress' } });
    expect(after.params._promptSections?.scene).toBeUndefined();
    expect(after.base).toBe(before.base); expect(after.params.seed).toBe(123);
    expect(before.params.characters![1].sections?.wardrobe).toBe('old dress');
  });
  it('完整组合保持角色与全局分开；整段模式合并显示且不藏负面', () => {
    const before = { ...state(), classified: false };
    const after = applyLibrarySelection(planLibrarySelection(before, combo, { mode: 'existing', id: 'two' }, 'append'));
    expect(after.base).toContain('rainy night'); expect(after.base).not.toContain('white dress');
    expect(after.negative).toContain('daylight');
    expect(after.params.characters![1].prompt).toContain('white dress');
    expect(after.params.characters![1].negativePrompt).toContain('black dress');
    expect(after.params.characters![1].sections).toBeUndefined();
  });
  it('已删除的目标和迟到的名称补全不会改写新输入', () => {
    expect(() => applyLibrarySelection(planLibrarySelection(state(), combo, { mode: 'existing', id: 'deleted' }, 'replace'))).toThrow('目标角色');
    expect(() => planLibrarySelection(state(), combo, { mode: 'global' }, 'append', {}, 0, { value: 'old query', start: 0, end: 9, field: {} })).toThrow('提示词已改变');
    expect(() => planLibrarySelection(state(), combo, { mode: 'global' }, 'append', {}, 0, { value: '{雨夜搭配}', start: 1, end: 5, field: {} })).toThrow('权重组外');
  });
  it('保存组合只读所选角色和已知分栏，不猜测整段正文', () => {
    const params = state().params;
    expect(workspacePicks(params, 'two').wardrobe.text).toBe('old dress');
    expect(workspacePicks(params, 'two')['character:extra'].text).toBe('second');
    expect(workspacePicks(params, 'one')).toEqual({ 'character:extra': expect.objectContaining({ text: 'first', scope: 'character' }) });
  });
  it('组合快照纳入角色补充与全局补充，取用写回 prompt／extra', () => {
    const params = {
      _promptSections: { extra: 'global leftover', sectionNegatives: { extra: 'global bad' } },
      characters: [{ id: 'one', prompt: 'pipa_(instrument)', negativePrompt: 'broken instrument', sections: { 'purpose:identity': '2b' } }],
    } as unknown as NAIParams;
    const picks = workspacePicks(params, 'one');
    expect(picks['character:extra']).toMatchObject({ text: 'pipa_(instrument)', negative: 'broken instrument', scope: 'character' });
    expect(picks['global:extra']).toMatchObject({ text: 'global leftover', negative: 'global bad', scope: 'global' });
    const saved = chain(createCombinationData('含补充', picks));
    expect(libraryEntryText(saved)).toContain('pipa_(instrument)');
    expect(combinationPicks(saved)['character:extra']).toMatchObject({ text: 'pipa_(instrument)', scope: 'character' });
    const after = applyLibrarySelection(planLibrarySelection({
      classified: true, sectioned: true, base: 'style', subject: '', negative: '',
      params: { model: 'nai-diffusion-4-5-full', characters: [{ id: 'one', prompt: '', x: 0.5, y: 0.5, sections: {} }] } as NAIParams,
    }, saved, { mode: 'existing', id: 'one' }, 'replace', { roleId: 'one' }));
    expect(after.params.characters![0].prompt).toBe('pipa_(instrument)');
    expect(after.params.characters![0].negativePrompt).toBe('broken instrument');
    expect((after.params.characters![0].sections as any)['purpose:appearance']).toBe('2b');
  });
  it('组合编辑再保存保留来源和分类负面，新建角色不改动已有角色分栏', () => {
    const original = chain(createCombinationData('白裙', { wardrobe: { kind: 'wardrobe', id: 'dress', name: '白裙片段', filled: true, text: 'white dress', negative: 'red dress', constraintNotes: '保留备注' } }));
    const picks = combinationPicks(chain(createCombinationData('副本', combinationPicks(original))));
    expect(picks.wardrobe).toMatchObject({ id: 'dress', name: '白裙片段', negative: 'red dress', constraintNotes: '保留备注' });
    const before = { ...state(), classified: false };
    const after = applyLibrarySelection(planLibrarySelection(before, combo, { mode: 'new' }, 'append'));
    expect(after.params.characters!.slice(0, 2)).toEqual(before.params.characters);
    expect(after.params.characters![2].prompt).toContain('white dress');
    expect(after.params.characters![2].negativePrompt).toContain('black dress');
  });
});

it('自定义目录片段与组合保留正文、目录路径和真实存储范围', () => {
  const directories = { revision: 1, nodes: [{ id: 'custom', parentId: null, name: '道具', target: 'global' as const }] };
  const entry = chain(createFragmentData('silver sword', '剑', 'general', '', ['custom']));
  expect(librarySectionOf(entry)).toBe('items');
  expect((entry.params as unknown as Record<string, unknown>)._promptLibraryDirectoryIds).toEqual(['custom']);
  const params = { _promptSections: { 'directory:custom': 'sword', sectionNegatives: { 'directory:custom': 'axe' } }, characters: [{ id: 'one', sections: { 'directory:costume': 'cape' } }] } as unknown as NAIParams;
  const picks = workspacePicks(params, 'one', directories);
  expect(picks['global:directory:custom']).toMatchObject({ scope: 'global', directoryName: '道具', text: 'sword', negative: 'axe' });
  expect(picks['character:directory:costume']).toMatchObject({ scope: 'character', text: 'cape' });
  const saved = chain(createCombinationData('道具组合', picks));
  expect(libraryEntryText(saved)).toBe('sword, cape');
  expect(libraryEntryText(saved, { directoryId: 'custom', negative: true })).toBe('axe');
  expect(combinationPicks(saved)['global:directory:custom']).toMatchObject({ directoryId: 'custom', directoryPath: ['道具'] });
});

it('同一目录同时存于全局和所选角色时分别保存，保留两份输入', () => {
  const params = { _promptSections: { 'directory:shared': 'global sword' }, characters: [{ id: 'one', sections: { 'directory:shared': 'character sword' } }] } as unknown as NAIParams;
  const before = JSON.stringify(params);
  expect(Object.keys(workspacePicks(params, 'one'))).toEqual(['global:directory:shared', 'character:directory:shared']);
  expect(JSON.stringify(params)).toBe(before);
  expect(workspacePicks(params)['global:directory:shared'].text).toBe('global sword');
});

const scopedCombination = () => {
  const params = { _promptSections: { 'purpose:clothing': 'global cape', sectionNegatives: { 'purpose:clothing': 'global negative' } }, characters: [
    { id: 'one', prompt: '', sections: { 'purpose:clothing': 'one dress' } },
    { id: 'two', prompt: '', sections: { 'purpose:clothing': 'two dress' }, sectionNegatives: { 'purpose:clothing': 'two negative' } },
  ] } as unknown as NAIParams;
  return chain(createCombinationData('同用途两个落点', workspacePicks(params, 'two')));
};
it('同用途两落点组合以独立身份保存读回，正文负面与canonical用途完整保留', () => {
  const saved = scopedCombination();
  const snapshot = (saved.params as any)._rollContentSnapshot;
  expect(snapshot.version).toBe(2);
  expect(snapshot.items.map((item: any) => [item.itemId, item.unitId, item.scope, item.text, item.negative])).toEqual([
    ['global:purpose:clothing', 'purpose:clothing', 'global', 'global cape', 'global negative'],
    ['character:purpose:clothing', 'purpose:clothing', 'character', 'two dress', 'two negative'],
  ]);
  const picks = combinationPicks(saved);
  expect(Object.keys(picks)).toEqual(['global:purpose:clothing', 'character:purpose:clothing']);
  expect(Object.values(picks).map(row => row.kind)).toEqual(['purpose:clothing', 'purpose:clothing']);
  expect(libraryEntryText(saved, { purposeId: 'clothing' })).toBe('global cape, two dress');
  expect(libraryEntryText(saved, { purposeId: 'clothing', negative: true })).toBe('global negative, two negative');
  expect(combinationPicks(chain(createCombinationData('再次保存', picks)))).toEqual(picks);
});
it.each(['replace', 'append', 'fill-missing'] as const)('整组合%s按分项scope写回全局与指定角色，不互相覆盖', mode => {
  const before = state();
  const after = applyLibrarySelection(planLibrarySelection(before, scopedCombination(), { mode: 'existing', id: 'two' }, mode));
  expect((after.params._promptSections as any)['purpose:clothing']).toBe('global cape');
  expect((after.params._promptSections?.sectionNegatives as any)['purpose:clothing']).toBe('global negative');
  expect((after.params.characters![1].sections as any)['purpose:clothing']).toBe('two dress');
  expect((after.params.characters![1].sectionNegatives as any)['purpose:clothing']).toBe('two negative');
  expect(after.params.characters![0]).toEqual(before.params.characters![0]);
  expect(after.params.seed).toBe(123);
});
it('明确全局或角色用途入口合入两份同用途正文和负面，不静默覆盖', () => {
  const saved = scopedCombination();
  const global = applyLibrarySelection(planLibrarySelection(state(), saved, { mode: 'global' }, 'replace'));
  expect((global.params._promptSections as any)['purpose:clothing']).toBe('global cape, two dress');
  expect((global.params._promptSections?.sectionNegatives as any)['purpose:clothing']).toBe('global negative, two negative');
  const role = applyLibrarySelection(planLibrarySelection(state(), saved, { mode: 'existing', id: 'two' }, 'replace', { purposeId: 'clothing', roleId: 'two' }));
  expect((role.params.characters![1].sections as any)['purpose:clothing']).toBe('global cape, two dress');
  expect((role.params.characters![1].sectionNegatives as any)['purpose:clothing']).toBe('global negative, two negative');
});
it('旧v2同用途不同scope未含itemId仍独立读回；旧多人组合依roleIndex选择', () => {
  const saved = scopedCombination();
  const snapshot = (saved.params as any)._rollContentSnapshot;
  snapshot.items.forEach((item: any) => delete item.itemId);
  expect(Object.keys(combinationPicks(saved))).toEqual(['global:purpose:clothing', 'character:purpose:clothing']);
  const legacy = chain({ params: { _rollContentSnapshot: { format: 'nai-roll-content', version: 1, roles: [
    { key: 'one', provided: { wardrobe: true }, sections: { wardrobe: 'first dress' } },
    { key: 'two', provided: { wardrobe: true }, sections: { wardrobe: 'second dress' } },
  ], global: {} } } as any });
  expect(combinationPicks(legacy, 1).wardrobe.text).toBe('second dress');
});

it('仅填空白按目标落点独立处理，不因另一落点已填而丢掉待填项目', () => {
  const before = state();
  before.params._promptSections = { 'purpose:clothing': 'keep global' } as any;
  before.subject = 'keep global';
  const selection = planLibrarySelection(before, scopedCombination(), { mode: 'existing', id: 'two' }, 'fill-missing');
  expect(selection.plan.written).toContain('character:purpose:clothing');
  const after = applyLibrarySelection(selection);
  expect((after.params._promptSections as any)['purpose:clothing']).toBe('keep global');
  expect((after.params.characters![1].sections as any)['purpose:clothing']).toBe('two dress');
});
it('压到单目标时按原顺序保留权重组与重复原词，不擅自拆删', () => {
  const picks = {
    'global:purpose:clothing': { kind: 'purpose:clothing', scope: 'global' as const, filled: true, text: '{red, cape}, red', negative: '[blue, coat]' },
    'character:purpose:clothing': { kind: 'purpose:clothing', scope: 'character' as const, filled: true, text: 'red, 1.2::dress::', negative: 'blue, coat' },
  };
  const saved = chain(createCombinationData('weighted', picks));
  const after = applyLibrarySelection(planLibrarySelection(state(), saved, { mode: 'global' }, 'replace'));
  expect((after.params._promptSections as any)['purpose:clothing']).toBe('{red, cape}, red, red, 1.2::dress::');
  expect((after.params._promptSections?.sectionNegatives as any)['purpose:clothing']).toBe('[blue, coat], blue, coat');
});

it('呈现形式通过v2组合保存读回并始终写全局，不改原画风和角色', () => {
  const params = { ...state().params, characters: [], _promptSections: { presentation: '{two panels}', sectionNegatives: { presentation: 'single panel' }, sectionMeta: { presentation: { source: 'manual', entryName: '双格' } } } } as NAIParams;
  const saved = chain(createCombinationData('呈现', workspacePicks(params, 'two')));
  const snapshot = (saved.params as any)._rollContentSnapshot;
  expect(snapshot.version).toBe(2);
  expect(snapshot.global.presentation).toMatchObject({ provided: true, text: '{two panels}', negative: { text: 'single panel' }, meta: { entryName: '双格' } });
  expect(combinationPicks(saved).presentation).toMatchObject({ kind: 'presentation', text: '{two panels}' });
  const before = state();
  const after = applyLibrarySelection(planLibrarySelection(before, saved, { mode: 'existing', id: 'two' }, 'replace'));
  expect(after.params._promptSections?.presentation).toBe('{two panels}');
  expect(after.params._promptSections?.sectionNegatives?.presentation).toBe('single panel');
  expect(after.params.characters).toEqual(before.params.characters);
  expect(after.base).toBe(before.base); expect(after.negative).toBe(before.negative);
});

it('一键复制文本与卡片去重徽标按条目类型正确生成', () => {
  const directories = createDefaultPromptLibraryTree();
  const baseFragment = createFragmentData('blue dress, ribbon', '礼服', 'wardrobe', '', ['person-wardrobe']);
  const fragment = chain({
    ...baseFragment,
    params: { ...baseFragment.params, _promptLibraryPurposes: ['clothing', 'style'] } as NAIParams,
  } as Partial<PromptChain>);
  expect(getPromptEntryCopyText(fragment)).toBe('blue dress, ribbon');
  // 卡片仅展示人看的负面状态与文件夹胶囊，不再额外透出机器用途标签。
  expect(getPromptCardBadges(fragment, directories)).toEqual([
    { key: 'dir:person-wardrobe', label: '服饰', kind: 'folder' },
  ]);

  const negative = chain({
    type: 'preset',
    basePrompt: 'lowres, bad anatomy',
    params: { _collectedPrompt: 1, _collectedCategory: 'general', _promptLibraryPolarity: 'negative' } as unknown as NAIParams,
  });
  expect(getPromptEntryCopyText(negative)).toBe('lowres, bad anatomy');
  expect(getPromptCardBadges(negative, directories)[0]).toEqual({ key: 'negative', label: '负面', kind: 'negative' });

  const combo = chain(createCombinationData('夜礼服', {
    'global:purpose:clothing': { kind: 'purpose:clothing', scope: 'global', filled: true, text: 'cloak' },
    scene: { kind: 'scene', filled: true, text: 'moonlit garden' },
  }, ['角色', '夜色']));
  expect(getPromptEntryCopyText(combo)).toBe(libraryEntryText(combo).trim());
  expect(getPromptCardBadges(combo, directories)).toEqual([
    { key: 'tag:角色', label: '角色', kind: 'tag' },
    { key: 'tag:夜色', label: '夜色', kind: 'tag' },
  ]);

  const multiFolder = chain(createFragmentData('blue dress', '礼服', 'general', '', ['person-wardrobe', 'environment-scene']));
  expect(getPromptCardBadges(multiFolder, directories, undefined, { omitDirectoryIds: ['person-wardrobe'] })).toEqual([
    { key: 'dir:environment-scene', label: '场景', kind: 'folder' },
  ]);
  expect(getPromptCardBadges(multiFolder, directories, undefined, { omitDirectoryIds: ['person-wardrobe', 'environment-scene'] })).toEqual([]);
  const negInFolder = chain({
    ...createFragmentData('bad hands', '负面词', 'general', '', ['person-wardrobe']),
    params: { _collectedPrompt: 1, _collectedCategory: 'general', _promptLibraryDirectoryIds: ['person-wardrobe'], _promptLibraryPolarity: 'negative' } as unknown as NAIParams,
  });
  expect(getPromptCardBadges(negInFolder, directories, undefined, { omitDirectoryIds: ['person-wardrobe'] })).toEqual([
    { key: 'negative', label: '负面', kind: 'negative' },
  ]);
});

it('移动目录同步清空冗余默认用途以实时继承新目录，仍保留人工覆盖与负面标记', () => {
  const directories = createDefaultPromptLibraryTree();
  const baseFragment = createFragmentData('standing pose', '站姿', 'general', '', ['person-pose']);
  const fragment = chain({
    ...baseFragment,
    params: { ...baseFragment.params, _promptLibraryPurposes: ['pose'] } as NAIParams,
  });
  const moved = buildDirectoryMoveUpdates(fragment, ['environment-scene'], directories);
  expect((moved.params as any)._promptLibraryDirectoryIds).toEqual(['environment-scene']);
  expect((moved.params as any)._promptLibraryPurposes).toEqual([]);
  expect(getEntryPurposes(chain(moved), directories)).toEqual(['place']);

  const customizedBase = createFragmentData('custom', '复合', 'general', '', ['person-pose']);
  const customized = chain({
    ...customizedBase,
    params: { ...customizedBase.params, _promptLibraryPurposes: ['pose', 'atmosphere'] } as NAIParams,
  });
  const movedCustomized = buildDirectoryMoveUpdates(customized, ['environment-scene'], directories);
  expect((movedCustomized.params as any)._promptLibraryPurposes).toEqual(['pose', 'atmosphere']);

  // 旧数据含已删除的 style 用途时静默丢弃，其余与旧目录默认一致则清空以继续继承新目录。
  const legacyStyleBase = createFragmentData('old-style', '旧画风复合', 'general', '', ['person-pose']);
  const legacyStyle = chain({
    ...legacyStyleBase,
    params: { ...legacyStyleBase.params, _promptLibraryPurposes: ['pose', 'style'] } as unknown as NAIParams,
  });
  const movedLegacyStyle = buildDirectoryMoveUpdates(legacyStyle, ['environment-scene'], directories);
  expect((movedLegacyStyle.params as any)._promptLibraryPurposes).toEqual([]);

  const legacyOriginal = chain({
    type: 'preset',
    basePrompt: 'old hall',
    params: { _collectedPrompt: 1, _collectedCategory: 'scene' } as unknown as NAIParams,
  });
  const movedLegacy = buildDirectoryMoveUpdates(legacyOriginal, ['environment-scene'], directories);
  expect((movedLegacy.params as any)._collectedCategory).toBe('general');
  expect((movedLegacy.params as any)._promptLibraryPurposes).toEqual([]);
  expect(getEntryPurposes(chain(movedLegacy), directories)).toEqual(['place']);

  const negativeOriginal = chain({
    type: 'preset',
    basePrompt: 'blurry',
    params: { _collectedPrompt: 1, _collectedCategory: 'scene', _promptLibraryPolarity: 'negative' } as unknown as NAIParams,
  });
  const movedNegative = buildDirectoryMoveUpdates(negativeOriginal, ['environment-scene'], directories);
  expect((movedNegative.params as any)._collectedCategory).toBe('scene');
});

it('带分栏的自定义角色双向还原不与编译镜像混杂，纯文本角色原样保留补充栏', () => {
  const sectionedChar = chain({
    type: 'character',
    name: '女仆Saber',
    basePrompt: 'blonde hair, green eyes, maid headdress, maid apron, serving tea',
    negativePrompt: 'bad hands',
    params: {
      characters: [{
        id: 'role-1',
        enabled: true,
        prompt: 'serving tea',
        negativePrompt: 'bad hands',
        sections: {
          appearance: 'blonde hair, green eyes',
          'purpose:clothing': 'maid headdress, maid apron',
          'custom:weapon': 'invisible sword',
        },
        sectionNegatives: {
          'purpose:clothing': 'modern uniform',
        },
      }],
    } as unknown as NAIParams,
  }, 'saber-maid');

  const projected = projectCustomCharacterAsCombination(sectionedChar, '角色');
  const picks = combinationPicks(projected);
  expect(picks.appearance?.text).toBe('blonde hair, green eyes');
  expect(picks.wardrobe?.text).toBe('maid headdress, maid apron');
  expect(picks['character:custom:weapon']?.text).toBe('invisible sword');

  const restored = characterSlotFromLibraryChain(sectionedChar);
  expect(restored).toMatchObject({
    name: '女仆Saber',
    prompt: 'serving tea',
    negativePrompt: 'bad hands',
    sections: {
      'purpose:appearance': 'blonde hair, green eyes',
      'purpose:clothing': 'maid headdress, maid apron',
      'custom:weapon': 'invisible sword',
    },
    sectionNegatives: {
      'purpose:clothing': 'modern uniform',
    },
  });

  const flatChar = chain({
    type: 'character',
    name: '纯文本角色',
    basePrompt: '1girl, blue ribbon',
    negativePrompt: 'lowres',
    params: { characters: [] } as unknown as NAIParams,
  }, 'flat-char');
  expect(characterSlotFromLibraryChain(flatChar)).toEqual({
    name: '纯文本角色',
    prompt: '1girl, blue ribbon',
    negativePrompt: 'lowres',
    sections: undefined,
    sectionNegatives: undefined,
    sectionMeta: undefined,
  });
});
