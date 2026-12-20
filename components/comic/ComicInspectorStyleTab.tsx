import React, { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Dices, Lock } from 'lucide-react';
import { ToolbarButton } from '../DesignSystem';
import { LabModuleSection } from '../LabModuleSection';
import { SETTINGS_BTN_NEUTRAL, SETTINGS_INPUT_CLASS, SettingsSelect } from '../SettingsUI';
import { StyleChainPickerField } from '../StyleChainPickerDialog';
import type { PromptChain } from '../../types';
import { t } from '../../services/i18n';
import { COMIC_V5_MODELS } from '../../services/comic/comicPromptBuilder';
import {
  buildStyleWarningTagMap,
  detectStyleCharacterTags,
  inspectStyleCharacterTags,
  type StyleCharacterHit,
} from '../../services/comic/comicStyleGuard';
import type {
  ComicColorMode,
  ComicDialogueMode,
  ComicPageDraft,
  ComicV5ModelId,
} from '../../services/comic/comicTypes';
import type { PromptTidyOptions } from '../PromptTidyActions';
import {
  ComicPromptField,
  type ComicInspectorTab,
  NEGATIVE_LIBRARY_FIELD,
  POSITIVE_LIBRARY_FIELD,
  shortModelLabel,
} from './ComicInspectorShared';

interface ComicInspectorStyleTabProps {
  draft: ComicPageDraft;
  chains: PromptChain[];
  lastGeneratedSeed?: number;
  promptTidyOption?: PromptTidyOptions;
  copyPrompt: (value: string, label: string) => void;
  onApplyStyleChain: (chain: PromptChain) => void;
  onUpdateDraft: (updater: (current: ComicPageDraft) => ComicPageDraft, commit?: boolean) => void;
  onSelectTab: (tab: ComicInspectorTab) => void;
}

/** 漫画工作台步骤 1：画风设定、模型档位、色彩模式与低频生图参数。 */
export const ComicInspectorStyleTab: React.FC<ComicInspectorStyleTabProps> = ({
  draft,
  chains,
  lastGeneratedSeed,
  promptTidyOption,
  copyPrompt,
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

  return (
    <>
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto bg-[var(--nai-canvas,#eef1f7)] p-3 pb-6 text-xs dark:bg-[var(--nai-canvas,#0d0f14)]">
        {/* 卡片 1：载入风格串（统一弹窗选择器，带缩略图与完整筛选）+ 全页公共正画风词 + 折叠负面词 */}
        <div className="appearance-group space-y-3 rounded-xl border border-gray-200/90 bg-white p-3 dark:border-gray-800 dark:bg-gray-900">
          <div className="space-y-1.5">
            <span className="block font-semibold text-gray-700 dark:text-gray-200">{t('载入风格串画风')}</span>
            <StyleChainPickerField
              selectedChain={boundStyleChain}
              chains={chains}
              placeholder="从风格串选择画风…"
              title="选择风格串"
              zIndex={1380}
              onSelect={onApplyStyleChain}
              onClear={() => onUpdateDraft(cur => ({ ...cur, styleChainId: undefined }), true)}
            />
          </div>

          <ComicPromptField
            label={t('全页公共画风提示词')}
            rows={3}
            libraryField={POSITIVE_LIBRARY_FIELD}
            promptTidy={promptTidyOption}
            warningTags={styleWarningMap}
            value={draft.globalBasePrompt}
            onChange={val => onUpdateDraft(cur => ({ ...cur, globalBasePrompt: val }), false)}
            onCopy={copyPrompt}
            placeholder={t('输入画师串与全页统一画风，每格生图自动带上')}
          />

          <LabModuleSection
            moduleId="negative"
            label={t('全页公共负面词（选填）')}
            defaultCollapsed
            className="shadow-none"
          >
            <ComicPromptField
              label={t('全页公共负面词')}
              rows={2}
              compact
              libraryField={NEGATIVE_LIBRARY_FIELD}
              value={draft.globalNegativePrompt}
              onChange={val => onUpdateDraft(cur => ({ ...cur, globalNegativePrompt: val }), false)}
              onCopy={copyPrompt}
              placeholder={t('全页公共排除词（自动过滤压制网点的冲突词）')}
            />
          </LabModuleSection>
        </div>

        {/* 卡片 2：模型档位 / 色彩模式 */}
        <div className="appearance-group space-y-2.5 rounded-xl border border-gray-200/90 bg-white p-3 dark:border-gray-800 dark:bg-gray-900">
          <div>
            <span className="mb-1.5 block text-meta font-semibold text-gray-600 dark:text-gray-300">{t('V5 模型档位')}</span>
            <div className="grid grid-cols-3 gap-1">
              {COMIC_V5_MODELS.map(model => {
                const active = draft.v5Model === model.id;
                return (
                  <button
                    key={model.id}
                    type="button"
                    data-appearance="control"
                    data-tone="neutral"
                    data-active={active || undefined}
                    aria-pressed={active}
                    onClick={() => onUpdateDraft(cur => ({
                      ...cur,
                      v5Model: model.id as ComicV5ModelId,
                      steps: model.id === 'nai-diffusion-5-full-medium' ? 14 : 23,
                    }), true)}
                    className={`rounded-xl border px-1.5 py-1.5 text-center text-meta font-semibold transition ${active ? 'border-indigo-200 bg-indigo-50 text-indigo-700 dark:border-indigo-800 dark:bg-indigo-950/40 dark:text-indigo-300' : 'border-gray-200 bg-white text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200 dark:hover:bg-gray-700'}`}
                  >
                    {shortModelLabel(model.id)}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <span className="mb-1.5 block text-meta font-semibold text-gray-600 dark:text-gray-300">{t('色彩模式')}</span>
            <div className="grid grid-cols-2 gap-1.5">
              {([
                { id: 'color', label: '全彩漫画' },
                { id: 'monochrome', label: '黑白网点漫' },
              ] as Array<{ id: ComicColorMode; label: string }>).map(item => (
                <button
                  key={item.id}
                  type="button"
                  data-appearance="control"
                  data-tone="neutral"
                  data-active={draft.colorMode === item.id || undefined}
                  aria-pressed={draft.colorMode === item.id}
                  onClick={() => onUpdateDraft(cur => ({ ...cur, colorMode: item.id }), true)}
                  className={`flex items-center justify-center gap-1.5 rounded-xl border px-2 py-1.5 font-semibold transition ${draft.colorMode === item.id ? 'border-indigo-200 bg-indigo-50 text-indigo-700 dark:border-indigo-800 dark:bg-indigo-950/40 dark:text-indigo-300' : 'border-gray-200 bg-white text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200 dark:hover:bg-gray-700'}`}
                >
                  {item.id === 'color' ? (
                    <span aria-hidden="true" className="h-3 w-3 flex-none rounded-full bg-gradient-to-tr from-rose-400 via-amber-300 to-sky-400 ring-1 ring-black/10" />
                  ) : (
                    <span aria-hidden="true" className="h-3 w-3 flex-none rounded-full bg-gradient-to-r from-gray-900 from-50% to-white to-50% ring-1 ring-gray-400" />
                  )}
                  <span>{t(item.label)}</span>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* 卡片 3：低频生图参数微调与对白策略（默认折叠） */}
        <LabModuleSection
          moduleId="params"
          label={t('生图参数微调')}
          defaultCollapsed
          className="shadow-none"
        >
          <div className="space-y-3">
            <label className="block">
              <span className="mb-1 block text-meta font-semibold text-gray-500 dark:text-gray-400">{t('对白与气泡策略')}</span>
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

            <div>
              <div className="mb-1 flex items-center justify-between gap-2">
                <span className="text-meta font-semibold text-gray-500 dark:text-gray-400">{t('随机种子 (Seed)')}</span>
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
                  placeholder={t('留空每次随机')}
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

            {(() => {
              const isMedium = draft.v5Model === 'nai-diffusion-5-full-medium';
              return (
                <>
                  <label className="block">
                    <span className="mb-1 flex items-center justify-between text-meta text-gray-600 dark:text-gray-300">
                      <span>{t('步数 (Steps)')}</span>
                      <span className="font-mono">{isMedium ? '14' : draft.steps}</span>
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
                      <span className="font-mono">{draft.scale.toFixed(1)}</span>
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
                      <span className="mb-1 block text-meta text-gray-500 dark:text-gray-400">{t('采样器')}</span>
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
                      <span className="mb-1 block text-meta text-gray-500 dark:text-gray-400">{t('噪声调度')}</span>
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
                      <span>{t('提示词引导重缩放 (CFG Rescale)')}</span>
                      <span className="font-mono">{(isMedium ? 0 : draft.cfgRescale).toFixed(2)}</span>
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
                </>
              );
            })()}
          </div>
        </LabModuleSection>
      </div>

      <div className="appearance-surface flex-none border-t border-gray-200/80 p-3 dark:border-gray-800/80">
        <ToolbarButton
          tone="primary"
          onClick={() => onSelectTab('panel')}
          className="w-full"
        >
          <span>{t('下一步：分镜生图')}</span>
          <ArrowRight aria-hidden="true" />
        </ToolbarButton>
      </div>
    </>
  );
};
