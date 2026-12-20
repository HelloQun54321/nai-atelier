#!/usr/bin/env node
/**
 * 只读巡检当前仓库的所有 Git worktree 状态：
 * - 区分「待合并（ready_to_merge）」「开发中（in_progress）」「已同步（synced）」「外部历史（legacy_external）」「失效可清理（prunable）」；
 * - 默认只汇报活跃并行 worktree（待合并 / 开发中），避免外部历史目录刷屏；
 * - 全程仅执行只读 Git 查询，不修改任何工作区或仓库状态。
 *
 * 用法：
 *   node scripts/worktree-status.mjs [--all] [--json] [--base main]
 */
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const STATUS_LABELS = {
  main: '主目录',
  ready_to_merge: '待合并',
  in_progress: '开发中',
  synced: '已同步',
  legacy_external: '外部历史',
  prunable: '已失效',
};

/** 规范化路径用于跨平台比较（统一正斜杠、去除末尾斜杠、Windows 下不区分盘符与大小写）。 */
export const normalizeComparePath = (input, caseInsensitive = process.platform === 'win32') => {
  const normalized = String(input ?? '')
    .trim()
    .replaceAll('\\', '/')
    .replace(/\/+$/, '');
  return caseInsensitive ? normalized.toLowerCase() : normalized;
};

/** 解析 `git worktree list --porcelain` 输出为结构化列表（首项始终为主工作区）。 */
export const parseWorktreePorcelain = (raw) => {
  const blocks = String(raw ?? '')
    .replace(/\r\n/g, '\n')
    .trim()
    .split(/\n{2,}/)
    .filter(Boolean);

  return blocks
    .map((block, index) => {
      const entry = {
        path: '',
        head: '',
        branch: null,
        detached: false,
        bare: false,
        locked: false,
        prunable: false,
        isMain: index === 0,
      };
      for (const line of block.split('\n')) {
        if (line.startsWith('worktree ')) {
          entry.path = line.slice('worktree '.length).trim();
        } else if (line.startsWith('HEAD ')) {
          entry.head = line.slice('HEAD '.length).trim();
        } else if (line.startsWith('branch ')) {
          const ref = line.slice('branch '.length).trim();
          entry.branch = ref.startsWith('refs/heads/') ? ref.slice('refs/heads/'.length) : ref;
        } else if (line === 'detached') {
          entry.detached = true;
        } else if (line === 'bare') {
          entry.bare = true;
        } else if (line === 'locked' || line.startsWith('locked ')) {
          entry.locked = true;
        } else if (line === 'prunable' || line.startsWith('prunable ')) {
          entry.prunable = true;
        }
      }
      return entry;
    })
    .filter(entry => Boolean(entry.path));
};

/**
 * 判断某个非主目录 worktree 是否属于本项目约定的并行工作区：
 * 1. 分支名以 `wt/` 开头；
 * 2. 位于主目录同级的 `<repoName>-wt/` 容器目录下；
 * 3. 位于主目录同级的 `<repoName>-*` 兄弟目录。
 */
export const isManagedWorktree = (entry, mainRoot, caseInsensitive = process.platform === 'win32') => {
  if (!entry || entry.isMain) return false;
  if (typeof entry.branch === 'string' && entry.branch.startsWith('wt/')) return true;

  const normMain = normalizeComparePath(mainRoot, caseInsensitive);
  const normEntry = normalizeComparePath(entry.path, caseInsensitive);
  const lastSlash = normMain.lastIndexOf('/');
  if (lastSlash < 0) return false;

  const parentDir = normMain.slice(0, lastSlash);
  const repoName = normMain.slice(lastSlash + 1);
  if (!repoName) return false;

  const wtContainerPrefix = `${parentDir}/${repoName}-wt/`;
  if (normEntry.startsWith(wtContainerPrefix)) return true;

  const siblingPrefix = `${parentDir}/${repoName}-`;
  if (normEntry.startsWith(siblingPrefix)) {
    const rest = normEntry.slice(siblingPrefix.length);
    return rest.length > 0 && !rest.includes('/');
  }
  return false;
};

/** 对单个 worktree 条目进行只读状态分类。 */
export const classifyWorktreeEntry = (entry, options = {}) => {
  const {
    mainRoot = '',
    caseInsensitive = process.platform === 'win32',
  } = options;

  if (entry.isMain) {
    return { ...entry, managed: false, status: 'main', label: STATUS_LABELS.main };
  }
  if (entry.prunable || entry.exists === false) {
    return { ...entry, managed: false, status: 'prunable', label: STATUS_LABELS.prunable };
  }

  const managed = isManagedWorktree(entry, mainRoot, caseInsensitive);
  if (!managed) {
    return { ...entry, managed: false, status: 'legacy_external', label: STATUS_LABELS.legacy_external };
  }
  if ((entry.dirtyCount ?? 0) > 0) {
    return { ...entry, managed: true, status: 'in_progress', label: STATUS_LABELS.in_progress };
  }
  if ((entry.ahead ?? 0) > 0) {
    return { ...entry, managed: true, status: 'ready_to_merge', label: STATUS_LABELS.ready_to_merge };
  }
  return { ...entry, managed: true, status: 'synced', label: STATUS_LABELS.synced };
};

/** 生成简洁的人类/Agent 易读巡检报告。 */
export const formatWorktreeReport = (items, options = {}) => {
  const { showAll = false, baseBranch = 'main' } = options;
  const nonMain = items.filter(item => item.status !== 'main');
  const active = nonMain.filter(item => item.status === 'ready_to_merge' || item.status === 'in_progress');
  const hidden = nonMain.filter(item => !active.includes(item));
  const visible = showAll ? nonMain : active;

  const lines = [];
  if (!visible.length) {
    lines.push('当前没有活跃的并行 worktree。');
  } else {
    for (const item of visible) {
      const refName = item.branch || (item.detached ? `detached@${String(item.head || '').slice(0, 8)}` : '(unknown)');
      const currentMark = item.isCurrent ? ' [当前目录]' : '';
      const details = [];
      if (item.dirtyCount > 0) details.push(`${item.dirtyCount} 项未提交改动`);
      else if (item.status !== 'prunable') details.push('工作区干净');
      if (typeof item.ahead === 'number') details.push(`领先 ${baseBranch} ${item.ahead} 提交`);
      if (typeof item.behind === 'number' && item.behind > 0) details.push(`落后 ${item.behind}`);
      const subject = item.lastSubject ? ` — ${item.lastSubject}` : '';
      lines.push(`- [${item.label}] ${refName}${currentMark}（${details.join('，')}）${subject} | ${item.path}`);
    }
  }

  if (!showAll && hidden.length > 0) {
    lines.push(`（另有 ${hidden.length} 个已同步/外部历史/失效 worktree 已折叠，可加 --all 查看）`);
  }
  return lines.join('\n');
};

const runGit = (cwd, args) => execFileSync('git', args, {
  cwd,
  encoding: 'utf8',
  windowsHide: true,
  stdio: ['ignore', 'pipe', 'pipe'],
}).trim();

const safeRunGit = (cwd, args) => {
  try {
    return runGit(cwd, args);
  } catch {
    return '';
  }
};

/** 实时只读扫描当前仓库所有 worktree。 */
export const inspectWorktrees = (cwd = process.cwd(), options = {}) => {
  const baseBranch = options.baseBranch || 'main';
  const currentTopLevel = runGit(cwd, ['rev-parse', '--show-toplevel']);
  const porcelain = runGit(cwd, ['worktree', 'list', '--porcelain']);
  const parsed = parseWorktreePorcelain(porcelain);
  const mainRoot = parsed[0]?.path || currentTopLevel;

  return parsed.map((entry) => {
    const exists = existsSync(entry.path);
    const isCurrent = normalizeComparePath(entry.path) === normalizeComparePath(currentTopLevel);
    let dirtyCount = 0;
    let ahead = 0;
    let behind = 0;
    let lastSubject = '';

    if (exists && !entry.bare && !entry.prunable) {
      const statusOut = safeRunGit(entry.path, ['status', '--porcelain']);
      dirtyCount = statusOut ? statusOut.split(/\r?\n/).filter(Boolean).length : 0;

      const refTarget = entry.branch || entry.head;
      if (refTarget) {
        const lr = safeRunGit(mainRoot, ['rev-list', '--left-right', '--count', `${baseBranch}...${refTarget}`]);
        const match = lr.match(/^(\d+)\s+(\d+)$/);
        if (match) {
          behind = Number(match[1]);
          ahead = Number(match[2]);
        }
        lastSubject = safeRunGit(mainRoot, ['log', '-1', '--format=%s', refTarget]);
      }
    }

    return classifyWorktreeEntry({
      ...entry,
      exists,
      isCurrent,
      dirtyCount,
      ahead,
      behind,
      lastSubject,
    }, { mainRoot });
  });
};

const parseCliArgs = (argv) => {
  let showAll = false;
  let asJson = false;
  let baseBranch = 'main';
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--all') showAll = true;
    else if (arg === '--json') asJson = true;
    else if (arg === '--base' && argv[i + 1]) {
      baseBranch = argv[i + 1];
      i += 1;
    }
  }
  return { showAll, asJson, baseBranch };
};

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const { showAll, asJson, baseBranch } = parseCliArgs(process.argv.slice(2));
    const items = inspectWorktrees(process.cwd(), { baseBranch });
    if (asJson) {
      const output = showAll
        ? items
        : items.filter(item => item.status === 'ready_to_merge' || item.status === 'in_progress');
      console.log(JSON.stringify({ baseBranch, items: output, totalNonMain: items.filter(i => i.status !== 'main').length }, null, 2));
    } else {
      console.log(formatWorktreeReport(items, { showAll, baseBranch }));
    }
  } catch (error) {
    console.error(`[worktree-status] 扫描失败：${error.message}`);
    process.exitCode = 1;
  }
}
