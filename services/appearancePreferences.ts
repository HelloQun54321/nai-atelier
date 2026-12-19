import { useSyncExternalStore } from 'react';
import { subscribeWindowEvent } from './sharedObservers';
import { applyThemeColors, HEX_COLOR_PATTERN, normalizeThemePalettes, ThemePalettes } from './themePalette';
import { applyThemeDetails, normalizeThemeDetails, ThemeDetails } from './themeDetails';
import { appearanceValues, validateAppearancePreset } from './appearancePresets';
export { APPEARANCE_FORMAT_VERSION, THEME_STYLE_KEYS, appearanceValues, appearancePresetStyleValues, appearanceMatchesPreset, serializeAppearancePresets, validateAppearancePreset, readAppearancePresetImport, parseAppearancePresetsFromJson } from './appearancePresets';

export type ThemeMode = 'light' | 'dark' | 'system';
export type DesignTheme = 'nai-atelier';
export type InterfaceDensity = 'comfortable' | 'standard' | 'compact';
export type CornerStyle = 'soft' | 'standard' | 'sharp';
export type SurfaceStyle = 'solid' | 'translucent';
export type MotionStyle = 'full' | 'reduced' | 'off';
export type FontScale = 'small' | 'standard' | 'large';
export type LabModuleId = 'prompt' | 'characters' | 'params' | 'negative' | 'characterReference' | 'vibe';
export type LabModuleCollapsedPreferences = Record<LabModuleId, boolean>;
export type LabPageId = 'text-to-image' | 'image-to-image' | 'inpaint' | 'outpaint';
export type LabPageModuleId = LabModuleId | 'baseImage' | 'editSettings';
export interface LabPageLayout {
  collapsed: Partial<Record<LabPageModuleId, boolean>>;
}
export type LabPageLayouts = Record<LabPageId, LabPageLayout>;

export interface GenerationMemoryPreferences {
  parameters: boolean;
  globalPrompt: boolean;
  negativePrompt: boolean;
  characterPrompt: boolean;
  characterNegativePrompt: boolean;
}

export const DEFAULT_GENERATION_MEMORY_PREFERENCES: GenerationMemoryPreferences = {
  parameters: true,
  globalPrompt: true,
  negativePrompt: true,
  characterPrompt: true,
  characterNegativePrompt: true,
};

export const LAB_PAGE_IDS: LabPageId[] = ['text-to-image', 'image-to-image', 'inpaint', 'outpaint'];

/** 默认全部展开：首次进入实验室不再隐藏 Vibe 与精准参考，创作者可在设置里逐项改回收起。 */
export const DEFAULT_LAB_MODULE_COLLAPSED: LabModuleCollapsedPreferences = {
  prompt: false,
  negative: false,
  vibe: false,
  characters: false,
  characterReference: false,
  params: false,
};

const DEFAULT_LAB_EDIT_MODULE_COLLAPSED: LabPageLayout['collapsed'] = {
  baseImage: false,
  prompt: false,
  negative: false,
  characters: false,
  characterReference: false,
  vibe: false,
  editSettings: false,
  params: false,
};

export const DEFAULT_LAB_PAGE_LAYOUTS: LabPageLayouts = {
  'text-to-image': {
    collapsed: { ...DEFAULT_LAB_MODULE_COLLAPSED },
  },
  'image-to-image': {
    collapsed: { ...DEFAULT_LAB_EDIT_MODULE_COLLAPSED },
  },
  inpaint: {
    collapsed: { ...DEFAULT_LAB_EDIT_MODULE_COLLAPSED },
  },
  outpaint: {
    collapsed: { ...DEFAULT_LAB_EDIT_MODULE_COLLAPSED },
  },
};

export const cloneDefaultLabPageLayouts = (): LabPageLayouts => Object.fromEntries(
  LAB_PAGE_IDS.map(pageId => [pageId, {
    collapsed: { ...DEFAULT_LAB_PAGE_LAYOUTS[pageId].collapsed },
  }]),
) as LabPageLayouts;

export interface AppearancePreset {
  id: string;
  name: string;
  createdAt: number;
  isBuiltin?: boolean;
  accentColor: string;
  themeMode: ThemeMode;
  density: InterfaceDensity;
  corners: CornerStyle;
  surfaces: SurfaceStyle;
  motion: MotionStyle;
  fontScale: FontScale;
  galleryFrostedCaption: boolean;
  galleryHoverFloat: boolean;
  galleryPointerTilt: boolean;
  gallerySelectionFocus: boolean;
  palette?: ThemePalettes;
  details?: ThemeDetails;
}

/** 出厂默认内置主题（NAI Atelier 默认：浅色透光、晴空蓝、标准排版与完整动效）。 */
export const BUILTIN_APPEARANCE_PRESET: AppearancePreset = {
  id: 'builtin-default',
  name: 'NAI Atelier 默认',
  createdAt: 0,
  isBuiltin: true,
  accentColor: '#0d8bf2',
  themeMode: 'light',
  density: 'standard',
  corners: 'standard',
  surfaces: 'translucent',
  motion: 'full',
  fontScale: 'standard',
  galleryFrostedCaption: true,
  galleryHoverFloat: true,
  // 倾斜会让卡片跟着指针晃、按钮跟着位移，容易点空；默认关闭，需要时在外观里单独打开。
  galleryPointerTilt: false,
  gallerySelectionFocus: true,
};

/** 出厂默认选用的内置主题 ID（NAI Atelier 默认·浅色模式）。 */
export const DEFAULT_ACTIVE_APPEARANCE_PRESET_ID = BUILTIN_APPEARANCE_PRESET.id;

/** 出厂视觉参数与「NAI Atelier 默认」内置预设同源，避免默认与内置预设分叉。 */
const factoryVisuals = appearanceValues(BUILTIN_APPEARANCE_PRESET);

export type TagTranslationMode = 'free' | 'ai';
export type FreeTagTranslatorProviderId = 'microsoft' | 'transmart' | 'bilibili' | 'google';
export const DEFAULT_FREE_TAG_TRANSLATION_PROVIDERS: readonly FreeTagTranslatorProviderId[] = [
  'microsoft',
  'transmart',
  'bilibili',
  'google',
];

export const normalizeFreeTagTranslationOrder = (value: unknown): FreeTagTranslatorProviderId[] => {
  const valid = Array.isArray(value)
    ? value.filter((item): item is FreeTagTranslatorProviderId => isOneOf(item, DEFAULT_FREE_TAG_TRANSLATION_PROVIDERS))
    : [];
  const seen = new Set<FreeTagTranslatorProviderId>();
  const ordered: FreeTagTranslatorProviderId[] = [];
  for (const id of valid) {
    if (!seen.has(id)) {
      seen.add(id);
      ordered.push(id);
    }
  }
  for (const id of DEFAULT_FREE_TAG_TRANSLATION_PROVIDERS) {
    if (!seen.has(id)) ordered.push(id);
  }
  return ordered;
};

export const normalizeFreeTagTranslationEnabled = (
  value: unknown,
  order: readonly FreeTagTranslatorProviderId[] = DEFAULT_FREE_TAG_TRANSLATION_PROVIDERS,
): FreeTagTranslatorProviderId[] => {
  if (!Array.isArray(value)) return [...order];
  const valid = new Set(value.filter((item): item is FreeTagTranslatorProviderId => isOneOf(item, DEFAULT_FREE_TAG_TRANSLATION_PROVIDERS)));
  const enabled = order.filter(id => valid.has(id));
  return enabled.length ? enabled : [...order];
};

export interface AppearancePreferences {
  designTheme: DesignTheme;
  themeMode: ThemeMode;
  accentColor: string;
  palette?: ThemePalettes;
  details?: ThemeDetails;
  density: InterfaceDensity;
  corners: CornerStyle;
  surfaces: SurfaceStyle;
  motion: MotionStyle;
  fontScale: FontScale;
  galleryFrostedCaption: boolean;
  galleryHoverFloat: boolean;
  /** 卡片随鼠标偏转带重量的 3D 倾斜；开启时卡片悬停浮动不再抬起，避免两套位移互相干扰。 */
  galleryPointerTilt: boolean;
  /** 倾斜的最大偏转角（度）。本端交互偏好，不写入外观预设；0 等同关闭。 */
  galleryPointerTiltAngle: number;
  /** 倾斜的重量感 0-100：越大跟进越慢、回弹越沉。本端交互偏好，不写入外观预设。 */
  galleryPointerTiltWeight: number;
  /** 选中作品时垂直居中并淡化其他卡片。 */
  gallerySelectionFocus: boolean;
  tagAssistEnabled: boolean;
  /** 原文框高度跟随内容；本端编辑偏好，不属于外观预设。 */
  promptInputAutoHeight: boolean;
  /** 实验室分类编辑。本端编辑偏好，不写入外观预设，旧的 promptClassificationEnabled 不恢复。 */
  labSectionedPrompt: boolean;
  /** 翻译区高度跟随内容；本端编辑偏好，不属于外观预设。 */
  promptTranslationAutoHeight: boolean;
  /** 词库缺失 Tag 的在线翻译方式（免费翻译池 / 创作助手 AI）；本端偏好，不属于外观预设。 */
  tagTranslationMode: TagTranslationMode;
  /** 免费翻译线路的回退优先级顺序；本端偏好，不属于外观预设。 */
  freeTagTranslationOrder: FreeTagTranslatorProviderId[];
  /** 已启用的免费翻译线路集合（至少保留 1 项）；本端偏好，不属于外观预设。 */
  freeTagTranslationEnabled: FreeTagTranslatorProviderId[];
  /** 进入实验室时自动校对可校对 Tag；本端偏好，默认关闭，不属于外观预设。 */
  labAutoProofreadOnEnter: boolean;
  /** 进入实验室时自动翻译未翻译 Tag；本端偏好，默认关闭，不属于外观预设。 */
  labAutoTranslateOnEnter: boolean;
  /** 在支持的模型上显示采样过程；这是当前设备的观看偏好，不写入风格串。 */
  generationStreamPreview: boolean;
  /** 跨重启记住各工作台的文字与参数，不属于外观预设。 */
  rememberGenerationSettings: boolean;
  /** 跨重启记忆范围，与当前会话草稿和外观预设独立。 */
  generationMemory: GenerationMemoryPreferences;
  /** 本端连续生成与排队偏好，不随 Key 且不属于外观预设。 */
  continuousGenerationEnabled: boolean;
  /** 强制清空随机种子；开启后在工坊与实验室中暂时忽略并留空随机种子（不修改预设保存的原值），关闭后恢复。 */
  forceEmptySeed: boolean;
  /** 强制免费分辨率；开启后在工坊与实验室中暂时将超限分辨率收敛到 1.00× 免费基准（不修改预设保存的原值），关闭后恢复。 */
  forceFreeResolution: boolean;
  /** 免费步数上限开关；开启时生成步数输入锁定在官方同步的 freeMaxSteps（默认 28）内，关闭后允许探索付费步数（至多 50）。 */
  enforceFreeStepLimit: boolean;
  /** 四种实验室模式各自独立的模块默认展开状态。 */
  labPageLayouts: LabPageLayouts;
  customPresets: AppearancePreset[];
  activePresetId?: string;
}

/** 指针倾斜角度（度）：0 等同关闭，上限避免卡片明显畸变。 */
export const POINTER_TILT_ANGLE = { min: 0, max: 14, step: 1, default: 7 } as const;
/** 指针倾斜重量感 0-100：0 轻快跟手，100 沉稳回弹慢。 */
export const POINTER_TILT_WEIGHT = { min: 0, max: 100, step: 5, default: 50 } as const;

const STORAGE_KEY = 'nai_appearance_preferences';
const LEGACY_THEME_KEY = 'nai_theme';
/** 新安装出厂外观：NAI Atelier 默认（浅色透光）；已有本端保存的外观不被覆盖。 */
export const DEFAULT_APPEARANCE_PREFERENCES: AppearancePreferences = {
  designTheme: 'nai-atelier',
  ...factoryVisuals,
  galleryPointerTiltAngle: POINTER_TILT_ANGLE.default,
  galleryPointerTiltWeight: POINTER_TILT_WEIGHT.default,
  tagAssistEnabled: true,
  promptInputAutoHeight: true,
  labSectionedPrompt: false,
  promptTranslationAutoHeight: true,
  tagTranslationMode: 'free',
  freeTagTranslationOrder: [...DEFAULT_FREE_TAG_TRANSLATION_PROVIDERS],
  freeTagTranslationEnabled: [...DEFAULT_FREE_TAG_TRANSLATION_PROVIDERS],
  labAutoProofreadOnEnter: false,
  labAutoTranslateOnEnter: false,
  generationStreamPreview: false,
  rememberGenerationSettings: true,
  generationMemory: { ...DEFAULT_GENERATION_MEMORY_PREFERENCES },
  continuousGenerationEnabled: true,
  forceEmptySeed: false,
  forceFreeResolution: false,
  enforceFreeStepLimit: true,
  labPageLayouts: cloneDefaultLabPageLayouts(),
  customPresets: [],
  activePresetId: DEFAULT_ACTIVE_APPEARANCE_PRESET_ID,
};

const isOneOf = <T extends string>(value: unknown, values: readonly T[]): value is T =>
  typeof value === 'string' && values.includes(value as T);

/** 数值偏好按步长吸附并夹在范围内；非法值回退默认。 */
const clampNumeric = (value: unknown, spec: { min: number; max: number; step: number; default: number }) => {
  const number = typeof value === 'number' && Number.isFinite(value) ? value : Number.NaN;
  if (!Number.isFinite(number)) return spec.default;
  const snapped = Math.round((number - spec.min) / spec.step) * spec.step + spec.min;
  return Math.min(spec.max, Math.max(spec.min, Number(snapped.toFixed(3))));
};

const normalizeLabPageLayout = (value: unknown, defaults: LabPageLayout): LabPageLayout => {
  const input = value && typeof value === 'object' ? value as Partial<LabPageLayout> : {};
  const persistedCollapsed = input.collapsed && typeof input.collapsed === 'object'
    ? input.collapsed as Partial<Record<LabPageModuleId, boolean>>
    : {};
  const collapsed = Object.fromEntries((Object.keys(defaults.collapsed) as LabPageModuleId[]).map(moduleId => [
    moduleId,
    typeof persistedCollapsed[moduleId] === 'boolean'
      ? persistedCollapsed[moduleId]
      : Boolean(defaults.collapsed[moduleId]),
  ])) as Partial<Record<LabPageModuleId, boolean>>;
  return { collapsed };
};

const LEGACY_BUILTIN_ACCENT_COLOR = '#0ea5e9';
const LEGACY_CUPERTINO_DARK_PALETTE = {
  canvas: '#07182c',
  sidebar: '#0b2038',
  toolbar: '#0b2038',
  panel: '#10283f',
  text: '#edf6ff',
  mutedText: '#b1c9df',
  border: '#648ba8',
} as const;
const NEXT_CUPERTINO_DARK_PALETTE = {
  canvas: '#0b0d12',
  sidebar: '#161a23',
  toolbar: '#161a23',
  panel: '#1c212c',
  text: '#f2f4f8',
  mutedText: '#9aa3b4',
  border: '#525b6d',
} as const;
const LEGACY_CUPERTINO_DARK_DETAILS = {
  highlight: 0.22,
  borderOpacity: 0.24,
  controlShadow: 0.1,
  sidebarOpacity: 0.38,
  toolbarOpacity: 0.34,
  panelOpacity: 0.62,
  labEditorOpacity: 0.58,
} as const;
const NEXT_CUPERTINO_DARK_DETAILS = {
  highlight: 0.14,
  borderOpacity: 0.24,
  controlShadow: 0.14,
  sidebarOpacity: 0.56,
  toolbarOpacity: 0.52,
  panelOpacity: 0.72,
  labEditorOpacity: 0.68,
} as const;

const matchesRecord = (candidate: Record<string, unknown> | undefined, expected: Record<string, unknown>) =>
  Boolean(candidate) && Object.entries(expected).every(([key, value]) => candidate?.[key] === value);

export const normalizeAppearancePreferences = (value: unknown): AppearancePreferences => {
  const input = value && typeof value === 'object' ? value as Partial<AppearancePreferences> & { labModuleCollapsed?: unknown } : {};
  const activePresetId = typeof input.activePresetId === 'string' && input.activePresetId.trim()
    ? input.activePresetId.trim()
    : DEFAULT_ACTIVE_APPEARANCE_PRESET_ID;
  const rawDetails = normalizeThemeDetails(input.details);
  // 统一清理旧版按明暗单独覆盖的强调色；旧版内置液态玻璃预设曾固化 12/22/14 圆角，升级后交还给通用「圆角语言」。
  const details = rawDetails
    ? normalizeThemeDetails((() => {
      const next: ThemeDetails = { ...rawDetails };
      if (activePresetId === 'builtin-cupertino-liquid-glass') {
        if (next.controlRadius === 12
          && next.panelRadius === 22
          && next.cardRadius === 14) {
          delete next.controlRadius;
          delete next.panelRadius;
          delete next.cardRadius;
        }
        // 旧版内置液态玻璃预设曾固化 52px 工具栏高度，随新版紧凑双层顶栏平滑收紧至 44px。
        if (next.toolbarHeight === 52) {
          next.toolbarHeight = 44;
        }
        // 旧版内置液态玻璃暗色采用高饱和深海蓝 + 低不透明度；未手动改动时自动升级为中性烟熏黑曜石材质。
        if (matchesRecord(next.dark as Record<string, unknown> | undefined, LEGACY_CUPERTINO_DARK_DETAILS)) {
          next.dark = { ...next.dark, ...NEXT_CUPERTINO_DARK_DETAILS };
        }
      }
      for (const mode of ['light', 'dark'] as const) {
        if (!next[mode]?.accentColor) continue;
        const variant = { ...next[mode] };
        delete variant.accentColor;
        next[mode] = variant;
      }
      return next;
    })())
    : rawDetails;
  const rawAccentColor = typeof input.accentColor === 'string' && HEX_COLOR_PATTERN.test(input.accentColor)
    ? input.accentColor.toLowerCase()
    : DEFAULT_APPEARANCE_PREFERENCES.accentColor;
  // 已选用「NAI Atelier 默认」且仍停留在旧默认 #0ea5e9 时平滑同步到新版晴空蓝，不覆盖用户自选色。
  const accentColor = activePresetId === BUILTIN_APPEARANCE_PRESET.id
    && rawAccentColor === LEGACY_BUILTIN_ACCENT_COLOR
    ? BUILTIN_APPEARANCE_PRESET.accentColor
    : rawAccentColor;
  const persistedPageLayouts = input.labPageLayouts && typeof input.labPageLayouts === 'object'
    ? input.labPageLayouts as Partial<Record<LabPageId, unknown>>
    : {};
  const hasPersistedPageLayouts = Object.keys(persistedPageLayouts).length > 0;
  const labPageLayouts = Object.fromEntries(LAB_PAGE_IDS.map(pageId => [
    pageId,
    normalizeLabPageLayout(
      hasPersistedPageLayouts
        ? persistedPageLayouts[pageId]
        : pageId === 'text-to-image'
          ? { collapsed: input.labModuleCollapsed }
          : undefined,
      DEFAULT_LAB_PAGE_LAYOUTS[pageId],
    ),
  ])) as LabPageLayouts;
  const galleryHoverFloat = typeof input.galleryHoverFloat === 'boolean'
    ? input.galleryHoverFloat
    : DEFAULT_APPEARANCE_PREFERENCES.galleryHoverFloat;
  // 两套位移互斥：旧存档或主题同时打开时保留更温和的悬停浮动、关掉倾斜，避免按钮跟着晃动点不准。
  const galleryPointerTilt = galleryHoverFloat
    ? false
    : typeof input.galleryPointerTilt === 'boolean'
      ? input.galleryPointerTilt
      : DEFAULT_APPEARANCE_PREFERENCES.galleryPointerTilt;
  const freeTagTranslationOrder = normalizeFreeTagTranslationOrder(input.freeTagTranslationOrder);
  const freeTagTranslationEnabled = normalizeFreeTagTranslationEnabled(input.freeTagTranslationEnabled, freeTagTranslationOrder);
  const rawPalette = normalizeThemePalettes(input.palette);
  const palette = activePresetId === 'builtin-cupertino-liquid-glass'
    && rawPalette?.dark
    && matchesRecord(rawPalette.dark as Record<string, unknown>, LEGACY_CUPERTINO_DARK_PALETTE)
    ? { ...rawPalette, dark: { ...rawPalette.dark, ...NEXT_CUPERTINO_DARK_PALETTE } }
    : rawPalette;
  return {
    designTheme: input.designTheme === 'nai-atelier' ? input.designTheme : DEFAULT_APPEARANCE_PREFERENCES.designTheme,
    themeMode: isOneOf(input.themeMode, ['light', 'dark', 'system']) ? input.themeMode : DEFAULT_APPEARANCE_PREFERENCES.themeMode,
    accentColor,
    ...(palette ? { palette } : {}),
    ...(details ? { details } : {}),
    density: isOneOf(input.density, ['comfortable', 'standard', 'compact']) ? input.density : DEFAULT_APPEARANCE_PREFERENCES.density,
    corners: isOneOf(input.corners, ['soft', 'standard', 'sharp']) ? input.corners : DEFAULT_APPEARANCE_PREFERENCES.corners,
    surfaces: isOneOf(input.surfaces, ['solid', 'translucent']) ? input.surfaces : DEFAULT_APPEARANCE_PREFERENCES.surfaces,
    motion: isOneOf(input.motion, ['full', 'reduced', 'off']) ? input.motion : DEFAULT_APPEARANCE_PREFERENCES.motion,
    fontScale: isOneOf(input.fontScale, ['small', 'standard', 'large']) ? input.fontScale : DEFAULT_APPEARANCE_PREFERENCES.fontScale,
    galleryFrostedCaption: typeof input.galleryFrostedCaption === 'boolean' ? input.galleryFrostedCaption : DEFAULT_APPEARANCE_PREFERENCES.galleryFrostedCaption,
    galleryHoverFloat,
    galleryPointerTilt,
    galleryPointerTiltAngle: clampNumeric(input.galleryPointerTiltAngle, POINTER_TILT_ANGLE),
    galleryPointerTiltWeight: clampNumeric(input.galleryPointerTiltWeight, POINTER_TILT_WEIGHT),
    gallerySelectionFocus: typeof input.gallerySelectionFocus === 'boolean' ? input.gallerySelectionFocus : DEFAULT_APPEARANCE_PREFERENCES.gallerySelectionFocus,
    tagAssistEnabled: typeof input.tagAssistEnabled === 'boolean'
      ? input.tagAssistEnabled
      : DEFAULT_APPEARANCE_PREFERENCES.tagAssistEnabled,
    promptInputAutoHeight: typeof input.promptInputAutoHeight === 'boolean'
      ? input.promptInputAutoHeight
      : DEFAULT_APPEARANCE_PREFERENCES.promptInputAutoHeight,
    labSectionedPrompt: input.labSectionedPrompt === true,
    promptTranslationAutoHeight: typeof input.promptTranslationAutoHeight === 'boolean'
      ? input.promptTranslationAutoHeight
      : DEFAULT_APPEARANCE_PREFERENCES.promptTranslationAutoHeight,
    tagTranslationMode: isOneOf(input.tagTranslationMode, ['free', 'ai'])
      ? input.tagTranslationMode
      : DEFAULT_APPEARANCE_PREFERENCES.tagTranslationMode,
    freeTagTranslationOrder,
    freeTagTranslationEnabled,
    labAutoProofreadOnEnter: input.labAutoProofreadOnEnter === true,
    labAutoTranslateOnEnter: input.labAutoTranslateOnEnter === true,
    generationStreamPreview: typeof input.generationStreamPreview === 'boolean'
      ? input.generationStreamPreview
      : DEFAULT_APPEARANCE_PREFERENCES.generationStreamPreview,
    rememberGenerationSettings: typeof input.rememberGenerationSettings === 'boolean'
      ? input.rememberGenerationSettings
      : DEFAULT_APPEARANCE_PREFERENCES.rememberGenerationSettings,
    generationMemory: Object.fromEntries(Object.entries(DEFAULT_GENERATION_MEMORY_PREFERENCES).map(([key, defaultValue]) => [
      key,
      typeof input.generationMemory?.[key as keyof GenerationMemoryPreferences] === 'boolean'
        ? input.generationMemory[key as keyof GenerationMemoryPreferences]
        : defaultValue,
    ])) as GenerationMemoryPreferences,
    continuousGenerationEnabled: typeof input.continuousGenerationEnabled === 'boolean'
      ? input.continuousGenerationEnabled
      : DEFAULT_APPEARANCE_PREFERENCES.continuousGenerationEnabled,
    forceEmptySeed: typeof input.forceEmptySeed === 'boolean'
      ? input.forceEmptySeed
      : DEFAULT_APPEARANCE_PREFERENCES.forceEmptySeed,
    forceFreeResolution: typeof input.forceFreeResolution === 'boolean'
      ? input.forceFreeResolution
      : DEFAULT_APPEARANCE_PREFERENCES.forceFreeResolution,
    enforceFreeStepLimit: typeof input.enforceFreeStepLimit === 'boolean'
      ? input.enforceFreeStepLimit
      : DEFAULT_APPEARANCE_PREFERENCES.enforceFreeStepLimit,
    labPageLayouts,
    customPresets: Array.isArray(input.customPresets)
      ? input.customPresets
          .map(validateAppearancePreset)
          .filter((item): item is AppearancePreset => item !== null && !item.isBuiltin)
      : [],
    activePresetId: typeof input.activePresetId === 'string' && input.activePresetId.trim()
      ? input.activePresetId.trim()
      : DEFAULT_ACTIVE_APPEARANCE_PRESET_ID,
  };
};

export const loadAppearancePreferences = (): AppearancePreferences => {
  let stored: unknown = {};
  let hasStoredPreferences = false;
  let legacyTheme: string | null = null;
  try {
    const serialized = localStorage.getItem(STORAGE_KEY);
    hasStoredPreferences = Boolean(serialized);
    legacyTheme = localStorage.getItem(LEGACY_THEME_KEY);
    stored = JSON.parse(serialized || '{}');
  } catch {
    // 损坏或禁止读取的本地存储直接回退，初始化在错误边界挂载前也不能阻断启动。
  }
  // 新安装直接使用出厂默认（NAI Atelier 默认·浅色透光）；已有本端记录只规范化字段，不覆盖用户已选外观。
  if (!hasStoredPreferences) {
    const preferences = {
      ...DEFAULT_APPEARANCE_PREFERENCES,
      labPageLayouts: cloneDefaultLabPageLayouts(),
      generationMemory: { ...DEFAULT_GENERATION_MEMORY_PREFERENCES },
    };
    if (isOneOf(legacyTheme, ['light', 'dark', 'system'])) preferences.themeMode = legacyTheme;
    return preferences;
  }
  return normalizeAppearancePreferences(stored);
};

export const saveAppearancePreferences = (preferences: AppearancePreferences) => {
  const normalized = normalizeAppearancePreferences(preferences);
  // Safari 隐私模式/锁定模式或配额满时 setItem 会抛异常；调用点在 useLayoutEffect（渲染阶段），
  // 不兜底会击穿 React 树白屏，且每次改任意设置都会复现
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized));
    localStorage.setItem(LEGACY_THEME_KEY, normalized.themeMode);
    return true;
  } catch {
    // 写入失败只影响持久化，本次会话内的偏好状态仍然有效
    return false;
  }
};

export const applyAppearancePreferences = (preferences: AppearancePreferences, isDark: boolean) => {
  const root = document.documentElement;
  root.classList.toggle('dark', isDark);
  root.dataset.designTheme = preferences.designTheme;
  root.dataset.density = preferences.density;
  root.dataset.corners = preferences.corners;
  root.dataset.surfaces = preferences.surfaces;
  root.dataset.motion = preferences.motion;
  root.dataset.fontScale = preferences.fontScale;
  const captionChanged = root.dataset.galleryFrostedCaption !== String(preferences.galleryFrostedCaption);
  root.dataset.galleryFrostedCaption = String(preferences.galleryFrostedCaption);
  root.dataset.galleryHoverFloat = String(preferences.galleryHoverFloat);
  root.dataset.galleryPointerTilt = String(preferences.galleryPointerTilt);
  const tiltAngleChanged = root.style.getPropertyValue('--nai-pointer-tilt') !== String(preferences.galleryPointerTiltAngle);
  const tiltWeightChanged = root.style.getPropertyValue('--nai-pointer-tilt-weight') !== String(preferences.galleryPointerTiltWeight);
  root.style.setProperty('--nai-pointer-tilt', String(preferences.galleryPointerTiltAngle));
  root.style.setProperty('--nai-pointer-tilt-weight', String(preferences.galleryPointerTiltWeight));
  if (tiltAngleChanged || tiltWeightChanged) window.dispatchEvent(new Event('nai-pointer-tilt-change'));
  const inputAutoChanged = root.dataset.promptInputAutoHeight !== String(preferences.promptInputAutoHeight);
  const translationAutoChanged = root.dataset.promptTranslationAutoHeight !== String(preferences.promptTranslationAutoHeight);
  const activeFreeProviders = normalizeFreeTagTranslationEnabled(preferences.freeTagTranslationEnabled, normalizeFreeTagTranslationOrder(preferences.freeTagTranslationOrder)).join(',');
  const translationModeChanged = root.dataset.tagTranslationMode !== preferences.tagTranslationMode
    || root.dataset.freeTagTranslationProviders !== activeFreeProviders;
  const labAutoAssistChanged = root.dataset.labAutoProofreadOnEnter !== String(preferences.labAutoProofreadOnEnter)
    || root.dataset.labAutoTranslateOnEnter !== String(preferences.labAutoTranslateOnEnter);
  const generationPrefsChanged = root.dataset.generationStreamPreview !== String(preferences.generationStreamPreview)
    || root.dataset.forceEmptySeed !== String(preferences.forceEmptySeed)
    || root.dataset.forceFreeResolution !== String(preferences.forceFreeResolution);
  root.dataset.promptInputAutoHeight = String(preferences.promptInputAutoHeight);
  root.dataset.promptTranslationAutoHeight = String(preferences.promptTranslationAutoHeight);
  root.dataset.tagTranslationMode = preferences.tagTranslationMode;
  root.dataset.freeTagTranslationProviders = activeFreeProviders;
  root.dataset.labAutoProofreadOnEnter = String(preferences.labAutoProofreadOnEnter);
  root.dataset.labAutoTranslateOnEnter = String(preferences.labAutoTranslateOnEnter);
  root.dataset.generationStreamPreview = String(preferences.generationStreamPreview);
  root.dataset.forceEmptySeed = String(preferences.forceEmptySeed);
  root.dataset.forceFreeResolution = String(preferences.forceFreeResolution);
  if (captionChanged) window.dispatchEvent(new Event('nai-gallery-caption-change'));
  if (inputAutoChanged || translationAutoChanged) window.dispatchEvent(new Event('nai-prompt-auto-height-change'));
  if (translationModeChanged) window.dispatchEvent(new Event('nai-tag-translation-mode-change'));
  if (labAutoAssistChanged) window.dispatchEvent(new Event('nai-lab-auto-assist-change'));
  if (generationPrefsChanged) window.dispatchEvent(new Event('nai-generation-prefs-change'));
  // 所有主题明暗统一遵循用户选择的强调色，不再由主题高级细节按明暗单独覆盖。
  const accent = preferences.accentColor;
  root.style.setProperty('--nai-accent', accent);
  applyThemeColors(root, preferences.palette, isDark, preferences.surfaces === 'translucent', accent);
  applyThemeDetails(root, preferences.details, preferences);
  root.style.colorScheme = isDark ? 'dark' : 'light';
};

// 信息栏高度影响瀑布流分列；切换外观时同步更新各图库的高度估算（全站复用单条事件监听）。
const subscribeGalleryCaption = (listener: () => void) => subscribeWindowEvent('nai-gallery-caption-change', listener);
export const useGalleryFrostedCaption = () => useSyncExternalStore(
  subscribeGalleryCaption,
  () => document.documentElement.dataset.galleryFrostedCaption !== 'false',
);

const subscribePromptAutoHeight = (listener: () => void) => subscribeWindowEvent('nai-prompt-auto-height-change', listener);
export const usePromptInputAutoHeight = () => useSyncExternalStore(
  subscribePromptAutoHeight,
  () => document.documentElement.dataset.promptInputAutoHeight !== 'false',
);
export const usePromptTranslationAutoHeight = () => useSyncExternalStore(
  subscribePromptAutoHeight,
  () => document.documentElement.dataset.promptTranslationAutoHeight !== 'false',
);

const subscribeTagTranslationMode = (listener: () => void) => {
  window.addEventListener('nai-tag-translation-mode-change', listener);
  return () => window.removeEventListener('nai-tag-translation-mode-change', listener);
};
export const getTagTranslationMode = (): TagTranslationMode => (
  typeof document !== 'undefined' && document.documentElement.dataset.tagTranslationMode === 'ai' ? 'ai' : 'free'
);
export const useTagTranslationMode = () => useSyncExternalStore(
  subscribeTagTranslationMode,
  getTagTranslationMode,
);
export const getActiveFreeTagTranslationProviders = (): FreeTagTranslatorProviderId[] => {
  const raw = typeof document !== 'undefined' ? document.documentElement.dataset.freeTagTranslationProviders : '';
  if (!raw) return [...DEFAULT_FREE_TAG_TRANSLATION_PROVIDERS];
  const parsed = raw.split(',').filter((item): item is FreeTagTranslatorProviderId => isOneOf(item, DEFAULT_FREE_TAG_TRANSLATION_PROVIDERS));
  return parsed.length ? parsed : [...DEFAULT_FREE_TAG_TRANSLATION_PROVIDERS];
};

const subscribeLabAutoAssist = (listener: () => void) => {
  window.addEventListener('nai-lab-auto-assist-change', listener);
  return () => window.removeEventListener('nai-lab-auto-assist-change', listener);
};
export const getLabAutoProofreadOnEnter = (): boolean => (
  typeof document !== 'undefined' && document.documentElement.dataset.labAutoProofreadOnEnter === 'true'
);
export const getLabAutoTranslateOnEnter = (): boolean => (
  typeof document !== 'undefined' && document.documentElement.dataset.labAutoTranslateOnEnter === 'true'
);
export const useLabAutoProofreadOnEnter = () => useSyncExternalStore(
  subscribeLabAutoAssist,
  getLabAutoProofreadOnEnter,
);
export const useLabAutoTranslateOnEnter = () => useSyncExternalStore(
  subscribeLabAutoAssist,
  getLabAutoTranslateOnEnter,
);

const subscribeGenerationPrefs = (listener: () => void) => subscribeWindowEvent('nai-generation-prefs-change', listener);

const readBooleanDatasetPref = (
  key: 'generationStreamPreview' | 'forceEmptySeed' | 'forceFreeResolution',
): boolean => {
  if (typeof document !== 'undefined') {
    const raw = document.documentElement.dataset[key];
    if (raw === 'true') return true;
    if (raw === 'false') return false;
  }
  return loadAppearancePreferences()[key];
};

export const getGenerationStreamPreview = (): boolean => readBooleanDatasetPref('generationStreamPreview');
export const getForceEmptySeed = (): boolean => readBooleanDatasetPref('forceEmptySeed');
export const getForceFreeResolution = (): boolean => readBooleanDatasetPref('forceFreeResolution');

export const useGenerationStreamPreview = () => useSyncExternalStore(subscribeGenerationPrefs, getGenerationStreamPreview);
export const useForceEmptySeed = () => useSyncExternalStore(subscribeGenerationPrefs, getForceEmptySeed);
export const useForceFreeResolution = () => useSyncExternalStore(subscribeGenerationPrefs, getForceFreeResolution);

/** 更新全局生图偏好（流式预览 / 强制清空种子 / 免费分辨率），并实时同步至 App 顶层状态。 */
export const setGlobalGenerationPreferences = (patch: {
  generationStreamPreview?: boolean;
  forceEmptySeed?: boolean;
  forceFreeResolution?: boolean;
}) => {
  const current = loadAppearancePreferences();
  const next = normalizeAppearancePreferences({ ...current, ...patch });
  saveAppearancePreferences(next);
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.generationStreamPreview = String(next.generationStreamPreview);
    document.documentElement.dataset.forceEmptySeed = String(next.forceEmptySeed);
    document.documentElement.dataset.forceFreeResolution = String(next.forceFreeResolution);
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('nai-generation-prefs-change'));
    window.dispatchEvent(new CustomEvent('nai-agent-ui-preferences', {
      detail: {
        ...(patch.generationStreamPreview !== undefined ? { streamPreview: next.generationStreamPreview } : {}),
        ...(patch.forceEmptySeed !== undefined ? { forceEmptySeed: next.forceEmptySeed } : {}),
        ...(patch.forceFreeResolution !== undefined ? { forceFreeResolution: next.forceFreeResolution } : {}),
      },
    }));
  }
};

/** App 挂载前和系统明暗变化时恢复外观，访问门禁与错误页也使用同一套偏好。 */
export const restoreAppearancePreferences = () => {
  const preferences = loadAppearancePreferences();
  const isDark = preferences.themeMode === 'dark'
    || (preferences.themeMode === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  applyAppearancePreferences(preferences, isDark);
};

/** JS 发起的滚动不会被 CSS 动画时长约束，显式遵循项目与系统的减少动画设置。 */
export const appearanceScrollBehavior = (): ScrollBehavior => document.documentElement.dataset.motion === 'full'
  && !window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'smooth' : 'auto';
