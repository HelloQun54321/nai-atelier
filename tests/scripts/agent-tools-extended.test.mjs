import test from 'node:test';
import assert from 'node:assert/strict';
import { PromptAgentService } from '../../scripts/prompt-agent.mjs';
import { EXTENDED_TOOL_NAMES, executeExtendedConfirmedProjectAction, isExtendedToolReadOnly, redactKeyVaultSummary } from '../../scripts/agent-tools-extended.mjs';

const createSvc = (permissionMode = 'standard') => {
  const svc = new PromptAgentService({});
  svc.config = { ...svc.config, permissionMode };
  return svc;
};

test('工具总数严守 128 上限且全部 12 个域级工具已注册无重名', () => {
  const svc = createSvc();
  const tools = svc.createTools({ params: {} }, { clientSettings: {} }, () => {}, {}, { imageInput: true });
  const names = tools.map(tool => tool.name);
  assert.ok(names.length <= 128, `工具总数 ${names.length} 超过 128 上限`);
  assert.equal(new Set(names).size, names.length, '存在重复工具名');
  for (const name of EXTENDED_TOOL_NAMES) {
    assert.ok(names.includes(name), `缺少扩展工具 ${name}`);
  }
});

test('修复 V5 精准参考截断、角色 locked、大图 4096 与 alphaMode', async () => {
  const svc = createSvc();
  const draft = { basePrompt: '', subjectPrompt: '', negativePrompt: '', modules: [], params: { model: 'nai-diffusion-5-full' } };
  const tools = svc.createTools(draft, { clientSettings: {} }, () => {}, {
    requestJson: async path => {
      if (path === '/api/character-references/ref-1') return { item: { id: 'ref-1', name: '角色参考', defaultStrength: 1, defaultFidelity: 1 } };
      return {};
    },
  }, { imageInput: true });
  const byName = Object.fromEntries(tools.map(t => [t.name, t]));

  await byName.set_character_references.execute('1', {
    slots: [{ assetId: 'ref-1', type: 'delta', strength: 4.5, fidelity: 1.5, preferSameOutfit: true }],
  });
  assert.equal(draft.params.characterReferences.slots[0].type, 'delta');
  assert.equal(draft.params.characterReferences.slots[0].strength, 4.5);
  assert.equal(draft.params.characterReferences.slots[0].preferSameOutfit, true);

  await byName.set_generation_params.execute('2', {
    width: 3072,
    height: 4096,
    alphaMode: 'premultiplied',
    strength: 0.65,
    noise: 0.12,
    colorCorrect: true,
    minimumContextArea: 64,
    outpaintRatioId: '16:9',
  });
  assert.equal(draft.params.width, 3072);
  assert.equal(draft.params.height, 4096);
  assert.equal(draft.params.alphaMode, 'premultiplied');
  assert.equal(draft.editContext.strength, 0.65);
  assert.equal(draft.editContext.minimumContextArea, 64);
  assert.equal(draft.editContext.outpaintRatioId, '16:9');

  await byName.set_characters.execute('3', {
    characters: [{ id: 'c1', name: '主角', prompt: '1girl, blue hair', negativePrompt: '', locked: true, autoNamed: true, x: 0.5, y: 0.5 }],
  });
  assert.equal(draft.params.characters[0].locked, true);
  assert.equal(draft.params.characters[0].autoNamed, true);
});

test('支持参考资料库目录（character-reference / vibe）与提示词库 pure / polarity / references', async () => {
  const svc = createSvc();
  const requests = [];
  const tools = svc.createTools({ params: {} }, { clientSettings: {} }, () => {}, {
    requestJson: async (path, options) => {
      requests.push({ path, options });
      if (path === '/api/reference-folders/character-reference') return { revision: 1, folders: [{ id: 'f1', name: '常用角色', parentId: null }], assignments: { r1: ['f1'] }, modes: { r1: ['character', 'costume'] } };
      if (path === '/api/character-references?archived=false') return { items: [{ id: 'r1', name: '立绘A' }] };
      if (path === '/api/prompt-library/directories') return { revision: 1, nodes: [] };
      if (path === '/api/chains' && options?.method === 'POST') return { id: 'chain-new' };
      return {};
    },
  }, { imageInput: true });
  const byName = Object.fromEntries(tools.map(t => [t.name, t]));

  const dirRes = JSON.parse((await byName.get_directory_members.execute('1', { scope: 'character-reference', directoryId: 'f1' })).content[0].text);
  assert.equal(dirRes.items.length, 1);
  assert.deepEqual(dirRes.items[0].modes, ['character', 'costume']);

  await assert.rejects(
    () => byName.create_prompt_library_item.execute('2', { name: '冲突纯用途', prompt: 'smile', purposes: ['pose', 'expression'], pure: true }),
    /只能包含 1 个 purpose/,
  );

  await byName.create_prompt_library_item.execute('3', {
    name: '负面常用', prompt: 'lowres, bad anatomy', purposes: ['expression'], pure: true, polarity: 'negative', references: [{ id: 'img-1' }],
  });
  const postCall = requests.find(r => r.path === '/api/chains' && r.options?.method === 'POST');
  assert.equal(postCall.options.body.params._promptLibraryPure, true);
  assert.equal(postCall.options.body.params._promptLibraryPolarity, 'negative');
  assert.equal(postCall.options.body.params._promptLibrary.references.length, 1);
});

test('list_generation_history 带高级筛选走 browse + browse-page，且 key_vault_summary 强制脱敏', async () => {
  const svc = createSvc();
  const seen = [];
  const tools = svc.createTools({ params: {} }, { clientSettings: {} }, () => {}, {
    requestJson: async (path, options) => {
      seen.push(path);
      if (path.startsWith('/api/local-history/browse?')) return { ids: ['h2', 'h1'], models: [], sources: [] };
      if (path === '/api/local-history/browse-page' && options?.method === 'POST') {
        return { items: [{ id: 'h2', prompt: 'sunset girl', negativePrompt: '', isFavorite: true, params: { model: 'nai-diffusion-5-full', width: 832, height: 1216 } }] };
      }
      if (path === '/api/nai-key-vault') {
        return { activeId: 'k1', entries: [{ id: 'k1', name: '主账号', enabled: true, apiKey: 'pst-SUPER-SECRET-TOKEN', encryptedKey: 'cipher' }] };
      }
      if (path === '/api/nai-key-vault/pool') return { enabled: true, strategy: 'round_robin', keyIds: ['k1'] };
      if (path === '/api/nai-key-vault/connection') return { mode: 'official', configured: true };
      return {};
    },
  }, { imageInput: true });
  const byName = Object.fromEntries(tools.map(t => [t.name, t]));

  const hist = JSON.parse((await byName.list_generation_history.execute('1', { query: 'sunset', favoritesOnly: true, page: 0, limit: 10 })).content[0].text);
  assert.equal(hist.total, 2);
  assert.equal(hist.items[0].id, 'h2');
  assert.equal(hist.items[0].isFavorite, true);

  const vaultText = (await byName.manage_system_maintenance.execute('2', { action: 'key_vault_summary' })).content[0].text;
  assert.ok(!vaultText.includes('SUPER-SECRET'), '脱敏摘要严禁包含明文 Key');
  assert.ok(!vaultText.includes('cipher'), '脱敏摘要严禁包含密文');
  const parsed = JSON.parse(vaultText);
  assert.equal(parsed.totalKeys, 1);
  assert.equal(parsed.pool.enabled, true);

  const redacted = redactKeyVaultSummary({ entries: [{ id: 'x', name: 'n', apiKey: 'SECRET' }] }, null, null);
  assert.equal(JSON.stringify(redacted).includes('SECRET'), false);
});

test('只读权限放行扩展只读动作并拦截写动作，确认执行器修复 delete_artist 与清空回收站', async () => {
  assert.equal(isExtendedToolReadOnly('query_creation_footprint', { action: 'artist_usage' }), true);
  assert.equal(isExtendedToolReadOnly('manage_comic_studio', { action: 'list_books' }), true);
  assert.equal(isExtendedToolReadOnly('manage_comic_studio', { action: 'create_book' }), false);

  const readOnlySvc = createSvc('read_only');
  const roTools = Object.fromEntries(readOnlySvc.createTools({ params: {} }, { clientSettings: {} }, () => {}, {
    requestJson: async path => {
      if (path === '/api/comic-books') return { items: [] };
      return {};
    },
  }, { imageInput: true }).map(t => [t.name, t]));

  const books = JSON.parse((await roTools.manage_comic_studio.execute('1', { action: 'list_books' })).content[0].text);
  assert.deepEqual(books, { items: [] });

  await assert.rejects(
    () => roTools.manage_comic_studio.execute('2', { action: 'create_book', name: '新漫画' }),
    /只读权限/,
  );

  const calls = [];
  const project = {
    requestJson: async (path, options) => {
      calls.push({ path, method: options?.method || 'GET', body: options?.body });
      if (path === '/api/style-roll/blocklist' && !options) return { artists: ['artist:old'] };
      return { ok: true };
    },
    requestGatewayJson: async (path, options) => {
      calls.push({ path, method: options?.method || 'GET', body: options?.body });
      return { ok: true };
    },
  };

  const artistRes = await executeExtendedConfirmedProjectAction('delete_artist', 'artist:foo', {}, project);
  assert.equal(artistRes.blocked, true);
  assert.deepEqual(calls.find(c => c.method === 'PUT').body.artists, ['artist:old', 'artist:foo']);

  await executeExtendedConfirmedProjectAction('purge_recycle_bin_all', '', {}, project);
  assert.ok(calls.some(c => c.path === '/api/local-history/recycle-bin/purge-all' && c.method === 'POST'));
});

test('禁止 update_chain 对当前正在打开编辑的风格串自动落盘保存，显式 saveOpenChain 才放行', async () => {
  const svc = createSvc('full');
  const putCalls = [];
  const draft = { target: { chainId: 'chain-open-1', name: '极品家丁-NTL', mode: 'text-to-image', fingerprint: 'fp' }, basePrompt: '1girl', subjectPrompt: '', negativePrompt: '', modules: [], params: {} };
  const tools = Object.fromEntries(svc.createTools(draft, { clientSettings: {} }, () => {}, {
    requestJson: async (path, options) => {
      if (path === '/api/chains/chain-open-1' && !options) return { item: { id: 'chain-open-1', name: '极品家丁-NTL', basePrompt: '1girl', updatedAt: 1 } };
      if (path === '/api/chains/chain-open-1' && options?.method === 'PUT') {
        putCalls.push(options.body);
        return { ok: true };
      }
      return {};
    },
  }, { imageInput: true }).map(t => [t.name, t]));

  await assert.rejects(
    () => tools.update_chain.execute('1', { id: 'chain-open-1', basePrompt: '1girl, uncensored' }),
    /禁止修改后自动保存到数据库/,
  );
  assert.equal(putCalls.length, 0);

  await tools.update_chain.execute('2', { id: 'chain-open-1', basePrompt: '1girl, uncensored', saveOpenChain: true });
  assert.equal(putCalls.length, 1);
});
