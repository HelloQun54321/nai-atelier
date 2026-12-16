import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Image as ImageIcon, LoaderCircle, SlidersHorizontal, Sparkles } from 'lucide-react';
import { t, useLanguage } from '../services/i18n';
import type { NAIParams } from '../types';
import { estimateImageEditCost, formatGenerationCostLabel } from '../services/anlasBudget';
import {
  computeEnhanceDimensions,
  ENHANCE_MAGNITUDE_PRESETS,
  type EnhanceMagnitude,
  type EnhanceScaleOption,
} from '../services/naiEnhance';
import { CloseButton } from './DesignSystem';
import { ImagePreviewPortal } from './ImagePreviewPortal';
import { useMobileHistoryLayer } from './MobileUI';
import { isTopmostModal, useModalA11y } from './useModalA11y';

export interface EnhanceSubmitConfig {
  strength: number;
  noise: number;
  scale: EnhanceScaleOption;
  width: number;
  height: number;
  colorCorrect: boolean;
}

export interface EnhanceImageModalProps {
  open: boolean;
  imageUrl: string | null;
  sourceWidth: number;
  sourceHeight: number;
  params: NAIParams;
  opusTier?: number;
  opusUsageExhausted?: boolean;
  perUseChannel?: boolean;
  isBusy?: boolean;
  onClose: () => void;
  onSubmit: (config: EnhanceSubmitConfig) => void | Promise<void>;
}

const DEFAULT_PRESET = ENHANCE_MAGNITUDE_PRESETS[2]; // 3 档 · 标准（S 0.50 / N 0.00）
const SCALE_OPTIONS: readonly EnhanceScaleOption[] = [1, 1.5];

const clampUnit = (value: number) => Math.max(0, Math.min(1, Number(value.toFixed(2))));

/** 一键增强（Enhance）参数弹窗：轻量配置倍率、官方 5 档力度与手动微调。 */
export const EnhanceImageModal: React.FC<EnhanceImageModalProps> = ({
  open,
  imageUrl,
  sourceWidth,
  sourceHeight,
  params,
  opusTier,
  opusUsageExhausted = false,
  perUseChannel = false,
  isBusy = false,
  onClose,
  onSubmit,
}) => {
  useLanguage();
  const [scale, setScale] = useState<EnhanceScaleOption>(1.5);
  const [strength, setStrength] = useState<number>(DEFAULT_PRESET.strength);
  const [noise, setNoise] = useState<number>(DEFAULT_PRESET.noise);
  const [colorCorrect, setColorCorrect] = useState<boolean>(false);
  const [advancedOpen, setAdvancedOpen] = useState<boolean>(false);
  const [hoveredMagnitude, setHoveredMagnitude] = useState<EnhanceMagnitude | null>(null);
  const [submitting, setSubmitting] = useState<boolean>(false);

  const dialogRef = useModalA11y<HTMLDivElement>(open);
  const pointerDownOnBackdropRef = useRef<boolean | null>(null);
  const isWorking = isBusy || submitting;

  useMobileHistoryLayer(open, () => {
    if (isWorking) return false;
    onClose();
  }, 'enhance');

  useEffect(() => {
    if (!open) return;
    setScale(1.5);
    setStrength(DEFAULT_PRESET.strength);
    setNoise(DEFAULT_PRESET.noise);
    setColorCorrect(false);
    setAdvancedOpen(false);
    setHoveredMagnitude(null);
  }, [open, imageUrl]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || isWorking || !isTopmostModal(dialogRef.current)) return;
      event.preventDefault();
      onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [dialogRef, isWorking, onClose, open]);

  const safeSourceWidth = Math.max(1, Math.round(Number(sourceWidth) || params.width || 832));
  const safeSourceHeight = Math.max(1, Math.round(Number(sourceHeight) || params.height || 1216));

  const targetSize = useMemo(
    () => computeEnhanceDimensions(safeSourceWidth, safeSourceHeight, scale),
    [safeSourceHeight, safeSourceWidth, scale],
  );

  const activePreset = useMemo(
    () => ENHANCE_MAGNITUDE_PRESETS.find(
      preset => Math.abs(preset.strength - strength) < 0.001 && Math.abs(preset.noise - noise) < 0.001,
    ) || null,
    [noise, strength],
  );

  const previewPreset = useMemo(
    () => (hoveredMagnitude
      ? ENHANCE_MAGNITUDE_PRESETS.find(preset => preset.magnitude === hoveredMagnitude) || null
      : activePreset),
    [activePreset, hoveredMagnitude],
  );

  const estimatedCost = useMemo(() => {
    if (perUseChannel) return 0;
    return estimateImageEditCost(
      params,
      'image-to-image',
      strength,
      false,
      opusTier,
      opusUsageExhausted,
      { width: targetSize.width, height: targetSize.height },
    );
  }, [opusTier, opusUsageExhausted, params, perUseChannel, strength, targetSize.height, targetSize.width]);

  const costLabel = perUseChannel
    ? t('按渠道计费')
    : t(formatGenerationCostLabel(estimatedCost, params.model));

  if (!open) return null;

  const dimensionsChanged = targetSize.width !== safeSourceWidth || targetSize.height !== safeSourceHeight;
  const displayStrength = previewPreset ? previewPreset.strength : strength;
  const displayNoise = previewPreset ? previewPreset.noise : noise;
  const displayPresetLabel = previewPreset ? t(previewPreset.label) : t('自定义');
  const hasCustomOverride = !activePreset || colorCorrect;
  const canSubmit = !isWorking && Boolean(imageUrl);

  const handleRequestClose = () => {
    if (!isWorking) onClose();
  };

  const handleSubmit = async (event?: React.FormEvent) => {
    event?.preventDefault();
    if (!canSubmit) return;
    setSubmitting(true);
    try {
      await onSubmit({
        strength,
        noise,
        scale,
        width: targetSize.width,
        height: targetSize.height,
        colorCorrect,
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ImagePreviewPortal>
      <div
        className="ui-backdrop-enter fixed inset-0 z-[1300] flex items-end justify-center bg-black/55 p-0 backdrop-blur-xs sm:items-center sm:p-4"
        onMouseDown={event => {
          pointerDownOnBackdropRef.current = event.target === event.currentTarget;
        }}
        onClick={event => {
          const startedOnBackdrop = pointerDownOnBackdropRef.current !== false;
          pointerDownOnBackdropRef.current = null;
          if (event.target === event.currentTarget && startedOnBackdrop) handleRequestClose();
        }}
      >
        <div
          ref={dialogRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby="enhance-image-modal-title"
          aria-busy={isWorking}
          onClick={event => event.stopPropagation()}
          className="appearance-panel mobile-safe-bottom flex max-h-[90dvh] w-full max-w-md flex-col overflow-hidden rounded-t-3xl border border-gray-200 bg-white shadow-2xl dark:border-gray-800 dark:bg-gray-900 sm:rounded-2xl"
        >
          {/* 顶栏 */}
          <div className="flex items-center justify-between gap-3 border-b border-gray-200 px-4 py-3 dark:border-gray-800">
            <div className="flex min-w-0 items-center gap-2">
              <span className="flex h-7 w-7 flex-none items-center justify-center rounded-lg bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-300">
                <Sparkles className="h-4 w-4" aria-hidden="true" />
              </span>
              <h2
                id="enhance-image-modal-title"
                className="truncate text-sm font-bold text-gray-900 dark:text-white"
              >
                {t('增强（Enhance）')}
              </h2>
            </div>
            <CloseButton size="sm" disabled={isWorking} onClick={handleRequestClose} />
          </div>

          <form
            onSubmit={event => { void handleSubmit(event); }}
            className="flex min-h-0 flex-1 flex-col"
          >
            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4">
              {/* 预览条 */}
              <div className="appearance-group flex items-center gap-3 rounded-xl border border-gray-200 bg-gray-50/80 p-2.5 dark:border-gray-800 dark:bg-gray-800/50">
                <div className="flex h-14 w-14 flex-none items-center justify-center overflow-hidden rounded-lg border border-gray-200/80 bg-gray-100 dark:border-gray-700/80 dark:bg-gray-900">
                  {imageUrl ? (
                    <img
                      src={imageUrl}
                      alt={t('待增强原图')}
                      data-safe-mode-image="true"
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <ImageIcon className="h-5 w-5 text-gray-400" aria-hidden="true" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5 font-mono text-xs font-semibold tabular-nums text-gray-800 dark:text-gray-100">
                    {dimensionsChanged ? (
                      <>
                        <span className="text-gray-500 dark:text-gray-400">
                          {safeSourceWidth} × {safeSourceHeight}
                        </span>
                        <span aria-hidden="true" className="text-gray-400 dark:text-gray-500">→</span>
                        <span className="text-indigo-600 dark:text-indigo-300">
                          {targetSize.width} × {targetSize.height}
                        </span>
                      </>
                    ) : (
                      <span>{targetSize.width} × {targetSize.height}</span>
                    )}
                  </div>
                  {targetSize.clamped && (
                    <span className="mt-1 inline-flex items-center rounded-md bg-amber-100 px-1.5 py-0.5 text-[11px] font-medium text-amber-700 dark:bg-amber-950/60 dark:text-amber-300">
                      {t('已按上限裁齐')}
                    </span>
                  )}
                </div>
              </div>

              {/* 放大倍率分段按钮 */}
              <div className="space-y-1.5">
                <span className="block text-xs font-semibold text-gray-700 dark:text-gray-200">
                  {t('放大倍率')}
                </span>
                <div
                  role="group"
                  aria-label={t('放大倍率')}
                  className="grid grid-cols-2 gap-1 rounded-xl bg-gray-100 p-1 dark:bg-gray-800/90"
                >
                  {SCALE_OPTIONS.map(option => {
                    const selected = scale === option;
                    return (
                      <button
                        key={option}
                        type="button"
                        disabled={isWorking}
                        aria-pressed={selected}
                        onClick={() => setScale(option)}
                        className={`rounded-lg px-3 py-2 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                          selected
                            ? 'bg-white text-indigo-600 shadow-xs dark:bg-gray-900 dark:text-indigo-300'
                            : 'text-gray-600 hover:text-gray-900 dark:text-gray-400 dark:hover:text-gray-200'
                        }`}
                      >
                        {option === 1 ? t('1× 原尺寸') : t('1.5× 放大')}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 力度档位 5 格分段按钮 */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-gray-700 dark:text-gray-200">
                    {t('增强力度')}
                  </span>
                  <span className="font-mono text-[11px] font-medium tabular-nums text-gray-500 dark:text-gray-400">
                    {displayPresetLabel} · S {displayStrength.toFixed(2)} / N {displayNoise.toFixed(2)}
                  </span>
                </div>
                <div
                  role="group"
                  aria-label={t('增强力度')}
                  className="grid grid-cols-5 gap-1 rounded-xl bg-gray-100 p-1 dark:bg-gray-800/90"
                >
                  {ENHANCE_MAGNITUDE_PRESETS.map(preset => {
                    const selected = activePreset?.magnitude === preset.magnitude;
                    return (
                      <button
                        key={preset.magnitude}
                        type="button"
                        disabled={isWorking}
                        aria-pressed={selected}
                        title={`S ${preset.strength.toFixed(2)} / N ${preset.noise.toFixed(2)}`}
                        onMouseEnter={() => setHoveredMagnitude(preset.magnitude)}
                        onMouseLeave={() => setHoveredMagnitude(current => (current === preset.magnitude ? null : current))}
                        onFocus={() => setHoveredMagnitude(preset.magnitude)}
                        onBlur={() => setHoveredMagnitude(current => (current === preset.magnitude ? null : current))}
                        onClick={() => {
                          setStrength(preset.strength);
                          setNoise(preset.noise);
                        }}
                        className={`flex flex-col items-center justify-center rounded-lg px-1 py-1.5 transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                          selected
                            ? 'bg-white text-indigo-600 shadow-xs dark:bg-gray-900 dark:text-indigo-300'
                            : 'text-gray-600 hover:text-gray-900 dark:text-gray-400 dark:hover:text-gray-200'
                        }`}
                      >
                        <span className="font-mono text-xs font-bold leading-4">{preset.magnitude}</span>
                        <span className="mt-0.5 text-[11px] font-medium leading-3.5">{t(preset.label)}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 可折叠「手动微调」 */}
              <div className="appearance-group overflow-hidden rounded-xl border border-gray-200 bg-gray-50/50 dark:border-gray-800 dark:bg-gray-800/30">
                <button
                  type="button"
                  disabled={isWorking}
                  aria-expanded={advancedOpen}
                  onClick={() => setAdvancedOpen(openState => !openState)}
                  className="flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left text-xs font-semibold text-gray-700 transition-colors hover:bg-gray-100/70 disabled:cursor-not-allowed disabled:opacity-50 dark:text-gray-200 dark:hover:bg-gray-800/70"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <SlidersHorizontal className="h-3.5 w-3.5 text-gray-400" aria-hidden="true" />
                    <span>{t('手动微调')}</span>
                    {hasCustomOverride && (
                      <span className="h-1.5 w-1.5 rounded-full bg-indigo-500" aria-hidden="true" />
                    )}
                  </span>
                  <ChevronDown
                    className={`h-4 w-4 text-gray-400 transition-transform ${advancedOpen ? 'rotate-180' : ''}`}
                    aria-hidden="true"
                  />
                </button>

                {advancedOpen && (
                  <div className="space-y-3 border-t border-gray-200 px-3 py-3 dark:border-gray-800">
                    <div>
                      <div className="mb-1 flex items-center justify-between text-xs">
                        <label htmlFor="enhance-strength-range" className="font-semibold text-gray-600 dark:text-gray-300">
                          {t('Strength')}
                        </label>
                        <span className="font-mono font-semibold tabular-nums text-indigo-600 dark:text-indigo-400">
                          {strength.toFixed(2)}
                        </span>
                      </div>
                      <input
                        id="enhance-strength-range"
                        type="range"
                        min={0}
                        max={1}
                        step={0.01}
                        disabled={isWorking}
                        aria-label={t('Strength')}
                        value={strength}
                        onChange={event => setStrength(clampUnit(Number(event.target.value)))}
                        className="w-full cursor-pointer accent-indigo-500 disabled:cursor-not-allowed disabled:opacity-50"
                      />
                    </div>

                    <div>
                      <div className="mb-1 flex items-center justify-between text-xs">
                        <label htmlFor="enhance-noise-range" className="font-semibold text-gray-600 dark:text-gray-300">
                          {t('Noise')}
                        </label>
                        <span className="font-mono font-semibold tabular-nums text-indigo-600 dark:text-indigo-400">
                          {noise.toFixed(2)}
                        </span>
                      </div>
                      <input
                        id="enhance-noise-range"
                        type="range"
                        min={0}
                        max={1}
                        step={0.01}
                        disabled={isWorking}
                        aria-label={t('Noise')}
                        value={noise}
                        onChange={event => setNoise(clampUnit(Number(event.target.value)))}
                        className="w-full cursor-pointer accent-indigo-500 disabled:cursor-not-allowed disabled:opacity-50"
                      />
                    </div>

                    <button
                      type="button"
                      role="switch"
                      aria-checked={colorCorrect}
                      disabled={isWorking}
                      onClick={() => setColorCorrect(current => !current)}
                      className="flex w-full items-center justify-between gap-3 rounded-lg border border-gray-200 bg-white px-3 py-2 text-left text-xs font-semibold text-gray-700 transition hover:border-indigo-300 disabled:cursor-not-allowed disabled:opacity-50 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200 dark:hover:border-indigo-700"
                    >
                      <span>{t('色彩校正')}</span>
                      <span
                        className={`relative h-5 w-9 flex-none rounded-full transition-colors ${
                          colorCorrect ? 'bg-indigo-500' : 'bg-gray-300 dark:bg-gray-700'
                        }`}
                      >
                        <span
                          className={`absolute left-0.5 top-0.5 h-4 w-4 rounded-full bg-white shadow-sm transition-transform ${
                            colorCorrect ? 'translate-x-4' : 'translate-x-0'
                          }`}
                        />
                      </span>
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* 底部操作栏 */}
            <div className="flex items-center justify-end gap-2 border-t border-gray-200 px-4 py-3 dark:border-gray-800">
              <button
                type="button"
                disabled={isWorking}
                onClick={handleRequestClose}
                className="rounded-xl border border-gray-200 bg-white px-4 py-2 text-xs font-semibold text-gray-700 transition hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-300 dark:hover:bg-gray-700"
              >
                {t('取消')}
              </button>
              <button
                type="submit"
                disabled={!canSubmit}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {isWorking && <LoaderCircle className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
                <span>{t('开始增强 · {0}', [costLabel])}</span>
              </button>
            </div>
          </form>
        </div>
      </div>
    </ImagePreviewPortal>
  );
};
