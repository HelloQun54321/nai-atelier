import React from 'react';
import {
  Dices,
  Lock,
  ShieldAlert,
  ShieldOff,
  SlidersHorizontal,
} from 'lucide-react';
import { t, useLanguage } from '../../services/i18n';
import { displayModelName, type ComicStoryboardAiConfig } from '../../services/promptAgent';
import { resolveLayoutLockConfig } from '../../services/comic/comicLayoutTemplateRenderer';
import { COMIC_V5_MODELS } from '../../services/comic/comicPromptBuilder';
import type {
  ComicAiPagePlan,
  ComicColorMode,
  ComicCreationMode,
  ComicDialogueMode,
  ComicPageDraft,
  ComicStudioPreferences,
  ComicV5ModelId,
} from '../../services/comic/comicTypes';
import { InlineSpinner, SegmentedControl } from '../DesignSystem';
import {
  SETTINGS_BTN_NEUTRAL,
  SETTINGS_INPUT_CLASS,
  SettingsDisclosure,
  SettingsSelect,
} from '../SettingsUI';
import { AnchoredToolbarPopover } from '../ToolbarPopover';
import {
  COMIC_FIELD_LABEL_CLASS,
  ComicMiniIconButton,
  GutterStylePreviewIcon,
  shortModelLabel,
} from './ComicInspectorShared';

const ToggleRow: React.FC<{
  label: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}> = ({ label, checked, onChange }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    onClick={() => onChange(!checked)}
    className="flex w-full items-center justify-between gap-2 rounded-lg px-1 py-1 text-left transition-colors hover:bg-gray-100/70 dark:hover:bg-white/[0.04]"
  >
    <span className="text-xs font-medium text-gray-700 dark:text-gray-200">{label}</span>
    <span
      aria-hidden="true"
      className={`relative inline-flex h-5 w-9 flex-none items-center rounded-full transition-colors ${
        checked ? 'bg-indigo-600 dark:bg-indigo-500' : 'bg-gray-300 dark:bg-gray-700'
      }`}
    >
      <span
        className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow-xs transition-transform ${
          checked ? 'translate-x-[18px]' : 'translate-x-[3px]'
        }`}
      />
    </span>
  </button>
);

interface ComicGenerationPopoverProps {
  anchorRef: React.RefObject<HTMLElement | null>;
  draft: ComicPageDraft;
  lastGeneratedSeed?: number;
  aiStoryboardConfig?: ComicStoryboardAiConfig | null;
  togglingAiCreativeDirect?: boolean;
  planningAiStoryboard?: boolean;
  onChangeMode?: (mode: ComicCreationMode) => void;
  onUpdateDraft: (updater: (current: ComicPageDraft) => ComicPageDraft, commit?: boolean) => void;
  onUpdateAiPage?: (updater: (aiPage: ComicAiPagePlan) => ComicAiPagePlan, commit?: boolean) => void;
  onOpenAiConfigModal?: () => void;
  onToggleAiCreativeDirect?: () => void;
  onClose: () => void;
}

export const ComicGenerationPopover: React.FC<ComicGenerationPopoverProps> = ({
  anchorRef,
  draft,
  lastGeneratedSeed,
  aiStoryboardConfig = null,
  togglingAiCreativeDirect = false,
  planningAiStoryboard = false,
  onChangeMode,
  onUpdateDraft,
  onUpdateAiPage,
  onOpenAiConfigModal,
  onToggleAiCreativeDirect,
  onClose,
}) => {
  useLanguage();
  const aiPage = draft.aiPage;
  const lockCfg = resolveLayoutLockConfig(draft);
  const isLocked = lockCfg.enabled;
  const isFlashback = aiPage.gutterStyle === 'black-flashback';
  const hasSketchStrokes = (draft.drawingLayers || []).some(l => l.strokes.length > 0) || draft.strokes.length > 0;
  const isMedium = draft.v5Model === 'nai-diffusion-5-full-medium';

  return (
    <AnchoredToolbarPopover
      title={t('生成与模式设置')}
      anchorRef={anchorRef}
      allowMobile
      width={384}
      onClose={onClose}
    >
      <div className="max-h-[calc(100dvh-7.5rem)] space-y-3 overflow-y-auto pr-0.5 text-xs">
        <div className="space-y-2.5">
          {onChangeMode && (
            <div className="space-y-1">
              <span className={`block ${COMIC_FIELD_LABEL_CLASS}`}>{t('创作模式')}</span>
              <SegmentedControl<ComicCreationMode>
                mode="buttons"
                size="sm"
                ariaLabel={t('创作模式')}
                value={draft.creationMode}
                onChange={onChangeMode}
                className="w-full [&>button]:min-w-0 [&>button]:flex-1"
                options={[
                  { value: 'manual', label: t('逐格') },
                  { value: 'ai-page', label: t('AI 整页'), title: t('AI 整页锚点一图成型（含自动双区拼合）') },
                ]}
              />
            </div>
          )}

          <div className="space-y-1">
            <span className={`block ${COMIC_FIELD_LABEL_CLASS}`}>{t('V5 模型档位')}</span>
            <SegmentedControl<ComicV5ModelId>
              mode="buttons"
              size="sm"
              ariaLabel={t('V5 模型档位')}
              value={draft.v5Model}
              onChange={modelId => onUpdateDraft(cur => ({
                ...cur,
                v5Model: modelId,
                steps: modelId === 'nai-diffusion-5-full-medium' ? 14 : 23,
              }), true)}
              className="w-full [&>button]:min-w-0 [&>button]:flex-1 [&>button]:px-1.5"
              options={COMIC_V5_MODELS.map(model => ({
                value: model.id as ComicV5ModelId,
                label: shortModelLabel(model.id),
              }))}
            />
          </div>

          <div className="space-y-1">
            <span className={`block ${COMIC_FIELD_LABEL_CLASS}`}>{t('色彩模式')}</span>
            <SegmentedControl<ComicColorMode>
              mode="buttons"
              size="sm"
              ariaLabel={t('色彩模式')}
              value={draft.colorMode}
              onChange={colorMode => onUpdateDraft(cur => ({ ...cur, colorMode }), true)}
              className="w-full [&>button]:min-w-0 [&>button]:flex-1"
              options={[
                {
                  value: 'color',
                  label: (
                    <span className="inline-flex items-center gap-1.5">
                      <span aria-hidden="true" className="h-3 w-3 flex-none rounded-full bg-gradient-to-tr from-rose-400 via-amber-300 to-sky-400 ring-1 ring-black/10" />
                      <span>{t('全彩漫画')}</span>
                    </span>
                  ),
                },
                {
                  value: 'monochrome',
                  label: (
                    <span className="inline-flex items-center gap-1.5">
                      <span aria-hidden="true" className="h-3 w-3 flex-none rounded-full bg-gradient-to-r from-gray-900 from-50% to-white to-50% ring-1 ring-gray-400" />
                      <span>{t('黑白网点漫')}</span>
                    </span>
                  ),
                },
              ]}
            />
          </div>

          <label className="block">
            <span className={`mb-1 block ${COMIC_FIELD_LABEL_CLASS}`}>{t('对白与气泡策略')}</span>
            <SettingsSelect
              containerClassName="w-full"
              aria-label={t('对白与气泡策略')}
              value={draft.dialogueMode}
              onChange={e => onUpdateDraft(cur => ({ ...cur, dialogueMode: e.target.value as ComicDialogueMode }), true)}
            >
              <option value="clean-vector">{t('无气泡纯画面 + 画布矢量气泡')}</option>
              <option value="empty-bubble">{t('空白气泡直出 + 后期嵌字')}</option>
              <option value="ai-text">{t('AI 锚点直出短字 / 拟声词')}</option>
            </SettingsSelect>
          </label>
        </div>

        <SettingsDisclosure
          summary={`${t('高级生图参数')} · ${isMedium ? 14 : draft.steps}${t('步')} · CFG ${draft.scale.toFixed(1)}${draft.seed !== undefined ? ` · #${draft.seed}` : ''}`}
          className="border-t border-gray-200/80 pt-2 dark:border-gray-800"
          summaryClassName="text-xs"
        >
          <div className="mt-2 space-y-2.5">
            <div>
              <div className="mb-1 flex items-center justify-between gap-2">
                <span className={COMIC_FIELD_LABEL_CLASS}>{t('随机种子 (Seed)')}</span>
                {lastGeneratedSeed !== undefined && (
                  <button
                    type="button"
                    data-appearance="control"
                    data-tone="neutral"
                    data-active="true"
                    onClick={() => onUpdateDraft(cur => ({ ...cur, seed: lastGeneratedSeed }), true)}
                    className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-1.5 py-0.5 text-micro font-semibold text-indigo-700 hover:bg-indigo-100 dark:border-indigo-800 dark:bg-indigo-950/40 dark:text-indigo-300"
                  >
                    <Lock className="h-2.5 w-2.5" />
                    <span>{t('锁上次 Seed')} ({lastGeneratedSeed})</span>
                  </button>
                )}
              </div>
              <div className="flex items-center gap-1.5">
                <input
                  type="number"
                  min={0}
                  max={4294967295}
                  aria-label={t('随机种子')}
                  value={draft.seed ?? ''}
                  onChange={e => {
                    const raw = e.target.value.trim();
                    onUpdateDraft(cur => ({
                      ...cur,
                      seed: raw === '' ? undefined : Math.max(0, Math.min(4294967295, Math.floor(Number(raw) || 0))),
                    }), false);
                  }}
                  onBlur={() => onUpdateDraft(cur => cur, true)}
                  placeholder={t('留空随机')}
                  className={`${SETTINGS_INPUT_CLASS} min-w-0 flex-1 font-mono`}
                />
                <button
                  type="button"
                  data-appearance="control"
                  data-tone="neutral"
                  title={t('清空 Seed，恢复随机')}
                  aria-label={t('随机 Seed')}
                  onClick={() => onUpdateDraft(cur => ({ ...cur, seed: undefined }), true)}
                  className={SETTINGS_BTN_NEUTRAL}
                >
                  <Dices className="h-3.5 w-3.5" /> {t('随机')}
                </button>
              </div>
            </div>

            <label className="block">
              <span className="mb-1 flex items-center justify-between text-meta text-gray-600 dark:text-gray-300">
                <span>{t('步数 (Steps)')}</span>
                <span className="font-mono tabular-nums">{isMedium ? '14' : draft.steps}</span>
              </span>
              <input
                type="range"
                aria-label={t('生图步数')}
                min={10}
                max={28}
                disabled={isMedium}
                value={isMedium ? 14 : draft.steps}
                onChange={e => onUpdateDraft(cur => ({ ...cur, steps: Number(e.target.value) }), false)}
                className="w-full accent-indigo-600 disabled:opacity-40"
              />
            </label>

            <label className="block">
              <span className="mb-1 flex items-center justify-between text-meta text-gray-600 dark:text-gray-300">
                <span>{t('引导强度 (CFG)')}</span>
                <span className="font-mono tabular-nums">{draft.scale.toFixed(1)}</span>
              </span>
              <input
                type="range"
                aria-label={t('引导强度')}
                min={1}
                max={12}
                step={0.5}
                value={draft.scale}
                onChange={e => onUpdateDraft(cur => ({ ...cur, scale: Number(e.target.value) }), false)}
                className="w-full accent-indigo-600"
              />
            </label>

            <div className="grid grid-cols-2 gap-2">
              <label className="block">
                <span className={`mb-1 block ${COMIC_FIELD_LABEL_CLASS}`}>{t('采样器')}</span>
                <SettingsSelect
                  containerClassName="w-full"
                  aria-label={t('采样器')}
                  disabled={isMedium}
                  value={isMedium ? 'k_euler_ancestral' : draft.sampler}
                  onChange={e => onUpdateDraft(cur => ({ ...cur, sampler: e.target.value }), true)}
                >
                  <option value="k_euler_ancestral">Euler Ancestral</option>
                  <option value="k_euler">Euler</option>
                  <option value="k_dpmpp_2s_ancestral">DPM++ 2S Ancestral</option>
                  <option value="k_dpmpp_2m_sde">DPM++ 2M SDE</option>
                  <option value="k_dpmpp_sde">DPM++ SDE</option>
                </SettingsSelect>
              </label>
              <label className="block">
                <span className={`mb-1 block ${COMIC_FIELD_LABEL_CLASS}`}>{t('噪声调度')}</span>
                <SettingsSelect
                  containerClassName="w-full"
                  aria-label={t('噪声调度')}
                  value={draft.noiseSchedule}
                  onChange={e => onUpdateDraft(cur => ({ ...cur, noiseSchedule: e.target.value as ComicPageDraft['noiseSchedule'] }), true)}
                >
                  <option value="karras">Karras</option>
                  <option value="exponential">Exponential</option>
                  <option value="polyexponential">Polyexponential</option>
                  <option value="native">Native</option>
                </SettingsSelect>
              </label>
            </div>

            <label className="block">
              <span className="mb-1 flex items-center justify-between text-meta text-gray-600 dark:text-gray-300">
                <span>{t('CFG 重缩放')}</span>
                <span className="font-mono tabular-nums">{(isMedium ? 0 : draft.cfgRescale).toFixed(2)}</span>
              </span>
              <input
                type="range"
                aria-label={t('CFG 重缩放')}
                min={0}
                max={1}
                step={0.05}
                disabled={isMedium}
                value={isMedium ? 0 : draft.cfgRescale}
                onChange={e => onUpdateDraft(cur => ({ ...cur, cfgRescale: Number(e.target.value) }), false)}
                className="w-full accent-indigo-600 disabled:opacity-40"
              />
            </label>
          </div>
        </SettingsDisclosure>

        {onUpdateAiPage && (
          <SettingsDisclosure
            summary={`${t('AI 整页设置')} · ${lockCfg.mode === 'txt2img' ? t('不锁框') : t('锁框')}${isFlashback ? ` · ${t('黑底')}` : ''}`}
            className="border-t border-gray-200/80 pt-2 dark:border-gray-800"
            summaryClassName="text-xs"
          >
            <div className="mt-2 space-y-2.5">
              {onOpenAiConfigModal && (() => {
                const resolved = aiStoryboardConfig?.resolved;
                const sourceBadge = resolved?.source === 'custom'
                  ? t('独立')
                  : resolved?.source === 'saved'
                    ? t('已保存')
                    : t('助手');
                const modelTitle = resolved?.configured
                  ? displayModelName(resolved.model)
                  : resolved
                    ? t('未配置 AI 模型')
                    : t('默认跟随助手');
                const unconfigured = Boolean(resolved && !resolved.configured);
                const creativeOn = resolved?.creativeDirectEffective === true;
                return (
                  <div
                    className={`flex items-center gap-1.5 rounded-xl border px-2 py-1.5 text-meta ${unconfigured ? 'border-amber-300/90 bg-amber-50/70 dark:border-amber-800/80 dark:bg-amber-950/30' : 'border-gray-200 bg-gray-50/60 dark:border-gray-800 dark:bg-gray-950/30'}`}
                  >
                    <button
                      type="button"
                      onClick={onOpenAiConfigModal}
                      title={resolved?.configured ? `${resolved.providerName || resolved.provider} · ${resolved.model}` : t('配置漫画 AI 编排模型')}
                      className="flex min-w-0 flex-1 items-center gap-1.5 text-left transition-colors hover:text-indigo-600 dark:hover:text-indigo-300"
                    >
                      <span className={`shrink-0 rounded px-1.5 py-0.5 text-micro font-semibold ${unconfigured ? 'bg-amber-200/80 text-amber-900 dark:bg-amber-900/70 dark:text-amber-200' : 'bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200 dark:bg-indigo-950/40 dark:text-indigo-300 dark:ring-indigo-800/60'}`}>
                        {sourceBadge}
                      </span>
                      <span className={`min-w-0 truncate font-medium ${unconfigured ? 'text-amber-800 dark:text-amber-200' : 'text-gray-700 dark:text-gray-200'}`}>
                        {modelTitle}
                      </span>
                    </button>
                    {resolved?.configured && onToggleAiCreativeDirect && (
                      <button
                        type="button"
                        data-appearance="control"
                        data-tone="neutral"
                        disabled={togglingAiCreativeDirect || planningAiStoryboard}
                        aria-pressed={creativeOn}
                        aria-label={creativeOn ? t('当前模型已开启破限，点击关闭') : t('当前模型已关闭破限，点击开启')}
                        title={creativeOn ? t('破限已开 · 点击为当前模型关闭') : t('破限已关 · 点击为当前模型开启')}
                        onClick={onToggleAiCreativeDirect}
                        className={`inline-flex h-7 shrink-0 items-center gap-1 rounded-lg border px-2 text-micro font-semibold transition-colors disabled:opacity-50 ${creativeOn ? 'border-amber-300 bg-amber-50 text-amber-700 hover:bg-amber-100 dark:border-amber-700/80 dark:bg-amber-950/60 dark:text-amber-200' : 'border-gray-200 bg-white text-gray-500 hover:border-gray-300 hover:text-gray-700 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-400'}`}
                      >
                        {togglingAiCreativeDirect ? (
                          <InlineSpinner className="!text-current" />
                        ) : creativeOn ? (
                          <ShieldAlert className="h-3 w-3" />
                        ) : (
                          <ShieldOff className="h-3 w-3" />
                        )}
                        <span>{creativeOn ? t('破限开') : t('破限关')}</span>
                      </button>
                    )}
                    <ComicMiniIconButton
                      label={t('配置漫画 AI 模型')}
                      onClick={onOpenAiConfigModal}
                    >
                      <SlidersHorizontal className="h-3.5 w-3.5" />
                    </ComicMiniIconButton>
                  </div>
                );
              })()}

              <ToggleRow
                label={t('严格按画布框线出图')}
                checked={lockCfg.mode !== 'txt2img'}
                onChange={checked => onUpdateAiPage(cur => ({
                  ...cur,
                  layoutLockMode: checked ? 'infill' : 'txt2img',
                }), true)}
              />

              {isLocked && (
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    data-appearance="control"
                    data-tone="neutral"
                    data-active={!isFlashback || undefined}
                    aria-pressed={!isFlashback}
                    onClick={() => onUpdateAiPage(cur => ({ ...cur, gutterStyle: 'white' }), true)}
                    className={`flex items-center gap-1.5 rounded-lg border px-2 py-1.5 text-left text-meta font-medium transition-colors ${!isFlashback ? 'border-indigo-200 bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200 dark:border-indigo-800 dark:bg-indigo-950/40 dark:text-indigo-300 dark:ring-indigo-800/60' : 'border-gray-200 bg-white text-gray-600 hover:border-gray-300 dark:border-gray-800 dark:bg-gray-900 dark:text-gray-300'}`}
                  >
                    <GutterStylePreviewIcon />
                    <span className="truncate">{t('白底常规')}</span>
                  </button>
                  <button
                    type="button"
                    data-appearance="control"
                    data-tone="neutral"
                    data-active={isFlashback || undefined}
                    aria-pressed={isFlashback}
                    onClick={() => onUpdateAiPage(cur => ({ ...cur, gutterStyle: 'black-flashback' }), true)}
                    className={`flex items-center gap-1.5 rounded-lg border px-2 py-1.5 text-left text-meta font-medium transition-colors ${isFlashback ? 'border-indigo-500 bg-gray-900 text-white' : 'border-gray-200 bg-white text-gray-600 hover:border-gray-300 dark:border-gray-800 dark:bg-gray-900 dark:text-gray-300'}`}
                  >
                    <GutterStylePreviewIcon flashback />
                    <span className="truncate">{t('黑底回忆杀')}</span>
                  </button>
                </div>
              )}

              <label className="block">
                <span className={`mb-1 block ${COMIC_FIELD_LABEL_CLASS}`}>
                  {t('全页统一环境光照词')}
                </span>
                <input
                  type="text"
                  aria-label={t('全页统一环境光照词')}
                  value={aiPage.sceneAtmosphere || ''}
                  onChange={e => onUpdateAiPage(cur => ({ ...cur, sceneAtmosphere: e.target.value }), false)}
                  placeholder="e.g. warm afternoon library sunlight, soft shadows"
                  className={`${SETTINGS_INPUT_CLASS} h-8 px-2 text-meta`}
                />
              </label>

              {isLocked && (hasSketchStrokes || draft.texts.length > 0) && (
                <div className="space-y-0.5">
                  {hasSketchStrokes && (
                    <ToggleRow
                      label={t('手绘草图引导')}
                      checked={Boolean(aiPage.projectSketchLayer)}
                      onChange={checked => onUpdateAiPage(cur => ({ ...cur, projectSketchLayer: checked }), true)}
                    />
                  )}
                  {draft.texts.length > 0 && (
                    <ToggleRow
                      label={t('拟声词融画')}
                      checked={Boolean(aiPage.projectSfxText)}
                      onChange={checked => onUpdateAiPage(cur => ({ ...cur, projectSfxText: checked }), true)}
                    />
                  )}
                </div>
              )}
            </div>
          </SettingsDisclosure>
        )}
      </div>
    </AnchoredToolbarPopover>
  );
};

interface ComicCanvasAssistPopoverProps {
  anchorRef: React.RefObject<HTMLElement | null>;
  preferences: ComicStudioPreferences;
  snapEnabled?: boolean;
  onToggleSnap?: () => void;
  onUpdatePreferences: (patch: Partial<ComicStudioPreferences>) => void;
  onOpenBookSpec?: () => void;
  onClose: () => void;
}

export const ComicCanvasAssistPopover: React.FC<ComicCanvasAssistPopoverProps> = ({
  anchorRef,
  preferences,
  snapEnabled = true,
  onToggleSnap,
  onUpdatePreferences,
  onOpenBookSpec,
  onClose,
}) => {
  useLanguage();
  return (
    <AnchoredToolbarPopover
      title={t('画布辅助')}
      anchorRef={anchorRef}
      allowMobile
      width={320}
      onClose={onClose}
    >
      <div className="space-y-0.5 text-xs">
        {onToggleSnap && (
          <ToggleRow
            label={t('边缘与网格吸附')}
            checked={snapEnabled}
            onChange={() => onToggleSnap()}
          />
        )}
        <ToggleRow
          label={t('页边距边界锁（出血格除外）')}
          checked={preferences.constrainToMargins}
          onChange={v => onUpdatePreferences({ constrainToMargins: v })}
        />
        <ToggleRow
          label={t('显示页边距虚线框')}
          checked={preferences.showMarginGuides}
          onChange={v => onUpdatePreferences({ showMarginGuides: v })}
        />
        <ToggleRow
          label={t('共享格缝联动推拉')}
          checked={preferences.linkedGutterResize}
          onChange={v => onUpdatePreferences({ linkedGutterResize: v })}
        />
        <ToggleRow
          label={t('允许自由扯顶点与旋转')}
          checked={preferences.allowFreeVertexEdit}
          onChange={v => onUpdatePreferences({ allowFreeVertexEdit: v })}
        />
        {onOpenBookSpec && (
          <div className="mt-2.5 border-t border-gray-200/80 pt-2.5 dark:border-gray-800">
            <button
              type="button"
              data-appearance="control"
              data-tone="neutral"
              onClick={() => {
                onClose();
                onOpenBookSpec();
              }}
              className={`${SETTINGS_BTN_NEUTRAL} w-full`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span>{t('调整作品原稿规格…')}</span>
            </button>
          </div>
        )}
      </div>
    </AnchoredToolbarPopover>
  );
};
