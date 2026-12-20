import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyWorktreeEntry,
  formatWorktreeReport,
  isManagedWorktree,
  parseWorktreePorcelain,
} from '../../scripts/worktree-status.mjs';

test('parseWorktreePorcelain 正确解析含空格路径、分支、detached 与 prunable 条目', () => {
  const sample = [
    'worktree D:/NaiPromptManager',
    'HEAD 1111111111111111111111111111111111111111',
    'branch refs/heads/main',
    '',
    'worktree D:/NaiPromptManager-wt/fix topbar',
    'HEAD 2222222222222222222222222222222222222222',
    'branch refs/heads/wt/fix-topbar',
    '',
    'worktree D:/codex/worktrees/pr6-preview/NaiPromptManager',
    'HEAD 3333333333333333333333333333333333333333',
    'detached',
    'prunable gitdir file points to non-existent location',
  ].join('\n');

  const items = parseWorktreePorcelain(sample);
  assert.equal(items.length, 3);
  assert.equal(items[0].isMain, true);
  assert.equal(items[0].branch, 'main');
  assert.equal(items[1].isMain, false);
  assert.equal(items[1].path, 'D:/NaiPromptManager-wt/fix topbar');
  assert.equal(items[1].branch, 'wt/fix-topbar');
  assert.equal(items[2].detached, true);
  assert.equal(items[2].branch, null);
  assert.equal(items[2].prunable, true);
});

test('isManagedWorktree 区分约定并行目录与外部历史目录（Windows 大小写无关）', () => {
  const mainRoot = 'D:\\NaiPromptManager';
  assert.equal(isManagedWorktree({ path: 'd:/NaiPromptManager-wt/feat-a', branch: 'feat/a' }, mainRoot, true), true);
  assert.equal(isManagedWorktree({ path: 'D:/NaiPromptManager-b', branch: 'fix/b' }, mainRoot, true), true);
  assert.equal(isManagedWorktree({ path: 'E:/custom/dir', branch: 'wt/remote-task' }, mainRoot, true), true);
  assert.equal(isManagedWorktree({ path: 'D:/codex/worktrees/pr6/NaiPromptManager', branch: 'codex/pr6' }, mainRoot, true), false);
  assert.equal(isManagedWorktree({ path: 'D:/NaiPromptManager', branch: 'main', isMain: true }, mainRoot, true), false);
});

test('classifyWorktreeEntry 绝不把有未提交改动的并行分支误判为可合并', () => {
  const mainRoot = 'D:/NaiPromptManager';

  const ready = classifyWorktreeEntry({
    path: 'D:/NaiPromptManager-wt/task-a',
    branch: 'wt/task-a',
    exists: true,
    dirtyCount: 0,
    ahead: 2,
    behind: 0,
  }, { mainRoot, caseInsensitive: true });
  assert.equal(ready.status, 'ready_to_merge');

  const inProgress = classifyWorktreeEntry({
    path: 'D:/NaiPromptManager-wt/task-b',
    branch: 'wt/task-b',
    exists: true,
    dirtyCount: 3,
    ahead: 2,
    behind: 0,
  }, { mainRoot, caseInsensitive: true });
  assert.equal(inProgress.status, 'in_progress');

  const synced = classifyWorktreeEntry({
    path: 'D:/NaiPromptManager-wt/task-c',
    branch: 'wt/task-c',
    exists: true,
    dirtyCount: 0,
    ahead: 0,
    behind: 1,
  }, { mainRoot, caseInsensitive: true });
  assert.equal(synced.status, 'synced');

  const external = classifyWorktreeEntry({
    path: 'D:/codex/worktrees/pr6/NaiPromptManager',
    branch: 'codex/merge-pr6',
    exists: true,
    dirtyCount: 0,
    ahead: 2,
    behind: 700,
  }, { mainRoot, caseInsensitive: true });
  assert.equal(external.status, 'legacy_external');

  const broken = classifyWorktreeEntry({
    path: 'D:/NaiPromptManager-wt/deleted',
    branch: 'wt/deleted',
    exists: false,
    prunable: true,
  }, { mainRoot, caseInsensitive: true });
  assert.equal(broken.status, 'prunable');
});

test('formatWorktreeReport 默认仅展示活跃项并折叠外部历史项，--all 展示全部', () => {
  const items = [
    { path: 'D:/NaiPromptManager', branch: 'main', status: 'main', label: '主目录' },
    { path: 'D:/NaiPromptManager-wt/task-a', branch: 'wt/task-a', status: 'ready_to_merge', label: '待合并', dirtyCount: 0, ahead: 2, behind: 0, lastSubject: 'feat: polish topbar' },
    { path: 'D:/codex/worktrees/old/NaiPromptManager', branch: 'codex/old', status: 'legacy_external', label: '外部历史', dirtyCount: 0, ahead: 1, behind: 500, lastSubject: 'old commit' },
  ];

  const defaultText = formatWorktreeReport(items, { showAll: false });
  assert.match(defaultText, /\[待合并\] wt\/task-a/);
  assert.doesNotMatch(defaultText, /codex\/old/);
  assert.match(defaultText, /另有 1 个已同步\/外部历史\/失效 worktree 已折叠/);

  const allText = formatWorktreeReport(items, { showAll: true });
  assert.match(allText, /\[待合并\] wt\/task-a/);
  assert.match(allText, /\[外部历史\] codex\/old/);
});
