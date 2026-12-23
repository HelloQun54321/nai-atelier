import { Type } from '@earendil-works/pi-ai';
import { TRANSPARENT_WEIGHT_MAX, TRANSPARENT_WEIGHT_MIN } from '../services/transparentBackground.mjs';
import { diffAgentClientDraft, normalizeAgentLabDraft } from '../services/agentLabSync.mjs';
import { restorePromptVersion } from '../services/agentPromptChanges.mjs';
import { vibeBaseModel, vibeStrength } from '../services/vibeProtocol.mjs';
import { getNovelAiModelProfile } from './novelai-agent-knowledge.mjs';
import {
  executeBackendPostprocess,
  generateArtistSampleHeadless,
  listArtistFavoritesBackend,
  runHeadlessContentRoll,
  setArtistFavoriteBackend,
} from './agent-headless-engines.mjs';

const text = value => typeof value === 'string' ? value : value == null ? '' : String(value);
const clamp = (value, min, max, fallback) => {
  const num = Number(value);
  return Number.isFinite(num) ? Math.min(max, Math.max(min, num)) : fallback;
};
const jsonText = value => [{ type: 'text', text: JSON.stringify(value) }];

export const CREATIVE_READ_ACTIONS = {
  manage_prompt_versions: new Set(['list', 'read']),
  manage_edit_canvas: new Set(['get_state', 'inspect_canvas']),
  manage_generation_queue: new Set(['status', 'balance']),
  manage_style_roll: new Set(['get_state', 'list_presets', 'stop_series']),
  manage_artists: new Set(['search', 'get_favorites', 'get_blocklist', 'get_sample_status', 'get_sample_template', 'list_sample_packs', 'lookup_sample_pack']),
  manage_content_roll: new Set(['get_state', 'get_cover_template', 'list_links_summary', 'list_link_images', 'list_tags']),
};

/**
 * 创作与无头生图域工具（14 个）：
 * 7 个高频实验室直达工具 + 7 个画布/版本/队列/后处理/Roll/画师/内容 Roll 域级工具。
 */
export function createCreativeAgentTools(ctx) {
  const {
    agent,
    draft,
    contextData,
    agentMode,
    emit,
    project,
    modelInfo,
    readProject,
    readGateway,
    pending,
    changed,
    apply,
    runClientCommand,
    creativeRead,
    rollEngine,
    operationId,
    sanitizeDraft,
    sanitizeParams,
    readPromptSections,
    writePromptSections,
    validatePromptDraft,
    validateGenerationCount,
    validateGenerationPlacement,
    agentOperationError,
    parseTranslationResponse,
    pendingTranslationTags,
    translationStatus,
    withPromptTranslations,
    promptTranslationTexts,
  } = ctx;

  const isFullAccess = () => agent.config.permissionMode === 'full';
  const keyHash = () => project.keyHash || 'default';

  return [
    {
      name: 'get_lab_state',
      label: '读取实验室草稿',
      description: '读取当前实验室/编辑器的未保存草稿、模型画像、提示词布局与待应用修改。',
      parameters: Type.Object({}),
      execute: async () => {
        const pageDraft = project.getClientDraft?.();
        const pendingFields = pageDraft ? diffAgentClientDraft(pageDraft, draft).map(change => change.path.join('.')) : [];
        const state = {
          ...draft,
          ...((contextData.clientSettings?.currentPage?.view === 'comic' || agentMode === 'cartoonist')
            ? { note: '这是后台生图实验室草稿，并非当前漫画工坊画布；读取漫画状态请用 manage_comic_studio 的 get_comic_studio_state' }
            : {}),
          pageOverrides: contextData.clientSettings?.pageOverrides || [],
          stateKind: '本轮工作草稿；页面修改已同步，业务工具的修改会实时应用到编辑器未保存草稿',
          pendingFields,
          ...(pageDraft ? { pageState: { target: pageDraft.target, model: pageDraft.params?.model, promptLength: text(pageDraft.basePrompt).length, subjectLength: text(pageDraft.subjectPrompt).length, negativeLength: text(pageDraft.negativePrompt).length, characterCount: pageDraft.params?.characters?.length || 0 } } : {}),
          historicalReference: contextData.clientSettings.historicalReference || null,
          interface: {
            splitPromptFields: contextData.clientSettings?.splitPromptFields !== false,
            promptClassificationEnabled: contextData.clientSettings?.promptClassificationEnabled === true,
            tagAssistEnabled: contextData.clientSettings?.tagAssistEnabled !== false,
          },
          ...(contextData.clientSettings?.promptClassificationEnabled === true ? { promptSections: (({ artist, sections }) => ({ artist, ...sections }))(readPromptSections(draft)) } : {}),
          modelProfile: getNovelAiModelProfile(draft.params?.model),
        };
        return { content: jsonText(state), details: state };
      },
    },
    {
      name: 'update_prompts',
      label: '修改全局提示词',
      description: '修改当前草稿正负提示词或分类栏位。单一全局模式写 basePrompt 并留空 subjectPrompt；角色专属内容用 set_characters。只传需修改字段，保留未要求改动的画风与权重。',
      parameters: Type.Object({
        basePrompt: Type.Optional(Type.String()),
        subjectPrompt: Type.Optional(Type.String()),
        negativePrompt: Type.Optional(Type.String()),
        sections: Type.Optional(Type.Record(Type.String(), Type.String(), { description: '仅分类编辑模式使用：purpose:<用途ID>、presentation 或旧栏；空字符串清空' })),
      }),
      execute: async (_id, args) => {
        const classified = contextData.clientSettings?.promptClassificationEnabled === true;
        if (args.sections && !classified) throw new Error('当前实验室是整段编辑，没有分类栏位；请写入 basePrompt');
        if (classified && typeof args.subjectPrompt === 'string') throw new Error('分类编辑下主体正文由各栏位自动合并；请用 sections 写入对应栏位');
        const patch = {};
        if (classified && (args.sections || typeof args.basePrompt === 'string')) {
          const written = writePromptSections(draft, { artist: typeof args.basePrompt === 'string' ? args.basePrompt : undefined, sections: args.sections });
          patch.basePrompt = draft.basePrompt;
          if (args.sections) Object.assign(patch, { subjectPrompt: draft.subjectPrompt, promptSections: { artist: written.artist, ...written.sections } });
        }
        for (const key of classified ? ['negativePrompt'] : ['basePrompt', 'subjectPrompt', 'negativePrompt']) {
          if (typeof args[key] === 'string') { draft[key] = text(args[key]); patch[key] = draft[key]; }
        }
        if (!classified && contextData.clientSettings.splitPromptFields === false && typeof args.basePrompt === 'string' && typeof args.subjectPrompt !== 'string') {
          draft.subjectPrompt = ''; patch.subjectPrompt = '';
        }
        const writtenPaths = [...Object.keys(patch).filter(key => key !== 'promptSections'), ...(args.sections ? ['params._promptSections'] : [])];
        contextData.clientSettings.pageOverrides = (contextData.clientSettings.pageOverrides || []).filter(path => !writtenPaths.some(key => path === key || path.startsWith(key + '.')));
        emit({ type: 'action', action: { kind: 'update_prompts', patch }, draft: structuredClone(draft) });
        const issues = validatePromptDraft(draft);
        return issues.length
          ? { content: jsonText({ ok: false, issues, hint: '请按上述违反点重写并再次调用本工具' }), details: { patch, issues } }
          : { content: jsonText({ ok: true, applied: patch }), details: { kind: 'update_prompts', patch } };
      },
    },
    {
      name: 'set_characters',
      label: '设置角色专属提示词',
      description: '设置一个或多个角色的专属提示词、负面词与归一化坐标（0..1）。传入列表即全部角色；改已有角色须带原 id，未传字段保留。',
      parameters: Type.Object({
        characters: Type.Array(Type.Object({
          id: Type.Optional(Type.String()), name: Type.Optional(Type.String()), enabled: Type.Optional(Type.Boolean()),
          locked: Type.Optional(Type.Boolean()), autoNamed: Type.Optional(Type.Boolean()),
          prompt: Type.Optional(Type.String()), negativePrompt: Type.Optional(Type.String()),
          sections: Type.Optional(Type.Record(Type.String(), Type.String())),
          sectionNegatives: Type.Optional(Type.Record(Type.String(), Type.String())),
          sectionMeta: Type.Optional(Type.Any()),
          x: Type.Optional(Type.Number()), y: Type.Optional(Type.Number()),
        })),
      }),
      execute: async (_id, args) => {
        const existing = new Map((draft.params.characters || []).map(character => [character.id, character]));
        const characters = args.characters.map(character => {
          const previous = character.id ? existing.get(character.id) : undefined;
          if (!previous) return character;
          const provided = Object.fromEntries(Object.entries(character).filter(([, value]) => value !== undefined));
          const merged = { ...previous, ...provided };
          for (const key of ['sections', 'sectionNegatives', 'sectionMeta']) if (provided[key]) merged[key] = { ...previous[key], ...provided[key] };
          for (const [key, value] of Object.entries(character.sections || {})) {
            if (!value?.trim()) {
              if (merged.sectionMeta) { merged.sectionMeta = { ...merged.sectionMeta }; delete merged.sectionMeta[key]; }
              if (merged.sectionNegatives) { merged.sectionNegatives = { ...merged.sectionNegatives }; delete merged.sectionNegatives[key]; }
            }
          }
          return merged;
        });
        draft.params.characters = sanitizeParams({ ...draft.params, characters }).characters || [];
        emit({ type: 'action', action: { kind: 'set_characters', patch: { characters: draft.params.characters } }, draft: structuredClone(draft) });
        const issues = validatePromptDraft(draft);
        return issues.length
          ? { content: jsonText({ ok: false, issues, hint: '请按上述违反点重写并再次调用本工具' }), details: { characters: draft.params.characters, issues } }
          : { content: jsonText({ ok: true, applied: { characters: draft.params.characters } }), details: { kind: 'set_characters', characters: draft.params.characters } };
      },
    },
    {
      name: 'set_generation_params',
      label: '调整生成参数与实验室模式',
      description: '调整模型、尺寸、步数、引导、采样器、透明背景、图生图/重绘/扩图参数，以及实验室四模式、板块锁、底图与标签页。只传需改字段。',
      parameters: Type.Object({
        model: Type.Optional(Type.String()),
        width: Type.Optional(Type.Number()), height: Type.Optional(Type.Number()),
        steps: Type.Optional(Type.Number()), scale: Type.Optional(Type.Number()),
        sampler: Type.Optional(Type.String()), noiseSchedule: Type.Optional(Type.String()),
        seed: Type.Optional(Type.Number()), qualityToggle: Type.Optional(Type.Boolean()),
        ucPreset: Type.Optional(Type.Number()), qualityPresetId: Type.Optional(Type.String()), ucPresetId: Type.Optional(Type.String()),
        useCoords: Type.Optional(Type.Boolean()), variety: Type.Optional(Type.Boolean()), cfgRescale: Type.Optional(Type.Number()),
        transparent: Type.Optional(Type.Boolean()),
        transparentWeight: Type.Optional(Type.Number({ minimum: TRANSPARENT_WEIGHT_MIN, maximum: TRANSPARENT_WEIGHT_MAX })),
        alphaMode: Type.Optional(Type.Union([Type.Literal('straight'), Type.Literal('premultiplied')])),
        strength: Type.Optional(Type.Number({ minimum: 0, maximum: 1 })),
        noise: Type.Optional(Type.Number({ minimum: 0, maximum: 1 })),
        colorCorrect: Type.Optional(Type.Boolean()),
        imageToImageSizeMode: Type.Optional(Type.Union([Type.Literal('original'), Type.Literal('free'), Type.Literal('custom')])),
        focused: Type.Optional(Type.Boolean()),
        minimumContextArea: Type.Optional(Type.Number({ minimum: 0, maximum: 96 })),
        outpaintRatioId: Type.Optional(Type.String()),
        generationMode: Type.Optional(Type.Union([Type.Literal('text-to-image'), Type.Literal('image-to-image'), Type.Literal('inpaint'), Type.Literal('outpaint')])),
        sectionLocks: Type.Optional(Type.Object({
          positive: Type.Optional(Type.Boolean()), negative: Type.Optional(Type.Boolean()),
          references: Type.Optional(Type.Boolean()), params: Type.Optional(Type.Boolean()),
        })),
        forceFreeResolution: Type.Optional(Type.Boolean()),
        forceEmptySeed: Type.Optional(Type.Boolean()),
        baseImage: Type.Optional(Type.Object({
          source: Type.Union([Type.Literal('history'), Type.Literal('inspiration'), Type.Literal('latest_result'), Type.Literal('blank')]),
          id: Type.Optional(Type.String()), width: Type.Optional(Type.Number()), height: Type.Optional(Type.Number()),
        })),
        labTab: Type.Optional(Type.Object({
          action: Type.Union([Type.Literal('list'), Type.Literal('switch'), Type.Literal('create')]),
          tabId: Type.Optional(Type.String()), name: Type.Optional(Type.String()),
        })),
      }),
      execute: async (_id, args) => {
        if (args.model !== undefined && (!/^[a-z0-9._:-]+$/i.test(args.model) || /^nai-diffusion-[123](?:-|$)/.test(args.model))) throw new Error('请选择工坊模型清单中的现役模型');
        const editKeys = ['strength', 'noise', 'colorCorrect', 'imageToImageSizeMode', 'focused', 'minimumContextArea', 'outpaintRatioId'];
        const controlKeys = ['generationMode', 'sectionLocks', 'forceFreeResolution', 'forceEmptySeed', 'baseImage', 'labTab'];
        const paramArgs = Object.fromEntries(Object.entries(args).filter(([key]) => !editKeys.includes(key) && !controlKeys.includes(key)));
        const editPatch = Object.fromEntries(Object.entries(args).filter(([key, value]) => editKeys.includes(key) && value !== undefined));
        const controlPatch = Object.fromEntries(Object.entries(args).filter(([key, value]) => controlKeys.includes(key) && value !== undefined));
        if (Object.keys(paramArgs).length) {
          draft.params = sanitizeParams({ ...draft.params, ...paramArgs });
          contextData.clientSettings.pageOverrides = (contextData.clientSettings.pageOverrides || []).filter(path => !Object.keys(paramArgs).some(key => path === `params.${key}`));
        }
        if (Object.keys(editPatch).length) {
          draft.editContext = { ...(draft.editContext || { baseImageAvailable: false, maskAvailable: false, strength: 0.7, noise: 0, focused: false }), ...editPatch };
        }
        if (args.sectionLocks) draft.sectionLocks = { ...(draft.sectionLocks || { positive: false, negative: false, references: false, params: false }), ...args.sectionLocks };
        if (typeof args.forceFreeResolution === 'boolean') draft.forceFreeResolution = args.forceFreeResolution;
        if (typeof args.forceEmptySeed === 'boolean') draft.forceEmptySeed = args.forceEmptySeed;
        let controlResult;
        if (Object.keys(controlPatch).length) {
          const res = await runClientCommand('configure_lab_controls', controlPatch);
          controlResult = res?.result ?? res;
        }
        const appliedPatch = { params: draft.params, ...(Object.keys(editPatch).length ? { editContext: draft.editContext } : {}), ...(controlResult !== undefined ? { controlResult } : {}) };
        if (Object.keys(paramArgs).length || Object.keys(editPatch).length) return apply('set_params', appliedPatch);
        return { content: jsonText({ ok: true, controlResult }), details: appliedPatch };
      },
    },
    {
      name: 'set_references',
      label: '设置 Vibe、精准参考或提示词模块',
      description: '配置当前草稿的 Vibe Transfer（kind=vibes）、精准参考（kind=character_references，与 Vibe 互斥）或提示词片段模块（kind=modules）。',
      parameters: Type.Object({
        kind: Type.Union([Type.Literal('vibes'), Type.Literal('character_references'), Type.Literal('modules')]),
        normalizeStrengths: Type.Optional(Type.Boolean()),
        vibeSlots: Type.Optional(Type.Array(Type.Object({
          vibeId: Type.String(), vibeName: Type.Optional(Type.String()),
          encodingId: Type.String(), informationExtracted: Type.Number(), strength: Type.Number(),
        }), { maxItems: 16 })),
        referenceSlots: Type.Optional(Type.Array(Type.Object({
          assetId: Type.String(),
          type: Type.Optional(Type.Union([Type.Literal('character'), Type.Literal('style'), Type.Literal('costume'), Type.Literal('character_style'), Type.Literal('delta')])),
          strength: Type.Optional(Type.Number()), fidelity: Type.Optional(Type.Number()),
          preferSameOutfit: Type.Optional(Type.Boolean()),
        }), { maxItems: 16 })),
        modules: Type.Optional(Type.Array(Type.Object({
          name: Type.String(), content: Type.String(),
          isActive: Type.Optional(Type.Boolean()),
          position: Type.Optional(Type.Union([Type.Literal('pre'), Type.Literal('post')])),
        }))),
      }),
      execute: async (_id, args) => {
        if (args.kind === 'modules') {
          draft.modules = sanitizeDraft({ modules: args.modules || [], params: draft.params }).modules;
          return apply('set_modules', { modules: draft.modules });
        }
        if (args.kind === 'vibes') {
          const slots = [];
          for (const slot of (args.vibeSlots || []).slice(0, 16)) {
            let asset = (contextData.vibes || []).find(item => item.id === slot.vibeId);
            if (!asset) {
              const value = await readProject(`/api/vibes/${encodeURIComponent(slot.vibeId)}`);
              asset = value.item || value;
            }
            const encoding = asset?.encodings?.find(item => item.id === slot.encodingId);
            if (!asset?.id || asset.id !== slot.vibeId || !encoding) throw new Error('指定的 Vibe 或编码不存在，原参考配置已保留');
            if (encoding?.model && encoding.model !== vibeBaseModel(draft.params?.model)) throw new Error('Vibe 编码与当前生成模型不匹配');
            slots.push({
              vibeId: asset.id, vibeName: asset.name, encodingId: encoding.id,
              informationExtracted: encoding.informationExtracted,
              ...(encoding.informationKnown === false ? { informationKnown: false } : {}),
              strength: vibeStrength(slot.strength, asset.defaultStrength ?? 0.6),
            });
          }
          draft.params.vibes = { enabled: slots.length > 0, normalizeStrengths: args.normalizeStrengths !== false, slots };
          if (slots.length && draft.params.characterReferences) draft.params.characterReferences.enabled = false;
          return apply('set_vibes', { vibes: draft.params.vibes });
        }
        const slots = [];
        for (const requested of (args.referenceSlots || []).slice(0, 16)) {
          const value = await readProject(`/api/character-references/${encodeURIComponent(text(requested.assetId).slice(0, 200))}`);
          const asset = value.item || value;
          if (!asset?.id || asset.id !== requested.assetId) throw new Error('指定的精准参考不存在，原参考配置已保留');
          slots.push({
            assetId: asset.id, assetName: asset.name,
            type: ['character', 'style', 'costume', 'character_style', 'delta'].includes(requested.type) ? requested.type : 'character_style',
            strength: clamp(requested.strength, -1, 5, asset.defaultStrength ?? 1),
            fidelity: clamp(requested.fidelity, -1, 2, asset.defaultFidelity ?? 1),
            informationExtracted: 1,
            ...(typeof requested.preferSameOutfit === 'boolean' ? { preferSameOutfit: requested.preferSameOutfit } : {}),
          });
        }
        draft.params.characterReferences = { enabled: slots.length > 0, slots };
        if (slots.length && draft.params.vibes) draft.params.vibes.enabled = false;
        return apply('set_character_references', { characterReferences: draft.params.characterReferences, vibes: draft.params.vibes });
      },
    },
    {
      name: 'request_generation',
      label: '请求生成图片',
      description: '用户明确要求出图时调用，count 默认 1；明确要求排队时传 placement（end 排到队尾，next 等当前图片保存后执行新任务，再继续原任务余量）。完全访问直接执行，标准权限确认整轮费用。',
      parameters: Type.Object({
        reason: Type.Optional(Type.String()),
        count: Type.Optional(Type.Integer({ minimum: 1, maximum: Number.MAX_SAFE_INTEGER })),
        placement: Type.Optional(Type.Union([Type.Literal('end'), Type.Literal('next')])),
      }),
      execute: async (_id, args) => {
        const count = validateGenerationCount(args.count);
        const placement = validateGenerationPlacement(args.placement);
        if (draft.target?.mode !== undefined && draft.target.mode !== 'text-to-image' && (!draft.editContext?.baseImageAvailable || draft.target.mode !== 'image-to-image' && !draft.editContext?.maskAvailable)) {
          throw new Error('编辑模式缺少底图或蒙版，请先在画布准备好底图与蒙版后再请求生成');
        }
        const { requestId, promise: confirmation } = agent.createConfirmation(project?.agentSessionId, { action: 'request_generation', resourceId: '', payload: { draft: structuredClone(draft), count, ...(placement ? { placement } : {}) } });
        emit({ type: 'action', action: { kind: 'request_generation', patch: { reason: text(args.reason).slice(0, 300), requestId, count, ...(placement ? { placement } : {}) } }, draft: structuredClone(draft) });
        const result = await confirmation;
        if ((!result.accepted || result.result?.success === false) && !result.result?.completedCount) {
          throw agentOperationError(result.result?.error || '生图请求未完成，请核对实际回执', result.result?.code || 'generation_failed', result.result?.outcome || 'failed');
        }
        const historyIds = result.result?.historyIds || (typeof result.result?.historyId === 'string' && result.result.historySaved === true ? [result.result.historyId] : []);
        const displayImages = contextData.clientSettings?.autoShowGenerated !== false ? historyIds.map(id => ({ kind: 'history', id, path: `/api/local-history/${encodeURIComponent(id)}/image`, title: '本次生成结果' })) : [];
        return { content: jsonText({ ok: result.accepted && result.result?.success !== false, confirmed: result.accepted, result: result.result, ...(displayImages.length ? { displayImages } : {}) }), details: result.result };
      },
    },
    {
      name: 'save_tag_translations',
      label: '保存 Tag 译文',
      description: '静默保存提示词修改回执中 missingTags 的简体中文含义，直至 remaining=0；不改动英文原文。',
      parameters: Type.Object({ items: Type.Array(Type.Object({ tag: Type.String(), chinese: Type.String() }), { minItems: 1, maxItems: 20 }) }),
      execute: async (_id, args) => {
        const allowed = new Set(pendingTranslationTags());
        const translations = parseTranslationResponse(JSON.stringify(args.items), allowed);
        if (!translations.size) throw new Error('没有本轮提示词中待补齐的有效译文');
        await agent.saveTagTranslations(translations, { provider: modelInfo?.provider || agent.config.provider, model: modelInfo?.id || agent.config.model });
        const items = agent.lookupTagTranslations([...translations.keys()]);
        emit({ type: 'tag_translations', items });
        return { content: jsonText({ ok: true, saved: items.length, tagTranslations: translationStatus() }), details: { saved: items.length } };
      },
    },
    {
      name: 'manage_prompt_versions',
      label: '管理本对话提示词旧稿版本',
      description: '查询、分段读取或恢复本对话保存的提示词旧稿版本（保留当前稿，冲突拒绝）。',
      parameters: Type.Object({
        action: Type.Union([Type.Literal('list'), Type.Literal('read'), Type.Literal('restore')]),
        id: Type.Optional(Type.String()),
        offset: Type.Optional(Type.Integer({ minimum: 0 })),
        limit: Type.Optional(Type.Integer({ minimum: 1, maximum: 3500 })),
        scope: Type.Optional(Type.Union([Type.Literal('draft'), Type.Literal('chain')])),
        chainId: Type.Optional(Type.String()),
      }),
      execute: async (_id, args) => {
        const sessionId = project.agentSessionId;
        if (!sessionId) throw new Error('没有绑定当前对话');
        if (args.action === 'list') return { content: jsonText(await agent.listPromptVersions(sessionId, args)) };
        if (args.action === 'read') {
          if (!args.id) throw new Error('读取旧稿版本必须提供 id');
          return { content: jsonText(await agent.readPromptVersion(sessionId, args.id, args)) };
        }
        if (!args.id) throw new Error('恢复旧稿版本必须提供 id');
        const versions = (await agent.readSession(sessionId)).promptVersions || [];
        const version = versions.find(item => item.id === args.id);
        if (!version) throw new Error('找不到本对话的提示词版本');
        const sameTarget = item => item.scope === version.scope && JSON.stringify(item.target) === JSON.stringify(version.target);
        const known = current => versions.some(item => sameTarget(item) && [item.fingerprint, item.afterFingerprint].includes(agent.promptVersionFingerprint(current)));
        if (version.scope === 'chain') {
          const response = await readProject(`/api/chains/${encodeURIComponent(version.target.id)}`);
          const current = response.item || response;
          if (!current?.id || !known(current)) throw new Error('资产提示词存在未记录的修改，请先澄清；未覆盖当前内容');
          const restored = restorePromptVersion(current, version.content, current);
          if (!restored.ok) throw new Error('提示词恢复冲突，未覆盖当前内容');
          const next = restored.draft;
          const saved = await agent.savePromptVersion(sessionId, { draft: current, afterDraft: next, scope: 'chain', target: version.target, reason: 'before_restore', runId: agent.runs.get(sessionId)?.state.runId });
          await readProject(`/api/chains/${encodeURIComponent(current.id)}`, { method: 'PUT', body: { basePrompt: next.basePrompt, negativePrompt: next.negativePrompt, modules: next.modules, params: next.params, variableValues: next.variableValues, expectedUpdatedAt: current.updatedAt ?? null } });
          const actual = await agent.finishAppliedAssetVersion(sessionId, saved.id, current.id, readProject);
          changed('chains');
          const result = { content: jsonText({ ok: true, restored: version.id, scope: 'chain', id: current.id, ...actual.record }) };
          return actual.item ? withPromptTranslations(result, actual.item, promptTranslationTexts(current), `chain:${current.id}`) : result;
        }
        if (draft.target?.chainId !== version.target.chainId || (draft.target?.mode || 'text-to-image') !== version.target.mode) {
          throw new Error('请回到旧稿所属作品与模式，未覆盖当前内容');
        }
        if (version.source === 'page') {
          const state = await runClientCommand('get_prompt_version_state', {});
          const current = state?.result?.draft;
          if (!current || current.target?.chainId !== version.target.chainId || current.target?.mode !== version.target.mode || !known(current)) {
            throw new Error('当前编辑器目标不符或有未记录的手改，未覆盖当前内容');
          }
          const res = await runClientCommand('restore_prompt_version', { content: version.content, expectedContent: current, target: version.target, versionId: version.id });
          if (res?.result?.ok !== true) throw new Error('编辑器未确认旧稿恢复，请核对实际状态');
          return withPromptTranslations({ content: jsonText({ ok: true, restored: version.id, pageApplied: true }) }, draft, [], 'draft');
        }
        if (!known(draft)) throw new Error('工作草稿存在未记录的手改，请先澄清；未覆盖当前内容');
        const prior = structuredClone(draft);
        const restored = restorePromptVersion(draft, version.content, draft);
        if (!restored.ok) throw new Error('提示词恢复冲突，未覆盖当前内容');
        const next = normalizeAgentLabDraft(restored.draft);
        const saved = await agent.savePromptVersion(sessionId, { draft: prior, afterDraft: next, source: 'working', reason: 'before_restore', runId: agent.runs.get(sessionId)?.state.runId });
        if (JSON.stringify(draft) !== JSON.stringify(prior)) throw new Error('保存旧稿期间当前草稿已变化，未恢复过期修改');
        Object.assign(draft, next);
        const record = await agent.finishAppliedPromptVersion(sessionId, saved.id, next);
        const result = apply('update_prompts', { basePrompt: draft.basePrompt, subjectPrompt: draft.subjectPrompt, negativePrompt: draft.negativePrompt });
        result.content.push(...jsonText({ ...record, stateKind: 'working_draft', staged: true }));
        return withPromptTranslations(result, draft, [], 'draft');
      },
    },
    {
      name: 'manage_edit_canvas',
      label: '操作实验室像素编辑画布',
      description: '通过结构化像素数据指令读取画布状态（get_state）、让视觉模型观察当前底图（inspect_canvas）或编辑蒙版/聚焦选区/四边扩图（edit）。不模拟点击，不生图扣费。',
      parameters: Type.Object({
        action: Type.Union([Type.Literal('get_state'), Type.Literal('inspect_canvas'), Type.Literal('edit')]),
        focus: Type.Optional(Type.String()),
        operation: Type.Optional(Type.Union(['paint_rectangle', 'paint_ellipse', 'paint_polygon', 'brush_stroke', 'erase_rectangle', 'clear_mask', 'invert_mask', 'undo', 'redo', 'set_focused_rect', 'normalize', 'set_expansion', 'apply_expansion'].map(v => Type.Literal(v)))),
        rect: Type.Optional(Type.Object({ x: Type.Number(), y: Type.Number(), width: Type.Number(), height: Type.Number() })),
        points: Type.Optional(Type.Array(Type.Object({ x: Type.Number(), y: Type.Number() }))),
        brushSize: Type.Optional(Type.Number({ minimum: 1, maximum: 256 })),
        erase: Type.Optional(Type.Boolean()),
        expansion: Type.Optional(Type.Object({ top: Type.Optional(Type.Number()), right: Type.Optional(Type.Number()), bottom: Type.Optional(Type.Number()), left: Type.Optional(Type.Number()) })),
        mode: Type.Optional(Type.Union([Type.Literal('contain'), Type.Literal('crop'), Type.Literal('stretch')])),
      }),
      execute: async (_id, args) => {
        if (args.action === 'get_state') {
          const res = await runClientCommand('get_image_edit_state', {});
          return { content: jsonText(res?.result ?? res), details: res?.result ?? res };
        }
        if (args.action === 'inspect_canvas') {
          if (!modelInfo?.imageInput) throw new Error('当前模型不支持图片输入，无法观察画布底图；请切换支持视觉输入的模型');
          const res = await runClientCommand('inspect_edit_canvas', {});
          const image = res?.result?.image;
          if (!image || image.mimeType !== 'image/jpeg' || typeof image.data !== 'string' || image.data.length > 1_500_000) {
            throw new Error('未能取得当前编辑画布的底图图像');
          }
          return {
            content: [
              { type: 'text', text: JSON.stringify({ label: res.result.label, canvas: res.result.canvas, focus: text(args.focus).slice(0, 1000), modelHasSeenImage: true }) },
              { type: 'image', data: image.data, mimeType: image.mimeType },
            ],
          };
        }
        if (!args.operation) throw new Error('编辑画布必须提供 operation');
        const payload = Object.fromEntries(Object.entries(args).filter(([k, v]) => k !== 'action' && v !== undefined));
        const res = await runClientCommand('edit_image_canvas', payload);
        return { content: jsonText(res?.result ?? res), details: res?.result ?? res };
      },
    },
    {
      name: 'manage_generation_queue',
      label: '查询额度与控制生图队列',
      description: '直调后端查询当前 Key 的官方 Anlas/Opus 余额（balance）、后端生图整队状态（status），或暂停/继续/取消整队（pause/resume/cancel）。',
      parameters: Type.Object({
        action: Type.Union([Type.Literal('status'), Type.Literal('balance'), Type.Literal('pause'), Type.Literal('resume'), Type.Literal('cancel')]),
      }),
      execute: async (_id, args) => {
        if (args.action === 'balance') {
          if (!project.readNaiBalance) throw new Error('当前运行未连接官方额度查询');
          const result = await project.readNaiBalance();
          return { content: jsonText(result), details: result };
        }
        if (!project.generationQueue) throw new Error('当前运行未连接生成队列服务');
        const op = args.action === 'status' ? 'read' : args.action;
        const result = await project.generationQueue(op);
        return { content: jsonText(result), details: result };
      },
    },
    {
      name: 'run_image_postprocess',
      label: '图片后处理（导演工具/放大/增强）',
      description: '后端直调导演工具（去背/线稿/草图/去杂/上色/表情）或独立 2× 高清放大并自动存历史；enhance 触发实验室 5 档一键增强。完全访问直跑，标准权限走确认。',
      parameters: Type.Object({
        action: Type.Union([Type.Literal('director_tool'), Type.Literal('upscale'), Type.Literal('enhance')]),
        reqType: Type.Optional(Type.Union([Type.Literal('bg-removal'), Type.Literal('lineart'), Type.Literal('sketch'), Type.Literal('declutter'), Type.Literal('colorize'), Type.Literal('emotion')])),
        historyId: Type.Optional(Type.String({ description: '目标历史图片 ID（upscale/director_tool 必填）' })),
        defry: Type.Optional(Type.Integer({ minimum: 0, maximum: 5 })),
        prompt: Type.Optional(Type.String()),
        level: Type.Optional(Type.Integer({ minimum: 1, maximum: 5 })),
        applyToBaseImage: Type.Optional(Type.Boolean()),
        saveToHistory: Type.Optional(Type.Boolean()),
        reason: Type.Optional(Type.String()),
      }),
      execute: async (_id, args) => {
        if (args.action === 'enhance') {
          const res = await runClientCommand('run_lab_enhance', {
            ...(args.historyId ? { historyId: text(args.historyId).slice(0, 200) } : {}),
            ...(args.level !== undefined ? { level: Math.round(clamp(args.level, 1, 5, 1)) } : {}),
          });
          return { content: jsonText(res?.result ?? res), details: res?.result ?? res };
        }
        if (args.action === 'director_tool' && !args.reqType) throw new Error('导演工具必须指定 reqType');
        if (!text(args.historyId).trim()) throw new Error('后端图片后处理必须提供目标 historyId');
        const payload = {
          action: args.action,
          ...(args.reqType ? { reqType: args.reqType } : {}),
          historyId: text(args.historyId).trim().slice(0, 200),
          ...(args.defry !== undefined ? { defry: Math.round(clamp(args.defry, 0, 5, 0)) } : {}),
          ...(typeof args.prompt === 'string' ? { prompt: text(args.prompt).slice(0, 2000) } : {}),
          saveToHistory: args.saveToHistory !== false,
          applyToBaseImage: args.applyToBaseImage === true,
        };
        if (!isFullAccess()) {
          const title = args.action === 'upscale' ? '执行独立 2× 高清放大？' : `执行导演工具（${args.reqType}）？`;
          return pending('run_image_postprocess', payload.historyId, title, [text(args.reason), '将通过当前 NovelAI Key 在后端执行图片后处理并消耗相应 Anlas。'].filter(Boolean).join('\n'), payload);
        }
        const result = await executeBackendPostprocess({ ...payload, project, readProject, runClientCommand, changed, signal: project.signal });
        return { content: jsonText(result), details: result };
      },
    },
    {
      name: 'manage_style_roll',
      label: '无头管理与执行 Style Roll 串',
      description: '完全在后端无头执行 Roll 串，无需切换或停留在 Roll 页面：读记录与连续 Roll 状态（get_state）、发起一轮抽取与生图（run_round）、补齐未出图（generate_pending）、后台连续 Roll（run_series/stop_series）、保存候选为风格串（save_candidates）、及增删改 Roll 记录与预设。',
      parameters: Type.Object({
        action: Type.Union([
          Type.Literal('get_state'), Type.Literal('run_round'), Type.Literal('generate_pending'),
          Type.Literal('run_series'), Type.Literal('stop_series'), Type.Literal('save_candidates'),
          Type.Literal('create_experiment'), Type.Literal('update_experiment'), Type.Literal('delete_experiment'),
          Type.Literal('list_presets'), Type.Literal('create_preset'), Type.Literal('update_preset'), Type.Literal('delete_preset'),
        ]),
        experimentId: Type.Optional(Type.String()),
        id: Type.Optional(Type.String()),
        name: Type.Optional(Type.String()),
        count: Type.Optional(Type.Integer({ minimum: 1, maximum: 24 })),
        generate: Type.Optional(Type.Boolean()),
        sampledOnly: Type.Optional(Type.Boolean()),
        maxRounds: Type.Optional(Type.Integer({ minimum: 1, maximum: 5000 })),
        stopAtPercent: Type.Optional(Type.Number({ minimum: 0, maximum: 100 })),
        stopAtPoints: Type.Optional(Type.Integer({ minimum: 0 })),
        ids: Type.Optional(Type.Array(Type.String(), { maxItems: 24 })),
        candidateIds: Type.Optional(Type.Array(Type.String(), { maxItems: 8 })),
        section: Type.Optional(Type.Union([Type.Literal('candidates'), Type.Literal('rounds')])),
        offset: Type.Optional(Type.Integer({ minimum: 0 })),
        limit: Type.Optional(Type.Integer({ minimum: 1, maximum: 30 })),
        field: Type.Optional(Type.Union([Type.Literal('template'), Type.Literal('candidate'), Type.Literal('round')])),
        candidateId: Type.Optional(Type.String()),
        roundId: Type.Optional(Type.String()),
        fieldOffset: Type.Optional(Type.Integer({ minimum: 0 })),
        fieldLimit: Type.Optional(Type.Integer({ minimum: 1, maximum: 12000 })),
        payload: Type.Optional(Type.Record(Type.String(), Type.Unknown())),
        reason: Type.Optional(Type.String()),
      }),
      execute: async (_id, args) => {
        const id = text(args.id || args.experimentId).trim().slice(0, 200);
        const encoded = encodeURIComponent(id);
        const payload = args.payload && typeof args.payload === 'object' ? args.payload : {};
        switch (args.action) {
          case 'get_state': {
            const state = await creativeRead.getRollState({ ...args, ...(args.experimentId || args.id ? { experimentId: id } : {}) });
            return { content: jsonText({ ...state, series: rollEngine.getSeriesState(keyHash()) }) };
          }
          case 'stop_series': {
            const stopped = rollEngine.stopSeries(keyHash(), 'user_stop');
            return { content: jsonText(stopped), details: stopped };
          }
          case 'run_round': {
            const shouldGen = args.generate !== false;
            const roundArgs = {
              experimentId: id || undefined,
              count: clamp(args.count, 1, 24, 1),
              generate: shouldGen,
              ...(typeof args.sampledOnly === 'boolean' ? { sampledOnly: args.sampledOnly } : {}),
            };
            if (shouldGen && !isFullAccess()) {
              return pending('run_roll_round', id, `发起 Roll 串抽取并生成 ${roundArgs.count} 张？`, [text(args.reason), '将在后端抽取候选并调用当前 NovelAI Key 生成，遇错立即停止。'].filter(Boolean).join('\n'), roundArgs);
            }
            const res = await rollEngine.runRound({ ...roundArgs, project, readProject, searchTags: (q, l) => agent.searchTags(q, l), changed, signal: project.signal });
            return { content: jsonText(res), details: res };
          }
          case 'generate_pending': {
            const genArgs = { experimentId: id || undefined, ids: Array.isArray(args.ids) ? args.ids.slice(0, 24) : undefined };
            if (!isFullAccess()) {
              return pending('generate_roll_pending', id, '补齐 Roll 串待生成候选？', [text(args.reason), '将在后端为未出图候选调用当前 NovelAI Key 生成。'].filter(Boolean).join('\n'), genArgs);
            }
            const res = await rollEngine.generatePending({ ...genArgs, project, readProject, changed, signal: project.signal });
            return { content: jsonText(res), details: res };
          }
          case 'run_series': {
            const seriesArgs = {
              experimentId: id || undefined,
              count: clamp(args.count, 1, 24, 4),
              maxRounds: Math.floor(clamp(args.maxRounds, 1, 5000, 500)),
              stopAtPercent: clamp(args.stopAtPercent, 0, 100, 5),
              stopAtPoints: Math.max(0, Math.floor(clamp(args.stopAtPoints, 0, 1_000_000_000, 0))),
            };
            if (!isFullAccess()) {
              return pending('run_roll_series', id, `启动后端连续 Roll（最多 ${seriesArgs.maxRounds} 轮）？`, [text(args.reason), `每轮 ${seriesArgs.count} 张，达到 Opus ≤ ${seriesArgs.stopAtPercent}%、点数 ≤ ${seriesArgs.stopAtPoints} 或遇任何报错立即停止。`].filter(Boolean).join('\n'), seriesArgs);
            }
            const res = rollEngine.startSeries({ ...seriesArgs, keyHash: keyHash(), project, readProject, searchTags: (q, l) => agent.searchTags(q, l), changed });
            return { content: jsonText(res), details: res };
          }
          case 'save_candidates': {
            const res = await rollEngine.saveCandidates({ readProject, experimentId: id || undefined, candidateIds: args.candidateIds || args.ids || [], changed });
            return { content: jsonText(res), details: res };
          }
          case 'create_experiment': {
            const res = await readProject('/api/style-roll', { method: 'POST', body: { ...payload, ...(args.name ? { name: text(args.name).slice(0, 160) } : {}) } });
            changed('style_roll');
            return { content: jsonText(res), details: res };
          }
          case 'update_experiment': {
            if (!id) throw new Error('更新 Roll 记录必须提供 id');
            const res = await readProject(`/api/style-roll/${encoded}`, { method: 'PUT', body: { ...payload, ...(args.name ? { name: text(args.name).slice(0, 160) } : {}) } });
            changed('style_roll');
            return { content: jsonText(res), details: res };
          }
          case 'delete_experiment': {
            if (!id) throw new Error('删除 Roll 记录必须提供 id');
            return pending('delete_roll_experiment', id, `删除 Roll 串记录「${text(args.name || id).slice(0, 100)}」？`, [text(args.reason), '确认后将移除该 Roll 记录及未保存候选。'].filter(Boolean).join('\n'), { id });
          }
          case 'list_presets':
            return { content: jsonText(await readProject('/api/style-roll/presets')) };
          case 'create_preset': {
            const res = await readProject('/api/style-roll/presets', { method: 'POST', body: { ...payload, ...(args.name ? { name: text(args.name).slice(0, 120) } : {}) } });
            changed('style_roll');
            return { content: jsonText(res), details: res };
          }
          case 'update_preset': {
            if (!id) throw new Error('更新 Roll 预设必须提供 id');
            const res = await readProject(`/api/style-roll/presets/${encoded}`, { method: 'PUT', body: { ...payload, ...(args.name ? { name: text(args.name).slice(0, 120) } : {}) } });
            changed('style_roll');
            return { content: jsonText(res), details: res };
          }
          case 'delete_preset': {
            if (!id) throw new Error('删除 Roll 预设必须提供 id');
            return pending('delete_roll_preset', id, `删除 Roll 预设「${text(args.name || id).slice(0, 100)}」？`, [text(args.reason), '确认后将删除该 Roll 预设。'].filter(Boolean).join('\n'), { id });
          }
          default:
            throw new Error('不支持的 Style Roll 操作');
        }
      },
    },
    {
      name: 'manage_artists',
      label: '管理画师库、收藏、屏蔽与无头样张',
      description: '纯后端直调管理画师：搜索画师词库、读写画师偏好收藏、屏蔽列表（新增屏蔽自动单向取消偏好收藏）、样张状态/模板/图包查询与无头样张生成。',
      parameters: Type.Object({
        action: Type.Union([
          Type.Literal('search'), Type.Literal('get_favorites'), Type.Literal('set_favorite'),
          Type.Literal('get_blocklist'), Type.Literal('set_blocklist'),
          Type.Literal('get_sample_status'), Type.Literal('generate_sample'),
          Type.Literal('get_sample_template'), Type.Literal('save_sample_template'),
          Type.Literal('list_sample_packs'), Type.Literal('lookup_sample_pack'),
        ]),
        query: Type.Optional(Type.String()),
        tag: Type.Optional(Type.String()),
        pack: Type.Optional(Type.Union([Type.Literal('v45'), Type.Literal('v5')])),
        favorite: Type.Optional(Type.Boolean()),
        regenerate: Type.Optional(Type.Boolean()),
        artists: Type.Optional(Type.Array(Type.String(), { maxItems: 5000 })),
        offset: Type.Optional(Type.Integer({ minimum: 0 })),
        limit: Type.Optional(Type.Integer({ minimum: 1, maximum: 50 })),
        field: Type.Optional(Type.Union([Type.Literal('template'), Type.Literal('sample')])),
        sampleId: Type.Optional(Type.String()),
        fieldOffset: Type.Optional(Type.Integer({ minimum: 0 })),
        fieldLimit: Type.Optional(Type.Integer({ minimum: 1, maximum: 12000 })),
        payload: Type.Optional(Type.Record(Type.String(), Type.Unknown())),
        reason: Type.Optional(Type.String()),
      }),
      execute: async (_id, args) => {
        const payload = args.payload && typeof args.payload === 'object' ? args.payload : {};
        switch (args.action) {
          case 'search': {
            const q = text(args.query || args.tag).trim();
            const limit = Math.floor(clamp(args.limit, 1, 50, 20));
            const rawTags = await agent.searchTags(q || 'artist:', limit * 2);
            const artists = (Array.isArray(rawTags) ? rawTags : []).filter(item => item.category === 1 || String(item.tag || '').startsWith('artist:')).slice(0, limit);
            let blocklist = [];
            try { const bl = await readProject('/api/style-roll/blocklist'); blocklist = Array.isArray(bl?.artists) ? bl.artists : []; } catch { /* 忽略 */ }
            const blockedSet = new Set(blocklist.map(v => String(v).toLowerCase()));
            const res = { query: q, count: artists.length, items: artists.map(item => ({ ...item, blocked: blockedSet.has(String(item.tag || '').toLowerCase()) })) };
            return { content: jsonText(res), details: res };
          }
          case 'get_favorites': {
            const res = await listArtistFavoritesBackend(readProject);
            return { content: jsonText(res), details: res };
          }
          case 'set_favorite': {
            const tag = text(args.tag || args.query).trim();
            if (!tag) throw new Error('设置画师收藏必须提供 tag');
            const res = await setArtistFavoriteBackend(readProject, tag, args.favorite !== false, changed);
            return { content: jsonText(res), details: res };
          }
          case 'get_blocklist':
            return { content: jsonText(await readProject('/api/style-roll/blocklist')) };
          case 'set_blocklist': {
            const prevRes = await readProject('/api/style-roll/blocklist').catch(() => ({ artists: [] }));
            const prevSet = new Set((prevRes?.artists || []).map(v => text(v).trim().toLowerCase()));
            const artists = Array.isArray(args.artists) ? args.artists.map(v => text(v).trim()).filter(Boolean) : Array.isArray(payload.artists) ? payload.artists : [];
            const res = await readProject('/api/style-roll/blocklist', { method: 'PUT', body: { artists } });
            // 宪法规则：屏蔽画师成功时单向取消其偏好收藏。
            for (const tag of artists) {
              if (!prevSet.has(tag.toLowerCase())) {
                await setArtistFavoriteBackend(readProject, tag, false, changed).catch(() => {});
              }
            }
            changed('style_roll');
            return { content: jsonText(res), details: res };
          }
          case 'get_sample_status':
            return { content: jsonText(await creativeRead.getArtistSampleStatus({ ...args, tag: text(args.tag || args.query).trim(), pack: args.pack || 'v45' })) };
          case 'generate_sample': {
            const tag = text(args.tag || args.query).trim().slice(0, 200);
            if (!tag) throw new Error('生成画师样张必须提供 tag');
            const sampleArgs = { tag, pack: args.pack === 'v5' ? 'v5' : 'v45', regenerate: args.regenerate === true };
            if (!isFullAccess()) {
              return pending('generate_artist_sample', tag, `为画师「${tag}」生成 ${sampleArgs.pack} 样张？`, [text(args.reason), '将在后端按已存模板调用当前 NovelAI Key 生成样张并自动归档。'].filter(Boolean).join('\n'), sampleArgs);
            }
            const res = await generateArtistSampleHeadless({ ...sampleArgs, project, readProject, changed, signal: project.signal });
            return { content: jsonText(res), details: res };
          }
          case 'get_sample_template':
            return { content: jsonText(await readProject('/api/artist-sample-data')) };
          case 'save_sample_template':
            return { content: jsonText(await readProject('/api/artist-sample-data', { method: 'POST', body: payload })) };
          case 'list_sample_packs':
            return { content: jsonText(await readGateway('/api/artist-samples/status')) };
          case 'lookup_sample_pack': {
            const tag = text(args.tag || args.query).trim();
            if (!tag) throw new Error('查询公共样张必须提供画师 tag');
            const params = new URLSearchParams({ tag });
            if (args.pack) params.set('pack', args.pack);
            return { content: jsonText(await readGateway(`/api/artist-samples/lookup?${params}`)) };
          }
          default:
            throw new Error('不支持的画师库操作');
        }
      },
    },
    {
      name: 'manage_content_roll',
      label: '无头一键内容 Roll 与提示词库关联',
      description: '完全在后端无头执行一键内容 Roll 抽词、锁槽与保存组合，以及管理提示词库封面模板、词条↔历史关联、标签集与原文/组合。',
      parameters: Type.Object({
        action: Type.Union([
          Type.Literal('get_state'), Type.Literal('draw'), Type.Literal('save_combination'),
          Type.Literal('get_cover_template'), Type.Literal('save_cover_template'),
          Type.Literal('list_links_summary'), Type.Literal('list_link_images'), Type.Literal('rebuild_links'),
          Type.Literal('list_tags'), Type.Literal('save_tags'),
          Type.Literal('create_original'), Type.Literal('create_combination'),
        ]),
        seed: Type.Optional(Type.String()),
        purposes: Type.Optional(Type.Array(Type.String(), { maxItems: 16 })),
        directoryIds: Type.Optional(Type.Array(Type.String(), { maxItems: 32 })),
        locks: Type.Optional(Type.Record(Type.String(), Type.String())),
        avoid: Type.Optional(Type.Record(Type.String(), Type.String())),
        itemId: Type.Optional(Type.String()),
        name: Type.Optional(Type.String()),
        tags: Type.Optional(Type.Array(Type.String(), { maxItems: 500 })),
        payload: Type.Optional(Type.Record(Type.String(), Type.Unknown())),
      }),
      execute: async (_id, args) => {
        const payload = args.payload && typeof args.payload === 'object' ? args.payload : {};
        if (['get_state', 'draw', 'save_combination'].includes(args.action)) {
          const res = await runHeadlessContentRoll({
            readProject,
            action: args.action === 'get_state' ? 'get_roll_state' : args.action,
            seed: args.seed || payload.seed,
            purposes: args.purposes || payload.purposes,
            directoryIds: args.directoryIds || payload.directoryIds,
            locks: args.locks || payload.locks,
            avoid: args.avoid || payload.avoid,
            saveName: args.name || payload.name,
            changed,
          });
          return { content: jsonText(res), details: res };
        }
        switch (args.action) {
          case 'get_cover_template':
            return { content: jsonText(await readProject('/api/prompt-library-cover-data')) };
          case 'save_cover_template':
            return { content: jsonText(await readProject('/api/prompt-library-cover-data', { method: 'POST', body: payload })) };
          case 'list_links_summary':
            return { content: jsonText(await readProject('/api/prompt-library-links/summary')) };
          case 'list_link_images': {
            const itemId = text(args.itemId).trim().slice(0, 200);
            if (!itemId) throw new Error('查询关联历史图必须提供 itemId');
            return { content: jsonText(await readProject(`/api/prompt-library-links/images?itemId=${encodeURIComponent(itemId)}`)) };
          }
          case 'rebuild_links':
            return { content: jsonText(await readProject('/api/prompt-library-links/rebuild', { method: 'POST', body: payload })) };
          case 'list_tags':
            return { content: jsonText(await readProject('/api/prompt-library-tags')) };
          case 'save_tags': {
            const tags = Array.isArray(args.tags) ? args.tags.map(v => text(v).trim()).filter(Boolean) : Array.isArray(payload.tags) ? payload.tags : [];
            return { content: jsonText(await readProject('/api/prompt-library-tags', { method: 'PUT', body: { tags } })) };
          }
          case 'create_original': {
            const name = text(args.name || payload.name).trim().slice(0, 160);
            if (!name) throw new Error('创建提示词原文必须提供 name');
            const body = {
              id: operationId(['create_prompt_original', name, payload]),
              type: 'preset', name,
              description: text(payload.description).slice(0, 1000),
              basePrompt: text(payload.prompt || payload.basePrompt),
              negativePrompt: text(payload.negativePrompt),
              tags: Array.isArray(args.tags) ? args.tags.slice(0, 20) : [],
              modules: [], variableValues: { subject: '' },
              params: { _collectedPrompt: 1, _promptLibraryOriginal: 1, ...(payload.params && typeof payload.params === 'object' ? payload.params : {}) },
            };
            const res = await readProject('/api/chains', { method: 'POST', body });
            changed('chains');
            return { content: jsonText({ ok: true, id: res.id || body.id, name }), details: res };
          }
          case 'create_combination': {
            const name = text(args.name || payload.name).trim().slice(0, 160);
            if (!name) throw new Error('创建提示词组合必须提供 name');
            const items = Array.isArray(payload.items) ? payload.items : [];
            const body = {
              id: operationId(['create_prompt_combination', name, payload]),
              type: 'preset', name,
              description: text(payload.description).slice(0, 1000),
              basePrompt: text(payload.prompt || payload.basePrompt),
              negativePrompt: text(payload.negativePrompt),
              tags: Array.isArray(args.tags) ? args.tags.slice(0, 20) : [],
              modules: [], variableValues: { subject: '' },
              params: { _rollContentSnapshot: { format: 'nai-roll-content', version: 2, items, ...(payload.snapshot && typeof payload.snapshot === 'object' ? payload.snapshot : {}) } },
            };
            const res = await readProject('/api/chains', { method: 'POST', body });
            changed('chains');
            return { content: jsonText({ ok: true, id: res.id || body.id, name }), details: res };
          }
          default:
            throw new Error('不支持的内容 Roll 操作');
        }
      },
    },
  ];
}
