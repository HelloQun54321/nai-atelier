export type ExportCategory =
  | 'images-generated'
  | 'images-favorites'
  | 'images-roll'
  | 'images-postprocess'
  | 'images-covers'
  | 'comic'
  | 'presets'
  | 'backups';

/** 方案 1：按内容大类分 4 个顶层文件夹，图片下按来源细分，避免所有导出堆在根目录。 */
export const EXPORT_CATEGORY_DIRS: Record<ExportCategory, string> = {
  'images-generated': '图片/生成',
  'images-favorites': '图片/收藏',
  'images-roll': '图片/Roll',
  'images-postprocess': '图片/后处理',
  'images-covers': '图片/封面与素材',
  comic: '漫画',
  presets: '参考与预设',
  backups: '备份与日志',
};

export const EXPORT_TOP_LEVEL_SUMMARY = '图片 / 漫画 / 参考与预设 / 备份与日志';

export const EXPORT_ORGANIZE_STORAGE_KEY = 'nai_export_organize_by_category';

export function readCachedExportOrganize(): boolean {
  try {
    const raw = localStorage.getItem(EXPORT_ORGANIZE_STORAGE_KEY);
    return raw === 'false' ? false : true;
  } catch {
    return true;
  }
}

export function writeCachedExportOrganize(enabled: boolean): void {
  try {
    localStorage.setItem(EXPORT_ORGANIZE_STORAGE_KEY, enabled ? 'true' : 'false');
  } catch {
    /* 隐私模式或无存储环境忽略缓存写入 */
  }
}

/**
 * 仅依据具有明确工坊特征的扩展名或前缀兜底推断大类；
 * 通用名称（如普通测试文件 `x.json` / `work.png`）不猜测，返回 undefined。
 */
export function inferExportCategoryFromFilename(filename: string): ExportCategory | undefined {
  const name = String(filename || '').trim();
  if (!name) return undefined;
  const lower = name.toLowerCase();
  if (lower.endsWith('.comic.json')) return 'comic';
  if (lower.endsWith('.naia') || lower.endsWith('.naiv4vibe') || lower.endsWith('.naiv4vibebundle')) return 'presets';
  if (lower.startsWith('nai-agent-log-') || lower.startsWith('creation-footprint-') || lower === 'npm-bridge.zip') return 'backups';
  if (lower.startsWith('director_') || lower.startsWith('upscaled_') || /^nai-[^/\\]+-mask\.png$/i.test(name)) return 'images-postprocess';
  if (lower.startsWith('roll-')) return 'images-roll';
  if (/^nai-\d{4}-\d{2}-\d{2}-\d{2}-\d{2}-\d{2}/i.test(name)) return 'images-generated';
  return undefined;
}

/** 结合收藏来源类型与文件名推断单图下载分类。 */
export function inferExportCategoryFromSource(sourceType?: string, filename?: string): ExportCategory {
  const fromName = filename ? inferExportCategoryFromFilename(filename) : undefined;
  if (fromName) return fromName;
  switch (sourceType) {
    case 'history':
      return 'images-generated';
    case 'chain':
    case 'character':
    case 'danbooru':
    case 'pixiv':
    case 'aitag':
    case 'codex':
    case 'prompt-library':
      return 'images-covers';
    default:
      return 'images-generated';
  }
}

/** 规范拼接两段相对目录，忽略空段与多余斜杠。 */
export function combineExportRelativeDir(...parts: Array<string | undefined>): string {
  const segments: string[] = [];
  for (const part of parts) {
    if (!part) continue;
    for (const seg of part.split(/[\\/]+/)) {
      const trimmed = seg.trim();
      if (trimmed) segments.push(trimmed);
    }
  }
  return segments.join('/');
}

/** 计算最终落盘相对子目录：关闭按类型分文件夹时仅保留显式传入的 relativeDir（如日期子目录）。 */
export function resolveExportRelativeDir(options: {
  category?: ExportCategory;
  relativeDir?: string;
  filename?: string;
  organizeByCategory: boolean;
}): string {
  const explicitSubdir = options.relativeDir ? combineExportRelativeDir(options.relativeDir) : '';
  if (!options.organizeByCategory) return explicitSubdir;
  const resolvedCategory = options.category ?? (options.filename ? inferExportCategoryFromFilename(options.filename) : undefined);
  const categoryDir = resolvedCategory ? EXPORT_CATEGORY_DIRS[resolvedCategory] : '';
  return combineExportRelativeDir(categoryDir, explicitSubdir);
}

/** 生成本地时区的统一时间戳（YYYY-MM-DD-HH-mm-ss），与历史下载文件名对齐。 */
export function formatLocalExportStamp(timestamp = Date.now()): string {
  const date = new Date(timestamp);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}-${pad(date.getHours())}-${pad(date.getMinutes())}-${pad(date.getSeconds())}`;
}
