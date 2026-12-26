import React from 'react';
import { ChevronLeft, Eye, EyeOff, Trash2 } from 'lucide-react';
import { t } from '../../services/i18n';
import type { ComicBreakoutLayer, ComicBreakoutRimMode, ComicPageDraft, ComicPanel, ComicSelection } from '../../services/comic/comicTypes';
import { positionBreakoutOnPanel } from '../../services/comic/comicBreakout';
import { SegmentedControl, ToolbarSelect } from '../DesignSystem';
import { COMIC_FIELD_LABEL_CLASS, ComicMiniIconButton } from './ComicInspectorShared';
import { ComicSideButtons } from './ComicPanelActions';

export interface ComicBreakoutActions {
  deleteEvents?: (id: string) => React.DOMAttributes<HTMLButtonElement>;
  hiddenIds?: ReadonlySet<string>;
  onToggleHidden?: (id: string) => void;
  onCreateFromAnchor?: (panelId: string, anchor: ComicPanel['anchors'][number]) => void;
  onChangeBreakout: (layer: ComicBreakoutLayer) => void;
  onDeleteBreakout: (id: string) => void;
  onRegenerateBreakout: (layer: ComicBreakoutLayer) => void;
}

const Thumbnail: React.FC<{ layer: ComicBreakoutLayer }> = ({ layer }) => (
  <img
    src={layer.imageUrl}
    data-safe-mode-image="true"
    alt=""
    loading="lazy"
    className="h-10 w-10 flex-none rounded-lg border border-gray-200/70 bg-gray-100 object-contain dark:border-gray-700 dark:bg-gray-800"
  />
);

/** 失去所属画格的前景独立保留。重新分配只改位置与画格，保留原图和用户调整。 */
export const ComicBreakoutList: React.FC<{
  draft: ComicPageDraft;
  panel?: ComicPanel;
  actions: ComicBreakoutActions;
  onSelect: (selection: ComicSelection) => void;
}> = ({ draft, panel, actions, onSelect }) => {
  const layers = draft.aiPage.breakoutLayers;
  if (!layers?.length) return null;
  const assigned = layers.filter(layer => layer.homePanelId === panel?.id);
  const pending = layers.filter(layer => !draft.panels.some(item => item.id === layer.homePanelId));
  if (!assigned.length && !pending.length) return null;
  return (
    <div className="space-y-2 border-b border-gray-200/60 px-3 py-2 dark:border-gray-800/60">
      {pending.length > 0 && (
        <div className="space-y-1.5">
          <div className={COMIC_FIELD_LABEL_CLASS}>{t('待分配')}</div>
          {pending.map(layer => (
            <div key={layer.id} className="flex items-center gap-2">
              <Thumbnail layer={layer} />
              <span className="min-w-0 flex-1 truncate" title={layer.prompt}>{layer.prompt}</span>
              {draft.panels.length > 0 && (
                <ToolbarSelect
                  label={t('分配到画格')}
                  value=""
                  containerClassName="max-w-[46%]"
                  className="w-full min-w-0 truncate"
                  onChange={event => {
                    const target = draft.panels.find(item => item.id === event.currentTarget.value);
                    if (!target) return;
                    actions.onChangeBreakout({
                      ...layer, homePanelId: target.id, excludeAnchorIdsOnRedraw: undefined, ...positionBreakoutOnPanel(draft, target),
                    });
                    onSelect({ kind: 'breakout', id: layer.id });
                  }}
                >
                  <option value="" disabled>{t('分配到画格')}</option>
                  {draft.panels.map((item, i) => (
                    <option key={item.id} value={item.id}>{t('第 {0} 格', [i + 1])}</option>
                  ))}
                </ToolbarSelect>
              )}
              <ComicMiniIconButton label={t('删除破格前景')} danger {...actions.deleteEvents?.(layer.id)} onClick={() => actions.onDeleteBreakout(layer.id)}>
                <Trash2 />
              </ComicMiniIconButton>
            </div>
          ))}
        </div>
      )}
      {assigned.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {assigned.map((layer, index) => (
            <button
              key={layer.id}
              type="button"
              aria-label={t('编辑破格前景 {0}', [index + 1])}
              title={layer.prompt}
              onClick={() => onSelect({ kind: 'breakout', id: layer.id })}
              className="relative rounded-lg hover:ring-2 hover:ring-[var(--nai-accent)] focus-visible:ring-2 focus-visible:ring-[var(--nai-accent)]"
            >
              <Thumbnail layer={layer} />
              {actions.hiddenIds?.has(layer.id) && <EyeOff className="absolute inset-0 m-auto rounded bg-black/70 text-white" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

export const ComicBreakoutControls: React.FC<{
  panelNumber: number;
  layer: ComicBreakoutLayer;
  actions: ComicBreakoutActions;
  onBack: () => void;
}> = ({ panelNumber, layer, actions, onBack }) => {
  const sides = layer.allowBreakoutSides ?? { top: true };
  return (
    <div className="comic-scroll-area min-h-0 flex-1 space-y-4 overflow-y-auto px-3 py-3 text-xs">
      <div className="flex items-center gap-2">
        <ComicMiniIconButton label={t('返回画格')} onClick={onBack}>
          <ChevronLeft />
        </ComicMiniIconButton>
        <Thumbnail layer={layer} />
        <div className="min-w-0 flex-1">
          <h3 className="flex flex-wrap items-center gap-x-1.5 font-semibold text-gray-900 dark:text-gray-100">
            <span className="text-[var(--nai-accent)]">{t('第 {0} 格', [panelNumber])}</span>
            {t('破格前景')}
          </h3>
          <div className="mt-0.5 truncate text-gray-500 dark:text-gray-400" title={layer.prompt}>{layer.prompt}</div>
        </div>
        {layer.visible !== false && actions.onToggleHidden && (
          <ComicMiniIconButton label={actions.hiddenIds?.has(layer.id) ? t('显示前景') : t('暂时隐藏前景')}
            onClick={() => actions.onToggleHidden?.(layer.id)}>
            {actions.hiddenIds?.has(layer.id) ? <EyeOff /> : <Eye />}
          </ComicMiniIconButton>
        )}
        {layer.visible === false && (
          <ComicMiniIconButton label={t('显示前景')} onClick={() => actions.onChangeBreakout({ ...layer, visible: true })}>
            <Eye />
          </ComicMiniIconButton>
        )}
        <ComicMiniIconButton label={t('删除破格前景')} danger {...actions.deleteEvents?.(layer.id)} onClick={() => actions.onDeleteBreakout(layer.id)}>
          <Trash2 />
        </ComicMiniIconButton>
      </div>
      <SegmentedControl<ComicBreakoutRimMode>
        mode="buttons"
        size="sm"
        ariaLabel={t('白边')}
        value={layer.rimMode}
        className="w-full [&>button]:min-w-0 [&>button]:flex-1 [&>button]:px-1"
        onChange={rimMode => {
          if (rimMode !== layer.rimMode) actions.onChangeBreakout({ ...layer, rimMode });
        }}
        options={[
          { value: 'smart', label: t('智能白边') },
          { value: 'full', label: t('全局白边') },
          { value: 'none', label: t('无白边') },
        ]}
      />
      <div className="flex [&>div]:w-full [&>div]:flex-wrap">
        <ComicSideButtons
          kind="breakout"
          value={sides}
          onChange={(side, enabled) => actions.onChangeBreakout({ ...layer, allowBreakoutSides: { ...sides, [side]: enabled } })}
        />
      </div>
    </div>
  );
};
