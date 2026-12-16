import { CharacterReferenceAsset, CharacterReferenceSelection } from '../types';
import { api } from './api';
import { publishWorkspaceSync } from './workspaceSync';

export interface ImportedCharacterReferenceHint extends Omit<CharacterReferenceSelection, 'assetId'> {
  assetId?: string;
  sourceHash?: string;
  embedKey?: string;
}

const extensionForRefMime = (mime: string) => (mime === 'image/png' ? 'png' : mime === 'image/jpeg' ? 'jpg' : 'webp');

const createThumbnailBlob = async (file: File) => {
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 320 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    canvas.getContext('2d')?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    return await new Promise<Blob | undefined>(resolve => canvas.toBlob(blob => resolve(blob || undefined), 'image/webp', 0.72));
  } catch {
    return undefined;
  }
};

export const characterReferenceService = {
  list: async (query = '', archived = false): Promise<CharacterReferenceAsset[]> => {
    const result = await api.get(`/character-references?q=${encodeURIComponent(query)}&archived=${archived}`);
    return result.items || [];
  },

  get: async (id: string): Promise<CharacterReferenceAsset> => {
    const result = await api.get(`/character-references/${encodeURIComponent(id)}`);
    return result.item;
  },

  resolveImportedSlots: async (
    importedSlots: ImportedCharacterReferenceHint[],
    embeddedImages?: Map<string, { mime: string; bytes: Uint8Array }>,
  ): Promise<{ slots: CharacterReferenceSelection[]; missingNames: string[] }> => {
    if (!importedSlots.length) return { slots: [], missingNames: [] };
    const [active, archived] = await Promise.all([
      characterReferenceService.list('', false),
      characterReferenceService.list('', true),
    ]);
    const allAssets = [...active, ...archived];
    const byId = new Map(allAssets.map(asset => [asset.id, asset]));
    const byHash = new Map<string, CharacterReferenceAsset>();
    for (const asset of allAssets) {
      if (asset.sourceHash && !byHash.has(asset.sourceHash)) byHash.set(asset.sourceHash, asset);
    }
    const createdByKey = new Map<string, CharacterReferenceAsset>();
    const slots: CharacterReferenceSelection[] = [];
    const missingNames: string[] = [];
    for (const hint of importedSlots) {
      let matched = (hint.assetId ? byId.get(hint.assetId) : undefined)
        || (hint.sourceHash ? byHash.get(hint.sourceHash) : undefined);
      if (!matched && hint.embedKey && embeddedImages) {
        matched = createdByKey.get(hint.embedKey);
        if (!matched) {
          const embedded = embeddedImages.get(hint.embedKey);
          if (embedded) {
            try {
              const name = hint.assetName?.trim() || '导入参考图';
              const safeName = name.replace(/[\\/:*?"<>|]/g, '_') || 'reference';
              const file = new File(
                [embedded.bytes.slice().buffer],
                `${safeName}.${extensionForRefMime(embedded.mime)}`,
                { type: embedded.mime },
              );
              const created = await characterReferenceService.create(file, name);
              matched = created.item;
              createdByKey.set(hint.embedKey, matched);
              byId.set(matched.id, matched);
              if (matched.sourceHash) byHash.set(matched.sourceHash, matched);
            } catch {
              // 自动入库失败时记入缺失列表，不阻断其余槽位
            }
          }
        }
      }
      if (!matched) {
        missingNames.push(hint.assetName || hint.assetId || hint.sourceHash?.slice(0, 8) || '未知参考图');
        continue;
      }
      slots.push({
        assetId: matched.id,
        assetName: matched.name || hint.assetName,
        type: hint.type,
        ...(hint.preferSameOutfit !== undefined ? { preferSameOutfit: hint.preferSameOutfit } : {}),
        strength: hint.strength,
        fidelity: hint.fidelity,
        ...(hint.informationExtracted !== undefined ? { informationExtracted: hint.informationExtracted } : {}),
      });
    }
    return { slots, missingNames };
  },

  create: async (file: File, name: string): Promise<{ item: CharacterReferenceAsset; duplicate?: boolean }> => {
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      throw new Error('只支持 PNG、JPEG 或 WebP 图片');
    }
    if (!file.size || file.size > 30 * 1024 * 1024) throw new Error('精准参考图大小必须在 30 MB 以内');
    const thumbnail = await createThumbnailBlob(file);
    const formData = new FormData();
    formData.append('name', name);
    formData.append('image', file);
    if (thumbnail) formData.append('thumbnail', thumbnail, 'thumbnail.webp');
    const created = await api.postForm('/character-references', formData);
    publishWorkspaceSync('character-references', { action: 'create', id: created?.item?.id });
    return created;
  },

  rename: async (id: string, name: string, defaultStrength?: number, defaultFidelity?: number) => {
    const result = await api.put(`/character-references/${encodeURIComponent(id)}`, { name, defaultStrength, defaultFidelity });
    publishWorkspaceSync('character-references', { action: 'rename', id });
    return result;
  },

  archive: async (id: string) => {
    const result = await api.post(`/character-references/${encodeURIComponent(id)}/archive`, {});
    publishWorkspaceSync('character-references', { action: 'archive', id });
    return result;
  },
  restore: async (id: string) => {
    const result = await api.post(`/character-references/${encodeURIComponent(id)}/restore`, {});
    publishWorkspaceSync('character-references', { action: 'restore', id });
    return result;
  },
  references: (id: string): Promise<{ sources: string[]; unreadableSources: string[] }> =>
    api.get(`/character-references/${encodeURIComponent(id)}/references`),

  /** 仅对已归档参考开放；默认被引用时返回 409 与来源，用户确认后传 force=true 可强制永久删除。 */
  remove: async (id: string, force = false) => {
    const result = await api.delete(`/character-references/${encodeURIComponent(id)}${force ? '?force=1' : ''}`);
    publishWorkspaceSync('character-references', { action: 'remove', id });
    return result;
  },
};
