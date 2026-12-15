import { randomBytes } from 'node:crypto';
import { Type } from '@earendil-works/pi-ai';
import { readPromptLibraryChain } from './agent-prompt-library.mjs';

const text = value => typeof value === 'string' ? value : value == null ? '' : String(value);
const clamp = (value, min, max, fallback) => {
  const num = Number(value);
  return Number.isFinite(num) ? Math.min(max, Math.max(min, num)) : fallback;
};
const listItems = value => Array.isArray(value) ? value : Array.isArray(value?.items) ? value.items : [];
const jsonText = value => [{ type: 'text', text: JSON.stringify(value) }];

const EXTENDED_READ_ACTIONS = {
  run_image_postprocess: new Set([]),
  manage_comic_studio: new Set(['list_books', 'get_book', 'list_assets', 'list_fonts', 'get_ai_config']),
  query_creation_footprint: new Set(['history_stats', 'footprint_gallery', 'usage_stats', 'usage_assets', 'artist_usage']),
  browse_external_galleries: new Set(['danbooru_posts', 'danbooru_covers', 'pixiv_status', 'pixiv_feed', 'codex_search']),
  manage_content_roll: new Set(['get_roll_state', 'get_cover_template', 'list_links_summary', 'list_link_images', 'list_tags']),
  manage_artists_and_roll: new Set(['search_artists', 'get_artist_favorites', 'get_blocklist', 'get_sample_template', 'list_sample_packs', 'lookup_sample_pack', 'list_roll_presets']),
  manage_history_actions: new Set(['get_detail']),
  manage_chains_and_inspirations: new Set(['find_duplicate_chains', 'list_collection_tags', 'export_naia', 'get_character_variants']),
  manage_reference_assets: new Set(['get_vibe_references', 'get_character_reference_references', 'export_vibes', 'get_reference_modes']),
  manage_sillytavern_sync: new Set(['get_status', 'get_preferences']),
  manage_appearance_and_presets: new Set(['list_appearance_presets', 'list_tidy_presets', 'get_library_prompts', 'preview_library_prompt']),
  manage_system_maintenance: new Set(['maintenance_status', 'backup_status', 'storage_status', 'export_location', 'desktop_launcher_status', 'tagger_status', 'media_cache_status', 'generation_timeout_get', 'lan_status', 'key_vault_summary']),
};

export const EXTENDED_TOOL_NAMES = Object.keys(EXTENDED_READ_ACTIONS);

/** 判断扩展域级工具的本次调用是否属于只读操作，供只读权限档位拦截写操作。 */
export const isExtendedToolReadOnly = (toolName, args) => {
  const allowed = EXTENDED_READ_ACTIONS[toolName];
  if (!allowed) return false;
  if (toolName === 'query_creation_footprint') return true;
  if (toolName === 'manage_comic_studio' && args?.action === 'page_command') {
    return ['list_comic_anchors'].includes(String(args?.command || ''));
  }
  return allowed.has(String(args?.action || ''));
};

/** 深度脱敏 NovelAI Key 保管箱与 Key 池摘要，严禁返回任何明文 Key 或密文片段。 */
export const redactKeyVaultSummary = (vault, pool, connection) => {
  const rawEntries = Array.isArray(vault?.entries) ? vault.entries : Array.isArray(vault?.items) ? vault.items : [];
  const entries = rawEntries.map(item => ({
    id: text(item?.id).slice(0, 120),
    name: text(item?.name || item?.label).slice(0, 120),
    enabled: item?.enabled !== false,
    isActive: item?.isActive === true || item?.id === vault?.activeId,
    channelType: text(item?.channelType || item?.mode || (item?.gatewayUrl ? 'custom_gateway' : 'official')).slice(0, 40),
    hasGatewayUrl: Boolean(item?.gatewayUrl || item?.baseUrl),
    updatedAt: item?.updatedAt ?? null,
  }));
  return {
    totalKeys: entries.length,
    activeId: text(vault?.activeId).slice(0, 120) || null,
    entries,
    pool: pool && typeof pool === 'object' ? {
      enabled: pool.enabled === true,
      strategy: text(pool.strategy || 'round_robin').slice(0, 40),
      activeCount: Array.isArray(pool.keyIds) ? pool.keyIds.length : entries.filter(entry => entry.enabled).length,
    } : null,
    connection: connection && typeof connection === 'object' ? {
      mode: text(connection.mode || (connection.gatewayUrl ? 'custom_gateway' : 'official')).slice(0, 40),
      hasCustomGateway: Boolean(connection.gatewayUrl),
      configured: Boolean(connection.configured ?? entries.length > 0),
    } : null,
  };
};

const normalizeTagList = prompt => text(prompt)
  .toLowerCase()
  .split(/[,，\n]+/)
  .map(part => part.replace(/^[+-]?\d+(?:\.\d+)?::|::$/g, '').replace(/[{}[\]]/g, '').trim())
  .filter(Boolean);

/**
 * 构建 12 个域级聚合工具，在严格控制在常见模型 128 工具上限内的前提下，
 * 将 Atelier 全站能力完整暴露给创作助手。
 */
export function createExtendedAgentTools({
  agent,
  draft,
  project,
  readProject,
  pending,
  changed,
  runPageCommand,
  findHistory,
  operationId,
  maxImageBytes = 10 * 1024 * 1024,
}) {
  const readGateway = async (path, options) => {
    if (!project?.requestGatewayJson) throw new Error('电脑本地网关服务不可用，请确认桌面/本机网关已启动');
    return project.requestGatewayJson(path, options);
  };
  const requirePage = async (command, args = {}) => {
    const page = await runPageCommand(command, args);
    return page?.result ?? page ?? {};
  };

  return [
    {
      name: 'run_image_postprocess',
      label: '图片后处理（导演工具/放大/增强）',
      description: '调用 NovelAI 官方导演工具（bg-removal 去背、lineart 线稿、sketch 草图、declutter 去杂、colorize 上色、emotion 表情转换）、独立 2× 高清放大（upscale）或 5 档一键增强（enhance）。所有后处理均通过当前页面携带用户 Key 并按当前权限/计费确认执行，不暴露 Key。',
      parameters: Type.Object({
        action: Type.Union([Type.Literal('director_tool'), Type.Literal('upscale'), Type.Literal('enhance')]),
        reqType: Type.Optional(Type.Union([Type.Literal('bg-removal'), Type.Literal('lineart'), Type.Literal('sketch'), Type.Literal('declutter'), Type.Literal('colorize'), Type.Literal('emotion')])),
        historyId: Type.Optional(Type.String({ description: '目标历史图片 ID；省略时使用实验室当前预览图或底图' })),
        defry: Type.Optional(Type.Integer({ minimum: 0, maximum: 5, description: 'colorize / emotion 变化强度 0–5' })),
        prompt: Type.Optional(Type.String({ description: 'colorize / emotion 补充提示词（emotion 格式如 surprised;;blush）' })),
        level: Type.Optional(Type.Integer({ minimum: 1, maximum: 5, description: 'enhance 增强档位 1–5' })),
        applyToBaseImage: Type.Optional(Type.Boolean({ description: '完成后是否同步设为图生图底图' })),
        saveToHistory: Type.Optional(Type.Boolean({ description: '是否保存到生成历史，默认 true' })),
        reason: Type.Optional(Type.String()),
      }),
      execute: async (_id, args) => {
        if (args.action === 'director_tool' && !args.reqType) throw new Error('导演工具必须指定 reqType（bg-removal/lineart/sketch/declutter/colorize/emotion）');
        const labelMap = {
          director_tool: `运行导演工具（${args.reqType}）`,
          upscale: '运行独立 2× 高清放大',
          enhance: `运行一键增强（${args.level ?? 1} 档）`,
        };
        const result = await requirePage('run_image_postprocess', {
          action: args.action,
          ...(args.reqType ? { reqType: args.reqType } : {}),
          ...(args.historyId ? { historyId: text(args.historyId).slice(0, 200) } : {}),
          ...(args.defry !== undefined ? { defry: Math.round(clamp(args.defry, 0, 5, 0)) } : {}),
          ...(typeof args.prompt === 'string' ? { prompt: text(args.prompt).slice(0, 2000) } : {}),
          ...(args.level !== undefined ? { level: Math.round(clamp(args.level, 1, 5, 1)) } : {}),
          applyToBaseImage: args.applyToBaseImage === true,
          saveToHistory: args.saveToHistory !== false,
          reason: text(args.reason || labelMap[args.action]).slice(0, 300),
        });
        if (result?.historyId) changed('history');
        return { content: jsonText(result), details: result };
      },
    },
    {
      name: 'manage_comic_studio',
      label: '管理漫画工坊',
      description: '管理漫画书架作品、自定义气泡/边框/贴纸素材、漫画字体、AI 整页分镜编排与独立模型配置，以及调用漫画页内命令（如锚点）。删除操作必须确认。',
      parameters: Type.Object({
        action: Type.Union([
          Type.Literal('list_books'), Type.Literal('get_book'), Type.Literal('create_book'), Type.Literal('update_book'), Type.Literal('delete_book'),
          Type.Literal('list_assets'), Type.Literal('create_asset'), Type.Literal('update_asset'), Type.Literal('delete_asset'),
          Type.Literal('list_fonts'), Type.Literal('download_font'), Type.Literal('rename_font'), Type.Literal('delete_font'),
          Type.Literal('get_ai_config'), Type.Literal('save_ai_config'), Type.Literal('plan_storyboard'),
          Type.Literal('page_command'),
        ]),
        id: Type.Optional(Type.String()),
        name: Type.Optional(Type.String()),
        payload: Type.Optional(Type.Record(Type.String(), Type.Unknown(), { description: '书籍数据、素材数据、AI 编排入参或独立模型配置' })),
        command: Type.Optional(Type.String({ description: 'page_command 要执行的漫画页命令名（如 list_comic_anchors/add_comic_anchor/update_comic_anchor）' })),
        reason: Type.Optional(Type.String()),
      }),
      execute: async (_id, args) => {
        const id = text(args.id).trim().slice(0, 200);
        const encoded = encodeURIComponent(id);
        const payload = args.payload && typeof args.payload === 'object' ? args.payload : {};
        switch (args.action) {
          case 'list_books': {
            const res = await readProject('/api/comic-books');
            return { content: jsonText(res), details: res };
          }
          case 'get_book': {
            if (!id) throw new Error('读取漫画作品必须提供 id');
            const res = await readProject(`/api/comic-books/${encoded}`);
            return { content: jsonText(res), details: res };
          }
          case 'create_book': {
            const res = await readProject('/api/comic-books', { method: 'POST', body: { ...payload, ...(args.name ? { title: text(args.name).slice(0, 160) } : {}) } });
            changed('comic_books');
            return { content: jsonText(res), details: res };
          }
          case 'update_book': {
            if (!id) throw new Error('更新漫画作品必须提供 id');
            const res = await readProject(`/api/comic-books/${encoded}`, { method: 'PUT', body: { ...payload, ...(args.name ? { title: text(args.name).slice(0, 160) } : {}) } });
            changed('comic_books');
            return { content: jsonText(res), details: res };
          }
          case 'delete_book': {
            if (!id) throw new Error('删除漫画作品必须提供 id');
            return pending('delete_comic_book', id, `删除漫画作品「${text(args.name || id).slice(0, 100)}」？`, [text(args.reason), '确认后将从漫画书架移除该作品记录。'].filter(Boolean).join('\n'), { id });
          }
          case 'list_assets': {
            const res = await readProject('/api/comic-assets');
            return { content: jsonText(res), details: res };
          }
          case 'create_asset': {
            const res = await readProject('/api/comic-assets', { method: 'POST', body: { ...payload, ...(args.name ? { name: text(args.name).slice(0, 120) } : {}) } });
            changed('comic_assets');
            return { content: jsonText(res), details: res };
          }
          case 'update_asset': {
            if (!id) throw new Error('更新漫画素材必须提供 id');
            const res = await readProject(`/api/comic-assets/${encoded}`, { method: 'PUT', body: { ...payload, ...(args.name ? { name: text(args.name).slice(0, 120) } : {}) } });
            changed('comic_assets');
            return { content: jsonText(res), details: res };
          }
          case 'delete_asset': {
            if (!id) throw new Error('删除漫画素材必须提供 id');
            return pending('delete_comic_asset', id, `删除漫画素材「${text(args.name || id).slice(0, 100)}」？`, [text(args.reason), '确认后将永久删除该自定义漫画素材。'].filter(Boolean).join('\n'), { id });
          }
          case 'list_fonts': {
            const res = await readGateway('/api/comic-fonts/status');
            return { content: jsonText(res), details: res };
          }
          case 'download_font': {
            if (!id) throw new Error('下载内置字体必须提供字体 id');
            const res = await readGateway('/api/comic-fonts/download', { method: 'POST', body: { id } });
            return { content: jsonText(res), details: res };
          }
          case 'rename_font': {
            if (!id || !text(args.name).trim()) throw new Error('重命名字体必须提供 id 与 name');
            const res = await readGateway(`/api/comic-fonts/${encoded}`, { method: 'PATCH', body: { name: text(args.name).trim().slice(0, 120) } });
            return { content: jsonText(res), details: res };
          }
          case 'delete_font': {
            if (!id) throw new Error('删除漫画字体必须提供 id');
            return pending('delete_comic_font', id, `删除漫画字体「${text(args.name || id).slice(0, 100)}」？`, [text(args.reason), '确认后将移除本地字体文件。'].filter(Boolean).join('\n'), { id });
          }
          case 'get_ai_config': {
            const res = agent.publicComicStoryboardConfig();
            return { content: jsonText(res), details: res };
          }
          case 'save_ai_config': {
            const res = await agent.saveComicStoryboardConfig(payload);
            return { content: jsonText(res), details: res };
          }
          case 'plan_storyboard': {
            const res = await agent.planComicStoryboard(payload);
            return { content: jsonText(res), details: res };
          }
          case 'page_command': {
            const cmd = text(args.command).trim();
            if (!cmd) throw new Error('page_command 必须提供 command');
            const res = await requirePage(cmd, payload);
            return { content: jsonText(res), details: res };
          }
          default:
            throw new Error('不支持的漫画工坊操作');
        }
      },
    },
    {
      name: 'query_creation_footprint',
      label: '读取创作足迹与统计',
      description: '只读查询工坊的创作足迹统计、足迹图墙、资产使用统计、画师生成频次与周期分布。',
      parameters: Type.Object({
        action: Type.Union([Type.Literal('history_stats'), Type.Literal('footprint_gallery'), Type.Literal('usage_stats'), Type.Literal('usage_assets'), Type.Literal('artist_usage')]),
        days: Type.Optional(Type.Integer({ minimum: 1, maximum: 3650 })),
        from: Type.Optional(Type.Number()),
        to: Type.Optional(Type.Number()),
        page: Type.Optional(Type.Integer({ minimum: 0 })),
        pageSize: Type.Optional(Type.Integer({ minimum: 1, maximum: 60 })),
        assetType: Type.Optional(Type.String()),
        query: Type.Optional(Type.String()),
      }),
      execute: async (_id, args) => {
        const params = new URLSearchParams();
        if (Number.isFinite(args.days)) params.set('days', String(Math.floor(args.days)));
        if (Number.isFinite(args.from)) params.set('from', String(Math.floor(args.from)));
        if (Number.isFinite(args.to)) params.set('to', String(Math.floor(args.to)));
        if (Number.isFinite(args.page)) params.set('page', String(Math.floor(args.page)));
        if (Number.isFinite(args.pageSize)) params.set('pageSize', String(Math.floor(clamp(args.pageSize, 1, 60, 20))));
        if (args.assetType) params.set('type', text(args.assetType).slice(0, 60));
        if (args.query) params.set('q', text(args.query).slice(0, 200));
        const qs = params.toString() ? `?${params}` : '';
        const endpoints = {
          history_stats: `/api/local-history/stats${qs}`,
          footprint_gallery: `/api/local-history/footprint-gallery${qs}`,
          usage_stats: `/api/local-usage/stats${qs}`,
          usage_assets: `/api/local-usage/assets${qs}`,
          artist_usage: `/api/artist-usage${qs}`,
        };
        const res = await readProject(endpoints[args.action]);
        return { content: jsonText(res), details: res };
      },
    },
    {
      name: 'browse_external_galleries',
      label: '浏览外部素材站（Danbooru/Pixiv/法典）',
      description: '浏览 Danbooru 帖子与封面、Pixiv 连接状态/推荐流/收藏（收藏/取消收藏需确认）、所长法典（Codex）词条检索，并可将选定素材条目导入收藏库。',
      parameters: Type.Object({
        action: Type.Union([
          Type.Literal('danbooru_posts'), Type.Literal('danbooru_covers'),
          Type.Literal('pixiv_status'), Type.Literal('pixiv_feed'), Type.Literal('pixiv_bookmark'), Type.Literal('pixiv_unbookmark'),
          Type.Literal('codex_search'), Type.Literal('import_to_inspiration'),
        ]),
        query: Type.Optional(Type.String({ description: 'Danbooru tags / Pixiv 搜索词 / 所长法典关键词' })),
        category: Type.Optional(Type.String({ description: 'Pixiv feed 类型（ranking/bookmarks/following/recommended/search）或所长法典分类' })),
        tags: Type.Optional(Type.Array(Type.String(), { maxItems: 20 })),
        illustId: Type.Optional(Type.String()),
        restrict: Type.Optional(Type.Union([Type.Literal('public'), Type.Literal('private')])),
        page: Type.Optional(Type.Integer({ minimum: 1, maximum: 500 })),
        limit: Type.Optional(Type.Integer({ minimum: 1, maximum: 50 })),
        payload: Type.Optional(Type.Record(Type.String(), Type.Unknown(), { description: 'import_to_inspiration 所需 title/prompt/negativePrompt/sourceType/sourceId/sourceUrl/tags' })),
      }),
      execute: async (_id, args) => {
        const limit = Math.floor(clamp(args.limit, 1, 50, 20));
        const page = Math.floor(clamp(args.page, 1, 500, 1));
        switch (args.action) {
          case 'danbooru_posts': {
            const params = new URLSearchParams({ page: String(page), limit: String(limit) });
            if (text(args.query).trim()) params.set('tags', text(args.query).trim().slice(0, 300));
            const res = await readProject(`/api/danbooru/posts?${params}`);
            return { content: jsonText(res), details: res };
          }
          case 'danbooru_covers': {
            const tags = Array.isArray(args.tags) ? args.tags.slice(0, 20).map(item => text(item).trim()).filter(Boolean) : [];
            if (!tags.length) throw new Error('查询 Danbooru 封面需要提供 tags 数组');
            const res = await readProject('/api/danbooru/covers', { method: 'POST', body: { tags } });
            return { content: jsonText(res), details: res };
          }
          case 'pixiv_status': {
            const res = await readGateway('/api/pixiv/status');
            return { content: jsonText(res), details: res };
          }
          case 'pixiv_feed': {
            const params = new URLSearchParams();
            if (args.category) params.set('tab', text(args.category).slice(0, 40));
            if (text(args.query).trim()) params.set('q', text(args.query).trim().slice(0, 200));
            params.set('page', String(page));
            params.set('limit', String(limit));
            const res = await readGateway(`/api/pixiv/feed?${params}`);
            return { content: jsonText(res), details: res };
          }
          case 'pixiv_bookmark':
          case 'pixiv_unbookmark': {
            const illustId = text(args.illustId).trim().slice(0, 60);
            if (!illustId) throw new Error('Pixiv 收藏操作必须提供 illustId');
            return pending(args.action, illustId, args.action === 'pixiv_bookmark' ? `在 Pixiv 收藏作品 ${illustId}？` : `取消 Pixiv 作品 ${illustId} 的收藏？`, '将通过本地已连接的 Pixiv 账号修改远端收藏状态。', { illustId, restrict: args.restrict === 'private' ? 'private' : 'public' });
          }
          case 'codex_search': {
            const data = await readGateway('/api/codex/data');
            const q = text(args.query).trim().toLowerCase();
            const cat = text(args.category).trim().toLowerCase();
            const rows = Array.isArray(data?.items) ? data.items : Array.isArray(data) ? data : Object.values(data || {}).flat().filter(Boolean);
            const matched = rows.filter(item => {
              const str = JSON.stringify(item).toLowerCase();
              if (q && !str.includes(q)) return false;
              if (cat && !str.includes(cat)) return false;
              return true;
            });
            const start = (page - 1) * limit;
            const res = { total: matched.length, page, limit, items: matched.slice(start, start + limit), nextPage: start + limit < matched.length ? page + 1 : null };
            return { content: jsonText(res), details: res };
          }
          case 'import_to_inspiration': {
            const p = args.payload && typeof args.payload === 'object' ? args.payload : {};
            const title = text(p.title || args.query || '外部素材收藏').trim().slice(0, 160);
            const now = Date.now();
            const body = {
              id: operationId(['external_inspiration', p]),
              title,
              prompt: text(p.prompt),
              negativePrompt: text(p.negativePrompt),
              tags: Array.isArray(p.tags) ? p.tags.slice(0, 40).map(v => text(v).slice(0, 80)) : [text(p.sourceType || 'external')],
              sourceType: text(p.sourceType || 'external').slice(0, 40),
              sourceId: text(p.sourceId).slice(0, 120) || undefined,
              sourceUrl: text(p.sourceUrl).slice(0, 500) || undefined,
              ...(typeof p.imageUrl === 'string' && p.imageUrl ? { imageUrl: p.imageUrl } : {}),
              createdAt: now,
              updatedAt: now,
            };
            const res = await readProject('/api/inspirations', { method: 'POST', body });
            changed('inspirations');
            return { content: jsonText({ ok: true, id: res.id || body.id, title }), details: res };
          }
          default:
            throw new Error('不支持的外部素材站操作');
        }
      },
    },
    {
      name: 'manage_content_roll',
      label: '管理一键内容 Roll 与提示词库关联',
      description: '控制提示词库「一键内容 Roll」（读取状态、按 16 类用途抽取/单栏重抽/锁定/填入实验室/存组合/转风格串），以及管理提示词库封面模板、词条↔历史关联反查与重建、提示词库独立标签集、创建原文或组合记录。',
      parameters: Type.Object({
        action: Type.Union([
          Type.Literal('get_roll_state'), Type.Literal('draw'), Type.Literal('reroll_slot'), Type.Literal('toggle_lock'),
          Type.Literal('apply_to_lab'), Type.Literal('save_combination'), Type.Literal('convert_to_chain'),
          Type.Literal('get_cover_template'), Type.Literal('save_cover_template'),
          Type.Literal('list_links_summary'), Type.Literal('list_link_images'), Type.Literal('rebuild_links'),
          Type.Literal('list_tags'), Type.Literal('save_tags'),
          Type.Literal('create_original'), Type.Literal('create_combination'),
        ]),
        slotId: Type.Optional(Type.String()),
        itemId: Type.Optional(Type.String()),
        name: Type.Optional(Type.String()),
        tags: Type.Optional(Type.Array(Type.String(), { maxItems: 500 })),
        payload: Type.Optional(Type.Record(Type.String(), Type.Unknown())),
      }),
      execute: async (_id, args) => {
        const payload = args.payload && typeof args.payload === 'object' ? args.payload : {};
        if (args.action === 'get_roll_state') {
          const res = await requirePage('read_content_roll_state', {});
          return { content: jsonText(res), details: res };
        }
        if (['draw', 'reroll_slot', 'toggle_lock', 'apply_to_lab', 'save_combination', 'convert_to_chain'].includes(args.action)) {
          const res = await requirePage('content_roll_command', { action: args.action, ...(args.slotId ? { slotId: args.slotId } : {}), ...(args.name ? { name: args.name } : {}), ...payload });
          if (['save_combination', 'convert_to_chain'].includes(args.action)) changed('chains');
          return { content: jsonText(res), details: res };
        }
        switch (args.action) {
          case 'get_cover_template': {
            const res = await readProject('/api/prompt-library-cover-data');
            return { content: jsonText(res), details: res };
          }
          case 'save_cover_template': {
            const res = await readProject('/api/prompt-library-cover-data', { method: 'POST', body: payload });
            return { content: jsonText(res), details: res };
          }
          case 'list_links_summary': {
            const res = await readProject('/api/prompt-library-links/summary');
            return { content: jsonText(res), details: res };
          }
          case 'list_link_images': {
            const itemId = text(args.itemId).trim().slice(0, 200);
            if (!itemId) throw new Error('查询关联历史图必须提供 itemId');
            const res = await readProject(`/api/prompt-library-links/images?itemId=${encodeURIComponent(itemId)}`);
            return { content: jsonText(res), details: res };
          }
          case 'rebuild_links': {
            const res = await readProject('/api/prompt-library-links/rebuild', { method: 'POST', body: payload });
            return { content: jsonText(res), details: res };
          }
          case 'list_tags': {
            const res = await readProject('/api/prompt-library-tags');
            return { content: jsonText(res), details: res };
          }
          case 'save_tags': {
            const tags = Array.isArray(args.tags) ? args.tags.map(v => text(v).trim()).filter(Boolean) : Array.isArray(payload.tags) ? payload.tags : [];
            const res = await readProject('/api/prompt-library-tags', { method: 'PUT', body: { tags } });
            return { content: jsonText(res), details: res };
          }
          case 'create_original': {
            const name = text(args.name || payload.name).trim().slice(0, 160);
            if (!name) throw new Error('创建提示词原文必须提供 name');
            const body = {
              id: operationId(['create_prompt_original', name, payload]),
              type: 'preset',
              name,
              description: text(payload.description).slice(0, 1000),
              basePrompt: text(payload.prompt || payload.basePrompt),
              negativePrompt: text(payload.negativePrompt),
              tags: Array.isArray(args.tags) ? args.tags.slice(0, 20) : [],
              modules: [],
              variableValues: { subject: '' },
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
              type: 'preset',
              name,
              description: text(payload.description).slice(0, 1000),
              basePrompt: text(payload.prompt || payload.basePrompt),
              negativePrompt: text(payload.negativePrompt),
              tags: Array.isArray(args.tags) ? args.tags.slice(0, 20) : [],
              modules: [],
              variableValues: { subject: '' },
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
    {
      name: 'manage_artists_and_roll',
      label: '管理画师库与 Roll 串配置',
      description: '搜索本地画师词库、读写画师收藏与屏蔽列表（blocklist）、读写画师样张模板、查询公共画师样张包，以及新建/编辑/删除 Roll 串记录与 Roll 预设。删除操作必须确认。',
      parameters: Type.Object({
        action: Type.Union([
          Type.Literal('search_artists'), Type.Literal('get_artist_favorites'), Type.Literal('set_artist_favorite'),
          Type.Literal('get_blocklist'), Type.Literal('set_blocklist'),
          Type.Literal('get_sample_template'), Type.Literal('save_sample_template'),
          Type.Literal('list_sample_packs'), Type.Literal('lookup_sample_pack'),
          Type.Literal('create_roll_experiment'), Type.Literal('update_roll_experiment'), Type.Literal('delete_roll_experiment'),
          Type.Literal('list_roll_presets'), Type.Literal('create_roll_preset'), Type.Literal('update_roll_preset'), Type.Literal('delete_roll_preset'),
        ]),
        query: Type.Optional(Type.String()),
        tag: Type.Optional(Type.String()),
        pack: Type.Optional(Type.String()),
        id: Type.Optional(Type.String()),
        name: Type.Optional(Type.String()),
        favorite: Type.Optional(Type.Boolean()),
        artists: Type.Optional(Type.Array(Type.String(), { maxItems: 5000 })),
        limit: Type.Optional(Type.Integer({ minimum: 1, maximum: 50 })),
        payload: Type.Optional(Type.Record(Type.String(), Type.Unknown())),
        reason: Type.Optional(Type.String()),
      }),
      execute: async (_id, args) => {
        const id = text(args.id).trim().slice(0, 200);
        const encoded = encodeURIComponent(id);
        const payload = args.payload && typeof args.payload === 'object' ? args.payload : {};
        switch (args.action) {
          case 'search_artists': {
            const q = text(args.query || args.tag).trim();
            const limit = Math.floor(clamp(args.limit, 1, 50, 20));
            const rawTags = await agent.searchTags(q || 'artist:', limit * 2);
            const artists = (Array.isArray(rawTags) ? rawTags : [])
              .filter(item => item.category === 1 || String(item.tag || '').startsWith('artist:'))
              .slice(0, limit);
            let blocklist = [];
            try { const bl = await readProject('/api/style-roll/blocklist'); blocklist = Array.isArray(bl?.artists) ? bl.artists : []; } catch { /* 忽略 */ }
            const blockedSet = new Set(blocklist.map(v => String(v).toLowerCase()));
            const res = {
              query: q,
              count: artists.length,
              items: artists.map(item => ({ ...item, blocked: blockedSet.has(String(item.tag || '').toLowerCase()) })),
            };
            return { content: jsonText(res), details: res };
          }
          case 'get_artist_favorites': {
            const res = await requirePage('list_artist_favorites', {});
            return { content: jsonText(res), details: res };
          }
          case 'set_artist_favorite': {
            const tag = text(args.tag || args.query).trim();
            if (!tag) throw new Error('设置画师收藏必须提供 tag');
            const res = await requirePage('artist_favorites_command', { action: args.favorite === false ? 'remove' : 'add', tag });
            return { content: jsonText(res), details: res };
          }
          case 'get_blocklist': {
            const res = await readProject('/api/style-roll/blocklist');
            return { content: jsonText(res), details: res };
          }
          case 'set_blocklist': {
            const artists = Array.isArray(args.artists) ? args.artists.map(v => text(v).trim()).filter(Boolean) : Array.isArray(payload.artists) ? payload.artists : [];
            const res = await readProject('/api/style-roll/blocklist', { method: 'PUT', body: { artists } });
            changed('style_roll');
            return { content: jsonText(res), details: res };
          }
          case 'get_sample_template': {
            const res = await readProject('/api/artist-sample-data');
            return { content: jsonText(res), details: res };
          }
          case 'save_sample_template': {
            const res = await readProject('/api/artist-sample-data', { method: 'POST', body: payload });
            return { content: jsonText(res), details: res };
          }
          case 'list_sample_packs': {
            const res = await readGateway('/api/artist-samples/status');
            return { content: jsonText(res), details: res };
          }
          case 'lookup_sample_pack': {
            const tag = text(args.tag || args.query).trim();
            if (!tag) throw new Error('查询公共样张必须提供画师 tag');
            const params = new URLSearchParams({ tag });
            if (args.pack) params.set('pack', text(args.pack).slice(0, 60));
            const res = await readGateway(`/api/artist-samples/lookup?${params}`);
            return { content: jsonText(res), details: res };
          }
          case 'create_roll_experiment': {
            const res = await readProject('/api/style-roll', { method: 'POST', body: { ...payload, ...(args.name ? { name: text(args.name).slice(0, 160) } : {}) } });
            changed('style_roll');
            return { content: jsonText(res), details: res };
          }
          case 'update_roll_experiment': {
            if (!id) throw new Error('更新 Roll 记录必须提供 id');
            const res = await readProject(`/api/style-roll/${encoded}`, { method: 'PUT', body: { ...payload, ...(args.name ? { name: text(args.name).slice(0, 160) } : {}) } });
            changed('style_roll');
            return { content: jsonText(res), details: res };
          }
          case 'delete_roll_experiment': {
            if (!id) throw new Error('删除 Roll 记录必须提供 id');
            return pending('delete_roll_experiment', id, `删除 Roll 串记录「${text(args.name || id).slice(0, 100)}」？`, [text(args.reason), '确认后将移除该 Roll 记录及未保存候选。'].filter(Boolean).join('\n'), { id });
          }
          case 'list_roll_presets': {
            const res = await readProject('/api/style-roll/presets');
            return { content: jsonText(res), details: res };
          }
          case 'create_roll_preset': {
            const res = await readProject('/api/style-roll/presets', { method: 'POST', body: { ...payload, ...(args.name ? { name: text(args.name).slice(0, 120) } : {}) } });
            changed('style_roll');
            return { content: jsonText(res), details: res };
          }
          case 'update_roll_preset': {
            if (!id) throw new Error('更新 Roll 预设必须提供 id');
            const res = await readProject(`/api/style-roll/presets/${encoded}`, { method: 'PUT', body: { ...payload, ...(args.name ? { name: text(args.name).slice(0, 120) } : {}) } });
            changed('style_roll');
            return { content: jsonText(res), details: res };
          }
          case 'delete_roll_preset': {
            if (!id) throw new Error('删除 Roll 预设必须提供 id');
            return pending('delete_roll_preset', id, `删除 Roll 预设「${text(args.name || id).slice(0, 100)}」？`, [text(args.reason), '确认后将删除该 Roll 预设。'].filter(Boolean).join('\n'), { id });
          }
          default:
            throw new Error('不支持的画师/Roll 串操作');
        }
      },
    },
    {
      name: 'manage_history_actions',
      label: '管理生成历史详情与状态',
      description: '按 ID 读取单条活动历史的完整文本元数据（纯文字模型可用，支持分段续读）、标星/取消收藏历史图、绑定/解除历史来源风格串，或请求一键清空回收站（高危需确认）。',
      parameters: Type.Object({
        action: Type.Union([Type.Literal('get_detail'), Type.Literal('set_favorite'), Type.Literal('link_source'), Type.Literal('unlink_source'), Type.Literal('purge_recycle_bin_all')]),
        id: Type.Optional(Type.String()),
        ids: Type.Optional(Type.Array(Type.String(), { maxItems: 200 })),
        favorite: Type.Optional(Type.Boolean()),
        sourceChainId: Type.Optional(Type.String()),
        sourceChainName: Type.Optional(Type.String()),
        sourceChainType: Type.Optional(Type.String()),
        field: Type.Optional(Type.String()),
        offset: Type.Optional(Type.Integer({ minimum: 0 })),
        limit: Type.Optional(Type.Integer({ minimum: 1, maximum: 3000 })),
        reason: Type.Optional(Type.String()),
      }),
      execute: async (_id, args) => {
        switch (args.action) {
          case 'get_detail': {
            const id = text(args.id).trim().slice(0, 200);
            if (!id) throw new Error('读取历史详情必须提供 id');
            const item = await findHistory(id);
            if (!item) throw new Error('找不到指定的活动历史条目');
            const res = readPromptLibraryChain(item, args);
            return { content: jsonText(res), details: res };
          }
          case 'set_favorite': {
            const ids = Array.isArray(args.ids) && args.ids.length ? args.ids.map(v => text(v).trim()).filter(Boolean) : (text(args.id).trim() ? [text(args.id).trim()] : []);
            if (!ids.length) throw new Error('标星操作必须提供 id 或 ids');
            const res = await readProject('/api/local-history/favorites', { method: 'POST', body: { ids, favorite: args.favorite !== false } });
            changed('history');
            return { content: jsonText(res), details: res };
          }
          case 'link_source': {
            const ids = Array.isArray(args.ids) && args.ids.length ? args.ids.map(v => text(v).trim()).filter(Boolean) : (text(args.id).trim() ? [text(args.id).trim()] : []);
            const sourceChainId = text(args.sourceChainId).trim().slice(0, 200);
            if (!ids.length || !sourceChainId) throw new Error('绑定历史来源必须提供历史 id/ids 和 sourceChainId');
            const res = await readProject('/api/local-history/link-source', {
              method: 'POST',
              body: {
                ids,
                sourceChainId,
                ...(args.sourceChainName ? { sourceChainName: text(args.sourceChainName).slice(0, 160) } : {}),
                ...(args.sourceChainType ? { sourceChainType: text(args.sourceChainType).slice(0, 40) } : {}),
              },
            });
            changed('history');
            return { content: jsonText(res), details: res };
          }
          case 'unlink_source': {
            const ids = Array.isArray(args.ids) && args.ids.length ? args.ids.map(v => text(v).trim()).filter(Boolean) : (text(args.id).trim() ? [text(args.id).trim()] : []);
            if (!ids.length) throw new Error('解绑历史来源必须提供 id 或 ids');
            const res = await readProject('/api/local-history/unlink-source', { method: 'POST', body: { ids } });
            changed('history');
            return { content: jsonText(res), details: res };
          }
          case 'purge_recycle_bin_all': {
            const bin = await readProject('/api/local-history/recycle-bin?page=0&pageSize=1');
            const count = Number(bin?.count || 0);
            if (!count) return { content: jsonText({ ok: true, count: 0, note: '回收站当前为空，无需清空' }) };
            return pending('purge_recycle_bin_all', '', `永久清空回收站全部 ${count} 条历史？`, [text(args.reason), `将永久删除回收站中的全部 ${count} 条历史记录与原图文件，不可恢复。`].filter(Boolean).join('\n'), { expectedCount: count });
          }
          default:
            throw new Error('不支持的历史操作');
        }
      },
    },
    {
      name: 'manage_chains_and_inspirations',
      label: '风格串/角色/收藏高级管理',
      description: '风格串批量删除（需确认）、相似度查重、本机/收藏设封面、.naia 数据导出与导入、来源声明编辑；角色库多版本变体查询与内置角色覆写；收藏库批量更新/批量删除（需确认）、使用计数与独立收藏标签。',
      parameters: Type.Object({
        action: Type.Union([
          Type.Literal('bulk_delete_chains'), Type.Literal('find_duplicate_chains'),
          Type.Literal('set_chain_cover_from_local'), Type.Literal('set_chain_cover_from_inspiration'),
          Type.Literal('export_naia'), Type.Literal('import_naia'), Type.Literal('update_style_bundle_sources'),
          Type.Literal('get_character_variants'), Type.Literal('upsert_character_override'),
          Type.Literal('bulk_update_inspirations'), Type.Literal('bulk_delete_inspirations'), Type.Literal('record_inspiration_use'),
          Type.Literal('list_collection_tags'), Type.Literal('save_collection_tags'),
        ]),
        id: Type.Optional(Type.String()),
        ids: Type.Optional(Type.Array(Type.String(), { maxItems: 200 })),
        path: Type.Optional(Type.String({ description: '本机图片路径（set_chain_cover_from_local）' })),
        inspirationId: Type.Optional(Type.String()),
        query: Type.Optional(Type.String()),
        threshold: Type.Optional(Type.Number({ minimum: 0.3, maximum: 1 })),
        tags: Type.Optional(Type.Array(Type.String(), { maxItems: 500 })),
        payload: Type.Optional(Type.Record(Type.String(), Type.Unknown())),
        reason: Type.Optional(Type.String()),
      }),
      execute: async (_id, args) => {
        const id = text(args.id).trim().slice(0, 200);
        const ids = Array.isArray(args.ids) ? [...new Set(args.ids.map(v => text(v).trim()).filter(Boolean))] : [];
        const payload = args.payload && typeof args.payload === 'object' ? args.payload : {};
        switch (args.action) {
          case 'bulk_delete_chains': {
            if (!ids.length) throw new Error('批量删除风格串必须提供 ids');
            return pending('bulk_delete_chains', '', `批量删除 ${ids.length} 条风格串/角色记录？`, [text(args.reason), `确认后将删除选定的 ${ids.length} 条记录，不可撤销。`].filter(Boolean).join('\n'), { ids });
          }
          case 'find_duplicate_chains': {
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
            const res = { checked: tokenized.length, threshold, duplicatePairs: pairs };
            return { content: jsonText(res), details: res };
          }
          case 'set_chain_cover_from_local': {
            if (!id || !text(args.path).trim()) throw new Error('从本机图片设封面必须提供 chain id 与 path');
            const loaded = await agent.localImages.readImage({ sessionId: project?.agentSessionId, keyHash: project?.keyHash || '' }, text(args.path).trim(), maxImageBytes);
            const mime = ['image/png', 'image/jpeg', 'image/webp'].includes(loaded.mimeType) ? loaded.mimeType : 'image/png';
            await readProject(`/api/chains/${encodeURIComponent(id)}`, { method: 'PUT', body: { previewImage: `data:${mime};base64,${loaded.buffer.toString('base64')}` } });
            changed('chains');
            return { content: jsonText({ ok: true, id, source: 'local' }) };
          }
          case 'set_chain_cover_from_inspiration': {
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
            const res = { format: 'naia-v1', exportedAt: Date.now(), count: chains.length, items: chains };
            return { content: jsonText(res), details: res };
          }
          case 'import_naia': {
            const incoming = Array.isArray(payload.items) ? payload.items : payload.item ? [payload.item] : [];
            if (!incoming.length) throw new Error('导入 .naia 必须提供 payload.items 数组');
            const created = [];
            for (const entry of incoming.slice(0, 30)) {
              if (!entry || typeof entry !== 'object' || !text(entry.name).trim()) continue;
              const body = {
                id: randomBytes(16).toString('hex'),
                type: entry.type || 'style',
                name: text(entry.name).slice(0, 160),
                description: text(entry.description).slice(0, 2000),
                basePrompt: text(entry.basePrompt),
                negativePrompt: text(entry.negativePrompt),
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
            const nextParams = { ...(chain?.params || {}), _styleBundleSources: payload.sources ?? [] };
            await readProject(`/api/chains/${encodeURIComponent(id)}`, { method: 'PUT', body: { params: nextParams } });
            changed('chains');
            return { content: jsonText({ ok: true, id, updated: ['params._styleBundleSources'] }) };
          }
          case 'get_character_variants': {
            const q = text(args.query || args.id).trim().toLowerCase();
            const all = listItems(await readProject('/api/chains')).filter(item => item.type === 'character');
            const matched = all.filter(item => !q || String(item.name || '').toLowerCase().includes(q) || String(item.params?._characterCatalogTag || '').toLowerCase().includes(q));
            const res = {
              total: matched.length,
              items: matched.slice(0, 50).map(item => ({
                id: item.id, name: item.name, basePrompt: text(item.basePrompt).slice(0, 300),
                catalogTag: item.params?._characterCatalogTag || null,
                variantGroup: item.params?._characterVariantGroup || null,
                tags: item.tags || [],
              })),
            };
            return { content: jsonText(res), details: res };
          }
          case 'upsert_character_override': {
            const catalogTag = text(payload.catalogTag || args.query).trim();
            if (!catalogTag) throw new Error('设置内置角色个人覆写必须提供 payload.catalogTag');
            const all = listItems(await readProject('/api/chains')).filter(item => item.type === 'character');
            const existing = all.find(item => item.params?._characterCatalogTag === catalogTag);
            const body = {
              type: 'character',
              name: text(payload.name || catalogTag).slice(0, 160),
              description: text(payload.description).slice(0, 1000),
              basePrompt: text(payload.prompt || payload.basePrompt),
              negativePrompt: text(payload.negativePrompt),
              tags: [...new Set(['__character_catalog__', ...(Array.isArray(payload.tags) ? payload.tags : [])])],
              modules: [],
              variableValues: { subject: '' },
              params: { ...(existing?.params || {}), ...(payload.params && typeof payload.params === 'object' ? payload.params : {}), _characterCatalogTag: catalogTag },
            };
            const res = existing
              ? await readProject(`/api/chains/${encodeURIComponent(existing.id)}`, { method: 'PUT', body })
              : await readProject('/api/chains', { method: 'POST', body: { id: operationId(['char_override', catalogTag]), ...body } });
            changed('chains');
            return { content: jsonText({ ok: true, id: existing?.id || res.id, catalogTag, updated: Boolean(existing) }) };
          }
          case 'bulk_update_inspirations': {
            if (!ids.length) throw new Error('批量更新收藏必须提供 ids');
            const res = await readProject('/api/inspirations/bulk-update', { method: 'POST', body: { ids, ...payload } });
            changed('inspirations');
            return { content: jsonText(res), details: res };
          }
          case 'bulk_delete_inspirations': {
            if (!ids.length) throw new Error('批量删除收藏必须提供 ids');
            return pending('bulk_delete_inspirations', '', `批量删除 ${ids.length} 条精选收藏？`, [text(args.reason), `确认后将永久删除选定的 ${ids.length} 条收藏记录。`].filter(Boolean).join('\n'), { ids });
          }
          case 'record_inspiration_use': {
            if (!id) throw new Error('记录收藏使用次数必须提供 id');
            const res = await readProject(`/api/inspirations/${encodeURIComponent(id)}/use`, { method: 'POST', body: {} });
            changed('inspirations');
            return { content: jsonText(res), details: res };
          }
          case 'list_collection_tags': {
            const res = await readProject('/api/collection-tags');
            return { content: jsonText(res), details: res };
          }
          case 'save_collection_tags': {
            const tags = Array.isArray(args.tags) ? args.tags.map(v => text(v).trim()).filter(Boolean) : Array.isArray(payload.tags) ? payload.tags : [];
            const res = await readProject('/api/collection-tags', { method: 'PUT', body: { tags } });
            return { content: jsonText(res), details: res };
          }
          default:
            throw new Error('不支持的风格串/收藏管理操作');
        }
      },
    },
    {
      name: 'manage_reference_assets',
      label: 'Vibe 与精准参考高级管理',
      description: '导入/导出 .naiv4vibe 资产、查询 Vibe/精准参考被哪些风格串引用、删除单个 Vibe 编码变体（需确认）、读写精准参考多模式归属（character/style/costume/character_style），以及永久清理已归档参考资产（需确认）。',
      parameters: Type.Object({
        action: Type.Union([
          Type.Literal('get_vibe_references'), Type.Literal('get_character_reference_references'),
          Type.Literal('export_vibes'), Type.Literal('import_vibes'),
          Type.Literal('delete_vibe_encoding'), Type.Literal('get_reference_modes'), Type.Literal('set_reference_modes'),
          Type.Literal('purge_archived_references'),
        ]),
        id: Type.Optional(Type.String()),
        encodingId: Type.Optional(Type.String()),
        ids: Type.Optional(Type.Array(Type.String(), { maxItems: 50 })),
        kind: Type.Optional(Type.Union([Type.Literal('vibe'), Type.Literal('character_reference')])),
        modes: Type.Optional(Type.Array(Type.Union([Type.Literal('character'), Type.Literal('style'), Type.Literal('costume'), Type.Literal('character_style')]))),
        payload: Type.Optional(Type.Record(Type.String(), Type.Unknown())),
        reason: Type.Optional(Type.String()),
      }),
      execute: async (_id, args) => {
        const id = text(args.id).trim().slice(0, 200);
        const encoded = encodeURIComponent(id);
        const payload = args.payload && typeof args.payload === 'object' ? args.payload : {};
        switch (args.action) {
          case 'get_vibe_references': {
            if (!id) throw new Error('查询 Vibe 引用必须提供 id');
            const res = await readProject(`/api/vibes/${encoded}/references`);
            return { content: jsonText(res), details: res };
          }
          case 'get_character_reference_references': {
            if (!id) throw new Error('查询精准参考引用必须提供 id');
            const res = await readProject(`/api/character-references/${encoded}/references`);
            return { content: jsonText(res), details: res };
          }
          case 'export_vibes': {
            const ids = Array.isArray(args.ids) && args.ids.length ? args.ids : (id ? [id] : []);
            if (!ids.length) throw new Error('导出 Vibe 必须提供 id 或 ids');
            const res = await readProject('/api/vibes/export', { method: 'POST', body: { ids, ...payload } });
            return { content: jsonText(res), details: res };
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
            const res = id ? { id, modes: modes[id] || [] } : { revision: state?.revision ?? 0, modes };
            return { content: jsonText(res), details: res };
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
      name: 'manage_sillytavern_sync',
      label: '管理酒馆同步（插图8/柏宝绘）',
      description: '查看和配置 SillyTavern 插图8（st-chatu8）与柏宝绘（st-baibai）桥接状态、同步偏好、历史扫描导入、手动同步及扩展安装（同步写入与安装扩展需确认）。',
      parameters: Type.Object({
        bridge: Type.Union([Type.Literal('st-chatu8'), Type.Literal('st-baibai')]),
        action: Type.Union([Type.Literal('get_status'), Type.Literal('get_preferences'), Type.Literal('set_preferences'), Type.Literal('scan_history'), Type.Literal('sync_now'), Type.Literal('install_extension')]),
        payload: Type.Optional(Type.Record(Type.String(), Type.Unknown())),
        reason: Type.Optional(Type.String()),
      }),
      execute: async (_id, args) => {
        const bridge = args.bridge === 'st-baibai' ? 'st-baibai' : 'st-chatu8';
        const payload = args.payload && typeof args.payload === 'object' ? args.payload : {};
        switch (args.action) {
          case 'get_status': {
            const res = await readGateway(`/api/integrations/${bridge}/status`);
            return { content: jsonText(res), details: res };
          }
          case 'get_preferences': {
            const res = await readGateway(`/api/${bridge}/preferences`);
            return { content: jsonText(res), details: res };
          }
          case 'set_preferences': {
            const res = await readGateway(`/api/${bridge}/preferences`, { method: 'POST', body: payload });
            return { content: jsonText(res), details: res };
          }
          case 'scan_history': {
            const res = await readGateway(`/api/integrations/${bridge}/history/scan`, { method: 'POST', body: {} });
            changed('history');
            return { content: jsonText(res), details: res };
          }
          case 'sync_now': {
            return pending('sillytavern_sync_now', bridge, `立即向 ${bridge} 执行同步？`, [text(args.reason), '确认后将把当前配置/画师清单同步到酒馆插件。'].filter(Boolean).join('\n'), { bridge, payload });
          }
          case 'install_extension': {
            return pending('sillytavern_install_extension', bridge, `在酒馆目录安装 NAI Atelier 桥接扩展？`, [text(args.reason), '确认后将向指定的 SillyTavern 目录写入扩展文件。'].filter(Boolean).join('\n'), { bridge, payload });
          }
          default:
            throw new Error('不支持的酒馆同步操作');
        }
      },
    },
    {
      name: 'manage_appearance_and_presets',
      label: '外观预设与 AI 整理工具',
      description: '管理共享外观预设 CRUD 与应用、读取 AI 整理预设，并可调用工坊内置单次 AI 能力（提示词分类 classify_prompts、整理 tidy_prompt、提取候选 extract_candidates、生成词库条/套组、读写词库系统提示词）。',
      parameters: Type.Object({
        action: Type.Union([
          Type.Literal('list_appearance_presets'), Type.Literal('save_appearance_preset'), Type.Literal('delete_appearance_preset'), Type.Literal('apply_appearance_preset'),
          Type.Literal('list_tidy_presets'), Type.Literal('classify_prompts'), Type.Literal('tidy_prompt'), Type.Literal('extract_candidates'),
          Type.Literal('get_library_prompts'), Type.Literal('preview_library_prompt'), Type.Literal('save_library_prompts'),
          Type.Literal('generate_library_prompt'), Type.Literal('generate_library_bundle'),
        ]),
        id: Type.Optional(Type.String()),
        name: Type.Optional(Type.String()),
        payload: Type.Optional(Type.Record(Type.String(), Type.Unknown())),
        reason: Type.Optional(Type.String()),
      }),
      execute: async (_id, args) => {
        const id = text(args.id).trim().slice(0, 200);
        const payload = args.payload && typeof args.payload === 'object' ? args.payload : {};
        switch (args.action) {
          case 'list_appearance_presets': {
            const res = await readProject('/api/appearance-presets');
            return { content: jsonText(res), details: res };
          }
          case 'save_appearance_preset': {
            const res = id
              ? await readProject(`/api/appearance-presets/${encodeURIComponent(id)}`, { method: 'PUT', body: { ...payload, ...(args.name ? { name: text(args.name).slice(0, 120) } : {}) } })
              : await readProject('/api/appearance-presets', { method: 'POST', body: { ...payload, ...(args.name ? { name: text(args.name).slice(0, 120) } : {}) } });
            return { content: jsonText(res), details: res };
          }
          case 'delete_appearance_preset': {
            if (!id) throw new Error('删除外观预设必须提供 id');
            return pending('delete_appearance_preset', id, `删除外观预设「${text(args.name || id).slice(0, 100)}」？`, [text(args.reason), '确认后将从共享外观预设中删除该方案。'].filter(Boolean).join('\n'), { id });
          }
          case 'apply_appearance_preset': {
            const res = await requirePage('appearance_preset_command', { action: 'apply', ...(id ? { id } : {}), ...payload });
            return { content: jsonText(res), details: res };
          }
          case 'list_tidy_presets': {
            const res = await requirePage('tidy_presets_command', { action: 'list' });
            return { content: jsonText(res), details: res };
          }
          case 'classify_prompts': {
            const res = await agent.classifyPrompts(payload, { requestJson: readProject });
            return { content: jsonText(res), details: res };
          }
          case 'tidy_prompt': {
            const res = await agent.tidyPrompt(payload);
            return { content: jsonText(res), details: res };
          }
          case 'extract_candidates': {
            const res = await agent.extractCandidates(payload);
            return { content: jsonText(res), details: res };
          }
          case 'get_library_prompts': {
            const res = agent.getLibraryPrompts();
            return { content: jsonText(res), details: res };
          }
          case 'preview_library_prompt': {
            const res = agent.previewLibrarySystemPrompt(payload);
            return { content: jsonText(res), details: res };
          }
          case 'save_library_prompts': {
            const res = await agent.saveLibraryPrompts(payload);
            return { content: jsonText(res), details: res };
          }
          case 'generate_library_prompt': {
            const res = await agent.generateLibraryPrompt(payload);
            return { content: jsonText(res), details: res };
          }
          case 'generate_library_bundle': {
            const res = await agent.generateLibraryBundle(payload);
            return { content: jsonText(res), details: res };
          }
          default:
            throw new Error('不支持的外观/预设操作');
        }
      },
    },
    {
      name: 'manage_system_maintenance',
      label: '系统维护、模型包与脱敏 Key 池',
      description: '查看系统维护状态、本地备份状态/启动/配置/删除（写/删需确认）、存储与导出目录状态、桌面快捷方式、本地反推模型管理、公共画师样张包管理、媒体缓存状态/预热/清理、生成超时设置、局域网状态、Tag 词库删除（高危需确认），以及 NovelAI Key 保管箱与 Key 池的只读脱敏摘要（绝不返回明文 Key）。',
      parameters: Type.Object({
        action: Type.Union([
          Type.Literal('maintenance_status'), Type.Literal('backup_status'), Type.Literal('backup_start'), Type.Literal('backup_config'), Type.Literal('backup_delete'),
          Type.Literal('storage_status'), Type.Literal('export_location'), Type.Literal('desktop_launcher_status'), Type.Literal('desktop_launcher_create'),
          Type.Literal('tagger_status'), Type.Literal('tagger_select_model'), Type.Literal('tagger_download'), Type.Literal('tagger_pause'), Type.Literal('tagger_delete'),
          Type.Literal('artist_samples_control'), Type.Literal('media_cache_status'), Type.Literal('media_cache_clear'), Type.Literal('media_prewarm'),
          Type.Literal('generation_timeout_get'), Type.Literal('generation_timeout_set'), Type.Literal('lan_status'),
          Type.Literal('tag_dictionary_delete'), Type.Literal('key_vault_summary'),
        ]),
        name: Type.Optional(Type.String()),
        model: Type.Optional(Type.String()),
        seconds: Type.Optional(Type.Integer({ minimum: 30, maximum: 1800 })),
        payload: Type.Optional(Type.Record(Type.String(), Type.Unknown())),
        reason: Type.Optional(Type.String()),
      }),
      execute: async (_id, args) => {
        const payload = args.payload && typeof args.payload === 'object' ? args.payload : {};
        switch (args.action) {
          case 'maintenance_status':
            return { content: jsonText(await readGateway('/api/local-maintenance/status')) };
          case 'backup_status':
            return { content: jsonText(await readGateway('/api/local-maintenance/backup/status')) };
          case 'backup_start':
            return pending('backup_start', '', '立即创建本地数据备份？', [text(args.reason), '将在配置的备份目录中打包一份完整本地数据备份。'].filter(Boolean).join('\n'), payload);
          case 'backup_config':
            return pending('backup_config', '', '修改本地自动备份配置？', [text(args.reason), '确认后将更新自动备份目录、周期或保留数量设置。'].filter(Boolean).join('\n'), payload);
          case 'backup_delete': {
            const name = text(args.name || payload.name).trim();
            if (!name) throw new Error('删除备份必须提供备份文件名 name');
            return pending('backup_delete', name, `删除本地备份「${name}」？`, [text(args.reason), '确认后将永久删除该备份文件，不可恢复。'].filter(Boolean).join('\n'), { name });
          }
          case 'storage_status':
            return { content: jsonText(await readGateway('/api/local-maintenance/storage')) };
          case 'export_location':
            return { content: jsonText(await readGateway('/api/local-maintenance/export-location')) };
          case 'desktop_launcher_status':
            return { content: jsonText(await readGateway('/api/local-maintenance/desktop-launcher/status')) };
          case 'desktop_launcher_create':
            return pending('desktop_launcher_create', '', '在桌面创建 NAI Atelier 启动快捷方式？', [text(args.reason), '确认后将在系统桌面生成启动脚本/快捷方式。'].filter(Boolean).join('\n'), {});
          case 'tagger_status':
            return { content: jsonText(await readGateway('/api/image-tagger/status')) };
          case 'tagger_select_model': {
            const model = text(args.model || payload.model).trim();
            if (!model) throw new Error('切换反推模型必须提供 model');
            return { content: jsonText(await readGateway('/api/image-tagger/model', { method: 'POST', body: { model } })) };
          }
          case 'tagger_download':
            return { content: jsonText(await readGateway('/api/image-tagger/download', { method: 'POST', body: { ...(args.model ? { model: args.model } : {}), ...payload } })) };
          case 'tagger_pause':
            return { content: jsonText(await readGateway('/api/image-tagger/pause', { method: 'POST', body: { ...(args.model ? { model: args.model } : {}), ...payload } })) };
          case 'tagger_delete':
            return pending('tagger_delete', text(args.model || payload.model), `删除本地反推模型「${text(args.model || payload.model || '当前模型')}」？`, [text(args.reason), '确认后将删除已下载的反推模型文件，再次使用需重新下载。'].filter(Boolean).join('\n'), { ...(args.model ? { model: args.model } : {}), ...payload });
          case 'artist_samples_control': {
            const op = text(payload.action || payload.command).trim();
            if (op === 'delete' || op === 'remove') {
              return pending('artist_samples_control', text(payload.pack), '删除本地公共画师样张包？', [text(args.reason), '确认后将删除已下载的画师样张包文件。'].filter(Boolean).join('\n'), payload);
            }
            return { content: jsonText(await readGateway('/api/artist-samples/control', { method: 'POST', body: payload })) };
          }
          case 'media_cache_status':
            return { content: jsonText(await readGateway('/api/media/cache')) };
          case 'media_cache_clear':
            return pending('media_cache_clear', '', '清空电脑端缩略图缓存？', [text(args.reason), '仅清除可重新生成的缩略图缓存，不影响任何原图与数据库。'].filter(Boolean).join('\n'), {});
          case 'media_prewarm':
            return { content: jsonText(await readGateway('/api/media/prewarm', { method: 'POST', body: payload })) };
          case 'generation_timeout_get':
            return { content: jsonText(await readGateway('/api/generation-timeout')) };
          case 'generation_timeout_set': {
            const seconds = Math.round(clamp(args.seconds ?? payload.seconds, 30, 1800, 300));
            return { content: jsonText(await readGateway('/api/generation-timeout', { method: 'PUT', body: { seconds } })) };
          }
          case 'lan_status':
            return { content: jsonText(await readProject('/api/lan/status')) };
          case 'tag_dictionary_delete':
            return pending('tag_dictionary_delete', '', '删除已导入的本地自定义 Tag 词库？', [text(args.reason), '确认后将移除本地扩展 Tag 词库数据库。'].filter(Boolean).join('\n'), {});
          case 'key_vault_summary': {
            const [vault, pool, connection] = await Promise.all([
              readProject('/api/nai-key-vault').catch(() => null),
              readProject('/api/nai-key-vault/pool').catch(() => null),
              readProject('/api/nai-key-vault/connection').catch(() => null),
            ]);
            const summary = redactKeyVaultSummary(vault, pool, connection);
            return { content: jsonText(summary), details: summary };
          }
          default:
            throw new Error('不支持的系统维护操作');
        }
      },
    },
  ];
}

/**
 * 执行扩展域级工具中需要用户确认的项目操作。
 * 未命中时返回 undefined，交由 prompt-agent 主分支继续处理。
 */
export async function executeExtendedConfirmedProjectAction(action, resourceId, payload, project) {
  const encoded = encodeURIComponent(resourceId || '');
  const reqWorker = project?.requestJson;
  const reqGateway = project?.requestGatewayJson;
  const needGateway = () => {
    if (!reqGateway) throw new Error('电脑本地网关服务不可用');
    return reqGateway;
  };
  switch (action) {
    case 'delete_artist': {
      // 内置画师词库不可物理删除，确认后统一加入画师屏蔽列表，避免原坏链报错。
      const tag = text(resourceId || payload?.tag).trim();
      if (!tag) throw new Error('缺少画师标识');
      const current = await reqWorker('/api/style-roll/blocklist').catch(() => ({ artists: [] }));
      const next = [...new Set([...(Array.isArray(current?.artists) ? current.artists : []), tag])];
      const saved = await reqWorker('/api/style-roll/blocklist', { method: 'PUT', body: { artists: next } });
      return { ok: true, blocked: true, tag, ...saved, note: '内置画师词库不支持物理删除，已将该画师加入屏蔽列表。' };
    }
    case 'delete_comic_book':
      return reqWorker(`/api/comic-books/${encoded}`, { method: 'DELETE' });
    case 'delete_comic_asset':
      return reqWorker(`/api/comic-assets/${encoded}`, { method: 'DELETE' });
    case 'delete_comic_font':
      return needGateway()(`/api/comic-fonts/${encoded}`, { method: 'DELETE' });
    case 'pixiv_bookmark':
      return needGateway()('/api/pixiv/bookmark', { method: 'POST', body: { illustId: payload?.illustId || resourceId, restrict: payload?.restrict === 'private' ? 'private' : 'public' } });
    case 'pixiv_unbookmark':
      return needGateway()(`/api/pixiv/bookmark?illustId=${encodeURIComponent(payload?.illustId || resourceId)}`, { method: 'DELETE' });
    case 'delete_roll_experiment':
      return reqWorker(`/api/style-roll/${encoded}`, { method: 'DELETE' });
    case 'delete_roll_preset':
      return reqWorker(`/api/style-roll/presets/${encoded}`, { method: 'DELETE' });
    case 'purge_recycle_bin_all':
      return reqWorker('/api/local-history/recycle-bin/purge-all', { method: 'POST', body: {} });
    case 'bulk_delete_chains':
      return reqWorker('/api/chains/bulk-delete', { method: 'POST', body: { ids: Array.isArray(payload?.ids) ? payload.ids : [] } });
    case 'bulk_delete_inspirations':
      return reqWorker('/api/inspirations/bulk-delete', { method: 'POST', body: { ids: Array.isArray(payload?.ids) ? payload.ids : [] } });
    case 'delete_vibe_encoding':
      return reqWorker(`/api/vibes/${encoded}/encodings/${encodeURIComponent(text(payload?.encodingId))}`, { method: 'DELETE' });
    case 'purge_archived_references': {
      const kind = payload?.kind === 'character_reference' ? 'character-references' : 'vibes';
      const ids = Array.isArray(payload?.ids) ? payload.ids : [];
      const deleted = [];
      for (const itemId of ids) {
        await reqWorker(`/api/${kind}/${encodeURIComponent(itemId)}`, { method: 'DELETE' });
        deleted.push(itemId);
      }
      return { ok: true, deletedCount: deleted.length, deletedIds: deleted };
    }
    case 'sillytavern_sync_now': {
      const bridge = payload?.bridge === 'st-baibai' ? 'st-baibai' : 'st-chatu8';
      return needGateway()(`/api/integrations/${bridge}/sync`, { method: 'POST', body: payload?.payload || {} });
    }
    case 'sillytavern_install_extension': {
      const bridge = payload?.bridge === 'st-baibai' ? 'st-baibai' : 'st-chatu8';
      return needGateway()(`/api/integrations/${bridge}/extension/install`, { method: 'POST', body: payload?.payload || {} });
    }
    case 'delete_appearance_preset':
      return reqWorker(`/api/appearance-presets/${encoded}`, { method: 'DELETE' });
    case 'backup_start':
      return needGateway()('/api/local-maintenance/backup/start', { method: 'POST', body: payload || {} });
    case 'backup_config':
      return needGateway()('/api/local-maintenance/backup/config', { method: 'POST', body: payload || {} });
    case 'backup_delete':
      return needGateway()('/api/local-maintenance/backup/delete', { method: 'POST', body: { name: payload?.name || resourceId } });
    case 'desktop_launcher_create':
      return needGateway()('/api/local-maintenance/desktop-launcher/create', { method: 'POST', body: {} });
    case 'tagger_delete':
      return needGateway()('/api/image-tagger/delete', { method: 'POST', body: payload || {} });
    case 'artist_samples_control':
      return needGateway()('/api/artist-samples/control', { method: 'POST', body: payload || {} });
    case 'media_cache_clear':
      return needGateway()('/api/media/cache', { method: 'DELETE' });
    case 'tag_dictionary_delete':
      return needGateway()('/api/tag-dictionary/delete', { method: 'POST', body: {} });
    default:
      return undefined;
  }
}
