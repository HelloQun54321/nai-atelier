import { useEffect, useMemo, useState } from 'react';
import type { LocalGenItem, PromptChain } from '../../types';
import { mergePromptSections, normalizeParams, stripTransientHistoryParams } from '../../services/labWorkspace';
import { trajectoryCoverId } from '../../services/labTrajectory';
import { coverSourceId } from '../../services/chainCover';
import { localHistory } from '../../services/localHistory';
import { compilePrompt } from '../../services/promptUtils';

export interface StyleCover {
  item?: LocalGenItem;
  sourceId?: string;
  fallback: LocalGenItem;
  load: () => Promise<LocalGenItem>;
}

/** 只读原图，不改其所属历史。旧封面和已失去原图的副本使用串里保存的配方。 */
export function useStyleCover(chain: PromptChain, enabled: boolean, history: LocalGenItem[]): StyleCover | undefined {
  const { id, previewImage, coverHistoryId, basePrompt, negativePrompt, modules, params, variableValues, createdAt } = chain;
  const fallback = useMemo<LocalGenItem | undefined>(() => {
    if (!enabled || !previewImage) return;
    const subjectPrompt = variableValues?.subject ?? mergePromptSections(params?._promptSections);
    return {
      id: trajectoryCoverId(id, previewImage), imageUrl: previewImage, sourceChainId: id, sourceChainType: 'style',
      prompt: compilePrompt({ basePrompt, modules }, subjectPrompt), basePrompt, subjectPrompt, modules, negativePrompt,
      params: stripTransientHistoryParams(normalizeParams(params)), createdAt: createdAt || 0,
    };
  }, [enabled, id, previewImage, basePrompt, negativePrompt, modules, params, variableValues, createdAt]);
  const linkedId = coverSourceId(previewImage, coverHistoryId);
  const match = fallback && history.find(item => linkedId ? item.id === linkedId : item.imageUrl === previewImage);
  const sourceId = linkedId ?? match?.id;
  // Roll 串、实验室另存和最近一批之外的封面需要按编号读取。首次生成与预览共用这次读取。
  const load = useMemo(() => {
    if (!fallback) return;
    let pending: Promise<LocalGenItem> | undefined;
    return (refresh = false) => {
      if (!sourceId || match) return Promise.resolve(match || fallback);
      if (!pending || refresh) {
        pending = localHistory.getItemsByIds([sourceId])
          .then(items => items.find(item => item.id === sourceId) || fallback, () => fallback);
      }
      return pending;
    };
  }, [sourceId, match, fallback]);
  const [resolved, setResolved] = useState<{ load: StyleCover['load']; item: LocalGenItem }>();
  useEffect(() => {
    if (!sourceId || !load || match) return;
    let revision = 0;
    const resolve = async (refresh = false) => {
      const current = ++revision;
      const item = await load(refresh);
      if (current === revision) setResolved({ load, item });
    };
    void resolve();
    const unsubscribe = localHistory.subscribe?.(change => {
      if (change.type === 'trajectory') return void resolve(true);
      if (!['delete', 'clear', 'move', 'restore', 'purge', 'cleanup'].includes(change.type)) return;
      const ids = change.completedIds ?? (change.id ? [change.id] : []);
      if (!ids.length || ids.includes(sourceId)) void resolve(true);
    });
    return () => { revision++; unsubscribe?.(); };
  }, [sourceId, load, match]);
  return useMemo(() => {
    if (!fallback || !load) return;
    const item = match ?? (!sourceId ? fallback : resolved?.load === load ? resolved.item : undefined);
    return { item, fallback, sourceId, load };
  }, [match, fallback, sourceId, load, resolved]);
}
