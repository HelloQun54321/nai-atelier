#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const CONVENTIONAL_SUBJECT = /^(?:feat|fix|perf|refactor|docs|chore|style|test|build|ci|revert)(?:\([a-z0-9._/-]+\))?!?: [a-z0-9][^\r\n]*$/;

/**
 * 校验单行 Conventional Commits 提交标题（小写开头、结尾无句号）。
 * 自动放行 Git 生成的 Merge / Revert / fixup / squash 标题。
 */
export const validateCommitMessage = (raw) => {
  const firstLine = String(raw ?? '').replace(/^\uFEFF/, '').split(/\r?\n/)[0].trim();
  if (!firstLine) return { ok: false, reason: '提交信息不能为空' };
  if (/^(?:Merge |Revert "|fixup! |squash! )/.test(firstLine)) return { ok: true };
  if (firstLine.endsWith('.')) return { ok: false, reason: `提交信息结尾不能带句号：${firstLine}` };
  if (!CONVENTIONAL_SUBJECT.test(firstLine)) {
    return {
      ok: false,
      reason: `提交信息须符合英文一行 Conventional Commits（如 "fix: keep history count neutral"，小写开头、结尾无句号），当前为：${firstLine}`,
    };
  }
  return { ok: true };
};

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const target = process.argv[2];
  if (!target) {
    console.error('用法: node scripts/check-commit-msg.mjs <commit-msg-file>');
    process.exit(1);
  }
  const result = validateCommitMessage(readFileSync(target, 'utf8'));
  if (!result.ok) {
    console.error(`[commit-msg] ${result.reason}`);
    process.exit(1);
  }
}
