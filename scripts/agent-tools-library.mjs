import { randomBytes } from 'node:crypto';
import { Type } from '@earendil-works/pi-ai';
import { PROMPT_LIBRARY_DIRECTORY_IDS_KEY, isPromptLibraryFragmentEntry } from '../services/promptLibraryTree.mjs';
import { PROMPT_PURPOSE_IDS, PROMPT_PURPOSES, readPromptPurposes } from '../services/promptPurposes.mjs';
import { diffAgentClientDraft, normalizeAgentLabDraft } from '../services/agentLabSync.mjs';
import { vibeBaseModel, vibeStrength } from '../services/vibeProtocol.mjs';
import { readPromptLibraryChain, readPromptLibraryDirectories, readPromptLibraryField, searchPromptLibrary } from './agent-prompt-library.mjs';
import { isProjectImagePath } from './agent-runtime.mjs';

const text = value => typeof value === 'string' ? value : value == null ? '' : String(value);
const clamp = (value, min, max, fallback) => {
  const num = Number(value);
  return Number.isFinite(num) ? Math.min(max, Math.max(min, num)) : fallback;
};
const listItems = value => Array.isArray(value) ? value : Array.isArray(value?.items) ? value.items : [];
const jsonText = value => [{ type: 'text', text: JSON.stringify(value) }];

const normalizeTagList = prompt => text(prompt)
  .toLowerCase()
  .split(/[,，\n]+/)
  .map(part => part.replace(/^[+-]?\d+(?:\.\d+)?::|::$/g, '').replace(/[{}[\]]/g, '').trim())
  .filter(Boolean);

// 漫画域只允许转发漫画命令，不能调用其他编辑器的写操作。
export const COMIC_READ_COMMANDS = [
  'get_comic_studio_state',
  'list_comic_templates',
  'list_comic_anchors',
  'list_comic_cast',
  'read_comic_page',
  'switch_comic_page',
  'inspect_comic_canvas',
];
const COMIC_CANVAS_COMMANDS = [
  'get_comic_studio_state',
  'list_comic_templates',
  'list_comic_anchors',
  'list_comic_cast',
  'read_comic_page',
  'switch_comic_page',
  'inspect_comic_canvas',
  'add_comic_page',
  'duplicate_comic_page',
  'reorder_comic_pages',
  'delete_comic_page',
  'update_comic_cast',
  'apply_comic_cast_references',
  'apply_comic_template',
  'apply_comic_storyboard',
  'edit_comic_panel',
  'add_comic_anchor',
  'update_comic_anchor',
  'apply_comic_layout',
  'style_comic_bubbles',
  'layout_comic_bubbles',
  'generate_comic_page',
];

const comicRandomSuffix = () => randomBytes(3).toString('hex');
const isComicObject = value => Boolean(value && typeof value === 'object' && !Array.isArray(value));

const COMIC_PAPER_LAYOUT_PRESETS = {
  'manga-portrait': { width: 832, height: 1216, readingDirection: 'rtl', marginX: 0.04, marginY: 0.04, gutterX: 14, gutterY: 14, borderWidth: 3, borderColor: '#111827' },
  'manga-spread': { width: 1216, height: 832, readingDirection: 'rtl', marginX: 0.035, marginY: 0.035, gutterX: 14, gutterY: 14, borderWidth: 3, borderColor: '#111827' },
  'webtoon-strip': { width: 832, height: 2048, readingDirection: 'ltr', marginX: 0.03, marginY: 0.03, gutterX: 12, gutterY: 22, borderWidth: 2, borderColor: '#111827' },
  'webtoon-vertical': { width: 832, height: 2048, readingDirection: 'ltr', marginX: 0.03, marginY: 0.03, gutterX: 12, gutterY: 22, borderWidth: 2, borderColor: '#111827' },
  'square-page': { width: 1024, height: 1024, readingDirection: 'ltr', marginX: 0.04, marginY: 0.04, gutterX: 14, gutterY: 14, borderWidth: 3, borderColor: '#111827' },
  'square-1024': { width: 1024, height: 1024, readingDirection: 'ltr', marginX: 0.04, marginY: 0.04, gutterX: 14, gutterY: 14, borderWidth: 3, borderColor: '#111827' },
};

const normalizeComicPageDialogueMode = value =>
  value === 'ai-bubble' || value === 'empty-bubble' || value === 'ai-text' ? 'ai-bubble' : 'clean-vector';

const createBlankComicPage = spec => {
  const safeSpec = isComicObject(spec) ? spec : {};
  const rawPresetId = typeof safeSpec.paperPresetId === 'string' && safeSpec.paperPresetId.trim()
    ? safeSpec.paperPresetId.trim()
    : 'manga-portrait';
  const preset = COMIC_PAPER_LAYOUT_PRESETS[rawPresetId] || COMIC_PAPER_LAYOUT_PRESETS['manga-portrait'];
  const numberOr = (value, min, max, fallback) => Number.isFinite(Number(value)) ? Math.min(max, Math.max(min, Number(value))) : fallback;
  const width = Math.round(numberOr(safeSpec.width, 256, 4096, preset.width));
  const height = Math.round(numberOr(safeSpec.height, 256, 4096, preset.height));
  const marginX = Math.round(numberOr(safeSpec.marginX, 0, 0.2, preset.marginX) * 10000) / 10000;
  const marginY = safeSpec.marginLinked === true ? marginX : Math.round(numberOr(safeSpec.marginY, 0, 0.2, preset.marginY) * 10000) / 10000;
  const gutterX = Math.round(numberOr(safeSpec.gutterX, 0, 64, preset.gutterX));
  const gutterY = safeSpec.gutterLinked === true ? gutterX : Math.round(numberOr(safeSpec.gutterY, 0, 64, preset.gutterY));
  const gutterPx = Math.round((gutterX + gutterY) / 2);
  const borderWidth = Math.round(numberOr(safeSpec.borderWidth, 0, 64, preset.borderWidth));
  const borderColor = typeof safeSpec.borderColor === 'string' && safeSpec.borderColor.trim() ? safeSpec.borderColor.trim() : preset.borderColor;
  const backgroundColor = typeof safeSpec.backgroundColor === 'string' && safeSpec.backgroundColor.trim() ? safeSpec.backgroundColor.trim() : '#ffffff';
  const readingDirection = safeSpec.readingDirection === 'rtl' || safeSpec.readingDirection === 'ltr' ? safeSpec.readingDirection : preset.readingDirection;
  const dialogueMode = normalizeComicPageDialogueMode(safeSpec.dialogueMode);
  const spanX = Math.max(0.1, 1 - marginX * 2);
  const spanY = Math.max(0.1, 1 - marginY * 2);
  const points = [
    { x: marginX, y: marginY },
    { x: marginX + spanX, y: marginY },
    { x: marginX + spanX, y: marginY + spanY },
    { x: marginX, y: marginY + spanY },
  ];
  const now = Date.now();
  const pageId = `page_${now}_${comicRandomSuffix()}`;
  return {
    version: 1,
    id: pageId,
    title: '第 1 页',
    paperPresetId: rawPresetId,
    width,
    height,
    backgroundColor,
    gutterPx,
    gutterX,
    gutterY,
    marginX,
    marginY,
    readingDirection,
    creationMode: 'manual',
    dialogueMode,
    ...(safeSpec.colorMode === 'color' || safeSpec.colorMode === 'monochrome' ? { colorMode: safeSpec.colorMode } : {}),
    v5Model: 'nai-diffusion-5-full',
    ...(typeof safeSpec.styleChainId === 'string' && safeSpec.styleChainId ? { styleChainId: safeSpec.styleChainId } : {}),
    globalBasePrompt: typeof safeSpec.globalBasePrompt === 'string' ? safeSpec.globalBasePrompt : '',
    globalNegativePrompt: typeof safeSpec.globalNegativePrompt === 'string' ? safeSpec.globalNegativePrompt : '',
    steps: 23,
    scale: 5,
    sampler: 'k_euler_ancestral',
    noiseSchedule: 'karras',
    cfgRescale: 0,
    variety: false,
    qualityPresetId: 'standard',
    ucPresetId: 'light',
    panels: [{
      id: `panel_${now}_${comicRandomSuffix()}`,
      name: '第 1 格',
      points,
      rotation: 0,
      zIndex: 1,
      borderColor,
      borderWidth,
      backgroundColor: '#ffffff',
      prompt: '',
      negativePrompt: '',
      anchors: [],
      useCoords: true,
    }],
    aiPage: {
      storyPrompt: '',
      targetPanelCount: 1,
      castCharacterIds: [],
      splitMode: 'auto',
      layoutHint: 'single full-page panel, crisp white gutters',
      guidePanels: [{
        id: `guide_${now}_${comicRandomSuffix()}`,
        label: '第 1 格',
        summary: '',
        x: marginX,
        y: marginY,
        width: spanX,
        height: spanY,
        points: points.map(point => ({ ...point })),
      }],
      anchors: [],
      showGuideOverlay: true,
      layoutLockMode: 'infill',
      autoTrimFrames: true,
      gutterStyle: backgroundColor.toLowerCase() === '#0f172a' ? 'black-flashback' : 'white',
      carveBubbleHoles: true,
      projectSketchLayer: false,
      projectSfxText: false,
      sceneAtmosphere: '',
      breakoutZones: [],
    },
    strokes: [],
    bubbles: [],
    texts: [],
    stickers: [],
    layers: {
      panels: { visible: true, locked: false, order: 0 },
      drawing: { visible: true, locked: false, order: 1 },
      bubbles: { visible: true, locked: false, order: 2 },
      stickers: { visible: true, locked: false, order: 3 },
    },
    snapEnabled: true,
    updatedAt: now,
  };
};

const pickDefined = (source, keys) => {
  const out = {};
  for (const key of keys) {
    if (source[key] !== undefined) out[key] = source[key];
  }
  return out;
};

const directoryScope = Type.Union(['chains', 'artists', 'characters', 'prompts', 'combinations', 'inspirations', 'character-reference', 'vibe'].map(v => Type.Literal(v)));

export const LIBRARY_READ_ACTIONS = {
  manage_library_catalog: new Set(['overview', 'search', 'get_chain', 'read_text', 'search_character_catalog', 'find_duplicates', 'export_naia', 'get_character_variants']),
  manage_prompt_library: new Set(['get_directories', 'search']),
  manage_inspirations: new Set(['get', 'list_boards', 'list_collection_tags']),
  manage_directories: new Set(['list', 'get_members']),
  manage_history: new Set(['list', 'get_detail', 'list_recycle_bin', 'get_recycle_bin_item', 'read_operation_result']),
  manage_reference_assets: new Set(['search_vibes', 'search_character_references', 'list_vibe_groups', 'get_vibe_references', 'get_character_reference_references', 'export_vibes', 'get_reference_modes']),
  manage_comic_studio: new Set(['list_books', 'get_book', 'list_fonts']),
};

/**
 * 资料库、提示词库、收藏、目录、历史与回收站、参考资产、漫画工坊域级工具（7 个）。
 */
export function createLibraryAgentTools(ctx) {
  const {
    agent,
    draft,
    contextData,
    emit,
    project,
    modelInfo,
    readProject,
    readGateway,
    pending,
    changed,
    runClientCommand,
    findHistory,
    compactChain,
    compactInspiration,
    readDirectories,
    validateDirectoryIds,
    directories,
    directoryChanged,
    requestHistoryMove,
    historyResultStore,
    historyBinIds,
    historyBinImagePath,
    historyBinRisk,
    withActionReason,
    operationId,
    sanitizeDraft,
    sanitizeParams,
    isLibraryKind,
    assetFromLocal,
    hasConsistentStructuredHistoryPrompt,
    withPromptTranslations,
    promptTranslationTexts,
    maxImageBytes = 10 * 1024 * 1024,
  } = ctx;

  return [
    {
      name: 'manage_library_catalog',
      label: '管理风格串与角色资料库',
      description: '读取项目概况、搜索风格串/角色/收藏/画师与本地角色目录、分段读取完整资料或长字段、创建/更新/批量删/查重/设封面/.naia 导出导入、编辑来源声明与角色变体覆写。',
      parameters: Type.Object({
        action: Type.Union([
          Type.Literal('overview'), Type.Literal('search'), Type.Literal('get_chain'), Type.Literal('read_text'),
          Type.Literal('search_character_catalog'), Type.Literal('create_chain'), Type.Literal('update_chain'),
          Type.Literal('bulk_delete_chains'), Type.Literal('find_duplicates'),
          Type.Literal('set_cover_from_local'), Type.Literal('set_cover_from_inspiration'),
          Type.Literal('export_naia'), Type.Literal('import_naia'), Type.Literal('update_style_bundle_sources'),
          Type.Literal('get_character_variants'), Type.Literal('upsert_character_override'),
        ]),
        id: Type.Optional(Type.String()),
        ids: Type.Optional(Type.Array(Type.String(), { maxItems: 200 })),
        query: Type.Optional(Type.String()),
        kind: Type.Optional(Type.String()),
        chainType: Type.Optional(Type.Union([Type.Literal('style'), Type.Literal('character')])),
        type: Type.Optional(Type.Union(['style', 'character', 'appearance', 'wardrobe', 'pose', 'expression', 'scene', 'camera'].map(v => Type.Literal(v)))),
        saveOpenChain: Type.Optional(Type.Boolean()),
        name: Type.Optional(Type.String()),
        description: Type.Optional(Type.String()),
        basePrompt: Type.Optional(Type.String()),
        subjectPrompt: Type.Optional(Type.String()),
        negativePrompt: Type.Optional(Type.String()),
        tags: Type.Optional(Type.Array(Type.String())),
        modules: Type.Optional(Type.Array(Type.Any())),
        params: Type.Optional(Type.Any()),
        variableValues: Type.Optional(Type.Any()),
        guestHidden: Type.Optional(Type.Boolean()),
        coverHistoryId: Type.Optional(Type.String()),
        path: Type.Optional(Type.String()),
        inspirationId: Type.Optional(Type.String()),
        boardId: Type.Optional(Type.String()),
        sourceType: Type.Optional(Type.String()),
        archived: Type.Optional(Type.Boolean()),
        withoutImage: Type.Optional(Type.Boolean()),
        field: Type.Optional(Type.String()),
        page: Type.Optional(Type.Number()),
        offset: Type.Optional(Type.Number()),
        limit: Type.Optional(Type.Number()),
        threshold: Type.Optional(Type.Number({ minimum: 0.3, maximum: 1 })),
        payload: Type.Optional(Type.Record(Type.String(), Type.Unknown())),
        reason: Type.Optional(Type.String()),
      }),
      execute: async (_id, args) => {
        const id = text(args.id).trim().slice(0, 200);
        const ids = Array.isArray(args.ids) ? [...new Set(args.ids.map(v => text(v).trim()).filter(Boolean))] : [];
        const payload = args.payload && typeof args.payload === 'object' ? args.payload : {};

        switch (args.action) {
          case 'overview':
            return { content: jsonText(await readProject('/api/agent/project-overview')) };
          case 'search_character_catalog': {
            const results = await agent.searchCharacterCatalog(text(args.query), args.limit);
            return { content: jsonText(results), details: results };
          }
          case 'get_chain': {
            if (!id) throw new Error('读取资料必须提供 id');
            const value = await readProject(`/api/chains/${encodeURIComponent(id)}`);
            const result = readPromptLibraryChain(compactChain(value.item || value), args);
            return { content: jsonText(result), details: result };
          }
          case 'read_text': {
            const base = { chain: 'chains', inspiration: 'inspirations', history: 'local-history' }[args.kind];
            if (!base || !['prompt', 'basePrompt', 'negativePrompt', 'description', 'notes'].includes(args.field)) throw new Error('read_text 需提供 kind(chain/inspiration/history) 与 field');
            const response = await readProject('/api/' + base + '/' + encodeURIComponent(id));
            const item = response.item || response;
            if (String(item?.id) !== id) throw new Error('项目资料不存在');
            const value = typeof item[args.field] === 'string' ? item[args.field] : typeof item.params?.[args.field] === 'string' ? item.params[args.field] : '';
            const offset = Math.floor(clamp(args.offset, 0, value.length, 0));
            return { content: jsonText({ id: item.id, field: args.field, offset, totalChars: value.length, text: value.slice(offset, offset + 3500), nextOffset: offset + 3500 < value.length ? offset + 3500 : null }) };
          }
          case 'search': {
            const limit = Math.floor(clamp(args.limit, 1, 5, 5)), page = Math.floor(clamp(args.page, 0, 100000, 0));
            const hasExtraFilter = Boolean(args.chainType || args.boardId || args.sourceType || typeof args.archived === 'boolean' || args.withoutImage === true);
            if (hasExtraFilter) {
              const q = text(args.query).trim().toLowerCase();
              const kind = ['chains', 'inspirations', 'artists'].includes(args.kind) ? args.kind : (args.chainType ? 'chains' : 'inspirations');
              const output = { page, limit, effectiveLimit: limit, hasMore: {}, nextPage: null };
              if (kind === 'chains') {
                const all = listItems(await readProject('/api/chains')).filter(item => {
                  if (args.chainType === 'character' && item.type !== 'character') return false;
                  if (args.chainType === 'style' && item.type && item.type !== 'style') return false;
                  if (q && !`${item.name || ''} ${item.description || ''} ${(item.tags || []).join(' ')} ${item.basePrompt || ''}`.toLowerCase().includes(q)) return false;
                  return true;
                });
                output.chains = all.slice(page * limit, (page + 1) * limit).map(item => ({ id: item.id, ...(item.type ? { type: item.type } : {}), name: text(item.name).slice(0, 160), ...(item.description ? { description: text(item.description).slice(0, 120) } : {}), ...(Array.isArray(item.tags) ? { tags: item.tags.slice(0, 4), tagCount: item.tags.length } : {}), updatedAt: item.updatedAt }));
                output.hasMore.chains = (page + 1) * limit < all.length;
                output.nextPage = output.hasMore.chains ? page + 1 : null;
                return { content: jsonText(output), details: output };
              }
              if (kind === 'inspirations') {
                const all = listItems(await readProject('/api/inspirations')).filter(item => {
                  if (typeof args.archived === 'boolean' && Boolean(item.archived) !== args.archived) return false;
                  if (args.boardId) {
                    const boards = item.boardIds ?? item.analysis?.collectionBoardIds ?? (item.boardId ? [item.boardId] : []);
                    if (!boards.includes(args.boardId)) return false;
                  }
                  if (args.sourceType && item.sourceType !== args.sourceType) return false;
                  if (args.withoutImage === true && (item.imageUrl || item.thumbnailUrl)) return false;
                  if (q && !`${item.title || item.name || ''} ${item.prompt || ''} ${(item.tags || []).join(' ')}`.toLowerCase().includes(q)) return false;
                  return true;
                });
                output.inspirations = all.slice(page * limit, (page + 1) * limit).map(item => ({ id: item.id, title: text(item.title || item.name).slice(0, 160), ...(Array.isArray(item.tags) ? { tags: item.tags.slice(0, 4), tagCount: item.tags.length } : {}), sourceType: item.sourceType, archived: Boolean(item.archived), updatedAt: item.updatedAt }));
                output.hasMore.inspirations = (page + 1) * limit < all.length;
                output.nextPage = output.hasMore.inspirations ? page + 1 : null;
                return { content: jsonText(output), details: output };
              }
            }
            const params = new URLSearchParams({ q: text(args.query).trim().slice(0, 300), kind: ['chains', 'inspirations', 'artists'].includes(args.kind) ? args.kind : 'all', limit: String(limit), page: String(page) });
            const raw = await readProject(`/api/agent/library?${params}`);
            const hasMore = Object.fromEntries(Object.entries(raw.hasMore || {}).filter(([k]) => ['chains', 'inspirations', 'artists'].includes(k)).map(([k, v]) => [k, v === true]));
            const output = { page, limit, effectiveLimit: limit, hasMore, nextPage: Object.values(hasMore).some(Boolean) ? page + 1 : null };
            for (const kind of ['chains', 'inspirations', 'artists']) if (Array.isArray(raw[kind])) output[kind] = raw[kind].map(item => ({
              id: item.id, ...(item.type ? { type: item.type } : {}),
              ...(item.name !== undefined ? { name: text(item.name).slice(0, 160) } : {}),
              ...(item.title !== undefined ? { title: text(item.title).slice(0, 160) } : {}),
              ...(item.description !== undefined ? { description: text(item.description).slice(0, 120) } : {}),
              ...(item.notes !== undefined ? { notes: text(item.notes).slice(0, 120) } : {}),
              ...(Array.isArray(item.tags) ? { tags: item.tags.slice(0, 4).map(t => text(t).slice(0, 60)), tagCount: item.tags.length } : {}),
              ...Object.fromEntries(['rating', 'isPinned', 'archived'].filter(key => Object.hasOwn(item, key)).map(key => [key, item[key]])),
              ...(item.updatedAt !== undefined ? { updatedAt: item.updatedAt } : {}),
            }));
            return { content: jsonText(output), details: output };
          }
          case 'create_chain': {
            if (!text(args.name).trim()) throw new Error('新建资料必须提供 name');
            const body = {
              id: operationId(['create_chain', args]),
              type: args.type || 'style',
              name: text(args.name).slice(0, 160),
              description: text(args.description).slice(0, 1000),
              basePrompt: text(args.basePrompt),
              negativePrompt: text(args.negativePrompt),
              tags: (args.tags || []).slice(0, 40).map(v => text(v).slice(0, 80)),
              modules: Array.isArray(args.modules) ? sanitizeDraft({ modules: args.modules, params: {} }).modules : [],
              params: args.params && typeof args.params === 'object' ? sanitizeParams(args.params) : undefined,
              variableValues: args.variableValues && typeof args.variableValues === 'object' ? structuredClone(args.variableValues) : {},
              guestHidden: args.guestHidden === true,
            };
            if (args.params && Object.hasOwn(args.params, PROMPT_LIBRARY_DIRECTORY_IDS_KEY)) body.params[PROMPT_LIBRARY_DIRECTORY_IDS_KEY] = await validateDirectoryIds(args.params[PROMPT_LIBRARY_DIRECTORY_IDS_KEY]);
            if (typeof args.subjectPrompt === 'string') body.variableValues = { ...body.variableValues, subject: text(args.subjectPrompt) };
            if (args.coverHistoryId) {
              if (!project?.requestBuffer) throw new Error('电脑历史图片服务不可用');
              const item = await findHistory(text(args.coverHistoryId).slice(0, 200));
              if (!item) throw new Error('找不到指定的生成历史');
              const image = await project.requestBuffer(`/api/local-history/${encodeURIComponent(item.id)}/image`, maxImageBytes);
              body.previewImage = `data:${['image/png', 'image/jpeg', 'image/webp'].includes(image.mimeType) ? image.mimeType : 'image/png'};base64,${image.buffer.toString('base64')}`;
            }
            const result = await readProject('/api/chains', { method: 'POST', body });
            changed('chains');
            return withPromptTranslations({ content: jsonText({ ok: true, id: result.id, name: body.name }), details: result }, body, [], `chain:${result.id || body.id}`);
          }
          case 'update_chain': {
            if (!id) throw new Error('更新风格串/角色必须提供 id');
            if (draft?.target?.chainId && id === draft.target.chainId && args.saveOpenChain !== true) {
              throw new Error('当前正在编辑此风格串，禁止修改后自动保存到数据库；请使用 update_prompts / set_characters / set_generation_params 仅修改草稿。仅在用户明确要求保存风格串时传 saveOpenChain: true');
            }
            const currentValue = await readProject(`/api/chains/${encodeURIComponent(id)}`);
            const current = currentValue.item || currentValue;
            if (!current?.id) throw new Error('找不到要更新的风格串或自定义角色');
            const body = {};
            for (const key of ['name', 'description', 'basePrompt', 'negativePrompt']) if (typeof args[key] === 'string') body[key] = text(args[key]);
            if (Array.isArray(args.tags)) body.tags = args.tags.slice(0, 40).map(v => text(v).slice(0, 80));
            if (typeof args.subjectPrompt === 'string' || args.variableValues && typeof args.variableValues === 'object') body.variableValues = { ...(current.variableValues || {}), ...(args.variableValues && typeof args.variableValues === 'object' ? args.variableValues : {}), ...(typeof args.subjectPrompt === 'string' ? { subject: text(args.subjectPrompt) } : {}) };
            if (typeof args.guestHidden === 'boolean') body.guestHidden = args.guestHidden;
            if (Array.isArray(args.modules)) body.modules = sanitizeDraft({ modules: args.modules, params: {} }).modules;
            if (args.params && typeof args.params === 'object') {
              const merged = { ...(current.params || {}), ...args.params };
              for (const key of ['vibes', 'characterReferences']) {
                if (args.params[key] && typeof args.params[key] === 'object' && current.params?.[key]) merged[key] = { ...current.params[key], ...args.params[key] };
              }
              body.params = sanitizeParams(merged);
              if (Object.hasOwn(args.params, PROMPT_LIBRARY_DIRECTORY_IDS_KEY)) body.params[PROMPT_LIBRARY_DIRECTORY_IDS_KEY] = await validateDirectoryIds(args.params[PROMPT_LIBRARY_DIRECTORY_IDS_KEY]);
            }
            if (args.coverHistoryId) {
              if (!project?.requestBuffer) throw new Error('电脑历史图片服务不可用');
              const item = await findHistory(text(args.coverHistoryId).slice(0, 200));
              if (!item) throw new Error('找不到指定的生成历史');
              const image = await project.requestBuffer(`/api/local-history/${encodeURIComponent(item.id)}/image`, maxImageBytes);
              body.previewImage = `data:${['image/png', 'image/jpeg', 'image/webp'].includes(image.mimeType) ? image.mimeType : 'image/png'};base64,${image.buffer.toString('base64')}`;
            }
            if (!Object.keys(body).length) throw new Error('没有要修改的字段');
            const saved = project.agentSessionId && agent.promptVersionChanged(current, { ...current, ...body }) ? await agent.savePromptVersion(project.agentSessionId, { draft: current, afterDraft: { ...current, ...body }, scope: 'chain', target: { id: current.id }, reason: 'update_chain', runId: agent.runs.get(project.agentSessionId)?.state.runId }) : null;
            await readProject(`/api/chains/${encodeURIComponent(id)}`, { method: 'PUT', body: { ...body, expectedUpdatedAt: current.updatedAt ?? null } });
            const actual = saved ? await agent.finishAppliedAssetVersion(project.agentSessionId, saved.id, current.id, readProject) : { item: { ...current, ...body }, record: {} };
            changed('chains');
            const result = { content: jsonText({ ok: true, id, updated: Object.keys(body), ...actual.record }), details: body };
            return actual.item ? withPromptTranslations(result, actual.item, promptTranslationTexts(current), `chain:${id}`) : result;
          }
          case 'bulk_delete_chains': {
            if (!ids.length) throw new Error('批量删除风格串必须提供 ids');
            return pending('bulk_delete_chains', '', `批量删除 ${ids.length} 条风格串/角色记录？`, [text(args.reason), `确认后将删除选定的 ${ids.length} 条记录，不可撤销。`].filter(Boolean).join('\n'), { ids });
          }
          case 'find_duplicates': {
            const threshold = clamp(args.threshold, 0.3, 1, 0.72);
            const all = listItems(await readProject('/api/chains')).filter(item => !item.type || item.type === 'style');
            const tokenized = all.map(item => ({ id: item.id, name: item.name, set: new Set(normalizeTagList(item.basePrompt)) })).filter(item => item.set.size >= 2);
            const pairs = [];
            for (let i = 0; i < tokenized.length && pairs.length < 40; i++) {
              for (let j = i + 1; j < tokenized.length && pairs.length < 40; j++) {
                const a = tokenized[i], b = tokenized[j];
                let inter = 0;
                for (const tag of a.set) if (b.set.has(tag)) inter++;
                const union = a.set.size + b.set.size - inter;
                const score = union ? inter / union : 0;
                if (score >= threshold) pairs.push({ score: Number(score.toFixed(3)), a: { id: a.id, name: a.name }, b: { id: b.id, name: b.name } });
              }
            }
            pairs.sort((x, y) => y.score - x.score);
            return { content: jsonText({ checked: tokenized.length, threshold, duplicatePairs: pairs }) };
          }
          case 'set_cover_from_local': {
            if (!id || !text(args.path).trim()) throw new Error('从本机图片设封面必须提供 chain id 与 path');
            const loaded = await agent.localImages.read({ sessionId: project?.agentSessionId, keyHash: project?.keyHash || '' }, text(args.path).trim());
            const mime = ['image/png', 'image/jpeg', 'image/webp'].includes(loaded.mimeType) ? loaded.mimeType : 'image/png';
            await readProject(`/api/chains/${encodeURIComponent(id)}`, { method: 'PUT', body: { previewImage: `data:${mime};base64,${loaded.buffer.toString('base64')}` } });
            changed('chains');
            return { content: jsonText({ ok: true, id, source: 'local' }) };
          }
          case 'set_cover_from_inspiration': {
            const inspId = text(args.inspirationId || payload.inspirationId).trim().slice(0, 200);
            if (!id || !inspId) throw new Error('从收藏设封面必须提供 chain id 与 inspirationId');
            if (!project?.requestBuffer) throw new Error('电脑图片服务不可用');
            const binary = await project.requestBuffer(`/api/inspirations/${encodeURIComponent(inspId)}/image`, maxImageBytes);
            const mime = ['image/png', 'image/jpeg', 'image/webp'].includes(binary.mimeType) ? binary.mimeType : 'image/png';
            await readProject(`/api/chains/${encodeURIComponent(id)}`, { method: 'PUT', body: { previewImage: `data:${mime};base64,${binary.buffer.toString('base64')}` } });
            changed('chains');
            return { content: jsonText({ ok: true, id, inspirationId: inspId }) };
          }
          case 'export_naia': {
            const targetIds = ids.length ? ids : (id ? [id] : []);
            if (!targetIds.length) throw new Error('导出 .naia 数据包必须提供 id 或 ids');
            const chains = [];
            for (const itemId of targetIds.slice(0, 30)) {
              const value = await readProject(`/api/chains/${encodeURIComponent(itemId)}`);
              const item = value?.item || value;
              if (item?.id) chains.push({ ...item, previewImage: undefined });
            }
            return { content: jsonText({ format: 'naia-v1', exportedAt: Date.now(), count: chains.length, items: chains }) };
          }
          case 'import_naia': {
            const incoming = Array.isArray(payload.items) ? payload.items : payload.item ? [payload.item] : [];
            if (!incoming.length) throw new Error('导入 .naia 必须提供 payload.items 数组');
            const created = [];
            for (const entry of incoming.slice(0, 30)) {
              if (!entry || typeof entry !== 'object' || !text(entry.name).trim()) continue;
              const body = {
                id: randomBytes(16).toString('hex'), type: entry.type || 'style',
                name: text(entry.name).slice(0, 160), description: text(entry.description).slice(0, 2000),
                basePrompt: text(entry.basePrompt), negativePrompt: text(entry.negativePrompt),
                tags: Array.isArray(entry.tags) ? entry.tags.slice(0, 40) : [],
                modules: Array.isArray(entry.modules) ? entry.modules : [],
                variableValues: entry.variableValues && typeof entry.variableValues === 'object' ? entry.variableValues : { subject: '' },
                params: entry.params && typeof entry.params === 'object' ? entry.params : {},
              };
              const saved = await readProject('/api/chains', { method: 'POST', body });
              created.push({ id: saved.id || body.id, name: body.name });
            }
            changed('chains');
            return { content: jsonText({ ok: true, importedCount: created.length, items: created }) };
          }
          case 'update_style_bundle_sources': {
            if (!id) throw new Error('编辑来源声明必须提供风格串 id');
            const cur = await readProject(`/api/chains/${encodeURIComponent(id)}`);
            const chain = cur?.item || cur;
            await readProject(`/api/chains/${encodeURIComponent(id)}`, { method: 'PUT', body: { params: { ...(chain?.params || {}), _styleBundleSources: payload.sources ?? [] } } });
            changed('chains');
            return { content: jsonText({ ok: true, id, updated: ['params._styleBundleSources'] }) };
          }
          case 'get_character_variants': {
            const q = text(args.query || args.id).trim().toLowerCase();
            const all = listItems(await readProject('/api/chains')).filter(item => item.type === 'character');
            const matched = all.filter(item => !q || String(item.name || '').toLowerCase().includes(q) || String(item.params?._characterCatalogTag || '').toLowerCase().includes(q));
            return { content: jsonText({ total: matched.length, items: matched.slice(0, 50).map(item => ({ id: item.id, name: item.name, basePrompt: text(item.basePrompt).slice(0, 300), catalogTag: item.params?._characterCatalogTag || null, variantGroup: item.params?._characterVariantGroup || null, tags: item.tags || [] })) }) };
          }
          case 'upsert_character_override': {
            const catalogTag = text(payload.catalogTag || args.query).trim();
            if (!catalogTag) throw new Error('设置内置角色个人覆写必须提供 payload.catalogTag');
            const all = listItems(await readProject('/api/chains')).filter(item => item.type === 'character');
            const existing = all.find(item => item.params?._characterCatalogTag === catalogTag);
            const body = {
              type: 'character', name: text(payload.name || catalogTag).slice(0, 160),
              description: text(payload.description).slice(0, 1000),
              basePrompt: text(payload.prompt || payload.basePrompt), negativePrompt: text(payload.negativePrompt),
              tags: [...new Set(['__character_catalog__', ...(Array.isArray(payload.tags) ? payload.tags : [])])],
              modules: [], variableValues: { subject: '' },
              params: { ...(existing?.params || {}), ...(payload.params && typeof payload.params === 'object' ? payload.params : {}), _characterCatalogTag: catalogTag },
            };
            const res = existing
              ? await readProject(`/api/chains/${encodeURIComponent(existing.id)}`, { method: 'PUT', body })
              : await readProject('/api/chains', { method: 'POST', body: { id: operationId(['char_override', catalogTag]), ...body } });
            changed('chains');
            return { content: jsonText({ ok: true, id: existing?.id || res.id, catalogTag, updated: Boolean(existing) }) };
          }
          default:
            throw new Error('不支持的资料库操作');
        }
      },
    },
    {
      name: 'manage_prompt_library',
      label: '管理提示词库目录与片段',
      description: '读取提示词目录树（get_directories）、检索片段/原文/组合（search，支持 7 类内容用途与 pure 过滤）、新建与更新提示词片段（create/update，支持 purposes/pure/polarity/references/directoryIds）。',
      parameters: Type.Object({
        action: Type.Union([Type.Literal('get_directories'), Type.Literal('search'), Type.Literal('create'), Type.Literal('update')]),
        id: Type.Optional(Type.String()),
        directoryId: Type.Optional(Type.String()),
        directoryIds: Type.Optional(Type.Array(Type.String(), { maxItems: 2000 })),
        field: Type.Optional(Type.String()),
        section: Type.Optional(Type.Union(['items', 'originals', 'saved', 'all'].map(v => Type.Literal(v)))),
        purposeMatch: Type.Optional(Type.Union([Type.Literal('any'), Type.Literal('all')])),
        pure: Type.Optional(Type.Boolean()),
        purposes: Type.Optional(Type.Array(Type.Union(PROMPT_PURPOSE_IDS.map(id => Type.Literal(id))))),
        polarity: Type.Optional(Type.Union([Type.Literal('positive'), Type.Literal('negative')])),
        references: Type.Optional(Type.Array(Type.Any(), { maxItems: 16 })),
        kind: Type.Optional(Type.Union(['appearance', 'wardrobe', 'pose', 'expression', 'scene', 'camera', 'general'].map(v => Type.Literal(v)))),
        query: Type.Optional(Type.String()),
        name: Type.Optional(Type.String()),
        prompt: Type.Optional(Type.String()),
        negativePrompt: Type.Optional(Type.String()),
        bilingual: Type.Optional(Type.String()),
        tags: Type.Optional(Type.Array(Type.String(), { maxItems: 12 })),
        description: Type.Optional(Type.String()),
        params: Type.Optional(Type.Any()),
        coverHistoryId: Type.Optional(Type.String()),
        page: Type.Optional(Type.Number()),
        offset: Type.Optional(Type.Number()),
        limit: Type.Optional(Type.Number()),
      }),
      execute: async (_id, args) => {
        if (args.action === 'get_directories') {
          const result = readPromptLibraryDirectories(await readDirectories(), PROMPT_PURPOSES, args);
          return { content: jsonText(result), details: result };
        }
        if (args.action === 'search') {
          const tree = await readDirectories();
          const all = listItems(await readProject('/api/chains'));
          const result = searchPromptLibrary(all, tree, { ...args, purposes: readPromptPurposes(args.purposes) });
          return { content: jsonText(result), details: result };
        }
        if (args.action === 'create') {
          const name = text(args.name).trim().slice(0, 160);
          if (!name) throw new Error('条目名称不能为空');
          const requestedDirectories = Object.hasOwn(args, 'directoryIds') ? args.directoryIds : args.params?.[PROMPT_LIBRARY_DIRECTORY_IDS_KEY];
          const directoryIds = requestedDirectories === undefined ? undefined : await validateDirectoryIds(requestedDirectories);
          if (args.kind !== undefined && !isLibraryKind(args.kind) && args.kind !== 'general') throw new Error('提示词库分类无效');
          const kind = args.kind || 'general';
          const purposes = readPromptPurposes(Object.hasOwn(args, 'purposes') ? args.purposes : args.params?._promptLibraryPurposes);
          if (args.pure === true && purposes.length !== 1) throw new Error('标记为 pure 的单用途片段必须且只能包含 1 个 purpose');
          const body = {
            id: operationId(['create_prompt_library_item', args]), type: kind === 'general' ? 'preset' : kind, name,
            description: text(args.description).slice(0, 1000), basePrompt: text(args.prompt), negativePrompt: text(args.negativePrompt),
            tags: Array.isArray(args.tags) ? args.tags.slice(0, 12).map(v => text(v).slice(0, 80)) : [],
            modules: [], variableValues: { subject: '' },
            params: {
              ...(args.params && typeof args.params === 'object' ? sanitizeParams(args.params) : {}),
              _promptLibraryPurposes: purposes,
              ...(typeof args.pure === 'boolean' ? { _promptLibraryPure: args.pure } : {}),
              ...(args.polarity === 'negative' ? { _promptLibraryPolarity: 'negative' } : {}),
              ...(kind === 'general' ? { _collectedPrompt: 1, _collectedCategory: 'general' } : {}),
              ...(directoryIds !== undefined || args.kind === undefined ? { [PROMPT_LIBRARY_DIRECTORY_IDS_KEY]: directoryIds || [] } : {}),
              _promptLibrary: { bilingual: text(args.bilingual), references: Array.isArray(args.references) ? args.references.slice(0, 16) : [] },
            },
          };
          if (args.coverHistoryId) {
            if (!project?.requestBuffer) throw new Error('电脑历史图片服务不可用');
            const item = await findHistory(text(args.coverHistoryId).slice(0, 200));
            if (!item) throw new Error('找不到指定的生成历史');
            const image = await project.requestBuffer(`/api/local-history/${encodeURIComponent(item.id)}/image`, maxImageBytes);
            body.previewImage = `data:${['image/png', 'image/jpeg', 'image/webp'].includes(image.mimeType) ? image.mimeType : 'image/png'};base64,${image.buffer.toString('base64')}`;
          }
          const result = await readProject('/api/chains', { method: 'POST', body });
          changed('chains');
          return withPromptTranslations({ content: jsonText({ ok: true, id: result.id || body.id, name }), details: result }, body, [], `chain:${result.id || body.id}`);
        }
        const id = text(args.id).slice(0, 200);
        if (!id) throw new Error('更新提示词库条目必须提供 id');
        const currentValue = await readProject(`/api/chains/${encodeURIComponent(id)}`);
        const current = currentValue.item || currentValue;
        if (!current?.id) throw new Error('找不到要更新的提示词库条目');
        if (!isPromptLibraryFragmentEntry(current)) throw new Error('这条记录不是提示词库条目');
        const body = {};
        for (const key of ['name', 'description', 'negativePrompt']) if (typeof args[key] === 'string') body[key] = text(args[key]);
        if (typeof args.prompt === 'string') body.basePrompt = text(args.prompt);
        if (Array.isArray(args.tags)) body.tags = args.tags.slice(0, 12).map(v => text(v).slice(0, 80));
        const params = { ...(current.params && typeof current.params === 'object' ? current.params : {}) };
        if (args.params && typeof args.params === 'object') Object.assign(params, sanitizeParams(args.params));
        const requestedDirectories = Object.hasOwn(args, 'directoryIds') ? args.directoryIds : args.params?.[PROMPT_LIBRARY_DIRECTORY_IDS_KEY];
        if (requestedDirectories !== undefined) params[PROMPT_LIBRARY_DIRECTORY_IDS_KEY] = await validateDirectoryIds(requestedDirectories);
        if (args.purposes !== undefined || args.params?._promptLibraryPurposes !== undefined) params._promptLibraryPurposes = readPromptPurposes(Object.hasOwn(args, 'purposes') ? args.purposes : args.params._promptLibraryPurposes);
        if (typeof args.pure === 'boolean') {
          const effectivePurposes = Array.isArray(params._promptLibraryPurposes) ? params._promptLibraryPurposes : [];
          if (args.pure && effectivePurposes.length !== 1) throw new Error('标记为 pure 的单用途片段必须且只能包含 1 个 purpose');
          params._promptLibraryPure = args.pure;
        }
        if (args.polarity === 'negative') params._promptLibraryPolarity = 'negative';
        else if (args.polarity === 'positive') delete params._promptLibraryPolarity;
        const previousMeta = current.params?._promptLibrary && typeof current.params._promptLibrary === 'object' ? current.params._promptLibrary : {};
        const meta = { ...previousMeta, ...(params._promptLibrary && typeof params._promptLibrary === 'object' ? params._promptLibrary : {}) };
        if (!Array.isArray(meta.references)) meta.references = [];
        if (Array.isArray(args.references)) meta.references = args.references.slice(0, 16);
        if (typeof args.bilingual === 'string') meta.bilingual = text(args.bilingual);
        params._promptLibrary = meta;
        if (Object.keys(params).length) body.params = params;
        if (args.coverHistoryId) {
          if (!project?.requestBuffer) throw new Error('电脑历史图片服务不可用');
          const item = await findHistory(text(args.coverHistoryId).slice(0, 200));
          if (!item) throw new Error('找不到指定的生成历史');
          const image = await project.requestBuffer(`/api/local-history/${encodeURIComponent(item.id)}/image`, maxImageBytes);
          body.previewImage = `data:${['image/png', 'image/jpeg', 'image/webp'].includes(image.mimeType) ? image.mimeType : 'image/png'};base64,${image.buffer.toString('base64')}`;
        }
        if (!Object.keys(body).length) throw new Error('没有要修改的字段');
        const saved = project.agentSessionId && agent.promptVersionChanged(current, { ...current, ...body }) ? await agent.savePromptVersion(project.agentSessionId, { draft: current, afterDraft: { ...current, ...body }, scope: 'chain', target: { id }, reason: 'update_prompt_library_item', runId: agent.runs.get(project.agentSessionId)?.state.runId }) : null;
        await readProject(`/api/chains/${encodeURIComponent(id)}`, { method: 'PUT', body: { ...body, expectedUpdatedAt: current.updatedAt ?? null } });
        const actual = saved ? await agent.finishAppliedAssetVersion(project.agentSessionId, saved.id, id, readProject) : { item: { ...current, ...body }, record: {} };
        changed('chains');
        const result = { content: jsonText({ ok: true, id, updated: Object.keys(body), ...actual.record }), details: { id, updated: Object.keys(body) } };
        return actual.item ? withPromptTranslations(result, actual.item, promptTranslationTexts(current), `chain:${id}`) : result;
      },
    },
    {
      name: 'manage_inspirations',
      label: '管理精选收藏与收藏夹',
      description: '读取/新建/更新/批量改删收藏、记录使用次数、读写收藏库标签集，以及读取/新建/更新/排序/删除收藏夹。归属增减优先用 addBoardIds/removeBoardIds。',
      parameters: Type.Object({
        action: Type.Union([
          Type.Literal('get'), Type.Literal('create'), Type.Literal('update'),
          Type.Literal('bulk_update'), Type.Literal('bulk_delete'), Type.Literal('record_use'),
          Type.Literal('list_collection_tags'), Type.Literal('save_collection_tags'),
          Type.Literal('list_boards'), Type.Literal('create_board'), Type.Literal('update_board'),
          Type.Literal('reorder_boards'), Type.Literal('delete_board'),
        ]),
        id: Type.Optional(Type.String()),
        ids: Type.Optional(Type.Array(Type.String(), { maxItems: 200 })),
        title: Type.Optional(Type.String()),
        name: Type.Optional(Type.String()),
        prompt: Type.Optional(Type.String()),
        negativePrompt: Type.Optional(Type.String()),
        historyId: Type.Optional(Type.String()),
        localImagePath: Type.Optional(Type.String()),
        sourceType: Type.Optional(Type.String()),
        sourceId: Type.Optional(Type.String()),
        sourceUrl: Type.Optional(Type.String()),
        params: Type.Optional(Type.Any()),
        boardId: Type.Optional(Type.String()),
        boardIds: Type.Optional(Type.Array(Type.String())),
        addBoardIds: Type.Optional(Type.Array(Type.String())),
        removeBoardIds: Type.Optional(Type.Array(Type.String())),
        parentId: Type.Optional(Type.Union([Type.String(), Type.Null()])),
        color: Type.Optional(Type.String()),
        sortOrder: Type.Optional(Type.Number()),
        notes: Type.Optional(Type.String()),
        tags: Type.Optional(Type.Array(Type.String(), { maxItems: 500 })),
        rating: Type.Optional(Type.Number()),
        isPinned: Type.Optional(Type.Boolean()),
        archived: Type.Optional(Type.Boolean()),
        offset: Type.Optional(Type.Integer({ minimum: 0 })),
        limit: Type.Optional(Type.Integer({ minimum: 1, maximum: 30 })),
        payload: Type.Optional(Type.Record(Type.String(), Type.Unknown())),
        reason: Type.Optional(Type.String()),
      }),
      execute: async (_id, args) => {
        const id = text(args.id).trim().slice(0, 200);
        const ids = Array.isArray(args.ids) ? [...new Set(args.ids.map(v => text(v).trim()).filter(Boolean))] : [];
        const payload = args.payload && typeof args.payload === 'object' ? args.payload : {};
        switch (args.action) {
          case 'get': {
            if (!id) throw new Error('读取收藏必须提供 id');
            const value = await readProject(`/api/inspirations/${encodeURIComponent(id)}`);
            return { content: jsonText(compactInspiration(value.item || value)) };
          }
          case 'create': {
            const now = Date.now();
            let item = null, imageUrl;
            if (args.historyId) {
              item = await findHistory(args.historyId);
              if (!item) throw new Error('找不到用于收藏封面的历史图片');
            } else if (args.localImagePath) {
              const loaded = await agent.localImages.read({ sessionId: project?.agentSessionId, keyHash: project?.keyHash || '' }, text(args.localImagePath).trim());
              const mime = ['image/png', 'image/jpeg', 'image/webp'].includes(loaded.mimeType) ? loaded.mimeType : 'image/png';
              imageUrl = `data:${mime};base64,${loaded.buffer.toString('base64')}`;
            }
            const body = {
              id: operationId(['create_inspiration', args]),
              title: text(args.title || args.name || '新建收藏').slice(0, 160),
              prompt: typeof args.prompt === 'string' ? text(args.prompt) : text(item?.prompt),
              negativePrompt: typeof args.negativePrompt === 'string' ? text(args.negativePrompt) : text(item?.negativePrompt),
              params: args.params && typeof args.params === 'object' ? args.params : item?.params,
              boardId: text(args.boardId).slice(0, 200) || undefined,
              tags: Array.isArray(args.tags) ? args.tags.slice(0, 80).map(v => text(v).slice(0, 80)) : [item ? '生成历史' : (args.localImagePath ? '本机导入' : '手工收藏')],
              sourceType: item ? 'history' : text(args.sourceType || (args.localImagePath ? 'local' : 'manual')).slice(0, 40),
              sourceId: item ? String(item.id) : (text(args.sourceId).slice(0, 200) || undefined),
              ...(args.sourceUrl ? { sourceUrl: text(args.sourceUrl).slice(0, 500) } : {}),
              ...(imageUrl ? { imageUrl } : {}),
              createdAt: now, updatedAt: now,
            };
            for (const key of ['boardIds', 'addBoardIds', 'removeBoardIds']) if (Array.isArray(args[key])) body[key] = args[key];
            const result = await readProject('/api/inspirations', { method: 'POST', body });
            changed('inspirations');
            return { content: jsonText({ ok: true, id: result.id || body.id, title: body.title }), details: result };
          }
          case 'update': {
            if (!id) throw new Error('更新收藏必须提供 id');
            const body = {};
            for (const key of ['title', 'prompt', 'negativePrompt', 'boardId', 'notes']) if (typeof args[key] === 'string') body[key] = text(args[key]);
            if (Array.isArray(args.tags)) body.tags = args.tags.slice(0, 80).map(v => text(v).slice(0, 80));
            if (typeof args.rating === 'number') body.rating = Math.floor(clamp(args.rating, 0, 5, 0));
            for (const key of ['boardIds', 'addBoardIds', 'removeBoardIds']) if (Array.isArray(args[key])) body[key] = args[key];
            if (typeof args.isPinned === 'boolean') body.isPinned = args.isPinned;
            if (typeof args.archived === 'boolean') body.archived = args.archived;
            await readProject(`/api/inspirations/${encodeURIComponent(id)}`, { method: 'PUT', body });
            changed('inspirations');
            return { content: jsonText({ ok: true, id, updated: Object.keys(body) }) };
          }
          case 'bulk_update': {
            if (!ids.length) throw new Error('批量更新收藏必须提供 ids');
            const res = await readProject('/api/inspirations/bulk-update', { method: 'POST', body: { ids, ...payload } });
            changed('inspirations');
            return { content: jsonText(res), details: res };
          }
          case 'bulk_delete': {
            if (!ids.length) throw new Error('批量删除收藏必须提供 ids');
            return pending('bulk_delete_inspirations', '', `批量删除 ${ids.length} 条精选收藏？`, [text(args.reason), `确认后将永久删除选定的 ${ids.length} 条收藏记录。`].filter(Boolean).join('\n'), { ids });
          }
          case 'record_use': {
            if (!id) throw new Error('记录收藏使用必须提供 id');
            const res = await readProject(`/api/inspirations/${encodeURIComponent(id)}/use`, { method: 'POST', body: {} });
            changed('inspirations');
            return { content: jsonText(res), details: res };
          }
          case 'list_collection_tags':
            return { content: jsonText(await readProject('/api/collection-tags')) };
          case 'save_collection_tags': {
            const tags = Array.isArray(args.tags) ? args.tags.map(v => text(v).trim()).filter(Boolean) : Array.isArray(payload.tags) ? payload.tags : [];
            return { content: jsonText(await readProject('/api/collection-tags', { method: 'PUT', body: { tags } })) };
          }
          case 'list_boards':
            return { content: jsonText(await directories.list({ scope: 'inspirations', offset: args.offset, limit: args.limit })) };
          case 'create_board': {
            const name = text(args.name || args.title).trim().slice(0, 80);
            if (!name) throw new Error('收藏夹名称不能为空');
            const body = { id: operationId(['create_inspiration_board', args]), name, ...(typeof args.color === 'string' && /^#[0-9a-f]{6}$/i.test(args.color) ? { color: args.color } : {}), ...(args.parentId !== undefined ? { parentId: args.parentId === null ? null : text(args.parentId).trim().slice(0, 120) || null } : {}) };
            const res = await readProject('/api/inspiration-boards', { method: 'POST', body });
            changed('inspiration_boards');
            return { content: jsonText({ ok: true, id: res.id || body.id, name }), details: res };
          }
          case 'update_board': {
            if (!id) throw new Error('更新收藏夹必须提供 id');
            const body = {};
            if (typeof args.name === 'string') body.name = text(args.name).trim().slice(0, 80);
            if (typeof args.color === 'string' && /^#[0-9a-f]{6}$/i.test(args.color)) body.color = args.color;
            if (typeof args.sortOrder === 'number') body.sortOrder = Math.floor(args.sortOrder);
            if (args.parentId !== undefined) body.parentId = args.parentId === null ? null : text(args.parentId).trim().slice(0, 120) || null;
            if (!Object.keys(body).length) throw new Error('没有要修改的收藏夹字段');
            const res = await readProject(`/api/inspiration-boards/${encodeURIComponent(id)}`, { method: 'PUT', body });
            changed('inspiration_boards');
            return { content: jsonText({ ok: true, id, updated: Object.keys(body) }), details: res };
          }
          case 'reorder_boards': {
            const current = (await readProject('/api/inspiration-boards')).items || [];
            const wanted = (Array.isArray(args.ids) ? args.ids : (Array.isArray(args.boardIds) ? args.boardIds : [])).map(value => text(value).slice(0, 200));
            if (!wanted.length || wanted.length !== current.length || new Set(wanted).size !== wanted.length || current.some(item => !wanted.includes(String(item.id)))) {
              throw new Error('排序必须包含当前全部收藏夹且不能重复');
            }
            for (let index = 0; index < wanted.length; index++) {
              await readProject(`/api/inspiration-boards/${encodeURIComponent(wanted[index])}`, { method: 'PUT', body: { sortOrder: index } });
            }
            changed('inspirations');
            changed('inspiration_boards');
            return { content: jsonText({ ok: true, ids: wanted }), details: { ids: wanted } };
          }
          case 'delete_board': {
            if (!id) throw new Error('删除收藏夹必须提供 id');
            const page = await directories.list({ scope: 'inspirations', directoryId: id });
            const board = page.items?.[0];
            if (!board) throw new Error('找不到要删除的收藏夹');
            const result = await pending('delete_inspiration_board', id, `删除收藏夹「${board.name || id}」？`, [text(args.reason), '仅解除图片与本收藏夹的归属，保留其他收藏夹归属，直接子收藏夹提升一级，不删除图片本身。'].filter(Boolean).join('\n'), { id });
            if (result.details?.result?.ok !== false) changed('inspiration_boards');
            return result;
          }
          default:
            throw new Error('不支持的收藏库操作');
        }
      },
    },
    {
      name: 'manage_directories',
      label: '管理 8 类资料目录树与归属',
      description: '直接管理 chains/artists/characters/prompts/combinations/inspirations/character-reference/vibe 的目录树（list/get_members/create/update/set_memberships/delete）。',
      parameters: Type.Object({
        action: Type.Union([Type.Literal('list'), Type.Literal('get_members'), Type.Literal('create'), Type.Literal('update'), Type.Literal('set_memberships'), Type.Literal('delete')]),
        scope: directoryScope,
        id: Type.Optional(Type.String()),
        directoryId: Type.Optional(Type.String()),
        name: Type.Optional(Type.String()),
        parentId: Type.Optional(Type.Union([Type.String(), Type.Null()])),
        target: Type.Optional(Type.Union([Type.Literal('global'), Type.Literal('character')])),
        includeDescendants: Type.Optional(Type.Boolean()),
        unassigned: Type.Optional(Type.Boolean()),
        memberIds: Type.Optional(Type.Array(Type.String(), { minItems: 1, maxItems: 30 })),
        addDirectoryIds: Type.Optional(Type.Array(Type.String(), { maxItems: 30 })),
        removeDirectoryIds: Type.Optional(Type.Array(Type.String(), { maxItems: 30 })),
        offset: Type.Optional(Type.Integer({ minimum: 0 })),
        limit: Type.Optional(Type.Integer({ minimum: 1, maximum: 30 })),
        field: Type.Optional(Type.Union([Type.Literal('path'), Type.Literal('name'), Type.Literal('result')])),
        resultId: Type.Optional(Type.String()),
        reason: Type.Optional(Type.String()),
      }),
      execute: async (_id, args) => {
        switch (args.action) {
          case 'list':
            return { content: jsonText(await directories.list(args)) };
          case 'get_members':
            return { content: jsonText(await directories.members(args)) };
          case 'create': {
            const res = await directories.create(args);
            directoryChanged(args.scope, res);
            return { content: jsonText(res), details: res };
          }
          case 'update': {
            const res = await directories.update(args);
            directoryChanged(args.scope, res);
            return { content: jsonText(res), details: res };
          }
          case 'set_memberships': {
            const res = await directories.setMemberships(args);
            directoryChanged(args.scope, res);
            if (res.ok !== false && (res.completedIds?.length || res.ok)) {
              const memberResource = { chains: 'chains', prompts: 'chains', inspirations: 'inspirations' }[args.scope];
              if (memberResource) changed(memberResource);
            }
            return { content: jsonText(res), details: res };
          }
          case 'delete': {
            const targetId = text(args.id || args.directoryId).trim();
            if (!targetId) throw new Error('删除目录必须提供 id');
            const page = await directories.list({ scope: args.scope, directoryId: targetId });
            if (!page.items.length) throw new Error('找不到要删除的目录，请重新读取目录树');
            const result = await pending('delete_directory', targetId, `删除目录「${page.items[0].name || targetId}」？`, [text(args.reason), '仅解除本目录关系并提升直接子目录，保留作品和其他归属。'].filter(Boolean).join('\n'), { scope: args.scope, id: targetId });
            directoryChanged(args.scope, result.details?.result || {});
            return result;
          }
          default:
            throw new Error('不支持的目录操作');
        }
      },
    },
    {
      name: 'manage_history',
      label: '管理生成历史与历史回收站',
      description: '读取/筛选生成历史（list）、读详情（get_detail）、复用历史配置进草稿（reuse）、标星/绑来源（set_favorite/link_source/unlink_source）、移入回收站（move_to_bin/clear_to_bin/cleanup_to_bin）、查看回收站（list_recycle_bin/get_recycle_bin_item/read_operation_result）、恢复（restore）及永久删除/清空回收站（purge/purge_all）。',
      parameters: Type.Object({
        action: Type.Union([
          Type.Literal('list'), Type.Literal('get_detail'), Type.Literal('reuse'),
          Type.Literal('set_favorite'), Type.Literal('link_source'), Type.Literal('unlink_source'),
          Type.Literal('move_to_bin'), Type.Literal('clear_to_bin'), Type.Literal('cleanup_to_bin'),
          Type.Literal('list_recycle_bin'), Type.Literal('get_recycle_bin_item'), Type.Literal('read_operation_result'),
          Type.Literal('restore'), Type.Literal('purge'), Type.Literal('purge_all'),
        ]),
        id: Type.Optional(Type.String()),
        ids: Type.Optional(Type.Array(Type.String(), { maxItems: 500 })),
        historyId: Type.Optional(Type.String()),
        resultId: Type.Optional(Type.String()),
        query: Type.Optional(Type.String()),
        sourceChainId: Type.Optional(Type.String()),
        sourceChainName: Type.Optional(Type.String()),
        sourceChainType: Type.Optional(Type.String()),
        favorite: Type.Optional(Type.Boolean()),
        favoritesOnly: Type.Optional(Type.Boolean()),
        from: Type.Optional(Type.Number({ description: '起始生成时间（毫秒时间戳）' })),
        to: Type.Optional(Type.Number({ description: '结束生成时间（毫秒时间戳）' })),
        model: Type.Optional(Type.String()),
        operation: Type.Optional(Type.Union([Type.Literal('text-to-image'), Type.Literal('image-to-image'), Type.Literal('inpaint'), Type.Literal('outpaint')])),
        sort: Type.Optional(Type.Union([Type.Literal('newest'), Type.Literal('oldest'), Type.Literal('favorite')])),
        days: Type.Optional(Type.Number({ minimum: 1, maximum: 36500 })),
        keepCount: Type.Optional(Type.Number({ minimum: 1, maximum: Number.MAX_SAFE_INTEGER })),
        page: Type.Optional(Type.Integer({ minimum: 0 })),
        pageSize: Type.Optional(Type.Integer({ minimum: 1, maximum: 50 })),
        limit: Type.Optional(Type.Number()),
        field: Type.Optional(Type.String()),
        offset: Type.Optional(Type.Integer({ minimum: 0 })),
        reason: Type.Optional(Type.String()),
      }),
      execute: async (_id, args) => {
        const id = text(args.id || args.historyId).trim().slice(0, 200);
        switch (args.action) {
          case 'list': {
            const limit = Math.floor(clamp(args.limit ?? args.pageSize, 1, 50, 10));
            const page = Math.floor(clamp(args.page, 0, 100000, 0));
            const hasBrowseFilter = Boolean(args.query || args.favoritesOnly !== undefined || Number.isFinite(args.from) || Number.isFinite(args.to) || args.model || args.operation || (args.sort && args.sort !== 'newest'));
            const mapItem = item => ({
              id: item.id, imageUrl: isProjectImagePath(item.imageUrl) ? item.imageUrl : undefined,
              promptSummary: text(item.prompt).slice(0, 240), negativeSummary: text(item.negativePrompt).slice(0, 120),
              params: { model: item.params?.model, width: item.params?.width, height: item.params?.height, seed: item.params?.seed },
              operation: item.params?._local_edit?.operation || 'text-to-image',
              isFavorite: Boolean(item.isFavorite),
              sourceChainId: item.sourceChainId, sourceChainName: item.sourceChainName, sourceChainType: item.sourceChainType, createdAt: item.createdAt,
            });
            if (hasBrowseFilter) {
              const params = new URLSearchParams();
              if (text(args.query).trim()) params.set('search', text(args.query).trim().slice(0, 300));
              if (args.favoritesOnly === true) params.set('favorite', '1');
              else if (args.favoritesOnly === false) params.set('favorite', '0');
              if (Number.isFinite(args.from)) params.set('from', String(Math.floor(args.from)));
              if (Number.isFinite(args.to)) params.set('to', String(Math.floor(args.to)));
              if (args.model) params.set('model', text(args.model).slice(0, 160));
              if (args.operation) params.set('operation', args.operation);
              if (args.sourceChainId) params.set('source', text(args.sourceChainId).slice(0, 200));
              if (args.sort) params.set('sort', args.sort);
              const browse = await readProject(`/api/local-history/browse?${params}`);
              const allIds = Array.isArray(browse?.ids) ? browse.ids : [];
              const pageIds = allIds.slice(page * limit, (page + 1) * limit);
              const pageData = pageIds.length ? await readProject('/api/local-history/browse-page', { method: 'POST', body: { ids: pageIds } }) : { items: [] };
              return { content: jsonText({ page, limit, total: allIds.length, nextPage: (page + 1) * limit < allIds.length ? page + 1 : null, items: listItems(pageData).map(mapItem) }) };
            }
            const query = args.sourceChainId ? `sourceChainId=${encodeURIComponent(text(args.sourceChainId).slice(0, 200))}&limit=${limit}` : `page=${page}&pageSize=${limit}`;
            return { content: jsonText(listItems(await readProject(`/api/local-history?${query}`)).map(mapItem)) };
          }
          case 'get_detail': {
            if (!id) throw new Error('读取历史详情必须提供 id');
            const item = await findHistory(id);
            if (!item) throw new Error('找不到指定的活动历史条目');
            return { content: jsonText(readPromptLibraryChain(item, args)) };
          }
          case 'reuse': {
            const beforeTarget = JSON.stringify(draft.target);
            const item = id ? await findHistory(id) : listItems(await readProject('/api/local-history?page=0&pageSize=1'))[0];
            if (!item?.id || !item.params || typeof item.params.model !== 'string') throw new Error('没有可复用的完整历史配置，请重新读取生成历史');
            if (/^nai-diffusion-[123](?:-|$)/.test(item.params.model)) throw new Error('历史模型已退役，请先明确选择现役模型');
            const structured = hasConsistentStructuredHistoryPrompt(item);
            const next = sanitizeDraft({
              ...draft,
              basePrompt: structured ? text(item.basePrompt) : text(item.prompt),
              subjectPrompt: structured ? text(item.subjectPrompt) : '',
              negativePrompt: text(item.negativePrompt ?? item.params.negativePrompt),
              modules: structured ? item.modules || [] : [],
              params: structuredClone(item.params),
            });
            if (JSON.stringify(draft.target) !== beforeTarget) throw new Error('读取历史时创作目标已变化，请核对后重新复用');
            Object.assign(next, normalizeAgentLabDraft(next));
            const adjustments = diffAgentClientDraft({ ...next, params: item.params }, next).filter(change => change.path[0] === 'params').map(change => change.path.join('.'));
            Object.assign(draft, next);
            contextData.clientSettings.pageOverrides = [];
            contextData.clientSettings.historicalReference = { id: String(item.id), model: item.params.model, createdAt: item.createdAt, reused: true };
            emit({ type: 'action', action: { kind: 'reuse_history', patch: { historyId: String(item.id) } }, draft: structuredClone(draft) });
            return { content: jsonText({ ok: true, applied: true, historyId: String(item.id), model: draft.params.model, characterCount: draft.params.characters?.length || 0, adjustments }) };
          }
          case 'set_favorite': {
            const targetIds = Array.isArray(args.ids) && args.ids.length ? args.ids.map(v => text(v).trim()).filter(Boolean) : (id ? [id] : []);
            if (!targetIds.length) throw new Error('标星操作必须提供 id 或 ids');
            const res = await readProject('/api/local-history/favorites', { method: 'POST', body: { ids: targetIds, favorite: args.favorite !== false } });
            changed('history');
            return { content: jsonText(res), details: res };
          }
          case 'link_source': {
            const targetIds = Array.isArray(args.ids) && args.ids.length ? args.ids.map(v => text(v).trim()).filter(Boolean) : (id ? [id] : []);
            const sourceChainId = text(args.sourceChainId).trim().slice(0, 200);
            if (!targetIds.length || !sourceChainId) throw new Error('绑定历史来源必须提供历史 id/ids 和 sourceChainId');
            const res = await readProject('/api/local-history/link-source', { method: 'POST', body: { ids: targetIds, sourceChainId, ...(args.sourceChainName ? { sourceChainName: text(args.sourceChainName).slice(0, 160) } : {}), ...(args.sourceChainType ? { sourceChainType: text(args.sourceChainType).slice(0, 40) } : {}) } });
            changed('history');
            return { content: jsonText(res), details: res };
          }
          case 'unlink_source': {
            const targetIds = Array.isArray(args.ids) && args.ids.length ? args.ids.map(v => text(v).trim()).filter(Boolean) : (id ? [id] : []);
            if (!targetIds.length) throw new Error('解绑历史来源必须提供 id 或 ids');
            const res = await readProject('/api/local-history/unlink-source', { method: 'POST', body: { ids: targetIds } });
            changed('history');
            return { content: jsonText(res), details: res };
          }
          case 'move_to_bin': {
            const targetIds = Array.isArray(args.ids) && args.ids.length ? args.ids.map(v => text(v).trim()).filter(Boolean) : (id ? [id] : []);
            if (!targetIds.length) throw new Error('移入回收站必须提供 id 或 ids');
            return requestHistoryMove('delete_history', targetIds[0], `将所选 ${targetIds.length} 条历史移入回收站？`, { ids: targetIds }, args.reason);
          }
          case 'clear_to_bin':
            return requestHistoryMove('clear_history', '', '将预览内活动历史移入回收站？', { clear: true }, args.reason);
          case 'cleanup_to_bin': {
            const hasDays = Number.isFinite(args.days), hasKeepCount = Number.isFinite(args.keepCount);
            if (hasDays === hasKeepCount) throw new Error('days 和 keepCount 必须且只能填写一个');
            if (hasDays && (!Number.isInteger(args.days) || args.days < 1 || args.days > 36500)) throw new Error('days 超出有效范围');
            if (hasKeepCount && (!Number.isInteger(args.keepCount) || args.keepCount < 1)) throw new Error('keepCount 超出有效范围');
            const selector = hasDays ? { days: Math.floor(args.days) } : { keepCount: Math.floor(args.keepCount) };
            return requestHistoryMove('cleanup_history', '', '将预览内旧历史移入回收站？', selector, args.reason);
          }
          case 'list_recycle_bin': {
            const page = Math.floor(clamp(args.page, 0, 1000000, 0)), pageSize = Math.floor(clamp(args.pageSize ?? args.limit, 1, 30, 10));
            const query = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
            for (const key of ['from', 'to']) if (Number.isFinite(args[key])) query.set(key, String(args[key]));
            const response = await readProject(`/api/local-history/recycle-bin?${query}`);
            if (!Array.isArray(response?.items) || !Number.isSafeInteger(response.count) || response.count < 0) throw new Error('回收站分页回执不完整');
            const items = response.items.map(item => {
              const path = historyBinImagePath(item.id, item);
              return { id: item.id, movedAt: item.movedAt, createdAt: item.createdAt, sourceChainId: item.sourceChainId, sourceChainName: text(item.sourceChainName).slice(0, 100), promptSummary: text(item.prompt).slice(0, 160), model: item.params?.model, imageUrl: isProjectImagePath(path) ? path : undefined };
            });
            return { content: jsonText({ page, pageSize, count: response.count, items, nextPage: (page + 1) * pageSize < response.count ? page + 1 : null }) };
          }
          case 'get_recycle_bin_item': {
            const targetId = historyBinIds([id])[0];
            const response = await readProject(`/api/local-history/recycle-bin/${encodeURIComponent(targetId)}`), item = response?.item || response;
            if (String(item?.id) !== targetId) throw new Error('回收站条目不存在');
            return { content: jsonText(readPromptLibraryChain(item, args)) };
          }
          case 'read_operation_result': {
            if (!historyResultStore.has(args.resultId)) throw new Error('历史操作回执已过期，请回读实际状态');
            return { content: jsonText(readPromptLibraryField({ result: historyResultStore.get(args.resultId) }, { ...args, field: 'result' }, { resultId: args.resultId })) };
          }
          case 'restore': {
            const targetIds = historyBinIds(args.ids || (id ? [id] : [])), expectedVersions = {};
            for (const itemId of targetIds) {
              const value = await readProject(`/api/local-history/recycle-bin/${encodeURIComponent(itemId)}`), item = value?.item || value;
              if (String(item?.id) !== itemId || !/^[a-f0-9]{64}$/.test(item?.version)) throw new Error('回收站条目或版本已变化，请重新读取后恢复');
              expectedVersions[itemId] = item.version;
            }
            return pending('restore_history', '', '恢复所选回收站历史？', withActionReason(historyBinRisk('restore', targetIds.length), args.reason), { ids: targetIds, expectedVersions });
          }
          case 'purge': {
            const targetIds = historyBinIds(args.ids || (id ? [id] : [])), expectedVersions = {};
            for (const itemId of targetIds) {
              const value = await readProject(`/api/local-history/recycle-bin/${encodeURIComponent(itemId)}`), item = value?.item || value;
              if (String(item?.id) !== itemId || !/^[a-f0-9]{64}$/.test(item?.version)) throw new Error('回收站条目或版本已变化，请重新读取后永久删除');
              expectedVersions[itemId] = item.version;
            }
            return pending('purge_history', '', '永久删除所选回收站历史？', withActionReason(historyBinRisk('purge', targetIds.length), args.reason), { ids: targetIds, expectedVersions });
          }
          case 'purge_all': {
            const bin = await readProject('/api/local-history/recycle-bin?page=0&pageSize=1');
            const count = Number(bin?.count || 0);
            if (!count) return { content: jsonText({ ok: true, count: 0, note: '回收站当前为空，无需清空' }) };
            return pending('purge_recycle_bin_all', '', `永久清空回收站全部 ${count} 条历史？`, [text(args.reason), `将永久删除回收站中的全部 ${count} 条历史记录与原图文件，不可恢复。`].filter(Boolean).join('\n'), { expectedCount: count });
          }
          default:
            throw new Error('不支持的历史管理操作');
        }
      },
    },
    {
      name: 'manage_reference_assets',
      label: '管理 Vibe 与精准参考资料库',
      description: '检索、从历史/本机创建、更新、编码、组合、导入导出、引用反查与模式归属管理 Vibe 与精准参考资产。',
      parameters: Type.Object({
        action: Type.Union([
          Type.Literal('search_vibes'), Type.Literal('search_character_references'), Type.Literal('list_vibe_groups'),
          Type.Literal('create_vibe_from_history'), Type.Literal('create_vibe_from_local'),
          Type.Literal('create_reference_from_history'), Type.Literal('create_reference_from_local'),
          Type.Literal('update_vibe'), Type.Literal('update_character_reference'), Type.Literal('save_vibe_group'),
          Type.Literal('request_vibe_encoding'),
          Type.Literal('get_vibe_references'), Type.Literal('get_character_reference_references'),
          Type.Literal('export_vibes'), Type.Literal('import_vibes'),
          Type.Literal('delete_vibe_encoding'), Type.Literal('get_reference_modes'), Type.Literal('set_reference_modes'),
          Type.Literal('purge_archived_references'),
        ]),
        id: Type.Optional(Type.String()),
        vibeId: Type.Optional(Type.String()),
        encodingId: Type.Optional(Type.String()),
        historyId: Type.Optional(Type.String()),
        path: Type.Optional(Type.String()),
        ids: Type.Optional(Type.Array(Type.String(), { maxItems: 50 })),
        query: Type.Optional(Type.String()),
        name: Type.Optional(Type.String()),
        vibeName: Type.Optional(Type.String()),
        model: Type.Optional(Type.String()),
        informationExtracted: Type.Optional(Type.Number()),
        defaultStrength: Type.Optional(Type.Number()),
        defaultFidelity: Type.Optional(Type.Number()),
        normalizeStrengths: Type.Optional(Type.Boolean()),
        slots: Type.Optional(Type.Array(Type.Any(), { maxItems: 16 })),
        includeArchived: Type.Optional(Type.Boolean()),
        archived: Type.Optional(Type.Boolean()),
        restore: Type.Optional(Type.Boolean()),
        kind: Type.Optional(Type.Union([Type.Literal('vibe'), Type.Literal('character_reference')])),
        modes: Type.Optional(Type.Array(Type.Union([Type.Literal('character'), Type.Literal('style'), Type.Literal('costume'), Type.Literal('character_style')]))),
        payload: Type.Optional(Type.Record(Type.String(), Type.Unknown())),
        reason: Type.Optional(Type.String()),
      }),
      execute: async (_id, args) => {
        const id = text(args.id || args.vibeId).trim().slice(0, 200);
        const encoded = encodeURIComponent(id);
        const payload = args.payload && typeof args.payload === 'object' ? args.payload : {};
        switch (args.action) {
          case 'search_vibes': {
            const query = text(args.query).trim().toLowerCase();
            const [active, archived] = await Promise.all([readProject('/api/vibes?archived=false'), readProject('/api/vibes?archived=true')]);
            return { content: jsonText([...listItems(active), ...listItems(archived)].filter(item => !query || String(item.name).toLowerCase().includes(query)).slice(0, 20)) };
          }
          case 'search_character_references': {
            const query = encodeURIComponent(text(args.query).trim().slice(0, 100));
            const result = await readProject(`/api/character-references?q=${query}&archived=${args.includeArchived === true}`);
            return { content: jsonText(listItems(result).slice(0, 30).map(item => ({ id: item.id, name: item.name, archived: item.archived, defaultStrength: item.defaultStrength, defaultFidelity: item.defaultFidelity }))) };
          }
          case 'list_vibe_groups': {
            const query = text(args.query).trim().toLowerCase();
            const [active, archived, groups] = await Promise.all([readProject('/api/vibes?archived=false'), readProject('/api/vibes?archived=true'), readProject('/api/vibe-groups')]);
            return { content: jsonText({ vibes: [...listItems(active), ...listItems(archived)].filter(item => !query || String(item.name).toLowerCase().includes(query)).slice(0, 100), groups: listItems(groups).filter(item => !query || String(item.name).toLowerCase().includes(query)).slice(0, 100) }) };
          }
          case 'create_vibe_from_history': {
            if (!project?.requestBuffer) throw new Error('电脑历史图片服务不可用');
            const item = await findHistory(args.historyId || id);
            if (!item) throw new Error('找不到指定的生成历史');
            const image = await project.requestBuffer(`/api/local-history/${encodeURIComponent(item.id)}/image`, maxImageBytes);
            const mime = ['image/png', 'image/jpeg', 'image/webp'].includes(image.mimeType) ? image.mimeType : 'image/png';
            const result = await readProject('/api/vibes', { method: 'POST', body: { name: text(args.name).trim().slice(0, 100) || `Vibe ${item.id}`, imageData: `data:${mime};base64,${image.buffer.toString('base64')}` } });
            changed('vibes');
            return { content: jsonText({ ok: true, item: result.item, duplicate: result.duplicate === true, encoded: false }), details: result };
          }
          case 'create_reference_from_history': {
            if (!project?.requestBuffer) throw new Error('电脑历史图片服务不可用');
            const item = await findHistory(args.historyId || id);
            if (!item) throw new Error('找不到指定的生成历史');
            const image = await project.requestBuffer(`/api/local-history/${encodeURIComponent(item.id)}/image`, maxImageBytes);
            const mime = ['image/png', 'image/jpeg', 'image/webp'].includes(image.mimeType) ? image.mimeType : 'image/png';
            const result = await readProject('/api/character-references', { method: 'POST', body: { name: text(args.name).trim().slice(0, 100) || `精准参考 ${item.id}`, imageData: `data:${mime};base64,${image.buffer.toString('base64')}` } });
            changed('character_references');
            return { content: jsonText({ ok: true, item: result.item, duplicate: result.duplicate === true }), details: result };
          }
          case 'create_vibe_from_local': {
            const { result } = await assetFromLocal('/api/vibes', text(args.path).trim(), args.name, 'Vibe');
            changed('vibes');
            return { content: jsonText({ ok: true, item: result.item, duplicate: result.duplicate === true, encoded: false }), details: result };
          }
          case 'create_reference_from_local': {
            const { result } = await assetFromLocal('/api/character-references', text(args.path).trim(), args.name, '精准参考');
            changed('character_references');
            return { content: jsonText({ ok: true, item: result.item, duplicate: result.duplicate === true }), details: result };
          }
          case 'update_vibe': {
            if (!id) throw new Error('更新 Vibe 必须提供 id');
            let result = null;
            if (typeof args.name === 'string' || typeof args.defaultStrength === 'number') {
              const current = await readProject(`/api/vibes/${encoded}`);
              const asset = current.item || current;
              result = await readProject(`/api/vibes/${encoded}`, { method: 'PUT', body: { name: typeof args.name === 'string' ? text(args.name).slice(0, 100) : asset.name, defaultStrength: typeof args.defaultStrength === 'number' ? clamp(args.defaultStrength, 0, 1, 0.6) : asset.defaultStrength } });
            }
            if (args.archived === true) throw new Error('归档 Vibe 必须调用 manage_settings_and_system(action: "delete_project_item") 并确认');
            if (args.archived === false || args.restore === true) result = await readProject(`/api/vibes/${encoded}/restore`, { method: 'POST', body: {} });
            changed('vibes');
            return { content: jsonText({ ok: true, id, result }), details: result };
          }
          case 'update_character_reference': {
            if (!id) throw new Error('更新精准参考必须提供 id');
            const current = await readProject(`/api/character-references/${encoded}`);
            const asset = current.item || current;
            let result = current;
            if (typeof args.name === 'string' || typeof args.defaultStrength === 'number' || typeof args.defaultFidelity === 'number') {
              result = await readProject(`/api/character-references/${encoded}`, { method: 'PUT', body: { name: typeof args.name === 'string' ? text(args.name).trim().slice(0, 100) : asset.name, defaultStrength: typeof args.defaultStrength === 'number' ? clamp(args.defaultStrength, -1, 5, 0.6) : asset.defaultStrength, defaultFidelity: typeof args.defaultFidelity === 'number' ? clamp(args.defaultFidelity, -1, 2, 0.6) : asset.defaultFidelity } });
            }
            if (args.restore === true || args.archived === false) result = await readProject(`/api/character-references/${encoded}/restore`, { method: 'POST', body: {} });
            changed('character_references');
            return { content: jsonText({ ok: true, id, result }), details: result };
          }
          case 'save_vibe_group': {
            if (!Array.isArray(args.slots) || !args.slots.length) throw new Error('Vibe 组合至少需要一项');
            const body = { name: text(args.name || 'Vibe 组合').slice(0, 100), normalizeStrengths: args.normalizeStrengths !== false, slots: args.slots.slice(0, 16).map(slot => ({ ...slot, strength: vibeStrength(slot.strength) })) };
            const result = id ? await readProject(`/api/vibe-groups/${encoded}`, { method: 'PUT', body }) : await readProject('/api/vibe-groups', { method: 'POST', body });
            changed('vibes');
            return { content: jsonText({ ok: true, id: id || result.item?.id, name: body.name }), details: result };
          }
          case 'request_vibe_encoding': {
            if (!id) throw new Error('编码 Vibe 必须提供 vibeId / id');
            const cost = project.getNaiRuntime?.().billing?.vibeEncodingCost;
            if (!Number.isFinite(cost) || cost < 0) throw new Error('当前编码费用不可用，请刷新官方规则后重试');
            const model = vibeBaseModel(args.model || draft.params?.model);
            const info = clamp(args.informationExtracted, 0, 1, 1);
            return pending('encode_vibe', id, `为${text(args.vibeName || args.name || '这个 Vibe').slice(0, 100)}生成永久编码？`, `模型：${model}\n信息提取量：${info.toFixed(2)}\n本次估算：${cost} Anlas。编码永久复用；生成仍按参考数量计费。`, { model, informationExtracted: info, estimatedCost: cost });
          }
          case 'get_vibe_references':
            if (!id) throw new Error('查询 Vibe 引用必须提供 id');
            return { content: jsonText(await readProject(`/api/vibes/${encoded}/references`)) };
          case 'get_character_reference_references':
            if (!id) throw new Error('查询精准参考引用必须提供 id');
            return { content: jsonText(await readProject(`/api/character-references/${encoded}/references`)) };
          case 'export_vibes': {
            const targetIds = Array.isArray(args.ids) && args.ids.length ? args.ids : (id ? [id] : []);
            if (!targetIds.length) throw new Error('导出 Vibe 必须提供 id 或 ids');
            return { content: jsonText(await readProject('/api/vibes/export', { method: 'POST', body: { ids: targetIds, ...payload } })) };
          }
          case 'import_vibes': {
            const res = await readProject('/api/vibes/import', { method: 'POST', body: payload });
            changed('vibes');
            return { content: jsonText(res), details: res };
          }
          case 'delete_vibe_encoding': {
            const encodingId = text(args.encodingId).trim().slice(0, 200);
            if (!id || !encodingId) throw new Error('删除 Vibe 编码变体必须提供 id 与 encodingId');
            return pending('delete_vibe_encoding', id, '删除这个 Vibe 编码变体？', [text(args.reason), '确认后将删除该指定提取量的编码数据，重新编码需要再次消耗 Anlas。'].filter(Boolean).join('\n'), { id, encodingId });
          }
          case 'get_reference_modes': {
            const state = await readProject('/api/reference-folders/character-reference');
            const modes = state?.modes || {};
            return { content: jsonText(id ? { id, modes: modes[id] || [] } : { revision: state?.revision ?? 0, modes }) };
          }
          case 'set_reference_modes': {
            const targetIds = Array.isArray(args.ids) && args.ids.length ? args.ids : (id ? [id] : []);
            if (!targetIds.length) throw new Error('设置精准参考模式归属必须提供 id 或 ids');
            const state = await readProject('/api/reference-folders/character-reference');
            const nextModes = { ...(state?.modes || {}) };
            const validModes = Array.isArray(args.modes) ? [...new Set(args.modes.filter(m => ['character', 'style', 'costume', 'character_style'].includes(m)))] : [];
            for (const targetId of targetIds) {
              if (validModes.length) nextModes[targetId] = validModes;
              else delete nextModes[targetId];
            }
            const res = await readProject('/api/reference-folders/character-reference', { method: 'PUT', body: { ...state, modes: nextModes } });
            changed('character_references');
            return { content: jsonText({ ok: true, revision: res.revision, updatedIds: targetIds, modes: validModes }) };
          }
          case 'purge_archived_references': {
            const kind = args.kind === 'character_reference' ? 'character_reference' : 'vibe';
            const targetIds = Array.isArray(args.ids) && args.ids.length ? args.ids : (id ? [id] : []);
            if (!targetIds.length) throw new Error('永久清理已归档参考资产必须提供 id 或 ids');
            return pending('purge_archived_references', '', `永久删除 ${targetIds.length} 项已归档的${kind === 'vibe' ? ' Vibe' : '精准参考'}？`, [text(args.reason), '确认后将永久删除这些已归档资产及其原图，不可恢复。'].filter(Boolean).join('\n'), { kind, ids: targetIds });
          }
          default:
            throw new Error('不支持的参考资产管理操作');
        }
      },
    },
    {
      name: 'manage_comic_studio',
      label: '管理漫画工坊',
      description: '管理漫画作品与漫画工坊：list_books/get_book/create_book/update_book/delete_book 维护书架，管理漫画字体；canvas_command 提供统一格子画布操作（多格=分格，单满页格=整页图，不假设旧 AI 整页模式、后端素材库或贴纸/独立图片图层）：读取当前状态/模板/锚点/本话出场角色表/当前页/画布预览，页级管理（add_comic_page/duplicate_comic_page/reorder_comic_pages/delete_comic_page/switch_comic_page），更新本话角色表与装配精准参考（apply_comic_cast_references 为收费参考，须先明确告知并按需装配），套用模板/分镜格/锚点/排版嵌字，以及受控整页生图 generate_comic_page（生图后用 inspect_comic_canvas 审图再嵌气泡）。plan_storyboard 只返回规划，须经用户确认后用 canvas_command(apply_comic_storyboard) 一次写入统一格子画布；add_comic_anchor 传 castId 可自动带入角色词。画布命令用 command 指定命令，payload 传参数；先 read_comic_page 取得 pageId、图层 ID 和命令参数。视觉排版先 inspect_comic_canvas({hideLettering:true})，再 layout_comic_bubbles({pageId,ids,avoid,speakers})。',
      parameters: Type.Object({
        action: Type.Union([
          Type.Literal('list_books'), Type.Literal('get_book'), Type.Literal('create_book'), Type.Literal('update_book'), Type.Literal('delete_book'),
          Type.Literal('list_fonts'), Type.Literal('download_font'), Type.Literal('rename_font'), Type.Literal('delete_font'),
          Type.Literal('plan_storyboard'),
          Type.Literal('canvas_command'),
        ]),
        id: Type.Optional(Type.String()),
        name: Type.Optional(Type.String()),
        payload: Type.Optional(Type.Record(Type.String(), Type.Unknown(), {
          description: '附加参数对象（顶层同名可选字段会合并覆盖 payload）。plan_storyboard：{ storyPrompt（必填）, targetPanelCount（2..8）, width, height, dialogueMode（clean-vector|ai-bubble）, castCharacters（[{ name, prompt }]）, existingGuidePanels（[{ label, x, y, width, height, points? }]）, preserveExistingLayout（bool）}；create_book：{ title?, description?, spec?, pages?（缺省自动生成单格首页）}；update_book：{ title?, description?, spec?（合并原 spec 字段，含 castMembers）, pages?（缺省保留现有页）}；apply_comic_template：{ templateId（必填）, custom（bool）, scope（full|top|bottom|left|right）}；apply_comic_storyboard：直接传 plan_storyboard 返回对象（含 title/layoutHint/guidePanels/anchors）；list_comic_templates：{ category }；list_comic_cast：{}；update_comic_cast：{ castMembers（[{ id?, characterChainId?, label, prompt, negativePrompt?, reference? }]）}；apply_comic_cast_references：{ castIds?, pageId? }；页管理：{ pageId?, pageNumber? }；add_comic_anchor：{ kind（character | bubble，背景/环境写进画格 prompt）, label, prompt, x, y, bubbleText?, castId?（传 castId 自动带入角色词）}；generate_comic_page：{ pageId?, requestId?, operation?, layoutLockMode? }。',
        })),
        command: Type.Optional(Type.Union(COMIC_CANVAS_COMMANDS.map(cmd => Type.Literal(cmd)), {
          description: 'canvas_command 命令名：只读 get_comic_studio_state（当前漫画页/分镜格/画布尺寸/模板数量）、list_comic_templates（内置与自定义分镜模板列表）、list_comic_anchors（当前页锚点列表）、list_comic_cast（本话出场角色表）、read_comic_page（当前页、图层与命令参数）、switch_comic_page（按 pageNumber/pageId 切页）、inspect_comic_canvas（漫画画布预览）；页管理 add_comic_page（新增页）、duplicate_comic_page（复制页）、reorder_comic_pages（调整页序）、delete_comic_page（删除页）；角色表与参考 update_comic_cast（更新本话出场角色表）、apply_comic_cast_references（按角色表装配精准参考）；编排与画布 apply_comic_template（套用模板）、apply_comic_storyboard（一次写入 plan_storyboard 规划）、edit_comic_panel（切模式/选格/填词）、add_comic_anchor（新增定位点，支持 castId 自动带入角色词；kind 仅支持 character | bubble，背景/环境写进画格 prompt）、update_comic_anchor（更新锚点）、apply_comic_layout（嵌字）、style_comic_bubbles（调整气泡样式）、layout_comic_bubbles（智能气泡排版）；受控整页生图 generate_comic_page（遵循只读拦截/标准确认/完全访问直行，生成后用 inspect_comic_canvas 审图再嵌气泡）。',
        })),
        storyPrompt: Type.Optional(Type.String({ description: 'plan_storyboard：本页剧情大纲或分镜台本（与 payload.storyPrompt 等价）' })),
        targetPanelCount: Type.Optional(Type.Number({ minimum: 2, maximum: 8, description: 'plan_storyboard：目标分镜格数（2~8）' })),
        width: Type.Optional(Type.Number({ description: 'plan_storyboard：画布宽度（默认 832）' })),
        height: Type.Optional(Type.Number({ description: 'plan_storyboard：画布高度（默认 1216）' })),
        dialogueMode: Type.Optional(Type.Union([Type.Literal('clean-vector'), Type.Literal('ai-bubble')], { description: 'plan_storyboard：对白策略（clean-vector 后期加矢量气泡，默认；ai-bubble 随画直出气泡）' })),
        castCharacters: Type.Optional(Type.Array(Type.Object({ name: Type.String(), prompt: Type.Optional(Type.String()) }), { maxItems: 8, description: 'plan_storyboard：参演角色列表' })),
        existingGuidePanels: Type.Optional(Type.Array(Type.Record(Type.String(), Type.Unknown()), { maxItems: 10, description: 'plan_storyboard：当前画布参考格坐标' })),
        preserveExistingLayout: Type.Optional(Type.Boolean({ description: 'plan_storyboard：是否保留现有格坐标（默认 true）' })),
        templateId: Type.Optional(Type.String({ description: 'apply_comic_template：分镜模板 ID（先调 list_comic_templates 获取）' })),
        custom: Type.Optional(Type.Boolean({ description: 'apply_comic_template：是否为自定义模板（省略时自动匹配）' })),
        scope: Type.Optional(Type.Union([Type.Literal('full'), Type.Literal('top'), Type.Literal('bottom'), Type.Literal('left'), Type.Literal('right')], { description: 'apply_comic_template：套用区域（默认 full）' })),
        category: Type.Optional(Type.String({ description: 'list_comic_templates：模板分类过滤（省略或 all 返回全部）' })),
        reason: Type.Optional(Type.String()),
      }),
      execute: async (_id, args) => {
        const id = text(args.id).trim().slice(0, 200);
        const encoded = encodeURIComponent(id);
        const payload = args.payload && typeof args.payload === 'object' ? args.payload : {};
        switch (args.action) {
          case 'list_books': return { content: jsonText(await readProject('/api/comic-books')) };
          case 'get_book': if (!id) throw new Error('读取漫画作品必须提供 id'); return { content: jsonText(await readProject(`/api/comic-books/${encoded}`)) };
          case 'create_book': {
            const { spec: rawSpec, title: rawTitleValue, description: rawDescription, pages: rawPages, id: rawId, revision: _revision, ...rest } = payload;
            const spec = isComicObject(rawSpec) ? rawSpec : undefined;
            const rawTitle = text(args.name ?? '').trim() || text(rawTitleValue ?? '').trim();
            const title = rawTitle.slice(0, 120) || '未命名漫画';
            const pages = Array.isArray(rawPages) && rawPages.length > 0 ? rawPages : [createBlankComicPage(spec)];
            const bookId = typeof rawId === 'string' && rawId.trim() ? rawId.trim() : `book_${Date.now()}_${comicRandomSuffix()}`;
            const body = {
              ...rest,
              id: bookId,
              title,
              description: typeof rawDescription === 'string' ? rawDescription.trim().slice(0, 500) : '',
              pages,
              revision: 0,
              ...(spec ? { spec } : {}),
            };
            const res = await readProject('/api/comic-books', { method: 'POST', body });
            changed('comic_books');
            return { content: jsonText(res), details: res };
          }
          case 'update_book': {
            if (!id) throw new Error('更新漫画作品必须提供 id');
            if (payload.spec !== undefined && !isComicObject(payload.spec)) throw new Error('漫画作品 spec 必须为对象');
            if (payload.description !== undefined && typeof payload.description !== 'string') throw new Error('漫画作品简介无效');
            const payloadSpec = isComicObject(payload.spec) ? payload.spec : undefined;
            const requestedTitle = (text(args.name ?? '').trim() || text(payload.title ?? '').trim()).slice(0, 120);
            const hasFullPages = Array.isArray(payload.pages) && payload.pages.length > 0;
            let res;
            if (!hasFullPages) {
              const existingResponse = await readProject(`/api/comic-books/${encoded}`);
              const existing = isComicObject(existingResponse?.book)
                ? existingResponse.book
                : isComicObject(existingResponse)
                  ? existingResponse
                  : null;
              if (!existing) throw new Error('漫画作品不存在或读取失败');
              const existingSpec = isComicObject(existing.spec) ? existing.spec : undefined;
              const cleanPayloadSpec = payloadSpec
                ? Object.fromEntries(Object.entries(payloadSpec).filter(([, value]) => value !== undefined))
                : undefined;
              let mergedSpec;
              if (cleanPayloadSpec || payload.castMembers !== undefined) {
                mergedSpec = { ...(existingSpec || {}), ...(cleanPayloadSpec || {}) };
                if ((!cleanPayloadSpec || !Object.prototype.hasOwnProperty.call(cleanPayloadSpec, 'castMembers')) && payload.castMembers !== undefined) {
                  mergedSpec.castMembers = payload.castMembers;
                }
              }
              const {
                pages: _pages,
                expectedRevision: _expectedRevision,
                forceOverwrite: _forceOverwrite,
                id: _id,
                revision: _existingRevision,
                createdAt: _createdAt,
                updatedAt: _updatedAt,
                title: _title,
                description: _description,
                spec: _spec,
                castMembers: _castMembers,
                ...extraPatch
              } = payload;
              const mergedBook = {
                ...existing,
                ...extraPatch,
                id,
                title: requestedTitle || text(existing.title).trim().slice(0, 120),
                description: payload.description !== undefined ? payload.description.trim().slice(0, 500) : existing.description,
                pages: existing.pages,
                ...(mergedSpec !== undefined ? { spec: mergedSpec } : {}),
              };
              res = await readProject(`/api/comic-books/${encoded}`, {
                method: 'PUT',
                body: { book: mergedBook, expectedRevision: existing.revision },
              });
            } else {
              const {
                pages,
                expectedRevision,
                forceOverwrite,
                id: _id,
                title: _title,
                description: _description,
                spec: _spec,
                castMembers: _castMembers,
                ...bookPatch
              } = payload;
              const finalSpec = payloadSpec
                ? (payload.castMembers !== undefined && !Object.prototype.hasOwnProperty.call(payloadSpec, 'castMembers')
                    ? { ...payloadSpec, castMembers: payload.castMembers }
                    : payloadSpec)
                : payload.castMembers !== undefined
                  ? { castMembers: payload.castMembers }
                  : undefined;
              const book = {
                ...bookPatch,
                id,
                pages,
                ...(requestedTitle || payload.title !== undefined ? { title: requestedTitle } : {}),
                ...(payload.description !== undefined ? { description: payload.description.trim().slice(0, 500) } : {}),
                ...(finalSpec !== undefined ? { spec: finalSpec } : {}),
              };
              res = await readProject(`/api/comic-books/${encoded}`, {
                method: 'PUT',
                body: {
                  book,
                  ...(expectedRevision !== undefined ? { expectedRevision } : {}),
                  ...(forceOverwrite === true ? { forceOverwrite: true } : {}),
                },
              });
            }
            changed('comic_books');
            return { content: jsonText(res), details: res };
          }
          case 'delete_book': { if (!id) throw new Error('删除漫画作品必须提供 id'); return pending('delete_comic_book', id, `删除漫画作品「${text(args.name || id).slice(0, 100)}」？`, [text(args.reason), '确认后将从漫画书架移除该作品记录。'].filter(Boolean).join('\n'), { id }); }
          case 'list_fonts': return { content: jsonText(await readGateway('/api/comic-fonts/status')) };
          case 'download_font': { if (!id) throw new Error('下载内置字体必须提供字体 id'); return { content: jsonText(await readGateway('/api/comic-fonts/download', { method: 'POST', body: { id } })) }; }
          case 'rename_font': { if (!id || !text(args.name).trim()) throw new Error('重命名字体必须提供 id 与 name'); return { content: jsonText(await readGateway(`/api/comic-fonts/${encoded}`, { method: 'PATCH', body: { name: text(args.name).trim().slice(0, 120) } })) }; }
          case 'delete_font': { if (!id) throw new Error('删除漫画字体必须提供 id'); return pending('delete_comic_font', id, `删除漫画字体「${text(args.name || id).slice(0, 100)}」？`, [text(args.reason), '确认后将移除本地字体文件。'].filter(Boolean).join('\n'), { id }); }
          case 'plan_storyboard': {
            const storyboardInput = {
              ...payload,
              ...pickDefined(args, ['storyPrompt', 'targetPanelCount', 'width', 'height', 'dialogueMode', 'castCharacters', 'existingGuidePanels', 'preserveExistingLayout']),
            };
            return { content: jsonText(await agent.planComicStoryboard(storyboardInput, project.signal)) };
          }
          case 'canvas_command': {
            const cmd = text(args.command).trim();
            if (!cmd) throw new Error(`canvas_command 必须提供 command（支持：${COMIC_CANVAS_COMMANDS.join(' / ')}）`);
            if (!COMIC_CANVAS_COMMANDS.includes(cmd)) throw new Error(`不支持的漫画命令「${cmd}」，支持：${COMIC_CANVAS_COMMANDS.join(' / ')}`);
            if (cmd === 'inspect_comic_canvas' && !modelInfo?.imageInput) throw new Error('当前模型不支持图片输入，无法观察漫画画布');
            const commandPayload = {
              ...payload,
              ...pickDefined(args, ['templateId', 'custom', 'scope', 'category']),
            };
            const input = cmd === 'generate_comic_page'
              ? {
                  ...commandPayload,
                  ...((typeof commandPayload.requestId === 'string' && commandPayload.requestId.trim())
                    ? {}
                    : { requestId: `comic_gen_${Date.now()}_${comicRandomSuffix()}` }),
                }
              : commandPayload;
            try {
              const res = await runClientCommand(cmd, input, cmd === 'generate_comic_page' ? { timeoutMs: 300_000 } : undefined);
              const result = res?.result ?? res;
              if (cmd === 'inspect_comic_canvas') {
                if (typeof result?.canvas?.pageId !== 'string' || !result.canvas.pageId.trim()) throw new Error('未收到漫画画布页面回执，请重新读取漫画页');
                const image = result?.image;
                if (image?.mimeType !== 'image/jpeg' || typeof image.data !== 'string' || !image.data || image.data.length > 1_500_000 || !/^[A-Za-z0-9+/]+={0,2}$/.test(image.data)) {
                  throw new Error('未能取得漫画画布的 JPEG 预览');
                }
                return { content: [
                  ...jsonText({ label: result.label, canvas: result.canvas, modelHasSeenImage: true }),
                  { type: 'image', mimeType: image.mimeType, data: image.data },
                ] };
              }
              if (cmd === 'switch_comic_page' && (
                !result?.pageId || !Number.isSafeInteger(result.pageNumber) || result.pageNumber < 1
                || ['pageId', 'pageNumber', 'bookId'].some(key => commandPayload[key] !== undefined && commandPayload[key] !== result[key])
              )) {
                throw new Error('未收到目标漫画页的切换回执，请重新读取漫画页');
              }
              if (cmd === 'apply_comic_storyboard' && (
                !result?.pageId || typeof result?.panelCount !== 'number'
              )) {
                throw new Error('未收到漫画分镜落盘回执，请读取漫画页核实');
              }
              if (cmd === 'generate_comic_page' && result?.outcome !== 'cancelled' && (
                typeof result?.pageId !== 'string' || !result.pageId.trim()
              )) {
                throw new Error('未收到漫画整页生成回执，请读取漫画页核实');
              }
              if (['layout_comic_bubbles', 'style_comic_bubbles', 'apply_comic_layout'].includes(cmd) && (
                !result?.pageId || !Array.isArray(result.ids) || !result.ids.length
                || (commandPayload.pageId !== undefined && result.pageId !== commandPayload.pageId)
              )) {
                throw new Error('未收到漫画排版写入回执，请读取漫画页核实');
              }
              return { content: jsonText(result), details: result };
            } catch (error) {
              const message = error instanceof Error ? error.message : String(error || '未知错误');
              if (/未挂载/.test(message)) {
                throw new Error(`漫画工坊画布命令「${cmd}」不可用（当前可能未打开漫画工坊页面）：${message}。请先调用 navigate_workspace({ view: "comic" }) 打开漫画工坊后再重试。`);
              }
              throw error;
            }
          }
          default:
            throw new Error('不支持的漫画工坊操作');
        }
      },
    },
  ];
}
