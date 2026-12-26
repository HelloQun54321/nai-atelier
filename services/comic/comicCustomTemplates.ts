import { createUuid } from '../id';
import { broadcastComicCrossTabEvent } from './comicBookshelfService';
import { getPanelWorldPoints, remapNormalizedPointsToScope, unrotatePanelPoints, type ComicTemplateScope } from './comicGeometry';
import type { ComicPanel, ComicPoint } from './comicTypes';

const CUSTOM_TEMPLATES_STORAGE_KEY = 'nai_comic_custom_templates_v1';
export const COMIC_TEMPLATE_LIBRARY_PREFS_KEY = 'nai_comic_template_prefs_v1';
export const MAX_CUSTOM_COMIC_TEMPLATES = 100;
const MAX_CUSTOM_TEMPLATE_LABEL_CHARS = 120;

export interface ComicCustomTemplatePanel {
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
}

/** 可写入模板的面板输入：完整 ComicPanel 或仅含模板面板字段，兼容 borderless / speedlines / fillColor 扩展。 */
export type ComicTemplatePanelInput =
  | (ComicPanel & {
      /** 仅用于保存时换算旋转格的纸面坐标。 */
      rotationAspect?: number;
      borderless?: boolean;
      speedlines?: boolean;
      fillColor?: string;
    })
  | ComicCustomTemplatePanel;

export interface ComicCustomTemplate {
  id: string;
  label: string;
  createdAt: number;
  /** 最近一次更新（重命名、覆盖面板或导入）；旧数据缺省回退 createdAt。 */
  updatedAt?: number;
  aiDescription?: string;
  meta?: Record<string, unknown>;
  panels: ComicCustomTemplatePanel[];
}

export interface ComicTemplateLibraryPrefs {
  pinnedIds: string[];
  hiddenIds: string[];
  updatedAt: number;
}

export interface ComicTemplateLibraryBundle {
  version: 1;
  exportedAt: number;
  customTemplates: ComicCustomTemplate[];
  prefs?: ComicTemplateLibraryPrefs;
}

/** 远端 /api/comic-templates 的 library 结构。 */
export interface ComicTemplateLibrarySnapshot {
  version: 1;
  updatedAt: number;
  customTemplates: ComicCustomTemplate[];
  prefs: ComicTemplateLibraryPrefs;
}

/** mergeComicTemplateLibraries 的输入结构（本地无库快照 updatedAt 时同样可用）。 */
export interface ComicTemplateLibraryData {
  version?: 1;
  updatedAt?: number;
  customTemplates: ComicCustomTemplate[];
  prefs: ComicTemplateLibraryPrefs;
}

export interface ImportComicTemplatesResult {
  importedCount: number;
  templates: ComicCustomTemplate[];
  prefs: ComicTemplateLibraryPrefs;
}

export interface ComicCustomTemplateUpdatePatch {
  label?: string;
  aiDescription?: string | null;
  meta?: Record<string, unknown> | null;
  panels?: ReadonlyArray<ComicTemplatePanelInput>;
}

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value);

const isFiniteNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

const toTimestamp = (value: unknown): number => (isFiniteNumber(value) ? value : 0);

const getTemplateUpdatedAt = (template: Pick<ComicCustomTemplate, 'createdAt' | 'updatedAt'>): number => {
  const updated = template.updatedAt;
  if (isFiniteNumber(updated) && updated > 0) return updated;
  return toTimestamp(template.createdAt);
};

const cloneCustomTemplatePanels = (
  panels: ReadonlyArray<ComicTemplatePanelInput>,
): ComicCustomTemplatePanel[] =>
  panels.map(panel => {
    let points = panel.points.map(pt => ({ x: pt.x, y: pt.y }));
    let rotation = panel.rotation || 0;
    let meta = isPlainObject(panel.meta) ? panel.meta : undefined;
    // 贴边斜格的局部顶点可能越界。模板和同步接口只存纸面内的顶点，旋转角留给再次套用。
    if (rotation && 'rotationAspect' in panel && panel.rotationAspect && panel.rotationAspect > 0) {
      const world = getPanelWorldPoints(panel, panel.rotationAspect, 1);
      const inPage = (value: number) => value >= -1e-8 && value <= 1 + 1e-8;
      const touches = (value: number) => value <= 0.002 || value >= 0.998;
      if (world.every(p => inPage(p.x) && inPage(p.y)) && world.some(p => touches(p.x) || touches(p.y))) {
        points = world.map(p => ({ x: Math.max(0, Math.min(1, p.x)), y: Math.max(0, Math.min(1, p.y)) }));
        meta = { ...meta, bleedRotation: rotation };
        rotation = 0;
      }
    }
    return {
      name: panel.name,
      points,
      rotation,
      zIndex: panel.zIndex || 1,
      borderWidth: panel.borderWidth ?? 2,
      ...(panel.bleed ? { bleed: true } : {}),
      ...(panel.inset ? { inset: true } : {}),
      ...(panel.borderless ? { borderless: true } : {}),
      ...(panel.speedlines ? { speedlines: true } : {}),
      ...(typeof panel.fillColor === 'string' && panel.fillColor.trim()
        ? { fillColor: panel.fillColor.trim() }
        : {}),
      ...(meta ? { meta } : {}),
    };
  });

const generateCustomTemplateId = (usedIds: ReadonlySet<string>): string => {
  let id = `custom_${createUuid().slice(0, 8)}`;
  let attempt = 1;
  while (usedIds.has(id)) {
    attempt += 1;
    id = `custom_${createUuid().slice(0, 8)}${attempt}`;
  }
  return id;
};

const broadcastTemplateLibraryChanged = (): void => {
  broadcastComicCrossTabEvent({ type: 'templates-changed', updatedAt: Date.now() });
};

const persistCustomComicTemplates = (templates: ComicCustomTemplate[]): void => {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(CUSTOM_TEMPLATES_STORAGE_KEY, JSON.stringify(templates));
    }
  } catch {
    // 忽略配额限制
  }
};

const writeCustomComicTemplates = (templates: ComicCustomTemplate[]): void => {
  persistCustomComicTemplates(templates);
  broadcastTemplateLibraryChanged();
};

const createEmptyTemplatePrefs = (): ComicTemplateLibraryPrefs => ({
  pinnedIds: [],
  hiddenIds: [],
  updatedAt: 0,
});

const dedupeIdList = (raw: unknown): string[] => {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const ids: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const id = item.trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    ids.push(id);
  }
  return ids;
};

const normalizeTemplateLibraryPrefs = (raw: unknown): ComicTemplateLibraryPrefs => {
  if (!isPlainObject(raw)) return createEmptyTemplatePrefs();
  return {
    pinnedIds: dedupeIdList(raw.pinnedIds),
    hiddenIds: dedupeIdList(raw.hiddenIds),
    updatedAt: isFiniteNumber(raw.updatedAt) && raw.updatedAt >= 0 ? raw.updatedAt : 0,
  };
};

const persistTemplateLibraryPrefs = (prefs: ComicTemplateLibraryPrefs): void => {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(COMIC_TEMPLATE_LIBRARY_PREFS_KEY, JSON.stringify(prefs));
    }
  } catch {
    // 忽略配额限制
  }
};

const writeTemplateLibraryPrefs = (prefs: ComicTemplateLibraryPrefs): void => {
  persistTemplateLibraryPrefs(prefs);
  broadcastTemplateLibraryChanged();
};

const isStoredComicTemplate = (value: unknown): value is ComicCustomTemplate =>
  isPlainObject(value)
  && typeof value.id === 'string'
  && Array.isArray(value.panels)
  && value.panels.length > 0;

export const loadCustomComicTemplates = (): ComicCustomTemplate[] => {
  try {
    if (typeof localStorage === 'undefined') return [];
    const text = localStorage.getItem(CUSTOM_TEMPLATES_STORAGE_KEY);
    if (!text) return [];
    const parsed: unknown = JSON.parse(text);
    if (!Array.isArray(parsed)) return [];
    return (parsed as unknown[]).filter(isStoredComicTemplate);
  } catch {
    return [];
  }
};

export const loadComicTemplateLibraryPrefs = (): ComicTemplateLibraryPrefs => {
  try {
    if (typeof localStorage === 'undefined') return createEmptyTemplatePrefs();
    const text = localStorage.getItem(COMIC_TEMPLATE_LIBRARY_PREFS_KEY);
    if (!text) return createEmptyTemplatePrefs();
    return normalizeTemplateLibraryPrefs(JSON.parse(text));
  } catch {
    return createEmptyTemplatePrefs();
  }
};

export const saveComicTemplateLibraryPrefs = (prefs: ComicTemplateLibraryPrefs): ComicTemplateLibraryPrefs => {
  const normalized = normalizeTemplateLibraryPrefs(prefs);
  const rawUpdatedAt = (prefs as { updatedAt?: unknown } | null | undefined)?.updatedAt;
  const next: ComicTemplateLibraryPrefs = {
    ...normalized,
    updatedAt: isFiniteNumber(rawUpdatedAt) ? normalized.updatedAt : Date.now(),
  };
  writeTemplateLibraryPrefs(next);
  return next;
};

export const togglePinComicTemplate = (templateId: string): ComicTemplateLibraryPrefs => {
  const id = templateId.trim();
  const current = loadComicTemplateLibraryPrefs();
  if (!id) return current;
  const pinnedIds = current.pinnedIds.includes(id)
    ? current.pinnedIds.filter(item => item !== id)
    : [...current.pinnedIds, id];
  return saveComicTemplateLibraryPrefs({
    pinnedIds,
    hiddenIds: current.hiddenIds,
    updatedAt: Date.now(),
  });
};

export const toggleHideComicTemplate = (templateId: string): ComicTemplateLibraryPrefs => {
  const id = templateId.trim();
  const current = loadComicTemplateLibraryPrefs();
  if (!id) return current;
  const hiddenIds = current.hiddenIds.includes(id)
    ? current.hiddenIds.filter(item => item !== id)
    : [...current.hiddenIds, id];
  return saveComicTemplateLibraryPrefs({
    pinnedIds: current.pinnedIds,
    hiddenIds,
    updatedAt: Date.now(),
  });
};

export const restoreAllHiddenComicTemplates = (): ComicTemplateLibraryPrefs => {
  const current = loadComicTemplateLibraryPrefs();
  if (current.hiddenIds.length === 0) return current;
  return saveComicTemplateLibraryPrefs({
    pinnedIds: current.pinnedIds,
    hiddenIds: [],
    updatedAt: Date.now(),
  });
};

export const saveCustomComicTemplate = (
  label: string,
  panels: ReadonlyArray<ComicTemplatePanelInput>,
  options: { aiDescription?: string; meta?: Record<string, unknown> } = {},
): ComicCustomTemplate[] => {
  // 每次变更前实时重读 localStorage，避免双标签页编辑模板相互覆盖
  const existing = loadCustomComicTemplates();
  const now = Date.now();
  const trimmedLabel = label.trim().slice(0, MAX_CUSTOM_TEMPLATE_LABEL_CHARS);
  const next: ComicCustomTemplate = {
    id: generateCustomTemplateId(new Set(existing.map(item => item.id))),
    label: trimmedLabel || `自定义模板 ${existing.length + 1}`,
    createdAt: now,
    updatedAt: now,
    ...(options.aiDescription?.trim() ? { aiDescription: options.aiDescription.trim().slice(0, 400) } : {}),
    ...(isPlainObject(options.meta) ? { meta: options.meta } : {}),
    panels: cloneCustomTemplatePanels(panels),
  };
  const updated = [next, ...existing].slice(0, MAX_CUSTOM_COMIC_TEMPLATES);
  writeCustomComicTemplates(updated);
  return updated;
};

export const updateCustomComicTemplate = (
  templateId: string,
  patch: ComicCustomTemplateUpdatePatch,
): ComicCustomTemplate[] => {
  const existing = loadCustomComicTemplates();
  let changed = false;
  const updated = existing.map(item => {
    if (item.id !== templateId) return item;
    changed = true;
    const next: ComicCustomTemplate = { ...item };
    if (patch.label !== undefined && patch.label.trim()) {
      next.label = patch.label.trim().slice(0, MAX_CUSTOM_TEMPLATE_LABEL_CHARS);
    }
    if (patch.aiDescription !== undefined) {
      const cleaned = typeof patch.aiDescription === 'string' ? patch.aiDescription.trim().slice(0, 400) : '';
      if (cleaned) next.aiDescription = cleaned;
      else delete next.aiDescription;
    }
    if (patch.meta !== undefined) {
      if (isPlainObject(patch.meta)) {
        next.meta = patch.meta;
      } else {
        delete next.meta;
      }
    }
    if (patch.panels !== undefined) {
      next.panels = cloneCustomTemplatePanels(patch.panels);
    }
    next.updatedAt = Date.now();
    return next;
  });
  if (changed) writeCustomComicTemplates(updated);
  return updated;
};

export const overwriteCustomComicTemplatePanels = (
  templateId: string,
  panels: ReadonlyArray<ComicTemplatePanelInput>,
  options: { label?: string; aiDescription?: string | null; meta?: Record<string, unknown> | null } = {},
): ComicCustomTemplate[] =>
  updateCustomComicTemplate(templateId, { ...options, panels });

export const duplicateComicTemplateToCustom = (
  sourceLabel: string,
  panels: ReadonlyArray<ComicTemplatePanelInput>,
  options: { aiDescription?: string; meta?: Record<string, unknown> } = {},
): ComicCustomTemplate[] => {
  const existing = loadCustomComicTemplates();
  const base = sourceLabel.trim().slice(0, MAX_CUSTOM_TEMPLATE_LABEL_CHARS) || '自定义模板';
  const usedLabels = new Set(existing.map(item => item.label.trim()));
  let label = '';
  let seq = 1;
  while (true) {
    const suffix = seq === 1 ? ' 副本' : ` 副本 ${seq}`;
    const stem = base.slice(0, Math.max(1, MAX_CUSTOM_TEMPLATE_LABEL_CHARS - suffix.length)).trimEnd() || '自定义模板';
    label = `${stem}${suffix}`.slice(0, MAX_CUSTOM_TEMPLATE_LABEL_CHARS);
    if (!usedLabels.has(label)) break;
    seq += 1;
  }
  return saveCustomComicTemplate(label, panels, options);
};

export const deleteCustomComicTemplate = (templateId: string): ComicCustomTemplate[] => {
  // 删除前实时重读 localStorage，避免双标签页编辑模板相互覆盖
  const updated = loadCustomComicTemplates().filter(item => item.id !== templateId);
  const prefs = loadComicTemplateLibraryPrefs();
  const pinnedIds = prefs.pinnedIds.filter(id => id !== templateId);
  const hiddenIds = prefs.hiddenIds.filter(id => id !== templateId);
  const prefsChanged = pinnedIds.length !== prefs.pinnedIds.length
    || hiddenIds.length !== prefs.hiddenIds.length;
  if (prefsChanged) {
    persistCustomComicTemplates(updated);
    writeTemplateLibraryPrefs({ pinnedIds, hiddenIds, updatedAt: Date.now() });
  } else {
    writeCustomComicTemplates(updated);
  }
  return updated;
};

type ComicInstantiatedPanel = ComicPanel & {
  borderless?: boolean;
  speedlines?: boolean;
  fillColor?: string;
};

export const instantiateCustomTemplatePanels = (
  template: ComicCustomTemplate,
  pageWidth = 832,
  pageHeight = 1216,
  scope: ComicTemplateScope = 'full',
  gutterX = 0.012,
  gutterY = gutterX,
): ComicPanel[] =>
  template.panels.map((item, idx) => {
    const mapped = remapNormalizedPointsToScope(item.points, scope, gutterX, gutterY);
    const meta = isPlainObject(item.meta) ? { ...item.meta } : undefined;
    const savedAngle = !item.rotation && isFiniteNumber(meta?.bleedRotation) ? meta.bleedRotation : 0;
    if (meta && savedAngle) delete meta.bleedRotation;
    const panel: ComicInstantiatedPanel = {
      id: createUuid(),
      name: item.name || `第 ${idx + 1} 格`,
      points: unrotatePanelPoints(mapped, savedAngle, pageWidth, pageHeight),
      rotation: savedAngle || item.rotation || 0,
      zIndex: item.zIndex || idx + 1,
      borderColor: '#111827',
      borderWidth: item.borderless === true ? 0 : (item.borderWidth ?? 2),
      backgroundColor: item.fillColor || '#ffffff',
      ...(item.bleed ? { bleed: true } : {}),
      ...(item.inset ? { inset: true } : {}),
      ...(item.borderless ? { borderless: true } : {}),
      ...(item.speedlines ? { speedlines: true } : {}),
      ...(typeof item.fillColor === 'string' && item.fillColor.trim()
        ? { fillColor: item.fillColor.trim() }
        : {}),
      ...(meta && Object.keys(meta).length ? { meta } : {}),
      prompt: '',
      negativePrompt: '',
      anchors: [],
      useCoords: true,
    };
    return panel;
  });

const importError = (reason: string): Error => new Error(`导入失败：${reason}`);

const parseImportedPanel = (
  raw: unknown,
  templateIndex: number,
  panelIndex: number,
): ComicCustomTemplatePanel => {
  const where = `第 ${templateIndex + 1} 个模板的第 ${panelIndex + 1} 格`;
  if (!isPlainObject(raw)) throw importError(`${where}不是有效面板`);
  if (!Array.isArray(raw.points) || raw.points.length < 3) {
    throw importError(`${where}顶点不足 3 个`);
  }
  const points: ComicPoint[] = raw.points.map((rawPoint, pointIndex) => {
    if (!isPlainObject(rawPoint)) {
      throw importError(`${where}第 ${pointIndex + 1} 个顶点无效`);
    }
    const x = rawPoint.x;
    const y = rawPoint.y;
    if (!isFiniteNumber(x) || !isFiniteNumber(y)) {
      throw importError(`${where}第 ${pointIndex + 1} 个顶点坐标无效`);
    }
    if (x < 0 || x > 1 || y < 0 || y > 1) {
      throw importError(`${where}第 ${pointIndex + 1} 个顶点坐标越界`);
    }
    return { x, y };
  });
  if (raw.name !== undefined && typeof raw.name !== 'string') {
    throw importError(`${where}名称无效`);
  }
  const rawName = typeof raw.name === 'string' ? raw.name.trim() : '';
  const name = rawName ? rawName.slice(0, 80) : `第 ${panelIndex + 1} 格`;
  const rotation = raw.rotation === undefined ? 0 : raw.rotation;
  if (!isFiniteNumber(rotation)) throw importError(`${where}旋转角度无效`);
  const zIndex = raw.zIndex === undefined ? panelIndex + 1 : raw.zIndex;
  if (!isFiniteNumber(zIndex)) throw importError(`${where}层级无效`);
  const borderWidth = raw.borderWidth === undefined ? 2 : raw.borderWidth;
  if (!isFiniteNumber(borderWidth) || borderWidth < 0) throw importError(`${where}边框宽度无效`);
  for (const key of ['bleed', 'inset', 'borderless', 'speedlines'] as const) {
    if (raw[key] !== undefined && typeof raw[key] !== 'boolean') {
      throw importError(`${where}${key} 标记无效`);
    }
  }
  if (raw.fillColor !== undefined && typeof raw.fillColor !== 'string') {
    throw importError(`${where}填充色无效`);
  }
  if (raw.meta !== undefined && !isPlainObject(raw.meta)) {
    throw importError(`${where}元数据无效`);
  }
  const fillColor = typeof raw.fillColor === 'string' && raw.fillColor.trim()
    ? raw.fillColor.trim().slice(0, 64)
    : undefined;
  return {
    name,
    points,
    rotation,
    zIndex,
    borderWidth,
    ...(raw.bleed === true ? { bleed: true } : {}),
    ...(raw.inset === true ? { inset: true } : {}),
    ...(raw.borderless === true ? { borderless: true } : {}),
    ...(raw.speedlines === true ? { speedlines: true } : {}),
    ...(fillColor ? { fillColor } : {}),
    ...(raw.meta !== undefined ? { meta: raw.meta as Record<string, unknown> } : {}),
  };
};

const parseImportedTemplate = (raw: unknown, index: number): ComicCustomTemplate => {
  const where = `第 ${index + 1} 个模板`;
  if (!isPlainObject(raw)) throw importError(`${where}不是有效对象`);
  if (typeof raw.id !== 'string' || !raw.id.trim()) throw importError(`${where}缺少有效 ID`);
  const id = raw.id.trim();
  if (id.length > 128) throw importError(`${where} ID 过长`);
  if (typeof raw.label !== 'string' || !raw.label.trim()) throw importError(`${where}缺少有效名称`);
  const label = raw.label.trim().slice(0, MAX_CUSTOM_TEMPLATE_LABEL_CHARS);
  if (!Array.isArray(raw.panels) || raw.panels.length === 0) {
    throw importError(`${where}缺少有效面板`);
  }
  const panels = raw.panels.map((panel, panelIndex) => parseImportedPanel(panel, index, panelIndex));
  if (raw.createdAt !== undefined && !isFiniteNumber(raw.createdAt)) {
    throw importError(`${where}创建时间无效`);
  }
  if (raw.updatedAt !== undefined && (!isFiniteNumber(raw.updatedAt) || raw.updatedAt < 0)) {
    throw importError(`${where}更新时间无效`);
  }
  if (raw.aiDescription !== undefined && typeof raw.aiDescription !== 'string') {
    throw importError(`${where}说明无效`);
  }
  if (raw.meta !== undefined && !isPlainObject(raw.meta)) {
    throw importError(`${where}元数据无效`);
  }
  const createdAt = raw.createdAt !== undefined ? Math.floor(raw.createdAt) : Date.now();
  const updatedAt = raw.updatedAt !== undefined ? Math.floor(raw.updatedAt) : undefined;
  const aiDescription = typeof raw.aiDescription === 'string' && raw.aiDescription.trim()
    ? raw.aiDescription.trim().slice(0, 400)
    : undefined;
  return {
    id,
    label,
    createdAt,
    ...(updatedAt !== undefined ? { updatedAt } : {}),
    ...(aiDescription ? { aiDescription } : {}),
    ...(raw.meta !== undefined ? { meta: raw.meta as Record<string, unknown> } : {}),
    panels,
  };
};

const parseImportedPrefs = (raw: unknown): ComicTemplateLibraryPrefs => {
  if (!isPlainObject(raw)) throw importError('prefs 结构无效');
  const parseList = (value: unknown, field: string): string[] => {
    if (!Array.isArray(value)) throw importError(`prefs.${field} 必须是 ID 数组`);
    const seen = new Set<string>();
    const ids: string[] = [];
    for (const item of value) {
      if (typeof item !== 'string') throw importError(`prefs.${field} 只能包含字符串 ID`);
      const id = item.trim();
      if (!id || seen.has(id)) continue;
      seen.add(id);
      ids.push(id);
    }
    return ids;
  };
  if (!isFiniteNumber(raw.updatedAt) || raw.updatedAt < 0) {
    throw importError('prefs.updatedAt 无效');
  }
  return {
    pinnedIds: parseList(raw.pinnedIds, 'pinnedIds'),
    hiddenIds: parseList(raw.hiddenIds, 'hiddenIds'),
    updatedAt: raw.updatedAt,
  };
};

const parseImportedBundle = (raw: string): ComicTemplateLibraryBundle => {
  if (typeof raw !== 'string' || !raw.trim()) throw importError('内容为空');
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw importError('JSON 格式无效');
  }
  if (!isPlainObject(parsed)) throw importError('模板库结构无效');
  if (parsed.version !== 1) throw importError('仅支持版本 1 的模板库');
  if (!isFiniteNumber(parsed.exportedAt)) throw importError('exportedAt 无效');
  if (!Array.isArray(parsed.customTemplates)) throw importError('customTemplates 必须是数组');
  const customTemplates = parsed.customTemplates.map((item, index) => parseImportedTemplate(item, index));
  if (parsed.prefs !== undefined && parsed.prefs !== null) {
    return {
      version: 1,
      exportedAt: parsed.exportedAt,
      customTemplates,
      prefs: parseImportedPrefs(parsed.prefs),
    };
  }
  return { version: 1, exportedAt: parsed.exportedAt, customTemplates };
};

export const exportComicTemplatesBundle = (
  customTemplates: ComicCustomTemplate[] = loadCustomComicTemplates(),
  prefs: ComicTemplateLibraryPrefs = loadComicTemplateLibraryPrefs(),
): string => {
  const bundle: ComicTemplateLibraryBundle = {
    version: 1,
    exportedAt: Date.now(),
    customTemplates,
    prefs,
  };
  return JSON.stringify(bundle);
};

export const importComicTemplatesBundle = (raw: string): ImportComicTemplatesResult => {
  const bundle = parseImportedBundle(raw);
  const existing = loadCustomComicTemplates();
  const existingIds = new Set(existing.map(item => item.id));
  const remaining = Math.max(0, MAX_CUSTOM_COMIC_TEMPLATES - existing.length);
  const accepted = bundle.customTemplates.slice(0, remaining);
  const idMap = new Map<string, string>();
  const prepared = accepted.map(template => {
    let nextId = template.id;
    if (existingIds.has(nextId)) {
      nextId = generateCustomTemplateId(existingIds);
      if (!idMap.has(template.id)) idMap.set(template.id, nextId);
    }
    existingIds.add(nextId);
    return nextId === template.id ? template : { ...template, id: nextId };
  });
  const templates = [...prepared, ...existing].slice(0, MAX_CUSTOM_COMIC_TEMPLATES);

  const localPrefs = loadComicTemplateLibraryPrefs();
  let nextPrefs = localPrefs;
  if (bundle.prefs) {
    const mapId = (id: string): string => idMap.get(id) ?? id;
    const pinnedIds = dedupeIdList([...localPrefs.pinnedIds, ...bundle.prefs.pinnedIds.map(mapId)]);
    const hiddenIds = dedupeIdList([...localPrefs.hiddenIds, ...bundle.prefs.hiddenIds.map(mapId)]);
    if (
      pinnedIds.length !== localPrefs.pinnedIds.length
      || hiddenIds.length !== localPrefs.hiddenIds.length
    ) {
      nextPrefs = {
        pinnedIds,
        hiddenIds,
        updatedAt: Date.now(),
      };
    }
  }

  const templatesChanged = prepared.length > 0;
  const prefsChanged = nextPrefs !== localPrefs;
  if (templatesChanged && prefsChanged) {
    persistCustomComicTemplates(templates);
    writeTemplateLibraryPrefs(nextPrefs);
  } else if (templatesChanged) {
    writeCustomComicTemplates(templates);
  } else if (prefsChanged) {
    writeTemplateLibraryPrefs(nextPrefs);
  }
  return { importedCount: prepared.length, templates, prefs: nextPrefs };
};

export const mergeComicTemplateLibraries = (
  local: ComicTemplateLibraryData | null | undefined,
  remote: ComicTemplateLibraryData | null | undefined,
): ComicTemplateLibrarySnapshot => {
  const localTemplates = Array.isArray(local?.customTemplates) ? local.customTemplates : [];
  const remoteTemplates = Array.isArray(remote?.customTemplates) ? remote.customTemplates : [];
  const mergedById = new Map<string, ComicCustomTemplate>();
  const order: string[] = [];

  for (const template of localTemplates) {
    if (!mergedById.has(template.id)) order.push(template.id);
    const previous = mergedById.get(template.id);
    if (!previous || getTemplateUpdatedAt(template) >= getTemplateUpdatedAt(previous)) {
      mergedById.set(template.id, template);
    }
  }
  for (const template of remoteTemplates) {
    const previous = mergedById.get(template.id);
    if (!previous) {
      order.push(template.id);
      mergedById.set(template.id, template);
    } else if (getTemplateUpdatedAt(template) > getTemplateUpdatedAt(previous)) {
      mergedById.set(template.id, template);
    }
  }

  let customTemplates = order
    .map(id => mergedById.get(id))
    .filter((template): template is ComicCustomTemplate => Boolean(template));
  if (customTemplates.length > MAX_CUSTOM_COMIC_TEMPLATES) {
    customTemplates = [...customTemplates]
      .sort((a, b) => getTemplateUpdatedAt(b) - getTemplateUpdatedAt(a))
      .slice(0, MAX_CUSTOM_COMIC_TEMPLATES);
  }

  const localPrefs = normalizeTemplateLibraryPrefs(local?.prefs);
  const remotePrefs = normalizeTemplateLibraryPrefs(remote?.prefs);
  const prefs = remotePrefs.updatedAt > localPrefs.updatedAt ? remotePrefs : localPrefs;
  const updatedAt = Math.max(
    toTimestamp(local?.updatedAt),
    toTimestamp(remote?.updatedAt),
    prefs.updatedAt,
  );
  return { version: 1, updatedAt, customTemplates, prefs };
};

const normalizeRemoteLibrary = (raw: unknown): ComicTemplateLibrarySnapshot | null => {
  if (!isPlainObject(raw)) return null;
  if (raw.version !== 1) return null;
  if (!isFiniteNumber(raw.updatedAt) || raw.updatedAt < 0) return null;
  if (!Array.isArray(raw.customTemplates)) return null;
  let prefs: ComicTemplateLibraryPrefs;
  try {
    prefs = raw.prefs === undefined || raw.prefs === null
      ? normalizeTemplateLibraryPrefs(null)
      : parseImportedPrefs(raw.prefs);
  } catch {
    return null;
  }
  const customTemplates: ComicCustomTemplate[] = [];
  for (let index = 0; index < raw.customTemplates.length; index += 1) {
    try {
      customTemplates.push(parseImportedTemplate(raw.customTemplates[index], index));
    } catch {
      // 单条远端模板异常时跳过该条，保留其余模板
    }
  }
  return { version: 1, updatedAt: raw.updatedAt, customTemplates, prefs };
};

const localLibraryHasDataMissingFromRemote = (
  local: ComicTemplateLibraryData,
  remote: ComicTemplateLibraryData,
): boolean => {
  const remoteById = new Map(remote.customTemplates.map(item => [item.id, item]));
  for (const template of local.customTemplates) {
    const matched = remoteById.get(template.id);
    if (!matched) return true;
    if (getTemplateUpdatedAt(template) > getTemplateUpdatedAt(matched)) return true;
  }
  const localPrefs = normalizeTemplateLibraryPrefs(local.prefs);
  const remotePrefs = normalizeTemplateLibraryPrefs(remote.prefs);
  if (localPrefs.updatedAt > remotePrefs.updatedAt) return true;
  return false;
};

type TemplateLibraryPushPayload = {
  templates: ComicCustomTemplate[];
  prefs: ComicTemplateLibraryPrefs;
};

let activeTemplateLibraryPush: Promise<boolean> | null = null;
let pendingTemplateLibraryPush: TemplateLibraryPushPayload | null = null;

const sendTemplateLibrarySnapshot = async ({ templates, prefs }: TemplateLibraryPushPayload): Promise<boolean> => {
  try {
    if (typeof fetch !== 'function') return false;
    const body: ComicTemplateLibrarySnapshot = {
      version: 1,
      updatedAt: Date.now(),
      customTemplates: templates,
      prefs,
    };
    const res = await fetch('/api/comic-templates', {
      method: 'PUT',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    return Boolean(res && res.ok);
  } catch {
    return false;
  }
};

const runTemplateLibraryPushQueue = async (): Promise<boolean> => {
  let lastOk = false;
  try {
    while (pendingTemplateLibraryPush) {
      const payload = pendingTemplateLibraryPush;
      pendingTemplateLibraryPush = null;
      lastOk = await sendTemplateLibrarySnapshot(payload);
    }
    return lastOk;
  } finally {
    activeTemplateLibraryPush = null;
  }
};

export const pushComicTemplateLibraryToServer = (
  templates: ComicCustomTemplate[] = loadCustomComicTemplates(),
  prefs: ComicTemplateLibraryPrefs = loadComicTemplateLibraryPrefs(),
): Promise<boolean> => {
  pendingTemplateLibraryPush = { templates, prefs };
  if (!activeTemplateLibraryPush) {
    activeTemplateLibraryPush = Promise.resolve().then(runTemplateLibraryPushQueue);
  }
  return activeTemplateLibraryPush;
};

export const syncComicTemplateLibraryFromServer = async (): Promise<ComicTemplateLibrarySnapshot | null> => {
  try {
    if (typeof fetch !== 'function') return null;
    const res = await fetch('/api/comic-templates', { credentials: 'include' });
    if (!res || !res.ok) return null;
    const payload: unknown = await res.json().catch(() => null);
    if (!isPlainObject(payload)) return null;
    const rawLibrary = payload.library;
    if (rawLibrary === null || rawLibrary === undefined) {
      const localTemplates = loadCustomComicTemplates();
      const localPrefs = loadComicTemplateLibraryPrefs();
      if (
        localTemplates.length > 0
        || localPrefs.pinnedIds.length > 0
        || localPrefs.hiddenIds.length > 0
      ) {
        await pushComicTemplateLibraryToServer(localTemplates, localPrefs);
      }
      return null;
    }
    const remote = normalizeRemoteLibrary(rawLibrary);
    if (!remote) return null;

    const localTemplates = loadCustomComicTemplates();
    const localPrefs = loadComicTemplateLibraryPrefs();
    const localUpdatedAt = localTemplates.reduce(
      (latest, template) => Math.max(latest, getTemplateUpdatedAt(template)),
      localPrefs.updatedAt,
    );
    const local: ComicTemplateLibraryData = {
      updatedAt: localUpdatedAt,
      customTemplates: localTemplates,
      prefs: localPrefs,
    };
    const merged = mergeComicTemplateLibraries(local, remote);
    const shouldPush = localLibraryHasDataMissingFromRemote(local, remote);

    persistCustomComicTemplates(merged.customTemplates);
    persistTemplateLibraryPrefs(merged.prefs);
    broadcastTemplateLibraryChanged();

    if (shouldPush) {
      void pushComicTemplateLibraryToServer(merged.customTemplates, merged.prefs);
    }
    return merged;
  } catch {
    return null;
  }
};
