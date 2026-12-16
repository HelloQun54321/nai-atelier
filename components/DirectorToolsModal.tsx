import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRightLeft,
  Download,
  Eraser,
  ImagePlus,
  LoaderCircle,
  Palette,
  PenTool,
  Scissors,
  Smile,
  Sparkles,
  WandSparkles,
  X,
} from 'lucide-react';
import { t, useLanguage } from '../services/i18n';
import {
  BG_REMOVAL_VARIANT_LABELS,
  downloadAugmentImage,
  estimateAugmentCost,
  formatEmotionAugmentPrompt,
  NAI_AUGMENT_EMOTIONS,
  NAI_AUGMENT_TOOLS,
  prepareImageForAugment,
  runNaiAugment,
  type NaiAugmentImage,
  type NaiAugmentReqType,
} from '../services/naiAugment';
import { beginExportTarget } from '../services/exportLocation';
import { useConfirmDialog } from './ConfirmDialog';

export interface DirectorToolsModalProps {
  open: boolean;
  /** 源图片 URL 或 DataURL。 */
  imageUrl: string | null;
  sourceWidth?: number;
  sourceHeight?: number;
  apiKey: string;
  opusActive?: boolean;
  perUseChannel?: boolean;
  notify?: (message: string, type?: 'success' | 'error') => void;
  onClose: () => void;
  /** 将导演工具成品直接设为图生图底图。 */
  onUseAsBaseImage?: (dataUrl: string, reqType: NaiAugmentReqType) => void | Promise<void>;
}

const TOOL_ICONS: Record<NaiAugmentReqType, React.ReactNode> = {
  'bg-removal': <Scissors className="h-4 w-4" />,
  lineart: <PenTool className="h-4 w-4" />,
  sketch: <WandSparkles className="h-4 w-4" />,
  colorize: <Palette className="h-4 w-4" />,
  emotion: <Smile className="h-4 w-4" />,
  declutter: <Eraser className="h-4 w-4" />,
};

const CHECKERBOARD_STYLE: React.CSSProperties = {
  backgroundImage:
    'linear-gradient(45deg, rgba(148,163,184,0.22) 25%, transparent 25%), linear-gradient(-45deg, rgba(148,163,184,0.22) 25%, transparent 25%), linear-gradient(45deg, transparent 75%, rgba(148,163,184,0.22) 75%), linear-gradient(-45deg, transparent 75%, rgba(148,163,184,0.22) 75%)',
  backgroundSize: '16px 16px',
  backgroundPosition: '0 0, 0 8px, 8px -8px, -8px 0px',
};

export const DirectorToolsModal: React.FC<DirectorToolsModalProps> = ({
  open,
  imageUrl,
  sourceWidth = 832,
  sourceHeight = 1216,
  apiKey,
  opusActive = false,
  perUseChannel = false,
  notify,
  onClose,
  onUseAsBaseImage,
}) => {
  useLanguage();
  const confirmAction = useConfirmDialog();

  const [reqType, setReqType] = useState<NaiAugmentReqType>('bg-removal');
  const [workingSource, setWorkingSource] = useState<string | null>(imageUrl);
  const [dimensions, setDimensions] = useState<{ width: number; height: number }>({
    width: sourceWidth || 832,
    height: sourceHeight || 1216,
  });
  const [defry, setDefry] = useState(0);
  const [prompt, setPrompt] = useState('');
  const [emotion, setEmotion] = useState('happy');
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<NaiAugmentImage[]>([]);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [showOriginal, setShowOriginal] = useState(false);

  // 打开或更换外部输入图时同步源图状态
  useEffect(() => {
    if (!open) return;
    setWorkingSource(imageUrl);
    setDimensions({ width: sourceWidth || 832, height: sourceHeight || 1216 });
    setResults([]);
    setSelectedIndex(0);
    setError(null);
    setShowOriginal(false);
  }, [open, imageUrl, sourceWidth, sourceHeight]);

  // Esc 关闭
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !running) {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, running, onClose]);

  const activeTool = useMemo(
    () => NAI_AUGMENT_TOOLS.find(item => item.id === reqType) || NAI_AUGMENT_TOOLS[0],
    [reqType],
  );

  const estimate = useMemo(
    () => estimateAugmentCost(reqType, dimensions.width, dimensions.height, { opusActive, perUseChannel }),
    [reqType, dimensions.width, dimensions.height, opusActive, perUseChannel],
  );

  if (!open) return null;

  const activeResult = results[selectedIndex] || null;
  const displayedImage = showOriginal ? workingSource : (activeResult?.dataUrl || workingSource);

  const handleRun = async () => {
    if (!workingSource || running) return;
    setError(null);
    if (!perUseChannel && estimate.cost > 0) {
      const confirmed = await confirmAction({
        title: t('执行「{0}」？', [t(activeTool.label)]),
        message: estimate.alwaysPaid
          ? t('去除背景始终消耗 Anlas（{0}，以官方实际结算为准）。', [estimate.label])
          : t('预计消耗 {0}（以官方实际结算为准）。', [estimate.label]),
        confirmLabel: t('确认执行'),
      });
      if (!confirmed) return;
    }

    setRunning(true);
    try {
      const prepared = await prepareImageForAugment(workingSource);
      setDimensions({ width: prepared.width, height: prepared.height });
      const finalPrompt = reqType === 'emotion'
        ? formatEmotionAugmentPrompt(emotion, prompt)
        : reqType === 'colorize'
          ? prompt.trim()
          : undefined;

      const response = await runNaiAugment({
        reqType,
        imageDataUrl: prepared.dataUrl,
        width: prepared.width,
        height: prepared.height,
        defry: activeTool.supportsDefry ? defry : undefined,
        prompt: finalPrompt,
        apiKey,
      });
      setResults(response.images);
      setSelectedIndex(0);
      setShowOriginal(false);
    } catch (err) {
      const message = err instanceof Error ? err.message : t('导演工具处理失败');
      setError(message);
      notify?.(message, 'error');
    } finally {
      setRunning(false);
    }
  };

  const handleApplyAsBase = async () => {
    if (!activeResult || !onUseAsBaseImage) return;
    await onUseAsBaseImage(activeResult.dataUrl, reqType);
    onClose();
  };

  const handleChainResult = () => {
    if (!activeResult) return;
    setWorkingSource(activeResult.dataUrl);
    setResults([]);
    setSelectedIndex(0);
    setShowOriginal(false);
    notify?.(t('已将当前结果设为继续处理源图'), 'success');
  };

  const handleDownload = async () => {
    if (!activeResult) return;
    const target = beginExportTarget();
    try {
      const receipt = await downloadAugmentImage(activeResult.dataUrl, reqType, selectedIndex, target);
      notify?.(receipt.path ? t('已保存到 {0}', [receipt.path]) : t('已开始下载'), 'success');
    } catch (err) {
      notify?.(err instanceof Error ? err.message : t('保存失败'), 'error');
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t('导演工具')}
      className="fixed inset-0 z-[1300] flex items-center justify-center bg-black/60 p-3 backdrop-blur-sm sm:p-6"
      onClick={() => { if (!running) onClose(); }}
    >
      <div
        className="appearance-panel flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-2xl dark:border-gray-800 dark:bg-gray-900"
        onClick={event => event.stopPropagation()}
      >
        {/* 顶栏 */}
        <div className="flex h-12 shrink-0 items-center justify-between border-b border-gray-200 px-4 dark:border-gray-800">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-indigo-500" />
            <h2 className="text-sm font-bold text-gray-900 dark:text-gray-100">{t('导演工具')}</h2>
            <span className="rounded-md bg-gray-100 px-1.5 py-0.5 font-mono text-[11px] text-gray-500 dark:bg-gray-800 dark:text-gray-400">
              {dimensions.width} × {dimensions.height}
            </span>
          </div>
          <button
            type="button"
            disabled={running}
            onClick={onClose}
            aria-label={t('关闭')}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-gray-500 hover:bg-gray-100 hover:text-gray-800 disabled:opacity-40 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-gray-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* 主内容：左预览右控制 */}
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto lg:flex-row lg:overflow-hidden">
          {/* 左侧预览 */}
          <div className="flex min-h-[260px] flex-1 flex-col border-b border-gray-200 bg-gray-50 p-4 dark:border-gray-800 dark:bg-gray-950/60 lg:border-b-0 lg:border-r">
            <div
              className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden rounded-xl border border-gray-200 dark:border-gray-800"
              style={CHECKERBOARD_STYLE}
              data-safe-mode-work="true"
            >
              {displayedImage ? (
                <img
                  src={displayedImage}
                  alt={showOriginal ? t('原图') : t(activeTool.label)}
                  data-safe-mode-image="true"
                  className="max-h-[58vh] w-auto max-w-full object-contain"
                />
              ) : (
                <span className="text-xs text-gray-400">{t('暂无图片')}</span>
              )}

              {activeResult && (
                <button
                  type="button"
                  onPointerDown={() => setShowOriginal(true)}
                  onPointerUp={() => setShowOriginal(false)}
                  onPointerLeave={() => setShowOriginal(false)}
                  className="absolute right-3 top-3 rounded-lg bg-black/60 px-2.5 py-1 text-xs font-medium text-white backdrop-blur-sm hover:bg-black/75"
                >
                  {showOriginal ? t('原图') : t('按住对比')}
                </button>
              )}

              {running && (
                <div className="absolute inset-0 flex items-center justify-center bg-black/35 backdrop-blur-[1px]">
                  <div className="flex items-center gap-2 rounded-xl bg-gray-900/90 px-4 py-2.5 text-xs font-semibold text-white shadow-lg">
                    <LoaderCircle className="h-4 w-4 animate-spin" />
                    <span>{t('处理中…')}</span>
                  </div>
                </div>
              )}
            </div>

            {/* 多结果切换条（bg-removal 返回 3 张变体） */}
            {results.length > 1 && (
              <div className="mt-3 grid grid-cols-3 gap-2">
                {results.map((item, idx) => (
                  <button
                    key={item.name}
                    type="button"
                    onClick={() => { setSelectedIndex(idx); setShowOriginal(false); }}
                    className={`flex items-center gap-2 rounded-lg border p-1.5 text-left transition ${
                      selectedIndex === idx
                        ? 'border-indigo-500 bg-indigo-50/70 dark:border-indigo-400 dark:bg-indigo-950/40'
                        : 'border-gray-200 bg-white hover:border-gray-300 dark:border-gray-800 dark:bg-gray-900'
                    }`}
                  >
                    <div className="h-10 w-10 shrink-0 overflow-hidden rounded" style={CHECKERBOARD_STYLE}>
                      <img src={item.dataUrl} alt="" data-safe-mode-image="true" className="h-full w-full object-cover" />
                    </div>
                    <span className="truncate text-xs font-semibold text-gray-700 dark:text-gray-200">
                      {t(BG_REMOVAL_VARIANT_LABELS[idx] || `#${idx + 1}`)}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* 右侧控制栏 */}
          <div className="flex w-full shrink-0 flex-col justify-between gap-4 p-4 lg:w-80 lg:overflow-y-auto">
            <div className="space-y-4">
              {/* 6 大工具 */}
              <div className="grid grid-cols-2 gap-2">
                {NAI_AUGMENT_TOOLS.map(tool => {
                  const active = tool.id === reqType;
                  return (
                    <button
                      key={tool.id}
                      type="button"
                      disabled={running}
                      aria-pressed={active}
                      onClick={() => { setReqType(tool.id); setError(null); }}
                      className={`flex h-10 items-center justify-center gap-1.5 rounded-lg border px-2 text-xs font-semibold disabled:opacity-50 ${
                        active
                          ? 'border-indigo-600 bg-indigo-600 text-white shadow-sm dark:border-indigo-500 dark:bg-indigo-500 dark:text-white'
                          : 'border-gray-200 bg-white text-gray-700 hover:border-indigo-300 dark:border-gray-700 dark:bg-gray-800/70 dark:text-gray-200'
                      }`}
                    >
                      {TOOL_ICONS[tool.id]}
                      <span>{t(tool.label)}</span>
                    </button>
                  );
                })}
              </div>

              {/* 表情下拉 */}
              {activeTool.isEmotion && (
                <label className="block space-y-1.5">
                  <span className="text-xs font-semibold text-gray-600 dark:text-gray-300">{t('目标表情')}</span>
                  <select
                    disabled={running}
                    value={emotion}
                    onChange={event => setEmotion(event.target.value)}
                    className="h-9 w-full rounded-lg border border-gray-300 bg-white px-2.5 text-xs text-gray-800 outline-none focus:border-indigo-500 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-100"
                  >
                    {NAI_AUGMENT_EMOTIONS.map(item => (
                      <option key={item.id} value={item.id}>{t(item.label)}</option>
                    ))}
                  </select>
                </label>
              )}

              {/* Defry 滑块 */}
              {activeTool.supportsDefry && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-gray-600 dark:text-gray-300">
                      {activeTool.isEmotion ? t('变化强度 (Defry)') : t('画面重绘度 (Defry)')}
                    </span>
                    <span className="font-mono font-semibold text-indigo-600 dark:text-indigo-400">{defry}</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={5}
                    step={1}
                    disabled={running}
                    value={defry}
                    onChange={event => setDefry(Number(event.target.value))}
                    className="w-full cursor-pointer accent-indigo-500"
                  />
                </div>
              )}

              {/* 引导提示词 */}
              {activeTool.supportsPrompt && (
                <label className="block space-y-1.5">
                  <span className="text-xs font-semibold text-gray-600 dark:text-gray-300">
                    {activeTool.isEmotion ? t('补充细节（可选）') : t('上色提示词（可选）')}
                  </span>
                  <textarea
                    rows={3}
                    disabled={running}
                    value={prompt}
                    onChange={event => setPrompt(event.target.value)}
                    placeholder={activeTool.isEmotion ? 'blush, open mouth...' : 'warm lighting, blue eyes, blonde hair...'}
                    className="w-full resize-none rounded-lg border border-gray-300 bg-white px-2.5 py-2 text-xs text-gray-800 outline-none focus:border-indigo-500 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-100"
                  />
                </label>
              )}

              {/* 费用提醒（仅付费项显眼标注） */}
              {activeTool.alwaysPaid && !perUseChannel && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
                  {t('去除背景不计入 Opus 免费档，预计 {0}', [estimate.label])}
                </div>
              )}

              {error && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
                  {error}
                </div>
              )}
            </div>

            {/* 底部执行与成品动作 */}
            <div className="space-y-2 border-t border-gray-200 pt-3 dark:border-gray-800">
              <button
                type="button"
                disabled={running || !workingSource}
                onClick={() => void handleRun()}
                className="flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 text-xs font-bold text-white shadow transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {running ? <LoaderCircle className="h-4 w-4 animate-spin" /> : TOOL_ICONS[reqType]}
                <span>{running ? t('处理中…') : `${t(activeTool.label)} · ${t(estimate.label)}`}</span>
              </button>

              {activeResult && (
                <div className="grid grid-cols-2 gap-2">
                  {onUseAsBaseImage && (
                    <button
                      type="button"
                      disabled={running}
                      onClick={() => void handleApplyAsBase()}
                      className="col-span-2 flex h-9 items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3 text-xs font-semibold text-white transition hover:bg-emerald-500 disabled:opacity-50"
                    >
                      <ImagePlus className="h-4 w-4" />
                      <span>{t('设为图生图底图')}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={running}
                    onClick={handleChainResult}
                    className="flex h-9 items-center justify-center gap-1.5 rounded-lg border border-gray-300 bg-white px-2 text-xs font-semibold text-gray-700 hover:border-indigo-400 hover:text-indigo-600 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200"
                  >
                    <ArrowRightLeft className="h-3.5 w-3.5" />
                    <span>{t('继续处理')}</span>
                  </button>
                  <button
                    type="button"
                    disabled={running}
                    onClick={() => void handleDownload()}
                    className="flex h-9 items-center justify-center gap-1.5 rounded-lg border border-gray-300 bg-white px-2 text-xs font-semibold text-gray-700 hover:border-indigo-400 hover:text-indigo-600 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>{t('保存图片')}</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
