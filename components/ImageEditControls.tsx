import type { PromptToolbarSlot } from './PromptLibraryAccess';
import { t, useLanguage } from '../services/i18n';
import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeftRight, Brush, ClipboardPaste, Contrast, Eraser, FileDown, FlipHorizontal2, FlipVertical2, ImagePlus, Images, Lock, Paintbrush, PlusSquare, Redo2, RotateCcw, RotateCw, Trash2, Undo2, Unlock, WandSparkles } from 'lucide-react';
import { CharacterParams, ImageEditCanvasExpansion, ImageEditOperation, ImageToImageSizeMode, LabImageEditDraft, LabSectionLockKey, LabSectionLocks, LocalGenItem, NAIParams, PromptChain } from '../types';
import { DEFAULT_LAB_PAGE_LAYOUTS, LabPageLayout } from '../services/appearancePreferences';
import { isNaiMediumModel, getRuntimeNaiModelInfo } from '../services/naiModels';
import { useNaiRuntime } from '../services/naiRuntime';
import { getImageToImageOutputDimensions, IMAGE_EDIT_MAX_DIMENSION, IMAGE_EDIT_MIN_DIMENSION, ImageEditNormalizationMode, ImageQuickTransform, IMG2IMG_DIMENSION_PRESETS, isSameOutpaintExpansion, snapImageEditDimensions, validateImageEditDimensions } from '../services/imageEdit';
import { ChainEditorParams } from './ChainEditorParams';
import { ReferenceWorkspace } from './reference/ReferenceWorkspace';
import { ImageEditCanvas, ImageEditCanvasProps } from './ImageEditCanvas';
import { LabModuleSection } from './LabModuleSection';
import { OutpaintCanvasStage } from './OutpaintCanvasStage';
import { TagAutocompleteTextarea } from './TagAutocompleteTextarea';
import { PromptLibraryWorkspace, PromptLibraryRandomButton } from './PromptLibraryAccess';
import { ChainEditorCharacters } from './chain/ChainEditorCharacters';
import { createUuid } from '../services/id';
import { nextDefaultCharacterName } from '../services/characterPrompts';
import { LAB_PICTURE_PURPOSES } from '../services/labPromptLayout';
import { mergePromptSections } from '../services/labWorkspace';
import { getEditableGlobalNegative, mergePromptFields } from '../services/promptUtils';

interface ImageEditControlsProps {
  operation: ImageEditOperation;
  draft: LabImageEditDraft;
  layout?: LabPageLayout;
  fileInputRef: React.RefObject<HTMLInputElement | null>;
  canvasProps: ImageEditCanvasProps;
  latestTextToImageItem?: LocalGenItem;
  selectableParams: NAIParams;
  strength: number;
  noise: number;
  brushSize: number;
  focused: boolean;
  minimumContextArea: number;
  tool: 'brush' | 'eraser';
  manualMaskEditing?: boolean;
  onManualMaskEditingChange?: (value: boolean) => void;
  expansion: ImageEditCanvasExpansion;
  outpaintSourceSize?: { width: number; height: number };
  isBusy?: boolean;
  safeMode?: boolean;
  tagAssistEnabled: boolean;
  promptToolbarSlot?: PromptToolbarSlot | null;
  forceEmptySeed?: boolean;
  onForceEmptySeedChange?: (enabled: boolean) => void;
  enforceFreeStepLimit?: boolean;
  apiKey: string;
  allChains?: PromptChain[];
  chainsLoading?: boolean;
  chainsError?: string;
  onRetryChains?: () => void;
  showCharacterReference?: boolean;
  canSaveCharacter?: boolean;
  onSaveCharacter?: (character: CharacterParams, name: string) => Promise<void>;
  /** 图生图模式底图缩略图（dataUrl），显示在底图来源区；右侧预览只显示结果。 */
  baseImagePreview?: string | null;
  notify: (message: string, type?: 'success' | 'error') => void;
  onPromptChange: (value: string) => void;
  onNegativePromptChange: (value: string) => void;
  onPromptSource?: (source: LabImageEditDraft['promptSource']) => void;
  onDraftChange: (patch: Partial<LabImageEditDraft> & { maskData?: string }) => void;
  onFileChange: (event: React.ChangeEvent<HTMLInputElement>) => void;
  onPasteImage: () => void;
  onSelectImageSource: (item: LocalGenItem, source: 'generated') => void;
  onStrengthChange: (value: number) => void;
  onNoiseChange: (value: number) => void;
  onColorCorrectChange?: (value: boolean) => void;
  onOpenPaintCanvas?: (startBlank?: boolean) => void;
  paintLayerCount?: number;
  onQuickTransformBaseImage?: (transform: ImageQuickTransform) => void;
  onClearBaseImage?: () => void;
  onOpenBaseDirectorTools?: () => void;
  onSendBaseToInpaint?: () => void;
  canImportBaseMeta?: boolean;
  onImportBaseMeta?: () => void;
  onBrushSizeChange: (value: number) => void;
  onFocusedChange: (value: boolean) => void;
  onMinimumContextAreaChange: (value: number) => void;
  onToolChange: (value: 'brush' | 'eraser') => void;
  onClearMask: () => void;
  onInvertMask: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onExpansionChange: (value: ImageEditCanvasExpansion) => void;
  onApplyOutpaint: () => void;
  onResetFocusedRect?: () => void;
  normalization?: { sourceWidth: number; sourceHeight: number; targetWidth: number; targetHeight: number } | null;
  onNormalize?: (mode: ImageEditNormalizationMode) => void;
  /** 当前编辑分区，全局、角色与参考分别独立；电脑与手机共用。 */
  mobileTab?: 'canvas' | 'global' | 'character' | 'reference' | 'params';
  sectionLocks?: LabSectionLocks;
  onToggleSectionLock?: (key: LabSectionLockKey) => void;
}

const isModuleCollapsed = (layout: LabPageLayout, moduleId: keyof LabPageLayout['collapsed']) => Boolean(layout.collapsed[moduleId]);

export const ImageEditControls: React.FC<ImageEditControlsProps> = ({
  operation, draft, layout = DEFAULT_LAB_PAGE_LAYOUTS[operation], fileInputRef, canvasProps, latestTextToImageItem, selectableParams, strength, noise, brushSize, focused, minimumContextArea, tool, expansion, outpaintSourceSize, isBusy = false, safeMode = false, tagAssistEnabled, forceEmptySeed = false, onForceEmptySeedChange, enforceFreeStepLimit = true, apiKey, allChains = [], chainsLoading, chainsError, onRetryChains, showCharacterReference = false, canSaveCharacter = false, onSaveCharacter, baseImagePreview, notify,
  onDraftChange, onFileChange, onPasteImage, onSelectImageSource, onStrengthChange, onNoiseChange, onColorCorrectChange, onOpenPaintCanvas, paintLayerCount = 0, onQuickTransformBaseImage, onClearBaseImage, onOpenBaseDirectorTools, onSendBaseToInpaint, canImportBaseMeta = false, onImportBaseMeta, onBrushSizeChange, onFocusedChange,
  onMinimumContextAreaChange, onToolChange, manualMaskEditing = false, onManualMaskEditingChange = () => undefined, onClearMask, onInvertMask, onUndo, onRedo, onExpansionChange, onApplyOutpaint, onResetFocusedRect = () => undefined, normalization = null, onNormalize = () => undefined,
  mobileTab = 'canvas', promptToolbarSlot, sectionLocks, onToggleSectionLock,
}) => {
  useLanguage();
  const promptClearActionSlotRef = useRef<HTMLSpanElement>(null);
  const negativeClearActionSlotRef = useRef<HTMLSpanElement>(null);
  const [brushSizeValue, setBrushSizeValue] = useState(String(brushSize));
  const [minimumContextValue, setMinimumContextValue] = useState(String(minimumContextArea));
  const [strengthDraft, setStrengthDraft] = useState<string | null>(null);
  const [noiseDraft, setNoiseDraft] = useState<string | null>(null);
  const [lockCustomAspect, setLockCustomAspect] = useState(false);
  useEffect(() => { setBrushSizeValue(String(brushSize)); }, [brushSize]);
  useEffect(() => { setMinimumContextValue(String(minimumContextArea)); }, [minimumContextArea]);
  useEffect(() => { setStrengthDraft(null); }, [strength]);
  useEffect(() => { setNoiseDraft(null); }, [noise]);
  const commitNumericDraft = (text: string, value: number, min: number, max: number, setText: (text: string) => void, onChange: (value: number) => void) => {
    const number = Number(text);
    if (!text.trim() || !Number.isFinite(number)) { setText(String(value)); return; }
    const next = Math.max(min, Math.min(max, Math.trunc(number)));
    setText(String(next));
    if (next !== value) onChange(next);
  };
  const handleUnitDraftChange = (text: string, setDraft: (next: string | null) => void, onChange: (value: number) => void) => {
    setDraft(text);
    const trimmed = text.trim();
    if (!trimmed || trimmed.endsWith('.')) return;
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed)) return;
    const next = Math.max(0, Math.min(1, Number(parsed.toFixed(2))));
    onChange(next);
  };
  const commitUnitDraft = (text: string | null, value: number, setDraft: (next: string | null) => void, onChange: (value: number) => void) => {
    if (text === null) return;
    const parsed = Number(text.trim());
    if (text.trim() && Number.isFinite(parsed)) {
      const next = Math.max(0, Math.min(1, Number(parsed.toFixed(2))));
      if (Math.abs(next - value) >= 0.001) onChange(next);
    }
    setDraft(null);
  };
  const sectionText = mergePromptSections(selectableParams._promptSections);
  const sectionMatches = Boolean(sectionText && (draft.prompt === sectionText || draft.prompt.endsWith(', ' + sectionText)));
  const basePrompt = sectionMatches ? draft.prompt.slice(0, -sectionText.length).replace(/,\s*$/, '') : draft.prompt;
  const selectedRatioId = draft.outpaintRatioId || (Object.values(draft.expansion).some(Boolean) ? 'custom' : '16:9');
  const sourceSize = outpaintSourceSize || { width: canvasProps.width, height: canvasProps.height };
  const appliedExpansion = draft.appliedExpansion || { top: 0, right: 0, bottom: 0, left: 0 };
  const expansionApplied = isSameOutpaintExpansion(expansion, appliedExpansion);
  const setCustomExpansion = (value: ImageEditCanvasExpansion) => {
    onDraftChange({ outpaintRatioId: 'custom' });
    onExpansionChange(value);
  };

  const runtime = useNaiRuntime();
  const sizeMode = draft.imageToImageSizeMode || 'original';
  const outputSize = getImageToImageOutputDimensions(canvasProps.width, canvasProps.height, sizeMode, selectableParams, runtime.freeMaxArea);
  const modelInfo = getRuntimeNaiModelInfo(selectableParams.model, runtime);

  /** 蒙版画笔与操作工具栏：桌面与移动端共用画板下方的控件。 */
  const renderMaskToolbox = () => {
    if (!(operation === 'inpaint' || (operation === 'outpaint' && manualMaskEditing))) return null;
    return (
      <div className="space-y-3 pt-1">
        {safeMode && <div role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-meta leading-5 text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-300">{t("安全模式下不可绘制蒙版")}</div>}
        <div className="flex items-center gap-2">
          <button disabled={isBusy || safeMode} type="button" onClick={() => onToolChange('brush')} className={`flex h-9 flex-1 items-center justify-center gap-1 rounded-lg text-xs disabled:cursor-not-allowed disabled:opacity-45 ${tool === 'brush' ? 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950/40 dark:text-indigo-300' : 'appearance-group bg-gray-100 text-gray-500 dark:bg-gray-900'}`}>{t("画笔")}</button>
          <button aria-pressed={Boolean(tool === 'eraser')} disabled={isBusy || safeMode} type="button" onClick={() => onToolChange('eraser')} className={`appearance-group flex h-9 flex-1 items-center justify-center gap-1 rounded-lg text-xs disabled:cursor-not-allowed disabled:opacity-45 ${tool === 'eraser' ? 'bg-gray-200 text-gray-800 dark:bg-gray-800 dark:text-gray-200' : 'bg-gray-100 text-gray-500 dark:bg-gray-900'}`}><Eraser className="h-3.5 w-3.5" />{t("橡皮擦")}</button>
        </div>
        <div>
          <div className="mb-1 flex items-center justify-between">
            <label className="block text-xs font-semibold text-gray-600 dark:text-gray-300">{t("笔刷大小")}</label>
            <div className="flex items-center gap-1">
              <input
                type="number"
                min="8"
                max="512"
                step="4"
                aria-label={t("笔刷大小数值")}
                disabled={isBusy || safeMode}
                value={brushSizeValue}
                onChange={event => setBrushSizeValue(event.target.value)}
                onBlur={() => commitNumericDraft(brushSizeValue, brushSize, 8, 512, setBrushSizeValue, onBrushSizeChange)}
                onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); event.currentTarget.blur(); } }}
                className="w-16 rounded border border-gray-200 bg-gray-50 px-1.5 py-0.5 text-right font-mono text-xs font-semibold text-indigo-600 outline-none transition focus:border-indigo-500 focus:bg-white dark:border-gray-700 dark:bg-gray-800 dark:text-indigo-400 dark:focus:border-indigo-400 dark:focus:bg-gray-900"
              />
              <span className="font-mono text-xs text-gray-400">px</span>
            </div>
          </div>
          <input disabled={isBusy || safeMode} type="range" min="8" max="512" step="4" aria-label={t("笔刷大小")} value={brushSize} onChange={event => onBrushSizeChange(Number(event.target.value))} className="w-full cursor-pointer accent-indigo-500 disabled:cursor-not-allowed disabled:opacity-45" />
        </div>
        {focused && (
          <button disabled={isBusy || safeMode} type="button" onClick={onResetFocusedRect} className="h-8 w-full rounded-lg bg-amber-50 text-xs font-semibold text-amber-700 hover:bg-amber-100 disabled:cursor-not-allowed disabled:opacity-45 dark:bg-amber-950/30 dark:text-amber-300">{t("重新框选区域")}</button>
        )}
        <div className="grid grid-cols-4 gap-1">
          <button disabled={isBusy || safeMode} type="button" onClick={onUndo} className="appearance-group flex h-9 items-center justify-center rounded-lg bg-gray-100 text-gray-600 dark:bg-gray-900 dark:text-gray-300 disabled:cursor-not-allowed disabled:opacity-45" title={t("撤销")}><Undo2 className="h-4 w-4" /></button>
          <button disabled={isBusy || safeMode} type="button" onClick={onRedo} className="appearance-group flex h-9 items-center justify-center rounded-lg bg-gray-100 text-gray-600 dark:bg-gray-900 dark:text-gray-300 disabled:cursor-not-allowed disabled:opacity-45" title={t("重做")}><Redo2 className="h-4 w-4" /></button>
          <button disabled={isBusy || safeMode} type="button" onClick={onClearMask} className="appearance-group flex h-9 items-center justify-center rounded-lg bg-gray-100 text-gray-600 dark:bg-gray-900 dark:text-gray-300 disabled:cursor-not-allowed disabled:opacity-45" title={t("清空蒙版")}><Eraser className="h-4 w-4" /></button>
          <button disabled={isBusy || safeMode} type="button" onClick={onInvertMask} className="appearance-group flex h-9 items-center justify-center rounded-lg bg-gray-100 text-gray-600 dark:bg-gray-900 dark:text-gray-300 disabled:cursor-not-allowed disabled:opacity-45" title={t("反转蒙版")}><Contrast className="h-4 w-4" /></button>
        </div>
      </div>
    );
  };

  return <PromptLibraryWorkspace key={operation} state={{ params: selectableParams, base: basePrompt, subject: sectionMatches ? sectionText : '', negative: draft.negativePrompt, classified: false }} onChange={next => onDraftChange({ params: next.params, prompt: mergePromptFields(next.base, next.subject), negativePrompt: next.negative, promptSource: 'custom' })}><div className="appearance-content chain-editor-main order-2 flex min-w-0 min-h-full w-full shrink-0 flex-col border-b border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900 lg:order-1 lg:w-1/2 lg:flex-1 lg:overflow-y-auto lg:border-b-0 lg:border-r">
    <PromptLibraryRandomButton purposes={LAB_PICTURE_PURPOSES} toolbarSlot={promptToolbarSlot ?? null} disabled={isBusy} />
    <div className="lab-editor-surface mx-auto flex w-full max-w-3xl flex-col gap-6 p-4 pb-36 md:p-6 md:pb-24">
      <LabModuleSection moduleId="prompt" label={t("全局正面提示词")} defaultCollapsed={isModuleCollapsed(layout, 'prompt')} locked={Boolean(sectionLocks?.positive)} onToggleLock={onToggleSectionLock ? () => onToggleSectionLock('positive') : undefined} className={mobileTab === 'global' ? 'block' : 'hidden'}>
        <section>
          <div className="mb-1.5 flex items-center justify-end gap-1">
            <span ref={promptClearActionSlotRef} />
          </div>
          <TagAutocompleteTextarea
            aria-label={t('全局正面提示词')}
            clearActionSlotRef={promptClearActionSlotRef}
            libraryField={{ lockedSection: 'saved' }}
            promptTidy={{ notify, hideProofread: true }}
            onCopy={val => { void navigator.clipboard?.writeText(val); notify(t("提示词已复制")); }}
            copyTitle={t("复制提示词")}
            tagAssistEnabled={tagAssistEnabled}
            disabled={isBusy}
            value={draft.prompt}
            onValueChange={value => onDraftChange({ prompt: value, promptSource: 'custom', negativePrompt: getEditableGlobalNegative(draft.negativePrompt, selectableParams._promptSections), params: { ...selectableParams, _promptSections: undefined } })}
            className="min-h-28 w-full resize-y rounded-lg border border-gray-200 bg-gray-50 p-3 font-mono text-sm font-normal leading-relaxed text-gray-900 outline-none focus:ring-1 focus:ring-indigo-500/50 disabled:cursor-not-allowed disabled:opacity-60 dark:border-gray-800 dark:bg-gray-800 dark:text-gray-100"
            placeholder=""
          />
        </section>
      </LabModuleSection>

      <LabModuleSection moduleId="negative" label={t("全局负面提示词")} defaultCollapsed={isModuleCollapsed(layout, 'negative')} locked={Boolean(sectionLocks?.negative)} onToggleLock={onToggleSectionLock ? () => onToggleSectionLock('negative') : undefined} className={mobileTab === 'global' ? 'block' : 'hidden'}>
        <section className={isNaiMediumModel(selectableParams.model) ? 'nai-model-locked' : undefined} title={isNaiMediumModel(selectableParams.model) ? t('Medium 不支持负面提示词') : undefined}>
          <div className="mb-1.5 flex items-center justify-end gap-1">
            <span ref={negativeClearActionSlotRef} />
          </div>
          <TagAutocompleteTextarea
            libraryField={{ negative: true }}
            clearActionSlotRef={negativeClearActionSlotRef}
            onCopy={val => { void navigator.clipboard?.writeText(val); notify(t("全局负面提示词已复制")); }}
            copyTitle={t("复制全局负面提示词")}
            aria-label={t('全局负面提示词')}
            tagAssistEnabled={tagAssistEnabled && !isNaiMediumModel(selectableParams.model)}
            disabled={isBusy || isNaiMediumModel(selectableParams.model)}
            value={getEditableGlobalNegative(draft.negativePrompt, selectableParams._promptSections)}
            onValueChange={value => {
              onDraftChange({ negativePrompt: value, params: { ...selectableParams, _promptSections: selectableParams._promptSections && { ...selectableParams._promptSections, sectionNegatives: undefined } } });
            }}
            className="min-h-20 w-full resize-y rounded-lg border border-gray-200 bg-gray-50 p-3 font-mono text-sm font-normal leading-relaxed text-gray-900 outline-none focus:ring-1 focus:ring-indigo-500/50 disabled:cursor-not-allowed disabled:opacity-60 dark:border-gray-800 dark:bg-gray-800 dark:text-gray-100"
            placeholder=""
          />
        </section>
      </LabModuleSection>

      <ChainEditorCharacters
        bare
        scopeKey={operation}
        params={selectableParams}
        setParams={params => onDraftChange({ params })}
        characters={selectableParams.characters || []}
        freeformPosition={modelInfo.freeformCharacterPosition}
        positionImage={baseImagePreview}
        positionSize={baseImagePreview ? sourceSize : undefined}
        canEdit={!isBusy}
        tagAssistEnabled={tagAssistEnabled}
        characterPresetSources={{}}
        allChains={allChains}
        chainsLoading={chainsLoading}
        chainsError={chainsError}
        onRetryChains={onRetryChains}
        showCharacterReference={showCharacterReference}
        canSaveCharacter={canSaveCharacter}
        onSaveCharacter={onSaveCharacter}
        onCopyPrompt={(val, label) => { void navigator.clipboard?.writeText(val); notify(`${label}已复制`); }}
        notify={notify}
        markPresetSectionModified={() => undefined}
        markChange={() => undefined}
        activeLabLayout={layout}
        mobileEditorTab={mobileTab === 'character' ? 'character' : 'global'}
        addCharacter={() => {
          const characters = selectableParams.characters || [];
          const maximum = getRuntimeNaiModelInfo(selectableParams.model, runtime).maxCharacters;
          if (characters.length >= maximum) { notify(`当前模型最多支持 ${maximum} 个角色提示词`, 'error'); return; }
          onDraftChange({ params: { ...selectableParams, characters: [...characters, { id: createUuid(), name: nextDefaultCharacterName(characters), prompt: '', negativePrompt: '', x: 0.5, y: 0.5 }] } });
        }}
        updateCharacter={(index, patch, useCoords) => onDraftChange({ params: { ...selectableParams,
          ...(useCoords !== undefined ? { useCoords } : {}),
          characters: (selectableParams.characters || []).map((character, currentIndex) => currentIndex === index ? { ...character, ...patch } : character),
        } })}
        removeCharacter={index => {
          if (selectableParams.characters?.[index]?.locked) {
            notify(t('请先解锁后再删除此角色'), 'error');
            return;
          }
          onDraftChange({ params: { ...selectableParams,
            characters: (selectableParams.characters || []).filter((_, currentIndex) => currentIndex !== index),
          } });
        }}
        coordinateHint={operation === 'outpaint' ? t("按原图定位，扩图自动换算") : undefined}
      />



      <LabModuleSection moduleId="baseImage" label={t("底图与导入")} defaultCollapsed={isModuleCollapsed(layout, 'baseImage')} className={mobileTab === 'canvas' ? 'block' : 'hidden'}>
        <section className="space-y-3">
          <div className="mb-3 flex items-center justify-between gap-3"><label className="text-sm font-semibold text-gray-800 dark:text-gray-100" title={draft.baseImageSource ? ({ history: t("历史图片"), inspiration: t("收藏库"), generated: t("文生图结果"), upload: t("本地上传"), clipboard: t("剪贴板图片"), canvas: t("新建画布"), director: t("导演工具") }[draft.baseImageSource]) : undefined}>{t("底图来源")}</label></div>
          <div className={operation === 'image-to-image' ? 'grid grid-cols-2 gap-2 sm:grid-cols-4' : 'grid grid-cols-3 gap-2'}>
            <input aria-label={t("上传当前模式底图")} ref={fileInputRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={onFileChange} />
            <button disabled={isBusy} type="button" onClick={() => fileInputRef.current?.click()} className="appearance-group flex h-10 items-center justify-center gap-1 whitespace-nowrap rounded-lg border border-gray-300 bg-white px-1 text-xs sm:gap-1.5 sm:px-2.5 font-semibold text-gray-700 hover:border-indigo-400 hover:text-indigo-600 disabled:cursor-not-allowed disabled:opacity-60 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200"><ImagePlus className="h-4 w-4 shrink-0" />{t("上传图片")}</button>
            <button disabled={isBusy || !latestTextToImageItem} type="button" onClick={() => latestTextToImageItem && onSelectImageSource(latestTextToImageItem, 'generated')} className="appearance-group flex h-10 items-center justify-center gap-1 whitespace-nowrap rounded-lg border border-gray-300 bg-white px-1 text-xs sm:gap-1.5 sm:px-2.5 font-semibold text-gray-700 hover:border-indigo-400 hover:text-indigo-600 disabled:cursor-not-allowed disabled:opacity-45 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200" title={latestTextToImageItem ? operation === 'image-to-image' ? t("取用最新结果作为底图 · 保留当前配置") : t("取用最新结果及配置") : t("当前没有可用的文生图结果")}><Images className="h-4 w-4 shrink-0" />{t("文生图最新")}</button>
            <button disabled={isBusy} type="button" onClick={onPasteImage} className="appearance-group flex h-10 items-center justify-center gap-1 whitespace-nowrap rounded-lg border border-gray-300 bg-white px-1 text-xs sm:gap-1.5 sm:px-2.5 font-semibold text-gray-700 hover:border-indigo-400 hover:text-indigo-600 disabled:cursor-not-allowed disabled:opacity-45 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200" title={operation === 'image-to-image' ? t("粘贴图片 · Ctrl+V · 保留当前配置") : t("粘贴图片 · Ctrl+V · 带入图片配置")}><ClipboardPaste className="h-4 w-4 shrink-0" />{t("粘贴")}</button>
            {operation === 'image-to-image' && onOpenPaintCanvas && (
              <button disabled={isBusy || safeMode} type="button" onClick={() => onOpenPaintCanvas(true)} className="appearance-group flex h-10 items-center justify-center gap-1 whitespace-nowrap rounded-lg border border-gray-300 bg-white px-1 text-xs sm:gap-1.5 sm:px-2.5 font-semibold text-gray-700 hover:border-indigo-400 hover:text-indigo-600 disabled:cursor-not-allowed disabled:opacity-45 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200"><PlusSquare className="h-4 w-4 shrink-0" />{t("新建画布")}</button>
            )}
          </div>
          {operation === 'image-to-image' ? <>
            {baseImagePreview ? (
              <div className="appearance-media mt-4 overflow-hidden rounded-xl border border-gray-200 bg-gray-50 dark:border-gray-700 dark:bg-gray-900">
                <div
                  className="relative flex items-center justify-center p-3"
                  data-safe-mode-work="true"
                  style={{
                    backgroundImage: 'linear-gradient(45deg, rgba(148,163,184,0.16) 25%, transparent 25%), linear-gradient(-45deg, rgba(148,163,184,0.16) 25%, transparent 25%), linear-gradient(45deg, transparent 75%, rgba(148,163,184,0.16) 75%), linear-gradient(-45deg, transparent 75%, rgba(148,163,184,0.16) 75%)',
                    backgroundSize: '16px 16px',
                    backgroundPosition: '0 0, 0 8px, 8px -8px, -8px 0px',
                  }}
                >
                  <img src={baseImagePreview} alt={t("图生图底图")} data-safe-mode-image="true" className="max-h-72 w-auto max-w-full rounded-lg object-contain shadow" />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-gray-200/80 bg-white/90 px-3 py-2 dark:border-gray-800 dark:bg-gray-900/90">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {onOpenPaintCanvas && (
                      <button
                        type="button"
                        disabled={isBusy || safeMode}
                        onClick={() => onOpenPaintCanvas(false)}
                        className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-indigo-600 px-2.5 text-xs font-semibold text-white shadow-sm transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-45"
                      >
                        <Paintbrush className="h-3.5 w-3.5" />
                        <span>{t("画板编辑")}</span>
                        {paintLayerCount > 1 && <span className="rounded bg-white/20 px-1 text-[10px] font-mono">{paintLayerCount}</span>}
                      </button>
                    )}
                    {onSendBaseToInpaint && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={onSendBaseToInpaint}
                        title={t("带当前底图切到局部重绘")}
                        className="appearance-group inline-flex h-8 items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-2.5 text-xs font-semibold text-gray-700 transition hover:border-indigo-400 hover:text-indigo-600 disabled:cursor-not-allowed disabled:opacity-45 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200"
                      >
                        <Brush className="h-3.5 w-3.5" />
                        <span>{t("局部重绘")}</span>
                      </button>
                    )}
                    {onOpenBaseDirectorTools && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={onOpenBaseDirectorTools}
                        className="appearance-group inline-flex h-8 items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-2.5 text-xs font-semibold text-gray-700 transition hover:border-indigo-400 hover:text-indigo-600 disabled:cursor-not-allowed disabled:opacity-45 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200"
                      >
                        <WandSparkles className="h-3.5 w-3.5" />
                        <span>{t("导演工具")}</span>
                      </button>
                    )}
                  </div>
                  <div className="flex items-center gap-1">
                    {onQuickTransformBaseImage && <>
                      <button type="button" disabled={isBusy} onClick={() => onQuickTransformBaseImage('rotate-ccw')} title={t("逆时针旋转 90°")} aria-label={t("逆时针旋转 90°")} className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-gray-200 bg-white text-gray-600 transition hover:border-indigo-400 hover:text-indigo-600 disabled:opacity-40 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-300"><RotateCcw className="h-3.5 w-3.5" /></button>
                      <button type="button" disabled={isBusy} onClick={() => onQuickTransformBaseImage('rotate-cw')} title={t("顺时针旋转 90°")} aria-label={t("顺时针旋转 90°")} className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-gray-200 bg-white text-gray-600 transition hover:border-indigo-400 hover:text-indigo-600 disabled:opacity-40 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-300"><RotateCw className="h-3.5 w-3.5" /></button>
                      <button type="button" disabled={isBusy} onClick={() => onQuickTransformBaseImage('flip-h')} title={t("水平翻转")} aria-label={t("水平翻转")} className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-gray-200 bg-white text-gray-600 transition hover:border-indigo-400 hover:text-indigo-600 disabled:opacity-40 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-300"><FlipHorizontal2 className="h-3.5 w-3.5" /></button>
                      <button type="button" disabled={isBusy} onClick={() => onQuickTransformBaseImage('flip-v')} title={t("垂直翻转")} aria-label={t("垂直翻转")} className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-gray-200 bg-white text-gray-600 transition hover:border-indigo-400 hover:text-indigo-600 disabled:opacity-40 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-300"><FlipVertical2 className="h-3.5 w-3.5" /></button>
                    </>}
                    {onClearBaseImage && (
                      <button type="button" disabled={isBusy} onClick={onClearBaseImage} title={t("清空底图")} aria-label={t("清空底图")} className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-gray-200 bg-white text-gray-500 transition hover:border-red-300 hover:bg-red-50 hover:text-red-600 disabled:opacity-40 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-400 dark:hover:border-red-800 dark:hover:bg-red-950/40 dark:hover:text-red-400"><Trash2 className="h-3.5 w-3.5" /></button>
                    )}
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-gray-100 px-3 py-1.5 text-meta text-gray-500 dark:border-gray-800 dark:text-gray-400">
                  <span>{t("当前底图 · {0} × {1}", [canvasProps.width, canvasProps.height])}</span>
                  {canImportBaseMeta && onImportBaseMeta && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={onImportBaseMeta}
                      className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-semibold text-indigo-600 transition hover:bg-indigo-50 hover:text-indigo-700 disabled:opacity-45 dark:text-indigo-400 dark:hover:bg-indigo-950/50 dark:hover:text-indigo-300"
                    >
                      <FileDown className="h-3.5 w-3.5" />
                      <span>{t("读入原图词参")}</span>
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <div className="appearance-group mt-4 flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-gray-300 bg-white/70 px-4 py-6 text-center text-xs text-gray-500 dark:border-gray-700 dark:bg-gray-900/60 dark:text-gray-400">
                <span>{t("选择底图")}</span>
                {onOpenPaintCanvas && (
                  <button
                    type="button"
                    disabled={isBusy || safeMode}
                    onClick={() => onOpenPaintCanvas(true)}
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-indigo-300 bg-indigo-50/70 px-3 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100 disabled:opacity-45 dark:border-indigo-800 dark:bg-indigo-950/40 dark:text-indigo-300"
                  >
                    <Paintbrush className="h-3.5 w-3.5" />
                    <span>{t("从空白画布起稿")}</span>
                  </button>
                )}
              </div>
            )}
            <div className="hidden" aria-hidden="true"><canvas ref={canvasProps.imageCanvasRef} /></div>
          </> : operation === 'outpaint' && !manualMaskEditing ? (
            <div className="mt-4 space-y-3">
              <div className="appearance-group rounded-lg border border-gray-200 bg-white p-3 dark:border-gray-700 dark:bg-gray-900">
                <div className="mb-3 flex items-center justify-between">
                  <span className="text-xs font-semibold text-gray-700 dark:text-gray-200">{t("智能画幅扩展")}</span>
                  <span className="text-meta font-mono text-gray-400">
                    {sourceSize.width && sourceSize.height ? `${sourceSize.width} × ${sourceSize.height} ➔ ${sourceSize.width + expansion.left + expansion.right} × ${sourceSize.height + expansion.top + expansion.bottom}` : ''}
                  </span>
                </div>

                {/* 可视化画幅模拟摆放台（“布”与可拖拽原图） */}
                <OutpaintCanvasStage
                  sourceWidth={sourceSize.width}
                  sourceHeight={sourceSize.height}
                  baseImagePreview={baseImagePreview}
                  expansion={expansion}
                  onExpansionChange={onExpansionChange}
                  selectedRatioId={selectedRatioId}
                  onSelectRatioId={outpaintRatioId => onDraftChange({ outpaintRatioId })}
                  isBusy={isBusy}
                />

                {/* 快捷像素加减 */}
                <div className="mt-3 grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => setCustomExpansion({ top: 128, right: 128, bottom: 128, left: 128 })}
                    className="appearance-group rounded-md border border-gray-200 bg-white px-2 py-1.5 text-meta font-medium text-gray-700 transition hover:bg-indigo-50 hover:text-indigo-600 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-300"
                  >
                    {t("四周 +128px")}</button>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => setCustomExpansion({ top: 64, right: 64, bottom: 64, left: 64 })}
                    className="appearance-group rounded-md border border-gray-200 bg-white px-2 py-1.5 text-meta font-medium text-gray-700 transition hover:bg-indigo-50 hover:text-indigo-600 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-300"
                  >
                    {t("四周 +64px")}</button>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => setCustomExpansion({ top: 0, right: 128, bottom: 0, left: 128 })}
                    className="appearance-group rounded-md border border-gray-200 bg-white px-2 py-1.5 text-meta font-medium text-gray-700 transition hover:bg-indigo-50 hover:text-indigo-600 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-300"
                  >
                    {t("左右 +128px")}</button>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => setCustomExpansion({ top: 0, right: 0, bottom: 0, left: 0 })}
                    className="appearance-group rounded-md border border-gray-200 bg-white px-2 py-1.5 text-meta font-medium text-gray-500 transition hover:bg-red-50 hover:text-red-600 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-400"
                  >
                    {t("清零重置")}</button>
                </div>

                {/* 四周像素精确数值调节 */}
                <div className="mt-3 grid grid-cols-2 gap-2">
                  {(['top', 'right', 'bottom', 'left'] as const).map(side => (
                    <label key={side} className="text-meta text-gray-500 dark:text-gray-400">
                      {({ top: t("上 (top)"), right: t("右 (right)"), bottom: t("下 (bottom)"), left: t("左 (left)") } as const)[side]}
                      <input
                        disabled={isBusy}
                        type="number"
                        min="0"
                        step="64"
                        value={expansion[side]}
                        onChange={event => setCustomExpansion({ ...expansion, [side]: Math.max(0, Number(event.target.value) || 0) })}
                        className="mt-1 h-9 w-full rounded-lg border border-gray-300 bg-white px-2 font-mono text-sm dark:border-gray-700 dark:bg-gray-900"
                      />
                    </label>
                  ))}
                </div>
                <button
                  disabled={isBusy || expansionApplied}
                  type="button"
                  onClick={onApplyOutpaint}
                  className="mt-3 h-9 w-full rounded-lg bg-indigo-700 dark:bg-gradient-to-r dark:from-indigo-600/90 dark:to-violet-700/90 dark:hover:from-indigo-500 dark:hover:to-violet-600 px-3 py-2 text-xs font-bold text-white shadow transition hover:bg-indigo-600 disabled:opacity-40"
                >
                  {expansionApplied && Object.values(appliedExpansion).some(Boolean) ? t("画布扩展已应用") : Object.values(appliedExpansion).some(Boolean) ? t("更新画布扩展") : t("应用画布扩展")}
                </button>
              </div>

              {/* 隐藏画布 ref 挂载 */}
              <div className="hidden" aria-hidden="true">
                <ImageEditCanvas {...canvasProps} />
              </div>

              {/* 手动调整蒙版开关 */}
              <button
                type="button"
                role="switch"
                aria-checked={manualMaskEditing}
                disabled={isBusy || safeMode}
                onClick={() => onManualMaskEditingChange(!manualMaskEditing)}
                className="appearance-group flex w-full items-center justify-between gap-3 rounded-lg border border-gray-200 bg-white px-3 py-2.5 text-left text-xs font-semibold text-gray-600 transition hover:border-indigo-300 disabled:cursor-not-allowed disabled:opacity-60 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300 dark:hover:border-indigo-700"
              >
                <span>{t("手动调整蒙版")}</span>
                <span className={`relative h-5 w-9 flex-none rounded-full transition-colors ${manualMaskEditing ? 'bg-indigo-500' : 'bg-gray-300 dark:bg-gray-700'}`}>
                  <span className={`absolute left-0.5 top-0.5 h-4 w-4 rounded-full bg-white shadow-sm transition-transform ${manualMaskEditing ? 'translate-x-4' : 'translate-x-0'}`} />
                </span>
              </button>
            </div>
          ) : (
            <div className="mt-4">
              <div className="mb-2 flex items-center justify-between gap-3">
                <span className="text-xs font-semibold text-gray-700 dark:text-gray-200">{t("编辑画板")}</span>

              </div>
              <ImageEditCanvas {...canvasProps} />
              {/* 画板直接交互工具栏（画笔/橡皮擦/笔刷大小/撤销重做等） */}
              <div className="mt-3">
                {renderMaskToolbox()}
              </div>
              {operation === 'outpaint' && (
                <div className="mt-3">
                  <button
                    type="button"
                    role="switch"
                    aria-checked={manualMaskEditing}
                    disabled={isBusy || safeMode}
                    onClick={() => onManualMaskEditingChange(!manualMaskEditing)}
                    className="appearance-group flex w-full items-center justify-between gap-3 rounded-lg border border-gray-200 bg-white px-3 py-2.5 text-left text-xs font-semibold text-gray-600 transition hover:border-indigo-300 disabled:cursor-not-allowed disabled:opacity-60 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300 dark:hover:border-indigo-700"
                  >
                    <span>
                      <span className="block">{t("手动调整蒙版")}</span>
                    </span>
                    <span className={`relative h-5 w-9 flex-none rounded-full transition-colors ${manualMaskEditing ? 'bg-indigo-500' : 'bg-gray-300 dark:bg-gray-700'}`}>
                      <span className={`absolute left-0.5 top-0.5 h-4 w-4 rounded-full bg-white shadow-sm transition-transform ${manualMaskEditing ? 'translate-x-4' : 'translate-x-0'}`} />
                    </span>
                  </button>
                </div>
              )}
            </div>
          )}
          {normalization && (operation !== 'image-to-image' || sizeMode === 'original') && <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200"><div className="font-semibold">{t("底图尺寸需要规范化")}</div><div className="mt-1 leading-5">{t("当前 {0} × {1}，需调整为 {2} × {3}", [normalization.sourceWidth, normalization.sourceHeight, normalization.targetWidth, normalization.targetHeight])}</div><div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-3"><button disabled={isBusy} type="button" onClick={() => onNormalize('crop')} className="rounded-md bg-amber-100 px-2 py-1.5 font-semibold hover:bg-amber-200 disabled:opacity-50 dark:bg-amber-900/50 dark:hover:bg-amber-900">{t("居中裁剪（推荐）")}</button><button disabled={isBusy} type="button" onClick={() => onNormalize('contain')} className="appearance-group rounded-md bg-white/80 px-2 py-1.5 font-semibold hover:bg-white disabled:opacity-50 dark:bg-gray-900/60 dark:hover:bg-gray-900">{t("完整保留并填充")}</button><button disabled={isBusy} type="button" onClick={() => onNormalize('stretch')} className="appearance-group rounded-md bg-white/80 px-2 py-1.5 font-semibold hover:bg-white disabled:opacity-50 dark:bg-gray-900/60 dark:hover:bg-gray-900">{t("直接缩放")}</button></div></div>}
        </section>
      </LabModuleSection>

      <LabModuleSection moduleId="editSettings" label={t("编辑参数")} defaultCollapsed={isModuleCollapsed(layout, 'editSettings')} locked={Boolean(sectionLocks?.params)} onToggleLock={onToggleSectionLock ? () => onToggleSectionLock('params') : undefined} className={mobileTab === 'params' ? 'block' : 'hidden'}>
        <section className="space-y-4">
          <div>
            <div className="mb-1 flex items-center justify-between">
              <label className="block text-xs font-semibold text-gray-600 dark:text-gray-300">Strength</label>
              <input
                type="number"
                min="0"
                max="1"
                step="0.01"
                aria-label={t("Strength 数值")}
                disabled={isBusy}
                value={strengthDraft ?? strength.toFixed(2)}
                onChange={event => handleUnitDraftChange(event.target.value, setStrengthDraft, onStrengthChange)}
                onBlur={() => commitUnitDraft(strengthDraft, strength, setStrengthDraft, onStrengthChange)}
                onKeyDown={event => {
                  if (event.key === 'Enter') { event.preventDefault(); event.currentTarget.blur(); }
                  else if (event.key === 'Escape') { setStrengthDraft(null); event.currentTarget.blur(); }
                }}
                className="w-16 rounded border border-gray-200 bg-gray-50 px-1.5 py-0.5 text-right font-mono text-xs font-semibold tabular-nums text-indigo-600 outline-none transition focus:border-indigo-500 focus:bg-white dark:border-gray-700 dark:bg-gray-800 dark:text-indigo-400 dark:focus:border-indigo-400 dark:focus:bg-gray-900"
              />
            </div>
            <input disabled={isBusy} type="range" min="0" max="1" step="0.01" aria-label="Strength" value={strength} onChange={event => { setStrengthDraft(null); onStrengthChange(Number(event.target.value)); }} className="w-full cursor-pointer accent-indigo-500 disabled:cursor-not-allowed disabled:opacity-50" />
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between">
              <label className="block text-xs font-semibold text-gray-600 dark:text-gray-300">Noise</label>
              <input
                type="number"
                min="0"
                max="1"
                step="0.01"
                aria-label={t("Noise 数值")}
                disabled={isBusy}
                value={noiseDraft ?? noise.toFixed(2)}
                onChange={event => handleUnitDraftChange(event.target.value, setNoiseDraft, onNoiseChange)}
                onBlur={() => commitUnitDraft(noiseDraft, noise, setNoiseDraft, onNoiseChange)}
                onKeyDown={event => {
                  if (event.key === 'Enter') { event.preventDefault(); event.currentTarget.blur(); }
                  else if (event.key === 'Escape') { setNoiseDraft(null); event.currentTarget.blur(); }
                }}
                className="w-16 rounded border border-gray-200 bg-gray-50 px-1.5 py-0.5 text-right font-mono text-xs font-semibold tabular-nums text-indigo-600 outline-none transition focus:border-indigo-500 focus:bg-white dark:border-gray-700 dark:bg-gray-800 dark:text-indigo-400 dark:focus:border-indigo-400 dark:focus:bg-gray-900"
              />
            </div>
            <input disabled={isBusy} type="range" min="0" max="1" step="0.01" aria-label="Noise" value={noise} onChange={event => { setNoiseDraft(null); onNoiseChange(Number(event.target.value)); }} className="w-full cursor-pointer accent-indigo-500 disabled:cursor-not-allowed disabled:opacity-50" />
          </div>
          {operation === 'image-to-image' && onColorCorrectChange && (
            <button
              type="button"
              role="switch"
              aria-checked={Boolean(draft.colorCorrect)}
              disabled={isBusy}
              onClick={() => onColorCorrectChange(!draft.colorCorrect)}
              className="appearance-group flex w-full items-center justify-between gap-3 rounded-lg border border-gray-200 bg-white px-3 py-2 text-left text-xs font-semibold text-gray-700 transition hover:border-indigo-300 disabled:cursor-not-allowed disabled:opacity-50 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200 dark:hover:border-indigo-700"
            >
              <span>{t("色彩校正")}</span>
              <span className={`relative h-5 w-9 flex-none rounded-full transition-colors ${draft.colorCorrect ? 'bg-indigo-500' : 'bg-gray-300 dark:bg-gray-700'}`}>
                <span className={`absolute left-0.5 top-0.5 h-4 w-4 rounded-full bg-white shadow-sm transition-transform ${draft.colorCorrect ? 'translate-x-4' : 'translate-x-0'}`} />
              </span>
            </button>
          )}
          {(operation === 'inpaint' || (operation === 'outpaint' && manualMaskEditing)) && <>
            {operation === 'inpaint' && <label className="flex items-center justify-between gap-3 text-xs font-semibold text-gray-600 dark:text-gray-300"><span>{t("聚焦重绘")}</span><input disabled={isBusy || safeMode} type="checkbox" checked={focused} onChange={event => onFocusedChange(event.target.checked)} className="h-4 w-4 accent-amber-500" /></label>}
            {focused && <div className="space-y-2">
              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label className="block text-xs font-semibold text-gray-600 dark:text-gray-300">{t("最小上下文")}</label>
                  <div className="flex items-center gap-1">
                    <input
                      type="number"
                      min="32"
                      max="96"
                      step="8"
                      aria-label={t("最小上下文数值")}
                      disabled={isBusy || safeMode}
                      value={minimumContextValue}
                      onChange={event => setMinimumContextValue(event.target.value)}
                      onBlur={() => commitNumericDraft(minimumContextValue, minimumContextArea, 32, 96, setMinimumContextValue, onMinimumContextAreaChange)}
                      onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); event.currentTarget.blur(); } }}
                      className="w-16 rounded border border-gray-200 bg-gray-50 px-1.5 py-0.5 text-right font-mono text-xs font-semibold text-amber-600 outline-none transition focus:border-amber-500 focus:bg-white dark:border-gray-700 dark:bg-gray-800 dark:text-amber-400 dark:focus:border-amber-400 dark:focus:bg-gray-900"
                    />
                    <span className="font-mono text-xs text-gray-400">px</span>
                  </div>
                </div>
                <input disabled={isBusy || safeMode} type="range" min="32" max="96" step="8" aria-label={t("最小上下文")} value={minimumContextArea} onChange={event => onMinimumContextAreaChange(Number(event.target.value))} className="w-full cursor-pointer accent-amber-500 disabled:cursor-not-allowed disabled:opacity-45" />
              </div>
            </div>}
          </>}
        </section>
      </LabModuleSection>

      <LabModuleSection moduleId="params" label={t("参数设置")} defaultCollapsed={isModuleCollapsed(layout, 'params')} locked={Boolean(sectionLocks?.params)} onToggleLock={onToggleSectionLock ? () => onToggleSectionLock('params') : undefined} className={mobileTab === 'params' ? 'block' : 'hidden'}>
        {operation === 'image-to-image' && <div className="mb-4 space-y-2 text-xs">
          <label className="flex items-center justify-between gap-2 font-semibold text-gray-600 dark:text-gray-300">
            {t("输出尺寸")}<select aria-label={t("图生图输出尺寸")} disabled={isBusy} value={sizeMode} onChange={event => onDraftChange({ imageToImageSizeMode: event.target.value as ImageToImageSizeMode })} className="min-w-0 rounded-lg border border-gray-200 bg-gray-50 px-2 py-1.5 text-xs outline-none focus:border-indigo-500 disabled:opacity-50 dark:border-gray-700 dark:bg-gray-800">
              <option value="original">{t("保留底图尺寸")}</option>
              <option value="free">{t("等比缩至免费像素范围")}</option>
              <option value="custom">{t("自定义尺寸")}</option>
            </select>
          </label>
          {sizeMode === 'custom' && <div className="space-y-2">
            <div className="flex flex-wrap gap-1.5">
              {IMG2IMG_DIMENSION_PRESETS.map(preset => {
                const active = selectableParams.width === preset.width && selectableParams.height === preset.height;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    disabled={isBusy}
                    onClick={() => onDraftChange({ params: { ...selectableParams, width: preset.width, height: preset.height } })}
                    className={`rounded-md border px-2 py-1 font-mono text-[11px] font-medium transition disabled:opacity-45 ${
                      active
                        ? 'border-indigo-500 bg-indigo-50 text-indigo-700 dark:border-indigo-400 dark:bg-indigo-950/50 dark:text-indigo-200'
                        : 'border-gray-200 bg-white text-gray-600 hover:border-indigo-300 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-300'
                    }`}
                  >
                    {preset.width}×{preset.height}
                  </button>
                );
              })}
            </div>
            <div className="flex items-center gap-1.5">
              <label className="flex min-w-0 flex-1 items-center gap-1.5 text-gray-500 dark:text-gray-400">
                <span className="shrink-0">{t("宽度")}</span>
                <input
                  type="number"
                  aria-label={t("图生图输出{0}", [t('宽度')])}
                  min={IMAGE_EDIT_MIN_DIMENSION}
                  max={IMAGE_EDIT_MAX_DIMENSION}
                  step={IMAGE_EDIT_MIN_DIMENSION}
                  disabled={isBusy}
                  value={selectableParams.width}
                  onChange={event => {
                    const nextW = Number(event.target.value);
                    if (lockCustomAspect && canvasProps.width > 0 && canvasProps.height > 0 && nextW > 0) {
                      const ratioH = Math.max(IMAGE_EDIT_MIN_DIMENSION, Math.min(IMAGE_EDIT_MAX_DIMENSION, Math.round((nextW * canvasProps.height / canvasProps.width) / 64) * 64));
                      onDraftChange({ params: { ...selectableParams, width: nextW, height: ratioH } });
                    } else {
                      onDraftChange({ params: { ...selectableParams, width: nextW } });
                    }
                  }}
                  className="w-full min-w-0 rounded-lg border border-gray-200 bg-gray-50 px-2 py-1.5 font-mono outline-none focus:border-indigo-500 disabled:opacity-50 dark:border-gray-700 dark:bg-gray-800"
                />
              </label>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => onDraftChange({ params: { ...selectableParams, width: selectableParams.height, height: selectableParams.width } })}
                title={t("互换宽高")}
                aria-label={t("互换宽高")}
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-gray-200 bg-white text-gray-500 transition hover:border-indigo-400 hover:text-indigo-600 disabled:opacity-45 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-300"
              >
                <ArrowLeftRight className="h-3.5 w-3.5" />
              </button>
              <label className="flex min-w-0 flex-1 items-center gap-1.5 text-gray-500 dark:text-gray-400">
                <span className="shrink-0">{t("高度")}</span>
                <input
                  type="number"
                  aria-label={t("图生图输出{0}", [t('高度')])}
                  min={IMAGE_EDIT_MIN_DIMENSION}
                  max={IMAGE_EDIT_MAX_DIMENSION}
                  step={IMAGE_EDIT_MIN_DIMENSION}
                  disabled={isBusy}
                  value={selectableParams.height}
                  onChange={event => {
                    const nextH = Number(event.target.value);
                    if (lockCustomAspect && canvasProps.width > 0 && canvasProps.height > 0 && nextH > 0) {
                      const ratioW = Math.max(IMAGE_EDIT_MIN_DIMENSION, Math.min(IMAGE_EDIT_MAX_DIMENSION, Math.round((nextH * canvasProps.width / canvasProps.height) / 64) * 64));
                      onDraftChange({ params: { ...selectableParams, width: ratioW, height: nextH } });
                    } else {
                      onDraftChange({ params: { ...selectableParams, height: nextH } });
                    }
                  }}
                  className="w-full min-w-0 rounded-lg border border-gray-200 bg-gray-50 px-2 py-1.5 font-mono outline-none focus:border-indigo-500 disabled:opacity-50 dark:border-gray-700 dark:bg-gray-800"
                />
              </label>
              {canvasProps.width > 0 && canvasProps.height > 0 && (
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => setLockCustomAspect(v => !v)}
                  title={lockCustomAspect ? t("已锁定底图比例") : t("锁定底图比例")}
                  aria-label={lockCustomAspect ? t("已锁定底图比例") : t("锁定底图比例")}
                  aria-pressed={lockCustomAspect}
                  className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border transition disabled:opacity-45 ${
                    lockCustomAspect
                      ? 'border-indigo-500 bg-indigo-50 text-indigo-600 dark:border-indigo-400 dark:bg-indigo-950/50 dark:text-indigo-300'
                      : 'border-gray-200 bg-white text-gray-500 hover:border-indigo-400 hover:text-indigo-600 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-300'
                  }`}
                >
                  {lockCustomAspect ? <Lock className="h-3.5 w-3.5" /> : <Unlock className="h-3.5 w-3.5" />}
                </button>
              )}
            </div>
          </div>}
          {canvasProps.width > 0 && <div className="text-gray-500 dark:text-gray-400">{t("底图 {0} × {1} → 输出 {2} × {3}", [canvasProps.width, canvasProps.height, outputSize.width, outputSize.height])}</div>}
          {(() => {
            if (!validateImageEditDimensions(outputSize.width, outputSize.height)) return null;
            const snapped = snapImageEditDimensions(outputSize.width, outputSize.height);
            return <div role="status" className="space-y-1 text-amber-700 dark:text-amber-300">
              <div>{t("当前输出 {0} × {1} 不是官方合法尺寸", [outputSize.width, outputSize.height])}</div>
              <button type="button" disabled={isBusy} onClick={() => onDraftChange({ imageToImageSizeMode: 'custom', params: { ...selectableParams, width: snapped.width, height: snapped.height } })} className="mobile-touch rounded-lg border border-amber-400 px-2 py-1 text-xs font-semibold disabled:opacity-40 dark:border-amber-700">{t("使用最近合法尺寸 {0} × {1}", [snapped.width, snapped.height])}</button>
            </div>;
          })()}
        </div>}
        <ChainEditorParams params={selectableParams} prompt={draft.prompt} setParams={params => onDraftChange({ params })} canEdit={!isBusy} markChange={() => undefined} hideResolution mode={operation} forceEmptySeed={forceEmptySeed} onForceEmptySeedChange={onForceEmptySeedChange} enforceFreeStepLimit={enforceFreeStepLimit} />
      </LabModuleSection>

      <ReferenceWorkspace
        params={selectableParams}
        setParams={params => onDraftChange({ params })}
        markChange={() => undefined}
        apiKey={apiKey}
        notify={notify}
        operation={operation}
        visible={mobileTab === 'reference'}
        locked={Boolean(sectionLocks?.references)}
        onToggleLock={onToggleSectionLock ? () => onToggleSectionLock('references') : undefined}
      />
    </div>
  </div>
  </PromptLibraryWorkspace>;
};
