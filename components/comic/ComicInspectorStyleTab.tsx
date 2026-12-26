import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, ImageOff } from 'lucide-react';
import { SegmentedControl } from '../DesignSystem';
import { SettingsSelect } from '../SettingsUI';
import { StyleChainPickerField } from '../StyleChainPickerDialog';
import type { PromptChain } from '../../types';
import { t } from '../../services/i18n';
import { parsePromptTags } from '../../services/tagTranslations';
import { COMIC_V5_MODELS } from '../../services/comic/comicPromptBuilder';
import { resolveComicReferenceCapabilities } from '../../services/comic/comicReferences';
import type {
  ComicAiLayoutLockMode,
  ComicBookCastMember,
  ComicDialogueMode,
  ComicPageDraft,
  ComicV5ModelId,
} from '../../services/comic/comicTypes';
import { getNaiRuntimeModelCapability, useNaiRuntime } from '../../services/naiRuntime';
import { ComicReferenceField } from './ComicReferenceField';
import {
  COMIC_CONTROL_PROPS,
  COMIC_FIELD_LABEL_CLASS,
  ComicInspectorSection,
  ComicPromptField,
  NEGATIVE_LIBRARY_FIELD,
  POSITIVE_LIBRARY_FIELD,
  isComicPreciseReferenceInfillFallback,
  shortModelLabel,
} from './ComicInspectorShared';

interface ComicInspectorStyleTabProps {
  draft: ComicPageDraft;
  chains: PromptChain[];
  forceEmptySeed?: boolean;
  onForceEmptySeedChange?: (enabled: boolean) => void;
  notify?: (message: string, type?: 'success' | 'error') => void;
  onApplyStyleChain: (chain: PromptChain) => void;
  onUpdateDraft: (updater: (current: ComicPageDraft) => ComicPageDraft, commit?: boolean) => void;
  /** 气泡方式切换（含历史手工气泡忽略提示与批量转换由上层统一处理）。 */
  onDialogueModeChange: (mode: ComicDialogueMode) => void;
  /** 正面词防呆标红（角色/主体词 → 提示文案）。 */
  positiveWarningTags: ReadonlyMap<string, string>;
  /** 正面词防呆命中数量（用于标题栏警示徽章与自动展开保护）。 */
  positiveWarningCount: number;
  positiveOpen: boolean;
  onPositiveOpenChange: (open: boolean) => void;
  negativeOpen: boolean;
  onNegativeOpenChange: (open: boolean) => void;
  advancedOpen: boolean;
  onAdvancedOpenChange: (open: boolean) => void;
  bookCastMembers?: ComicBookCastMember[];
  onToggleCastReference?: (member: ComicBookCastMember) => void;
  onApplyAllCastReferences?: (members: ComicBookCastMember[]) => void;
  onOpenBookSpec?: () => void;
}

const CastChipThumb: React.FC<{ assetId: string }> = ({ assetId }) => {
  const [failed, setFailed] = useState(false);
  useEffect(() => { setFailed(false); }, [assetId]);
  return (
    <span className="flex h-5 w-5 flex-none items-center justify-center overflow-hidden rounded border border-gray-200 bg-gray-100 dark:border-gray-700 dark:bg-gray-800">
      {failed ? (
        <ImageOff className="h-3 w-3 text-gray-400" aria-hidden="true" />
      ) : (
        <img
          src={`/api/character-references/${encodeURIComponent(assetId)}/thumbnail`}
          alt=""
          className="h-full w-full object-cover"
          onError={() => setFailed(true)}
        />
      )}
    </span>
  );
};

const COMPACT_NUMBER_INPUT_CLASS =
  'h-8 min-w-0 w-full rounded-lg border border-gray-200 bg-white px-2 text-right font-mono text-xs text-gray-900 outline-none transition focus:border-[var(--nai-accent)] focus:ring-1 focus:ring-[color-mix(in_srgb,var(--nai-accent)_35%,transparent)] disabled:cursor-not-allowed disabled:opacity-50 dark:border-gray-700 dark:bg-gray-900/90 dark:text-gray-100';

const CFG_NUMBER_INPUT_CLASS =
  'w-14 rounded-md border border-gray-200 bg-gray-50 px-1.5 py-0.5 text-right font-mono text-xs font-semibold text-[var(--nai-accent)] outline-none transition focus:border-[var(--nai-accent)] focus:bg-white disabled:cursor-not-allowed disabled:opacity-50 dark:border-gray-700 dark:bg-gray-800 dark:focus:bg-gray-900';

/** 漫画工作台步骤 1：全页画风设定（风格串/精准参考/气泡方式/公共正负面词/高级参数）。 */
export const ComicInspectorStyleTab: React.FC<ComicInspectorStyleTabProps> = ({
  draft,
  chains,
  forceEmptySeed = false,
  onForceEmptySeedChange,
  notify,
  onApplyStyleChain,
  onUpdateDraft,
  onDialogueModeChange,
  positiveWarningTags,
  positiveWarningCount,
  positiveOpen,
  onPositiveOpenChange,
  negativeOpen,
  onNegativeOpenChange,
  advancedOpen,
  onAdvancedOpenChange,
  bookCastMembers,
  onToggleCastReference,
  onApplyAllCastReferences,
  onOpenBookSpec,
}) => {
  const positiveTokenCount = useMemo(() => parsePromptTags(draft.globalBasePrompt).length, [draft.globalBasePrompt]);
  const negativeTokenCount = useMemo(() => parsePromptTags(draft.globalNegativePrompt).length, [draft.globalNegativePrompt]);

  const positiveMeta = (
    <span className="inline-flex items-center gap-1">
      {draft.globalBasePrompt.trim() ? (
        <span aria-hidden="true" data-prompt-presence="positive" className="inline-block h-1.5 w-1.5 rounded-full bg-[var(--nai-accent)]" />
      ) : undefined}
      {positiveTokenCount > 0 && <span>{t('{0} 词', [positiveTokenCount])}</span>}
      {positiveWarningCount > 0 && (
        <span
          className="inline-flex items-center gap-0.5 rounded bg-amber-100 px-1 py-0.5 font-semibold text-amber-700 dark:bg-amber-950/60 dark:text-amber-300"
          title={t('含 {0} 项非画风词', [positiveWarningCount])}
        >
          <AlertTriangle className="h-3 w-3" aria-hidden="true" />
          <span>{t('含 {0} 项非画风词', [positiveWarningCount])}</span>
        </span>
      )}
    </span>
  );
  const negativeMeta = (
    <span className="inline-flex items-center gap-1">
      {draft.globalNegativePrompt.trim() ? (
        <span aria-hidden="true" data-prompt-presence="negative" className="inline-block h-1.5 w-1.5 rounded-full bg-[var(--nai-accent)]" />
      ) : undefined}
      {negativeTokenCount > 0 && <span>{t('{0} 词', [negativeTokenCount])}</span>}
    </span>
  );

  const boundStyleChain = useMemo(
    () => draft.styleChainId ? chains.find(item => item.id === draft.styleChainId) : undefined,
    [chains, draft.styleChainId],
  );
  const isMedium = draft.v5Model === 'nai-diffusion-5-full-medium';
  const modelSummaryLabel = isMedium
    ? 'V5 Med'
    : draft.v5Model === 'nai-diffusion-5-curated'
      ? 'V5 Curated'
      : 'V5 Full';
  const runtime = useNaiRuntime();
  const modelCapability = getNaiRuntimeModelCapability(runtime, draft.v5Model);
  const preciseReferenceInfillFallback = isComicPreciseReferenceInfillFallback(
    draft,
    resolveComicReferenceCapabilities(draft.v5Model, runtime),
  );
  const officialQualityOptions = (modelCapability?.qualityPresets ?? []).filter(item => item.id !== 'none');
  const qualityOptions = officialQualityOptions.length > 0
    ? [{ id: 'none', name: 'none' }, ...officialQualityOptions]
    : [
      { id: 'none', name: 'none' },
      { id: 'standard', name: 'standard' },
      { id: 'light', name: 'light' },
    ];
  const qualityPresetValue = qualityOptions.some(item => item.id === draft.qualityPresetId)
    ? draft.qualityPresetId
    : qualityOptions[0].id;
  const officialUcOptions = modelCapability?.ucPresets ?? [];
  const ucOptions = officialUcOptions.length > 0
    ? [
      officialUcOptions.find(item => item.id === 'none') ?? { id: 'none', name: 'none' },
      ...officialUcOptions.filter(item => item.id !== 'none'),
    ]
    : [
      { id: 'none', name: 'none' },
      { id: 'heavy', name: 'heavy' },
      { id: 'light', name: 'light' },
      { id: 'furryFocus', name: 'furryFocus' },
      { id: 'humanFocus', name: 'humanFocus' },
    ];
  const ucPresetValue = isMedium
    ? 'heavy'
    : (ucOptions.some(item => item.id === draft.ucPresetId) ? draft.ucPresetId : ucOptions[0].id);
  const advancedMeta = `${modelSummaryLabel} · ${isMedium ? 14 : draft.steps}${t('步')} · CFG ${draft.scale.toFixed(1)}${!forceEmptySeed && draft.seed !== undefined ? ` · #${draft.seed}` : ''}${draft.variety ? ' · Variety+' : ''}`;
  const castMembers = bookCastMembers ?? [];
  const referencedCastMembers = castMembers.filter(
    (member): member is ComicBookCastMember & { reference: NonNullable<ComicBookCastMember['reference']> } => Boolean(member.reference),
  );

  return (
    <>
      <div className="comic-scroll-area min-h-0 flex-1 overflow-y-auto text-xs">
        <ComicInspectorSection title={t('风格')}>
          <div className="space-y-2">
            <StyleChainPickerField
              selectedChain={boundStyleChain}
              chains={chains}
              placeholder="从风格串选择画风…"
              title="选择风格串"
              zIndex={1380}
              onSelect={onApplyStyleChain}
              onClear={() => onUpdateDraft(cur => ({ ...cur, styleChainId: undefined }), true)}
            />

            {castMembers.length > 0 && (
              <div className="space-y-1.5" data-comic-cast-members>
                <div className="flex min-w-0 items-center gap-1.5 px-0.5">
                  <span className={`min-w-0 truncate ${COMIC_FIELD_LABEL_CLASS}`}>{t('本话角色')}</span>
                  {referencedCastMembers.length >= 2 && (
                    <div className="ml-auto flex flex-none items-center gap-1">
                      <button
                        type="button"
                        {...COMIC_CONTROL_PROPS}
                        data-control-size="compact"
                        disabled={!onApplyAllCastReferences}
                        onClick={() => onApplyAllCastReferences?.(referencedCastMembers)}
                        className="inline-flex h-6 items-center rounded-md border border-gray-200/80 bg-white px-1.5 text-micro font-medium text-gray-600 transition-colors hover:border-[color-mix(in_srgb,var(--nai-accent)_45%,transparent)] hover:text-[var(--nai-accent)] disabled:cursor-not-allowed disabled:opacity-40 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300"
                      >
                        {t('全选参考')}
                      </button>
                      <button
                        type="button"
                        {...COMIC_CONTROL_PROPS}
                        data-control-size="compact"
                        disabled={!onApplyAllCastReferences}
                        onClick={() => onApplyAllCastReferences?.([])}
                        className="inline-flex h-6 items-center rounded-md border border-gray-200/80 bg-white px-1.5 text-micro font-medium text-gray-500 transition-colors hover:border-gray-300 hover:text-gray-700 disabled:cursor-not-allowed disabled:opacity-40 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-400 dark:hover:border-gray-600 dark:hover:text-gray-200"
                      >
                        {t('清空')}
                      </button>
                    </div>
                  )}
                </div>
                <div className="flex min-w-0 flex-wrap gap-1.5">
                  {castMembers.map(member => {
                    const label = member.label.trim() || t('未命名角色');
                    if (!member.reference) {
                      const content = (
                        <>
                          <ImageOff className="h-3 w-3 flex-none" aria-hidden="true" />
                          <span className="max-w-[8rem] truncate">{label}</span>
                        </>
                      );
                      const unboundClass = 'inline-flex h-8 max-w-full items-center gap-1 rounded-lg border border-dashed border-gray-200 bg-gray-50/70 px-1.5 text-micro font-medium text-gray-400 dark:border-gray-700 dark:bg-gray-900/40 dark:text-gray-500';
                      return onOpenBookSpec ? (
                        <button
                          key={member.id}
                          type="button"
                          {...COMIC_CONTROL_PROPS}
                          data-control-size="compact"
                          aria-label={t('{0}：尚未绑定参考图', [label])}
                          title={t('尚未绑定参考图，点击到作品规格中绑定')}
                          onClick={() => onOpenBookSpec()}
                          className={`${unboundClass} transition-colors hover:border-[var(--nai-accent)] hover:text-[var(--nai-accent)]`}
                        >
                          {content}
                        </button>
                      ) : (
                        <span key={member.id} title={t('尚未绑定参考图')} className={unboundClass}>
                          {content}
                        </span>
                      );
                    }
                    const referenceAssetId = member.reference.assetId;
                    const assembled = Boolean(
                      draft.characterReferences?.enabled
                      && draft.characterReferences.slots.some(slot => slot.assetId === referenceAssetId),
                    );
                    return (
                      <button
                        key={member.id}
                        type="button"
                        {...COMIC_CONTROL_PROPS}
                        data-control-size="compact"
                        aria-pressed={assembled}
                        aria-label={label}
                        title={assembled ? t('{0}（已装配精准参考）', [label]) : t('{0}（点击装配精准参考）', [label])}
                        onClick={() => onToggleCastReference?.(member)}
                        className={`inline-flex h-8 max-w-full items-center gap-1 rounded-lg border px-1 text-micro font-medium transition-colors ${
                          assembled
                            ? 'border-[var(--nai-accent)] bg-[color-mix(in_srgb,var(--nai-accent)_12%,transparent)] text-[var(--nai-accent)]'
                            : 'border-gray-200 bg-white text-gray-700 hover:border-[color-mix(in_srgb,var(--nai-accent)_45%,transparent)] hover:text-[var(--nai-accent)] dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300'
                        }`}
                      >
                        <CastChipThumb assetId={referenceAssetId} />
                        <span className="max-w-[8rem] truncate pr-0.5">{label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <ComicReferenceField draft={draft} notify={notify} onUpdateDraft={onUpdateDraft} />
            {preciseReferenceInfillFallback && (
              <p className="text-micro leading-snug text-gray-400 dark:text-gray-500">
                {t('精准参考启用中：整页自动图生图锁格，单格重绘将跳过参考')}
              </p>
            )}
          </div>
        </ComicInspectorSection>

        <ComicInspectorSection title={t('气泡方式')}>
          <SegmentedControl<ComicDialogueMode>
            mode="buttons"
            size="sm"
            ariaLabel={t('气泡方式')}
            value={draft.dialogueMode === 'ai-bubble' ? 'ai-bubble' : 'clean-vector'}
            onChange={onDialogueModeChange}
            className="w-full [&>button]:min-w-0 [&>button]:flex-1"
            options={[
              { value: 'clean-vector', label: t('后期加气泡') },
              { value: 'ai-bubble', label: t('AI 出气泡') },
            ]}
          />
        </ComicInspectorSection>

        <ComicInspectorSection title={t('分镜方式')}>
          <SegmentedControl<ComicAiLayoutLockMode>
            mode="buttons"
            size="sm"
            ariaLabel={t('分镜方式')}
            value={draft.aiPage?.layoutLockMode !== 'txt2img' ? 'infill' : 'txt2img'}
            onChange={next => onUpdateDraft(cur => ({
              ...cur,
              aiPage: { ...cur.aiPage, layoutLockMode: next },
            }), true)}
            className="w-full [&>button]:min-w-0 [&>button]:flex-1"
            options={[
              { value: 'infill', label: t('按框线出图') },
              { value: 'txt2img', label: t('AI 自由排版') },
            ]}
          />
        </ComicInspectorSection>

        <ComicInspectorSection
          title={t('正面词')}
          collapsible
          open={positiveOpen}
          onOpenChange={onPositiveOpenChange}
          meta={draft.globalBasePrompt.trim() || positiveWarningCount > 0 ? positiveMeta : undefined}
        >
          <ComicPromptField
            label={t('全页公共画风提示词')}
            rows={3}
            hideHeader
            hideToolbarActions
            libraryField={POSITIVE_LIBRARY_FIELD}
            warningTags={positiveWarningTags}
            value={draft.globalBasePrompt}
            onChange={val => {
              // 正在编辑时固定展开，避免首字输入或删掉告警词后按方案 A 自动收起打断输入
              onPositiveOpenChange(true);
              onUpdateDraft(cur => {
                const next = { ...cur, globalBasePrompt: val };
                if (!cur.styleChainId) return next;
                const boundChain = chains.find(item => item.id === cur.styleChainId);
                const originalPrompt = boundChain?.basePrompt ?? '';
                // 清空画风词、手动改词或绑定串已不存在时解绑，避免画风已变仍挂着旧封面
                if (val.trim() !== '' && boundChain && val === originalPrompt) return next;
                return { ...next, styleChainId: undefined };
              }, false);
            }}
            placeholder={t('输入画师串与全页统一画风')}
          />
        </ComicInspectorSection>

        <ComicInspectorSection
          title={t('负面词')}
          meta={draft.globalNegativePrompt.trim() ? negativeMeta : undefined}
          collapsible
          open={negativeOpen}
          onOpenChange={onNegativeOpenChange}
        >
          <ComicPromptField
            label={t('全页公共负面词')}
            hideHeader
            hideToolbarActions
            rows={2}
            compact
            libraryField={NEGATIVE_LIBRARY_FIELD}
            value={draft.globalNegativePrompt}
            onChange={val => onUpdateDraft(cur => ({ ...cur, globalNegativePrompt: val }), false)}
            placeholder={t('全页公共排除词')}
          />
        </ComicInspectorSection>

        <ComicInspectorSection
          title={t('高级生图参数')}
          meta={advancedMeta}
          collapsible
          open={advancedOpen}
          onOpenChange={onAdvancedOpenChange}
        >
          <div className="space-y-2.5">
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
                  value: model.id,
                  label: shortModelLabel(model.id),
                }))}
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <label className="block min-w-0">
                <span className={`mb-1 block ${COMIC_FIELD_LABEL_CLASS}`}>{t('质量预设')}</span>
                <SettingsSelect
                  containerClassName="w-full"
                  className="whitespace-nowrap"
                  aria-label={t('质量预设')}
                  value={qualityPresetValue}
                  onChange={e => onUpdateDraft(cur => ({ ...cur, qualityPresetId: e.target.value }), true)}
                >
                  {qualityOptions.map(item => (
                    <option key={item.id} value={item.id}>{item.name || item.id}</option>
                  ))}
                </SettingsSelect>
              </label>
              <label className="block min-w-0" title={isMedium ? t('Medium 固定此设置') : undefined}>
                <span className={`mb-1 block ${COMIC_FIELD_LABEL_CLASS}`}>{t('负面预设')}</span>
                <SettingsSelect
                  containerClassName="w-full"
                  className="whitespace-nowrap"
                  aria-label={t('负面预设')}
                  disabled={isMedium}
                  value={ucPresetValue}
                  onChange={e => onUpdateDraft(cur => ({ ...cur, ucPresetId: e.target.value }), true)}
                >
                  {ucOptions.map(item => (
                    <option key={item.id} value={item.id}>{item.name || item.id}</option>
                  ))}
                </SettingsSelect>
              </label>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <label className="block min-w-0">
                <span className={`mb-1 block ${COMIC_FIELD_LABEL_CLASS}`}>{t('采样器')}</span>
                <SettingsSelect
                  containerClassName="w-full"
                  className="whitespace-nowrap"
                  aria-label={t('采样器')}
                  disabled={isMedium}
                  value={isMedium ? 'k_euler_ancestral' : draft.sampler}
                  onChange={e => onUpdateDraft(cur => ({ ...cur, sampler: e.target.value }), true)}
                >
                  <option value="k_euler_ancestral">Euler a</option>
                  <option value="k_euler">Euler</option>
                  <option value="k_dpmpp_2s_ancestral">DPM++ 2S a</option>
                  <option value="k_dpmpp_2m_sde">DPM++ 2M SDE</option>
                  <option value="k_dpmpp_sde">DPM++ SDE</option>
                </SettingsSelect>
              </label>
              <label className="block min-w-0">
                <span className={`mb-1 block ${COMIC_FIELD_LABEL_CLASS}`}>{t('噪声调度')}</span>
                <SettingsSelect
                  containerClassName="w-full"
                  className="whitespace-nowrap"
                  aria-label={t('噪声调度')}
                  value={draft.noiseSchedule}
                  onChange={e => onUpdateDraft(cur => ({ ...cur, noiseSchedule: e.target.value as ComicPageDraft['noiseSchedule'] }), true)}
                >
                  <option value="karras">Karras</option>
                  <option value="exponential">Exponential</option>
                  <option value="polyexponential">Polyexp</option>
                  <option value="native">Native</option>
                </SettingsSelect>
              </label>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <label className="block min-w-0">
                <span className={`mb-1 flex min-h-6 items-center ${COMIC_FIELD_LABEL_CLASS}`}>{t('生成步数')}</span>
                <input
                  type="number"
                  aria-label={t('生成步数')}
                  min={10}
                  max={28}
                  disabled={isMedium}
                  value={isMedium ? 14 : draft.steps}
                  onChange={e => onUpdateDraft(cur => ({
                    ...cur,
                    steps: Math.max(10, Math.min(28, Math.floor(Number(e.target.value) || 10))),
                  }), false)}
                  onBlur={() => onUpdateDraft(cur => cur, true)}
                  data-appearance="control"
                  data-tone="neutral"
                  className={COMPACT_NUMBER_INPUT_CLASS}
                />
                {isMedium && <span className="mt-1 block text-micro font-normal text-gray-400">{t('Medium 固定此设置')}</span>}
              </label>

              <div className="min-w-0">
                <div className="mb-1 flex min-h-6 items-center justify-between gap-1">
                  <span className={`flex items-center ${COMIC_FIELD_LABEL_CLASS}`}>{t('种子')}</span>
                  <button
                    type="button"
                    role="switch"
                    aria-label={t('强制置空')}
                    aria-checked={forceEmptySeed}
                    disabled={!onForceEmptySeedChange}
                    onClick={() => onForceEmptySeedChange?.(!forceEmptySeed)}
                    className="flex shrink-0 items-center gap-1 rounded-md py-0.5 text-micro font-normal text-gray-500 transition-colors hover:text-[var(--nai-accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color-mix(in_srgb,var(--nai-accent)_40%,transparent)] disabled:cursor-not-allowed disabled:opacity-50 dark:text-gray-400"
                  >
                    <span>{t('强制置空')}</span>
                    <span aria-hidden="true" className={`relative h-5 w-11 flex-none rounded-full transition-colors ${forceEmptySeed ? 'bg-[var(--nai-accent)]' : 'bg-gray-300 dark:bg-gray-700'}`}>
                      <span className={`absolute inset-y-0 flex items-center text-micro font-medium ${forceEmptySeed ? 'left-1 text-white' : 'right-1 text-gray-600 dark:text-gray-300'}`}>{forceEmptySeed ? 'ON' : 'OFF'}</span>
                      <span className={`absolute left-0.5 top-0.5 h-4 w-4 rounded-full bg-white shadow-sm transition-transform duration-200 ${forceEmptySeed ? 'translate-x-6' : 'translate-x-0'}`} />
                    </span>
                  </button>
                </div>
                <input
                  type="number"
                  min={0}
                  max={4294967295}
                  aria-label={t('种子')}
                  disabled={forceEmptySeed}
                  value={forceEmptySeed ? '' : (draft.seed ?? '')}
                  onChange={e => {
                    const raw = e.target.value.trim();
                    onUpdateDraft(cur => ({
                      ...cur,
                      seed: raw === '' ? undefined : Math.max(0, Math.min(4294967295, Math.floor(Number(raw) || 0))),
                    }), false);
                  }}
                  onBlur={() => onUpdateDraft(cur => cur, true)}
                  placeholder={forceEmptySeed ? t('已强制置空 (随机)') : t('留空随机')}
                  data-appearance="control"
                  data-tone="neutral"
                  className={COMPACT_NUMBER_INPUT_CLASS}
                />
              </div>
            </div>

            <div className="space-y-2 border-t border-gray-200/70 pt-2.5 dark:border-gray-800/70">
              <div className="flex items-center justify-between gap-2">
                <h4 className="flex-none text-xs font-semibold text-gray-600 dark:text-gray-300">{t('引导控制')}</h4>
                <button
                  type="button"
                  role="switch"
                  aria-checked={draft.variety === true}
                  aria-label={t('Variety+（多样性）')}
                  onClick={() => onUpdateDraft(cur => ({ ...cur, variety: !cur.variety }), true)}
                  title={t('Variety+（多样性）')}
                  className="appearance-group flex min-h-9 min-w-0 flex-1 items-center justify-between gap-2 rounded-lg border border-gray-200 bg-white px-3 py-2 text-left transition hover:border-[color-mix(in_srgb,var(--nai-accent)_40%,transparent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color-mix(in_srgb,var(--nai-accent)_40%,transparent)] dark:border-gray-700 dark:bg-gray-900 max-w-[18rem]"
                >
                  <span className="truncate text-xs font-medium text-gray-700 dark:text-gray-200">{t('Variety+（多样性）')}</span>
                  <span aria-hidden="true" className={`relative h-5 w-9 flex-none rounded-full transition-colors ${draft.variety ? 'bg-[var(--nai-accent)]' : 'bg-gray-300 dark:bg-gray-700'}`}>
                    <span className={`absolute left-0.5 top-0.5 h-4 w-4 rounded-full bg-white shadow-sm transition-transform ${draft.variety ? 'translate-x-4' : ''}`} />
                  </span>
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="min-w-0">
                  <div className="mb-1 flex items-center justify-between gap-1">
                    <label className="block text-xs font-medium text-gray-500 dark:text-gray-400" htmlFor="comic-cfg-scale-number">CFG Scale</label>
                    <input
                      id="comic-cfg-scale-number"
                      type="number"
                      min={1}
                      max={12}
                      step={0.5}
                      aria-label={t('CFG Scale 数值')}
                      value={draft.scale}
                      onChange={e => onUpdateDraft(cur => ({ ...cur, scale: Math.max(1, Math.min(12, Number(e.target.value) || 1)) }), false)}
                      onBlur={() => onUpdateDraft(cur => cur, true)}
                      data-appearance="control"
                      data-tone="neutral"
                      className={CFG_NUMBER_INPUT_CLASS}
                    />
                  </div>
                  <input
                    type="range"
                    aria-label="CFG Scale"
                    min={1}
                    max={12}
                    step={0.5}
                    value={draft.scale}
                    onChange={e => onUpdateDraft(cur => ({ ...cur, scale: Number(e.target.value) }), false)}
                    className="w-full cursor-pointer accent-[var(--nai-accent)] disabled:cursor-not-allowed disabled:opacity-50"
                  />
                </div>
                <div className="min-w-0" title={isMedium ? t('Medium 不支持 CFG Rescale') : undefined}>
                  <div className="mb-1 flex items-center justify-between gap-1">
                    <label className="block text-xs font-medium text-gray-500 dark:text-gray-400" htmlFor="comic-cfg-rescale-number">CFG Rescale</label>
                    <input
                      id="comic-cfg-rescale-number"
                      type="number"
                      min={0}
                      max={1}
                      step={0.05}
                      aria-label={t('CFG Rescale 数值')}
                      disabled={isMedium}
                      value={isMedium ? 0 : draft.cfgRescale}
                      onChange={e => onUpdateDraft(cur => ({ ...cur, cfgRescale: Math.max(0, Math.min(1, Number(e.target.value) || 0)) }), false)}
                      onBlur={() => onUpdateDraft(cur => cur, true)}
                      data-appearance="control"
                      data-tone="neutral"
                      className={CFG_NUMBER_INPUT_CLASS}
                    />
                  </div>
                  <input
                    type="range"
                    aria-label="CFG Rescale"
                    min={0}
                    max={1}
                    step={0.05}
                    disabled={isMedium}
                    value={isMedium ? 0 : draft.cfgRescale}
                    onChange={e => onUpdateDraft(cur => ({ ...cur, cfgRescale: Number(e.target.value) }), false)}
                    className="w-full cursor-pointer accent-[var(--nai-accent)] disabled:cursor-not-allowed disabled:opacity-40"
                  />
                </div>
              </div>
            </div>
          </div>
        </ComicInspectorSection>
      </div>
    </>
  );
};
