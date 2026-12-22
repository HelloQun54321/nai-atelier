import { COMIC_LAYOUT_TEMPLATES, type ComicLayoutTemplate } from '../../services/comic/comicLayoutTemplates';
import type { ComicCustomTemplate, ComicTemplateLibraryPrefs } from '../../services/comic/comicCustomTemplates';

export type ComicTemplateLibraryEntry =
  | {
      kind: 'custom';
      id: string;
      label: string;
      panelCount: number;
      custom: ComicCustomTemplate;
      pinned: boolean;
      hidden: boolean;
    }
  | {
      kind: 'builtin';
      id: string;
      label: string;
      panelCount: number;
      builtin: ComicLayoutTemplate;
      pinned: boolean;
      hidden: boolean;
    };

/** 统一模板排序：置顶（按 pinnedIds 顺序）→ 自定义（新到旧）→ 内置（默认顺序）。 */
export const buildComicTemplateLibraryEntries = (
  customTemplates: readonly ComicCustomTemplate[],
  prefs: Pick<ComicTemplateLibraryPrefs, 'pinnedIds' | 'hiddenIds'>,
): ComicTemplateLibraryEntry[] => {
  const pinnedOrder = new Map<string, number>();
  for (const id of prefs.pinnedIds) {
    if (!pinnedOrder.has(id)) pinnedOrder.set(id, pinnedOrder.size);
  }
  const hiddenIds = new Set(prefs.hiddenIds);

  const ranked = [
    ...customTemplates.map((custom, index) => ({
      entry: {
        kind: 'custom' as const,
        id: custom.id,
        label: custom.label,
        panelCount: custom.panels.length,
        custom,
        pinned: pinnedOrder.has(custom.id),
        hidden: hiddenIds.has(custom.id),
      },
      customCreatedAt: custom.createdAt || 0,
      customIndex: index,
      builtinIndex: 0,
    })),
    ...COMIC_LAYOUT_TEMPLATES.map((builtin, index) => ({
      entry: {
        kind: 'builtin' as const,
        id: builtin.id,
        label: builtin.label,
        panelCount: builtin.panelCount,
        builtin,
        pinned: pinnedOrder.has(builtin.id),
        hidden: hiddenIds.has(builtin.id),
      },
      customCreatedAt: 0,
      customIndex: 0,
      builtinIndex: index,
    })),
  ];

  ranked.sort((a, b) => {
    const aPinned = pinnedOrder.get(a.entry.id);
    const bPinned = pinnedOrder.get(b.entry.id);
    if (aPinned !== undefined || bPinned !== undefined) {
      if (aPinned === undefined) return 1;
      if (bPinned === undefined) return -1;
      return aPinned - bPinned;
    }
    if (a.entry.kind !== b.entry.kind) return a.entry.kind === 'custom' ? -1 : 1;
    if (a.entry.kind === 'custom') {
      return (b.customCreatedAt - a.customCreatedAt) || (a.customIndex - b.customIndex);
    }
    return a.builtinIndex - b.builtinIndex;
  });

  return ranked.map(item => item.entry);
};
