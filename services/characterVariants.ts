import { isVariantQualifier, parseCharacterDisplay } from './characterDisplayName';
import type { CollectionImage, CollectionTarget } from './collectionFavorites';
import { getCollectionSourceImage } from './collectionFavorites';
import { danbooruService } from './danbooruService';
import { getMobileOriginalUrl } from './mobileImageCache';
import { normalizeTagQuery, type CharacterDictionaryEntry } from './tagDictionary';

export interface CharacterVariantFavorite extends Pick<CollectionImage, 'prompt' | 'negativePrompt' | 'params'> {
  tag: string;
  title: string;
  fixedSrc?: string;
}

const PAREN_GROUPS_PATTERN = /^([^()]+?)\s+((?:\([^()]+\)\s*)+)$/;
const QUALIFIER_PATTERN = /\(([^()]+)\)/g;
const EXCLUDED_QUALIFIER_PATTERN = /\b(?:cosplay|meme)\b/;

function isSafeRuleCMatch(baseName: string, qualifiers: readonly string[], anchorSeries: string): boolean {
  const lastQualifier = qualifiers[qualifiers.length - 1];
  // C1：括号顺序颠倒（如 `pyra (xenoblade) (prototype)` -> `pyra (xenoblade)`）
  if (qualifiers[0] === anchorSeries) return true;
  // C2：作品名前缀/缩写同根（如 `pokemon` <-> `pokemon bw`、`toaru` <-> `toaru majutsu no index`、`arknight` <-> `arknights`）
  const [shorter, longer] = anchorSeries.length <= lastQualifier.length
    ? [anchorSeries, lastQualifier]
    : [lastQualifier, anchorSeries];
  if (shorter.length >= 5 && longer.startsWith(shorter)) return true;
  // C3：非泛化单名（含数字或空格且非舰艇拟人冲突），避免单名如 freddy/sandy/drew/liam 跨作品误并
  if (lastQualifier === 'personification') return false;
  return /\d/.test(baseName) || (baseName.includes(' ') && !baseName.startsWith('js '));
}

/**
 * 构建角色变体家族索引（O(N)）：
 * - 规则 A：多括号 `base (variant) (series)` 优先归入存在的 `base (series)`。
 * - 规则 B：单括号 `base (qualifier)` 仅在限定词为变体形态/服装，或与基础条目同作品且区分展示名时归入 `base`。
 * - 规则 C：无精确 `base (series)` 且无裸 `base` 时，仅在全词库唯一存在一个非变体单作品 `base (originSeries)` 且通过 C1/C2/C3 安全性校验时归入。
 */
export function buildCharacterVariantIndex(entries: readonly CharacterDictionaryEntry[]): Map<string, readonly CharacterDictionaryEntry[]> {
  const byName = new Map<string, CharacterDictionaryEntry>();
  for (const entry of entries) byName.set(normalizeTagQuery(entry.name), entry);

  // 预建单作品基础角色映射（按归一化名去重），供规则 C 做 O(1) 唯一性查询
  const singleSeriesByBase = new Map<string, { entry: CharacterDictionaryEntry; series: string }[]>();
  for (const [name, entry] of byName) {
    const match = PAREN_GROUPS_PATTERN.exec(name);
    if (!match) continue;
    const qualifiers = [...match[2].matchAll(QUALIFIER_PATTERN)].map(part => part[1]);
    if (qualifiers.length !== 1) continue;
    const qualifier = qualifiers[0];
    if (EXCLUDED_QUALIFIER_PATTERN.test(qualifier) || isVariantQualifier(qualifier)) continue;
    const baseName = match[1];
    const bucket = singleSeriesByBase.get(baseName);
    if (bucket) bucket.push({ entry, series: qualifier });
    else singleSeriesByBase.set(baseName, [{ entry, series: qualifier }]);
  }

  const families = new Map<string, CharacterDictionaryEntry[]>();
  const attach = (anchorKey: string, base: CharacterDictionaryEntry, entry: CharacterDictionaryEntry) => {
    let family = families.get(anchorKey);
    if (!family) {
      family = [base];
      families.set(anchorKey, family);
    }
    family.push(entry);
  };

  for (const entry of entries) {
    const name = normalizeTagQuery(entry.name);
    const match = PAREN_GROUPS_PATTERN.exec(name);
    if (!match) continue;
    const baseName = match[1];
    const qualifiers = [...match[2].matchAll(QUALIFIER_PATTERN)].map(part => part[1]);
    if (qualifiers.length === 0 || qualifiers.some(value => EXCLUDED_QUALIFIER_PATTERN.test(value))) continue;

    if (qualifiers.length >= 2) {
      const anchor = `${baseName} (${qualifiers[qualifiers.length - 1]})`;
      const base = byName.get(anchor);
      if (base) {
        attach(anchor, base, entry);
        continue;
      }
      // 规则 C：若已有裸 `base` 则不强行归入某个单作品角色（避免如 james moriarty 误归他作）
      if (byName.has(baseName)) continue;
      const candidates = singleSeriesByBase.get(baseName);
      if (candidates && candidates.length === 1 && isSafeRuleCMatch(baseName, qualifiers, candidates[0].series)) {
        const uniqueBase = candidates[0].entry;
        attach(normalizeTagQuery(uniqueBase.name), uniqueBase, entry);
      }
      continue;
    }

    // 规则 B：单括号形态/服装变体归入无括号基础角色
    const base = byName.get(baseName);
    if (!base) continue;
    const qualifier = qualifiers[0];
    if (isVariantQualifier(qualifier)) {
      attach(baseName, base, entry);
      continue;
    }
    const entryParsed = parseCharacterDisplay(entry);
    const baseParsed = parseCharacterDisplay(base);
    if (!entryParsed.workName || !baseParsed.workName) continue;
    const entryWork = normalizeTagQuery(entryParsed.workName);
    const baseWork = normalizeTagQuery(baseParsed.workName);
    if (
      entryWork === baseWork
      && normalizeTagQuery(qualifier) !== entryWork
      && normalizeTagQuery(entryParsed.displayName) !== normalizeTagQuery(baseParsed.displayName)
    ) {
      attach(baseName, base, entry);
    }
  }

  const index = new Map<string, readonly CharacterDictionaryEntry[]>();
  for (const family of families.values()) {
    for (const entry of family) index.set(normalizeTagQuery(entry.name), family);
  }
  return index;
}

/** 添加目录时扩展完整家族，保留原始身份；移除目录不使用此函数。 */
export function resolveCharacterVariantMembershipKeys(keys: readonly string[], index: ReadonlyMap<string, readonly CharacterDictionaryEntry[]>): string[] {
  const resolved = new Set(keys);
  for (const key of keys) {
    if (!key.startsWith('catalog:')) continue;
    for (const entry of index.get(normalizeTagQuery(key.slice(8))) || []) resolved.add(`catalog:${entry.name}`);
  }
  return [...resolved];
}

/** 每个变体只收录一张；已有收藏直接复用，缺失成员才查代表封面。 */
export function characterVariantFavoriteTarget(current: CollectionImage, variants?: readonly CharacterVariantFavorite[]): CollectionTarget {
  if (!variants || variants.length < 2) return current;
  return {
    ...current,
    groupSourceIds: variants.map(variant => variant.tag),
    getGroup: async () => {
      const images: CollectionImage[] = [];
      for (const variant of variants) {
        const existing = getCollectionSourceImage('character', variant.tag);
        if (existing) { images.push(existing); continue; }
        if (variant.tag === current.sourceId && current.imageUrl) { images.push(current); continue; }
        let imageUrl = variant.fixedSrc || '';
        let imageId = imageUrl;
        if (!imageUrl) {
          const covers = await danbooruService.getCoverSet(variant.tag, 'character');
          const cover = covers.representative || covers.candidates[0];
          imageUrl = cover?.sampleUrl || cover?.previewUrl || '';
          imageId = cover ? String(cover.id) : '';
        }
        if (!imageUrl) throw new Error(`无法读取 ${variant.title} 的代表封面，请重试或为该角色设置封面`);
        images.push({
          imageUrl: getMobileOriginalUrl(imageUrl), imageId, title: variant.title,
          sourceType: 'character', sourceId: variant.tag,
          prompt: variant.prompt || variant.tag, negativePrompt: variant.negativePrompt, params: variant.params,
        });
      }
      return images;
    },
  };
}


export interface CharacterVariantGroup {
  id: string;
  representativeKey: string;
  memberKeys: readonly string[];
}

/** 展示归组只影响卡片层级；范围与抽中的身份由调用者提供。 */
export function groupCharacterVariantKeys(keys: readonly string[], index: ReadonlyMap<string, readonly CharacterDictionaryEntry[]>, eligibleKeys: ReadonlySet<string> = new Set(keys)): CharacterVariantGroup[] {
  const order = new Map([...eligibleKeys].map((key, position) => [key, position]));
  const seen = new Set<string>(), groups: CharacterVariantGroup[] = [];
  for (const key of keys) {
    if (!eligibleKeys.has(key)) continue;
    const family = key.startsWith('catalog:') ? index.get(normalizeTagQuery(key.slice(8))) : undefined;
    const id = family ? 'catalog:' + family[0].name : key;
    const members = family ? family.map(entry => 'catalog:' + entry.name).filter(member => eligibleKeys.has(member)).sort((a, b) => order.get(a)! - order.get(b)!) : [key];
    if (!members.includes(key)) {
      if (!seen.has(key)) { seen.add(key); groups.push({ id: key, representativeKey: key, memberKeys: [key] }); }
      continue;
    }
    if (seen.has(id)) continue;
    seen.add(id);
    const representativeKey = members.includes(id) ? id : members[0];
    groups.push({ id, representativeKey, memberKeys: [representativeKey, ...members.filter(member => member !== representativeKey)] });
  }
  return groups;
}
