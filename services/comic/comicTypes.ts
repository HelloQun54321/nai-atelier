import type { NAIParams } from '../../types';
import type { NaiNoiseSchedule } from '../naiNoiseSchedule';
import type { ComicSides } from './comicBleed.mjs';

export type ComicV5ModelId =
  | 'nai-diffusion-5-full'
  | 'nai-diffusion-5-full-medium'
  | 'nai-diffusion-5-curated';

/** 历史色彩模式字段，仅用于向后兼容读取旧草稿，不再参与提示词黑白强制改写。 */
export type ComicColorMode = 'color' | 'monochrome';

/** 单画布分格模式（历史 `ai-page` 在反序列化时统一迁移为 `manual`）。 */
export type ComicCreationMode = 'manual';

/** 2 档气泡方式：默认 clean-vector（后期矢量加气泡），ai-bubble 由 AI 直出气泡。 */
export type ComicDialogueMode = 'clean-vector' | 'ai-bubble';

export type ComicReadingDirection = 'rtl' | 'ltr';

export type ComicSliceMode = 'orthogonal' | 'diagonal';

export type ComicExportFormat = 'png' | 'webp';

export type ComicNewPageLayout = 'single-frame' | 'classic-4-121' | 'blank';

/** 本话出场角色（作品级共享角色表）。 */
export interface ComicBookCastMember {
  id: string;
  /** 来源角色库条目 ID（可选） */
  characterChainId?: string;
  /** 角色显示名 */
  label: string;
  /** 角色外貌/人设正向词 */
  prompt: string;
  /** 角色专属负面词（可选） */
  negativePrompt?: string;
}

/** 单部漫画作品的原稿规格（新建作品时确定，后续可在作品规格中调整并沿用到新建页）。 */
export interface ComicBookSpec {
  paperPresetId: string;
  width: number;
  height: number;
  creationMode: ComicCreationMode;
  /** 历史字段，仅用于向后兼容读取。 */
  colorMode?: ComicColorMode;
  dialogueMode: ComicDialogueMode;
  readingDirection: ComicReadingDirection;
  marginX: number;
  marginY: number;
  marginLinked: boolean;
  gutterX: number;
  gutterY: number;
  gutterLinked: boolean;
  borderWidth: number;
  borderColor: string;
  backgroundColor: string;
  defaultBubbleWritingMode: 'horizontal' | 'vertical';
  styleChainId?: string;
  globalBasePrompt?: string;
  globalNegativePrompt?: string;
  /** 本话出场角色表（旧作品缺省）。 */
  castMembers?: ComicBookCastMember[];
}

/** 快捷新建单页时的可选覆盖项。 */
export interface ComicNewPageOptions {
  layout?: ComicNewPageLayout;
  paperPresetId?: string;
}

export interface ComicStudioPreferences {
  /** 页边距（归一化 0..0.2，默认 0.04）。 */
  defaultMarginX: number;
  defaultMarginY: number;
  marginLinked: boolean;
  /** 默认格间距（像素 0..64）：gutterX 为竖缝（列间），gutterY 为横缝（行间）。 */
  defaultGutterX: number;
  defaultGutterY: number;
  gutterLinked: boolean;
  /** 阅读方向：默认日漫从右到左（rtl），可切从左到右（ltr）。 */
  readingDirection: ComicReadingDirection;
  /** 新画格默认边框粗细（px）与颜色、页面默认底色。 */
  defaultBorderWidth: number;
  defaultBorderColor: string;
  defaultBackgroundColor: string;
  /** 新建页默认画幅（'current' 表示沿用当前页）与初始分镜骨架。 */
  newPagePaperMode: 'current' | string;
  newPageLayout: ComicNewPageLayout;
  /** 画格智能辅助开关。 */
  constrainToMargins: boolean;
  showMarginGuides: boolean;
  linkedGutterResize: boolean;
  /** 加格或编辑画格松手时，重叠的兄弟普通画格按全局格间距自动收缩、变形或消除。 */
  autoAvoidPanels: boolean;
  allowFreeVertexEdit: boolean;
  /** 默认气泡文字方向。 */
  defaultBubbleWritingMode: 'horizontal' | 'vertical';
  /** 默认导出倍率与格式。 */
  exportScale: 1 | 2;
  exportFormat: ComicExportFormat;
}

export type ComicTool =
  | 'select'
  | 'draw-panel'
  | 'slice'
  | 'bubble'
  | 'text'
  | 'brush'
  | 'eraser'
  | 'eyedropper'
  | 'bubble-clean'
  | 'lama-erase';

export interface ComicPoint {
  /** 相对页面宽度的归一化坐标（0..1）。 */
  x: number;
  /** 相对页面高度的归一化坐标（0..1）。 */
  y: number;
}

export type ComicAnchorKind = 'character' | 'scene' | 'bubble' | 'inset';

/**
 * 漫画气泡形状（基于开源项目 jonigata/FramePlanner2 [MIT] 的专业日漫气泡引擎）。
 * 保留 oval / thought / caption 键名以兼容已保存的旧草稿。
 */
export type ComicBubbleShape =
  | 'soft'
  | 'oval'
  | 'rounded'
  | 'caption'
  | 'shout'
  | 'harsh'
  | 'thought'
  | 'ellipse-mind'
  | 'polygon'
  | 'concentration'
  | 'strokes'
  | 'double-strokes';

/**
 * 漫画嵌字字体 ID：支持内置 5 款 SIL OFL 1.1 开源漫画字体、本机导入的 custom-* 字体，
 * 以及旧草稿系统回退 ID。
 */
export type ComicFontFamily = string;

export type ComicExtensionMeta = Record<string, unknown>;

export interface ComicAnchor {
  id: string;
  kind: ComicAnchorKind;
  label: string;
  prompt: string;
  negativePrompt: string;
  /** 相对当前格（手动模式）或整页（AI 模式）的归一化坐标（0..1）。 */
  x: number;
  y: number;
  enabled: boolean;
  /** 仅新增且未手动移过的定位点可随同类新点让位，旧数据按手动处理。 */
  autoPosition?: boolean;
  bubbleShape?: ComicBubbleShape;
  bubbleText?: string;
  /** 可视化气泡锚点在画布上的实际尺寸与尾巴/排布（不再是盲点圆点）。 */
  bubbleWidth?: number;
  bubbleHeight?: number;
  bubbleTailX?: number;
  bubbleTailY?: number;
  bubbleWritingMode?: 'horizontal' | 'vertical';
  bubbleFontSize?: number;
  sourceCharacterId?: string;
  /** 关联的自定义素材 ID（例如自定义气泡/边框/道具素材）。 */
  customAssetId?: string;
  /** 针对本锚点的英文生图特征覆盖词（优先级高于素材库默认词与内置形状词）。 */
  aiPromptTags?: string;
  /** 针对本锚点的分镜语义说明。 */
  aiDescription?: string;
  /** 前向兼容扩展元数据。 */
  meta?: ComicExtensionMeta;
}

export interface ComicPanelImage {
  url: string;
  historyId?: string;
  width?: number;
  height?: number;
  /** 图内水平偏移（相对画格宽度的归一化偏移，0 表示居中）。 */
  offsetX: number;
  /** 图内垂直偏移（相对画格高度的归一化偏移，0 表示居中）。 */
  offsetY: number;
  /** 图内缩放倍率（1 = 刚好铺满画格）。 */
  scale: number;
}

export interface ComicPanel {
  id: string;
  name: string;
  /** 多边形顶点（顺时针，归一化页面坐标 0..1）。 */
  points: ComicPoint[];
  /** 围绕多边形包围盒中心的旋转角度（度）。 */
  rotation: number;
  zIndex: number;
  borderColor: string;
  borderWidth: number;
  backgroundColor: string;
  /** 出血格标记（用于模板转 AI 引导格与导出提示）。 */
  bleed?: boolean;
  /** 画中画叠框标记（叠在常规格上层，AI 硬锁时自动描白外边 + 黑内框）。 */
  inset?: boolean;
  prompt: string;
  negativePrompt: string;
  anchors: ComicAnchor[];
  useCoords: boolean;
  /** 仅本格的返修强度，缺省沿用默认值。 */
  redrawStrength?: number;
  /** 若用户手动覆盖了该格尺寸则记录；缺省按画格比例自动匹配 Opus 免费分辨率。 */
  customWidth?: number;
  customHeight?: number;
  image?: ComicPanelImage;
  locked?: boolean;
  customAssetId?: string;
  aiPromptTags?: string;
  aiDescription?: string;
  meta?: ComicExtensionMeta;
}

export interface ComicStroke {
  id: string;
  tool: 'brush' | 'eraser';
  color: string;
  /** 相对画布像素基准的线宽。 */
  size: number;
  opacity: number;
  points: ComicPoint[];
}

export interface ComicBubbleItem {
  id: string;
  shape: ComicBubbleShape;
  /** 关联的自定义气泡素材 ID（存在 customImageUrl 时以图片作为气泡底图）。 */
  customAssetId?: string;
  /** 自定义气泡图片 URL（透明底 PNG/WebP/SVG/GIF，支持 /api/assets/... 或临时 data: URL）。 */
  customImageUrl?: string;
  /** 仅水平/垂直翻转自定义气泡底图，不翻转气泡内文字。 */
  flipX?: boolean;
  flipY?: boolean;
  /** 自定义气泡文字安全区内边距（相对宽/高，默认 0.14）与中心偏移（-0.3..0.3，默认 0）。 */
  textInsetX?: number;
  textInsetY?: number;
  textOffsetX?: number;
  textOffsetY?: number;
  /** 包围盒中心（归一化页面坐标 0..1）。 */
  x: number;
  y: number;
  width: number;
  height: number;
  hasTail: boolean;
  /** 气泡尾巴尖端坐标（归一化页面坐标 0..1）。 */
  tailX: number;
  tailY: number;
  text: string;
  writingMode: 'horizontal' | 'vertical';
  fontFamily?: ComicFontFamily;
  fontSize: number;
  textColor: string;
  fillColor: string;
  strokeColor: string;
  strokeWidth: number;
  rotation: number;
  /** 已转换出的气泡定位点 ID：AI 出气泡模式下据此标记「已转为气泡定位」，原手工气泡仍保留供切回后期模式恢复。 */
  convertedAnchorId?: string;
  aiPromptTags?: string;
  aiDescription?: string;
  meta?: ComicExtensionMeta;
}

export interface ComicTextItem {
  id: string;
  x: number;
  y: number;
  /** 洗气泡时取得的内接区域（页面归一化坐标）。移动文字只改 x/y，原区域保持不动。 */
  fitBox?: { cx: number; cy: number; width: number; height: number };
  text: string;
  writingMode: 'horizontal' | 'vertical';
  fontFamily?: ComicFontFamily;
  fontSize: number;
  color: string;
  strokeColor: string;
  rotation: number;
  bold: boolean;
  customAssetId?: string;
  aiPromptTags?: string;
  aiDescription?: string;
  meta?: ComicExtensionMeta;
}

export type ComicStickerKind =
  | 'speedlines'
  | 'sweat'
  | 'anger'
  | 'sparkle'
  | 'exclamation'
  | 'question'
  | 'shock'
  | 'heart';

export interface ComicStickerItem {
  id: string;
  kind: ComicStickerKind;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  color: string;
  opacity: number;
  customAssetId?: string;
  aiPromptTags?: string;
  aiDescription?: string;
  meta?: ComicExtensionMeta;
}

export type ComicBlendMode =
  | 'normal'
  | 'multiply'
  | 'screen'
  | 'overlay'
  | 'darken'
  | 'lighten'
  | 'soft-light'
  | 'hard-light'
  | 'difference';

export interface ComicDrawingLayerData {
  id: string;
  strokes: ComicStroke[];
}

export interface ComicImageLayerItem {
  id: string;
  name: string;
  url: string;
  /** 关联的持久化自定义素材库 ID（临时单次图片图层为空）。 */
  assetId?: string;
  flipX?: boolean;
  flipY?: boolean;
  /** 拖拽四角缩放或调宽时是否保持原图比例（默认 true）。 */
  lockAspect?: boolean;
  naturalWidth?: number;
  naturalHeight?: number;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  /** 统一的自定义素材 ID 别名（与 assetId 并存，兼容各模块读取）。 */
  customAssetId?: string;
  aiPromptTags?: string;
  aiDescription?: string;
  meta?: ComicExtensionMeta;
}

export type ComicLayerNodeKind = 'panels' | 'drawing' | 'bubble' | 'text' | 'sticker' | 'image' | 'group';

/** PS 风格独立图层节点（支持不透明度、混合模式、拖拽排序、文件夹分组与显隐锁定）。 */
export interface ComicLayerNode {
  id: string;
  kind: ComicLayerNodeKind;
  /** 指向底层实体 ID（panels 固定为 'panels'；drawing/bubble/text/sticker/image 对应其 ID；group 无 refId）。 */
  refId?: string;
  name: string;
  visible: boolean;
  locked: boolean;
  /** 0..1 */
  opacity: number;
  blendMode: ComicBlendMode;
  /** 所属图层组 ID（顶层为 undefined）。 */
  parentId?: string;
  /** 仅 group 使用：文件夹是否展开。 */
  expanded?: boolean;
}

export type ComicLayerId = 'panels' | 'drawing' | 'bubbles' | 'stickers';

export interface ComicLayerConfig {
  visible: boolean;
  locked: boolean;
  order: number;
}

export type ComicLayerState = Record<ComicLayerId, ComicLayerConfig>;

export interface ComicPaperPreset {
  id: string;
  label: string;
  description: string;
  width: number;
  height: number;
}

export type ComicAiZoneSplitMode = 'auto' | 'single' | 'dual-vertical' | 'dual-horizontal';

export type ComicAiLayoutLockMode = 'infill' | 'txt2img';
export type ComicAiGutterStyle = 'white' | 'black-flashback';

export type ComicBreakoutRimMode = 'smart' | 'full' | 'none';

/** 透明前景与底页独立。所属画格删除后保留原 ID，待重新指派或撤销。 */
export type ComicActionPreview = 'page' | { panelId: string; danger?: boolean } | { breakoutId: string; danger?: boolean };

export interface ComicBreakoutLayer {
  /** 仅在重绘所属格时跳过这些角色定位点。 */
  excludeAnchorIdsOnRedraw?: string[];
  id: string;
  homePanelId: string;
  imageUrl: string;
  historyId?: string;
  /** 相对整页的中心坐标、等比缩放倍数和旋转角度。 */
  x: number;
  y: number;
  scale: number;
  rotation: number;
  rimMode: ComicBreakoutRimMode;
  rimWidthPx: number;
  allowBreakoutSides?: ComicSides;
  prompt: string;
  negativePrompt?: string;
  seed?: number;
  visible?: boolean;
}

/** 兼容旧草稿中的引导区域。与可独立编辑的透明前景分开保存。 */
export interface ComicBreakoutZone {
  id: string;
  label: string;
  /** 归一化页面矩形包围盒（0..1）。 */
  x: number;
  y: number;
  width: number;
  height: number;
  /** 可选前景微色调底色；缺省使用中性灰不偏色。 */
  tintColor?: string;
  /** 可选绑定的角色/物件锚点 ID。 */
  anchorId?: string;
}

export interface ComicAiGuidePanel {
  id: string;
  label: string;
  summary: string;
  /** 英文镜头/景别/环境光影词，会在生图时馈入该格对应锚点，确保构图与氛围连贯。 */
  visualNote?: string;
  /** 相对整页的半透明构图引导区包围盒（0..1）。 */
  x: number;
  y: number;
  width: number;
  height: number;
  /** 可选任意多边形顶点（支持斜切分镜，向后兼容旧矩形 x/y/width/height）。 */
  points?: ComicPoint[];
  /** 出血格：紧贴画布边不留外白边。 */
  bleed?: boolean;
  /** 出血格已被显式裁切出 points：points 已含让出的格缝，渲染时不再做贴边出血外扩。 */
  bleedCarved?: boolean;
  /** 画中画叠框：叠在普通格上层，先描 14px 白外边再描 5px 黑内框。 */
  inset?: boolean;
  /** 无框区域：手动与 AI 锁框底图均不描黑边框，仅留格缝与构图区。 */
  borderless?: boolean;
  borderWidth?: number;
  borderColor?: string;
  /** 格内预埋半透明放射速度线（#5c606b, opacity 0.55）。 */
  speedlines?: boolean;
  /** 可选格内自定义氛围底色；缺省使用中性灰 #b6b9c0（黑底回忆杀用 #6d7380）。 */
  fillColor?: string;
  customAssetId?: string;
  aiPromptTags?: string;
  aiDescription?: string;
  meta?: ComicExtensionMeta;
}

export interface ComicAiGeneratedPageImage {
  url: string;
  historyId?: string;
  width: number;
  height: number;
  zoneHistoryIds?: string[];
}

export interface ComicAiPagePlan {
  storyPrompt: string;
  targetPanelCount: number;
  castCharacterIds: string[];
  splitMode: ComicAiZoneSplitMode;
  layoutHint: string;
  guidePanels: ComicAiGuidePanel[];
  anchors: ComicAnchor[];
  generatedPageImage?: ComicAiGeneratedPageImage;
  /** 首次整页生成原图留底，局部重绘后可随时对比或一键恢复。 */
  originalGeneratedPageImage?: ComicAiGeneratedPageImage;
  /** 双区模式下分别保留区 1 / 区 2 已生成成图，支持单区重画与中途断点保留。 */
  zoneImages?: Partial<Record<'0' | '1', ComicAiGeneratedPageImage>>;
  showGuideOverlay: boolean;
  /** 版式锁定策略：默认 infill 精准局部重绘锁框，可切至 txt2img 自由构图（旧版 img2img 自动迁移为 infill）。 */
  layoutLockMode?: ComicAiLayoutLockMode;
  /** 精准锁框出图后自动用平滑矢量格缝与框线切齐外扩辅助边，默认开启。 */
  autoTrimFrames?: boolean;
  /** @deprecated 旧版图生图锁框强度字段，仅保留类型兼容，不再参与生图。 */
  layoutLockStrength?: number;
  /** 格缝风格：白底常规 或 黑底回忆杀。 */
  gutterStyle?: ComicAiGutterStyle;
  /** 在气泡锚点处自动在底图预挖纯白无噪点避让椭圆，防人物遮脸。 */
  carveBubbleHoles?: boolean;
  /** 将手绘图层粗色块草图投影进底图分镜格内作构图/光影引导。 */
  projectSketchLayer?: boolean;
  /** 将页面拟声词轻压进底图交由 V5 融画渲染成手绘笔触音效字。 */
  projectSfxText?: boolean;
  /** 整页统一环境/光照英文词（自动补进未写背景的格主锚点，杜绝双区光照割裂）。 */
  sceneAtmosphere?: string;
  /** 叠在分镜边框最上层的破格前景块列表。 */
  breakoutZones?: ComicBreakoutZone[];
  breakoutLayers?: ComicBreakoutLayer[];
}

export interface ComicPageDraft {
  version: 1;
  /** 可选扩展结构版本号（保留 version: 1 以完全兼容旧草稿与既有测试）。 */
  schemaVersion?: number;
  id: string;
  title: string;
  paperPresetId: string;
  width: number;
  height: number;
  backgroundColor: string;
  gutterPx: number;
  /** 独立竖缝（左右邻格间距，px）；缺省回退 gutterPx。 */
  gutterX?: number;
  /** 独立横缝（上下行间距，px）；缺省回退 gutterPx。 */
  gutterY?: number;
  /** 页面左右安全边距（归一化 0..0.2，缺省 0.04）。 */
  marginX?: number;
  /** 页面上下安全边距（归一化 0..0.2，缺省 0.04）。 */
  marginY?: number;
  /** 页面阅读方向（缺省跟工坊偏好，默认 rtl）。 */
  readingDirection?: ComicReadingDirection;
  creationMode: ComicCreationMode;
  dialogueMode: ComicDialogueMode;
  /** 仅在发送时附加色彩偏好，缺省跟随原提示词。 */
  colorPreference?: ComicColorMode;
  /** 历史字段，仅用于向后兼容读取。 */
  colorMode?: ComicColorMode;
  v5Model: ComicV5ModelId;
  styleChainId?: string;
  globalBasePrompt: string;
  globalNegativePrompt: string;
  /** 全页精准参考（画风页参考选择维护；V5 支持文生图使用）。 */
  characterReferences?: NAIParams['characterReferences'];
  /** 全页氛围参考；V5 系列当前未开放，先保留数据与请求接口。 */
  vibes?: NAIParams['vibes'];
  steps: number;
  scale: number;
  seed?: number;
  sampler: string;
  noiseSchedule: NaiNoiseSchedule;
  cfgRescale: number;
  variety: boolean;
  qualityPresetId: string;
  ucPresetId: string;
  panels: ComicPanel[];
  aiPage: ComicAiPagePlan;
  strokes: ComicStroke[];
  bubbles: ComicBubbleItem[];
  texts: ComicTextItem[];
  stickers: ComicStickerItem[];
  /** 多手绘图层数据（旧版 strokes 自动迁移进首个手绘图层）。 */
  drawingLayers?: ComicDrawingLayerData[];
  /** 导入的独立图片图层（支持网点/参考/叠加特效图）。 */
  imageLayers?: ComicImageLayerItem[];
  /** PS 风格真实图层栈（数组顺序 = 从底到顶渲染顺序；面板展示按 PS 习惯从顶到底倒序显示）。 */
  layerStack?: ComicLayerNode[];
  layers: ComicLayerState;
  snapEnabled: boolean;
  updatedAt: number;
  customAssetId?: string;
  aiPromptTags?: string;
  aiDescription?: string;
  meta?: ComicExtensionMeta;
}

export type ComicSelection =
  | { kind: 'panel'; id: string }
  | { kind: 'guide-panel'; id: string }
  | { kind: 'ai-anchor'; id: string }
  | { kind: 'panel-anchor'; panelId: string; id: string }
  | { kind: 'breakout-zone'; id: string }
  | { kind: 'breakout'; id: string }
  | { kind: 'bubble'; id: string }
  | { kind: 'text'; id: string }
  | { kind: 'sticker'; id: string }
  | { kind: 'image'; id: string }
  | { kind: 'drawing'; id: string }
  | { kind: 'group'; id: string }
  | null;

/** 受控整页生图回执（前后端共用的 Agent 漫画单页生成结果协议）。 */
export interface ComicAgentGeneratePageResult {
  ok: boolean;
  outcome?: 'completed' | 'cancelled' | 'blocked' | 'failed';
  requestId?: string;
  pageId: string;
  bookId?: string;
  pageNumber?: number;
  layoutLockMode?: ComicAiLayoutLockMode;
  operation?: 'inpaint' | 'text-to-image';
  zoneCount?: number;
  estimatedCost?: number;
  historyId?: string;
  historyIds?: string[];
  finalImage?: { url: string; width: number; height: number };
  error?: string;
}
