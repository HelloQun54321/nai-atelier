import React from 'react';
import type { useAnlasBudget } from '../services/anlasBudget';
import type { useNovelaiUsage } from '../services/naiUsage';
import type { NaiRuntimeConfig } from '../services/naiRuntime';
import { GenerationCountControl, type GenerationCountControlProps } from './GenerationCountControl';
import { MobileGenerationResources } from './MobileGenerationResources';
import { MobileAssistantContext } from './MobileUI';
import { PreviewFilmstrip, type PreviewFilmstripItem } from './PreviewFilmstrip';
import { useAlertDialogEffect } from './ConfirmDialog';

export interface MobileLabDockProps {
  apiKey: string;
  perUseChannel?: boolean;
  budget: Pick<ReturnType<typeof useAnlasBudget>, 'remaining' | 'loading'>;
  subscription: ReturnType<typeof useNovelaiUsage>;
  runtime: NaiRuntimeConfig | null;
  keyboardOffset?: number;
  historyItems?: PreviewFilmstripItem[];
  activeHistoryId?: string | null;
  onOpenHistory: (index: number) => void;
  errorMsg?: string | null;
  generation: GenerationCountControlProps;
}

/** 手机实验室的历史条与生成栏。左右等宽，切换计费渠道不移动主按钮。 */
export const MobileLabDock: React.FC<MobileLabDockProps> = ({
  apiKey, perUseChannel, budget, subscription, runtime, keyboardOffset = 0,
  historyItems, activeHistoryId, onOpenHistory, errorMsg, generation,
}) => {
  useAlertDialogEffect(errorMsg || '', { title: '生成失败' });
  const assistant = React.useContext(MobileAssistantContext);

  return (
    <div
      className="mobile-lab-dock mobile-generation-actions appearance-panel fixed inset-x-0 z-[900] flex min-w-0 flex-none flex-col border-t border-gray-200 bg-white/95 dark:border-gray-800 dark:bg-gray-950/95 md:relative lg:hidden"
      style={keyboardOffset > 0
        ? { ['--mobile-generation-bottom' as string]: `calc(${keyboardOffset}px + env(safe-area-inset-bottom))` }
        : undefined}
    >
      {keyboardOffset === 0 && historyItems && (
        <PreviewFilmstrip items={historyItems} activeId={activeHistoryId} onSelect={onOpenHistory} showSingle />
      )}

      <div className="mobile-lab-actions grid h-[3.25rem] grid-cols-[min(5.5rem,26vw)_minmax(0,1fr)_min(5.5rem,26vw)] items-center gap-2 px-2">
        <MobileGenerationResources
          variant="dock"
          apiKey={apiKey}
          perUseChannel={perUseChannel}
          budget={budget}
          subscription={subscription}
          runtime={runtime}
        />
        <GenerationCountControl {...generation} layout="dock" />
        {assistant}
      </div>
    </div>
  );
};
