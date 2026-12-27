import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractWranglerStorageKeys,
  findMisplacedTestFiles,
  hasOfficialSyncChange,
  resolveCheckScope,
} from '../../scripts/check-staged.mjs';
import { validateCommitMessage } from '../../scripts/check-commit-msg.mjs';
import { isSensitivePath } from '../../scripts/secret-scan.mjs';

test('阻止提交 Docker 备份目录中的原图和备份元数据', () => {
  assert.equal(isSensitivePath('backups/example/local-data/image.png'), true);
  assert.equal(isSensitivePath('backups\\example\\backup-metadata.json'), true);
  assert.equal(isSensitivePath('docs/backups/README.md'), false);
});

test('extractWranglerStorageKeys 提取并锁死本地 D1/R2 存储定位键', () => {
  const sample = `
name = "nai-prompt-manager"
# 注释里的 database_id = "ignored" 不计入
[[d1_databases]]
binding = "DB"
database_name = "nai-db"
database_id = "04b0c4f6-8b3b-4e1d-a880-2dfe4f7d75f7"

[[r2_buckets]]
binding = "BUCKET"
bucket_name = "nai-assets"
`;
  assert.deepEqual(extractWranglerStorageKeys(sample), [
    'binding=DB',
    'database_name=nai-db',
    'database_id=04b0c4f6-8b3b-4e1d-a880-2dfe4f7d75f7',
    'binding=BUCKET',
    'bucket_name=nai-assets',
  ]);
  const mutated = sample.replace('04b0c4f6-8b3b-4e1d-a880-2dfe4f7d75f7', '11111111-1111-1111-1111-111111111111');
  assert.notDeepEqual(extractWranglerStorageKeys(sample), extractWranglerStorageKeys(mutated));
});

test('findMisplacedTestFiles 拦截散落源码目录的测试文件并放行 tests/ 下文件', () => {
  assert.deepEqual(findMisplacedTestFiles([
    'tests/services/foo.test.ts',
    'tests/scripts/bar.test.mjs',
    'components/Foo.tsx',
    'services/bar.test.ts',
    'worker/routes/baz.spec.ts',
  ]), ['services/bar.test.ts', 'worker/routes/baz.spec.ts']);
});

test('hasOfficialSyncChange 识别官方常量自动同步保护区文件', () => {
  assert.equal(hasOfficialSyncChange(['components/Foo.tsx']), false);
  assert.equal(hasOfficialSyncChange(['scripts/media-gateway.mjs']), true);
  assert.equal(hasOfficialSyncChange(['services/naiModels.ts']), true);
  assert.equal(hasOfficialSyncChange(['services/naiBillingDrift.ts']), true);
});

test('validateCommitMessage 强制英文一行 Conventional Commits 且放行 Merge/Revert', () => {
  assert.equal(validateCommitMessage('feat: add model filter to history cleanup').ok, true);
  assert.equal(validateCommitMessage('fix(worker): preserve recycle bin references').ok, true);
  assert.equal(validateCommitMessage('Merge branch "main" into feature').ok, true);
  assert.equal(validateCommitMessage('Revert "feat: something"').ok, true);

  assert.equal(validateCommitMessage('').ok, false);
  assert.equal(validateCommitMessage('feat: Capitalized summary').ok, false);
  assert.equal(validateCommitMessage('fix: trailing period.').ok, false);
  assert.equal(validateCommitMessage('update docs without type prefix').ok, false);
});

test('resolveCheckScope 默认回退 full 并接受合法分级', () => {
  assert.equal(resolveCheckScope('minimal'), 'minimal');
  assert.equal(resolveCheckScope('CODE'), 'code');
  assert.equal(resolveCheckScope('unknown'), 'full');
  assert.equal(resolveCheckScope(undefined), 'full');
});
