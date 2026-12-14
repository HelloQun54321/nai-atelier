import { t, useLanguage } from '../services/i18n';
import React, { useEffect, useMemo, useState } from 'react';
import { InfoPopover } from './InfoPopover';
import { ImageEditOperation, NAIParams } from '../types';
import { applyNaiModelSettings, DEFAULT_NAI_MODEL, getNaiModelFixedSettings, getModelFollowDefaultSteps, getRuntimeNaiModelInfo, getSelectableNaiModels, isNaiMediumModel } from '../services/naiModels';
import { getNaiRuntimeModelCapability, useNaiRuntime } from '../services/naiRuntime';
import { getActiveCharacters } from '../services/characterPrompts';
import { normalizeTransparentWeight, resolveTransparentWeight, TRANSPARENT_WEIGHT_MIN, TRANSPARENT_WEIGHT_MAX, TRANSPARENT_WEIGHT_STEP } from '../services/transparentBackground.mjs';
import { DEFAULT_NOISE_SCHEDULE, NAI_NOISE_SCHEDULES, NOISE_SCHEDULE_LABELS, normalizeNoiseSchedule, type NaiNoiseSchedule } from '../services/naiNoiseSchedule.mjs';
import {
    applyForceFreeResolution,
    BUILTIN_ASPECT_RATIOS,
    calculateDimensionsForRatio,
    detectClosestAspectRatio,
    getDiscreteScaleStepsForRatio,
    getMaxDimensionsForRatio,
    OPUS_FREE_PIXEL_LIMIT,
} from '../services/aspectRatio';

interface ChainEditorParamsProps {
    params: NAIParams;
    prompt?: string;
    setParams: (p: NAIParams) => void;
    canEdit: boolean;
    markChange: () => void;
    presetSource?: { name: string; modified: boolean };
    hideResolution?: boolean;
    mode?: 'text-to-image' | ImageEditOperation;
    forceEmptySeed?: boolean;
    onForceEmptySeedChange?: (enabled: boolean) => void;
    forceFreeResolution?: boolean;
    onForceFreeResolutionChange?: (enabled: boolean) => void;
    /** 免费步数上限开关（全局设置）；开启时步数锁定在官方同步的免费门槛内，关闭后放宽到 NovelAI 硬上限 50。 */
    enforceFreeStepLimit?: boolean;
    modelFilter?: (id: string) => boolean;
}

export { OPUS_FREE_PIXEL_LIMIT };

export const ChainEditorParams: React.FC<ChainEditorParamsProps> = ({
    params,
    prompt = '',
    setParams,
    canEdit,
    markChange,
    presetSource,
    hideResolution = false,
    mode = 'text-to-image',
    forceEmptySeed = false,
    onForceEmptySeedChange,
    forceFreeResolution = false,
    onForceFreeResolutionChange,
    enforceFreeStepLimit = true,
    modelFilter,
}) => {
  useLanguage();
    // 网关自动同步的官方模型清单（未来新模型无需改代码即可出现在下拉里）。
    const runtime = useNaiRuntime();
    // NovelAI 采样步数硬上限 50；免费上限取官方运行时同步值（默认 28），随官方调整自动更新。
    const maxSteps = enforceFreeStepLimit ? Math.max(1, Math.floor(runtime.freeMaxSteps) || 28) : 50;
    const freeMaxArea = runtime.freeMaxArea || OPUS_FREE_PIXEL_LIMIT;
    const availableModels = getSelectableNaiModels(runtime);
    const selectableModels = availableModels.filter(model => !modelFilter || modelFilter(model.id));

    const currentWidth = Number(params.width) || 832;
    const currentHeight = Number(params.height) || 1216;
    const effectiveResolution = applyForceFreeResolution({ width: currentWidth, height: currentHeight }, forceFreeResolution, freeMaxArea);
    const effectiveWidth = effectiveResolution.width;
    const effectiveHeight = effectiveResolution.height;
    const clampedByForceFree = forceFreeResolution && (effectiveWidth !== currentWidth || effectiveHeight !== currentHeight);
    const totalPixels = effectiveWidth * effectiveHeight;
    const isOpusFree = totalPixels <= freeMaxArea;

    // 比例模式与缩放状态（随外部 params.width / params.height 变更自动同步，避免撤销/切预设后滑条错位）
    const [resolutionMode, setResolutionMode] = useState<string>(() => {
        const detected = detectClosestAspectRatio(effectiveWidth, effectiveHeight);
        return detected.preset.id;
    });
    const [scaleMultiplier, setScaleMultiplier] = useState<number>(() => {
        const detected = detectClosestAspectRatio(effectiveWidth, effectiveHeight);
        return detected.scale || 1.0;
    });
    const [scaleInputDraft, setScaleInputDraft] = useState<string | null>(null);

    useEffect(() => {
        setScaleInputDraft(null);
        const currentPreset = BUILTIN_ASPECT_RATIOS.find(item => item.id === resolutionMode);
        if (currentPreset) {
            const matched = getDiscreteScaleStepsForRatio(currentPreset)
                .find(step => step.width === effectiveWidth && step.height === effectiveHeight);
            if (matched) {
                setScaleMultiplier(prev => (Math.abs(prev - matched.scale) >= 0.005 ? matched.scale : prev));
                return;
            }
        }
        const detected = detectClosestAspectRatio(effectiveWidth, effectiveHeight);
        setResolutionMode(detected.preset.id);
        setScaleMultiplier(detected.scale || 1.0);
    }, [effectiveWidth, effectiveHeight]);

    const activeBuiltinRatio = BUILTIN_ASPECT_RATIOS.find(item => item.id === resolutionMode) || BUILTIN_ASPECT_RATIOS[1];
    const activeRatioMax = useMemo(() => getMaxDimensionsForRatio(activeBuiltinRatio), [activeBuiltinRatio]);
    const discreteScaleSteps = useMemo(() => getDiscreteScaleStepsForRatio(activeBuiltinRatio), [activeBuiltinRatio]);

    // 找到与当前生效尺寸或倍率最接近的 64px 离散档位
    const activeStepIndex = useMemo(() => {
        if (forceFreeResolution) return 0;
        const exactIdx = discreteScaleSteps.findIndex(step => step.width === effectiveWidth && step.height === effectiveHeight);
        if (exactIdx >= 0) return exactIdx;
        let bestIdx = 0;
        let bestDiff = Infinity;
        discreteScaleSteps.forEach((step, idx) => {
            const diff = Math.abs(step.scale - scaleMultiplier);
            if (diff < bestDiff) { bestDiff = diff; bestIdx = idx; }
        });
        return bestIdx;
    }, [discreteScaleSteps, effectiveWidth, effectiveHeight, scaleMultiplier, forceFreeResolution]);
    const activeScaleStep = discreteScaleSteps[activeStepIndex] || discreteScaleSteps[0];

    const quickScalePresets = useMemo(() => {
        const candidates = [
            { label: '1×', scale: 1.0 },
            { label: '1.25×', scale: 1.25 },
            { label: '1.5×', scale: 1.5 },
            { label: t('最大'), scale: activeRatioMax.maxScale },
        ];
        const seenDims = new Set<string>();
        const list: Array<{ label: string; width: number; height: number; scale: number }> = [];
        for (const item of candidates) {
            if (item.scale > activeRatioMax.maxScale + 0.001) continue;
            const dims = calculateDimensionsForRatio(activeBuiltinRatio, item.scale);
            const key = `${dims.width}x${dims.height}`;
            if (seenDims.has(key)) continue;
            seenDims.add(key);
            const snapped = discreteScaleSteps.find(step => step.width === dims.width && step.height === dims.height);
            list.push({ label: item.label, width: dims.width, height: dims.height, scale: snapped ? snapped.scale : item.scale });
        }
        return list;
    }, [activeBuiltinRatio, activeRatioMax.maxScale, discreteScaleSteps]);

    const handleRatioSelectChange = (value: string) => {
        if (!canEdit) return;
        setResolutionMode(value);
        setScaleInputDraft(null);

        const builtin = BUILTIN_ASPECT_RATIOS.find(item => item.id === value);
        if (builtin) {
            const maxInfo = getMaxDimensionsForRatio(builtin);
            const clampedScale = forceFreeResolution ? 1.0 : Math.min(maxInfo.maxScale, Math.max(1.0, scaleMultiplier));
            setScaleMultiplier(clampedScale);
            const nextDims = calculateDimensionsForRatio(builtin, clampedScale);
            setParams({ ...params, width: nextDims.width, height: nextDims.height });
            markChange();
        }
    };

    const handleScaleChange = (nextScale: number) => {
        if (!canEdit || forceFreeResolution) return;
        const builtin = BUILTIN_ASPECT_RATIOS.find(item => item.id === resolutionMode) || activeBuiltinRatio;
        const maxInfo = getMaxDimensionsForRatio(builtin);
        const clampedScale = Math.min(maxInfo.maxScale, Math.max(1.0, nextScale));
        setScaleInputDraft(null);
        setScaleMultiplier(clampedScale);
        const nextDims = calculateDimensionsForRatio(builtin, clampedScale);
        setParams({ ...params, width: nextDims.width, height: nextDims.height });
        markChange();
    };

    const handleStepIndexChange = (stepIndex: number) => {
        if (!canEdit || forceFreeResolution) return;
        const clampedIdx = Math.min(discreteScaleSteps.length - 1, Math.max(0, Math.round(stepIndex)));
        const step = discreteScaleSteps[clampedIdx];
        if (!step) return;
        setScaleInputDraft(null);
        setScaleMultiplier(step.scale);
        setParams({ ...params, width: step.width, height: step.height });
        markChange();
    };

    const resolvedModelId = params.model?.trim() || DEFAULT_NAI_MODEL;
    const fixedSettings = getNaiModelFixedSettings(resolvedModelId, runtime);
    const effectiveParams = applyNaiModelSettings(params, runtime);
    const displayedModelId = resolvedModelId.replace(/-medium(?=-inpainting|$)/, '');
    const displayedModel = availableModels.find(model => model.id === displayedModelId);
    const supportsEffort = /^nai-diffusion-5-full(?:-medium)?(?:-inpainting)?$/.test(resolvedModelId);
    const currentModelInfo = getRuntimeNaiModelInfo(resolvedModelId, runtime);
    const transparentWeight = resolveTransparentWeight(params.transparentWeight, prompt);
    const [transparentWeightInput, setTransparentWeightInput] = useState<string | null>(null);
    const updateTransparentWeight = (value: number) => {
        if (!canEdit || !params.transparent) return;
        setParams({ ...params, transparentWeight: normalizeTransparentWeight(value) });
        markChange();
    };
    const modelCapability = getNaiRuntimeModelCapability(runtime, resolvedModelId);
    const officialQualityOptions = modelCapability?.qualityPresets?.filter(item => item.id !== 'none') || [];
    const qualityOptions = [{ id: 'none', name: 'none' }, ...officialQualityOptions];
    const officialUcOptions = modelCapability?.ucPresets || [];
    const noneUcOption = officialUcOptions.find(item => item.id === 'none') || { id: 'none', name: 'none' };
    const ucOptions = [noneUcOption, ...officialUcOptions.filter(item => item.id !== 'none')];
    const legacyQualityId = params.qualityToggle === false ? 'none' : 'standard';
    const requestedQualityId = params.qualityPresetId || legacyQualityId;
    const qualityPresetId = qualityOptions.some(item => item.id === requestedQualityId) ? requestedQualityId : qualityOptions[0].id;
    const legacyUcId = Number.isInteger(params.ucPreset) ? ['heavy', 'light', 'furryFocus', 'humanFocus', 'none'][Math.max(0, Math.min(4, params.ucPreset as number))] : 'heavy';
    const requestedUcId = effectiveParams.ucPresetId || legacyUcId;
    const ucPresetId = ucOptions.some(item => item.id === requestedUcId) ? requestedUcId : ucOptions[0].id;
    const updatePreset = (patch: Partial<NAIParams>) => {
        const { qualityToggle: _qualityToggle, ucPreset: _ucPreset, ...rest } = params;
        setParams({ ...rest, ...patch });
        markChange();
    };

    return (
        <div className="space-y-4">

            {presetSource && (
                <div className="mb-3 flex min-w-0 items-center gap-2">
                    <InfoPopover label={t("预设来源详情")} content={t("来自：{0}{1}", [presetSource.name, presetSource.modified ? t(' · 已修改') : ''])} className="max-w-48 truncate rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-micro font-medium normal-case tracking-normal text-emerald-700 underline decoration-dotted underline-offset-2 dark:border-emerald-800/60 dark:bg-emerald-950/40 dark:text-emerald-300 sm:max-w-64">{t("来自：{0}{1}", [presetSource.name, presetSource.modified ? t(" · 已修改") : ''])}</InfoPopover>
                </div>
            )}

            {/* Official model-specific quality and UC presets */}
            <div className="mb-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                    <label className="mb-1 block text-xs text-gray-500 dark:text-gray-500">{t("质量预设")}</label>
                    <select
                        aria-label={t("质量预设")}
                        disabled={!canEdit}
                        className="w-full rounded border border-gray-300 bg-white px-2 py-1.5 text-sm outline-none dark:border-gray-700 dark:bg-gray-900"
                        value={qualityPresetId}
                        onChange={event => updatePreset({ qualityPresetId: event.target.value })}
                    >
                        {qualityOptions.map(item => <option key={item.id} value={item.id}>{item.name || item.id}</option>)}
                    </select>
                </div>
                <div className={fixedSettings ? 'nai-model-locked' : undefined} title={fixedSettings ? t('Medium 固定此设置') : undefined}>
                    <label className="text-xs text-gray-500 dark:text-gray-500 block mb-1">{t("负面预设")}</label>
                    <select
                        aria-label={t("负面预设")}
                        disabled={!canEdit || Boolean(fixedSettings)}
                        className="w-full bg-white dark:bg-gray-900 border border-gray-300 dark:border-gray-700 rounded px-2 py-1.5 text-sm outline-none"
                        value={ucPresetId}
                        onChange={e => updatePreset({ ucPresetId: e.target.value })}
                    >
                        {ucOptions.map(item => <option key={item.id} value={item.id}>{item.name || item.id}</option>)}
                    </select>
                </div>
            </div>

            {/* 模型与画幅按实际面板宽度排列。 */}
            <div className="chain-editor-model-grid mb-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className={supportsEffort ? 'grid min-w-0 grid-cols-[minmax(0,1fr)_auto] gap-x-2 gap-y-1' : 'flex min-w-0 flex-col gap-1'}>
                    <label className="col-span-2 text-xs text-gray-500 dark:text-gray-500 block font-medium">{t("生成模型")}</label>
                    <select
                        aria-label={t("生成模型")}
                        disabled={!canEdit}
                        className="min-w-0 w-full bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-xl px-3 py-2 text-xs md:text-sm text-gray-800 dark:text-gray-200 outline-none transition-colors focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 disabled:opacity-50"
                        value={displayedModelId}
                        onChange={(e) => {
                            const nextModelId = e.target.value;
                            setTransparentWeightInput(null);
                            const nextModel = getRuntimeNaiModelInfo(nextModelId, runtime);
                            const nextSupportsVibes = mode === 'text-to-image' || mode === 'image-to-image'
                                ? nextModel.supportsVibes
                                : false;
                            const nextSupportsCharacterReferences = mode === 'inpaint' || mode === 'outpaint'
                                ? nextModel.supportsCharacterReferenceInpainting
                                : nextModel.supportsCharacterReferences;
                            // 当前步数是官方默认之一（23/28）或未设置时跟随新模型的默认步数（V5 系列 23 步、其他 28 步）；自定义步数原样保留。
                            const nextSteps = getModelFollowDefaultSteps(nextModelId, params.steps);
                            const nextParams: NAIParams = {
                                ...params,
                                model: nextModelId,
                                steps: nextSteps,
                                ...(nextModel.supportsTransparentBackground ? {} : { transparent: false }),
                                ...(nextSupportsVibes || !params.vibes?.enabled
                                    ? {}
                                    : { vibes: { ...params.vibes, enabled: false } }),
                                ...(nextSupportsCharacterReferences || !params.characterReferences?.enabled
                                    ? {}
                                    : { characterReferences: { ...params.characterReferences, enabled: false } }),
                            };
                            setParams(nextParams);
                            markChange();
                        }}
                    >
                        {selectableModels.map(model => (
                            <option key={model.id} value={model.id}>NovelAI {t(model.label)}</option>
                        ))}
                        {params.model && !selectableModels.some(model => model.id === displayedModelId) && (
                            <option value={displayedModelId}>{displayedModel ? t('当前模型不可用于此配置（{0}）', [t(displayedModel.label)]) : t("未知模型（{0}）", [displayedModelId])}</option>
                        )}
                    </select>
                    {supportsEffort && <select aria-label={t('生成档位')} disabled={!canEdit}
                        value={isNaiMediumModel(resolvedModelId) ? 'medium' : 'high'}
                        onChange={event => {
                            setParams({ ...params, model: event.target.value === 'medium'
                                ? displayedModelId.replace(/(-inpainting)?$/, '-medium$1') : displayedModelId });
                            markChange();
                        }}
                        className="w-auto rounded-xl border border-gray-200 bg-white px-3 py-2 text-xs text-gray-800 outline-none focus:border-indigo-500 disabled:opacity-50 dark:border-gray-800 dark:bg-gray-900 dark:text-gray-200 md:text-sm">
                        <option value="high">High</option><option value="medium">Medium</option>
                    </select>}
                </div>

                {!hideResolution && (
                    <div className="flex min-w-0 flex-col gap-1">
                        <label className="text-xs text-gray-500 dark:text-gray-500 block font-medium">{t("图片画幅比例")}</label>
                        <select
                            aria-label={t("图片画幅比例")}
                            disabled={!canEdit}
                            className="w-full bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-xl px-3 py-2 text-xs md:text-sm text-gray-800 dark:text-gray-200 outline-none transition-colors focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 disabled:opacity-50"
                            value={resolutionMode}
                            onChange={(e) => handleRatioSelectChange(e.target.value)}
                        >
                            {BUILTIN_ASPECT_RATIOS.map(item => (
                                <option key={item.id} value={item.id}>
                                    {t(item.label)} ({item.baseWidth}x{item.baseHeight})
                                </option>
                            ))}
                        </select>
                    </div>
                )}
            </div>

            {/* Resolution control panel: discrete 64px aspect ratio scale slider */}
            {!hideResolution && (
                <div className="appearance-group mb-4 rounded-2xl border border-gray-200 bg-white/70 p-3.5 dark:border-gray-800 dark:bg-gray-900/60 sm:p-4">
                    <div className="space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                            <div className="flex min-w-0 items-center gap-2">
                                <span className="text-xs font-medium text-gray-700 dark:text-gray-300">
                                    {t("分辨率倍率")}
                                </span>
                                <span className="font-mono text-xs font-semibold tabular-nums text-gray-900 dark:text-gray-100">
                                    {effectiveWidth}×{effectiveHeight}
                                </span>
                                <span
                                    role="status"
                                    className={`rounded-full border px-2 py-0.5 text-micro font-medium leading-tight ${
                                        isOpusFree
                                            ? 'border-emerald-200/70 bg-emerald-50 text-emerald-700 dark:border-emerald-800/50 dark:bg-emerald-950/35 dark:text-emerald-300'
                                            : 'border-amber-200/70 bg-amber-50 text-amber-700 dark:border-amber-800/50 dark:bg-amber-950/35 dark:text-amber-300'
                                    }`}
                                >
                                    {isOpusFree ? t("免费") : t("超出免费")}
                                </span>
                            </div>
                            {onForceFreeResolutionChange && (
                                <button
                                    type="button"
                                    role="switch"
                                    aria-checked={forceFreeResolution}
                                    aria-label={t("强制免费")}
                                    onClick={() => onForceFreeResolutionChange(!forceFreeResolution)}
                                    title={t("开启后自动将超限分辨率收敛到 1.00× 免费基准（不修改风格串保存的原尺寸）")}
                                    className="flex shrink-0 cursor-pointer select-none items-center gap-1.5 rounded-full outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                                >
                                    <span className="text-xs text-gray-500 dark:text-gray-400">{t("强制免费")}</span>
                                    <span aria-hidden="true" className={`relative h-5 w-11 flex-none rounded-full transition-colors ${forceFreeResolution ? 'bg-indigo-500' : 'bg-gray-300 dark:bg-gray-700'}`}>
                                        <span className={`absolute inset-y-0 flex items-center text-micro font-medium ${forceFreeResolution ? 'left-1 text-white' : 'right-1 text-gray-600 dark:text-gray-300'}`}>{forceFreeResolution ? 'ON' : 'OFF'}</span>
                                        <span className={`absolute left-0.5 top-0.5 h-4 w-4 rounded-full bg-white shadow-sm transition-transform duration-200 ${forceFreeResolution ? 'translate-x-6' : 'translate-x-0'}`} />
                                    </span>
                                </button>
                            )}
                        </div>
                        <div className="flex items-center justify-between gap-2">
                            <div className="inline-flex h-8 items-center rounded-lg border border-gray-200 bg-gray-50/80 p-0.5 dark:border-white/10 dark:bg-black/25">
                                {quickScalePresets.map(preset => {
                                    const isActive = preset.width === effectiveWidth && preset.height === effectiveHeight;
                                    return (
                                        <button
                                            key={preset.label}
                                            type="button"
                                            disabled={!canEdit || forceFreeResolution}
                                            onClick={() => handleScaleChange(preset.scale)}
                                            className={`inline-flex h-full items-center rounded-md px-2 font-mono text-micro transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                                                isActive
                                                    ? 'bg-indigo-600 font-semibold text-white dark:bg-indigo-500'
                                                    : 'text-gray-500 hover:bg-white hover:text-gray-800 dark:text-gray-400 dark:hover:bg-gray-700/70 dark:hover:text-gray-100'
                                            }`}
                                        >
                                            {preset.label}
                                        </button>
                                    );
                                })}
                            </div>
                            <label className="composite-input-field inline-flex h-8 items-center rounded-lg border border-gray-200 bg-gray-50 px-2 transition focus-within:border-indigo-500 focus-within:bg-white dark:border-gray-700 dark:bg-gray-900/70 dark:focus-within:border-indigo-400 dark:focus-within:bg-gray-900">
                                <input
                                    type="text"
                                    inputMode="decimal"
                                    data-composite-input="true"
                                    aria-label={t("分辨率倍率数值")}
                                    disabled={!canEdit || forceFreeResolution}
                                    value={forceFreeResolution ? '1.00' : (scaleInputDraft ?? activeScaleStep.scale.toFixed(2))}
                                    onChange={event => setScaleInputDraft(event.target.value)}
                                    onBlur={event => {
                                        const parsed = parseFloat(event.target.value);
                                        if (Number.isFinite(parsed)) handleScaleChange(parsed);
                                        setScaleInputDraft(null);
                                    }}
                                    onKeyDown={event => {
                                        if (event.key === 'Enter') event.currentTarget.blur();
                                        else if (event.key === 'Escape') {
                                            setScaleInputDraft(null);
                                            event.currentTarget.blur();
                                        }
                                    }}
                                    className="h-full w-10 bg-transparent text-right font-mono text-xs font-semibold tabular-nums text-indigo-600 outline-none disabled:opacity-50 dark:text-indigo-400"
                                />
                                <span className="ml-0.5 font-mono text-xs text-gray-400 dark:text-gray-500">×</span>
                            </label>
                        </div>
                        <div className="relative flex items-center">
                            <input
                                type="range"
                                min={0}
                                max={Math.max(0, discreteScaleSteps.length - 1)}
                                step={1}
                                aria-label={t("尺寸缩放滑块")}
                                aria-valuetext={`${(forceFreeResolution ? 1.0 : activeScaleStep.scale).toFixed(2)}× (${effectiveWidth}×${effectiveHeight})`}
                                disabled={!canEdit || forceFreeResolution}
                                value={activeStepIndex}
                                onChange={event => handleStepIndexChange(parseInt(event.target.value, 10))}
                                className="w-full cursor-pointer accent-indigo-600 disabled:cursor-not-allowed disabled:opacity-50"
                            />
                        </div>
                        <div className="flex items-center justify-between text-micro text-gray-500 dark:text-gray-400">
                            <button
                                type="button"
                                disabled={!canEdit || forceFreeResolution || activeStepIndex === 0}
                                onClick={() => handleStepIndexChange(0)}
                                className={`transition-colors disabled:cursor-default ${
                                    !forceFreeResolution && activeStepIndex > 0
                                        ? 'cursor-pointer underline decoration-dotted underline-offset-2 hover:text-gray-800 dark:hover:text-gray-200'
                                        : 'text-gray-400 dark:text-gray-500'
                                }`}
                            >
                                {t("1.00× 免费基准")}
                            </button>
                            <span className="font-mono tabular-nums text-gray-400 dark:text-gray-500">
                                {clampedByForceFree
                                    ? t("已强制免费（原 {0}×{1}）", [currentWidth, currentHeight])
                                    : t("封顶 {0}× · {1}×{2}（共 {3} 档）", [activeRatioMax.maxScale.toFixed(2), activeRatioMax.width, activeRatioMax.height, discreteScaleSteps.length])}
                            </span>
                        </div>
                    </div>
                </div>
            )}

            {/* 采样器／噪声调度／步数／种子：独立四列容器，不与全宽开关共格，避免宽屏右侧留空列。 */}
            <div className="chain-editor-param-section mb-4 space-y-3 border-b border-gray-100 pb-4 dark:border-gray-800">
            <div className="chain-editor-param-grid grid gap-3 md:gap-4">
                <div className={`flex min-w-0 flex-col gap-1 ${fixedSettings ? 'nai-model-locked' : ''}`} title={fixedSettings ? t('Medium 固定此设置') : undefined}>
                    <label className="flex h-6 items-center text-xs text-gray-500 dark:text-gray-500 font-medium">{t("采样器")}</label>
                    <select
                        aria-label={t("采样器")}
                        disabled={!canEdit || Boolean(fixedSettings)}
                        className="w-full min-w-0 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-xl px-3 py-2 text-xs md:text-sm text-gray-800 dark:text-gray-200 outline-none transition-colors focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 disabled:opacity-50"
                        value={effectiveParams.sampler || 'k_euler_ancestral'}
                        onChange={(e) => {
                            setParams({ ...params, sampler: e.target.value });
                            markChange();
                        }}
                    >
                        <option value="k_euler_ancestral">Euler Ancestral</option>
                        <option value="k_euler">Euler</option>
                        <option value="k_dpmpp_2s_ancestral">DPM++ 2S Ancestral</option>
                        <option value="k_dpmpp_2m_sde">DPM++ 2M SDE</option>
                        <option value="k_dpmpp_2m">DPM++ 2M</option>
                        <option value="k_dpmpp_sde">DPM++ SDE</option>
                    </select>
                </div>

                <div className="flex min-w-0 flex-col gap-1">
                    <label className="flex h-6 items-center text-xs text-gray-500 dark:text-gray-500 font-medium">{t("噪声调度")}</label>
                    <select
                        aria-label={t("噪声调度")}
                        disabled={!canEdit}
                        className="w-full min-w-0 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-xl px-3 py-2 text-xs md:text-sm text-gray-800 dark:text-gray-200 outline-none transition-colors focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 disabled:opacity-50"
                        value={normalizeNoiseSchedule(params.noiseSchedule ?? DEFAULT_NOISE_SCHEDULE)}
                        onChange={(e) => {
                            setParams({ ...params, noiseSchedule: normalizeNoiseSchedule(e.target.value) });
                            markChange();
                        }}
                    >
                        {NAI_NOISE_SCHEDULES.map((schedule: NaiNoiseSchedule) => (
                            <option key={schedule} value={schedule}>{NOISE_SCHEDULE_LABELS[schedule]}</option>
                        ))}
                    </select>
                </div>

                <div className={`flex min-w-0 flex-col gap-1 ${fixedSettings ? 'nai-model-locked' : ''}`} title={fixedSettings ? t('Medium 固定此设置') : undefined}>
                    <label className="flex h-6 items-center text-xs text-gray-500 dark:text-gray-500 font-medium">
                        <span className="flex w-full min-w-0 items-center justify-between gap-1">
                            <span className="truncate">{t("生成步数")}</span>
                            {!fixedSettings && !enforceFreeStepLimit && <InfoPopover label={t("步数上限说明")} content={t("已在全局设置中解除免费步数上限，超出免费门槛的步数将消耗 Anlas。")} className="shrink-0 text-micro text-amber-600 dark:text-amber-400 font-normal underline decoration-dotted underline-offset-2">{t("已解除上限")}</InfoPopover>}
                        </span>
                    </label>
                    <input type="number" aria-label={t("生成步数")} className="w-full min-w-0 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-xl px-2 py-2 text-xs md:px-3 md:text-sm text-gray-800 dark:text-gray-200 outline-none transition-colors focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 disabled:opacity-50"
                        disabled={!canEdit || Boolean(fixedSettings)}
                        value={effectiveParams.steps ?? Math.min(maxSteps, 28)}
                        max={maxSteps}
                        onChange={(e) => {
                            const val = Math.min(maxSteps, Math.max(1, parseInt(e.target.value) || 0));
                            setParams({ ...params, steps: val });
                            markChange();
                        }}
                    />
                </div>

                <div className="flex min-w-0 flex-col gap-1">
                    <div className="flex h-6 min-w-0 items-center justify-between gap-2 text-xs text-gray-500 dark:text-gray-500 font-medium">
                        <span className="min-w-0 truncate">{t("种子")}</span>
                        <button
                            type="button"
                            role="switch"
                            aria-label={t("强制置空")}
                            aria-checked={forceEmptySeed}
                            disabled={!canEdit || !onForceEmptySeedChange}
                            onClick={() => onForceEmptySeedChange?.(!forceEmptySeed)}
                            className="flex shrink-0 items-center gap-1.5 rounded-md py-1 font-normal transition-colors hover:text-indigo-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/40 disabled:cursor-not-allowed disabled:opacity-50 dark:hover:text-indigo-400"
                        >
                            <span className="text-micro">{t("强制置空")}</span>
                            <span aria-hidden="true" className={`relative h-5 w-11 flex-none rounded-full transition-colors ${forceEmptySeed ? 'bg-indigo-500' : 'bg-gray-300 dark:bg-gray-700'}`}>
                                <span className={`absolute inset-y-0 flex items-center text-micro font-medium ${forceEmptySeed ? 'left-1 text-white' : 'right-1 text-gray-600 dark:text-gray-300'}`}>{forceEmptySeed ? 'ON' : 'OFF'}</span>
                                <span className={`absolute left-0.5 top-0.5 h-4 w-4 rounded-full bg-white shadow-sm transition-transform duration-200 ${forceEmptySeed ? 'translate-x-6' : 'translate-x-0'}`} />
                            </span>
                        </button>
                    </div>
                    <input
                        type="number"
                        aria-label={t("种子")}
                        className="w-full min-w-0 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-xl px-3 py-2 text-xs md:text-sm text-gray-800 dark:text-gray-200 outline-none transition-colors focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 disabled:opacity-50"
                        disabled={!canEdit || forceEmptySeed}
                        placeholder={forceEmptySeed ? t("已强制置空 (随机)") : t("随机")}
                        value={forceEmptySeed ? '' : (params.seed === undefined || params.seed === null ? '' : params.seed)}
                        onChange={(e) => {
                            const val = e.target.value;
                            if (val === '') {
                                setParams({ ...params, seed: undefined });
                            } else {
                                setParams({ ...params, seed: parseInt(val) });
                            }
                            markChange();
                        }}
                    />
                </div>
            </div>

                {currentModelInfo.supportsTransparentBackground && (
                    <div className="appearance-group rounded-lg border border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-900">
                        <button
                            type="button"
                            aria-label={t("透明背景")}
                            disabled={!canEdit}
                            aria-pressed={params.transparent === true}
                            onClick={() => {
                                setTransparentWeightInput(null);
                                setParams({ ...params, transparent: !params.transparent, transparentWeight, alphaMode: 'straight' });
                                markChange();
                            }}
                            className="flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left transition hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-60 dark:hover:bg-gray-800"
                        >
                            <span className="min-w-0"><b className="block text-xs text-gray-700 dark:text-gray-200">{t("透明背景")}</b></span>
                            <span className={`relative h-6 w-11 flex-none rounded-full transition-colors ${params.transparent ? 'bg-indigo-500' : 'bg-gray-300 dark:bg-gray-700'}`}><span className={`absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow-sm transition-transform duration-200 ${params.transparent ? 'translate-x-5' : ''}`} /></span>
                        </button>
                        {params.transparent && <div className="border-t border-gray-100 px-3 py-2 dark:border-gray-800">
                            <div className="mb-1 flex items-center justify-between gap-3">
                                <label className="text-xs font-medium text-gray-500 dark:text-gray-400">{t("透明权重")}</label>
                                <input type="number" aria-label={t("透明权重数值")} min={TRANSPARENT_WEIGHT_MIN} max={TRANSPARENT_WEIGHT_MAX} step={TRANSPARENT_WEIGHT_STEP}
                                    disabled={!canEdit} value={transparentWeightInput ?? transparentWeight}
                                    onChange={event => setTransparentWeightInput(event.target.value)}
                                    onBlur={event => {
                                        if (event.target.value !== '') updateTransparentWeight(Number(event.target.value));
                                        setTransparentWeightInput(null);
                                    }}
                                    onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur(); }}
                                    className="w-16 rounded border border-gray-200 bg-gray-50 px-1.5 py-0.5 text-right font-mono text-xs font-semibold text-indigo-600 outline-none transition focus:border-indigo-500 focus:bg-white disabled:opacity-50 dark:border-gray-700 dark:bg-gray-800 dark:text-indigo-400 dark:focus:border-indigo-400 dark:focus:bg-gray-900" />
                            </div>
                            <input type="range" aria-label={t("透明权重")} min={TRANSPARENT_WEIGHT_MIN} max={TRANSPARENT_WEIGHT_MAX} step={TRANSPARENT_WEIGHT_STEP}
                                disabled={!canEdit} value={transparentWeight} onChange={event => { setTransparentWeightInput(null); updateTransparentWeight(Number(event.target.value)); }}
                                className="w-full cursor-pointer accent-indigo-600 disabled:cursor-not-allowed disabled:opacity-50" />
                        </div>}
                    </div>
                )}

                {getActiveCharacters(params.characters).length > currentModelInfo.maxCharacters && (
                    <p className="rounded-md bg-amber-50 px-2.5 py-1.5 text-meta leading-4 text-amber-700 dark:bg-amber-950/30 dark:text-amber-300">{t("{0} 最多支持 {1} 个角色提示词；当前启用了 {2} 个，请停用或删除多余角色后再生成。", [t(currentModelInfo.label), currentModelInfo.maxCharacters, getActiveCharacters(params.characters).length])}</p>
                )}
            </div>

            {/* Guidance controls: CFG Scale and CFG Rescale with click-to-edit numbers */}
            <div>
                <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                    <div>
                        <h4 className="text-xs font-semibold text-gray-600 dark:text-gray-300">{t("引导控制")}</h4>
                    </div>
                    <button
                        type="button"
                        role="switch"
                        aria-checked={params.variety ?? false}
                        disabled={!canEdit}
                        onClick={() => {
                            setParams({ ...params, variety: !(params.variety ?? false) });
                            markChange();
                        }}
                        className="appearance-group flex min-h-9 w-full items-center justify-between gap-3 rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-left transition hover:border-indigo-300 disabled:cursor-not-allowed disabled:opacity-60 dark:border-gray-700 dark:bg-gray-900 dark:hover:border-indigo-700 sm:w-[calc(50%-0.5rem)]"
                    >
                        <span className="text-xs font-medium text-gray-700 dark:text-gray-200">{t("Variety+（多样性）")}</span>
                        <span className={`relative h-5 w-9 flex-none rounded-full transition-colors ${params.variety ? 'bg-indigo-500' : 'bg-gray-300 dark:bg-gray-700'}`}>
                            <span className={`absolute left-0.5 top-0.5 h-4 w-4 rounded-full bg-white shadow-sm transition-transform ${params.variety ? 'translate-x-4' : ''}`} />
                        </span>
                    </button>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                        <div className="mb-1 flex items-center justify-between">
                            <label className="block text-xs font-medium text-gray-500 dark:text-gray-400">CFG Scale</label>
                            <input
                                type="number"
                                min="0"
                                max="10"
                                step="0.1"
                                aria-label={t("CFG Scale 数值")}
                                disabled={!canEdit}
                                value={params.scale ?? 5}
                                onChange={(e) => {
                                    const val = Math.min(10, Math.max(0, parseFloat(e.target.value) || 0));
                                    setParams({ ...params, scale: val });
                                    markChange();
                                }}
                                className="w-16 rounded border border-gray-200 bg-gray-50 px-1.5 py-0.5 text-right font-mono text-xs font-semibold text-indigo-600 outline-none transition focus:border-indigo-500 focus:bg-white dark:border-gray-700 dark:bg-gray-800 dark:text-indigo-400 dark:focus:border-indigo-400 dark:focus:bg-gray-900"
                            />
                        </div>
                        <input
                            type="range"
                            min="0"
                            max="10"
                            step="0.1"
                            aria-label="CFG Scale"
                            disabled={!canEdit}
                            value={params.scale ?? 5}
                            onChange={(e) => {
                                setParams({ ...params, scale: parseFloat(e.target.value) });
                                markChange();
                            }}
                            className="w-full cursor-pointer accent-indigo-600 disabled:cursor-not-allowed disabled:opacity-50"
                        />
                    </div>
                    <div className={fixedSettings ? 'nai-model-locked' : undefined} title={fixedSettings ? t('Medium 不支持 CFG Rescale') : undefined}>
                        <div className="mb-1 flex items-center justify-between">
                            <label className="block text-xs font-medium text-gray-500 dark:text-gray-400">CFG Rescale</label>
                            <input
                                type="number"
                                min="0"
                                max="1"
                                step="0.01"
                                aria-label={t("CFG Rescale 数值")}
                                disabled={!canEdit || Boolean(fixedSettings)}
                                value={effectiveParams.cfgRescale ?? 0}
                                onChange={(e) => {
                                    const val = Math.min(1, Math.max(0, parseFloat(e.target.value) || 0));
                                    setParams({ ...params, cfgRescale: val });
                                    markChange();
                                }}
                                className="w-16 rounded border border-gray-200 bg-gray-50 px-1.5 py-0.5 text-right font-mono text-xs font-semibold text-indigo-600 outline-none transition focus:border-indigo-500 focus:bg-white dark:border-gray-700 dark:bg-gray-800 dark:text-indigo-400 dark:focus:border-indigo-400 dark:focus:bg-gray-900"
                            />
                        </div>
                        <input
                            type="range"
                            min="0"
                            max="1"
                            step="0.01"
                            aria-label="CFG Rescale"
                            disabled={!canEdit || Boolean(fixedSettings)}
                            value={effectiveParams.cfgRescale ?? 0}
                            onChange={(e) => {
                                setParams({ ...params, cfgRescale: parseFloat(e.target.value) });
                                markChange();
                            }}
                            className="w-full cursor-pointer accent-indigo-600 disabled:cursor-not-allowed disabled:opacity-50"
                        />
                    </div>
                </div>
            </div>
        </div>
    );
};
