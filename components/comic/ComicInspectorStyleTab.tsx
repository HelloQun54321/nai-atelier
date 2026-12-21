import React, { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Lock } from 'lucide-react';
import { ToolbarButton } from '../DesignSystem';
import {
  SETTINGS_INPUT_CLASS,
  SettingsSelect,
} from '../SettingsUI';
import { StyleChainPickerField } from '../StyleChainPickerDialog';
import type { PromptChain } from '../../types';
import { t } from '../../services/i18n';
import {
  buildStyleWarningTagMap,
  detectStyleCharacterTags,
  inspectStyleCharacterTags,
  type StyleCharacterHit,
} from '../../services/comic/comicStyleGuard';
import type { ComicPageDraft } from '../../services/comic/comicTypes';
import { getNaiRuntimeModelCapability, useNaiRuntime } from '../../services/naiRuntime';
import { ComicReferenceField } from './ComicReferenceField';
import {
  COMIC_FIELD_LABEL_CLASS,
  ComicInspectorSection,
  ComicPromptField,
  type ComicInspectorTab,
  NEGATIVE_LIBRARY_FIELD,
  POSITIVE_LIBRARY_FIELD,
} from './ComicInspectorShared';

interface ComicInspectorStyleTabProps {
  draft: ComicPageDraft;
  chains: PromptChain[];
  lastGeneratedSeed?: number;
  forceEmptySeed?: boolean;
  onForceEmptySeedChange?: (enabled: boolean) => void;
  notify?: (message: string, type?: 'success' | 'error') => void;
  onApplyStyleChain: (chain: PromptChain) => void;
  onUpdateDraft: (updater: (current: ComicPageDraft) => ComicPageDraft, commit?: boolean) => void;
  onSelectTab: (tab: ComicInspectorTab) => void;
}

/** 漫画工作台步骤 1：全页画风设定（风格串与公共正/负面提示词）。 */
export const ComicInspectorStyleTab: React.FC<ComicInspectorStyleTabProps> = ({
  draft,
  chains,
  lastGeneratedSeed,
  forceEmptySeed = false,
  onForceEmptySeedChange,
  notify,
  onApplyStyleChain,
  onUpdateDraft,
  onSelectTab,
}) => {
  const syncStyleHits = useMemo(() => detectStyleCharacterTags(draft.globalBasePrompt), [draft.globalBasePrompt]);
  const [dictStyleHits, setDictStyleHits] = useState<{ prompt: string; hits: StyleCharacterHit[] } | null>(null);

  useEffect(() => {
    const prompt = draft.globalBasePrompt;
    if (!prompt.trim()) {
      setDictStyleHits(null);
      return;
    }
    let cancelled = false;
    void inspectStyleCharacterTags(prompt).then(hits => {
      if (!cancelled) setDictStyleHits({ prompt, hits });
    });
    return () => { cancelled = true; };
  }, [draft.globalBasePrompt]);

  const styleCharacterHits = dictStyleHits?.prompt === draft.globalBasePrompt ? dictStyleHits.hits : syncStyleHits;
  const styleWarningMap = useMemo(() => buildStyleWarningTagMap(styleCharacterHits), [styleCharacterHits]);

  const boundStyleChain = useMemo(
    () => draft.styleChainId ? chains.find(item => item.id === draft.styleChainId) : undefined,
    [chains, draft.styleChainId],
  );
  const isMedium = draft.v5Model === 'nai-diffusion-5-full-medium';
  const runtime = useNaiRuntime();
  const modelCapability = getNaiRuntimeModelCapability(runtime, draft.v5Model);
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

  return (
    <>
      <div className="min-h-0 flex-1 overflow-y-auto text-xs">
        <ComicInspectorSection title={t('风格')}>
          <StyleChainPickerField
            selectedChain={boundStyleChain}
            chains={chains}
            placeholder="从风格串选择画风…"
            title="选择风格串"
            zIndex={1380}
            onSelect={onApplyStyleChain}
            onClear={() => onUpdateDraft(cur => ({ ...cur, styleChainId: undefined }), true)}
          />

          <ComicReferenceField draft={draft} notify={notify} onUpdateDraft={onUpdateDraft} />

          <div className="flex items-center gap-2">
            <span className={COMIC_FIELD_LABEL_CLASS}>{t('正面词')}</span>
            {draft.globalBasePrompt.trim() ? (
              <span aria-hidden="true" data-prompt-presence="positive" className="inline-block h-1.5 w-1.5 rounded-full bg-indigo-500" />
            ) : undefined}
          </div>

          <ComicPromptField
            label={t('全页公共画风提示词')}
            rows={3}
            hideHeader
            hideToolbarActions
            libraryField={POSITIVE_LIBRARY_FIELD}
            warningTags={styleWarningMap}
            value={draft.globalBasePrompt}
            onChange={val => onUpdateDraft(cur => ({ ...cur, globalBasePrompt: val }), false)}
            placeholder={t('输入画师串与全页统一画风')}
          />
        </ComicInspectorSection>

        <ComicInspectorSection
          title={t('负面词')}
          meta={draft.globalNegativePrompt.trim()
            ? <span aria-hidden="true" data-prompt-presence="negative" className="inline-block h-1.5 w-1.5 rounded-full bg-indigo-500" />
            : undefined}
          collapsible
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
          meta={`${isMedium ? 14 : draft.steps}${t('步')} · CFG ${draft.scale.toFixed(1)}${!forceEmptySeed && draft.seed !== undefined ? ` · #${draft.seed}` : ''}`}
          collapsible
          defaultCollapsed
        >
          <div className="space-y-2.5">
            <div className="grid grid-cols-2 gap-2">
              <label className="block min-w-0">
                <span className={`mb-1 block ${COMIC_FIELD_LABEL_CLASS}`}>{t('质量预设')}</span>
                <SettingsSelect
                  containerClassName="w-full"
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
              <label className="block min-w-0">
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

            <div className="grid grid-cols-2 items-end gap-2">
              <label className="block min-w-0">
                <span className={`mb-1 block ${COMIC_FIELD_LABEL_CLASS}`}>
                  {t('生成步数')}
                  {isMedium && <span className="ml-1.5 font-normal text-gray-400">{t('Medium 固定此设置')}</span>}
                </span>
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
                  className={`${SETTINGS_INPUT_CLASS} w-full min-w-0 font-mono`}
                />
              </label>
              <button
                type="button"
                role="switch"
                aria-checked={draft.variety === true}
                aria-label={t('Variety+（多样性）')}
                onClick={() => onUpdateDraft(cur => ({ ...cur, variety: !cur.variety }), true)}
                title={t('Variety+（多样性）')}
                className="mobile-touch flex h-9 w-full min-w-0 cursor-pointer items-center justify-between gap-1.5 rounded-xl border border-gray-200 bg-white px-2 text-left text-micro font-medium text-gray-900 outline-none transition focus:border-indigo-500 focus-visible:border-indigo-500 dark:border-gray-700 dark:bg-gray-900/90 dark:text-gray-100"
              >
                <span className="min-w-0 truncate">{t('Variety+（多样性）')}</span>
                <span aria-hidden="true" className={`relative h-5 w-9 flex-none rounded-full transition-colors ${draft.variety ? 'bg-indigo-500' : 'bg-gray-300 dark:bg-gray-700'}`}>
                  <span className={`absolute left-0.5 top-0.5 h-4 w-4 rounded-full bg-white shadow-sm transition-transform ${draft.variety ? 'translate-x-4' : ''}`} />
                </span>
              </button>
            </div>

            <div className="space-y-2">
              <div className="grid grid-cols-2 items-start gap-2">
                <h4 className="flex h-4 items-center text-meta font-semibold text-gray-600 dark:text-gray-300">{t('引导控制')}</h4>
                <div className="min-w-0">
                  <div className="mb-1 flex h-4 items-center justify-between gap-1">
                    <span className={`flex h-4 items-center ${COMIC_FIELD_LABEL_CLASS}`}>{t('种子')}</span>
                    <button
                      type="button"
                      role="switch"
                      aria-label={t('强制置空')}
                      aria-checked={forceEmptySeed}
                      disabled={!onForceEmptySeedChange}
                      onClick={() => onForceEmptySeedChange?.(!forceEmptySeed)}
                      className="flex shrink-0 items-center gap-1 rounded-md py-0.5 text-micro font-normal text-gray-500 transition-colors hover:text-indigo-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/40 disabled:cursor-not-allowed disabled:opacity-50 dark:text-gray-400 dark:hover:text-indigo-400"
                    >
                      <span>{t('强制置空')}</span>
                      <span aria-hidden="true" className={`relative h-5 w-11 flex-none rounded-full transition-colors ${forceEmptySeed ? 'bg-indigo-500' : 'bg-gray-300 dark:bg-gray-700'}`}>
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
                    className={`${SETTINGS_INPUT_CLASS} w-full min-w-0 font-mono`}
                  />
                </div>
              </div>

              {lastGeneratedSeed !== undefined && (
                <button
                  type="button"
                  data-appearance="control"
                  data-tone="neutral"
                  data-active="true"
                  disabled={forceEmptySeed}
                  onClick={() => onUpdateDraft(cur => ({ ...cur, seed: lastGeneratedSeed }), true)}
                  className="inline-flex w-full items-center justify-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-1.5 py-1 text-micro font-semibold text-indigo-700 hover:bg-indigo-100 disabled:cursor-not-allowed disabled:opacity-50 dark:border-indigo-800 dark:bg-indigo-950/40 dark:text-indigo-300"
                >
                  <Lock className="h-3 w-3" />
                  <span>{t('锁上次 Seed')} ({lastGeneratedSeed})</span>
                </button>
              )}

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
                      className="w-14 rounded border border-gray-200 bg-gray-50 px-1.5 py-0.5 text-right font-mono text-xs font-semibold text-indigo-600 outline-none transition focus:border-indigo-500 focus:bg-white dark:border-gray-700 dark:bg-gray-800 dark:text-indigo-400 dark:focus:border-indigo-400 dark:focus:bg-gray-900"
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
                    className="w-full cursor-pointer accent-indigo-600 disabled:cursor-not-allowed disabled:opacity-50"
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
                      className="w-14 rounded border border-gray-200 bg-gray-50 px-1.5 py-0.5 text-right font-mono text-xs font-semibold text-indigo-600 outline-none transition focus:border-indigo-500 focus:bg-white disabled:cursor-not-allowed disabled:opacity-50 dark:border-gray-700 dark:bg-gray-800 dark:text-indigo-400 dark:focus:border-indigo-400 dark:focus:bg-gray-900"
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
                    className="w-full cursor-pointer accent-indigo-600 disabled:cursor-not-allowed disabled:opacity-40"
                  />
                </div>
              </div>
            </div>
          </div>
        </ComicInspectorSection>
      </div>

      <div className="flex-none border-t border-gray-200/70 bg-white px-4 py-3 dark:border-gray-800/70 dark:bg-gray-900">
        <ToolbarButton
          tone="primary"
          onClick={() => onSelectTab('panel')}
          className="h-11 w-full"
        >
          <span>{t('下一步：分镜')}</span>
          <ArrowRight aria-hidden="true" />
        </ToolbarButton>
      </div>
    </>
  );
};
