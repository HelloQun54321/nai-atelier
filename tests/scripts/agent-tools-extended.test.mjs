import test from 'node:test';
import assert from 'node:assert/strict';
import { PromptAgentService } from '../../scripts/prompt-agent.mjs';
import { AGENT_TOOL_GROUPS } from '../../scripts/agent-runtime.mjs';
import { executeExtendedConfirmedProjectAction, redactKeyVaultSummary } from '../../scripts/agent-tools-system.mjs';
import {
  HeadlessStyleRollEngine,
  executeBackendPostprocess,
  generateArtistSampleHeadless,
  listArtistFavoritesBackend,
  runHeadlessContentRoll,
  setArtistFavoriteBackend,
} from '../../scripts/agent-headless-engines.mjs';

const createSvc = (permissionMode = 'standard') => {
  const svc = new PromptAgentService({});
  svc.config = { ...svc.config, permissionMode };
  return svc;
};

const fakePng = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, ...Array(120).fill(0)]);

test('域级工具收敛至 30 个无重名，彻底移除 DOM 点面板与浏览器上传劫持工具', () => {
  const svc = createSvc();
  const tools = svc.createTools({ params: {} }, { clientSettings: {} }, () => {}, {}, { imageInput: true });
  const names = tools.map(tool => tool.name);
  assert.equal(names.length, 30, `当前工具数 ${names.length}`);
  assert.equal(new Set(names).size, names.length, '存在重复工具名');
  const expected = Object.values(AGENT_TOOL_GROUPS).flat();
  for (const name of expected) assert.ok(names.includes(name), `缺少域级工具 ${name}`);
  for (const banned of ['read_current_page', 'operate_current_page', 'inspect_current_page_image', 'attach_local_files', 'save_page_export_to_folder', 'enable_tool_group']) {
    assert.ok(!names.includes(banned), `不应再暴露已废除工具 ${banned}`);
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

  await byName.set_references.execute('1', {
    kind: 'character_references',
    referenceSlots: [{ assetId: 'ref-1', type: 'delta', strength: 4.5, fidelity: 1.5, preferSameOutfit: true }],
  });
  assert.equal(draft.params.characterReferences.slots[0].type, 'delta');
  assert.equal(draft.params.characterReferences.slots[0].strength, 4.5);
  assert.equal(draft.params.characterReferences.slots[0].preferSameOutfit, true);

  await byName.set_generation_params.execute('2', {
    width: 3072, height: 4096, alphaMode: 'premultiplied',
    strength: 0.65, noise: 0.12, colorCorrect: true, minimumContextArea: 64, outpaintRatioId: '16:9',
  });
  assert.equal(draft.params.width, 3072);
  assert.equal(draft.params.height, 4096);
  assert.equal(draft.params.alphaMode, 'premultiplied');
  assert.equal(draft.editContext.strength, 0.65);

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

  const dirRes = JSON.parse((await byName.manage_directories.execute('1', { action: 'get_members', scope: 'character-reference', directoryId: 'f1' })).content[0].text);
  assert.equal(dirRes.items.length, 1);
  assert.deepEqual(dirRes.items[0].modes, ['character', 'costume']);

  await assert.rejects(
    () => byName.manage_prompt_library.execute('2', { action: 'create', name: '冲突纯用途', prompt: 'smile', purposes: ['pose', 'clothing'], pure: true }),
    /只能包含 1 个 purpose/,
  );

  await byName.manage_prompt_library.execute('3', {
    action: 'create', name: '负面常用', prompt: 'lowres, bad anatomy', purposes: ['expression'], pure: true, polarity: 'negative', references: [{ id: 'img-1' }],
  });
  const postCall = requests.find(r => r.path === '/api/chains' && r.options?.method === 'POST');
  assert.equal(postCall.options.body.params._promptLibraryPure, true);
  assert.equal(postCall.options.body.params._promptLibraryPolarity, 'negative');
  assert.equal(postCall.options.body.params._promptLibrary.references.length, 1);
});

test('manage_history 高级筛选走 browse + browse-page，且 key_vault_summary 强制脱敏', async () => {
  const svc = createSvc();
  const tools = svc.createTools({ params: {} }, { clientSettings: {} }, () => {}, {
    requestJson: async (path, options) => {
      if (path.startsWith('/api/local-history/browse?')) return { ids: ['h2', 'h1'], models: [], sources: [] };
      if (path === '/api/local-history/browse-page' && options?.method === 'POST') {
        return { items: [{ id: 'h2', prompt: 'sunset girl', negativePrompt: '', isFavorite: true, params: { model: 'nai-diffusion-5-full', width: 832, height: 1216 } }] };
      }
      if (path === '/api/nai-key-vault') return { activeId: 'k1', entries: [{ id: 'k1', name: '主账号', enabled: true, apiKey: 'pst-SUPER-SECRET-TOKEN', encryptedKey: 'cipher' }] };
      if (path === '/api/nai-key-vault/pool') return { enabled: true, strategy: 'round_robin', keyIds: ['k1'] };
      if (path === '/api/nai-key-vault/connection') return { mode: 'official', configured: true };
      return {};
    },
  }, { imageInput: true });
  const byName = Object.fromEntries(tools.map(t => [t.name, t]));

  const hist = JSON.parse((await byName.manage_history.execute('1', { action: 'list', query: 'sunset', favoritesOnly: true, page: 0, limit: 10 })).content[0].text);
  assert.equal(hist.total, 2);
  assert.equal(hist.items[0].id, 'h2');

  const vaultText = (await byName.manage_settings_and_system.execute('2', { action: 'key_vault_summary' })).content[0].text;
  assert.ok(!vaultText.includes('SUPER-SECRET'));
  assert.ok(!vaultText.includes('cipher'));
  assert.equal(JSON.stringify(redactKeyVaultSummary({ entries: [{ id: 'x', name: 'n', apiKey: 'SECRET' }] }, null, null)).includes('SECRET'), false);
});

test('只读权限放行只读动作并拦截写动作；禁止自动覆盖当前打开编辑中的风格串', async () => {
  const readOnlySvc = createSvc('read_only');
  const roTools = Object.fromEntries(readOnlySvc.createTools({ params: {} }, { clientSettings: {} }, () => {}, {
    requestJson: async path => (path === '/api/comic-books' ? { items: [] } : {}),
  }, { imageInput: true }).map(t => [t.name, t]));

  const books = JSON.parse((await roTools.manage_comic_studio.execute('1', { action: 'list_books' })).content[0].text);
  assert.deepEqual(books, { items: [] });
  await assert.rejects(() => roTools.manage_comic_studio.execute('2', { action: 'create_book', name: '新漫画' }), /只读权限/);

  const fullSvc = createSvc('full');
  const putCalls = [];
  const draft = { target: { chainId: 'chain-open-1', name: '编辑中风格串', mode: 'text-to-image', fingerprint: 'fp' }, basePrompt: '1girl', subjectPrompt: '', negativePrompt: '', modules: [], params: {} };
  const tools = Object.fromEntries(fullSvc.createTools(draft, { clientSettings: {} }, () => {}, {
    requestJson: async (path, options) => {
      if (options?.method === 'PUT') { putCalls.push(path); return { ok: true }; }
      if (path === '/api/chains/chain-open-1') return { item: { id: 'chain-open-1', name: '编辑中风格串', basePrompt: '1girl', updatedAt: 1 } };
      return {};
    },
  }, { imageInput: true }).map(t => [t.name, t]));

  await assert.rejects(() => tools.manage_library_catalog.execute('1', { action: 'update_chain', id: 'chain-open-1', basePrompt: '2girls' }), /禁止修改后自动保存/);
  assert.equal(putCalls.length, 0);
  await tools.manage_library_catalog.execute('2', { action: 'update_chain', id: 'chain-open-1', basePrompt: '2girls', saveOpenChain: true });
  assert.equal(putCalls.length, 1);
});

test('后端无头引擎：导演工具/放大直调网关存历史，完全不依赖前端页面', async () => {
  const saved = [];
  const project = {
    requestGatewayJson: async (path, options) => {
      if (path === '/api/nai/upscale') return { buffer: fakePng, contentType: 'image/png' };
      if (path === '/api/nai/augment') return { images: [{ name: 'out.png', mimeType: 'image/png', dataUrl: `data:image/png;base64,${fakePng.toString('base64')}` }] };
      throw new Error(`unexpected ${path}`);
    },
  };
  const readProject = async (path, options) => {
    if (path === '/api/local-history/h-1') return { item: { id: 'h-1', prompt: '1girl', negativePrompt: 'bad', params: { width: 832, height: 1216 } } };
    if (path === '/api/local-history' && options?.method === 'POST') { saved.push(options.body); return { item: { id: `h-new-${saved.length}` } }; }
    return {};
  };

  const up = await executeBackendPostprocess({ project, readProject, action: 'upscale', historyId: 'h-1' });
  assert.equal(up.ok, true);
  assert.equal(up.historyId, 'h-new-1');
  assert.equal(saved[0].params.width, 1664);

  const dir = await executeBackendPostprocess({ project, readProject, action: 'director_tool', reqType: 'lineart', historyId: 'h-1' });
  assert.equal(dir.ok, true);
  assert.equal(dir.imageCount, 1);
  assert.equal(dir.historyId, 'h-new-2');
});

test('后端无头引擎：画师收藏读写、无头内容 Roll、无头画师样张与 Style Roll 全程脱离前端', async () => {
  const inspirations = [];
  let rollRecord = {
    id: 'roll-1', name: '测试 Roll', revision: 1,
    template: { prompt: 'masterpiece, {style}', negativePrompt: 'lowres', params: { model: 'nai-diffusion-4-5-full', width: 832, height: 1216, steps: 28, scale: 5 } },
    artists: [], rules: { minArtists: 2, maxArtists: 2, minWeight: 0.8, maxWeight: 1.2 },
    candidates: [], rounds: [],
  };
  const historyItems = [];
  const savedChains = [];
  const readProject = async (path, options) => {
    if (path.startsWith('/api/inspirations?')) return { items: inspirations };
    if (path === '/api/inspirations' && options?.method === 'POST') { const item = { id: `insp-${inspirations.length + 1}`, ...options.body }; inspirations.push(item); return { item }; }
    if (path.startsWith('/api/inspirations/') && options?.method === 'PUT') {
      const id = decodeURIComponent(path.split('/').pop());
      const item = inspirations.find(i => i.id === id);
      if (item) Object.assign(item, options.body);
      return { item };
    }
    if (path === '/api/artist-sample-data') return { templates: { v45: { prompt: '1girl, {artist}', negativePrompt: 'lowres', params: { model: 'nai-diffusion-4-5-full', width: 832, height: 1216, steps: 28, scale: 5, seed: 42 } } }, samples: [] };
    if (path === '/api/style-roll/blocklist') return { artists: [] };
    if (path === '/api/style-roll/roll-1' && !options) return { item: rollRecord };
    if (path === '/api/style-roll/roll-1' && options?.method === 'PUT') { rollRecord = options.body; return { item: rollRecord }; }
    if (path === '/api/local-history' && options?.method === 'POST') { const item = { id: `hist-${historyItems.length + 1}`, imageUrl: `/api/assets/h-${historyItems.length + 1}.png`, ...options.body }; historyItems.push(item); return { item }; }
    if (path.startsWith('/api/local-history?sourceChainId=')) return { items: historyItems.filter(h => h.sourceChainId === 'style-roll:roll-1') };
    if (path === '/api/chains' && !options) return { items: [{ id: 'p1', name: '校服', type: 'wardrobe', basePrompt: 'school uniform', params: { _promptLibraryPurposes: ['clothing'], _promptLibraryPure: true } }] };
    if (path === '/api/chains' && options?.method === 'POST') { const item = { id: `chain-${savedChains.length + 1}`, ...options.body }; savedChains.push(item); return { item }; }
    return {};
  };
  const project = {
    requestGatewayJson: async path => {
      if (path === '/api/nai/generate') return { buffer: fakePng, contentType: 'image/png' };
      throw new Error(`unexpected ${path}`);
    },
  };

  // 1. 画师收藏无头读写
  await setArtistFavoriteBackend(readProject, 'artist_alpha', true);
  await setArtistFavoriteBackend(readProject, 'artist_beta', true);
  assert.equal((await listArtistFavoritesBackend(readProject)).count, 2);
  await setArtistFavoriteBackend(readProject, 'artist_beta', false);
  assert.equal((await listArtistFavoritesBackend(readProject)).count, 1);

  // 2. 无头内容 Roll
  const contentRoll = await runHeadlessContentRoll({ readProject, action: 'draw', purposes: ['clothing'], seed: 'seed-1' });
  assert.equal(contentRoll.headless, true);
  assert.equal(contentRoll.picks.clothing.id, 'p1');

  // 3. 无头画师样张生成（带自动归档标记写入历史）
  const sampleRes = await generateArtistSampleHeadless({ project, readProject, tag: 'artist_alpha', pack: 'v45' });
  assert.equal(sampleRes.ok, true);
  assert.equal(sampleRes.historyId, 'hist-1');
  assert.ok(historyItems[0].modules.some(m => m.id.startsWith('artist-sample-target:')));

  // 4. 无头 Style Roll 抽取 + 生成 + 保存候选为风格串
  const rollEngine = new HeadlessStyleRollEngine();
  const roundRes = await rollEngine.runRound({
    project, readProject,
    searchTags: async () => [{ tag: 'artist:a1' }, { tag: 'artist:a2' }, { tag: 'artist:a3' }],
    experimentId: 'roll-1', count: 2, generate: true,
  });
  assert.equal(roundRes.ok, true);
  assert.equal(roundRes.generatedCount, 2);
  assert.equal(rollRecord.candidates.length, 2);

  const savedRes = await rollEngine.saveCandidates({ readProject, experimentId: 'roll-1', candidateIds: [roundRes.candidateIds[0]] });
  assert.equal(savedRes.ok, true);
  assert.equal(savedRes.saved.length, 1);
  assert.ok(savedChains[0].basePrompt.includes('artist:'));

  // 5. 确认执行器（delete_artist / purge_recycle_bin_all）
  const confirmedCalls = [];
  const resArtist = await executeExtendedConfirmedProjectAction('delete_artist', 'artist:foo', {}, {
    requestJson: async (p, o) => { confirmedCalls.push({ p, m: o?.method || 'GET', b: o?.body }); return p === '/api/style-roll/blocklist' && !o ? { artists: ['artist:old'] } : { ok: true }; },
  });
  assert.equal(resArtist.blocked, true);
  assert.deepEqual(confirmedCalls.find(c => c.m === 'PUT').b.artists, ['artist:old', 'artist:foo']);
});

test('manage_comic_studio 参数契约、只读画布命令白名单、顶层兼容与未打开提示', async () => {
  const uiCalls = [];
  const planInputs = [];
  const roSvc = createSvc('read_only');
  const roTools = Object.fromEntries(roSvc.createTools({ params: {} }, { clientSettings: {} }, () => {}, {
    requestUI: async op => {
      uiCalls.push(op);
      return { ok: true, result: { command: op.command, args: op.args } };
    },
  }, { imageInput: true }).map(t => [t.name, t]));

  const comicTool = roTools.manage_comic_studio;
  const commandEnum = (comicTool.parameters.properties.command.anyOf || []).map(item => item.const);
  assert.deepEqual(commandEnum, [
    'get_comic_studio_state',
    'list_comic_templates',
    'list_comic_anchors',
    'apply_comic_template',
    'apply_comic_storyboard',
    'add_comic_anchor',
    'update_comic_anchor',
  ]);
  for (const field of ['storyPrompt', 'targetPanelCount', 'colorMode', 'dialogueMode', 'castCharacters', 'existingGuidePanels', 'preserveExistingLayout', 'templateId', 'custom', 'scope', 'category']) {
    assert.ok(field in comicTool.parameters.properties, `缺少顶层可选字段 ${field}`);
  }

  for (const roCmd of ['get_comic_studio_state', 'list_comic_templates', 'list_comic_anchors']) {
    const res = JSON.parse((await comicTool.execute('ro', { action: 'canvas_command', command: roCmd, category: roCmd === 'list_comic_templates' ? '4-panel' : undefined })).content[0].text);
    assert.equal(res.command, roCmd);
  }
  assert.equal(uiCalls[1].args.category, '4-panel');

  for (const rwCmd of ['apply_comic_template', 'apply_comic_storyboard', 'add_comic_anchor', 'update_comic_anchor', 'unknown_cmd']) {
    await assert.rejects(() => comicTool.execute('rw', { action: 'canvas_command', command: rwCmd }), /只读权限/);
  }

  const fullSvc = createSvc('full');
  fullSvc.planComicStoryboard = async input => {
    planInputs.push(input);
    return { layoutHint: '4-panel', guidePanels: [], anchors: [] };
  };
  const fullCalls = [];
  const fullTools = Object.fromEntries(fullSvc.createTools({ params: {} }, { clientSettings: {} }, () => {}, {
    requestUI: async op => {
      fullCalls.push(op);
      if (op.args?.templateId === 'missing-page') throw new Error('当前客户端未挂载「apply_comic_template」命令');
      return { ok: true, result: { applied: op.args } };
    },
  }, { imageInput: true }).map(t => [t.name, t]));

  await fullTools.manage_comic_studio.execute('p1', {
    action: 'plan_storyboard',
    storyPrompt: '顶层剧情',
    targetPanelCount: 4,
    payload: { storyPrompt: '旧剧情', colorMode: 'monochrome' },
  });
  assert.deepEqual(planInputs[0], { storyPrompt: '顶层剧情', targetPanelCount: 4, colorMode: 'monochrome' });

  await fullTools.manage_comic_studio.execute('p2', {
    action: 'plan_storyboard',
    payload: { storyPrompt: '纯 payload 剧情', dialogueMode: 'ai-text' },
  });
  assert.deepEqual(planInputs[1], { storyPrompt: '纯 payload 剧情', dialogueMode: 'ai-text' });

  await fullTools.manage_comic_studio.execute('t1', {
    action: 'canvas_command',
    command: 'apply_comic_template',
    templateId: 'grid-2x2',
    scope: 'top',
    payload: { templateId: 'old', custom: false },
  });
  assert.deepEqual(fullCalls[0].args, { templateId: 'grid-2x2', scope: 'top', custom: false });

  await assert.rejects(
    () => fullTools.manage_comic_studio.execute('t2', { action: 'canvas_command', command: 'apply_comic_template', templateId: 'missing-page' }),
    /navigate_workspace.*comic/,
  );

  await assert.rejects(
    () => fullTools.manage_comic_studio.execute('t3', { action: 'canvas_command', command: 'nonexistent_cmd' }),
    /不支持的漫画画布命令/,
  );

  // 验证素材 AI 元数据 CRUD（update_asset 必须走 PATCH）与 plan_storyboard 自动拉取素材库
  const assetCalls = [];
  const metaPlanInputs = [];
  const metaSvc = createSvc('full');
  metaSvc.planComicStoryboard = async input => {
    metaPlanInputs.push(input);
    return { layoutHint: '4-panel', guidePanels: [], anchors: [] };
  };
  const metaTools = Object.fromEntries(metaSvc.createTools({ params: {} }, { clientSettings: {} }, () => {}, {
    requestJson: async (path, options) => {
      assetCalls.push({ path, method: options?.method || 'GET', body: options?.body });
      if (path === '/api/comic-assets' && (!options || options.method === 'GET')) {
        return {
          assets: [
            {
              id: 'ca_1',
              kind: 'bubble',
              name: '尖刺气泡',
              aiPromptTags: 'spiky bubble',
              aiDescription: '用于怒吼',
              tags: ['shout'],
              url: '/api/assets/comic-assets/owner/ca_1.png',
            },
          ],
        };
      }
      return { ok: true };
    },
  }, { imageInput: true }).map(t => [t.name, t]));

  await metaTools.manage_comic_studio.execute('a1', {
    action: 'create_asset',
    name: '新气泡',
    aiPromptTags: 'cloud bubble',
    aiDescription: '内心独白',
    tags: ['thought'],
    meta: { group: 'basic' },
  });
  assert.equal(assetCalls[0].method, 'POST');
  assert.equal(assetCalls[0].body.aiPromptTags, 'cloud bubble');
  assert.equal(assetCalls[0].body.aiDescription, '内心独白');
  assert.deepEqual(assetCalls[0].body.tags, ['thought']);
  assert.deepEqual(assetCalls[0].body.meta, { group: 'basic' });

  await metaTools.manage_comic_studio.execute('a2', {
    action: 'update_asset',
    id: 'ca_1',
    aiPromptTags: 'jagged shout bubble',
    aiDescription: '强烈愤怒台词',
    tags: ['shout', 'loud'],
  });
  assert.equal(assetCalls[1].method, 'PATCH');
  assert.equal(assetCalls[1].path, '/api/comic-assets/ca_1');
  assert.equal(assetCalls[1].body.aiPromptTags, 'jagged shout bubble');
  assert.deepEqual(assetCalls[1].body.tags, ['shout', 'loud']);

  await metaTools.manage_comic_studio.execute('a3', {
    action: 'plan_storyboard',
    storyPrompt: '自动带入自定义素材',
  });
  assert.equal(metaPlanInputs[0].customAssets.length, 1);
  assert.equal(metaPlanInputs[0].customAssets[0].id, 'ca_1');
  assert.equal(metaPlanInputs[0].customAssets[0].aiPromptTags, 'spiky bubble');
  assert.equal('url' in metaPlanInputs[0].customAssets[0], false);
});
