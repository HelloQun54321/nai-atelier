import test from 'node:test';
import assert from 'node:assert/strict';
import { preparePromptClassification, parsePromptClassification } from '../../services/promptClassification.mjs';
import { PROMPT_PURPOSE_IDS } from '../../services/promptPurposes.mjs';

test('分类保留重复词、自然语言及完整权重组，只重排类别', () => {
  const documents = preparePromptClassification({ documents: [{ id: 'global', kind: 'global', prompt: 'artist:test, 1.3::blue hair, blue eyes::, (red dress, hat), A girl looks at the sky., blue eyes, blue eyes' }] });
  assert.deepEqual(documents[0].chunks, ['artist:test', '1.3::blue hair, blue eyes::', '(red dress, hat)', 'A girl looks at the sky.', 'blue eyes', 'blue eyes']);
  const items = parsePromptClassification(JSON.stringify([{ id: 'global', categories: ['style', 'appearance', 'wardrobe', 'extra', 'appearance', 'appearance'] }]), documents);
  assert.equal(items[0].sections.appearance, '1.3::blue hair, blue eyes::, blue eyes, blue eyes');
  assert.equal(items[0].sections.wardrobe, '(red dress, hat)');
  assert.equal(items[0].sections.extra, 'A girl looks at the sky.');
});

test('缺词、重复文档、非法分类和坏 JSON 均拒绝，不能部分写入', () => {
  const documents = preparePromptClassification({ documents: [{ id: 'role', kind: 'character', prompt: 'smile, hat' }] });
  for (const raw of ['oops', '[]', '[{"id":"role","categories":["expression"]}]', '[{"id":"role","categories":["style","wardrobe"]}]', '[{"id":"other","categories":["expression","wardrobe"]}]']) {
    assert.throws(() => parsePromptClassification(raw, documents), /分类结果/);
  }
  assert.throws(() => preparePromptClassification({ documents: [{ id: 'a', kind: 'character', prompt: 'x' }, { id: 'a', kind: 'global', prompt: 'y' }] }), /分类文本无效/);
  assert.throws(() => preparePromptClassification({ documents: [{ id: 'a', kind: 'global', prompt: 'x'.repeat(100001) }] }), /过长/);
  assert.deepEqual(preparePromptClassification({ documents: [{ id: 'a', kind: 'global', prompt: ' ' }] }), []);
});

test('目录任意命名、层级或空树都得到相同用途字段', () => {
  const input = { documents: [{ id: 'global', kind: 'global', prompt: 'artist:test, {{golden light}}, shiny armor, shiny armor' }, { id: 'role', kind: 'character', prompt: '1.2::silver armor, blue eyes::, smile' }] };
  const documents = preparePromptClassification({ ...input, directories: { revision: 7, nodes: [{ id: 'anything', parentId: null, name: '随便起名' }] } });
  const empty = preparePromptClassification({ ...input, directories: { revision: 8, nodes: [] } });
  assert.deepEqual(documents, empty);
  // 栏位数量跟随 7 类核心用途清单，另加一档 extra。
  assert.equal(documents[0].categories.length, PROMPT_PURPOSE_IDS.length + 1);
  const items = parsePromptClassification(JSON.stringify([
    { id: 'global', categories: ['purpose:atmosphere', 'purpose:atmosphere', 'purpose:clothing', 'purpose:clothing'] },
    { id: 'role', categories: ['extra', 'purpose:pose'] },
  ]), documents);
  assert.equal(items[0].sections['purpose:atmosphere'], 'artist:test, {{golden light}}');
  assert.equal(items[0].sections['purpose:clothing'], 'shiny armor, shiny armor');
  assert.equal(items[1].sections.extra, '1.2::silver armor, blue eyes::');
  assert.equal(items[1].sections['purpose:pose'], 'smile');
  assert.deepEqual(items[0].sectionMeta['purpose:clothing'], { source: 'ai', directoryName: '服饰穿搭' });
  assert.throws(() => parsePromptClassification(JSON.stringify([{ id: 'global', categories: ['purpose:style', 'purpose:style', 'purpose:clothing', 'purpose:clothing'] }, { id: 'role', categories: ['extra', 'purpose:pose'] }]), documents), /分类结果/);
  assert.throws(() => parsePromptClassification(JSON.stringify([{ id: 'global', categories: ['purpose:custom'] }, { id: 'role', categories: [] }]), documents), /分类结果/);
});
