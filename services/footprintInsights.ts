import type { PromptChain } from '../types';
import type { UsageRhythm, UsageTagRow } from './usageStats';

export type HeatLevel = 0 | 1 | 2 | 3 | 4 | 5;

export interface HeatScale {
  thresholds: [number, number, number, number];
  max: number;
  levelFor: (count: number) => HeatLevel;
  isPeak: (count: number) => boolean;
}

/**
 * 动态分位热力色阶：按真实日产量分布划分 5 档亮度（最高档留给 Top ~8% 峰值日），
 * 避免高产用户在硬编码 `>12` 下整片糊成同一种深色。
 */
export function buildHeatScale(counts: readonly number[]): HeatScale {
  const positive = counts.filter(value => Number.isFinite(value) && value > 0).sort((a, b) => a - b);
  if (!positive.length) {
    return {
      thresholds: [1, 2, 4, 8],
      max: 0,
      levelFor: () => 0,
      isPeak: () => false,
    };
  }
  const max = positive[positive.length - 1];
  const min = positive[0];

  let t1: number;
  let t2: number;
  let t3: number;
  let t4: number;

  if (max <= 5 || positive.length < 5) {
    t1 = Math.max(1, Math.round(max * 0.2));
    t2 = Math.max(t1 + 1, Math.round(max * 0.45));
    t3 = Math.max(t2 + 1, Math.round(max * 0.72));
    t4 = Math.max(t3 + 1, Math.round(max * 0.92));
    if (max <= 5) {
      t1 = 1;
      t2 = 2;
      t3 = 3;
      t4 = 4;
    }
  } else if (min === max) {
    t1 = Math.max(1, Math.floor(max * 0.25));
    t2 = Math.max(t1, Math.floor(max * 0.5));
    t3 = Math.max(t2, Math.floor(max * 0.75));
    t4 = max;
  } else {
    const quantile = (p: number) => {
      const index = Math.min(positive.length - 1, Math.max(0, Math.floor((positive.length - 1) * p)));
      return positive[index];
    };
    const logRange = Math.log1p(max) - Math.log1p(min);
    const logStep = (ratio: number) => Math.max(1, Math.round(Math.expm1(Math.log1p(min) + logRange * ratio)));
    t1 = Math.max(1, quantile(0.22));
    t2 = Math.max(t1, quantile(0.48));
    t3 = Math.max(t2, quantile(0.74));
    t4 = Math.max(t3, quantile(0.92));
    // 如果分位数扎堆（例如大量天数是同一个低值），混合对数刻度拉开层次。
    if (t2 <= t1) t2 = Math.max(t1 + 1, logStep(0.42));
    if (t3 <= t2) t3 = Math.max(t2 + 1, logStep(0.68));
    if (t4 <= t3) t4 = Math.max(t3 + 1, logStep(0.88));
    if (t4 >= max && max > t3 + 1) t4 = max - 1;
  }

  const levelFor = (count: number): HeatLevel => {
    if (count <= 0) return 0;
    if (count <= t1) return 1;
    if (count <= t2) return 2;
    if (count <= t3) return 3;
    if (count <= t4) return 4;
    return 5;
  };

  return {
    thresholds: [t1, t2, t3, t4],
    max,
    levelFor,
    isPeak: (count: number) => count > 0 && count > t4 && positive.length >= 6,
  };
}

/** NovelAI 高频画质起手式与通用人数词：默认在「精选题材」视角里折叠，保留一键展开看全部。 */
const BOILERPLATE_TAGS = new Set([
  'masterpiece',
  'best quality',
  'amazing quality',
  'great quality',
  'good quality',
  'high quality',
  'very aesthetic',
  'aesthetic',
  'absurdres',
  'highres',
  'ultra-detailed',
  'ultra detailed',
  'extremely detailed',
  'intricate details',
  'highly detailed',
  'detailed',
  'newest',
  'recent',
  'latest',
  'no text',
  'no watermark',
  'watermark',
  'signature',
  'username',
  'english text',
  'sharp focus',
  'official art',
  'official style',
  'illustration',
  'digital illustration',
  'anime',
  'anime style',
  'anime coloring',
  '1girl',
  '1boy',
  'solo',
  'girl',
  'boy',
  '2girls',
  'multiple girls',
  'looking at viewer',
  'rating:general',
  'rating:sensitive',
  'nsfw',
  'sfw',
  'safe',
  'sensitive',
  'explicit',
  'questionable',
]);

const BOILERPLATE_PATTERNS = [
  /^year\s*20\d{2}$/i,
  /^20\d{2}s?$/,
  /^(?:very\s+)?(?:high|best|amazing|great|good)\s+quality$/i,
  /^(?:ultra|extremely|highly|very)[\s-]+detailed$/i,
];

export function isBoilerplateTag(name: string): boolean {
  const normalized = name.trim().toLowerCase().replace(/_/g, ' ').replace(/\s+/g, ' ');
  if (!normalized) return true;
  if (BOILERPLATE_TAGS.has(normalized)) return true;
  return BOILERPLATE_PATTERNS.some(pattern => pattern.test(normalized));
}

export function filterDistinctiveTags(tags: readonly UsageTagRow[]): {
  distinctive: UsageTagRow[];
  boilerplateCount: number;
} {
  const distinctive: UsageTagRow[] = [];
  let boilerplateCount = 0;
  for (const tag of tags) {
    if (isBoilerplateTag(tag.name)) boilerplateCount++;
    else distinctive.push(tag);
  }
  return { distinctive, boilerplateCount };
}

const GENERIC_CHARACTER_TOKENS = new Set([
  'girl',
  'boy',
  '1girl',
  '1boy',
  'solo',
  'other',
  'female',
  'male',
  'woman',
  'man',
  'mature female',
  'young woman',
  'young girl',
  'young man',
  'young boy',
  'adult',
  'petite',
  'slender',
  'thin',
  'slim',
  'tall',
  'short',
  'small body',
  'curvy',
  'standing',
  'sitting',
  'lying',
  'kneeling',
  'looking at viewer',
  'facing viewer',
  'full body',
  'upper body',
  'portrait',
  'cowboy shot',
  'close-up',
  'dignified',
  'strong',
  'beautiful',
  'cute',
  'lovely',
  'pretty',
  'elegant',
  'lively',
  'noblewoman',
]);

const normalizePromptKey = (value: string) => value
  .trim()
  .toLowerCase()
  .replace(/[_]+/g, ' ')
  .replace(/\s+/g, ' ');

const stripWeightSyntax = (token: string) => token
  .replace(/^[+-]?\d+(?:\.\d+)?::/, '')
  .replace(/::$/, '')
  .replace(/^[{[\]()]+/, '')
  .replace(/[}\]()]+$/, '')
  .trim();

const prettifyToken = (value: string) => {
  const cleaned = value.trim().replace(/_/g, ' ').replace(/\s+/g, ' ');
  if (!cleaned) return '';
  return cleaned
    .split(' ')
    .map(word => {
      if (/^\d+[a-z]$/i.test(word) || /^[a-z]\d+$/i.test(word)) return word.toUpperCase();
      if (word.length <= 2 && /^[a-z]+$/i.test(word)) return word.toLowerCase();
      return word.charAt(0).toUpperCase() + word.slice(1);
    })
    .join(' ');
};

export interface FormattedCharacter {
  title: string;
  subtitle: string;
  matchedChain?: PromptChain;
}

/**
 * 把原始角色栏长提示词提炼成可读的角色名 + 特征副标题：
 * 1) 优先匹配角色库里的用户自定义名称；
 * 2) 否则识别带作品名括号的角色 Tag（如 `2b (nier:automata)`）；
 * 3) 再退回过滤泛称后的前 2~3 个最具辨识度外观词。
 */
export function formatCharacterLabel(rawPrompt: string, characterChains: readonly PromptChain[] = []): FormattedCharacter {
  const trimmed = (rawPrompt || '').trim();
  if (!trimmed) return { title: '', subtitle: '' };

  const normalizedRaw = normalizePromptKey(trimmed);

  // 1. 尝试匹配用户角色库
  for (const chain of characterChains) {
    if (chain.type !== 'character') continue;
    const catalogTag = normalizePromptKey(chain.params?._characterCatalogTag || '');
    const base = normalizePromptKey(chain.basePrompt || '');
    if ((catalogTag && normalizedRaw.includes(catalogTag)) || (base && (normalizedRaw === base || normalizedRaw.startsWith(base.slice(0, 60))))) {
      const tokens = trimmed.split(/[,，]/).map(item => stripWeightSyntax(item)).filter(Boolean);
      const traits = tokens
        .filter(item => {
          const low = normalizePromptKey(item);
          return !GENERIC_CHARACTER_TOKENS.has(low) && low !== catalogTag && low !== normalizePromptKey(chain.name);
        })
        .slice(0, 3);
      return {
        title: chain.name,
        subtitle: traits.join(' · '),
        matchedChain: chain,
      };
    }
  }

  // 2. 拆解逗号词条
  const rawTokens = trimmed.split(/[,，]/).map(item => item.trim()).filter(Boolean);
  const cleanedTokens = rawTokens.map(item => item.replace(/^[+-]?\d+(?:\.\d+)?::/, '').replace(/::$/, '').replace(/^[{[\]]+/, '').replace(/[}\]]+$/, '').trim()).filter(Boolean);

  // 2a. 识别 `character name (series)` 结构
  const franchiseIndex = cleanedTokens.findIndex(token => /^[^()]+\([^()]{2,}\)$/.test(token));
  if (franchiseIndex >= 0) {
    const match = /^([^()]+)\(([^()]+)\)$/.exec(cleanedTokens[franchiseIndex]);
    if (match) {
      const charName = prettifyToken(match[1]);
      const series = prettifyToken(match[2].replace(/:/g, ': '));
      const traits = cleanedTokens
        .filter((_, idx) => idx !== franchiseIndex)
        .filter(token => !GENERIC_CHARACTER_TOKENS.has(normalizePromptKey(token)))
        .slice(0, 2);
      return {
        title: charName,
        subtitle: [series, ...traits].filter(Boolean).join(' · '),
      };
    }
  }

  // 2b. 过滤泛称后取前 2~3 个特征词
  const distinctive = cleanedTokens.filter(token => {
    const low = normalizePromptKey(token);
    if (!low || GENERIC_CHARACTER_TOKENS.has(low)) return false;
    if (/^(?:a|an|the)\s+/i.test(low) && low.length < 18) return false;
    return true;
  });

  if (distinctive.length > 0) {
    const head = distinctive.slice(0, 2).join(' · ');
    const rest = distinctive.slice(2, 5).join(' · ');
    return {
      title: head.length > 42 ? `${head.slice(0, 40)}…` : head,
      subtitle: rest,
    };
  }

  return {
    title: trimmed.length > 36 ? `${trimmed.slice(0, 34)}…` : trimmed,
    subtitle: '',
  };
}

export interface RhythmSummary {
  archetypeKey: string;
  peakWeekday: number;
  peakHour: number;
  peakCount: number;
  hourlyTotals: number[];
  weekdayTotals: number[];
  maxCell: number;
}

export function summarizeRhythm(rhythm?: UsageRhythm): RhythmSummary | null {
  if (!rhythm || rhythm.weekdayHours.length !== 168) return null;
  const hourlyTotals = Array.from({ length: 24 }, () => 0);
  const weekdayTotals = Array.from({ length: 7 }, () => 0);
  let maxCell = 0;
  let total = 0;
  for (let day = 0; day < 7; day++) {
    for (let hour = 0; hour < 24; hour++) {
      const value = rhythm.weekdayHours[day * 24 + hour] || 0;
      hourlyTotals[hour] += value;
      weekdayTotals[day] += value;
      total += value;
      if (value > maxCell) maxCell = value;
    }
  }
  if (total === 0) return null;

  // 按四段时段占比判断创作生物钟
  const night = [22, 23, 0, 1, 2, 3].reduce((sum, h) => sum + hourlyTotals[h], 0);
  const morning = [5, 6, 7, 8, 9, 10, 11].reduce((sum, h) => sum + hourlyTotals[h], 0);
  const afternoon = [12, 13, 14, 15, 16, 17].reduce((sum, h) => sum + hourlyTotals[h], 0);
  const evening = [18, 19, 20, 21].reduce((sum, h) => sum + hourlyTotals[h], 0);

  let archetypeKey = '全天候均衡创作者';
  const dominant = Math.max(night, morning, afternoon, evening);
  if (dominant / total >= 0.34) {
    if (dominant === night) archetypeKey = '深夜灵感型';
    else if (dominant === evening) archetypeKey = '黄金夜场型';
    else if (dominant === afternoon) archetypeKey = '午后高产型';
    else archetypeKey = '清晨画手';
  }

  return {
    archetypeKey,
    peakWeekday: rhythm.peakWeekday,
    peakHour: rhythm.peakHour,
    peakCount: rhythm.peakCount,
    hourlyTotals,
    weekdayTotals,
    maxCell,
  };
}

/** 按真实画幅宽高比计算微缩画框像素尺寸（用于创作指纹画幅剪影）。 */
export function aspectFrameBox(width: number, height: number, maxEdge = 36): { w: number; h: number; label: '竖幅' | '横幅' | '方图' } {
  if (!width || !height) return { w: Math.round(maxEdge * 0.72), h: maxEdge, label: '竖幅' };
  const ratio = width / height;
  if (Math.abs(ratio - 1) < 0.08) return { w: Math.round(maxEdge * 0.82), h: Math.round(maxEdge * 0.82), label: '方图' };
  if (ratio < 1) {
    const h = maxEdge;
    const w = Math.max(14, Math.min(maxEdge, Math.round(maxEdge * ratio)));
    return { w, h, label: '竖幅' };
  }
  const w = maxEdge;
  const h = Math.max(14, Math.min(maxEdge, Math.round(maxEdge / ratio)));
  return { w, h, label: '横幅' };
}
