import React from 'react';
import { ChevronDown, KeyRound } from 'lucide-react';
import { t, useLanguage } from '../services/i18n';

export interface GenerationKeyOption {
  id: string;
  name: string;
  busy?: boolean;
  perUse?: boolean;
  remainingPercent?: number | null;
}

export interface GenerationKeySelectProps {
  /** 本页手动指定生成密钥（仅多 Key 时展示）。 */
  keyOptions?: GenerationKeyOption[];
  selectedKeyId?: string;
  onSelectKeyId?: (id: string) => void;
  autoKeyLabel?: string;
  keySelectorDisabled?: boolean;
}

export function GenerationKeySelect({ keyOptions, selectedKeyId, onSelectKeyId, autoKeyLabel, keySelectorDisabled }: GenerationKeySelectProps) {
  useLanguage();
  const keySelectId = React.useId();
  if (!keyOptions || keyOptions.length < 2 || !onSelectKeyId) return null;
  const selectedKeyOption = keyOptions.find(item => item.id === selectedKeyId);
  return <div className="flex min-h-10 items-center justify-center gap-2 rounded-lg px-2 py-1 text-sm text-gray-700 dark:text-gray-200">
    <KeyRound aria-hidden="true" className="h-4 w-4 flex-none text-gray-400 dark:text-gray-500" />
    <label htmlFor={keySelectId} className="min-w-0 shrink truncate">{t("使用密钥")}</label>
    <div className="relative min-w-0 w-40 shrink">
      <select
        id={keySelectId}
        aria-label={t("使用密钥")}
        title={selectedKeyOption ? selectedKeyOption.name : (autoKeyLabel || t("默认密钥"))}
        value={selectedKeyOption ? selectedKeyOption.id : ''}
        disabled={keySelectorDisabled}
        onChange={event => onSelectKeyId?.(event.target.value)}
        className="mobile-touch h-8 w-full appearance-none truncate rounded-lg border border-gray-200 bg-gray-50 pl-2.5 pr-8 text-sm font-semibold outline-none focus-visible:border-indigo-500 disabled:opacity-50 dark:border-gray-700 dark:bg-gray-950"
      >
        <option value="">{autoKeyLabel || t("默认密钥")}</option>
        {keyOptions.map(item => {
          const suffix = item.busy
            ? ` · ${t("生成中")}`
            : item.perUse
              ? ` · ${t("按次")}`
              : item.remainingPercent !== null && item.remainingPercent !== undefined
                ? ` · ${Math.round(item.remainingPercent)}%`
                : '';
          return <option key={item.id} value={item.id}>{item.name}{suffix}</option>;
        })}
      </select>
      <ChevronDown aria-hidden="true" className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-gray-500 dark:text-gray-400" />
    </div>
  </div>;
}
