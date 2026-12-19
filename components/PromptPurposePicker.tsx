import React from 'react';
import { PROMPT_PURPOSES, type PromptPurposeId } from '../services/promptPurposes.mjs';
import { t, useLanguage } from '../services/i18n';

export function PromptPurposePicker({ value, onChange, disabled = false, label = '用途 Tag', hideLabel = false }: {
  value: readonly PromptPurposeId[];
  onChange: (value: PromptPurposeId[]) => void;
  disabled?: boolean;
  label?: string;
  /** 保留参数兼容旧调用：用途仅有 7 项，统一平铺不再折叠或分组。 */
  flat?: boolean;
  /** 外层折叠标题已展示标签时可隐藏重复 legend。 */
  hideLabel?: boolean;
}) {
  useLanguage();
  return <fieldset disabled={disabled} className="min-w-0">
    {!hideLabel && <legend className="mb-2 text-xs font-semibold text-gray-500 dark:text-gray-400">{t(label)}</legend>}
    <div className="flex flex-wrap gap-1.5">
      {PROMPT_PURPOSES.map(item => {
        const active = value.includes(item.id);
        return (
          <button
            key={item.id}
            type="button"
            aria-pressed={active}
            title={t(item.description)}
            disabled={disabled}
            onClick={() => onChange(active ? value.filter(entry => entry !== item.id) : [...value, item.id])}
            className={`mobile-touch rounded-lg border px-2.5 py-1.5 text-xs transition-colors disabled:opacity-50 ${active
              ? 'border-indigo-400 bg-indigo-50 font-medium text-indigo-700 dark:border-indigo-500/70 dark:bg-indigo-950/60 dark:text-indigo-200'
              : 'appearance-group border-gray-200 text-gray-600 hover:border-gray-300 dark:border-gray-700 dark:text-gray-300 dark:hover:border-gray-600'}`}
          >
            {t(item.label)}
          </button>
        );
      })}
    </div>
  </fieldset>;
}
