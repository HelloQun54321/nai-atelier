import { createUuid } from '../id';
import { broadcastComicCrossTabEvent } from './comicBookshelfService';
import type { ComicPanel, ComicPoint } from './comicTypes';

const CUSTOM_TEMPLATES_STORAGE_KEY = 'nai_comic_custom_templates_v1';

export interface ComicCustomTemplate {
  id: string;
  label: string;
  createdAt: number;
  aiDescription?: string;
  meta?: Record<string, unknown>;
  panels: Array<{
    name: string;
    points: ComicPoint[];
    rotation: number;
    zIndex: number;
    borderWidth: number;
    bleed?: boolean;
    inset?: boolean;
    borderless?: boolean;
    speedlines?: boolean;
    fillColor?: string;
    meta?: Record<string, unknown>;
  }>;
}

const writeCustomComicTemplates = (templates: ComicCustomTemplate[]): void => {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(CUSTOM_TEMPLATES_STORAGE_KEY, JSON.stringify(templates));
    }
  } catch {
    // 忽略配额限制
  }
  broadcastComicCrossTabEvent({ type: 'templates-changed', updatedAt: Date.now() });
};

export const loadCustomComicTemplates = (): ComicCustomTemplate[] => {
  try {
    if (typeof localStorage === 'undefined') return [];
    const text = localStorage.getItem(CUSTOM_TEMPLATES_STORAGE_KEY);
    if (!text) return [];
    const parsed = JSON.parse(text);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(item => item && typeof item.id === 'string' && Array.isArray(item.panels) && item.panels.length > 0);
  } catch {
    return [];
  }
};

export const saveCustomComicTemplate = (
  label: string,
  panels: ComicPanel[],
  options: { aiDescription?: string; meta?: Record<string, unknown> } = {},
): ComicCustomTemplate[] => {
  // 每次变更前实时重读 localStorage，避免双标签页编辑模板相互覆盖
  const existing = loadCustomComicTemplates();
  const next: ComicCustomTemplate = {
    id: `custom_${createUuid().slice(0, 8)}`,
    label: label.trim() || `自定义模板 ${existing.length + 1}`,
    createdAt: Date.now(),
    ...(options.aiDescription?.trim() ? { aiDescription: options.aiDescription.trim().slice(0, 400) } : {}),
    ...(options.meta && typeof options.meta === 'object' ? { meta: options.meta } : {}),
    panels: panels.map(p => ({
      name: p.name,
      points: p.points.map(pt => ({ x: pt.x, y: pt.y })),
      rotation: p.rotation || 0,
      zIndex: p.zIndex || 1,
      borderWidth: p.borderWidth ?? 3,
      ...(p.bleed ? { bleed: true } : {}),
      ...(p.inset ? { inset: true } : {}),
      ...(p.meta && typeof p.meta === 'object' ? { meta: p.meta } : {}),
    })),
  };
  const updated = [next, ...existing].slice(0, 30);
  writeCustomComicTemplates(updated);
  return updated;
};

export const updateCustomComicTemplate = (
  templateId: string,
  patch: { label?: string; aiDescription?: string | null; meta?: Record<string, unknown> | null },
): ComicCustomTemplate[] => {
  const existing = loadCustomComicTemplates();
  const updated = existing.map(item => {
    if (item.id !== templateId) return item;
    const next: ComicCustomTemplate = { ...item };
    if (patch.label !== undefined && patch.label.trim()) {
      next.label = patch.label.trim().slice(0, 64);
    }
    if (patch.aiDescription !== undefined) {
      const cleaned = typeof patch.aiDescription === 'string' ? patch.aiDescription.trim().slice(0, 400) : '';
      if (cleaned) next.aiDescription = cleaned;
      else delete next.aiDescription;
    }
    if (patch.meta !== undefined) {
      if (patch.meta && typeof patch.meta === 'object' && !Array.isArray(patch.meta)) {
        next.meta = patch.meta;
      } else {
        delete next.meta;
      }
    }
    return next;
  });
  writeCustomComicTemplates(updated);
  return updated;
};

export const deleteCustomComicTemplate = (templateId: string): ComicCustomTemplate[] => {
  // 删除前实时重读 localStorage，避免双标签页编辑模板相互覆盖
  const updated = loadCustomComicTemplates().filter(item => item.id !== templateId);
  writeCustomComicTemplates(updated);
  return updated;
};

export const instantiateCustomTemplatePanels = (template: ComicCustomTemplate): ComicPanel[] =>
  template.panels.map((item, idx) => ({
    id: createUuid(),
    name: item.name || `第 ${idx + 1} 格`,
    points: item.points.map(pt => ({ x: pt.x, y: pt.y })),
    rotation: item.rotation || 0,
    zIndex: item.zIndex || idx + 1,
    borderColor: '#111827',
    borderWidth: item.borderWidth ?? 3,
    backgroundColor: item.fillColor || '#f8fafc',
    ...(item.bleed ? { bleed: true } : {}),
    ...(item.inset ? { inset: true } : {}),
    ...(item.meta && typeof item.meta === 'object' ? { meta: item.meta } : {}),
    prompt: '',
    negativePrompt: '',
    anchors: [],
    useCoords: true,
  }));
