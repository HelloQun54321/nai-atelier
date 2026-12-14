import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  DEFAULT_APPEARANCE_PREFERENCES,
  DEFAULT_GENERATION_MEMORY_PREFERENCES,
  DEFAULT_LAB_MODULE_COLLAPSED,
  DEFAULT_LAB_PAGE_LAYOUTS,
  cloneDefaultLabPageLayouts,
  loadAppearancePreferences,
  normalizeAppearancePreferences,
  parseAppearancePresetsFromJson,
  saveAppearancePreferences,
  validateAppearancePreset,
  appearanceMatchesPreset,
  appearanceValues,
  BUILTIN_APPEARANCE_PRESET,
  readAppearancePresetImport,
  serializeAppearancePresets,
} from '../../services/appearancePreferences';
import { CUPERTINO_LIQUID_GLASS_PRESET } from '../../services/builtinAppearancePresets';

const localStorageValues = new Map<string, string>();
beforeEach(() => {
  localStorageValues.clear();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => localStorageValues.get(key) ?? null,
    setItem: (key: string, value: string) => { localStorageValues.set(key, value); },
  });
});
afterEach(() => vi.unstubAllGlobals());

describe('appearance preferences', () => {
  it('随工程交付的暖纸示例可以直接导入并完整往返', () => {
    const presets = readAppearancePresetImport(readFileSync('public/themes/warm-paper.json', 'utf8'));
    expect(presets[0].palette).toMatchObject({ light: { canvas: '#f5ecdc' }, dark: { panel: '#352c25' } });
    expect(readAppearancePresetImport(serializeAppearancePresets(presets))).toEqual(presets);
  });
  it('外观预设只保存主题效果，保存恢复不改图库全局与页面覆盖', () => {
    const display = JSON.stringify({ layout: 'masonry', columns: 2, desktopColumns: 5, pages: { artists: { layout: 'square', columns: 1, desktopColumns: 3 } } });
    localStorageValues.set('nai_mobile_image_display', display);
    saveAppearancePreferences({ ...DEFAULT_APPEARANCE_PREFERENCES, themeMode: 'dark' });
    expect(loadAppearancePreferences().themeMode).toBe('dark');
    expect(localStorageValues.get('nai_mobile_image_display')).toBe(display);
    expect(validateAppearancePreset({ name: '主题', imageDisplay: JSON.parse(display) })).not.toHaveProperty('imageDisplay');
  });

  it('旧偏好及旧主题默认开启卡片效果和选中聚焦，开关分别保存并恢复', () => {
    expect(normalizeAppearancePreferences({ galleryFrostedCaption: 'false', galleryHoverFloat: null })).toMatchObject({ galleryFrostedCaption: true, galleryHoverFloat: true, galleryPointerTilt: false, gallerySelectionFocus: true });
    expect(validateAppearancePreset({ name: '旧主题' })).toMatchObject({ galleryFrostedCaption: true, galleryHoverFloat: true, galleryPointerTilt: false, gallerySelectionFocus: true });
    for (const galleryFrostedCaption of [false, true]) for (const galleryHoverFloat of [false, true]) {
      saveAppearancePreferences({ ...DEFAULT_APPEARANCE_PREFERENCES, galleryFrostedCaption, galleryHoverFloat });
      expect(loadAppearancePreferences()).toMatchObject({ galleryFrostedCaption, galleryHoverFloat });
      expect(parseAppearancePresetsFromJson(JSON.stringify({ name: '卡片主题', galleryFrostedCaption, galleryHoverFloat }))[0]).toMatchObject({ galleryFrostedCaption, galleryHoverFloat });
    }
    for (const galleryPointerTilt of [false, true]) {
      // 互斥：倾斜只能在没有悬停浮动时开启，所以保存和预设都要显式关掉浮动。
      saveAppearancePreferences({ ...DEFAULT_APPEARANCE_PREFERENCES, galleryPointerTilt, galleryHoverFloat: !galleryPointerTilt });
      expect(loadAppearancePreferences().galleryPointerTilt).toBe(galleryPointerTilt);
      expect(parseAppearancePresetsFromJson(JSON.stringify({ name: '倾斜主题', galleryPointerTilt, galleryHoverFloat: !galleryPointerTilt }))[0].galleryPointerTilt).toBe(galleryPointerTilt);
    }
    for (const gallerySelectionFocus of [false, true]) {
      saveAppearancePreferences({ ...DEFAULT_APPEARANCE_PREFERENCES, gallerySelectionFocus });
      expect(loadAppearancePreferences().gallerySelectionFocus).toBe(gallerySelectionFocus);
      expect(parseAppearancePresetsFromJson(JSON.stringify({ name: '聚焦模式', gallerySelectionFocus }))[0].gallerySelectionFocus).toBe(gallerySelectionFocus);
    }
  });
  it('旧生图偏好缺少连续生成字段时默认开启', () => {
    localStorageValues.set('nai_appearance_preferences', JSON.stringify({ generationStreamPreview: true }));
    expect(loadAppearancePreferences().continuousGenerationEnabled).toBe(true);
    expect(normalizeAppearancePreferences({}).continuousGenerationEnabled).toBe(true);
  });

  it('原文框与翻译区高度跟随默认开启，可分别关闭并保存，不进入外观预设', () => {
    expect(normalizeAppearancePreferences({}).promptInputAutoHeight).toBe(true);
    expect(normalizeAppearancePreferences({}).promptTranslationAutoHeight).toBe(true);
    expect(normalizeAppearancePreferences({ promptInputAutoHeight: 'false', promptTranslationAutoHeight: null })).toMatchObject({
      promptInputAutoHeight: true,
      promptTranslationAutoHeight: true,
    });
    saveAppearancePreferences({ ...DEFAULT_APPEARANCE_PREFERENCES, promptInputAutoHeight: false, promptTranslationAutoHeight: false });
    expect(loadAppearancePreferences()).toMatchObject({ promptInputAutoHeight: false, promptTranslationAutoHeight: false });
    expect(validateAppearancePreset({ name: '主题', promptInputAutoHeight: false, promptTranslationAutoHeight: false }))
      .not.toHaveProperty('promptInputAutoHeight');
    expect(validateAppearancePreset({ name: '主题', promptTranslationAutoHeight: true }))
      .not.toHaveProperty('promptTranslationAutoHeight');
    expect(appearanceMatchesPreset({ ...DEFAULT_APPEARANCE_PREFERENCES, promptInputAutoHeight: false }, BUILTIN_APPEARANCE_PRESET)).toBe(true);
  });

  it('读取旧实验室分类偏好时忽略，保存新偏好时不再写回', () => {
    localStorageValues.set('nai_appearance_preferences', JSON.stringify({ tagAssistEnabled: false, promptClassificationEnabled: true, autoClassifyMetadata: true }));
    expect(loadAppearancePreferences().tagAssistEnabled).toBe(false);
    expect(loadAppearancePreferences()).not.toHaveProperty('promptClassificationEnabled');
    expect(loadAppearancePreferences()).not.toHaveProperty('autoClassifyMetadata');
    saveAppearancePreferences(DEFAULT_APPEARANCE_PREFERENCES);
    const persisted = JSON.parse(localStorageValues.get('nai_appearance_preferences')!);
    expect(persisted).not.toHaveProperty('promptClassificationEnabled');
    expect(persisted).not.toHaveProperty('autoClassifyMetadata');
  });

  it('旧偏好默认记住生图设置，关闭后重载仍保持关闭且不进入外观预设', () => {
    expect(loadAppearancePreferences().rememberGenerationSettings).toBe(true);
    expect(normalizeAppearancePreferences({ rememberGenerationSettings: 'false' }).rememberGenerationSettings).toBe(true);
    saveAppearancePreferences({ ...DEFAULT_APPEARANCE_PREFERENCES, rememberGenerationSettings: false });
    expect(loadAppearancePreferences().rememberGenerationSettings).toBe(false);
    expect(validateAppearancePreset({ name: '主题', rememberGenerationSettings: true })).not.toHaveProperty('rememberGenerationSettings');
  });

  it('旧记忆默认保留全部内容，缺失或无效的范围分别补默认', () => {
    expect(loadAppearancePreferences().generationMemory).toEqual(DEFAULT_GENERATION_MEMORY_PREFERENCES);
    expect(normalizeAppearancePreferences({ generationMemory: { globalPrompt: false, parameters: null } }).generationMemory)
      .toEqual({ ...DEFAULT_GENERATION_MEMORY_PREFERENCES, globalPrompt: false });
    expect(normalizeAppearancePreferences({ generationMemory: null }).generationMemory).toEqual(DEFAULT_GENERATION_MEMORY_PREFERENCES);
  });

  it('记忆范围独立保存，关闭主开关后重载不丢选择，也不写入外观预设', () => {
    const generationMemory = { parameters: true, globalPrompt: false, negativePrompt: false, characterPrompt: false, characterNegativePrompt: false };
    saveAppearancePreferences({ ...DEFAULT_APPEARANCE_PREFERENCES, rememberGenerationSettings: false, generationMemory });
    expect(loadAppearancePreferences()).toMatchObject({ rememberGenerationSettings: false, generationMemory });
    expect(validateAppearancePreset({ name: '主题', generationMemory })).not.toHaveProperty('generationMemory');
  });

  it('关闭连续生成后保存并重载仍保持关闭', () => {
    saveAppearancePreferences({
      ...DEFAULT_APPEARANCE_PREFERENCES,
      continuousGenerationEnabled: false,
    });
    expect(JSON.parse(localStorageValues.get('nai_appearance_preferences')!).continuousGenerationEnabled).toBe(false);
    expect(loadAppearancePreferences().continuousGenerationEnabled).toBe(false);
  });
  it('accepts a complete supported theme customization', () => {
    const normalized = normalizeAppearancePreferences({
      designTheme: 'nai-atelier',
      themeMode: 'dark',
      accentColor: '#6366F1',
      density: 'compact',
      corners: 'sharp',
      surfaces: 'translucent',
      motion: 'reduced',
      fontScale: 'large',
      galleryFrostedCaption: true,
      galleryHoverFloat: true,
      gallerySelectionFocus: true,
      tagAssistEnabled: false,
      generationStreamPreview: true,
      rememberGenerationSettings: false,
      continuousGenerationEnabled: false,
      forceEmptySeed: true,
      forceFreeResolution: true,
      enforceFreeStepLimit: false,
      labModuleOrder: ['params', 'prompt', 'negative', 'vibe', 'characters', 'characterReference'],
      labModuleCollapsed: {
        prompt: true,
        characters: false,
        params: true,
        negative: false,
        characterReference: false,
        vibe: true,
      },
    });
    expect(normalized).toEqual({
      designTheme: 'nai-atelier',
      themeMode: 'dark',
      accentColor: '#6366f1',
      density: 'compact',
      corners: 'sharp',
      surfaces: 'translucent',
      motion: 'reduced',
      fontScale: 'large',
      galleryFrostedCaption: true,
      galleryHoverFloat: true,
      // 输入同时打开了倾斜，互斥裁决保留悬停浮动、关掉倾斜。
      galleryPointerTilt: false,
      galleryPointerTiltAngle: 7,
      galleryPointerTiltWeight: 50,
      gallerySelectionFocus: true,
      tagAssistEnabled: false,
      promptInputAutoHeight: true,
      promptTranslationAutoHeight: true,
      tagTranslationMode: 'free',
      freeTagTranslationOrder: ['microsoft', 'transmart', 'bilibili', 'google'],
      freeTagTranslationEnabled: ['microsoft', 'transmart', 'bilibili', 'google'],
      labAutoProofreadOnEnter: false,
      labAutoTranslateOnEnter: false,
      generationStreamPreview: true,
      rememberGenerationSettings: false,
      generationMemory: DEFAULT_GENERATION_MEMORY_PREFERENCES,
      continuousGenerationEnabled: false,
      forceEmptySeed: true,
      forceFreeResolution: true,
      enforceFreeStepLimit: false,
      labPageLayouts: {
        ...DEFAULT_LAB_PAGE_LAYOUTS,
        'text-to-image': {
          collapsed: {
            prompt: true,
            characters: false,
            params: true,
            negative: false,
            characterReference: false,
            vibe: true,
          },
        },
      },
      labSectionedPrompt: false,
      customPresets: [],
      activePresetId: 'builtin-default',
    });
  });

  it('进入实验室自动校对与自动翻译默认关闭，开启后独立保存且不写入外观预设', () => {
    const enabled = normalizeAppearancePreferences({
      labAutoProofreadOnEnter: true,
      labAutoTranslateOnEnter: true,
    });
    expect(enabled.labAutoProofreadOnEnter).toBe(true);
    expect(enabled.labAutoTranslateOnEnter).toBe(true);
    expect(normalizeAppearancePreferences({ labAutoProofreadOnEnter: 'yes' }).labAutoProofreadOnEnter).toBe(false);
    expect(normalizeAppearancePreferences({ labAutoTranslateOnEnter: 1 }).labAutoTranslateOnEnter).toBe(false);
  });

  it('免费翻译线路顺序与启停独立规范化保存，清空或非法时自动回退完整顺序', () => {
    const normalized = normalizeAppearancePreferences({
      tagTranslationMode: 'free',
      freeTagTranslationOrder: ['bilibili', 'google', 'unknown', 'bilibili'],
      freeTagTranslationEnabled: ['google', 'bilibili'],
    });
    expect(normalized.freeTagTranslationOrder).toEqual(['bilibili', 'google', 'microsoft', 'transmart']);
    expect(normalized.freeTagTranslationEnabled).toEqual(['bilibili', 'google']);

    const emptyEnabled = normalizeAppearancePreferences({
      freeTagTranslationOrder: ['transmart', 'microsoft'],
      freeTagTranslationEnabled: [],
    });
    expect(emptyEnabled.freeTagTranslationOrder).toEqual(['transmart', 'microsoft', 'bilibili', 'google']);
    expect(emptyEnabled.freeTagTranslationEnabled).toEqual(['transmart', 'microsoft', 'bilibili', 'google']);
  });

  it('falls back safely when persisted values are malformed', () => {
    expect(normalizeAppearancePreferences({
      designTheme: 'unknown',
      themeMode: 'sepia',
      accentColor: 'red',
      density: 3,
      corners: null,
      surfaces: 'glassier',
      motion: 'fast',
      fontScale: 'huge',
      tagAssistEnabled: 'sometimes',
      generationStreamPreview: 'sometimes',
      labModuleOrder: 'anything',
      labModuleCollapsed: null,
    })).toMatchObject({
      designTheme: DEFAULT_APPEARANCE_PREFERENCES.designTheme,
      themeMode: DEFAULT_APPEARANCE_PREFERENCES.themeMode,
      accentColor: DEFAULT_APPEARANCE_PREFERENCES.accentColor,
      density: DEFAULT_APPEARANCE_PREFERENCES.density,
      corners: DEFAULT_APPEARANCE_PREFERENCES.corners,
      surfaces: DEFAULT_APPEARANCE_PREFERENCES.surfaces,
      motion: DEFAULT_APPEARANCE_PREFERENCES.motion,
      fontScale: DEFAULT_APPEARANCE_PREFERENCES.fontScale,
      activePresetId: DEFAULT_APPEARANCE_PREFERENCES.activePresetId,
    });
  });

  it('无本地记录时直接使用出厂默认（白天透光），不改写已有本端外观', () => {
    expect(loadAppearancePreferences()).toEqual({
      ...DEFAULT_APPEARANCE_PREFERENCES,
      labPageLayouts: cloneDefaultLabPageLayouts(),
      generationMemory: { ...DEFAULT_GENERATION_MEMORY_PREFERENCES },
    });
    saveAppearancePreferences({ ...BUILTIN_APPEARANCE_PRESET, surfaces: 'solid', themeMode: 'dark', galleryPointerTiltAngle: DEFAULT_APPEARANCE_PREFERENCES.galleryPointerTiltAngle, galleryPointerTiltWeight: DEFAULT_APPEARANCE_PREFERENCES.galleryPointerTiltWeight, designTheme: 'nai-atelier', tagAssistEnabled: true, promptInputAutoHeight: true, labSectionedPrompt: false, promptTranslationAutoHeight: true, tagTranslationMode: 'free', freeTagTranslationOrder: ['microsoft', 'transmart', 'bilibili', 'google'], freeTagTranslationEnabled: ['microsoft', 'transmart', 'bilibili', 'google'], labAutoProofreadOnEnter: false, labAutoTranslateOnEnter: false, generationStreamPreview: false, rememberGenerationSettings: true, generationMemory: { ...DEFAULT_GENERATION_MEMORY_PREFERENCES }, continuousGenerationEnabled: true, forceEmptySeed: false, forceFreeResolution: false, enforceFreeStepLimit: true, labPageLayouts: cloneDefaultLabPageLayouts(), customPresets: [], activePresetId: 'builtin-default' });
    expect(loadAppearancePreferences().activePresetId).toBe('builtin-default');
    expect(loadAppearancePreferences().surfaces).toBe('solid');
    expect(loadAppearancePreferences().themeMode).toBe('dark');
    expect(loadAppearancePreferences().palette).toBeUndefined();
  });

  it('忽略旧排序并保留有效的旧默认展开偏好，保存后不再写回排序', () => {
    const normalized = normalizeAppearancePreferences({
      labModuleOrder: ['vibe', 'unknown', 'prompt', 'vibe'],
      labModuleCollapsed: { vibe: false, prompt: 'yes', unknown: true },
    });
    expect(normalized.labPageLayouts['text-to-image']).toEqual({
      collapsed: { ...DEFAULT_LAB_MODULE_COLLAPSED, vibe: false },
    });
    expect(normalized).not.toHaveProperty('labModuleOrder');
    expect(normalized).not.toHaveProperty('labModuleCollapsed');
    saveAppearancePreferences(normalized);
    expect(localStorageValues.get('nai_appearance_preferences')).not.toMatch(/labModuleOrder|labModuleCollapsed|"order"/);
    expect(loadAppearancePreferences().labPageLayouts).toEqual(normalized.labPageLayouts);
  });

  it('旧默认展开偏好只用于文生图，各编辑模式独立补齐默认值', () => {
    const normalized = normalizeAppearancePreferences({
      labModuleOrder: ['negative', 'prompt'],
      labModuleCollapsed: { negative: true },
    });
    expect(normalized.labPageLayouts['text-to-image'].collapsed.negative).toBe(true);
    expect(normalized.labPageLayouts['image-to-image']).toEqual(DEFAULT_LAB_PAGE_LAYOUTS['image-to-image']);
    normalized.labPageLayouts.inpaint.collapsed.prompt = true;
    expect(normalized.labPageLayouts.outpaint.collapsed.prompt).toBe(false);
    expect(DEFAULT_LAB_PAGE_LAYOUTS.inpaint.collapsed.prompt).toBe(false);
  });

  it('四模式忽略旧顺序，各自保留默认展开并过滤未知或无效字段', () => {
    const normalized = normalizeAppearancePreferences({
      labPageLayouts: {
        'text-to-image': { order: ['vibe', 'negative', 'prompt'], collapsed: { negative: true } },
        'image-to-image': { order: ['params', 'prompt'], collapsed: { prompt: true } },
        inpaint: { order: ['editSettings', 'unknown', 'prompt'], collapsed: { editSettings: true, prompt: 'yes', negative: true, unknown: true } },
        outpaint: { order: ['vibe', 'params'], collapsed: { baseImage: true } },
      },
    });
    expect(normalized.labPageLayouts).toEqual({
      'text-to-image': { collapsed: { ...DEFAULT_LAB_MODULE_COLLAPSED, negative: true } },
      'image-to-image': { collapsed: { ...DEFAULT_LAB_PAGE_LAYOUTS['image-to-image'].collapsed, prompt: true } },
      inpaint: { collapsed: { ...DEFAULT_LAB_PAGE_LAYOUTS.inpaint.collapsed, editSettings: true, negative: true } },
      outpaint: { collapsed: { ...DEFAULT_LAB_PAGE_LAYOUTS.outpaint.collapsed, baseImage: true } },
    });
  });

  it('validates and normalizes appearance presets', () => {
    expect(validateAppearancePreset(null)).toBeNull();
    expect(validateAppearancePreset({})).toBeNull();
    expect(validateAppearancePreset({ name: '   ' })).toBeNull();

    const valid = validateAppearancePreset({
      name: '深夜极客',
      accentColor: '#14B8A6',
      themeMode: 'dark',
      density: 'compact',
      corners: 'sharp',
      surfaces: 'translucent',
      motion: 'reduced',
      fontScale: 'small',
    });
    expect(valid).not.toBeNull();
    expect(valid?.name).toBe('深夜极客');
    expect(valid?.accentColor).toBe('#14b8a6');
    expect(valid?.density).toBe('compact');
    expect(valid?.corners).toBe('sharp');
    expect(valid?.surfaces).toBe('translucent');
  });

  it('parses appearance presets from various JSON formats safely', () => {
    expect(parseAppearancePresetsFromJson('invalid json')).toEqual([]);

    const singleJson = JSON.stringify({
      name: '单项预设',
      accentColor: '#8b5cf6',
      themeMode: 'light',
    });
    const parsedSingle = parseAppearancePresetsFromJson(singleJson);
    expect(parsedSingle).toHaveLength(1);
    expect(parsedSingle[0].name).toBe('单项预设');
    expect(parsedSingle[0].accentColor).toBe('#8b5cf6');

    const arrayJson = JSON.stringify([
      { name: '预设 1', accentColor: '#0ea5e9' },
      { name: '预设 2', accentColor: '#e11d48' },
    ]);
    const parsedArray = parseAppearancePresetsFromJson(arrayJson);
    expect(parsedArray).toHaveLength(2);
    expect(parsedArray[0].name).toBe('预设 1');
    expect(parsedArray[1].name).toBe('预设 2');
    expect(() => readAppearancePresetImport('[{"name":"有效主题"},{"invalid":true}]')).toThrow('主题名称');

    const wrappedJson = JSON.stringify({
      presets: [
        { name: '包装预设', accentColor: '#d97706' },
      ],
    });
    const parsedWrapped = parseAppearancePresetsFromJson(wrappedJson);
    expect(parsedWrapped).toHaveLength(1);
    expect(parsedWrapped[0].name).toBe('包装预设');
  });

  it('preserves custom presets and active preset id in preferences', () => {
    const normalized = normalizeAppearancePreferences({
      customPresets: [
        { id: 'custom-1', name: '我的预设', accentColor: '#0ea5e9', createdAt: 1000 },
      ],
      activePresetId: 'custom-1',
    });
    expect(normalized.customPresets).toHaveLength(1);
    expect(normalized.customPresets[0].id).toBe('custom-1');
    expect(normalized.customPresets[0].name).toBe('我的预设');
    expect(normalized.activePresetId).toBe('custom-1');
  });

  it('默认主题和新配色导出后均能重新导入，文件不携带内置锁或生图偏好', () => {
    const palette = { light: { canvas: '#fff4dd' }, dark: { text: '#f5e8d3' } };
    const current = { ...DEFAULT_APPEARANCE_PREFERENCES, palette };
    const preset = { ...BUILTIN_APPEARANCE_PRESET, ...appearanceValues(current) };
    const json = serializeAppearancePresets([preset]);
    expect(JSON.parse(json).version).toBe(3);
    expect(json).not.toMatch(/isBuiltin|generationMemory|labPageLayouts/);
    const imported = readAppearancePresetImport(json)[0];
    expect(imported.palette).toEqual(palette);
    expect(appearanceMatchesPreset(current, imported)).toBe(true);
    saveAppearancePreferences({ ...current, customPresets: [imported] });
    expect(loadAppearancePreferences().palette).toEqual(palette);
    expect(loadAppearancePreferences().customPresets[0].palette).toEqual(palette);
    expect(readAppearancePresetImport(JSON.stringify([BUILTIN_APPEARANCE_PRESET]))[0].isBuiltin).toBeUndefined();
  });

  it('修改主题风格才标为修改，通用显示偏好与非外观偏好不影响主题身份，配色键顺序不影响比较', () => {
    const factory = { ...BUILTIN_APPEARANCE_PRESET, ...appearanceValues(DEFAULT_APPEARANCE_PREFERENCES), id: 'builtin-cupertino-liquid-glass', name: '液态玻璃' };
    expect(appearanceMatchesPreset(DEFAULT_APPEARANCE_PREFERENCES, factory)).toBe(true);
    expect(appearanceMatchesPreset({ ...DEFAULT_APPEARANCE_PREFERENCES, forceEmptySeed: true }, factory)).toBe(true);
    expect(appearanceMatchesPreset({ ...DEFAULT_APPEARANCE_PREFERENCES, themeMode: 'light', density: 'compact', corners: 'sharp', fontScale: 'small', motion: 'off', galleryFrostedCaption: false }, factory)).toBe(true);
    expect(appearanceMatchesPreset({ ...DEFAULT_APPEARANCE_PREFERENCES, accentColor: '#ffffff' }, factory)).toBe(true);
    expect(appearanceMatchesPreset({ ...DEFAULT_APPEARANCE_PREFERENCES, surfaces: 'solid' }, factory)).toBe(false);
    expect(appearanceMatchesPreset({ ...DEFAULT_APPEARANCE_PREFERENCES, palette: { light: { panel: '#ffffff', text: '#112233' } } }, { ...factory, palette: { light: { text: '#112233', panel: '#ffffff' } } })).toBe(true);
  });

  it('旧格式兼容；未知版本、无效选项和未支持的美化字段明确拒绝', () => {
    expect(readAppearancePresetImport('{"version":1,"presets":[{"name":"旧主题"}]}')[0].accentColor).toBe('#0d8bf2');
    // 旧版主题文件和本地偏好若含已废弃的 background / workspaceBackgrounds 字段，导入与加载时静默忽略。
    const importedLegacyBg = readAppearancePresetImport(JSON.stringify({ version: 3, presets: [{ name: '旧壁纸主题', background: { image: 'data:image/png;base64,AAAA', fit: 'cover', opacity: 1, tileSize: 128 } }] }))[0];
    expect(importedLegacyBg.name).toBe('旧壁纸主题');
    expect(importedLegacyBg).not.toHaveProperty('background');
    const normalizedLegacyBg = normalizeAppearancePreferences({ background: { image: 'data:image/png;base64,AAAA' }, workspaceBackgrounds: { 'builtin-default': { light: { image: 'data:image/png;base64,AAAA' } } } });
    expect(normalizedLegacyBg).not.toHaveProperty('background');
    expect(normalizedLegacyBg).not.toHaveProperty('workspaceBackgrounds');
    for (const input of [
      { version: 999, presets: [{ name: '未来主题' }] },
      { version: 2, customCss: 'body{}', presets: [{ name: '不支持的样式' }] },
      { name: '无效颜色', accentColor: 'red' },
      { name: '无效选项', corners: 'round' },
      { name: '自定义代码', customCss: 'body{}' },
      { name: '自定义配色', palette: { light: { unknown: '#ffffff' } } },
      { name: '无效配色', palette: { light: { panel: 'url(https://example.invalid)' } } },
      { name: '错误模式', palette: { system: { panel: '#ffffff' } } },
      { version: 2, presets: [] },
    ]) expect(() => readAppearancePresetImport(JSON.stringify(input))).toThrow();
  });

  it('指针倾斜角度与重量感按范围夹取、按步长吸附并持久化', () => {
    expect(normalizeAppearancePreferences({}).galleryPointerTiltAngle).toBe(7);
    expect(normalizeAppearancePreferences({}).galleryPointerTiltWeight).toBe(50);
    expect(normalizeAppearancePreferences({ galleryPointerTiltAngle: 99 }).galleryPointerTiltAngle).toBe(14);
    expect(normalizeAppearancePreferences({ galleryPointerTiltAngle: -5 }).galleryPointerTiltAngle).toBe(0);
    expect(normalizeAppearancePreferences({ galleryPointerTiltAngle: 3.4 }).galleryPointerTiltAngle).toBe(3);
    expect(normalizeAppearancePreferences({ galleryPointerTiltWeight: 1000 }).galleryPointerTiltWeight).toBe(100);
    expect(normalizeAppearancePreferences({ galleryPointerTiltWeight: 73 }).galleryPointerTiltWeight).toBe(75);
    expect(normalizeAppearancePreferences({ galleryPointerTiltAngle: 'nope', galleryPointerTiltWeight: null })).toMatchObject({ galleryPointerTiltAngle: 7, galleryPointerTiltWeight: 50 });
    saveAppearancePreferences({ ...DEFAULT_APPEARANCE_PREFERENCES, galleryPointerTiltAngle: 3, galleryPointerTiltWeight: 90 });
    expect(loadAppearancePreferences()).toMatchObject({ galleryPointerTiltAngle: 3, galleryPointerTiltWeight: 90 });
  });

  it('已选用默认预设且停留在旧晴空蓝时平滑升级为新版清风海蓝，不改动自定义色或其他预设', () => {
    const migrated = normalizeAppearancePreferences({
      ...BUILTIN_APPEARANCE_PRESET,
      activePresetId: BUILTIN_APPEARANCE_PRESET.id,
      accentColor: '#0ea5e9',
    });
    expect(migrated.accentColor).toBe('#0d8bf2');
    expect(appearanceMatchesPreset(migrated, BUILTIN_APPEARANCE_PRESET)).toBe(true);

    const customAccent = normalizeAppearancePreferences({
      ...BUILTIN_APPEARANCE_PRESET,
      activePresetId: BUILTIN_APPEARANCE_PRESET.id,
      accentColor: '#e11d48',
    });
    expect(customAccent.accentColor).toBe('#e11d48');

    const customPreset = normalizeAppearancePreferences({
      ...BUILTIN_APPEARANCE_PRESET,
      activePresetId: 'custom-sky',
      accentColor: '#0ea5e9',
    });
    expect(customPreset.accentColor).toBe('#0ea5e9');
  });

  it('旧版内置液态玻璃深海蓝暗色平滑升级为中性烟熏暗色，不覆盖用户自调暗色', () => {
    const legacyDarkPalette = {
      canvas: '#07182c',
      sidebar: '#0b2038',
      toolbar: '#0b2038',
      panel: '#10283f',
      text: '#edf6ff',
      mutedText: '#b1c9df',
      border: '#648ba8',
    };
    const legacyDarkDetails = {
      highlight: 0.22,
      borderOpacity: 0.24,
      controlShadow: 0.1,
      sidebarOpacity: 0.38,
      toolbarOpacity: 0.34,
      panelOpacity: 0.62,
      labEditorOpacity: 0.58,
    };
    const migrated = normalizeAppearancePreferences({
      activePresetId: 'builtin-cupertino-liquid-glass',
      palette: { dark: legacyDarkPalette },
      details: { material: 'glass', dark: legacyDarkDetails },
    });
    expect(migrated.palette?.dark).toEqual({
      canvas: '#0b0d12',
      sidebar: '#161a23',
      toolbar: '#161a23',
      panel: '#1c212c',
      text: '#f2f4f8',
      mutedText: '#9aa3b4',
      border: '#525b6d',
    });
    expect(migrated.details?.dark).toEqual({
      highlight: 0.14,
      borderOpacity: 0.24,
      controlShadow: 0.14,
      sidebarOpacity: 0.56,
      toolbarOpacity: 0.52,
      panelOpacity: 0.72,
      labEditorOpacity: 0.68,
    });

    const customized = normalizeAppearancePreferences({
      activePresetId: 'builtin-cupertino-liquid-glass',
      palette: { dark: { ...legacyDarkPalette, canvas: '#120824' } },
      details: { material: 'glass', dark: { ...legacyDarkDetails, highlight: 0.3 } },
    });
    expect(customized.palette?.dark?.canvas).toBe('#120824');
    expect(customized.details?.dark?.highlight).toBe(0.3);
  });
});
