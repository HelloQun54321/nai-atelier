import React, { useMemo, useRef, useState } from 'react';
import { Check, ImagePlus, Pencil, Sparkles, Trash2, Upload } from 'lucide-react';
import { t } from '../../services/i18n';
import {
  COMIC_CUSTOM_ASSET_ACCEPT,
  type ComicCustomAsset,
  type ComicCustomAssetKind,
} from '../../services/comic/comicAssets';
import type { ComicBubbleItem } from '../../services/comic/comicTypes';
import {
  ComicInspectorSection,
  ComicMiniIconButton,
} from './ComicInspectorShared';
import { CloseButton, SegmentedControl } from '../DesignSystem';
import { SETTINGS_BTN_NEUTRAL, SETTINGS_BTN_PRIMARY, SETTINGS_INPUT_CLASS } from '../SettingsUI';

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
    <ComicInspectorSection
      title={t('素材库')}
      meta={customAssets.length}
      collapsible
      defaultCollapsed
      actions={onUploadCustomAssets ? (
        <>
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
          <ComicMiniIconButton
            label={t('批量导入')}
            onClick={e => {
              e.preventDefault();
              e.stopPropagation();
              libraryAssetInputRef.current?.click();
            }}
          >
            <Upload className="h-3.5 w-3.5" />
          </ComicMiniIconButton>
        </>
      ) : undefined}
    >
      <SegmentedControl<ComicCustomAssetKind>
        mode="buttons"
        size="sm"
        ariaLabel={t('素材分类')}
        value={assetLibraryTab}
        onChange={setAssetLibraryTab}
        className="w-full [&>button]:flex-1"
        options={[
          { value: 'bubble', label: `${t('气泡')} (${customBubbleAssets.length})` },
          { value: 'frame', label: `${t('漫画框')} (${customFrameAssets.length})` },
          { value: 'image', label: `${t('贴图')} (${customImageAssets.length})` },
        ]}
      />

      {(() => {
        const list = assetLibraryTab === 'bubble'
          ? customBubbleAssets
          : assetLibraryTab === 'frame'
            ? customFrameAssets
            : customImageAssets;
        if (list.length === 0) {
          return (
            <div className="flex flex-col items-center justify-center gap-1.5 rounded-lg border border-dashed border-gray-200 py-5 text-gray-400 dark:border-gray-800">
              <ImagePlus className="h-5 w-5" aria-hidden="true" />
              <span className="text-micro">{assetLibraryTab === 'image' ? 'PNG / WebP / GIF / SVG' : 'PNG / WebP / SVG'}</span>
            </div>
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
                  className={`group relative flex flex-col overflow-hidden rounded-lg border bg-white p-1 transition-colors dark:bg-gray-900 ${isEditing ? 'border-indigo-300 ring-1 ring-indigo-200 dark:border-indigo-700 dark:ring-indigo-800/60' : 'border-gray-200 hover:border-indigo-300 dark:border-gray-800 dark:hover:border-indigo-700'}`}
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
                        className="absolute bottom-1 left-1 inline-flex items-center gap-0.5 rounded bg-indigo-50/95 px-1 py-0.5 text-micro font-semibold leading-none text-indigo-700 ring-1 ring-indigo-200 dark:bg-indigo-950/90 dark:text-indigo-300 dark:ring-indigo-800/60"
                      >
                        <Sparkles className="h-2.5 w-2.5" />
                        <span>AI</span>
                      </span>
                    )}
                  </button>

                  <div className="mt-1 flex items-center justify-between gap-0.5 px-0.5">
                    <span className="min-w-0 flex-1 truncate text-micro font-medium text-gray-700 dark:text-gray-200">{asset.name}</span>
                  </div>

                  <div className="absolute top-1 right-1 flex items-center gap-0.5 opacity-100 transition-opacity md:opacity-0 md:group-hover:opacity-100 md:group-focus-within:opacity-100">
                    {asset.kind === 'bubble' && selectedBubble && (
                      <button
                        type="button"
                        title={t('套用到当前选中气泡')}
                        onClick={() => onInsertCustomAsset?.(asset, selectedBubble.id)}
                        className="rounded bg-indigo-50/95 px-1 py-0.5 text-micro font-semibold text-indigo-700 ring-1 ring-indigo-200 hover:bg-indigo-100 dark:bg-indigo-950/90 dark:text-indigo-300 dark:ring-indigo-800/60"
                      >
                        {t('替换')}
                      </button>
                    )}
                    {(onUpdateCustomAsset || onRenameCustomAsset) && (
                      <button
                        type="button"
                        aria-label={t('编辑素材 {0}', [asset.name])}
                        onClick={() => openEditor(asset)}
                        className="inline-flex h-6 w-6 items-center justify-center rounded-md bg-white/95 text-gray-500 ring-1 ring-gray-200 hover:text-indigo-600 dark:bg-gray-800/95 dark:text-gray-300 dark:ring-gray-700"
                      >
                        <Pencil className="h-3 w-3" />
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
                        className="inline-flex h-6 w-6 items-center justify-center rounded-md bg-white/95 text-gray-400 ring-1 ring-gray-200 hover:text-red-600 dark:bg-gray-800/95 dark:text-gray-300 dark:ring-gray-700"
                      >
                        <Trash2 className="h-3 w-3" />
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
        <div className="space-y-2 rounded-xl border border-gray-200 bg-gray-50/60 p-3 dark:border-gray-800 dark:bg-gray-950/30">
          <div className="flex items-center justify-between gap-2">
            <span className="truncate text-meta font-bold text-gray-800 dark:text-gray-100">
              {editingAsset.name}
            </span>
            <CloseButton
              size="sm"
              label="取消编辑素材"
              onClick={() => setEditingAssetId(null)}
              className="!h-7 !w-7"
            />
          </div>
          <input
            type="text"
            aria-label={t('素材名称')}
            value={editName}
            onChange={e => setEditName(e.target.value)}
            onKeyDown={e => { if (e.key === 'Escape') setEditingAssetId(null); }}
            placeholder={t('素材名称')}
            className={`${SETTINGS_INPUT_CLASS} text-meta`}
          />
          {onUpdateCustomAsset && (
            <>
              <input
                type="text"
                aria-label={t('英文生图特征词')}
                value={editAiPromptTags}
                onChange={e => setEditAiPromptTags(e.target.value)}
                placeholder={t('英文生图词')}
                className={`${SETTINGS_INPUT_CLASS} font-mono text-micro`}
              />
              <input
                type="text"
                aria-label={t('AI 用途说明')}
                value={editAiDescription}
                onChange={e => setEditAiDescription(e.target.value)}
                placeholder={t('分镜用途说明')}
                className={`${SETTINGS_INPUT_CLASS} text-micro`}
              />
              <input
                type="text"
                aria-label={t('素材标签')}
                value={editTags}
                onChange={e => setEditTags(e.target.value)}
                placeholder={t('标签（逗号分隔）')}
                className={`${SETTINGS_INPUT_CLASS} text-micro`}
              />
            </>
          )}
          <div className="flex justify-end gap-1.5 pt-0.5">
            <button
              type="button"
              data-appearance="control"
              data-tone="neutral"
              onClick={() => setEditingAssetId(null)}
              className={`${SETTINGS_BTN_NEUTRAL} h-8 px-2.5 text-micro`}
            >
              {t('取消')}
            </button>
            <button
              type="button"
              data-appearance="control"
              data-tone="primary"
              onClick={commitEditor}
              className={`${SETTINGS_BTN_PRIMARY} h-8 px-2.5 text-micro`}
            >
              <Check className="h-3.5 w-3.5" />
              <span>{t('保存')}</span>
            </button>
          </div>
        </div>
      )}
    </ComicInspectorSection>
  );
};
