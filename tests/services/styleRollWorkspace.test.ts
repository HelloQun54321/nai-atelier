import { expect, it } from 'vitest';
import { candidateFixture, rollFixture, rollImageFixture } from '../fixtures/styleRoll';
import { rollFavoriteMatches, rollPendingCandidates, rollWorkspaceCandidates } from '../../services/styleRollWorkspace';

const fixture = () => {
  const e = rollFixture();
  e.candidates = [candidateFixture('old', 'old_artist'), { ...candidateFixture('saved', 'saved_artist'), savedChainId: 'chain' }, candidateFixture('pending'), { ...candidateFixture('trash'), archived: true }];
  e.rounds = [{ id: 'old-round', candidateIds: ['old'], createdAt: 1, closedAt: 2 }, { id: 'current', candidateIds: ['saved', 'pending'], createdAt: 3 }];
  return { e, images: new Map([['saved', rollImageFixture(e, e.candidates[1])]]) };
};
const view = { filter: 'all', roundId: '', query: '', sort: 'new' };

it('全部如实展示成图与待生成，编号、画师与轮次筛选一致，并按新旧排序', () => {
  const { e, images } = fixture();
  expect(rollWorkspaceCandidates(e, images, view).map(item => item.id)).toEqual(['saved', 'pending', 'old']);
  expect(rollWorkspaceCandidates(e, images, { ...view, sort: 'old' }).map(item => item.id)).toEqual(['old', 'saved', 'pending']);
  // 归档是历史遗留状态，任何视图都不再展示它（丢弃已改为直接删除）。
  expect(rollWorkspaceCandidates(e, images, { ...view, query: 'OLD artist' }).map(item => item.id)).toEqual(['old']);
  expect(rollWorkspaceCandidates(e, images, { ...view, query: '#2' }).map(item => item.id)).toEqual(['saved']);
  expect(rollWorkspaceCandidates(e, images, { ...view, query: '2' }).map(item => item.id)).toEqual(['saved']);
  expect(rollWorkspaceCandidates(e, images, { ...view, roundId: 'current' }).map(item => item.id)).toEqual(['saved', 'pending']);
  expect(rollWorkspaceCandidates(e, images, { ...view, roundId: 'missing' })).toEqual([]);
});

it('补齐仅取当前未结束轮次，不混入历史缺图，关闭轮次后仍可手选生成', () => {
  const { e, images } = fixture();
  expect(rollPendingCandidates(e, images).map(item => item.id)).toEqual(['pending']);
  e.rounds[1].closedAt = 4;
  expect(rollPendingCandidates(e, images)).toEqual([]);
  expect(rollPendingCandidates(e, images, ['old']).map(item => item.id)).toEqual(['old']);
});

it('手选补图排除已出图和回收站项', () => {
  const { e, images } = fixture();
  expect(rollPendingCandidates(e, images, e.candidates.map(item => item.id)).map(item => item.id)).toEqual(['old', 'pending']);
});

it('候选搜索同时匹配画师中文名', () => {
  const { e, images } = fixture();
  const aliases = new Map([['old artist', '旧画师'], ['saved artist', '收藏画师']]);
  expect(rollWorkspaceCandidates(e, images, { ...view, query: '旧画师' }, aliases).map(item => item.id)).toEqual(['old']);
  expect(rollWorkspaceCandidates(e, images, { ...view, query: '收藏' }, aliases).map(item => item.id)).toEqual(['saved']);
});

it('已出图但未保存仅显示有图片、未关联风格串且未归档的候选，并叠加搜索和轮次', () => {
  const { e, images } = fixture();
  const completed = candidateFixture('completed', 'done_artist');
  e.candidates.push(completed);
  e.rounds[1].candidateIds.push(completed.id);
  images.set(completed.id, rollImageFixture(e, completed));
  images.set('trash', rollImageFixture(e, e.candidates[3]));

  expect(rollWorkspaceCandidates(e, images, { ...view, filter: 'unsaved' }).map(item => item.id)).toEqual(['completed']);
  expect(rollWorkspaceCandidates(e, images, { ...view, filter: 'unsaved', roundId: 'current', query: 'done_artist' }).map(item => item.id)).toEqual(['completed']);
  expect(rollWorkspaceCandidates(e, images, { ...view, filter: 'unsaved', roundId: 'old-round' })).toEqual([]);
});

it('收藏筛选只看已出图候选，未出图配方不算未收藏图片，回收站项不混入', () => {
  const { e, images } = fixture();
  images.set('old', rollImageFixture(e, e.candidates[0]));
  images.set('trash', rollImageFixture(e, e.candidates[3]));
  const favorites = new Set(['saved', 'trash']);
  expect(rollWorkspaceCandidates(e, images, { ...view, filter: 'favorited' }, undefined, favorites).map(item => item.id)).toEqual(['saved']);
  // 「未收藏」筛选已移除：它只是「全部减已收藏」，没有独立价值。
  expect(rollWorkspaceCandidates(e, images, { ...view, filter: 'favorited' })).toEqual([]);
  expect(rollWorkspaceCandidates(e, images, { ...view, filter: 'favorited', roundId: 'old-round' }, undefined, favorites)).toEqual([]);
  expect(e.candidates.filter(candidate => rollFavoriteMatches(candidate, images, favorites, false)).map(item => item.id)).toEqual(['old']);
  expect(e.candidates.filter(candidate => rollFavoriteMatches(candidate, images, favorites, true)).map(item => item.id)).toEqual(['saved', 'trash']);
});

it('已保存筛选只返回已关联风格串且未归档的候选', () => {
  const { e, images } = fixture();
  e.candidates[3].savedChainId = 'archived-chain';
  expect(rollWorkspaceCandidates(e, images, { ...view, filter: 'saved' }).map(item => item.id)).toEqual(['saved']);
  expect(rollWorkspaceCandidates(e, images, { ...view, filter: 'saved', roundId: 'old-round' })).toEqual([]);
});

it('轮内按提交顺序浏览，历史重复补图不改变原来的轮次', () => {
  const { e, images } = fixture();
  e.rounds.push({ id: 'legacy-retry', candidateIds: ['old', 'pending'], createdAt: 8 });
  expect(rollWorkspaceCandidates(e, images, view).map(item => item.id)).toEqual(['saved', 'pending', 'old']);
  expect(rollWorkspaceCandidates(e, images, { ...view, roundId: 'legacy-retry' })).toEqual([]);
  expect(rollPendingCandidates(e, images, ['pending', 'old', 'pending']).map(item => item.id)).toEqual(['pending', 'old']);
});
