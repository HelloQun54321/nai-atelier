import { t, useLanguage } from '../services/i18n';
import { useAlertDialogEffect } from './ConfirmDialog';
import { PressRevealSurface } from './PressRevealSurface';

import React, { lazy, Suspense, useContext, useMemo } from 'react';
import { TrajectoryContext } from './trajectory/useTrajectoryView';
import { Image as ImageIcon, X } from 'lucide-react';
import { OriginalImage } from './SmartImage';
import { CloudQueueButton, useCloudQueueStatus } from './CloudQueueStatus';
import { isCloudQueueTaskActive } from '../services/cloudQueue';
import { ImagePreviewActions } from './ImagePreviewActions';
import { PreviewFilmstrip, type PreviewFilmstripItem } from './PreviewFilmstrip';
import { GenerationCountControl, type GenerationCountControlProps } from './GenerationCountControl';
import type { CollectionTarget } from '../services/collectionFavorites';
import type { ImageGenerationData } from '../services/imageClipboardContext';

const TrajectoryStage = lazy(() => import('./trajectory/TrajectoryStage'));

interface ChainEditorPreviewProps {
    trajectoryStream?: string | null;
    isGenerating: boolean;
    handleGenerate: () => void;
    errorMsg: string | null;
    generatedImage: string | null;
    previewImage: string | undefined;
    setLightboxImg: (img: string | null) => void;
    isOwner: boolean;
    isUploading: boolean;
    handleSavePreview: () => void;
    onSaveArtistSample?: () => void;
    savingArtistSample?: boolean;
    onAddToStyleChain?: () => void;
    /** 反推当前预览图，结果追加到全局正面提示词。 */
    onReverseTag?: () => void;
    /** 一键将当前预览图设为图生图底图继续迭代。 */
    onSendToImg2Img?: () => void;
    /** 一键增强（Enhance）当前预览图。 */
    onOpenEnhance?: () => void;
    /** 打开官方导演工具处理当前预览图。 */
    onOpenDirectorTools?: () => void;
    getDownloadFilename: () => string;
    generationData?: ImageGenerationData;
    favorite?: CollectionTarget;
    /** 当前预览对应的历史记录；存在时才允许调用官方放大。 */
    historyId?: string;
    historyCreatedAt?: number;
    hideCoverActions?: boolean;
    canNavigateHistory?: boolean;
    historyLabel?: string;
    onPreviousHistory?: () => void;
    onNextHistory?: () => void;
    historyItems?: PreviewFilmstripItem[];
    activeHistoryId?: string | null;
    onSelectHistoryIndex?: (index: number) => void;
    canManageHistoryGroup?: boolean;
    onRemoveCurrentHistory?: () => void;
    onClearHistoryGroup?: () => void;
    generationCostLabel: string;
    generationCountControl?: GenerationCountControlProps;
    generationProgress?: { step: number; total: number } | null;
    unavailableLabel?: string;
    emptyLabel?: string;
    resultAlt?: string;
    showQueueStatus?: boolean;
    generationDisabled?: boolean;
    /** 下载失败时除 console.error 外同时走全局提示（若外部提供）。 */
    notify?: (msg: string, type?: 'success' | 'error') => void;
}

export const ChainEditorPreview: React.FC<ChainEditorPreviewProps> = ({
    isGenerating,
    handleGenerate, trajectoryStream,
    errorMsg,
    generatedImage,
    previewImage,
    setLightboxImg,
    isOwner,
    isUploading,
    handleSavePreview,
    onSaveArtistSample,
    savingArtistSample,
    onAddToStyleChain,
    onReverseTag,
    onSendToImg2Img,
    onOpenEnhance,
    onOpenDirectorTools,
    getDownloadFilename,
    generationData,
    favorite,
    historyId,
    historyCreatedAt,
    hideCoverActions,
    canNavigateHistory = false,
    historyLabel,
    onPreviousHistory,
    onNextHistory,
    historyItems,
    activeHistoryId,
    onSelectHistoryIndex,
    canManageHistoryGroup = false,
    onRemoveCurrentHistory,
    onClearHistoryGroup,
    generationCostLabel,
    generationCountControl,
    generationProgress = null,
    unavailableLabel,
    emptyLabel = '暂无生成结果',
    resultAlt = '已生成',
    showQueueStatus = true,
    generationDisabled = false,
    notify,
}) => {
  useLanguage();
    useAlertDialogEffect(errorMsg || '', { title: t('生成失败') });
    const queueStatus = useCloudQueueStatus();
    const trajectory = useContext(TrajectoryContext);
    const group = trajectory?.filtered;
    const trajectoryItems = group?.items ?? trajectory?.history;
    const strip = useMemo(() => trajectoryItems?.map(item => ({
        id: item.id, imageUrl: item.imageUrl, width: item.params.width, height: item.params.height,
    })) ?? historyItems, [trajectoryItems, historyItems]);
    const showSingle = trajectory?.compact && trajectory.panel === 'canvas';
    const showStrip = strip && strip.length >= (showSingle ? 1 : 2) && onSelectHistoryIndex;
    const select = (index: number) => {
        if (trajectory && trajectoryItems) {
            const item = trajectoryItems[index];
            if (item) trajectory.viewItem(item);
        } else onSelectHistoryIndex?.(index);
    };

    return (
        <div className="appearance-content chain-editor-preview min-w-0 w-full lg:w-1/2 flex flex-col bg-gray-100 dark:bg-black/20 order-1 lg:order-2 border-b lg:border-b-0 border-gray-200 dark:border-gray-800 lg:shrink-0">
            <div className="flex-1 flex flex-col p-4 md:p-6 overflow-hidden lg:min-h-[400px]">
                {/* Generated Image */}
                {trajectory ? (
                    <Suspense fallback={<div className="atelier-dot-surface flex-1" />}>
                        <TrajectoryStage model={trajectory} stream={trajectoryStream} />
                    </Suspense>
                ) : <PressRevealSurface pressResetKey={generatedImage || previewImage} touchActions="bar"
                    className={`appearance-media lab-preview-stage flex-1 min-h-0 lg:min-h-[300px] flex items-center justify-center relative group overflow-hidden ${generatedImage || previewImage ? 'cursor-zoom-in' : 'cursor-default'}`}
                    onClick={() => {
                        const img = generatedImage || previewImage;
                        if (img) setLightboxImg(img);
                    }}
                >
                    {canNavigateHistory && (
                        <>
                            <button data-card-action="true" data-image-preview-navigation
                                onClick={(e) => {
                                    e.stopPropagation();
                                    onPreviousHistory?.();
                                }}
                                className="hover-reveal-lg absolute left-3 top-1/2 -translate-y-1/2 z-20 h-12 w-12 rounded-full bg-black/45 text-white flex items-center justify-center hover:bg-black/70 transition-colors"
                                title={t("上一张")}
                                aria-label={t("上一张历史图")}
                            >
                                <svg className="w-7 h-7" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M15 19l-7-7 7-7" />
                                </svg>
                            </button>
                            <button data-card-action="true" data-image-preview-navigation
                                onClick={(e) => {
                                    e.stopPropagation();
                                    onNextHistory?.();
                                }}
                                className="hover-reveal-lg absolute right-3 top-1/2 -translate-y-1/2 z-20 h-12 w-12 rounded-full bg-black/45 text-white flex items-center justify-center hover:bg-black/70 transition-colors"
                                title={t("下一张")}
                                aria-label={t("下一张历史图")}
                            >
                                <svg className="w-7 h-7" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M9 5l7 7-7 7" />
                                </svg>
                            </button>
                        </>
                    )}

                    {generatedImage ? (
                        <>
                            <OriginalImage src={generatedImage} alt={resultAlt} retainWhileLoading className="max-w-full max-h-full object-contain shadow-2xl" />
                            {historyLabel && (
                                <div data-image-preview-footer className="absolute bottom-4 left-1/2 -translate-x-1/2 rounded bg-black/60 px-3 py-1 text-xs text-white pointer-events-none">
                                    {historyLabel}
                                </div>
                            )}

                        </>
                    ) : (
                        previewImage ? (
                            <>
                                <OriginalImage src={previewImage} alt={t("封面")} className="max-w-full max-h-full object-contain shadow-2xl opacity-50 grayscale hover:grayscale-0 transition-all duration-500" />
                                <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                                    <span className="bg-black/50 text-white px-3 py-1 rounded text-xs">{t("当前封面")}</span>
                                </div>

                            </>
                        ) : <p className="lab-preview-empty px-4 py-3 text-sm text-gray-500 dark:text-gray-400">{emptyLabel}</p>
                    )}

                    {isGenerating && (generationCountControl?.generationState === 'saving' || generationProgress) && (
                        <div role={generationCountControl?.generationState === 'saving' ? 'status' : undefined} className="absolute left-1/2 top-4 z-30 -translate-x-1/2 rounded-full bg-black/65 px-3 py-1 text-meta font-semibold text-white shadow-lg backdrop-blur-sm pointer-events-none">{generationCountControl?.generationState === 'saving' ? t("正在保存…") : t("采样 {0} / {1}", [generationProgress!.step, generationProgress!.total])}</div>
                    )}


                    <ImagePreviewActions
                        imageUrl={generatedImage || previewImage}
                        filename={getDownloadFilename()}
                        generationData={generationData} favorite={favorite}
                        historyId={historyId} historyCreatedAt={historyCreatedAt}
                        notify={notify}
                        canManageHistoryGroup={Boolean(generatedImage && canManageHistoryGroup)}
                        onRemoveCurrentHistory={onRemoveCurrentHistory}
                        onClearHistoryGroup={onClearHistoryGroup}
                        onSetCover={generatedImage && isOwner && !hideCoverActions ? handleSavePreview : undefined}
                        isUploading={isUploading}
                        onSaveArtistSample={onSaveArtistSample}
                        savingArtistSample={savingArtistSample}
                        onAddToStyleChain={onAddToStyleChain}
                        onReverseTag={onReverseTag}
                        onSendToImg2Img={onSendToImg2Img}
                        onOpenEnhance={onOpenEnhance}
                        onOpenDirectorTools={onOpenDirectorTools}
                    />
                </PressRevealSurface>}

                {showStrip && (
                    <div className={trajectory ? 'trajectory-strip' : 'contents'}>
                        {group && <button type="button" className="trajectory-chip" aria-label={t('显示最近生成')} onClick={() => trajectory?.setFilter(undefined)}>
                            V{group.version}<X />
                        </button>}
                        <PreviewFilmstrip
                            items={strip}
                            showSingle={showSingle}
                            activeId={trajectory ? trajectory.selected?.id : activeHistoryId}
                            onSelect={select}
                        />
                    </div>
                )}

                {/* 窄屏四种模式都由 MobileLabDock 提供生成操作，轨迹只复用上方的历史条。 */}
                <div className={`${showStrip ? 'mt-2.5' : 'mt-4'} hidden flex-none flex-col items-center lg:flex`}>
                    <div className="flex w-full items-stretch justify-center gap-2">
                    {generationCountControl ? <GenerationCountControl {...generationCountControl} generationProgress={generationProgress} showQueueStatus={showQueueStatus} onGenerate={handleGenerate} costLabel={generationCostLabel} unavailableLabel={unavailableLabel} busy={isGenerating} disabled={isGenerating || generationDisabled} /> : <>
                    <button onClick={handleGenerate} disabled={isGenerating || generationDisabled || (showQueueStatus && isCloudQueueTaskActive(queueStatus))} className={`generation-action-button generation-action-button--workbench flex min-h-11 w-full max-w-xs items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold ${isGenerating && (!isCloudQueueTaskActive(queueStatus) || queueStatus?.phase === 'generating' || Boolean(queueStatus?.proxy)) ? 'generation-action-button--loading' : 'disabled:opacity-50'}`}>
                      <ImageIcon aria-hidden="true" className="h-4 w-4" /><span>{isGenerating ? t("生成中…") : unavailableLabel || t("生成")}</span>{!isGenerating && !unavailableLabel && <span className="generation-action-button__cost">{generationCostLabel}</span>}
                    </button>{showQueueStatus && <CloudQueueButton generationProgress={generationProgress} />}</>}
                    </div>
                </div>
            </div>
        </div>
    );
};
