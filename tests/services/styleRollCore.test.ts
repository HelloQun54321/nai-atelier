import { expect, it } from 'vitest';
import { candidateFixture, rollFixture, seededRandom } from '../fixtures/styleRoll';
import { DEFAULT_NEW_ROLL_RULES, parseRollArtists, removeRollCandidates, rollCandidates, rollSignature, validateRollExperiment } from '../../services/styleRoll';
import { drawRollCandidates, indexRollLibrary, prepareRollPool, recentRollArtistCounts } from '../../services/styleRollCore.mjs';
import { beginRollRound } from '../../services/styleRollWorkflow';

it('高倍率收藏与组合去重同时开启，8 取 4 的 70 组按实际剩余数给足张数', () => {
  const e = rollFixture();
  e.rules = { ...DEFAULT_NEW_ROLL_RULES, preferredMultiplier: 100, repeatCooldown: 'off' };
  const preferredTags = ['alpha', 'beta', 'gamma', 'delta'];
  const random = seededRandom(42);
  for (const expected of [24, 24, 22]) {
    const pool = prepareRollPool(e, undefined, { preferredTags });
    expect(pool.summary).toEqual({ available: 8, fixed: 0, possible: expected, error: '' });
    const added = rollCandidates(e, 24, { random, preferredTags });
    expect(added).toHaveLength(expected);
    e.candidates.push(...added);
  }
  expect(new Set(e.candidates.map(item => item.tags.map(entry => entry.tag).sort().join(','))).size).toBe(70);
  expect(() => rollCandidates(e, 1, { preferredTags })).toThrow('没有新的组合');
});

it('极端重复的随机序列也能填满可行名额，不放宽保底、固定、屏蔽或权重', () => {
  const e = rollFixture();
  e.pinnedArtists = ['alpha'];
  e.rules = { ...DEFAULT_NEW_ROLL_RULES, preferredMinArtists: 2, preferredMultiplier: Number.MAX_SAFE_INTEGER, minWeight: 1, maxWeight: 1 };
  const options = { preferredTags: ['alpha', 'beta', 'gamma'], blockedTags: ['theta'], random: () => 0 };
  const batch = rollCandidates(e, 24, options);
  // 固定一人，在剩下的 6 人中选 3 人，减去 4 位普通画师独自填满的情况。
  expect(batch).toHaveLength(16);
  expect(new Set(batch.map(item => rollSignature(item.tags))).size).toBe(16);
  for (const candidate of batch) {
    expect(candidate.tags[0].tag).toBe('alpha');
    expect(candidate.tags.some(item => item.tag === 'beta' || item.tag === 'gamma')).toBe(true);
    expect(candidate.tags.every(item => item.tag !== 'theta' && item.weight === 1)).toBe(true);
  }
});

it('全固定时按画师与权重对去重，满 64 人时不受组合数溢出影响', () => {
  const e = rollFixture();
  e.pinnedArtists = Array.from({ length: 64 }, (_, n) => 'fixed_' + n);
  e.rules = { ...DEFAULT_NEW_ROLL_RULES, minArtists: 64, maxArtists: 64 };
  const batch = rollCandidates(e, 24, { random: () => 0 });
  expect(new Set(batch.map(item => rollSignature(item.tags))).size).toBe(24);
  expect(batch.every(item => item.tags.length === 64)).toBe(true);
});

it('普通库与提取池使用同一身份，括号、转义、下划线和全角写法不能绕开屏蔽与去重', () => {
  const names = ['CAT(abc)', 'cat (abc)', 'ＣＡＴ＿（ａｂｃ）', 'cat \\(abc\\)', 'other'];
  expect(indexRollLibrary(names).size).toBe(2);
  expect(parseRollArtists(names.join(','))).toHaveLength(2);
  const e = rollFixture();
  e.artists = [];
  e.rules = { ...DEFAULT_NEW_ROLL_RULES, minArtists: 1, maxArtists: 1 };
  const one = beginRollRound(e, names, 4, { blockedTags: ['cat (abc)'] });
  expect(one.candidates.map(item => item.tags[0].tag)).toEqual(['other']);
  const pool = prepareRollPool(e, names, { sampledOnly: true, sampledTags: new Set(['cat (abc)']), preferredTags: ['CAT(abc)'] });
  expect(pool.summary).toMatchObject({ available: 1, possible: 1 });
  const pinned = { ...e, pinnedArtists: ['ＣＡＴ(abc)'] };
  expect(() => beginRollRound(pinned, names, 1, { blockedTags: ['cat (abc)'] })).toThrow('固定画师不可用');
  const history = [candidateFixture('old', 'cat(abc)')];
  expect(prepareRollPool({ ...e, candidates: history }, names).summary.possible).toBe(1);
  expect(history[0].tags[0].tag).toBe('cat(abc)');
});

it('旧双别名配方可读，旧覆盖中的排除优先于任意顺序的同名条目', () => {
  const e = rollFixture();
  e.artists = ['cat(abc)', 'cat (abc)'].map((tag, n) => ({ tag, locked: false, weight: 1, excluded: !n }));
  e.candidates = [{ ...candidateFixture('old'), tags: e.artists.map(({ tag, weight }) => ({ tag, weight })) }];
  expect(() => validateRollExperiment(e)).not.toThrow();
  e.rules = { ...DEFAULT_NEW_ROLL_RULES, minArtists: 1, maxArtists: 1 };
  for (const artists of [e.artists, [...e.artists].reverse()]) {
    const next = beginRollRound({ ...e, artists }, ['cat(abc)', 'other'], 1);
    expect(next.candidates.at(-1)?.tags[0].tag).toBe('other');
    expect(next.candidates[0]).toEqual(e.candidates[0]);
  }
});

it('旧补图引用不重复降权，自动清理后的近两轮降权与原记录一致，后续只滚动保留两轮', () => {
  const e = rollFixture();
  e.rules = { ...DEFAULT_NEW_ROLL_RULES, minArtists: 1, maxArtists: 1 };
  e.candidates = [candidateFixture('a', 'alpha'), candidateFixture('b', 'beta')];
  e.rounds = ['a', 'b', 'a'].map((id, i) => ({ id: 'r' + i, createdAt: i, candidateIds: [id] }));
  const recentArtistCounts = recentRollArtistCounts(e);
  expect(recentArtistCounts).toEqual([[['beta', 1]], [['alpha', 1]]]);
  const pruned = { ...removeRollCandidates(e, ['a', 'b']), recentArtistCounts };
  const result = beginRollRound(pruned, [], 1);
  expect(result.recentArtistCounts).toHaveLength(2);
  expect(result.recentArtistCounts?.[1]).toEqual([['beta', 1]]);
  expect(() => validateRollExperiment(result)).not.toThrow();
  expect(() => validateRollExperiment({ ...result, recentArtistCounts: [[], [], []] })).toThrow('画风轮次资料无效');
  expect(() => validateRollExperiment({ ...result, recentArtistCounts: [[['alpha', 99]]] })).toThrow('画风轮次资料无效');
  const pool = prepareRollPool(pruned);
  const random = seededRandom(49);
  let count = 0;
  for (let i = 0; i < 500; i++) if (drawRollCandidates(pool, 1, () => 'id', random)[0].tags[0].tag === 'beta') count++;
  expect(count).toBeLessThan(47);
});

it('按人数范围、有效保底和历史权重计算剩余，不重复扣除历史别名', () => {
  const e = rollFixture();
  e.artists = parseRollArtists('alpha, beta, gamma');
  e.rules = { minArtists: 1, maxArtists: 2, minWeight: 1, maxWeight: 1.1, preferredMinArtists: 1 };
  e.candidates = [candidateFixture('a', 'alpha'), candidateFixture('aa', 'ALPHA'), candidateFixture('b', 'beta')];
  // alpha 单人 2 种、含 alpha 的双人 8 种，旧配方只占 1 种。
  expect(prepareRollPool(e, undefined, { preferredTags: ['alpha'] }).summary.possible).toBe(9);
  expect(rollCandidates(e, 24, { preferredTags: ['alpha'], random: () => 0 })).toHaveLength(9);
});
