
import { PromptChain, Inspiration, InspirationBoard, InspirationUpdates, User, ChainType } from '../types';
import { api } from './api';
import { normalizeChainTags } from './chainTags';
import { normalizeCollectionTagNames } from './inspirationUtils';
import { readPromptLibraryTagNames } from './promptLibraryTags';
import { loadCollection, updateCollection, removeCollection, markCollectionUsed } from './collectionFavorites';
import { getMobileOriginalUrl } from './mobileImageCache';
import { blobToDataUrl } from './labWorkspace';
import { publishWorkspaceSync } from './workspaceSync';

/**
 * blob: URL 只在创建它的页面会话内有效，落库后重启即失效。
 * 历史缺陷曾把会话级 blob: 封面直接写入数据库；读取与写入两侧统一拦截：
 * 读取时视为无封面，写入时直接丢弃，防止再次出现“保存成功但刷新后封面空白”。
 */
const isSessionOnlyUrl = (url: unknown): url is string => typeof url === 'string' && url.startsWith('blob:');

const sanitizeChain = <T extends PromptChain>(chain: T): T => ({
  ...chain,
  tags: normalizeChainTags(chain.tags),
  ...(isSessionOnlyUrl(chain.previewImage) ? { previewImage: undefined, coverHistoryId: undefined } : {}),
});

class DBService {
  // Personal-mode local owner metadata.
  async getMe(): Promise<User> {
    return await api.get('/auth/me');
  }

  // --- Chains ---
  async getAllChains(): Promise<PromptChain[]> {
    const chains: PromptChain[] = typeof api.getWithEtag === 'function'
      ? await api.getWithEtag('/chains')
      : await api.get('/chains');
    return chains.map(sanitizeChain);
  }

  private async postChain(name: string, description: string, copyFrom?: Partial<PromptChain>, type: ChainType = 'style', creationId?: string): Promise<{ id: string; chain?: PromptChain }> {
    const payload: any = { name, description, type, ...(creationId === undefined ? {} : { creationId }) };
    if (copyFrom) {
      payload.basePrompt = copyFrom.basePrompt;
      payload.negativePrompt = copyFrom.negativePrompt;
      payload.modules = copyFrom.modules;
      payload.params = copyFrom.params;
      payload.previewImage = isSessionOnlyUrl(copyFrom.previewImage) ? undefined : copyFrom.previewImage;
      if (type === 'style' && payload.previewImage && copyFrom.coverHistoryId) payload.coverHistoryId = copyFrom.coverHistoryId;
      // Don't copy type if it's explicitly passed, otherwise assume same type
      if (!type && copyFrom.type) payload.type = copyFrom.type;

      // Copy variable values as well to preserve the subject
      payload.variableValues = copyFrom.variableValues;
      // Copy tags from the source chain
      payload.tags = normalizeChainTags(copyFrom.tags);
    } else {
      // Create Default Modules for new chain
      payload.modules = [];

      // Default Subject for NEW chains is '1girl'.
      // User can clear this in editor (it will save as "" string), avoiding forced reset.
      payload.variableValues = { subject: type === 'style' || type === 'character' ? '1girl' : '' };
      // Initialize with empty tags
      payload.tags = [];
    }
    if (typeof payload.previewImage === 'string' && /^(?:\/api\/assets\/aitag-(?:covers|images)\/|https:\/\/ai-img\.10118899\.xyz\/)/i.test(payload.previewImage)) {
      // 与详情原图使用同一 URL 和浏览器缓存，把已有原始字节交给本地保存，避免 Worker 再次向图床取图。
      try {
        const response = await fetch(getMobileOriginalUrl(payload.previewImage), { cache: 'force-cache', credentials: 'same-origin', signal: AbortSignal.timeout(20_000) });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const image = await response.blob();
        if (!/^image\/(?:png|jpeg|webp)$/i.test(image.type)) throw new Error('返回内容不是支持的图片');
        payload.previewImage = await blobToDataUrl(image);
      } catch (error) {
        throw new Error(`读取 AITag 封面失败：${error instanceof Error ? error.message : String(error)}`);
      }
    }
    return api.post('/chains', payload);
  }

  async createChain(name: string, description: string, copyFrom?: PromptChain, type: ChainType = 'style'): Promise<string> {
    const id = (await this.postChain(name, description, copyFrom, type)).id;
    publishWorkspaceSync('chains', { action: 'create', id });
    return id;
  }

  async createChainWithData(name: string, description: string, copyFrom?: Partial<PromptChain>, type: ChainType = 'style', creationId?: string): Promise<PromptChain> {
    const result = await this.postChain(name, description, copyFrom, type, creationId);
    // 兼容尚未重启的旧 Worker：只读新条目，仍不等待整份列表。
    const chain: PromptChain = result.chain || await api.get(`/chains/${encodeURIComponent(result.id)}`);
    publishWorkspaceSync('chains', { action: 'create', id: chain.id });
    return sanitizeChain(chain);
  }

  async updateChain(id: string, updates: Partial<PromptChain>): Promise<{
    success?: boolean;
    updatedAt?: number | null;
    previewImage?: string | null;
    coverHistoryId?: string | null;
    params?: PromptChain['params'];
    tags?: string[];
  } | void> {
    if (isSessionOnlyUrl(updates.previewImage)) {
      updates = { ...updates };
      delete updates.previewImage;
      delete updates.coverHistoryId;
    }
    if (updates.tags !== undefined) updates = { ...updates, tags: normalizeChainTags(updates.tags) };
    const result = await api.put(`/chains/${id}`, updates);
    publishWorkspaceSync('chains', { action: 'update', id });
    return result;
  }

  async deleteChain(id: string): Promise<void> {
    await api.delete(`/chains/${id}`);
    publishWorkspaceSync('chains', { action: 'delete', id });
  }

  async bulkDeleteChains(
    ids: string[],
    onProgress?: (completed: number) => void,
  ): Promise<{ deletedIds: string[]; deniedIds: string[]; errorCount: number }> {
    const uniqueIds = Array.from(new Set(ids.filter(Boolean)));
    if (!uniqueIds.length) return { deletedIds: [], deniedIds: [], errorCount: 0 };
    const deletedIds: string[] = [];
    const deniedIds: string[] = [];
    let errorCount = 0;
    let completed = 0;
    // 按 100 条分块提交，常规批删 1 次请求完成，超大批量仍可持续更新进度。
    for (let offset = 0; offset < uniqueIds.length; offset += 100) {
      const chunk = uniqueIds.slice(offset, offset + 100);
      try {
        const result = await api.post('/chains/bulk-delete', { ids: chunk });
        if (Array.isArray(result?.deletedIds)) deletedIds.push(...result.deletedIds);
        if (Array.isArray(result?.deniedIds)) deniedIds.push(...result.deniedIds);
        if (Number(result?.imageCleanupFailedCount) > 0) errorCount += Number(result.imageCleanupFailedCount);
        completed += chunk.length;
        onProgress?.(completed);
      } catch (cause: any) {
        const status = Number(cause?.status);
        const message = cause instanceof Error ? cause.message : '';
        // 兼容尚未重启的旧 Worker：未注册 bulk-delete 路由时回退逐条删除。
        if (status === 404 || status === 405 || /\b(?:404|405)\b/.test(message)) {
          for (const id of chunk) {
            try {
              await this.deleteChain(id);
              deletedIds.push(id);
            } catch {
              errorCount++;
            }
            completed += 1;
            onProgress?.(completed);
          }
        } else {
          throw cause;
        }
      }
    }
    if (deletedIds.length > 0) {
      publishWorkspaceSync('chains', { action: 'bulk-delete', ids: deletedIds });
    }
    return { deletedIds, deniedIds, errorCount };
  }

  async getPromptLibraryTagNames(): Promise<string[]> {
    const result = await api.get('/prompt-library-tags');
    return readPromptLibraryTagNames(result?.tags);
  }

  async savePromptLibraryTagNames(tags: string[]): Promise<string[]> {
    const result = await api.put('/prompt-library-tags', { tags: readPromptLibraryTagNames(tags) });
    publishWorkspaceSync('prompt-library-dirs');
    return readPromptLibraryTagNames(result?.tags);
  }

  // --- Inspirations ---
  async getCollectionTagNames(): Promise<string[]> {
    const result = await api.get('/collection-tags');
    if (!Array.isArray(result?.tags) || result.tags.some((tag: unknown) => typeof tag !== 'string')) throw new Error('标签目录响应无效');
    return normalizeCollectionTagNames(result.tags);
  }

  async saveCollectionTagNames(tags: string[]): Promise<string[]> {
    const result = await api.put('/collection-tags', { tags: normalizeCollectionTagNames(tags) });
    if (!Array.isArray(result?.tags) || result.tags.some((tag: unknown) => typeof tag !== 'string')) throw new Error('标签目录响应无效');
    publishWorkspaceSync('inspirations');
    return normalizeCollectionTagNames(result.tags);
  }

  async getAllInspirations(user?: User, chainSnapshot?: readonly PromptChain[]): Promise<Inspiration[]> {
    if (user) return loadCollection(user, chainSnapshot);
    return typeof api.getWithEtag === 'function'
      ? api.getWithEtag('/inspirations')
      : api.get('/inspirations');
  }

  async getInspirationsBySource(sourceType: 'danbooru' | 'pixiv', sourceId: string): Promise<Inspiration[]> {
    return await api.get(`/inspirations?${new URLSearchParams({ sourceType, sourceId })}`);
  }

  async getInspirationBoards(): Promise<InspirationBoard[]> {
    const result = await api.get('/inspiration-boards');
    return result.items || [];
  }

  async createInspirationBoard(board: InspirationBoard): Promise<InspirationBoard> {
    const result = await api.post('/inspiration-boards', board);
    publishWorkspaceSync('inspirations');
    return result.item;
  }

  async updateInspirationBoard(id: string, updates: Partial<InspirationBoard>): Promise<void> {
    await api.put(`/inspiration-boards/${encodeURIComponent(id)}`, updates);
    publishWorkspaceSync('inspirations');
  }

  async deleteInspirationBoard(id: string): Promise<void> {
    await api.delete(`/inspiration-boards/${encodeURIComponent(id)}`);
    publishWorkspaceSync('inspirations');
  }

  async saveInspiration(inspiration: Inspiration): Promise<void> {
    await api.post('/inspirations', inspiration);
    publishWorkspaceSync('inspirations');
  }

  async updateInspiration(id: string, updates: InspirationUpdates): Promise<void> {
    await updateCollection([id], updates);
    publishWorkspaceSync('inspirations');
  }

  async deleteInspiration(id: string): Promise<void> {
    await removeCollection([id]);
    publishWorkspaceSync('inspirations');
  }

  async bulkDeleteInspirations(ids: string[]): Promise<void> {
    await removeCollection(ids);
    publishWorkspaceSync('inspirations');
  }

  async bulkUpdateInspirations(ids: string[], updates: InspirationUpdates): Promise<void> {
    await updateCollection(ids, updates);
    publishWorkspaceSync('inspirations');
  }

  async markInspirationUsed(id: string): Promise<void> {
    await markCollectionUsed(id);
  }

}

export const db = new DBService();
