import { api } from './api';

export type UsageRange = '7' | '30' | '365' | 'all' | 'month';

export interface UsageTotals {
  images: number;
  activeDays: number;
  favoriteImages: number;
  firstAt: number | null;
  lastAt: number | null;
  currentStreak: number;
}

export interface UsageDailyPoint { date: string; images: number; }
export interface UsageChainRow { id: string; name: string; images: number; lastAt: number; }
export interface UsageArtistRow { name: string; images: number; lastAt: number; }
export interface UsageCharacterRow { id: string; name: string; images: number; lastAt: number; }
export interface UsageTagRow { name: string; images: number; }
export interface UsageSlotRow { images: number; slots: number; }
export interface UsageModelRow { model: string; images: number; }
export interface UsageSizeRow { width: number; height: number; images: number; }
export interface UsageStepsRow { steps: number; images: number; }
export interface UsageOperationRow { operation: string; images: number; }

export interface UsageStats {
  totals: UsageTotals;
  daily: UsageDailyPoint[];
  chains: UsageChainRow[];
  artists: UsageArtistRow[];
  characters: UsageCharacterRow[];
  tags: UsageTagRow[];
  characterUsage: UsageSlotRow;
  vibeUsage: UsageSlotRow;
  referenceUsage: UsageSlotRow;
  models: UsageModelRow[];
  sizes: UsageSizeRow[];
  steps: UsageStepsRow[];
  operations: UsageOperationRow[];
  uniqueChains: number;
  uniqueArtists: number;
  uniqueCharacters: number;
  artistScan: { scanned: number; truncated: boolean };
  generatedAt: number;
}

/** 足迹只需要计数和日期，不加载配方、参考编码或图片配置。 */
export interface UsageAssets {
  roll?: { id: string; name: string; archived?: boolean; updatedAt: number;
    candidates: { createdAt: number; savedChainId?: string; archived?: boolean }[];
    rounds: { createdAt: number }[] }[];
  vibes?: { createdAt: number; encodings: { model: string; createdAt: number }[] }[];
  vibeGroups?: { createdAt: number }[];
}

export const getUsageAssets = async (signal?: AbortSignal): Promise<UsageAssets> => {
  const payload = await api.get('/local-usage/assets', { cache: 'no-store', signal }) as UsageAssets | null;
  return {
    roll: Array.isArray(payload?.roll) ? payload.roll : undefined,
    vibes: Array.isArray(payload?.vibes) ? payload.vibes : undefined,
    vibeGroups: Array.isArray(payload?.vibeGroups) ? payload.vibeGroups : undefined,
  };
};

/** 足迹里的一张作品：只带定位与展示所需字段，不含提示词。 */
export interface FootprintShot { id: string; imageUrl: string; createdAt: number; favorite: boolean; width?: number; height?: number; }
export interface FootprintDayShots { date: string; images: number; shots: FootprintShot[]; }
export interface FootprintGallery {
  /** 本期精选：收藏优先，其次最新。 */
  highlights: FootprintShot[];
  /** 每个活跃日的封面；周视图每日最多 6 张。 */
  days: { date: string; shots: FootprintShot[] }[];
  months: { month: string; cover: FootprintShot }[];
  peak: FootprintDayShots | null;
  /** 周一起 7 行 × 24 小时的作品数。 */
  rhythm: number[][];
  chains: { key: string; shots: FootprintShot[] }[];
  artists: { name: string; shot: FootprintShot }[];
  characters: { name: string; shot: FootprintShot }[];
  tags: { name: string; shot: FootprintShot }[];
  /** 全部保留作品中的第 N 张。 */
  milestones: { index: number; shot: FootprintShot }[];
  memory: { date: string; yearsAgo: number; shots: FootprintShot[] } | null;
  total: number;
}

const emptyRhythm = () => Array.from({ length: 7 }, () => Array.from({ length: 24 }, () => 0));

export const getFootprintGallery = async (bounds: { start: number; end: number }, signal?: AbortSignal): Promise<FootprintGallery> => {
  const params = new URLSearchParams({ from: String(bounds.start), to: String(bounds.end), tzOffset: String(-new Date().getTimezoneOffset()), now: String(Date.now()) });
  const payload = await api.get(`/local-history/footprint-gallery?${params.toString()}`, { cache: 'no-store', signal }) as Partial<FootprintGallery> | null;
  const list = <T,>(value: unknown): T[] => Array.isArray(value) ? value as T[] : [];
  const rhythm = Array.isArray(payload?.rhythm) && payload.rhythm.length === 7 ? payload.rhythm.map(row => Array.from({ length: 24 }, (_, hour) => Number(row?.[hour]) || 0)) : emptyRhythm();
  return {
    highlights: list(payload?.highlights),
    days: list(payload?.days),
    months: list(payload?.months),
    peak: payload?.peak && Array.isArray(payload.peak.shots) ? payload.peak : null,
    rhythm,
    chains: list(payload?.chains),
    artists: list(payload?.artists),
    characters: list(payload?.characters),
    tags: list(payload?.tags),
    milestones: list(payload?.milestones),
    memory: payload?.memory && Array.isArray(payload.memory.shots) && payload.memory.shots.length ? payload.memory : null,
    total: Number(payload?.total) || 0,
  };
};

/** 选中某天时的胶片：复用历史分页接口，只取展示字段，排除画师样张。 */
export const getFootprintDayShots = async (bounds: { start: number; end: number }, signal?: AbortSignal): Promise<FootprintShot[]> => {
  const params = new URLSearchParams({ from: String(bounds.start), to: String(bounds.end), page: '0', pageSize: '24', includeCount: '0' });
  const payload = await api.get(`/local-history?${params.toString()}`, { cache: 'no-store', signal }) as { items?: Array<Record<string, any>> } | null;
  return (Array.isArray(payload?.items) ? payload.items : [])
    .filter(item => typeof item?.id === 'string' && typeof item.imageUrl === 'string' && !String(item.sourceChainId || '').startsWith('artist-sample:'))
    .slice(0, 12)
    .map(item => ({
      id: item.id, imageUrl: item.imageUrl, createdAt: Number(item.createdAt) || 0, favorite: Boolean(item.isFavorite),
      ...(Number(item.params?.width) > 0 && Number(item.params?.height) > 0 ? { width: Number(item.params.width), height: Number(item.params.height) } : {}),
    }));
};

const count = (value: unknown) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
};
const rows = <T,>(value: unknown): T[] => Array.isArray(value) ? value as T[] : [];

/** 只读取本地历史聚合；页面切换时由调用方中止，不缓存过期统计。 */
export const getUsageStats = async (range: UsageRange, signal?: AbortSignal, month?: string, year?: string, bounds?: { start: number; end: number }): Promise<UsageStats> => {
  const tzOffset = -new Date().getTimezoneOffset();
  const params = new URLSearchParams({ days: range, tzOffset: String(tzOffset) });
  if (range === 'month' && month) params.set('month', month);
  if (year) params.set('year', year);
  if (bounds) { params.set('from', String(bounds.start)); params.set('to', String(bounds.end)); }
  const payload = await api.get(`/local-history/stats?${params.toString()}`, { cache: 'no-store', signal }) as Partial<UsageStats> | null;
  const totals = payload?.totals;
  return {
    totals: {
      images: count(totals?.images),
      activeDays: count(totals?.activeDays),
      favoriteImages: count(totals?.favoriteImages),
      firstAt: totals?.firstAt ? Number(totals.firstAt) : null,
      lastAt: totals?.lastAt ? Number(totals.lastAt) : null,
      currentStreak: count(totals?.currentStreak),
    },
    daily: rows<UsageDailyPoint>(payload?.daily),
    chains: rows<UsageChainRow>(payload?.chains),
    artists: rows<UsageArtistRow>(payload?.artists),
    characters: rows<UsageCharacterRow>(payload?.characters),
    tags: rows<UsageTagRow>(payload?.tags),
    characterUsage: {
      images: count(payload?.characterUsage?.images),
      slots: count(payload?.characterUsage?.slots),
    },
    vibeUsage: {
      images: count(payload?.vibeUsage?.images),
      slots: count(payload?.vibeUsage?.slots),
    },
    referenceUsage: {
      images: count(payload?.referenceUsage?.images),
      slots: count(payload?.referenceUsage?.slots),
    },
    models: rows<UsageModelRow>(payload?.models),
    sizes: rows<UsageSizeRow>(payload?.sizes),
    steps: rows<UsageStepsRow>(payload?.steps),
    operations: rows<UsageOperationRow>(payload?.operations),
    uniqueChains: count(payload?.uniqueChains),
    uniqueArtists: count(payload?.uniqueArtists),
    uniqueCharacters: count(payload?.uniqueCharacters),
    artistScan: payload?.artistScan && typeof payload.artistScan === 'object'
      ? { scanned: count(payload.artistScan.scanned), truncated: Boolean(payload.artistScan.truncated) }
      : { scanned: 0, truncated: false },
    generatedAt: count(payload?.generatedAt),
  };
};
