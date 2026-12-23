import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PromptAgentService, UNRESTRICTED_RULES } from '../../scripts/prompt-agent.mjs';
import { buildComicStoryboardSystemPrompt, buildComicStoryboardUserMessage, normalizeComicDialogueMode, parseComicStoryboardResponse } from '../../services/comic/comicStoryboardAgent.mjs';

const createTempAgent = async () => {
  const dir = await mkdtemp(join(tmpdir(), 'nai-comic-ai-cfg-'));
  const agent = new PromptAgentService({ lanSecret: 'test-lan-secret', configFile: dir });
  await agent.init();
  return { dir, agent };
};

const startMockOpenAiServer = async (handler) => {
  const server = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const bodyText = Buffer.concat(chunks).toString('utf8');
    let body = null;
    try { body = bodyText ? JSON.parse(bodyText) : null; } catch { body = bodyText; }
    await handler({ req, res, body, url: req.url || '', method: req.method || 'GET', headers: req.headers });
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}/v1`;
  return {
    baseUrl,
    close: () => new Promise(resolve => server.close(resolve)),
  };
};

test('buildComicStoryboardSystemPrompt injects unrestricted rules only when creativeDirect is true', () => {
  const plain = buildComicStoryboardSystemPrompt({ creativeDirect: false, creativeDirectRules: 'CUSTOM_RULE_BODY' });
  assert.doesNotMatch(plain, /CUSTOM_RULE_BODY/);
  assert.doesNotMatch(plain, /漫画分镜 JSON 输出硬约束/);

  const enabled = buildComicStoryboardSystemPrompt({ creativeDirect: true, creativeDirectRules: 'CUSTOM_RULE_BODY' });
  assert.match(enabled, /CUSTOM_RULE_BODY/);
  assert.match(enabled, /漫画分镜 JSON 输出硬约束/);
});

test('comicStoryboardAgent 收敛为 2 档气泡、兼容旧别名并注入 V5 禁用词与上区坐标约束', () => {
  const sys = buildComicStoryboardSystemPrompt();
  assert.match(sys, /ai-bubble/);
  assert.match(sys, /y ∈ \[0\.15, 0\.35\]/);
  assert.match(sys, /严禁写 "comic"、"4koma"、"manga page"、"speech bubble"/);
  assert.doesNotMatch(sys, /customAssetId|用户自定义素材库/);

  const raw = JSON.stringify({
    title: '测试',
    layoutHint: '2-panel manga page, clean white gutters',
    guidePanels: [
      { label: '第 1 格', summary: '甲', visualNote: 'wide shot', x: 0.04, y: 0.04, width: 0.92, height: 0.44 },
    ],
    anchors: [
      { kind: 'character', label: '甲', prompt: '1girl, standing', x: 0.5, y: 0.25 },
      { kind: 'bubble', label: '气泡', prompt: 'tail pointing left', x: 0.5, y: 0.2, bubbleShape: 'oval', bubbleText: '你好' },
    ],
  });
  assert.equal(normalizeComicDialogueMode('empty-bubble'), 'ai-bubble');
  assert.equal(normalizeComicDialogueMode('ai-text'), 'ai-bubble');
  assert.equal(normalizeComicDialogueMode('ai-bubble'), 'ai-bubble');
  assert.equal(normalizeComicDialogueMode('clean-vector'), 'clean-vector');
  assert.equal(parseComicStoryboardResponse(raw, { dialogueMode: 'clean-vector' }).anchors.some(anchor => anchor.kind === 'bubble'), false);
  const legacyBubble = parseComicStoryboardResponse(raw, { dialogueMode: 'empty-bubble' }).anchors.find(anchor => anchor.kind === 'bubble');
  assert.ok(legacyBubble);
  assert.equal('customAssetId' in legacyBubble, false);
  const userMsg = buildComicStoryboardUserMessage({ storyPrompt: '测试', dialogueMode: 'ai-bubble' });
  assert.match(userMsg, /y ∈ \[0\.15, 0\.35\]/);
  assert.match(userMsg, /≤15 字/);
  assert.doesNotMatch(userMsg, /自定义素材库/);
});

test('per-model creativeDirect policy overrides global toggle and persists across reload', async () => {
  const { dir, agent } = await createTempAgent();
  try {
    const saved = await agent.saveCustomProvider({
      name: 'MultiModel',
      baseUrl: 'https://api.example.com/v1',
      api: 'openai-completions',
      apiKey: 'sk-test-multi',
      select: true,
      models: [
        { id: 'model-can-break', reasoning: false, imageInput: false, contextWindow: 128000, maxTokens: 8192, creativeDirect: 'on' },
        { id: 'model-no-break', reasoning: false, imageInput: false, contextWindow: 128000, maxTokens: 8192, creativeDirect: 'off' },
        { id: 'model-follow-global', reasoning: false, imageInput: false, contextWindow: 128000, maxTokens: 8192 },
      ],
    });
    const providerId = saved.provider.id;

    // 默认全局破限开启：off 模型仍然为 false
    assert.equal(agent.effectiveCreativeDirectForModel(providerId, 'model-can-break'), true);
    assert.equal(agent.effectiveCreativeDirectForModel(providerId, 'model-no-break'), false);
    assert.equal(agent.effectiveCreativeDirectForModel(providerId, 'model-follow-global'), true);

    // 关闭全局破限：on 模型仍保持 true，inherit 变为 false
    await agent.setCreativeDirect(false);
    assert.equal(agent.effectiveCreativeDirectForModel(providerId, 'model-can-break'), true);
    assert.equal(agent.effectiveCreativeDirectForModel(providerId, 'model-no-break'), false);
    assert.equal(agent.effectiveCreativeDirectForModel(providerId, 'model-follow-global'), false);

    // 动态修改单个模型的破限策略并重启重载校验持久化
    await agent.setModelCreativeDirect({ provider: providerId, model: 'model-follow-global', mode: 'on' });
    await agent.setModelCreativeDirect({ provider: providerId, model: 'model-can-break', mode: 'off' });

    const reloaded = new PromptAgentService({ lanSecret: 'test-lan-secret', configFile: dir });
    await reloaded.init();
    assert.equal(reloaded.getModelCreativeDirect(providerId, 'model-follow-global'), 'on');
    assert.equal(reloaded.getModelCreativeDirect(providerId, 'model-can-break'), 'off');
    assert.equal(reloaded.getModelCreativeDirect(providerId, 'model-no-break'), 'off');
    assert.equal(reloaded.effectiveCreativeDirectForModel(providerId, 'model-follow-global'), true);
    assert.equal(reloaded.effectiveCreativeDirectForModel(providerId, 'model-can-break'), false);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('comic storyboard config decouples from assistant across inherit / saved / custom modes and encrypts custom key', async () => {
  const { dir, agent } = await createTempAgent();
  try {
    // 创作助手完全未配置时，默认 inherit 模式应报未配置
    const initial = agent.publicComicStoryboardConfig();
    assert.equal(initial.mode, 'inherit');
    assert.equal(initial.resolved.configured, false);

    // 独立配置无需创作助手即可生效，且密钥加密存储、绝不回传明文
    const customSaved = await agent.saveComicStoryboardConfig({
      mode: 'custom',
      custom: {
        name: 'ComicSolo',
        baseUrl: 'https://comic.example.com/v1',
        api: 'openai-completions',
        apiKey: 'sk-comic-only-secret-1234',
        model: 'comic-director-v1',
        creativeDirect: true,
      },
      creativeDirectRuleSource: 'custom',
      creativeDirectCustomRules: 'COMIC_SPECIAL_UNRESTRICTED_RULE',
    });
    assert.equal(customSaved.mode, 'custom');
    assert.equal(customSaved.custom.apiKeyConfigured, true);
    assert.equal('apiKey' in customSaved.custom, false);
    assert.equal(customSaved.resolved.configured, true);
    assert.equal(customSaved.resolved.source, 'custom');
    assert.equal(customSaved.resolved.model, 'comic-director-v1');
    assert.equal(customSaved.resolved.creativeDirectEffective, true);

    const diskRaw = await readFile(join(dir, 'prompt-agent.json'), 'utf8');
    assert.doesNotMatch(diskRaw, /sk-comic-only-secret-1234/);

    // 独立配置修改域名但未重新填写 Key 时应拒绝，防止把旧密钥发往新域名
    await assert.rejects(
      () => agent.saveComicStoryboardConfig({
        mode: 'custom',
        custom: { baseUrl: 'https://other.example.org/v1', model: 'comic-director-v1' },
      }),
      /域名已改变/,
    );

    // 清除已保存 Key 后允许改域名
    const cleared = await agent.saveComicStoryboardConfig({
      mode: 'custom',
      custom: { baseUrl: 'https://other.example.org/v1', model: 'comic-director-v1', clearApiKey: true },
    });
    assert.equal(cleared.custom.apiKeyConfigured, false);

    // 配置两个已保存连接，验证 saved 模式不随创作助手切模型而漂移
    const p1 = await agent.saveCustomProvider({
      name: 'ProviderOne',
      baseUrl: 'https://p1.example.com/v1',
      api: 'openai-completions',
      apiKey: 'sk-p1',
      select: true,
      models: [{ id: 'p1-model', reasoning: false, imageInput: false, contextWindow: 128000, maxTokens: 8192, creativeDirect: 'off' }],
    });
    const p2 = await agent.saveCustomProvider({
      name: 'ProviderTwo',
      baseUrl: 'https://p2.example.com/v1',
      api: 'openai-completions',
      apiKey: 'sk-p2',
      select: false,
      models: [{ id: 'p2-model', reasoning: false, imageInput: false, contextWindow: 128000, maxTokens: 8192, creativeDirect: 'on' }],
    });

    const savedModeCfg = await agent.saveComicStoryboardConfig({
      mode: 'saved',
      provider: p2.provider.id,
      model: 'p2-model',
    });
    assert.equal(savedModeCfg.resolved.configured, true);
    assert.equal(savedModeCfg.resolved.source, 'saved');
    assert.equal(savedModeCfg.resolved.provider, p2.provider.id);
    assert.equal(savedModeCfg.resolved.model, 'p2-model');
    assert.equal(savedModeCfg.resolved.creativeDirectEffective, true);

    // 切换创作助手默认模型不应影响漫画 saved 模式
    await agent.selectModel(p1.provider.id, 'p1-model');
    const afterAssistantSwitch = agent.publicComicStoryboardConfig();
    assert.equal(afterAssistantSwitch.resolved.provider, p2.provider.id);
    assert.equal(afterAssistantSwitch.resolved.model, 'p2-model');

    // 删除漫画所选的已保存连接后，清晰报告不可用而不静默串台
    await agent.deleteCustomProvider(p2.provider.id);
    const afterDelete = agent.publicComicStoryboardConfig();
    assert.equal(afterDelete.resolved.configured, false);
    assert.match(afterDelete.resolved.error || '', /重新选择/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('planComicStoryboard, fetchComicStoryboardCustomModels and testComicStoryboardConfig work end-to-end without assistant config', async () => {
  const { dir, agent } = await createTempAgent();
  const capturedSystemPrompts = [];
  const capturedUserPrompts = [];
  const capturedAuthHeaders = [];

  const mock = await startMockOpenAiServer(({ res, url, method, body, headers }) => {
    if (url.endsWith('/models') && method === 'GET') {
      capturedAuthHeaders.push(headers.authorization || '');
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ data: [{ id: 'solo-manga-model' }, { id: 'solo-alt-model' }] }));
      return;
    }
    if (url.endsWith('/chat/completions') && method === 'POST') {
      capturedAuthHeaders.push(headers.authorization || '');
      const sysMsg = Array.isArray(body?.messages) ? body.messages.find(m => m.role === 'system') : null;
      const sysContent = typeof sysMsg?.content === 'string'
        ? sysMsg.content
        : Array.isArray(sysMsg?.content) ? sysMsg.content.map(c => c.text || '').join('') : '';
      capturedSystemPrompts.push(sysContent);
      const usrMsg = Array.isArray(body?.messages) ? body.messages.find(m => m.role === 'user') : null;
      const usrContent = typeof usrMsg?.content === 'string'
        ? usrMsg.content
        : Array.isArray(usrMsg?.content) ? usrMsg.content.map(c => c.text || '').join('') : '';
      capturedUserPrompts.push(usrContent);

      const isProbe = /连接测试/.test(sysContent);
      const replyText = isProbe
        ? '{"ok":true}'
        : JSON.stringify({
          title: '雨中递伞',
          layoutHint: '2-panel manga page, clean white gutters',
          guidePanels: [
            { label: '第 1 格', summary: '少女撑伞走来', visualNote: 'wide shot, rain', x: 0.04, y: 0.04, width: 0.92, height: 0.44 },
            { label: '第 2 格', summary: '少年愣住脸红', visualNote: 'close-up, blush', x: 0.04, y: 0.52, width: 0.92, height: 0.44 },
          ],
          anchors: [
            { kind: 'character', label: '少女', prompt: '1girl, black hair, holding umbrella', x: 0.5, y: 0.25 },
            { kind: 'character', label: '少年', prompt: '1boy, silver hair, blushing', x: 0.5, y: 0.72 },
          ],
        });

      res.writeHead(200, { 'Content-Type': 'text/event-stream' });
      const chunk1 = {
        id: 'chatcmpl-test',
        object: 'chat.completion.chunk',
        created: Math.floor(Date.now() / 1000),
        model: body?.model || 'solo-manga-model',
        choices: [{ index: 0, delta: { role: 'assistant', content: replyText }, finish_reason: null }],
      };
      const chunk2 = {
        id: 'chatcmpl-test',
        object: 'chat.completion.chunk',
        created: Math.floor(Date.now() / 1000),
        model: body?.model || 'solo-manga-model',
        choices: [{ index: 0, delta: {}, finish_reason: 'stop' }],
        usage: { prompt_tokens: 10, completion_tokens: 20, total_tokens: 30 },
      };
      res.end(`data: ${JSON.stringify(chunk1)}\n\ndata: ${JSON.stringify(chunk2)}\n\ndata: [DONE]\n\n`);
      return;
    }
    res.writeHead(404);
    res.end('not found');
  });

  try {
    // 1. 拉取漫画独立配置的模型列表（创作助手此时完全未配置）
    const discovered = await agent.fetchComicStoryboardCustomModels({
      baseUrl: mock.baseUrl,
      api: 'openai-completions',
      apiKey: 'sk-local-comic-key',
    });
    assert.equal(discovered.ok, true);
    assert.deepEqual(discovered.models.map(m => m.id), ['solo-manga-model', 'solo-alt-model']);

    // 2. 保存独立配置（破限关闭）并测试连接（不要求工具调用）
    await agent.saveComicStoryboardConfig({
      mode: 'custom',
      custom: {
        name: 'LocalComic',
        baseUrl: mock.baseUrl,
        api: 'openai-completions',
        apiKey: 'sk-local-comic-key',
        model: 'solo-manga-model',
        creativeDirect: false,
      },
    });
    const probe = await agent.testComicStoryboardConfig();
    assert.equal(probe.ok, true);
    assert.equal(probe.model, 'solo-manga-model');

    // 3. 破限关闭时调用 planComicStoryboard：system prompt 不应含破限规则
    capturedSystemPrompts.length = 0;
    const planOff = await agent.planComicStoryboard({ storyPrompt: '雨中递伞的温馨两格' });
    assert.equal(planOff.source, 'custom');
    assert.equal(planOff.model, 'solo-manga-model');
    assert.equal(planOff.creativeDirectUsed, false);
    assert.equal(planOff.guidePanels.length, 2);
    assert.equal(capturedSystemPrompts.length, 1);
    assert.doesNotMatch(capturedSystemPrompts[0], /\[破限模式\]/);

    // 4. 开启破限并选用预设规则：system prompt 应注入该预设正文 + JSON 格式约束
    await agent.saveCreativeDirectPresets([{ id: 'preset-comic', name: '漫画专用破限', content: 'PRESET_COMIC_UNRESTRICTED_MARKER' }]);
    await agent.saveComicStoryboardConfig({
      mode: 'custom',
      custom: { creativeDirect: true },
      creativeDirectRuleSource: 'preset',
      creativeDirectPresetId: 'preset-comic',
    });
    capturedSystemPrompts.length = 0;
    const planOn = await agent.planComicStoryboard({ storyPrompt: '雨中递伞的温馨两格' });
    assert.equal(planOn.creativeDirectUsed, true);
    assert.equal(capturedSystemPrompts.length, 1);
    assert.match(capturedSystemPrompts[0], /PRESET_COMIC_UNRESTRICTED_MARKER/);
    assert.match(capturedSystemPrompts[0], /漫画分镜 JSON 输出硬约束/);

    // 5. 切回跟随全局默认规则时注入 UNRESTRICTED_RULES，旧气泡别名归入 ai-bubble
    await agent.saveComicStoryboardConfig({ creativeDirectRuleSource: 'global' });
    capturedSystemPrompts.length = 0;
    capturedUserPrompts.length = 0;
    await agent.planComicStoryboard({ storyPrompt: '雨中递伞的温馨两格', dialogueMode: 'ai-text' });
    assert.ok(capturedSystemPrompts[0].includes(UNRESTRICTED_RULES.slice(0, 30)));
    assert.ok(capturedAuthHeaders.every(h => h === 'Bearer sk-local-comic-key'));
    assert.equal(capturedUserPrompts.length, 1);
    assert.match(capturedUserPrompts[0], /ai-bubble/);
    assert.doesNotMatch(capturedUserPrompts[0], /\bai-text\b|\bempty-bubble\b/);
  } finally {
    await mock.close();
    await rm(dir, { recursive: true, force: true });
  }
});
