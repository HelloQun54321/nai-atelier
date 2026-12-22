import { describe, expect, it, vi } from 'vitest';
import { resetTagDictionaryCache } from '../../services/tagDictionary';
import {
  formatNumericWeight,
  insertPromptText,
  movePromptTagUnits,
  normalizeChineseCommas,
  parsePromptTags,
  planMutedTagsAfterMute,
  reanchorMutedTagsAfterDelete,
  removePromptTagTokens,
  resolveMutedTagSlots,
  resolvePromptTranslations,
  restoreMutedPromptTags,
  splitTrailingTopLevelComma,
  translateMissingPromptTags,
  transformPromptWeight,
  wrapPromptTag,
  wrapPromptTagTokens,
  type MutedPromptTagAnchor,
  type PromptTagToken,
} from '../../services/tagTranslations';

describe('removePromptTagTokens', () => {
  it.each([
    ['a, b, c', [1], 'a, c'],
    ['a, b, c', [0, 2], 'b'],
    ['a, a, a', [1], 'a, a'],
    ['1.4::a, b, c::, d', [0, 2], '1.4::b::, d'],
    ['1.4::a, b::, c', [0, 1], 'c'],
    ['{{a, b}}, c', [0], '{{b}}, c'],
    ['[[a, b]], c', [1], '[[a]], c'],
    ['{1.4::a, b::}, c', [0], '{1.4::b::}, c'],
    ['1.4::{a, b}::, c', [1], '1.4::{a}::, c'],
    ['{{a, b}, c}, d', [1], '{{a}, c}, d'],
    ['{{a, b}, c}, d', [0, 1], '{c}, d'],
    ['{{a}, {b, c}}, d', [1], '{{a}, {c}}, d'],
    ['{[a, b], c}, d', [0], '{[b], c}, d'],
    ['1.4::a,, b::, c', [1], '1.4::a::, c'],
    ['1.4::artist:foo, b::, c', [1], '1.4::artist:foo::, c'],
    ['a，b\nc|d', [0, 2], 'b\nd'],
    [' {{a, b}} ', [0, 1], ''],
  ] as Array<[string, number[], string]>)('从 %s 删除所选词，保留其他权重与位置', (prompt, indices, expected) => {
    const tokens = parsePromptTags(prompt);
    expect(removePromptTagTokens(prompt, tokens.filter((_, index) => indices.includes(index)))).toBe(expected);
  });

  it('没有选中项不改写原文，连续分隔符后的词保留准确位置', () => {
    const prompt = 'a,, b，\nc';
    const tokens = parsePromptTags(prompt);
    expect(tokens.map(token => prompt.slice(token.start, token.end))).toEqual(['a', 'b', 'c']);
    expect(removePromptTagTokens(prompt, [])).toBe(prompt);
  });
});

describe('parsePromptTags', () => {
  it('英文与中文逗号都作为 Tag 分隔符', () => {
    expect(parsePromptTags('masterpiece，1girl, blue eyes').map(item => item.lookupTag)).toEqual([
      'masterpiece',
      '1girl',
      'blue eyes',
    ]);
  });

  it('保留 @ @、^_^、...、:) 等纯符号 Danbooru Tag，同时忽略孤立的 @ 与空权重语法', () => {
    const prompt = 'kabedon, @ @, @_@, 1.2::@ @::, ^_^, >_<, ..., !?, :), @, ::, {{}}, ., -';
    const tags = parsePromptTags(prompt);
    expect(tags.map(item => item.lookupTag)).toEqual([
      '@ @',
      '@ @',
      '@ @',
      '^ ^',
      '> <',
      '...',
      '!?',
      ':)',
    ].reduce<string[]>((acc, item) => [...acc, item], ['kabedon']));
    expect(tags[3]).toMatchObject({ displayTag: '@ @', lookupTag: '@ @', groupKind: 'numeric', groupWeight: '1.2' });
    expect(removePromptTagTokens('kabedon, @ @, blush', [parsePromptTags('kabedon, @ @, blush')[1]])).toBe('kabedon, blush');
  });

  it('翻译查询会剥离常见权重语法，但保留原始展示文本', () => {
    expect(parsePromptTags('(blue eyes:1.2), {red hair}, 1.1::green eyes::')).toMatchObject([
      { id: '0:blue eyes', displayTag: 'blue eyes', lookupTag: 'blue eyes' },
      { id: '1:red hair', displayTag: 'red hair', lookupTag: 'red hair' },
      { id: '2:green eyes', displayTag: 'green eyes', lookupTag: 'green eyes' },
    ]);
  });

  it('保留 Tag 在原文中的位置和权重组信息', () => {
    const tags = parsePromptTags('1.4::anime style, fine lineart::, blue eyes');
    expect(tags[0]).toMatchObject({ displayTag: 'anime style', lookupTag: 'anime style', groupWeight: '1.4', groupKind: 'numeric' });
    expect(tags[1]).toMatchObject({ lookupTag: 'fine lineart', groupId: tags[0].groupId });
    expect(tags[2].groupId).toBeUndefined();
  });

  it('分隔符空格之后的权重组仍能被识别', () => {
    const tags = parsePromptTags('1.35::anime illustration, professional illustration::, 1.2::slightly fashionable cg::, 0.85::stylized digital human::, year_2026, 1.4::anime style::, {ink wash style}, 1.5::fine lineart, intricate linework::');
    expect(tags[0]).toMatchObject({ groupKind: 'numeric', groupWeight: '1.35', groupEdge: 'open' });
    expect(tags[1]).toMatchObject({ lookupTag: 'professional illustration', groupKind: 'numeric', groupWeight: '1.35', groupEdge: 'close' });
    expect(tags[2]).toMatchObject({ displayTag: 'slightly fashionable cg', groupKind: 'numeric', groupWeight: '1.2', groupEdge: 'both' });
    expect(tags[3]).toMatchObject({ displayTag: 'stylized digital human', groupKind: 'numeric', groupWeight: '0.85', groupEdge: 'both' });
    expect(tags[4].groupKind).toBeUndefined();
    expect(tags[4].groupEdge).toBeUndefined();
    expect(tags[5]).toMatchObject({ displayTag: 'anime style', groupKind: 'numeric', groupWeight: '1.4', groupEdge: 'both' });
    expect(tags[6]).toMatchObject({ displayTag: 'ink wash style', groupKind: 'brace', groupLevel: 1, groupEdge: 'both' });
    expect(tags[7]).toMatchObject({ displayTag: 'fine lineart', groupKind: 'numeric', groupWeight: '1.5', groupEdge: 'open' });
    expect(tags[8]).toMatchObject({ lookupTag: 'intricate linework', groupKind: 'numeric', groupWeight: '1.5', groupEdge: 'close', groupId: tags[7].groupId });
  });

  it('双层花括号按层级识别并标记为完整组', () => {
    const tags = parsePromptTags('{{ink wash style}}, year_2026');
    expect(tags[0]).toMatchObject({ displayTag: 'ink wash style', groupKind: 'brace', groupLevel: 2, groupEdge: 'both' });
    expect(tags[1].groupKind).toBeUndefined();
    expect(tags[1].groupEdge).toBeUndefined();
  });

  it('首尾各自带权重的子组不误判为两层共同权重，调整时保留子组', () => {
    const prompt = '{{a}, {b, c}}';
    const token = parsePromptTags(prompt)[0];
    expect(token.groupLevel).toBe(1);
    expect(transformPromptWeight(prompt, token, 'remove')).toBe('{a}, {b, c}');
    expect(transformPromptWeight(prompt, token, 'up')).toBe('{{{a}, {b, c}}}');
    expect(transformPromptWeight(prompt, token, 'down')).toBe('{a}, {b, c}');
  });

  it('按最简原则调整括号权重', () => {
    expect(transformPromptWeight('{{tag}}', { id: '1', displayTag: 'tag', lookupTag: 'tag', groupKind: 'brace', groupLevel: 2 }, 'down')).toBe('{tag}');
    expect(transformPromptWeight('{tag}', { id: '1', displayTag: 'tag', lookupTag: 'tag', groupKind: 'brace', groupLevel: 1 }, 'down')).toBe('tag');
    expect(transformPromptWeight('[tag]', { id: '1', displayTag: 'tag', lookupTag: 'tag', groupKind: 'bracket', groupLevel: 1 }, 'up')).toBe('tag');
    expect(transformPromptWeight('tag', { id: '1', displayTag: 'tag', lookupTag: 'tag' }, 'up')).toBe('{tag}');
  });

  it('括号加减每次走一层，两个方向都经过无权重', () => {
    const stages = ['[[tag]]', '[tag]', 'tag', '{tag}', '{{tag}}'];
    for (let index = 0; index < stages.length - 1; index++) {
      expect(transformPromptWeight(stages[index], parsePromptTags(stages[index])[0], 'up')).toBe(stages[index + 1]);
      expect(transformPromptWeight(stages[index + 1], parsePromptTags(stages[index + 1])[0], 'down')).toBe(stages[index]);
    }
  });

  it('数值权重支持自定义步进与直接赋值', () => {
    const token = { id: '1', displayTag: 'tag', lookupTag: 'tag', groupKind: 'numeric' as const, groupWeight: '1.2' };
    expect(transformPromptWeight('1.2::tag::', token, 'up', undefined, 0.01)).toBe('1.21::tag::');
    expect(transformPromptWeight('1.2::tag::', token, 'numeric', 0.95)).toBe('0.95::tag::');
  });

  it('明确应用括号换算值时保留精度，后续数值微调不截为两位小数', () => {
    const plain = parsePromptTags('tag')[0];
    expect(wrapPromptTag('tag', plain, 'numeric', 1.05 ** 2)).toBe('1.1025::tag::');
    expect(wrapPromptTagTokens('tag', [plain], 'numeric', 1.05 ** -2)).toBe('0.907029478458::tag::');
    const raw = '1.1025::tag::';
    expect(transformPromptWeight(raw, parsePromptTags(raw)[0], 'up')).toBe('1.2025::tag::');
    expect(transformPromptWeight(raw, parsePromptTags(raw)[0], 'down', undefined, 0.01)).toBe('1.0925::tag::');
  });

  it('添加权重按类型设定包装并可互相转换', () => {
    const plain = { id: '1', displayTag: 'tag', lookupTag: 'tag' };
    expect(wrapPromptTag('tag', plain, 'brace')).toBe('{tag}');
    expect(wrapPromptTag('tag', plain, 'bracket')).toBe('[tag]');
    expect(wrapPromptTag('tag', plain, 'numeric')).toBe('1.1::tag::');
    const numeric = { id: '1', displayTag: 'tag', lookupTag: 'tag', groupKind: 'numeric' as const, groupWeight: '1.2' };
    expect(wrapPromptTag('1.2::tag::', numeric, 'numeric', 1.35)).toBe('1.35::tag::');
    expect(wrapPromptTag('1.2::tag::', numeric, 'brace')).toBe('{tag}');
    expect(wrapPromptTag('{{tag}}', { id: '1', displayTag: 'tag', lookupTag: 'tag', groupKind: 'brace', groupLevel: 2 }, 'brace')).toBe('{tag}');
    expect(wrapPromptTag('a, b', plain, 'brace')).toBe('{a, b}');
  });

  describe('wrapPromptTagTokens', () => {
    it('多选散单元提示词加数值权重时连结为统一组', () => {
      const prompt = 'friedrich der grosse (azur lane), mature female, maid bikini';
      const tokens = parsePromptTags(prompt);
      // 选中前两项
      const selected = [tokens[0], tokens[1]];
      const result = wrapPromptTagTokens(prompt, selected, 'numeric', 1.2);
      expect(result).toBe('1.2::friedrich der grosse (azur lane), mature female::, maid bikini');
    });

    it('多选原本独立的数值权重标签加权时合并为统一组', () => {
      const prompt = '1.1::friedrich der grosse (azur lane)::,1.1::mature female::,maid bikini,pink pubic tattoo';
      const tokens = parsePromptTags(prompt);
      // 选中前两项
      const selected = [tokens[0], tokens[1]];
      const result = wrapPromptTagTokens(prompt, selected, 'numeric', 1.1);
      expect(result).toBe('1.1::friedrich der grosse (azur lane), mature female::,maid bikini,pink pubic tattoo');
    });

    it('多选三个及以上标签加数值权重连结为整体组', () => {
      const prompt = 'A, B, C, D';
      const tokens = parsePromptTags(prompt);
      const selected = [tokens[0], tokens[1], tokens[2]];
      const result = wrapPromptTagTokens(prompt, selected, 'numeric', 1.3);
      expect(result).toBe('1.3::A, B, C::, D');
    });

    it('多选非紧邻的标签加数值权重合并至首项位置并清除分散项', () => {
      const prompt = 'A, B, C, D';
      const tokens = parsePromptTags(prompt);
      // 选中 A 和 C（跳过 B）
      const selected = [tokens[0], tokens[2]];
      const result = wrapPromptTagTokens(prompt, selected, 'numeric', 1.2);
      expect(result).toBe('1.2::A, C::, B, D');
    });

    it('括号模式各打各的，为每个单元分别包裹括号', () => {
      const prompt = 'A, B, C';
      const tokens = parsePromptTags(prompt);
      const selected = [tokens[0], tokens[1]];
      expect(wrapPromptTagTokens(prompt, selected, 'brace')).toBe('{A}, {B}, C');
      expect(wrapPromptTagTokens(prompt, selected, 'bracket')).toBe('[A], [B], C');
    });

    it('原为复合数值组转换为括号模式时拆分为各自独立的括号', () => {
      const prompt = '1.2::A, B::, C';
      const tokens = parsePromptTags(prompt);
      const selected = [tokens[0], tokens[1]];
      expect(wrapPromptTagTokens(prompt, selected, 'brace')).toBe('{A}, {B}, C');
      expect(wrapPromptTagTokens(prompt, selected, 'bracket')).toBe('[A], [B], C');
    });
  });
});

describe('末尾未闭合的数值权重', () => {
  it('缺少结尾 :: 时仍标记为数值组，负号与正数都不当作普通词', () => {
    const negative = parsePromptTags('a, -0.34::low complexity');
    expect(negative[1]).toMatchObject({ displayTag: 'low complexity', groupKind: 'numeric', groupWeight: '-0.34', groupClosed: false, groupStart: 3, groupEnd: 24 });
    expect(negative[1].start).toBe(10);
    const positive = parsePromptTags('0.1::tag');
    expect(positive[0]).toMatchObject({ groupKind: 'numeric', groupWeight: '0.1', groupClosed: false });
  });

  it('已闭合的负号权重保持闭合组，行为不变', () => {
    expect(parsePromptTags('-0.34::low complexity::')[0]).toMatchObject({ groupKind: 'numeric', groupWeight: '-0.34', groupClosed: true });
    expect(parsePromptTags('0.3::nsfw::')[0]).toMatchObject({ groupKind: 'numeric', groupWeight: '0.3', groupClosed: true });
  });

  it('删除未闭合组内的个别词时保留开头权重，不吞掉结尾内容', () => {
    const prompt = '-0.34::low complexity, extra';
    const tokens = parsePromptTags(prompt);
    expect(removePromptTagTokens(prompt, [tokens[0]])).toBe('-0.34::extra');
  });

  it('未闭合组的移除与加减保留正文', () => {
    const prompt = '-0.34::low complexity';
    const token = parsePromptTags(prompt)[0];
    expect(transformPromptWeight(prompt, token, 'remove')).toBe('low complexity');
    expect(transformPromptWeight(prompt, token, 'up')).toBe('-0.24::low complexity');
    expect(transformPromptWeight(prompt, token, 'down')).toBe('-0.44::low complexity');
  });
});

describe('formatNumericWeight', () => {
  it('允许 0 与负向权重，不再被 0.1 下限截断', () => {
    expect(formatNumericWeight(0)).toBe('0');
    expect(formatNumericWeight(-0.1)).toBe('-0.1');
    expect(formatNumericWeight(-0.44)).toBe('-0.44');
    expect(formatNumericWeight(1.05 ** 2)).toBe('1.1025');
  });
});

describe('insertPromptText', () => {
  it('按插入位置补齐前后分隔符，可原位恢复屏蔽片段', () => {
    expect(insertPromptText('a, c', 3, 'b')).toEqual({ value: 'a, b, c', start: 3 });
    expect(insertPromptText('a', 1, 'b')).toEqual({ value: 'a, b', start: 3 });
    expect(insertPromptText('a,', 2, 'b')).toEqual({ value: 'a, b', start: 3 });
    expect(insertPromptText('', 0, '-0.34::low complexity::')).toEqual({ value: '-0.34::low complexity::', start: 0 });
  });

  it('支持末尾自动补逗号，以及权重组开头与结尾干净插入不产多余逗号', () => {
    expect(insertPromptText('1girl', 5, 'blue eyes', { trailingComma: true })).toEqual({ value: '1girl, blue eyes, ', start: 7 });
    expect(insertPromptText('', 0, '1girl', { trailingComma: true })).toEqual({ value: '1girl, ', start: 0 });
    expect(insertPromptText('2::alpha, beta::', 3, 'first')).toEqual({ value: '2::first, alpha, beta::', start: 3 });
    expect(insertPromptText('2::alpha, beta::', 14, 'last')).toEqual({ value: '2::alpha, beta, last::', start: 16 });
    expect(insertPromptText('2::alpha, beta,::', 14, 'last')).toEqual({ value: '2::alpha, beta, last,::', start: 16 });
    expect(insertPromptText('{alpha}', 1, 'first')).toEqual({ value: '{first, alpha}', start: 1 });
    expect(insertPromptText('{alpha}', 6, 'last')).toEqual({ value: '{alpha, last}', start: 8 });
    expect(insertPromptText('2::alpha::', 10, 'beta')).toEqual({ value: '2::alpha::, beta', start: 12 });
    expect(insertPromptText('1::a::, 2::beta::', 11, 'first')).toEqual({ value: '1::a::, 2::first, beta::', start: 11 });
  });
});

describe('中文逗号替换与解析容错', () => {
  it('自动替换双引号外的中文逗号，保留画面台词引号内的中文逗号', () => {
    expect(normalizeChineseCommas('1girl，blue eyes，2::smile::')).toBe('1girl,blue eyes,2::smile::');
    expect(normalizeChineseCommas('1girl，Text: "你好，世界"，smile')).toBe('1girl,Text: "你好，世界",smile');
    expect(normalizeChineseCommas('1girl，Text: “别动，站住”，smile')).toBe('1girl,Text: “别动，站住”,smile');
  });

  it('仅在顶层末尾逗号触发即时切分，权重组与括号内部逗号不误拆', () => {
    expect(splitTrailingTopLevelComma('1girl,')).toEqual({ committed: '1girl', rest: '' });
    expect(splitTrailingTopLevelComma('1girl， ')).toEqual({ committed: '1girl', rest: '' });
    expect(splitTrailingTopLevelComma('1.2::a, b')).toBeNull();
    expect(splitTrailingTopLevelComma('1.2::a, b::,')).toEqual({ committed: '1.2::a, b::', rest: '' });
    expect(splitTrailingTopLevelComma('{a, b},')).toEqual({ committed: '{a, b}', rest: '' });
    expect(splitTrailingTopLevelComma('alpha, beta')).toBeNull();
  });

  it('对称清理无数值前导 ::，并防止中间未闭合数值权重吞掉下一组权重', () => {
    const stray = parsePromptTags('masterpiece,::wet skin,steam::, :)');
    expect(stray.map(item => item.displayTag)).toEqual(['masterpiece', 'wet skin', 'steam', ':)']);

    const unclosedMid = parsePromptTags('1.2::a, b, 1.5::c::');
    expect(unclosedMid.map(item => ({ d: item.displayTag, w: item.groupWeight, c: item.groupClosed }))).toEqual([
      { d: 'a', w: '1.2', c: false },
      { d: 'b', w: '1.2', c: false },
      { d: 'c', w: '1.5', c: true },
    ]);
  });
});

describe('movePromptTagUnits 拖拽重排', () => {
  it('支持普通词重排、整组权重重排、组内成员调序、拖出组与拖入组', () => {
    const base = 'a, 2::b, c::, d';
    const tokens = parsePromptTags(base);
    // 普通词 d 拖到最前
    expect(movePromptTagUnits(base, { kind: 'token', tokenId: tokens[3].id }, { kind: 'top', beforeTokenIndex: 0 })).toBe('d, a, 2::b, c::');
    // 整组 2::b, c:: 拖到最前
    expect(movePromptTagUnits(base, { kind: 'group', groupId: tokens[1].groupId! }, { kind: 'top', beforeTokenIndex: 0 })).toBe('2::b, c::, a, d');
    // 组内成员 c 调序到 b 之前
    expect(movePromptTagUnits(base, { kind: 'token', tokenId: tokens[2].id }, { kind: 'group-member', groupId: tokens[1].groupId!, beforeMemberIndex: 0 })).toBe('a, 2::c, b::, d');
    // 组内成员 b 拖出到末尾
    expect(movePromptTagUnits(base, { kind: 'token', tokenId: tokens[1].id }, { kind: 'top', beforeTokenIndex: 4 })).toBe('a, 2::c::, d, b');
    // 普通词 a 拖入权重组末尾
    expect(movePromptTagUnits(base, { kind: 'token', tokenId: tokens[0].id }, { kind: 'group-member', groupId: tokens[1].groupId!, beforeMemberIndex: 2 })).toBe('2::b, c, a::, d');
    // 禁止整组直接嵌套进另一权重组
    const twoGroups = '1.5::x::, 2::b, c::';
    const gTokens = parsePromptTags(twoGroups);
    expect(movePromptTagUnits(twoGroups, { kind: 'group', groupId: gTokens[0].groupId! }, { kind: 'group-member', groupId: gTokens[1].groupId!, beforeMemberIndex: 0 })).toBe(twoGroups);
  });
});

describe('translateMissingPromptTags', () => {
  it('超过接口单次上限时分批翻译所有 Tag', async () => {
    const batches: string[][] = [];
    const originalFetch = globalThis.fetch;
    const fetchMock = vi.fn(async (_url: string, init: RequestInit) => {
      const tags = (JSON.parse(String(init.body)) as { tags: string[] }).tags;
      batches.push(tags);
      return { ok: true, json: async () => ({ items: tags.map(tag => ({ tag, chinese: `译:${tag}` })) }) } as Response;
    });
    vi.stubGlobal('fetch', fetchMock);
    try {
      const tags = Array.from({ length: 51 }, (_, index) => `translation-batch-test-${index}`);
      const translated = await translateMissingPromptTags(tags);
      expect(batches.map(batch => batch.length)).toEqual([50, 1]);
      expect(translated).toHaveLength(tags.length);
    } finally {
      vi.stubGlobal('fetch', originalFetch);
    }
  });

  it('免费模式下携带用户选定的线路列表与优先级顺序', async () => {
    const originalFetch = globalThis.fetch;
    const bodies: Array<Record<string, unknown>> = [];
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init: RequestInit) => {
      const parsed = JSON.parse(String(init.body)) as Record<string, unknown>;
      bodies.push(parsed);
      return {
        ok: true,
        json: async () => ({ items: [{ tag: 'sunset glow', chinese: '夕阳余晖', source: 'free' }] }),
      } as Response;
    }));
    try {
      await translateMissingPromptTags(['sunset glow'], { mode: 'free', providers: ['bilibili', 'microsoft'] });
      expect(bodies[0]).toMatchObject({ action: 'translate', mode: 'free', providers: ['bilibili', 'microsoft'] });
    } finally {
      vi.stubGlobal('fetch', originalFetch);
    }
  });
});

describe('resolvePromptTranslations', () => {
  it.each([51, 101])('查询 %i 条已保存翻译时按接口上限分批', async count => {
    const batches: string[][] = [];
    const originalFetch = globalThis.fetch;
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      if (url.startsWith('/tag-data/')) return { ok: true, json: async () => ({ shards: {}, chineseShards: {}, popular: {} }) } as Response;
      const body = JSON.parse(String(init?.body)) as { action: string; tags: string[] };
      expect(body.action).toBe('lookup');
      expect(body.tags.length).toBeLessThanOrEqual(50);
      batches.push(body.tags);
      return { ok: true, json: async () => ({ items: body.tags.map(tag => ({ tag, chinese: `译:${tag}` })) }) } as Response;
    }));
    try {
      const prompt = Array.from({ length: count }, (_, index) => `cached-lookup-regression-${count}-${index}`).join(', ');
      const result = await resolvePromptTranslations(parsePromptTags(prompt));
      expect(batches.map(batch => batch.length)).toEqual(count === 51 ? [50, 1] : [50, 50, 1]);
      expect(result).toHaveLength(count);
      expect(result.every(item => item.source === 'ai' && item.chinese === `译:${item.lookupTag}`)).toBe(true);
    } finally {
      vi.stubGlobal('fetch', originalFetch);
    }
  });

  it('显式 artist: 前缀与词库画师标记为 artist 不进缺失翻译，互动前缀复用词库主体译文', async () => {
    resetTagDictionaryCache();
    const originalFetch = globalThis.fetch;
    const requestedLookupTags: string[] = [];
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      if (url.startsWith('/tag-data/manifest.json')) {
        return {
          ok: true,
          json: async () => ({
            generatedAt: 'test',
            shards: { 'hu': 'hu.json', 'as': 'as.json', 'di': 'di.json' },
            chineseShards: {},
            popular: {},
          }),
        } as Response;
      }
      if (url.includes('/tag-data/shards/hu.json')) {
        return { ok: true, json: async () => [['hugging', '拥抱', 0, 1000, 1]] } as Response;
      }
      if (url.includes('/tag-data/shards/as.json')) {
        return { ok: true, json: async () => [['ask artist', '', 1, 500, 1]] } as Response;
      }
      if (url.includes('/tag-data/shards/di.json')) {
        return { ok: true, json: async () => [] } as Response;
      }
      const body = JSON.parse(String(init?.body)) as { action: string; tags: string[] };
      requestedLookupTags.push(...body.tags);
      return {
        ok: true,
        json: async () => ({
          items: body.tags.includes('custom free tag')
            ? [{ tag: 'custom free tag', chinese: '免费机翻结果', source: 'free' }]
            : [],
        }),
      } as Response;
    }));
    try {
      const tokens = parsePromptTags('artist:dino_new, ask_artist, source#hugging, custom_free_tag');
      expect(tokens[0].artistPrefix).toBe(true);
      const resolved = await resolvePromptTranslations(tokens);
      expect(resolved[0]).toMatchObject({ lookupTag: 'dino new', source: 'artist' });
      expect(resolved[1]).toMatchObject({ lookupTag: 'ask artist', source: 'artist' });
      expect(resolved[2]).toMatchObject({ lookupTag: 'source#hugging', chinese: '发起：拥抱', source: 'dictionary' });
      expect(resolved[3]).toMatchObject({ lookupTag: 'custom free tag', chinese: '免费机翻结果', source: 'free' });
      expect(requestedLookupTags).not.toContain('dino new');
      expect(requestedLookupTags).not.toContain('ask artist');
    } finally {
      vi.stubGlobal('fetch', originalFetch);
    }
  });
});

type TestMutedTag = MutedPromptTagAnchor & { label: string };

const visualCapsules = (value: string, mutedTags: readonly TestMutedTag[]): string[] => {
  const tokens = parsePromptTags(value);
  const { before, end } = resolveMutedTagSlots(tokens, mutedTags);
  const visual: string[] = [];
  for (let slot = 0; slot < tokens.length; slot++) {
    for (const item of before.get(slot) ?? []) visual.push(item.label);
    visual.push(tokens[slot].displayTag);
  }
  for (const item of end) visual.push(item.label);
  return visual;
};

let mutedCounter = 0;
const hideTags = (value: string, mutedTags: readonly TestMutedTag[], labels: readonly string[]) => {
  const tokens = parsePromptTags(value);
  const selected = new Map<string, PromptTagToken>();
  for (const token of tokens) {
    if (!labels.includes(token.lookupTag)) continue;
    if (token.groupId) {
      for (const member of tokens) {
        if (member.groupId === token.groupId) selected.set(member.id, member);
      }
    } else {
      selected.set(token.id, token);
    }
  }
  const selectedTokens = tokens.filter(token => selected.has(token.id));
  const groups = new Map<string, PromptTagToken[]>();
  for (const token of selectedTokens) {
    const key = token.groupId || token.id;
    groups.set(key, [...(groups.get(key) ?? []), token]);
  }
  const newGroups = [...groups.values()].flatMap(members => {
    const first = members[0];
    const last = members[members.length - 1];
    const raw = value.slice(first.groupStart ?? first.start!, first.groupEnd ?? last.end ?? first.start!);
    if (!raw.trim()) return [];
    return [{
      tag: {
        id: `test-muted-${++mutedCounter}`,
        raw,
        label: members.map(member => member.displayTag).join(', '),
      },
      tokenIds: members.map(member => member.id),
    }];
  });
  return {
    value: removePromptTagTokens(value, selectedTokens),
    mutedTags: planMutedTagsAfterMute(tokens, mutedTags, selectedTokens, newGroups),
  };
};

describe('提示词屏蔽锚点与合并恢复', () => {
  it('批量连续隐藏中间一段时共用同一槽位且不与后续正常词交错', () => {
    let state = { value: 'alpha, h0, h1, h2, beta, gamma', mutedTags: [] as TestMutedTag[] };
    state = hideTags(state.value, state.mutedTags, ['h0', 'h1', 'h2']);
    expect(state.value).toBe('alpha, beta, gamma');
    expect(state.mutedTags.map(item => ({ before: item.beforeTag, after: item.afterTag, index: item.originalIndex }))).toEqual([
      { before: 'alpha', after: 'beta', index: 1 },
      { before: 'alpha', after: 'beta', index: 1 },
      { before: 'alpha', after: 'beta', index: 1 },
    ]);
    expect(visualCapsules(state.value, state.mutedTags)).toEqual(['alpha', 'h0', 'h1', 'h2', 'beta', 'gamma']);
    const { before } = resolveMutedTagSlots(parsePromptTags(state.value), state.mutedTags);
    expect(before.get(1)?.map(item => item.label)).toEqual(['h0', 'h1', 'h2']);
  });

  it('批量非连续隐藏保持各自槽位与顺序', () => {
    let state = { value: 'a, h0, b, h1, c', mutedTags: [] as TestMutedTag[] };
    state = hideTags(state.value, state.mutedTags, ['h0', 'h1']);
    expect(state.value).toBe('a, b, c');
    expect(state.mutedTags.map(item => ({ before: item.beforeTag, after: item.afterTag, index: item.originalIndex }))).toEqual([
      { before: 'a', after: 'b', index: 1 },
      { before: 'b', after: 'c', index: 2 },
    ]);
    expect(visualCapsules(state.value, state.mutedTags)).toEqual(['a', 'h0', 'b', 'h1', 'c']);
  });

  it('批量隐藏到末尾与全部隐藏都归入末尾槽位', () => {
    let tail = { value: 'alpha, h0, h1', mutedTags: [] as TestMutedTag[] };
    tail = hideTags(tail.value, tail.mutedTags, ['h0', 'h1']);
    expect(tail.value).toBe('alpha');
    expect(resolveMutedTagSlots(parsePromptTags(tail.value), tail.mutedTags).end.map(item => item.label)).toEqual(['h0', 'h1']);
    expect(visualCapsules(tail.value, tail.mutedTags)).toEqual(['alpha', 'h0', 'h1']);

    let all = { value: 'h0, h1, h2', mutedTags: [] as TestMutedTag[] };
    all = hideTags(all.value, all.mutedTags, ['h0', 'h1', 'h2']);
    expect(all.value).toBe('');
    expect(resolveMutedTagSlots(parsePromptTags(all.value), all.mutedTags).end.map(item => item.label)).toEqual(['h0', 'h1', 'h2']);
    expect(visualCapsules(all.value, all.mutedTags)).toEqual(['h0', 'h1', 'h2']);
  });

  it('分步隐藏逆序、正序与中间补齐都维持原始视觉顺序', () => {
    let reverse = { value: 'a, h0, h1, b', mutedTags: [] as TestMutedTag[] };
    reverse = hideTags(reverse.value, reverse.mutedTags, ['h1']);
    reverse = hideTags(reverse.value, reverse.mutedTags, ['h0']);
    expect(reverse.value).toBe('a, b');
    expect(visualCapsules(reverse.value, reverse.mutedTags)).toEqual(['a', 'h0', 'h1', 'b']);

    let forward = { value: 'a, h0, h1, b', mutedTags: [] as TestMutedTag[] };
    forward = hideTags(forward.value, forward.mutedTags, ['h0']);
    forward = hideTags(forward.value, forward.mutedTags, ['h1']);
    expect(forward.value).toBe('a, b');
    expect(visualCapsules(forward.value, forward.mutedTags)).toEqual(['a', 'h0', 'h1', 'b']);

    let middle = { value: 'a, h0, h1, h2, b', mutedTags: [] as TestMutedTag[] };
    middle = hideTags(middle.value, middle.mutedTags, ['h0', 'h2']);
    expect(middle.value).toBe('a, h1, b');
    expect(visualCapsules(middle.value, middle.mutedTags)).toEqual(['a', 'h0', 'h1', 'h2', 'b']);
    middle = hideTags(middle.value, middle.mutedTags, ['h1']);
    expect(middle.value).toBe('a, b');
    expect(visualCapsules(middle.value, middle.mutedTags)).toEqual(['a', 'h0', 'h1', 'h2', 'b']);
  });

  it('重复 tag 存在时按原插槽局部精确区分锚点', () => {
    const visibleTokens = parsePromptTags('red, a, red, b');
    const muted: TestMutedTag[] = [
      { id: 'before-b', raw: 'x', label: 'x', beforeTag: 'red', afterTag: 'b', originalIndex: 3 },
      { id: 'before-second-red', raw: 'y', label: 'y', beforeTag: 'a', afterTag: 'red', originalIndex: 2 },
      { id: 'before-a', raw: 'z', label: 'z', beforeTag: 'red', afterTag: 'a', originalIndex: 1 },
    ];
    const { before, end } = resolveMutedTagSlots(visibleTokens, muted);
    expect(end).toEqual([]);
    expect(before.get(0)).toBeUndefined();
    expect(before.get(1)?.map(item => item.id)).toEqual(['before-a']);
    expect(before.get(2)?.map(item => item.id)).toEqual(['before-second-red']);
    expect(before.get(3)?.map(item => item.id)).toEqual(['before-b']);
  });

  it('锚点候选在后文增删后仍能定位到正确相邻槽位', () => {
    const visibleTokens = parsePromptTags('inserted, a, red, b');
    const muted: TestMutedTag[] = [
      { id: 'shifted', raw: 'h', label: 'h', beforeTag: 'a', afterTag: 'red', originalIndex: 1 },
    ];
    const { before, end } = resolveMutedTagSlots(visibleTokens, muted);
    expect(end).toEqual([]);
    expect(before.get(0)).toBeUndefined();
    expect(before.get(2)?.map(item => item.id)).toEqual(['shifted']);
  });

  it('批量恢复中间块、末尾块与全部隐藏都不会倒序或错位', () => {
    let middle = { value: 'alpha, h0, h1, h2, beta', mutedTags: [] as TestMutedTag[] };
    middle = hideTags(middle.value, middle.mutedTags, ['h0', 'h1', 'h2']);
    expect(middle.value).toBe('alpha, beta');
    middle = restoreMutedPromptTags(middle.value, middle.mutedTags, middle.mutedTags.map(item => item.id));
    expect(middle.value).toBe('alpha, h0, h1, h2, beta');
    expect(middle.mutedTags).toEqual([]);
    expect(visualCapsules(middle.value, middle.mutedTags)).toEqual(['alpha', 'h0', 'h1', 'h2', 'beta']);

    let tail = { value: 'alpha, h0, h1, h2', mutedTags: [] as TestMutedTag[] };
    tail = hideTags(tail.value, tail.mutedTags, ['h0', 'h1', 'h2']);
    expect(tail.value).toBe('alpha');
    tail = restoreMutedPromptTags(tail.value, tail.mutedTags, tail.mutedTags.map(item => item.id));
    expect(tail.value).toBe('alpha, h0, h1, h2');

    let all = { value: 'h0, h1, h2', mutedTags: [] as TestMutedTag[] };
    all = hideTags(all.value, all.mutedTags, ['h0', 'h1', 'h2']);
    expect(all.value).toBe('');
    all = restoreMutedPromptTags(all.value, all.mutedTags, all.mutedTags.map(item => item.id));
    expect(all.value).toBe('h0, h1, h2');
    expect(all.mutedTags).toEqual([]);
  });

  it('局部恢复中间隐藏项后，前后隐藏项仍留在正确位置', () => {
    let state = { value: 'alpha, h0, h1, h2, beta', mutedTags: [] as TestMutedTag[] };
    state = hideTags(state.value, state.mutedTags, ['h0', 'h1', 'h2']);
    const h1 = state.mutedTags.find(item => item.label === 'h1')!;
    const restored = restoreMutedPromptTags(state.value, state.mutedTags, [h1.id]);
    expect(restored.value).toBe('alpha, h1, beta');
    expect(restored.mutedTags.map(item => item.label)).toEqual(['h0', 'h2']);
    expect(restored.mutedTags).toMatchObject([
      { label: 'h0', beforeTag: 'alpha', afterTag: 'h1', originalIndex: 1 },
      { label: 'h2', beforeTag: 'h1', afterTag: 'beta', originalIndex: 2 },
    ]);
    expect(visualCapsules(restored.value, restored.mutedTags)).toEqual(['alpha', 'h0', 'h1', 'h2', 'beta']);

    const allRestored = restoreMutedPromptTags(restored.value, restored.mutedTags, restored.mutedTags.map(item => item.id));
    expect(allRestored.value).toBe('alpha, h0, h1, h2, beta');
    expect(allRestored.mutedTags).toEqual([]);
  });

  it('权重组整组隐藏与恢复保留原始包装，删除相邻可见词后剩余隐藏项重锚定', () => {
    let state = { value: '1.2::alpha, beta::, gamma, delta', mutedTags: [] as TestMutedTag[] };
    state = hideTags(state.value, state.mutedTags, ['alpha']);
    expect(state.value).toBe('gamma, delta');
    expect(state.mutedTags).toHaveLength(1);
    expect(state.mutedTags[0]).toMatchObject({ label: 'alpha, beta', raw: '1.2::alpha, beta::' });
    expect(visualCapsules(state.value, state.mutedTags)).toEqual(['alpha, beta', 'gamma', 'delta']);
    const restored = restoreMutedPromptTags(state.value, state.mutedTags, [state.mutedTags[0].id]);
    expect(restored.value).toBe('1.2::alpha, beta::, gamma, delta');
    expect(restored.mutedTags).toEqual([]);

    let hidden = { value: 'a, x, b, c', mutedTags: [] as TestMutedTag[] };
    hidden = hideTags(hidden.value, hidden.mutedTags, ['x']);
    expect(hidden.value).toBe('a, b, c');
    const tokens = parsePromptTags(hidden.value);
    const removed = tokens.filter(token => token.lookupTag === 'a' || token.lookupTag === 'b');
    const reanchored = reanchorMutedTagsAfterDelete(tokens, hidden.mutedTags, removed);
    expect(reanchored).toHaveLength(1);
    expect(reanchored[0]).toMatchObject({ label: 'x', beforeTag: undefined, afterTag: 'c', originalIndex: 0 });
    expect(visualCapsules('c', reanchored)).toEqual(['x', 'c']);
    expect(restoreMutedPromptTags('c', reanchored, [reanchored[0].id]).value).toBe('x, c');
  });
});
