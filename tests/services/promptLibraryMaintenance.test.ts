import { describe, expect, it } from 'vitest';
import type { PromptChain } from '../../types';
import { createDefaultPromptLibraryTree } from '../../services/promptLibraryTree.mjs';
import { createAssembledCombinationData, createFragmentData, createRawCombinationData } from '../../services/promptLibraryEntries';
import {
  buildImportedCombinationData,
  buildPromptLibraryPackage,
  findPromptLibraryDuplicates,
  normalizePromptSignature,
  parsePromptLibraryPackage,
  resolveImportedFragmentDirectoryIds,
} from '../../services/promptLibraryMaintenance';

const directories = createDefaultPromptLibraryTree();

const makeFragment = (
  id: string,
  name: string,
  prompt: string,
  extra: { previewImage?: string; bilingual?: string; dirId?: string; purposes?: string[]; updatedAt?: number } = {},
): PromptChain => {
  const base = createFragmentData(prompt, name, 'general', '', extra.dirId ? [extra.dirId] : ['person-appearance']);
  return {
    id,
    userId: 'u-1',
    name,
    description: '',
    type: 'preset',
    basePrompt: prompt,
    negativePrompt: '',
    modules: [],
    tags: [],
    variableValues: { subject: '' },
    previewImage: extra.previewImage,
    createdAt: 1,
    updatedAt: extra.updatedAt || 1,
    params: {
      ...(base.params as PromptChain['params']),
      ...(extra.purposes ? { _promptLibraryPurposes: extra.purposes } : {}),
      ...(extra.bilingual ? { _promptLibrary: { bilingual: extra.bilingual, references: [] } } : {}),
    } as PromptChain['params'],
  };
};

describe('promptLibraryMaintenance', () => {
  it('按规范化正文识别完全重复与高相似重复，并优先推荐保留带封面条目', () => {
    const a = makeFragment('f1', '2B-旧', '1girl, 2b, silver bob hair, black blindfold', { updatedAt: 10 });
    const b = makeFragment('f2', '2B-带图', '1girl,  2B, silver bob hair,  black blindfold ', { previewImage: '/api/assets/2b.png', updatedAt: 5 });
    const c = makeFragment('f3', '近似1', '1girl, fire keeper, ash blonde hair, silver crown, dark robe, pale skin, serene', { updatedAt: 1 });
    const d = makeFragment('f4', '近似2', '1girl, fire keeper, ash blonde hair, silver crown, dark robe, pale skin, melancholic', { updatedAt: 2 });
    const e = makeFragment('f5', '无关', 'crimson spider lily petals swirling in night wind');

    const groups = findPromptLibraryDuplicates([a, b, c, d, e], 'items', 0.75);
    expect(groups).toHaveLength(2);
    expect(groups[0].exact).toBe(true);
    expect(groups[0].recommendedKeepId).toBe('f2');
    expect(groups[1].exact).toBe(false);
    expect(groups[1].items.map(item => item.id).sort()).toEqual(['f3', 'f4']);
    expect(normalizePromptSignature('1girl,  2B')).toBe('1girl, 2b');
  });

  it('支持导出与解析提示词包 JSON，完整保留片段用途、双语与组合成分并还原目录映射', () => {
    const frag = makeFragment('f1', '2B', '1girl, 2b, silver bob hair', {
      bilingual: '2B 银白短发',
      dirId: 'person-appearance',
      purposes: ['appearance'],
    });
    const rawCombo = {
      id: 'c1',
      userId: 'u-1',
      ...createRawCombinationData('1girl, 2b, ruined shrine', '2B 祭祀场', ['魂系']),
      createdAt: 1,
      updatedAt: 1,
    } as PromptChain;
    const assembledCombo = {
      id: 'c2',
      userId: 'u-1',
      ...createAssembledCombinationData('拼装测试', [{
        entryId: 'f1',
        entryName: '2B',
        purposeId: 'appearance',
        directoryName: '人物',
        directoryPath: ['人物'],
        scope: 'character',
        unitId: 'purpose:appearance',
        text: '1girl, 2b',
      }], ['组合夹']),
      createdAt: 1,
      updatedAt: 1,
    } as PromptChain;

    const pkg = buildPromptLibraryPackage([frag, rawCombo, assembledCombo], 'all', directories);
    expect(pkg.fragments).toHaveLength(1);
    expect(pkg.combinations).toHaveLength(2);

    const reparsed = parsePromptLibraryPackage(JSON.stringify(pkg));
    expect(reparsed.fragments[0].bilingual).toBe('2B 银白短发');
    expect(reparsed.fragments[0].purposes).toEqual(['appearance']);
    expect(resolveImportedFragmentDirectoryIds(reparsed.fragments[0], directories)).toEqual(['person-appearance']);

    const importedAssembled = buildImportedCombinationData(reparsed.combinations[1]);
    expect(importedAssembled.name).toBe('拼装测试');
    expect(importedAssembled.basePrompt).toContain('1girl, 2b');
  });
});
