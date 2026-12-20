import React, { useMemo, useRef, useState } from 'react';
import { Check, ImagePlus, Pencil, Sparkles, Trash2, Upload, X } from 'lucide-react';
import { t } from '../../services/i18n';
import {
  COMIC_CUSTOM_ASSET_ACCEPT,
  type ComicCustomAsset,
  type ComicCustomAssetKind,
} from '../../services/comic/comicAssets';
import type { ComicBubbleItem } from '../../services/comic/comicTypes';

export interface ComicCustomAssetMetadataPatch {
  name?: string;
  aiPromptTags?: string;
  aiDescription?: string;
  tags?: string[];
}

interface ComicInspectorAssetLibraryProps {
  customAssets: ComicCustomAsset[];
  selectedBubble?: ComicBubbleItem;
  onUploadCustomAssets?: (files: File[], kind: ComicCustomAssetKind, options?: { insertToCanvas?: boolean; applyToSelectedBubble?: boolean }) => void;
  onInsertCustomAsset?: (asset: ComicCustomAsset, targetBubbleId?: string) => void;
  onRenameCustomAsset?: (id: string, name: string) => void;
  onUpdateCustomAsset?: (id: string, patch: ComicCustomAssetMetadataPatch) => void;
  onDeleteCustomAsset?: (id: string) => void;
}

const hasAiMetadata = (asset: ComicCustomAsset): boolean => Boolean(
  (asset.aiPromptTags && asset.aiPromptTags.trim())
  || (asset.aiDescription && asset.aiDescription.trim())
  || (Array.isArray(asset.tags) && asset.tags.some(tag => tag.trim())),
);

const parseTagsInput = (raw: string): string[] => {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const part of raw.split(/[,，、;；\n]/)) {
    const clean = part.trim().slice(0, 32);
    if (!clean || seen.has(clean.toLowerCase())) continue;
    seen.add(clean.toLowerCase());
    result.push(clean);
    if (result.length >= 20) break;
  }
  return result;
};

/** 漫画工作台步骤 3：可复用的本地自定义素材库（气泡与透明底图片/贴纸，支持 AI 识别信息）。 */
export const ComicInspectorAssetLibrary: React.FC<ComicInspectorAssetLibraryProps> = ({
  customAssets,
  selectedBubble,
  onUploadCustomAssets,
  onInsertCustomAsset,
  onRenameCustomAsset,
  onUpdateCustomAsset,
  onDeleteCustomAsset,
}) => {
  const [assetLibraryOpen, setAssetLibraryOpen] = useState(true);
  const [assetLibraryTab, setAssetLibraryTab] = useState<ComicCustomAssetKind>('bubble');
  const [editingAssetId, setEditingAssetId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editAiPromptTags, setEditAiPromptTags] = useState('');
  const [editAiDescription, setEditAiDescription] = useState('');
  const [editTags, setEditTags] = useState('');
  const libraryAssetInputRef = useRef<HTMLInputElement>(null);

  const customBubbleAssets = useMemo(
    () => customAssets.filter(item => item.kind === 'bubble'),
    [customAssets],
  );
  const customFrameAssets = useMemo(
    () => customAssets.filter(item => item.kind === 'frame'),
    [customAssets],
  );
  const customImageAssets = useMemo(
    () => customAssets.filter(item => item.kind === 'image'),
    [customAssets],
  );

  const editingAsset = useMemo(
    () => (editingAssetId ? customAssets.find(item => item.id === editingAssetId) : undefined),
    [customAssets, editingAssetId],
  );

  const openEditor = (asset: ComicCustomAsset) => {
    setEditingAssetId(asset.id);
    setEditName(asset.name);
    setEditAiPromptTags(asset.aiPromptTags || '');
    setEditAiDescription(asset.aiDescription || '');
    setEditTags(Array.isArray(asset.tags) ? asset.tags.join(', ') : '');
  };

  const commitEditor = () => {
    if (!editingAsset) return;
    const cleanName = editName.trim();
    const nextAiPromptTags = editAiPromptTags.trim();
    const nextAiDescription = editAiDescription.trim();
    const nextTags = parseTagsInput(editTags);

    if (onUpdateCustomAsset) {
      onUpdateCustomAsset(editingAsset.id, {
        ...(cleanName && cleanName !== editingAsset.name ? { name: cleanName } : {}),
        aiPromptTags: nextAiPromptTags,
        aiDescription: nextAiDescription,
        tags: nextTags,
      });
    } else if (cleanName && cleanName !== editingAsset.name) {
      onRenameCustomAsset?.(editingAsset.id, cleanName);
    }
    setEditingAssetId(null);
  };

  return (
    <div className="space-y-2 border-t border-gray-200 pt-3 dark:border-gray-800">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          aria-expanded={assetLibraryOpen}
          onClick={() => setAssetLibraryOpen(open => !open)}
          className="flex items-center gap-1.5 font-bold text-gray-700 hover:text-indigo-600 dark:text-gray-200 dark:hover:text-indigo-300"
        >
          <ImagePlus className="h-3.5 w-3.5 text-emerald-500" />
          <span>{t('自定义素材库')}</span>
          <span className="rounded bg-gray-100 px-1.5 py-0.5 text-[10px] font-medium text-gray-500 dark:bg-gray-800 dark:text-gray-400">
            {customAssets.length}
          </span>
        </button>
        {onUploadCustomAssets && (
          <div>
            <input
              ref={libraryAssetInputRef}
              type="file"
              multiple
              accept={COMIC_CUSTOM_ASSET_ACCEPT}
              className="hidden"
              onChange={e => {
                const files = Array.from(e.target.files || []);
                if (files.length > 0) onUploadCustomAssets(files, assetLibraryTab);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              onClick={() => libraryAssetInputRef.current?.click()}
              className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200"
            >
              <Upload className="h-3 w-3" /> {t('批量导入')}
            </button>
          </div>
        )}
      </div>

      {assetLibraryOpen && (
        <div className="space-y-2 rounded-xl border border-gray-200/80 bg-gray-50/70 p-2 dark:border-gray-800 dark:bg-gray-800/40">
          <div className="grid grid-cols-3 gap-1 rounded-lg bg-gray-200/70 p-0.5 dark:bg-gray-900/70">
            <button
              type="button"
              onClick={() => setAssetLibraryTab('bubble')}
              className={`rounded-md px-1.5 py-1 text-[11px] font-semibold transition ${assetLibraryTab === 'bubble' ? 'bg-white text-indigo-700 shadow-xs dark:bg-gray-800 dark:text-indigo-200' : 'text-gray-600 dark:text-gray-400'}`}
            >
              {t('气泡')} ({customBubbleAssets.length})
            </button>
            <button
              type="button"
              onClick={() => setAssetLibraryTab('frame')}
              className={`rounded-md px-1.5 py-1 text-[11px] font-semibold transition ${assetLibraryTab === 'frame' ? 'bg-white text-indigo-700 shadow-xs dark:bg-gray-800 dark:text-indigo-200' : 'text-gray-600 dark:text-gray-400'}`}
            >
              {t('漫画框')} ({customFrameAssets.length})
            </button>
            <button
              type="button"
              onClick={() => setAssetLibraryTab('image')}
              className={`rounded-md px-1.5 py-1 text-[11px] font-semibold transition ${assetLibraryTab === 'image' ? 'bg-white text-indigo-700 shadow-xs dark:bg-gray-800 dark:text-indigo-200' : 'text-gray-600 dark:text-gray-400'}`}
            >
              {t('贴图')} ({customImageAssets.length})
            </button>
          </div>

          {(() => {
            const list = assetLibraryTab === 'bubble'
              ? customBubbleAssets
              : assetLibraryTab === 'frame'
                ? customFrameAssets
                : customImageAssets;
            if (list.length === 0) {
              return (
                <p className="rounded-lg border border-dashed border-gray-200 bg-white/70 p-3 text-center text-[10px] text-gray-400 dark:border-gray-700 dark:bg-gray-900/40">
                  {assetLibraryTab === 'image' ? 'PNG / WebP / GIF / SVG' : 'PNG / WebP / SVG'}
                </p>
              );
            }
            return (
              <div className="grid max-h-56 grid-cols-3 gap-1.5 overflow-y-auto">
                {list.map(asset => {
                  const isEditing = editingAssetId === asset.id;
                  const configuredAi = hasAiMetadata(asset);
                  return (
                    <div
                      key={asset.id}
                      className={`group relative flex flex-col overflow-hidden rounded-lg border bg-white p-1 transition dark:bg-gray-900 ${isEditing ? 'border-indigo-500 ring-1 ring-indigo-500/30' : 'border-gray-200/90 hover:border-indigo-400 dark:border-gray-700'}`}
                    >
                      <button
                        type="button"
                        title={asset.aiDescription ? `${asset.name} · ${asset.aiDescription}` : asset.name}
                        onClick={() => onInsertCustomAsset?.(asset)}
                        className="relative flex h-14 w-full items-center justify-center overflow-hidden rounded-md"
                        style={{
                          backgroundImage: 'linear-gradient(45deg, rgba(148,163,184,0.22) 25%, transparent 25%), linear-gradient(-45deg, rgba(148,163,184,0.22) 25%, transparent 25%), linear-gradient(45deg, transparent 75%, rgba(148,163,184,0.22) 75%), linear-gradient(-45deg, transparent 75%, rgba(148,163,184,0.22) 75%)',
                          backgroundSize: '10px 10px',
                          backgroundPosition: '0 0, 0 5px, 5px -5px, -5px 0',
                        }}
                      >
                        <img src={asset.url} alt={asset.name} className="h-full w-full object-contain" />
                        {configuredAi && (
                          <span
                            title={asset.aiPromptTags || asset.aiDescription || (asset.tags || []).join(', ')}
                            className="absolute bottom-1 left-1 inline-flex items-center gap-0.5 rounded bg-indigo-600/85 px-1 py-0.2 text-[8px] font-bold leading-3 text-white shadow-xs"
                          >
                            <Sparkles className="h-2 w-2" />
                            <span>AI</span>
                          </span>
                        )}
                      </button>

                      <div className="mt-1 flex items-center justify-between gap-0.5 px-0.5">
                        <span className="min-w-0 flex-1 truncate text-[10px] font-medium text-gray-700 dark:text-gray-200">{asset.name}</span>
                      </div>

                      <div className="absolute top-1 right-1 flex items-center gap-0.5 opacity-0 transition group-hover:opacity-100 group-focus-within:opacity-100">
                        {asset.kind === 'bubble' && selectedBubble && (
                          <button
                            type="button"
                            title={t('套用到当前选中气泡')}
                            onClick={() => onInsertCustomAsset?.(asset, selectedBubble.id)}
                            className="rounded bg-indigo-600/90 px-1 py-0.5 text-[9px] font-semibold text-white hover:bg-indigo-600"
                          >
                            {t('替换')}
                          </button>
                        )}
                        {(onUpdateCustomAsset || onRenameCustomAsset) && (
                          <button
                            type="button"
                            aria-label={t('编辑素材 {0}', [asset.name])}
                            onClick={() => openEditor(asset)}
                            className="rounded bg-white/90 p-0.5 text-gray-600 shadow-xs hover:text-indigo-600 dark:bg-gray-800/90 dark:text-gray-300"
                          >
                            <Pencil className="h-2.5 w-2.5" />
                          </button>
                        )}
                        {onDeleteCustomAsset && (
                          <button
                            type="button"
                            aria-label={t('删除素材 {0}', [asset.name])}
                            onClick={() => {
                              if (editingAssetId === asset.id) setEditingAssetId(null);
                              onDeleteCustomAsset(asset.id);
                            }}
                            className="rounded bg-white/90 p-0.5 text-gray-500 shadow-xs hover:text-red-500 dark:bg-gray-800/90 dark:text-gray-300"
                          >
                            <Trash2 className="h-2.5 w-2.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            );
          })()}

          {editingAsset && (
            <div className="space-y-1.5 rounded-lg border border-indigo-200 bg-white p-2 dark:border-indigo-800 dark:bg-gray-900">
              <div className="flex items-center justify-between gap-2">
                <span className="truncate text-[11px] font-bold text-gray-800 dark:text-gray-100">
                  {editingAsset.name}
                </span>
                <button
                  type="button"
                  aria-label={t('取消编辑素材')}
                  onClick={() => setEditingAssetId(null)}
                  className="rounded p-0.5 text-gray-400 hover:text-gray-700 dark:hover:text-gray-200"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
              <input
                type="text"
                aria-label={t('素材名称')}
                value={editName}
                onChange={e => setEditName(e.target.value)}
                onKeyDown={e => { if (e.key === 'Escape') setEditingAssetId(null); }}
                placeholder={t('素材名称')}
                className="w-full rounded border border-gray-200 bg-gray-50 px-2 py-1 text-[11px] text-gray-800 outline-none focus:border-indigo-400 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-100"
              />
              {onUpdateCustomAsset && (
                <>
                  <input
                    type="text"
                    aria-label={t('英文生图特征词')}
                    value={editAiPromptTags}
                    onChange={e => setEditAiPromptTags(e.target.value)}
                    placeholder={t('英文生图词（aiPromptTags）')}
                    className="w-full rounded border border-gray-200 bg-gray-50 px-2 py-1 font-mono text-[10px] text-gray-800 outline-none focus:border-indigo-400 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-100"
                  />
                  <input
                    type="text"
                    aria-label={t('AI 用途说明')}
                    value={editAiDescription}
                    onChange={e => setEditAiDescription(e.target.value)}
                    placeholder={t('分镜用途说明（aiDescription）')}
                    className="w-full rounded border border-gray-200 bg-gray-50 px-2 py-1 text-[10px] text-gray-800 outline-none focus:border-indigo-400 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-100"
                  />
                  <input
                    type="text"
                    aria-label={t('素材标签')}
                    value={editTags}
                    onChange={e => setEditTags(e.target.value)}
                    placeholder={t('标签（逗号分隔）')}
                    className="w-full rounded border border-gray-200 bg-gray-50 px-2 py-1 text-[10px] text-gray-800 outline-none focus:border-indigo-400 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-100"
                  />
                </>
              )}
              <div className="flex justify-end gap-1 pt-0.5">
                <button
                  type="button"
                  onClick={() => setEditingAssetId(null)}
                  className="rounded border border-gray-200 px-2 py-0.5 text-[10px] font-medium text-gray-600 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800"
                >
                  {t('取消')}
                </button>
                <button
                  type="button"
                  onClick={commitEditor}
                  className="inline-flex items-center gap-0.5 rounded bg-indigo-600 px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-indigo-500"
                >
                  <Check className="h-2.5 w-2.5" />
                  <span>{t('保存')}</span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
