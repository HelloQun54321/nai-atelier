
// Core Data Models

export type UserRole = 'admin' | 'vip' | 'user' | 'guest';

export interface User {
  id: string;
  username: string;
  role: UserRole;
  createdAt: number;
}

export interface PromptModule {
  id: string;
  name: string;
  content: string;
  isActive: boolean; // For testing toggle
  position?: 'pre' | 'post'; // New: Order control
  group?: string; // New: Group for mutual exclusion (N choose 1)
}

/** 角色分栏内容：与全局四类内容同名；prompt 保留为手动补充正文。 */
export interface CharacterSectionContent {
  [key: `directory:${string}`]: string | undefined;
  [key: `purpose:${string}`]: string | undefined;
  [key: `custom:${string}`]: string | undefined;
  appearance?: string;
  wardrobe?: string;
  pose?: string;
  expression?: string;
}

export interface CharacterParams {
  id: string;
  /** 角色名；从角色库引用、新建固化或自动识别时写入，缺省显示为「角色 N」。 */
  name?: string;
  /** 标记当前 name 是否由词库角色 Tag 自动识别生成，便于换词自动更新且不覆盖手动改名。 */
  autoNamed?: boolean;
  enabled?: boolean; // 临时停用不删除内容；旧资料未记录时默认启用
  /** 实验室上锁：导入或重置时保留此角色不被覆盖或删除，不影响手动编辑与出图。 */
  locked?: boolean;
  prompt: string;
  negativePrompt?: string; // New: Per-character negative prompt
  x: number; // 0.0 to 1.0
  y: number; // 0.0 to 1.0
  /** 分栏内容（本机角色分类模型）。存在时与 prompt 编译成实际请求正文，编辑区仍按分栏显示。 */
  sections?: CharacterSectionContent;
  /** 每栏的内容负面，编译成角色负面；与风格全局负面无关。 */
  sectionNegatives?: Partial<Record<keyof CharacterSectionContent, string>>;
  /** 每栏来源快照（条目 id / 名称 / 约束备注 / 来源），只用于展示与还原，不进入请求。 */
  sectionMeta?: Partial<Record<keyof CharacterSectionContent, PromptSectionSource>>;
}

export interface VibeEncodingVariant {
  id: string;
  /** Unknown imported model identifiers are retained for future compatibility. */
  model: 'nai-diffusion-4-5-full' | (string & {});
  modelKey: 'v4-5full' | (string & {});
  informationExtracted: number;
  /** 纯编码可能没有已知提取参数；旧记录缺省为已知。 */
  informationKnown?: boolean;
  parameters?: Record<string, unknown> | null;
  encodingHash: string;
  createdAt: number;
}

export interface VibeSelection {
  vibeId: string;
  vibeName?: string;
  encodingId: string;
  informationExtracted: number;
  informationKnown?: boolean;
  strength: number;
  effectiveStrength?: number;
}

export interface VibeAsset {
  id: string;
  name: string;
  sourceHash: string;
  originalImageUrl?: string;
  thumbnailUrl?: string;
  hasOriginal: boolean;
  sourceType?: 'image' | 'encoding';
  defaultStrength: number;
  encodings: VibeEncodingVariant[];
  archived: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface VibeGroup {
  id: string;
  name: string;
  slots: VibeSelection[];
  normalizeStrengths: boolean;
  createdAt: number;
  updatedAt: number;
}

/** A reusable source image for NovelAI Precise/Character Reference. */
export interface CharacterReferenceAsset {
  id: string;
  name: string;
  sourceHash: string;
  originalImageUrl: string;
  thumbnailUrl: string;
  defaultStrength: number;
  defaultFidelity: number;
  archived: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface CharacterReferenceSelection {
  assetId: string;
  assetName?: string;
  /** 与官方 Precise Reference 的 Description 一致：角色／画风／服装／角色与画风／差异。 */
  type: 'character' | 'style' | 'costume' | 'character_style' | 'delta';
  /** V5「优先同款服装」开关：角色默认 false，角色与画风默认 true。 */
  preferSameOutfit?: boolean;
  strength: number;
  fidelity: number;
  informationExtracted?: number;
}

/** 分享者声明的来源信息，不代表已核验的作者身份。 */
export interface StyleBundleSource {
  author: string;
  sourceUrl: string;
  note: string;
}

export interface NAIParams {
  /** NovelAI 模型标识，缺省 V4.5 Full（注册表见 services/naiModels.ts）。 */
  model?: string;
  width: number;
  height: number;
  steps: number;
  scale: number; // CFG Scale
  sampler: string;
  /** 噪声调度；缺省按 karras，旧资料不迁移。 */
  noiseSchedule?: import('./services/naiNoiseSchedule').NaiNoiseSchedule;
  seed?: number;
  // NovelAI 质量/UC 预设：新数据保存 ID，旧数据仍读取下面两个兼容字段。
  qualityPresetId?: string;
  ucPresetId?: string;
  // Legacy UI fields
  qualityToggle?: boolean; // Default true
  ucPreset?: number; // 0: Heavy, 1: Light, 2: Furry, 3: Human, 4: None
  characters?: CharacterParams[]; // Multi-character support

  // New Features
  useCoords?: boolean; // true = Manual Coords, false = AI's Choice
  variety?: boolean; // Variety+ (controlled via skip_cfg_above_sigma)
  cfgRescale?: number; // Prompt Guidance Rescale (0.0 - 1.0)
  /** 仅支持 Alpha 输出的模型生效；保存到风格串与生成历史。 */
  transparent?: boolean;
  /** 透明背景标签权重，0.1～3.0；旧数据缺省普通权重或沿用已有加权标签。 */
  transparentWeight?: number;
  /** Alpha 默认使用 Straight，适合网页、图像编辑与普通素材工作流。 */
  alphaMode?: 'straight' | 'premultiplied';
  vibes?: {
    enabled: boolean;
    sourceGroupId?: string;
    sourceGroupName?: string;
    normalizeStrengths: boolean;
    slots: VibeSelection[];
    /** 外部 PNG 的已有编码，取用时免费落入本地资料库，浏览解析不产生写入。 */
    embedded?: { model: string; encodings: string[]; strengths: number[]; information?: number[] };
  };
  characterReferences?: {
    enabled: boolean;
    slots: CharacterReferenceSelection[];
  };
  /**
   * 提示词分栏（人物 / 服饰 / 姿势 / 补充）的原文。
   * 合并结果仍写入 PromptChain.variableValues.subject，这里只用于回填各栏；旧数据没有该字段。
   */
  _promptSections?: PromptSections;
  /** 仅记录桌面网关发往上游出口到收齐最终图片的毫秒耗时，不发送到 NovelAI。 */
  _local_generation_duration_ms?: number;
  /** 分类编辑的分区顺序与用户追加的栏。不影响未打开分类时的整段正文。 */
  _labSectionLayout?: import('./services/labSections').LabSectionLayout;
  /** 角色词库个人覆写的原始完整 Tag，缺省旧记录仍按 basePrompt 识别。 */
  _characterCatalogTag?: string;
  _promptLibraryPurposes?: import('./services/promptPurposes.mjs').PromptPurposeId[];
  /** 提示词片段的目录归属；只供本地资料整理。 */
  _promptLibraryDirectoryIds?: string[];
  /** 风格串分享来源快照，不进入 NovelAI 生成请求；再次分享时保留。 */
  _styleBundleSources?: StyleBundleSource[];
}

/** 实验室提示词分栏原文；缺省或全为空表示尚未使用分栏（旧数据）。 */
/** 一栏内容的来源快照（追溯用，不进入请求）。 */
export interface PromptSectionSource {
  entryId?: string;
  entryName?: string;
  notes?: string;
  /** library = 从词库选入；roll = 一键 Roll 填入；manual = 手动填写 */
  source?: string;
  directoryId?: string;
  directoryName?: string;
  directoryPath?: string[];
  purposes?: string[];
  /** 选入时用的应用模式 */
  mode?: 'replace' | 'append' | 'fill-missing';
}

export interface PromptSections {
  [key: `directory:${string}`]: string | undefined;
  [key: `purpose:${string}`]: string | undefined;
  [key: `custom:${string}`]: string | undefined;
  appearance?: string;
  wardrobe?: string;
  pose?: string;
  /** 场景环境（独立栏位；早期版本并进 extra） */
  scene?: string;
  /** 镜头画面（独立栏位；早期版本并进 extra） */
  camera?: string;
  extra?: string;
  /** 全局画面呈现形式，独立于画风与固定用途。 */
  presentation?: string;
  /** 每栏的来源快照，键与上面各栏一致；只用于界面追溯 */
  sectionMeta?: Record<string, PromptSectionSource>;
  /** 每栏的内容负面（与上面各栏同名键）；只属于这一栏的内容，不混进风格全局负面 */
  sectionNegatives?: Record<string, string>;
}

export type ImageEditOperation = 'image-to-image' | 'inpaint' | 'outpaint';
export type ImageToImageSizeMode = 'original' | 'free' | 'custom';
export type GenerationMode = 'text-to-image' | ImageEditOperation;
/** 历史／灵感来源保留旧草稿与历史记录兼容；新底图入口使用上传、最新结果、剪贴板、新建画布与导演工具。 */
export type ImageEditBaseImageSource = 'generated' | 'history' | 'upload' | 'inspiration' | 'clipboard' | 'canvas' | 'director';

export interface ImageEditCanvasExpansion {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface ImageEditMetadata {
  operation: ImageEditOperation;
  parentHistoryId?: string;
  baseImageSource?: ImageEditBaseImageSource;
  strength?: number;
  noise?: number;
  colorCorrect?: boolean;
  /** 旧版本把完整蒙版 Base64 直接写进历史；新记录只通过独立资产读取。 */
  maskData?: string;
  maskInverted?: boolean;
  focused?: boolean;
  minimumContextArea?: number;
  focusedArea?: { x: number; y: number; width: number; height: number };
  contextArea?: number;
  canvasExpansion?: ImageEditCanvasExpansion;
  requestWidth?: number;
  requestHeight?: number;
  fullSizeMask?: boolean;
  maskAvailable?: boolean;
  estimatedCost?: number;
  /** @deprecated 旧记录字段；读取时按 estimatedCost 兼容。新记录不得写入。 */
  actualCost?: number;
  settlementStatus?: 'estimated' | 'synced' | 'unknown';
  keyHash?: string;
  promptSource?: 'current' | 'style-only' | 'history' | 'custom';
}

export type LabSectionLockKey = 'positive' | 'negative' | 'references' | 'params';

/** 实验室各模式的板块锁：防导入与重置覆盖，不影响手动编辑；角色锁独立挂在每个 CharacterParams.locked 上。 */
export interface LabSectionLocks {
  positive?: boolean;
  negative?: boolean;
  references?: boolean;
  params?: boolean;
}

export interface LabImageEditDraft {
  prompt: string;
  negativePrompt: string;
  params: NAIParams;
  locks?: LabSectionLocks;
  imageToImageSizeMode?: ImageToImageSizeMode;
  baseImageRef?: string;
  baseImageSource?: ImageEditBaseImageSource;
  parentHistoryId?: string;
  maskRef?: string;
  strength: number;
  noise: number;
  colorCorrect?: boolean;
  brushSize: number;
  focused: boolean;
  /** Focused Inpainting 的官方上下文像素值（32–96，旧版 0–1 值会在读取时转换）。 */
  minimumContextArea: number;
    expansion: ImageEditCanvasExpansion;
    /** 待调整的扩展量与已应用画布分开保存；baseImageRef 始终指向本轮原图。 */
    appliedExpansion?: ImageEditCanvasExpansion;
    outpaintRatioId?: string;
  focusedRect?: { x: number; y: number; width: number; height: number };
  promptSource: 'current' | 'style-only' | 'history' | 'custom';
  /** 最近一次生成结果的工作区资产引用；历史导航不得覆盖它。 */
  resultImageRef?: string;
}

/** 只存历史编号。null 表示用户保留底图但主动另起一条轨迹。 */
export type LabTrajectoryOrigins = Partial<Record<GenerationMode, string | null>>;

export interface LabWorkspaceSession {
  trajectoryOrigins?: LabTrajectoryOrigins;
  version: 1;
  activeMode: GenerationMode;
  textToImage: {
    basePrompt: string;
    subjectPrompt: string;
    negativePrompt: string;
    params: NAIParams;
    activeModules: Record<string, boolean>;
    locks?: LabSectionLocks;
  };
  edits: Record<ImageEditOperation, LabImageEditDraft>;
  updatedAt: number;
}

export interface PromptAgentGenerationResult {
  success: boolean;
  historyId?: string;
  historySaved: boolean;
  outcome?: 'succeeded' | 'cancelled' | 'blocked' | 'failed';
  code?: string;
  error?: string;
  requestedCount?: number;
  completedCount?: number;
  historyIds?: string[];
}

export interface PromptAgentDraft {
  target?: { chainId: string; name?: string; mode: 'text-to-image' | 'image-to-image' | 'inpaint' | 'outpaint'; fingerprint: string };
  editContext?: {
    baseImageAvailable: boolean;
    maskAvailable: boolean;
    strength: number;
    noise: number;
    focused: boolean;
    colorCorrect?: boolean;
    minimumContextArea?: number;
    imageToImageSizeMode?: 'original' | 'free' | 'custom';
    outpaintRatioId?: string;
    promptSource?: string;
    baseImageSource?: string;
    parentHistoryId?: string;
    maskInverted?: boolean;
  };
  sectionLocks?: { positive?: boolean; negative?: boolean; references?: boolean; params?: boolean };
  forceFreeResolution?: boolean;
  forceEmptySeed?: boolean;
  basePrompt: string;
  subjectPrompt: string;
  negativePrompt: string;
  modules: PromptModule[];
  params: NAIParams;
}

export type PromptAgentAction =
  | { kind: 'reuse_history'; patch: { historyId: string } }
  | { kind: 'update_prompts'; patch: Partial<Pick<PromptAgentDraft, 'basePrompt' | 'subjectPrompt' | 'negativePrompt'>> }
  | { kind: 'set_modules'; patch: { modules: PromptModule[] } }
  | { kind: 'set_characters'; patch: { characters: CharacterParams[] } }
  | { kind: 'set_character_references'; patch: { characterReferences: NAIParams['characterReferences']; vibes?: NAIParams['vibes'] } }
  | { kind: 'set_params'; patch: { params: NAIParams; editContext?: PromptAgentDraft['editContext'] } }
  | { kind: 'set_vibes'; patch: { vibes: NAIParams['vibes'] } }
  | { kind: 'request_generation'; patch: { reason?: string; requestId?: string; count?: number; placement?: 'end' | 'next' } }
  | { kind: 'set_client_preferences'; patch: Record<string, unknown> & { themeMode?: 'light' | 'dark' | 'system'; safeMode?: boolean; safeModeStartup?: boolean; imageLayout?: 'masonry' | 'portrait' | 'square'; imageColumns?: 'auto' | 1 | 2 | 3; mobileCacheLimit?: 0 | 25 | 50 | 100 } }
  | { kind: 'manage_artist_favorite'; patch: { name: string; favorite: boolean } }
  | { kind: 'navigate_view'; patch: { view: 'list' | 'characters' | 'content-library' | 'prompts' | 'content-roll' | 'content-roll-library' | 'library' | 'aitag' | 'danbooru' | 'pixiv' | 'codex' | 'inspiration' | 'history' | 'footprint' | 'playground' | 'comic' | 'roll'; id?: string } }
  | { kind: 'request_project_action'; patch: { action: string; resourceId?: string; title: string; consequence: string; payload?: Record<string, unknown>; requestId?: string } };

export type ChainType = 'style' | 'character' | 'appearance' | 'wardrobe' | 'pose' | 'expression' | 'scene' | 'camera' | 'preset';

// Flattened Chain Structure (No more separate versions table)
export interface PromptChain {
  id: string;
  userId: string; // Owner
  username?: string; // Owner display name
  type: ChainType; // New: Distinguish between Style (Artist) and Character chains
  name: string;
  description: string;
  tags: string[];
  previewImage?: string; // Base64 or URL
  coverHistoryId?: string; // 风格串封面的原始成图，独立封面没有此字段

  // Prompt Data (Formerly in Version)
  basePrompt: string;
  negativePrompt: string;
  modules: PromptModule[];
  params: NAIParams;

  // New: Persist variable inputs (Now used for the single Subject/Variable prompt)
  variableValues?: Record<string, string>;

  guestHidden?: boolean; // 游客不可见标记，默认 false

  createdAt: number;
  updatedAt: number;
}

// Inspiration Gallery Types
export type InspirationSourceType = 'history' | 'aitag' | 'danbooru' | 'pixiv' | 'codex' | 'codex-community' | 'upload' | 'agent' | 'artist' | 'character' | 'chain' | 'other';

export interface InspirationBoard {
  id: string;
  userId: string;
  name: string;
  parentId?: string | null;
  color?: string;
  sortOrder: number;
  createdAt: number;
  updatedAt: number;
}

export interface Inspiration {
  id: string;
  userId: string; // Owner
  username?: string;
  title: string;
  imageUrl: string; // Base64 Data URI
  prompt: string;
  negativePrompt?: string;
  params?: Partial<NAIParams>; // 仅保存已记录的生成参数（含 characters），兼容缺少字段的来源与旧数据
  boardId?: string;
  boardIds?: string[];
  notes?: string;
  tags?: string[];
  sourceType?: InspirationSourceType;
  sourceId?: string;
  sourceUrl?: string;
  rating?: number;
  isPinned?: boolean;
  archived?: boolean;
  lastUsedAt?: number;
  useCount?: number;
  parentId?: string;
  analysis?: Record<string, unknown>;
  createdAt: number;
  updatedAt?: number;
}

export type InspirationUpdates = Partial<Inspiration> & { addBoardIds?: string[]; removeBoardIds?: string[] };

/** 实验室创作轨迹只引用历史或独立封面，不保存图片、密钥或另一份配方。 */
export interface LabTrajectoryLink {
  groupId: string;
  /** 断开时保留原父图供重新连接，底图引用始终独立。 */
  detached?: boolean;
  /** 仅当成图实际大小与生成配置不同，另记本次选择的宽高。 */
  recipeSize?: [number, number];
  parentId?: string;
  assistant?: boolean;
  /** 区分无历史来源的上传底图和不同蒙版，不含图片原文。 */
  baseMark?: string;
  maskMark?: string;
}

// Local Generation History Item
export interface LocalGenItem {
  trajectory?: LabTrajectoryLink;
  id: string;
  imageUrl: string; // Base64
  isFavorite?: boolean;
  favoriteAt?: number;
  prompt: string;
  negativePrompt?: string;
  params: NAIParams;
  /** Generation-time prompt structure, used to restore a history image without mixing style and subject text. */
  basePrompt?: string;
  subjectPrompt?: string;
  modules?: PromptModule[];
  sourceChainId?: string;
  sourceChainName?: string;
  sourceChainType?: ChainType | 'playground' | 'comic';
  edit?: ImageEditMetadata;
  /** 上游出口生图耗时（毫秒），仅统计发往出口到收齐最终图片的阶段。 */
  generationDurationMs?: number;
  createdAt: number;
}

// --- 使用统计相关类型 ---

// 访问日志
// Global Env Type for Cloudflare/Runtime injection
declare global {
  interface Window {
    ENV?: {
      MASTER_KEY?: string; // Legacy, kept for typing compatibility if needed
    };
  }
}
