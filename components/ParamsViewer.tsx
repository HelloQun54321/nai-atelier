import { t, useLanguage } from '../services/i18n';

import React from 'react';
import { ChevronDown, Copy } from 'lucide-react';
import { ImageEditMetadata, NAIParams } from '../types';
import { findNaiModelInfo, getNaiModelDisplayLabel } from '../services/naiModels';
import { copyTagText } from '../services/externalImageTags';
import { DEFAULT_NOISE_SCHEDULE, NOISE_SCHEDULE_LABELS, normalizeNoiseSchedule } from '../services/naiNoiseSchedule.mjs';
import { InfoPopover } from './InfoPopover';
import { PromptLibraryCaptureButton } from './PromptLibraryAccess';
import { characterReferenceTypeDisplayLabel } from '../services/characterReferenceTypes';
import { PromptArtistSamples } from './PromptArtistSamples';

/**
 * UC Preset 的人类可读标签映射
 */
const UC_LABELS: Record<number, string> = {
    0: 'Heavy',
    1: 'Light',
    2: 'Furry',
    3: 'Human Focus',
    4: 'None',
};

/**
 * 单个参数展示卡片
 */
const ParamItem = ({ label, value }: { label: string; value: React.ReactNode }) => (
    <div className="appearance-group bg-gray-50 dark:bg-gray-800 p-2 rounded border border-gray-100 dark:border-gray-700/50">
        <div className="text-micro text-gray-400 uppercase font-bold text-ellipsis overflow-hidden mb-0.5">
            {t(label)}
        </div>
        {typeof value === 'string' || typeof value === 'number'
            ? <InfoPopover label={t("查看{0}完整值", [label])} content={String(value)} className="block w-full truncate text-left text-xs font-mono text-gray-800 dark:text-gray-200 font-medium underline decoration-dotted decoration-gray-400/50 underline-offset-2">{value}</InfoPopover>
            : <div className="text-xs font-mono text-gray-800 dark:text-gray-200 font-medium break-words">{value}</div>}
    </div>
);

/**
 * 通用 NovelAI 生成参数详情面板
 *
 * 展示所有非 Boilerplate 的生成参数，包括：
 * - 分辨率、步数、Scale、采样器、噪声调度、种子
 * - Quality Tags 开关、UC Preset
 * - Variety+、CFG Rescale、坐标模式
 * - 多角色列表（含坐标与专属负面）
 *
 * Boilerplate 参数（sm, sm_dyn 等）不展示；噪声调度已是可选项，需展示。
 */
interface ParamsViewerProps {
    /** 收藏详情按实验室顺序分区展示；其他入口仍展示全部。 */
    section?: 'params' | 'characters' | 'characterReference' | 'vibe';
    /** 生成参数 */
    params: Partial<NAIParams>;
    /** 正面提示词（可选展示） */
    prompt?: string;
    /** 负面提示词（可选展示） */
    negativePrompt?: string;
    /** 图片编辑元数据；历史列表只传轻量字段，不传蒙版 Base64。 */
    edit?: ImageEditMetadata;
    /** 通知回调（用于复制按钮） */
    notify?: (msg: string) => void;
}

export const ParamsViewer: React.FC<ParamsViewerProps> = ({
    params,
    section,
    prompt,
    negativePrompt,
    edit,
    notify,
}) => {
  useLanguage();
    const handleCopy = (text: string, label: string) => {
        if (!text) return;
        void copyTagText(text).then(() => notify?.(`${label} 已复制`), () => notify?.(t("复制失败")));
    };

    return (
        <div className="space-y-4">
            {!section && prompt?.trim() && <PromptLibraryCaptureButton text={prompt} params={params as NAIParams} />}
            {/* 正面提示词 */}
            {prompt !== undefined && (
                <div>
                    <div className="flex justify-between items-center mb-2">
                        <label className="text-xs font-bold text-gray-500 uppercase tracking-wider flex items-center gap-1">
                            <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 8h10M7 12h4m1 8l-4-4H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-3l-4 4z" />
                            </svg>
                            {t("提示词")}</label>
                        <button
                            onClick={() => handleCopy(prompt, '提示词')}
                            className="text-xs bg-indigo-50 dark:bg-indigo-900/30 text-indigo-600 dark:text-indigo-400 px-2 py-0.5 rounded hover:bg-indigo-100 dark:hover:bg-indigo-900/50 transition-colors"
                        >
                            {t("复制")}</button>
                    </div>
                    <div className="appearance-group text-xs text-gray-700 dark:text-gray-300 font-mono break-words bg-gray-50 dark:bg-gray-850 border border-gray-100 dark:border-gray-800 p-3 rounded-lg leading-relaxed select-text max-h-32 overflow-y-auto custom-scrollbar">
                        {prompt || <span className="text-gray-400 italic">{t("（空）")}</span>}
                    </div>
                </div>
            )}

            {/* 负面提示词 */}
            {negativePrompt !== undefined && (
                <div>
                    <div className="flex justify-between items-center mb-2">
                        <label className="text-xs font-bold text-red-400 uppercase tracking-wider flex items-center gap-1">
                            <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M18.364 18.364A9 9 0 005.636 5.636m12.728 12.728A9 9 0 015.636 5.636m12.728 12.728L5.636 5.636" />
                            </svg>
                            {t("负面提示词")}</label>
                        {negativePrompt && (
                            <button
                                onClick={() => handleCopy(negativePrompt, '负面提示词')}
                                className="text-xs bg-red-50 dark:bg-red-900/30 text-red-500 dark:text-red-400 px-2 py-0.5 rounded hover:bg-red-100 dark:hover:bg-red-900/50 transition-colors"
                            >
                                {t("复制")}</button>
                        )}
                    </div>
                    <div className="appearance-group text-xs text-gray-700 dark:text-gray-300 font-mono break-words bg-gray-50 dark:bg-gray-850 border border-gray-100 dark:border-gray-800 p-3 rounded-lg leading-relaxed select-text max-h-24 overflow-y-auto custom-scrollbar">
                        {negativePrompt || <span className="text-gray-400 italic">{t("（空）")}</span>}
                    </div>
                </div>
            )}

            {/* 核心参数网格 */}
            {(!section || section === 'params') && <div>
                <label className="text-xs font-bold text-gray-500 uppercase tracking-wider mb-2 flex items-center gap-1">
                    <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6V4m0 2a2 2 0 100 4m0-4a2 2 0 110 4m-6 8a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-6V4m6 6v10m6-2a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-6V4" />
                    </svg>
                    {t("生成参数")}</label>
                <div className="grid grid-cols-2 gap-2">
                    <ParamItem label={t("模型")} value={params.model ? getNaiModelDisplayLabel(params.model) : '-'} />
                    <ParamItem label={t("分辨率")} value={`${params.width ?? '-'} × ${params.height ?? '-'}`} />
                    <ParamItem label={t("生成步数")} value={params.steps ?? '-'} />
                    <ParamItem label={t("引导强度 (CFG)")} value={params.scale ?? '-'} />
                    <ParamItem
                        label={t("采样器")}
                        value={typeof params.sampler === 'string' && params.sampler ? params.sampler.replace(/_/g, ' ') : '-'}
                    />
                    <ParamItem
                        label={t("噪声调度")}
                        value={NOISE_SCHEDULE_LABELS[normalizeNoiseSchedule(params.noiseSchedule ?? DEFAULT_NOISE_SCHEDULE)]}
                    />
                    <ParamItem label={t("种子")} value={params.seed ?? '随机'} />
                    <ParamItem
                        label={t("画质增强")}
                        value={params.qualityToggle === undefined ? '-' : params.qualityToggle ? t('开启') : t('关闭')}
                    />
                    <ParamItem
                        label={t("负面预设")}
                        value={
                            params.ucPreset !== undefined
                                ? UC_LABELS[params.ucPreset] ?? t('自定义 ({0})', [params.ucPreset])
                                : '-'
                        }
                    />
                    <ParamItem
                        label={t("多样性 (Variety+)")}
                        value={params.variety === undefined ? '-' : params.variety ? t('开启') : t('关闭')}
                    />
                    {params.transparent && (
                        <ParamItem label={t("透明背景")} value={params.alphaMode === 'premultiplied' ? '预乘 Alpha' : 'Straight Alpha'} />
                    )}
                    {/* CFG Rescale 仅在非零时展示 */}
                    {(params.cfgRescale !== undefined && params.cfgRescale > 0) && (
                        <ParamItem label="CFG Rescale" value={params.cfgRescale} />
                    )}
                    {/* 坐标模式仅在有角色时展示 */}
                    {params.characters && params.characters.length > 0 && (
                        <ParamItem
                            label={t("角色定位模式")}
                            value={params.useCoords ? '自定义坐标' : 'AI 自动排布'}
                        />
                    )}
                </div>
            </div>}

            {(!section || section === 'characterReference') && params.characterReferences?.enabled && params.characterReferences.slots.length > 0 && (() => {
                const refModelInfo = params.model ? findNaiModelInfo(params.model) : undefined;
                const supportsOutfits = Boolean(refModelInfo?.supportsOutfitReferences);
                const showFidelity = !refModelInfo || refModelInfo.supportsCharacterReferenceFidelity;
                return (
                <div>
                    <label className="mb-2 flex items-center gap-1 text-xs font-bold uppercase tracking-wider text-cyan-600 dark:text-cyan-400">{t("精准参考 ({0})", [params.characterReferences.slots.length])}</label>
                    <div className="space-y-2">
                        {params.characterReferences.slots.map((slot, index) => (
                            <div key={`${slot.assetId}-${index}`} className="rounded-lg border border-cyan-100 bg-cyan-50/60 p-2.5 dark:border-cyan-900/60 dark:bg-cyan-950/20">
                                <div className="flex items-center justify-between gap-2">
                                    <span className="truncate text-xs font-bold text-cyan-700 dark:text-cyan-300">{slot.assetName || t("精准参考 {0}", [index + 1])}</span>
                                    <span className="flex-none text-micro text-gray-500">{t(characterReferenceTypeDisplayLabel(slot, supportsOutfits))}</span>
                                </div>
                                <p className="mt-1 text-micro text-gray-500">{showFidelity ? t("强度 {0} · 保真 {1}", [slot.strength.toFixed(2), slot.fidelity.toFixed(2)]) : t("强度 {0}", [slot.strength.toFixed(2)])}</p>
                            </div>
                        ))}
                    </div>
                </div>
                );
            })()}

            {(!section || section === 'vibe') && params.vibes?.enabled && params.vibes.slots.length > 0 && (
                <div>
                    <label className="mb-2 flex items-center gap-1 text-xs font-bold uppercase tracking-wider text-violet-500">
                        {t('氛围参考 ({0})', [params.vibes.slots.length])}
                    </label>
                    <div className="space-y-2">
                        {params.vibes.slots.map((slot, index) => (
                            <div key={`${slot.vibeId}-${slot.encodingId}-${index}`} className="rounded-lg border border-violet-100 bg-violet-50/60 p-2.5 dark:border-violet-900/60 dark:bg-violet-950/20">
                                <div className="flex items-center justify-between gap-2">
                                    <span className="truncate text-xs font-bold text-violet-700 dark:text-violet-300">{slot.vibeName || t('氛围参考 {0}', [index + 1])}</span>
                                    <span className="flex-none text-micro font-mono text-gray-500">{t("提取量 {0}", [slot.informationKnown === false ? t('未知') : slot.informationExtracted.toFixed(2)])}</span>
                                </div>
                                <p className="mt-1 text-micro text-gray-500">{t("原始强度 {0} · 有效强度 {1}", [slot.strength.toFixed(2), (slot.effectiveStrength ?? slot.strength).toFixed(2)])}</p>
                            </div>
                        ))}
                        {params.vibes.sourceGroupName && <p className="text-micro text-gray-500">{t("来源组合：{0}", [params.vibes.sourceGroupName])}</p>}
                    </div>
                </div>
            )}

            {edit && (
                <div>
                    <label className="mb-2 flex items-center gap-1 text-xs font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400">
                        {t("图片编辑")}</label>
                    <div className="grid grid-cols-2 gap-2">
                        <ParamItem label={t("操作类型")} value={edit.operation === 'image-to-image' ? '图生图' : edit.operation === 'inpaint' ? '局部重绘' : '扩图'} />
                        {edit.parentHistoryId && <ParamItem label={t("父图")} value="上一张生成（可再次编辑）" />}
                        {edit.strength !== undefined && <ParamItem label={t("重绘强度")} value={edit.strength.toFixed(2)} />}
                        {edit.noise !== undefined && <ParamItem label={t("噪点强度")} value={edit.noise.toFixed(2)} />}
                        {edit.focused && <ParamItem label={t("聚焦局部")} value={edit.focusedArea ? `${Math.round(edit.focusedArea.width)} × ${Math.round(edit.focusedArea.height)}` : '开启'} />}
                        {edit.contextArea !== undefined && <ParamItem label={t("参考上下文")} value={`${edit.contextArea}px`} />}
                        {edit.canvasExpansion && (edit.canvasExpansion.top || edit.canvasExpansion.right || edit.canvasExpansion.bottom || edit.canvasExpansion.left) > 0 && <ParamItem label={t("画布扩充")} value={`上 ${edit.canvasExpansion.top} · 右 ${edit.canvasExpansion.right} · 下 ${edit.canvasExpansion.bottom} · 左 ${edit.canvasExpansion.left}`} />}
                        {edit.requestWidth && edit.requestHeight && <ParamItem label={t("提交分辨率")} value={`${edit.requestWidth} × ${edit.requestHeight}`} />}
                        {edit.maskAvailable !== undefined && <ParamItem label={t("蒙版")} value={edit.maskAvailable ? (edit.fullSizeMask ? '独立蒙版 · 全尺寸' : '独立蒙版') : '无'} />}
                        {edit.estimatedCost !== undefined && <ParamItem label={t("本地结算估算")} value={`${edit.estimatedCost} Anlas`} />}
                        {edit.settlementStatus && <ParamItem label={t("计费状态")} value={edit.settlementStatus === 'estimated' ? '本地估算' : edit.settlementStatus === 'synced' ? '已同步' : '未知'} />}
                        {edit.keyHash && <ParamItem label={t("密钥指纹")} value={`${edit.keyHash.slice(0, 8)}…`} />}
                    </div>
                </div>
            )}

            {/* 多角色列表 */}
            {(!section || section === 'characters') && params.characters && params.characters.length > 0 && (
                <details open={section !== 'characters'} className={section === 'characters' ? 'appearance-group group rounded-xl border border-gray-100 bg-gray-50/50 p-2.5 dark:border-gray-800/60 dark:bg-gray-900/30' : 'group'}>
                    <summary className="flex cursor-pointer items-center justify-between gap-2 text-xs font-bold text-gray-500 uppercase tracking-wider select-none">
                        <span className="flex items-center gap-1">
                        <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z" />
                        </svg>
                        {t("多角色定义 (")}{params.characters.length})
                        </span>
                        <ChevronDown className="h-3.5 w-3.5 text-gray-400 transition-transform group-open:rotate-180" />
                    </summary>
                    <div className="mt-2 space-y-2">
                        {params.characters.map((char, idx) => (
                            <div
                                key={char.id || idx}
                                className="appearance-group bg-gray-50 dark:bg-gray-800 border border-gray-100 dark:border-gray-700/50 rounded-lg p-2.5"
                            >
                                <div className="flex items-center justify-between mb-1.5">
                                    <span className="text-micro font-bold text-indigo-500 dark:text-indigo-400 uppercase">{t("角色 {0}{1}", [idx + 1, char.enabled === false ? t(" · 已停用") : ''])}</span>
                                    <span className="text-micro text-gray-400 font-mono">
                                        {params.useCoords ? `(${Number.isFinite(char.x) ? char.x.toFixed(2) : '0.50'}, ${Number.isFinite(char.y) ? char.y.toFixed(2) : '0.50'})` : t("自动构图")}
                                    </span>
                                </div>
                                <div className="mb-1 flex items-center justify-between gap-2">
                                    <span className="text-micro font-bold text-gray-500">{t("提示词")}</span>
                                    <button type="button" disabled={!char.prompt} aria-label={`${t("复制")}${t("角色 {0}{1}", [idx + 1, ''])}${t("提示词")}`} onClick={() => handleCopy(char.prompt, `${t("角色 {0}{1}", [idx + 1, ''])}${t("提示词")}`)} className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-semibold text-indigo-600 hover:bg-indigo-50 disabled:opacity-40 dark:text-indigo-400 dark:hover:bg-indigo-950/50"><Copy className="h-3 w-3" />{t("复制")}</button>
                                </div>
                                <p className="text-xs text-gray-700 dark:text-gray-300 font-mono break-words leading-relaxed">
                                    {char.prompt || <span className="text-gray-400 italic">{t("（空）")}</span>}
                                </p>
                                {char.negativePrompt && (
                                    <div className="mt-2 border-t border-gray-200 pt-2 dark:border-gray-700">
                                        <div className="mb-1 flex items-center justify-between gap-2">
                                            <span className="text-mini font-bold text-red-400">{t("角色专属负面:")}</span>
                                            <button type="button" aria-label={`${t("复制")}${t("角色 {0}{1}", [idx + 1, ''])}${t("负面提示词")}`} onClick={() => handleCopy(char.negativePrompt!, `${t("角色 {0}{1}", [idx + 1, ''])}${t("负面提示词")}`)} className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-semibold text-red-500 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/50"><Copy className="h-3 w-3" />{t("复制")}</button>
                                        </div>
                                        <p className="text-xs text-red-400 font-mono break-words leading-relaxed">{char.negativePrompt}</p>
                                    </div>
                                )}
                            </div>
                        ))}
                    </div>
                </details>
            )}
            {!section && <PromptArtistSamples prompt={prompt} params={params} />}
        </div>
    );
};
