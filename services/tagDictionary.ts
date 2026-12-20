import { t } from './i18n';

export type TagDictionaryEntry = [name: string, chinese: string, category: number, postCount: number, source: number];

interface TagDictionaryManifest {
  version: number;
  generatedAt: string;
  count: number;
  categoryCounts: Record<string, number>;
  categories: Record<string, string>;
  shards: Record<string, string>;
  chineseShards: Record<string, string>;
  popular: Record<string, TagDictionaryEntry[]>;
  popularArtists: TagDictionaryEntry[];
  artistPageSize: number;
  artistPages: string[];
  artistNamePages: string[];
  popularCharacters: TagDictionaryEntry[];
  characterPageSize: number;
  characterPages: string[];
  characterNamePages: string[];
  characterSearchShardCount: number;
  characterSearchShards: string[];
  characterSearchRecords: string;
}

export interface TagSuggestion {
  name: string;
  chinese: string;
  category: number;
  categoryLabel: string;
  postCount: number;
  isNovelAI: boolean;
}

const CATEGORY_LABELS: Record<number, string> = {
  0: '普通',
  1: '画师',
  3: '作品',
  4: '角色',
  5: '元数据',
  6: 'NAI V4.5'
};

let manifestPromise: Promise<TagDictionaryManifest> | null = null;
const shardPromises = new Map<string, Promise<TagDictionaryEntry[]>>();
const characterSearchShardPromises = new Map<number, Promise<Record<string, number[]>>>();
let characterSearchRecordsPromise: Promise<[name: string, chinese: string, postCount: number][]> | null = null;
let cacheVersion = Date.now();
// 单调递增代际计数：resetTagDictionaryCache 使所有在途旧代请求作废，
// 落地时若发现代际不匹配说明 reset 已发生，丢弃旧结果并按新 URL 重试一次
let dictionaryGeneration = 0;

export const normalizeTagQuery = (value: string) => value
  .replaceAll('_', ' ')
  .replace(/\s+/g, ' ')
  .trim()
  .toLowerCase();

/** 清洗上游词库中文译名中的原始下划线与全角括号多余空白（兼容旧版 v7 词库运行时读取）。 */
export const cleanChineseTagText = (value: string): string => String(value ?? '')
  .replaceAll('_', ' ')
  .replace(/\s+/g, ' ')
  .replace(/\s*（\s*/g, '（')
  .replace(/\s*）\s*/g, '）')
  .trim();

const loadManifest = async (retried = false): Promise<TagDictionaryManifest> => {
  const generation = dictionaryGeneration;
  if (!manifestPromise) {
    const url = `/tag-data/manifest.json?v=${cacheVersion}`;
    manifestPromise = fetch(url, { cache: 'no-store' })
      .then(response => {
        // 404 即本机还没有词库（新装手机 APK 常见），给出可操作的去处，而不是英文状态码。
        if (response.status === 404) throw new Error(t('尚未下载 Tag 词库，请在全局设置「本地资源与模型」中更新 Tag 补全词库'));
        if (!response.ok) throw new Error(t('Tag 词库读取失败（{0}），请稍后重试', [response.status]));
        return response.json() as Promise<TagDictionaryManifest>;
      })
      .catch(error => {
        manifestPromise = null;
        throw error;
      });
  }
  const manifest = await manifestPromise;
  // reset 后在途旧请求落地：结果过期，用新 manifest（新 URL）重试一次
  if (generation !== dictionaryGeneration) {
    if (retried) return manifest;
    return loadManifest(true);
  }
  return manifest;
};

const loadShard = async (manifest: TagDictionaryManifest, key: string, language: 'english' | 'chinese', retried = false) => {
  const generation = dictionaryGeneration;
  const filename = language === 'chinese' ? manifest.chineseShards[key] : manifest.shards[key];
  if (!filename) return [];
  const cacheKey = `${language}:${key}`;
  const directory = language === 'chinese' ? 'zh-shards' : 'shards';
  let shardPromise = shardPromises.get(cacheKey);
  if (!shardPromise) {
    shardPromise = fetch(`/tag-data/${directory}/${filename}?v=${encodeURIComponent(manifest.generatedAt)}`)
      .then(response => {
        if (!response.ok) throw new Error(`Tag dictionary shard failed: ${response.status}`);
        return response.json() as Promise<TagDictionaryEntry[]>;
      })
      .catch(error => {
        shardPromises.delete(cacheKey);
        throw error;
      });
    shardPromises.set(cacheKey, shardPromise);
  }
  const entries = await shardPromise;
  // reset 后在途旧分片落地：结果过期，丢弃并按新 manifest（新 URL）重试一次
  if (generation !== dictionaryGeneration) {
    if (retried) return entries;
    shardPromises.delete(cacheKey);
    const freshManifest = await loadManifest();
    return loadShard(freshManifest, key, language, true);
  }
  return entries;
};

const loadQueryEntries = async (manifest: TagDictionaryManifest, query: string) => {
  const isChineseQuery = /[\u3400-\u9fff]/.test(query[0]);
  const chineseFirstCharacter = Array.from(query)[0];
  const chineseShardKey = chineseFirstCharacter
    ? (chineseFirstCharacter.codePointAt(0)! % 256).toString(16).padStart(2, '0')
    : '';

  if (isChineseQuery) {
    return { entries: await loadShard(manifest, chineseShardKey, 'chinese'), isChineseQuery };
  }
  if (query.length === 1) {
    return { entries: manifest.popular[query[0]] || [], isChineseQuery };
  }
  return {
    entries: await loadShard(manifest, query.slice(0, 2).padEnd(2, ' '), 'english'),
    isChineseQuery
  };
};

export interface TagDictionarySearchOptions {
  /** 限定 Danbooru / NAI 分类编号；省略或为空时检索全部分类。 */
  categories?: readonly number[];
}

export const searchTagDictionary = async (
  rawQuery: string,
  limit = 10,
  options?: TagDictionarySearchOptions,
): Promise<TagSuggestion[]> => {
  const query = normalizeTagQuery(rawQuery);
  if (!query) return [];

  const allowedCategories = options?.categories?.length ? new Set(options.categories) : null;
  const manifest = await loadManifest();
  const { entries: baseEntries, isChineseQuery } = await loadQueryEntries(manifest, query);

  // 单字符英文查询时，若限定了画师或角色，同时纳入热门画师／角色清单，避免冷门单字结果为空
  let entries = baseEntries;
  if (!isChineseQuery && query.length === 1 && allowedCategories) {
    const extras: TagDictionaryEntry[] = [];
    if (allowedCategories.has(1) && manifest.popularArtists?.length) extras.push(...manifest.popularArtists);
    if (allowedCategories.has(4) && manifest.popularCharacters?.length) extras.push(...manifest.popularCharacters);
    if (extras.length) entries = [...baseEntries, ...extras];
  }

  // 中文输入且未排除角色类时，并发利用角色库倒排全文检索（支持拼音、别名、角色名任意子串）
  let characterSuggestions: TagSuggestion[] = [];
  const allowCharacterSearch = !allowedCategories || allowedCategories.has(4);
  if (isChineseQuery && allowCharacterSearch && (manifest.characterSearchShards?.length || manifest.characterSearchRecords)) {
    try {
      const charLimit = allowedCategories && allowedCategories.size === 1 && allowedCategories.has(4)
        ? limit
        : Math.min(limit, 8);
      const characterEntries = await searchCharacterDictionary(rawQuery, charLimit);
      characterSuggestions = characterEntries.map(entry => ({
        name: entry.name,
        chinese: cleanChineseTagText(entry.chinese),
        category: 4,
        categoryLabel: '角色',
        postCount: entry.postCount,
        isNovelAI: true,
      }));
    } catch (err) {
      console.warn('Character dictionary autocomplete search failed:', err);
    }
  }

  const generalSuggestions = entries
    .filter(entry => (!allowedCategories || allowedCategories.has(entry[2]))
      && (isChineseQuery ? cleanChineseTagText(entry[1]) : entry[0]).toLowerCase().startsWith(query))
    .sort((a, b) => {
      const aSearchValue = isChineseQuery ? cleanChineseTagText(a[1]) : a[0];
      const bSearchValue = isChineseQuery ? cleanChineseTagText(b[1]) : b[0];
      const exactDifference = Number(bSearchValue.toLowerCase() === query) - Number(aSearchValue.toLowerCase() === query);
      return exactDifference || b[4] - a[4] || b[3] - a[3] || a[0].localeCompare(b[0]);
    })
    .slice(0, limit * 2)
    .map(entry => ({
      name: entry[0],
      chinese: cleanChineseTagText(entry[1]),
      category: entry[2],
      categoryLabel: CATEGORY_LABELS[entry[2]] || 'Tag',
      postCount: entry[3],
      isNovelAI: entry[4] === 1
    }));

  // 合并去重（角色候选优先排在前方）
  const seen = new Set<string>();
  const merged: TagSuggestion[] = [];
  for (const item of [...characterSuggestions, ...generalSuggestions]) {
    const key = item.name.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      merged.push(item);
      if (merged.length >= limit) break;
    }
  }

  return merged;
};

/** Resolve exact English Tag matches without treating prefix suggestions as translations. */
export const lookupTagTranslations = async (rawTags: string[]): Promise<Map<string, TagSuggestion>> => {
  const normalizedTags = [...new Set(rawTags.map(normalizeTagQuery).filter(Boolean))];
  const resolved = await Promise.all(normalizedTags.map(async tag => {
    const matches = await searchTagDictionary(tag, 8);
    const exact = matches.find(item => normalizeTagQuery(item.name) === tag && item.chinese.trim());
    return exact ? [tag, exact] as const : null;
  }));
  return new Map(resolved.filter((item): item is readonly [string, TagSuggestion] => item !== null));
};

/** 当前提示词的精确目录身份；不依赖中文译名，也不受补全候选数量限制。 */
/** 按原名精确查词库条目，包含全部分类，不要求有中文译名。 */
export const lookupTagDictionaryEntries = async (rawTags: string[]): Promise<Map<string, TagSuggestion>> => {
  const tags = new Set(rawTags.map(normalizeTagQuery).filter(Boolean));
  if (!tags.size) return new Map();
  const manifest = await loadManifest();
  const keys = [...new Set([...tags].map(tag => tag.slice(0, 2).padEnd(2, ' ')))];
  const shards = await Promise.all(keys.map(key => loadShard(manifest, key, 'english')));
  return new Map(shards.flatMap(entries => entries.flatMap(entry => {
    const key = normalizeTagQuery(entry[0]);
    return tags.has(key) ? [[key, {
      name: entry[0], chinese: cleanChineseTagText(entry[1]), category: entry[2], categoryLabel: CATEGORY_LABELS[entry[2]] || 'Tag', postCount: entry[3], isNovelAI: entry[4] === 1,
    }] as const] : [];
  })));
};

export const lookupTagCatalogEntries = async (rawTags: string[]): Promise<Map<string, TagSuggestion>> =>
  new Map([...await lookupTagDictionaryEntries(rawTags)].filter(([, entry]) => entry.category === 1 || entry.category === 4));

export interface ArtistDictionaryEntry {
  name: string;
  chinese: string;
  postCount: number;
  postCountKnown?: boolean;
}

const mapArtistEntry = (entry: TagDictionaryEntry): ArtistDictionaryEntry => ({
  name: entry[0],
  chinese: cleanChineseTagText(entry[1]),
  postCount: entry[3]
});

export const getPopularArtistDictionary = async (limit = 500): Promise<ArtistDictionaryEntry[]> => {
  const manifest = await loadManifest();
  return (manifest.popularArtists || []).slice(0, limit).map(mapArtistEntry);
};

export interface ArtistDictionaryPage {
  entries: ArtistDictionaryEntry[];
  page: number;
  pageCount: number;
  pageSize: number;
  total: number;
}

export type ArtistDictionarySort = 'popular' | 'least' | 'name-asc' | 'name-desc';
const DICTIONARY_PAGE_SIZE = 100;

const loadDictionaryPhysicalPage = async (
  manifest: TagDictionaryManifest,
  kind: 'artist' | 'character',
  physicalPage: number,
  nameSort: boolean,
  retried = false,
) => {
  const generation = dictionaryGeneration;
  const files = kind === 'artist'
    ? (nameSort ? manifest.artistNamePages : manifest.artistPages)
    : (nameSort ? manifest.characterNamePages : manifest.characterPages);
  const filename = files?.[physicalPage];
  if (!filename) return [];
  const directory = `${kind}${nameSort ? '-name' : ''}-pages`;
  const cacheKey = `${directory}:${physicalPage}`;
  let pagePromise = shardPromises.get(cacheKey);
  if (!pagePromise) {
    pagePromise = fetch(`/tag-data/${directory}/${filename}?v=${encodeURIComponent(manifest.generatedAt)}`)
      .then(response => {
        if (!response.ok) throw new Error(`${kind} dictionary page failed: ${response.status}`);
        return response.json() as Promise<TagDictionaryEntry[]>;
      })
      .catch(error => {
        shardPromises.delete(cacheKey);
        throw error;
      });
    shardPromises.set(cacheKey, pagePromise);
  }
  const entries = await pagePromise;
  // reset 后在途旧分页落地：结果过期，丢弃并按新 manifest 重试一次
  if (generation !== dictionaryGeneration) {
    if (retried) return entries;
    shardPromises.delete(cacheKey);
    const freshManifest = await loadManifest();
    return loadDictionaryPhysicalPage(freshManifest, kind, physicalPage, nameSort, true);
  }
  return entries;
};

const loadVirtualDictionaryPage = async (
  manifest: TagDictionaryManifest,
  kind: 'artist' | 'character',
  page: number,
  sort: ArtistDictionarySort,
) => {
  const normalizedPage = Math.max(0, Math.trunc(page));
  const total = manifest.categoryCounts?.[kind] || 0;
  const physicalPageSize = kind === 'artist' ? (manifest.artistPageSize || 500) : (manifest.characterPageSize || 500);
  const nameSort = sort === 'name-asc' || sort === 'name-desc';
  const reverse = sort === 'least' || sort === 'name-desc';
  const start = normalizedPage * DICTIONARY_PAGE_SIZE;
  const length = Math.max(0, Math.min(DICTIONARY_PAGE_SIZE, total - start));
  const sourceIndices = Array.from({ length }, (_, offset) => reverse ? total - 1 - start - offset : start + offset);
  const physicalPages = [...new Set(sourceIndices.map(index => Math.floor(index / physicalPageSize)))];
  const loaded = new Map<number, TagDictionaryEntry[]>();
  await Promise.all(physicalPages.map(async physicalPage => {
    loaded.set(physicalPage, await loadDictionaryPhysicalPage(manifest, kind, physicalPage, nameSort));
  }));
  return {
    entries: sourceIndices.flatMap(index => {
      const entry = loaded.get(Math.floor(index / physicalPageSize))?.[index % physicalPageSize];
      return entry ? [entry] : [];
    }),
    page: normalizedPage,
    pageCount: Math.ceil(total / DICTIONARY_PAGE_SIZE),
    pageSize: DICTIONARY_PAGE_SIZE,
    total,
  };
};

export const getArtistDictionaryPage = async (page: number, sort: ArtistDictionarySort = 'popular'): Promise<ArtistDictionaryPage> => {
  const manifest = await loadManifest();
  const result = await loadVirtualDictionaryPage(manifest, 'artist', page, sort);
  return { ...result, entries: result.entries.map(mapArtistEntry) };
};

export const getArtistDictionaryEntriesAt = async (indices: number[]): Promise<ArtistDictionaryEntry[]> => {
  if (indices.length === 0) return [];

  const manifest = await loadManifest();
  const pageSize = DICTIONARY_PAGE_SIZE;
  const total = manifest.categoryCounts?.artist || 0;
  const validIndices = [...new Set(indices)]
    .map(index => Math.trunc(index))
    .filter(index => index >= 0 && index < total);
  const pageNumbers = [...new Set(validIndices.map(index => Math.floor(index / pageSize)))];
  const pages = new Map<number, ArtistDictionaryEntry[]>();

  await Promise.all(pageNumbers.map(async pageNumber => {
    const page = await getArtistDictionaryPage(pageNumber, 'popular');
    pages.set(pageNumber, page.entries);
  }));

  return validIndices.flatMap(index => {
    const pageNumber = Math.floor(index / pageSize);
    const entry = pages.get(pageNumber)?.[index % pageSize];
    return entry ? [entry] : [];
  });
};

export const searchArtistDictionary = async (rawQuery: string, limit = 200, sort: ArtistDictionarySort = 'popular'): Promise<ArtistDictionaryEntry[]> => {
  const query = normalizeTagQuery(rawQuery);
  if (!query) return getPopularArtistDictionary(limit);

  const manifest = await loadManifest();
  const { entries: queryEntries, isChineseQuery } = await loadQueryEntries(manifest, query);
  const entries = !isChineseQuery && query.length === 1
    ? (manifest.popularArtists || [])
    : queryEntries;

  const matchingEntries = entries
    // 查询已把下划线归一成空格，词条名也要按同一形式比较，否则复制完整 Tag 搜索会失败。
    .filter(entry => entry[2] === 1 && normalizeTagQuery(isChineseQuery ? entry[1] : entry[0]).startsWith(query));
  matchingEntries.sort((a, b) => {
    if (sort === 'least') return a[3] - b[3] || a[0].localeCompare(b[0]);
    if (sort === 'name-asc') return a[0].localeCompare(b[0]);
    if (sort === 'name-desc') return b[0].localeCompare(a[0]);
    return b[3] - a[3] || a[0].localeCompare(b[0]);
  });

  return matchingEntries
    .slice(0, limit)
    .map(mapArtistEntry);
};

export interface CharacterDictionaryEntry {
  name: string;
  chinese: string;
  postCount: number;
  matchReason?: string;
}

export type CharacterDictionarySort = ArtistDictionarySort;

export interface CharacterDictionaryPage {
  entries: CharacterDictionaryEntry[];
  page: number;
  pageCount: number;
  pageSize: number;
  total: number;
}

const mapCharacterEntry = (entry: TagDictionaryEntry): CharacterDictionaryEntry => ({
  name: entry[0],
  chinese: cleanChineseTagText(entry[1]),
  postCount: entry[3]
});

export const getCharacterDictionaryPage = async (page: number, sort: CharacterDictionarySort = 'popular'): Promise<CharacterDictionaryPage> => {
  const manifest = await loadManifest();
  const result = await loadVirtualDictionaryPage(manifest, 'character', page, sort);
  return { ...result, entries: result.entries.map(mapCharacterEntry) };
};

export const getCharacterDictionaryEntriesAt = async (indices: number[]): Promise<CharacterDictionaryEntry[]> => {
  if (indices.length === 0) return [];
  const manifest = await loadManifest();
  const pageSize = DICTIONARY_PAGE_SIZE;
  const total = manifest.categoryCounts?.character || 0;
  const validIndices = [...new Set(indices.map(index => Math.trunc(index)).filter(index => index >= 0 && index < total))];
  const pageNumbers = [...new Set(validIndices.map(index => Math.floor(index / pageSize)))];
  const pages = new Map<number, CharacterDictionaryEntry[]>();

  await Promise.all(pageNumbers.map(async pageNumber => {
    const result = await getCharacterDictionaryPage(pageNumber, 'popular');
    pages.set(pageNumber, result.entries);
  }));

  return validIndices.flatMap(index => {
    const entry = pages.get(Math.floor(index / pageSize))?.[index % pageSize];
    return entry ? [entry] : [];
  });
};

const splitCharacterSearchSegments = (value: string): string[] => {
  const matches = String(value)
    .normalize('NFKC')
    .toLowerCase()
    .match(/[\p{Script=Han}]+|[\p{L}\p{N}]+/gu);
  return matches ? [...matches] : [];
};

const getCharacterSearchLookupTokens = (value: string) => {
  const tokens = new Set<string>();
  for (const segment of splitCharacterSearchSegments(value)) {
    const characters = Array.from(segment);
    if (/^\p{Script=Han}+$/u.test(segment)) {
      for (let index = 0; index < characters.length - 1; index++) {
        tokens.add(characters.slice(index, index + 2).join(''));
      }
    } else if (characters.length > 1) {
      tokens.add(segment);
    }
  }
  return [...tokens];
};

const hashCharacterSearchToken = (token: string, shardCount: number) => {
  let hash = 2166136261;
  for (let index = 0; index < token.length; index++) {
    hash ^= token.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0) % shardCount;
};

const loadCharacterSearchShard = async (manifest: TagDictionaryManifest, shardIndex: number, retried = false) => {
  const generation = dictionaryGeneration;
  const filename = manifest.characterSearchShards?.[shardIndex];
  if (!filename) return {};
  let shardPromise = characterSearchShardPromises.get(shardIndex);
  if (!shardPromise) {
    shardPromise = fetch(`/tag-data/character-search-shards/${filename}?v=${encodeURIComponent(manifest.generatedAt)}`)
      .then(response => {
        if (!response.ok) throw new Error(`Character search shard failed: ${response.status}`);
        return response.json() as Promise<Record<string, number[]>>;
      })
      .catch(error => {
        characterSearchShardPromises.delete(shardIndex);
        throw error;
      });
    characterSearchShardPromises.set(shardIndex, shardPromise);
  }
  const result = await shardPromise;
  // reset 后在途旧分片落地：结果过期，丢弃并按新 manifest 重试一次
  if (generation !== dictionaryGeneration) {
    if (retried) return result;
    characterSearchShardPromises.delete(shardIndex);
    const freshManifest = await loadManifest();
    return loadCharacterSearchShard(freshManifest, shardIndex, true);
  }
  return result;
};

const loadCharacterSearchRecords = async (manifest: TagDictionaryManifest, retried = false) => {
  const generation = dictionaryGeneration;
  if (!characterSearchRecordsPromise) {
    characterSearchRecordsPromise = fetch(`/tag-data/${manifest.characterSearchRecords}?v=${encodeURIComponent(manifest.generatedAt)}`)
      .then(async response => {
        if (!response.ok) throw new Error(`Character search records failed: ${response.status}`);
        const records = await response.json() as [name: string, chinese: string, postCount: number][];
        return records.map(([name, chinese, postCount]): [name: string, chinese: string, postCount: number] => [
          name,
          cleanChineseTagText(chinese),
          postCount,
        ]);
      })
      .catch(error => {
        characterSearchRecordsPromise = null;
        throw error;
      });
  }
  const records = await characterSearchRecordsPromise;
  // reset 后在途旧记录落地：结果过期，丢弃并按新 manifest 重试一次
  if (generation !== dictionaryGeneration) {
    if (retried) return records;
    characterSearchRecordsPromise = null;
    const freshManifest = await loadManifest();
    return loadCharacterSearchRecords(freshManifest, true);
  }
  return records;
};

const getCharacterMatch = (entry: CharacterDictionaryEntry, rawQuery: string) => {
  const query = normalizeTagQuery(rawQuery).normalize('NFKC');
  const terms = splitCharacterSearchSegments(query);
  if (!terms.length) return null;
  const english = normalizeTagQuery(entry.name).normalize('NFKC');
  const chinese = cleanChineseTagText(entry.chinese ?? '').normalize('NFKC').toLowerCase();
  const englishMain = english.split(/\s*[（(《【\[]/)[0].trim();
  const chineseMain = chinese.split(/[（(《【\[]/)[0].trim();
  const parentheses = [...english.matchAll(/[（(《【\[]([^）)》】\]]*)[）)》】\]]/g), ...chinese.matchAll(/[（(《【\[]([^）)》】\]]*)[）)》】\]]/g)]
    .map(match => match[1])
    .join(' ');
  const searchableSegments = splitCharacterSearchSegments(`${english} ${chinese}`);
  const containsAll = (value: string) => terms.every(term => value.includes(term));
  const isMatch = terms.every(term => searchableSegments.some(segment => segment.includes(term)));
  const hasExactMainTerm = terms.length === 1
    && [...splitCharacterSearchSegments(englishMain), ...splitCharacterSearchSegments(chineseMain)].includes(terms[0]);

  if (!isMatch) return null;
  if (english === query || chinese === query) return { score: 1000, reason: '完全匹配' };
  if (hasExactMainTerm) return { score: 940, reason: englishMain.includes(terms[0]) ? '英文 Tag' : '中文名' };
  if (english.startsWith(query)) return { score: 920, reason: '英文 Tag' };
  if (chinese.startsWith(query)) return { score: 900, reason: '中文名' };
  if (containsAll(chineseMain)) return { score: 820, reason: '中文名' };
  if (containsAll(englishMain)) return { score: 800, reason: '英文 Tag' };
  if (containsAll(parentheses)) return { score: 700, reason: '作品/变体' };
  return { score: 620, reason: '多字段匹配' };
};

/** 分组按完整的轻量检索名单筛选，避免只过滤已加载分页而遗漏组员。 */
export const getCharacterDictionaryEntries = async (): Promise<CharacterDictionaryEntry[]> => {
  const records = await loadCharacterSearchRecords(await loadManifest());
  return records.map(([name, chinese, postCount]) => ({ name, chinese, postCount }));
};

export const filterCharacterDictionaryEntries = (entries: readonly CharacterDictionaryEntry[], rawQuery: string, sort: CharacterDictionarySort = 'popular'): CharacterDictionaryEntry[] => {
  const query = normalizeTagQuery(rawQuery);
  const ranked = entries.flatMap(entry => {
    if (!query) return [{ entry, score: 0 }];
    const match = getCharacterMatch(entry, query);
    return match ? [{ entry: { ...entry, matchReason: match.reason }, score: match.score }] : [];
  });
  ranked.sort((a, b) => {
    const relevance = b.score - a.score;
    if (relevance) return relevance;
    if (sort === 'least') return a.entry.postCount - b.entry.postCount || a.entry.name.localeCompare(b.entry.name);
    if (sort === 'name-asc') return a.entry.name.localeCompare(b.entry.name);
    if (sort === 'name-desc') return b.entry.name.localeCompare(a.entry.name);
    return b.entry.postCount - a.entry.postCount || a.entry.name.localeCompare(b.entry.name);
  });
  return ranked.map(result => result.entry);
};

export const searchCharacterDictionary = async (rawQuery: string, limit = 200, sort: CharacterDictionarySort = 'popular'): Promise<CharacterDictionaryEntry[]> => {
  const query = normalizeTagQuery(rawQuery);
  if (!query) return [];
  const manifest = await loadManifest();
  const lookupTokens = getCharacterSearchLookupTokens(query);

  if (!lookupTokens.length || !manifest.characterSearchShards?.length) {
    // 单字中文/单字符无法生成 bigram token，或旧词库无倒排分片时，
    // 直接在全量轻量角色记录中做子串/多字段检索，避免漏掉名中/名尾包含该字的角色。
    if (manifest.characterSearchRecords) {
      const records = await loadCharacterSearchRecords(manifest);
      const candidates = records.map(([name, chinese, postCount]) => ({ name, chinese, postCount }));
      return filterCharacterDictionaryEntries(candidates, query, sort).slice(0, limit);
    }
    const { entries, isChineseQuery } = await loadQueryEntries(manifest, query);
    return entries
      .filter(entry => entry[2] === 4 && (isChineseQuery ? cleanChineseTagText(entry[1]) : entry[0]).toLowerCase().startsWith(query))
      .slice(0, limit)
      .map(entry => ({ ...mapCharacterEntry(entry), matchReason: isChineseQuery ? '中文名' : '英文 Tag' }));
  }

  const shardCount = manifest.characterSearchShardCount || manifest.characterSearchShards.length;
  const shardIndices = [...new Set(lookupTokens.map(token => hashCharacterSearchToken(token, shardCount)))];
  const loadedShards = new Map<number, Record<string, number[]>>();
  await Promise.all(shardIndices.map(async shardIndex => {
    loadedShards.set(shardIndex, await loadCharacterSearchShard(manifest, shardIndex));
  }));
  const postingLists = lookupTokens.map(token => loadedShards.get(hashCharacterSearchToken(token, shardCount))?.[token] || []);
  if (postingLists.some(indices => indices.length === 0)) return [];

  postingLists.sort((a, b) => a.length - b.length);
  const remainingSets = postingLists.slice(1).map(indices => new Set(indices));
  const candidateLimit = Math.max(limit * 5, 1000);
  const candidateIndices = postingLists[0]
    .filter(index => remainingSets.every(indices => indices.has(index)))
    .slice(0, candidateLimit);
  const records = await loadCharacterSearchRecords(manifest);
  const candidates = candidateIndices.flatMap(index => {
    const record = records[index];
    return record ? [{ name: record[0], chinese: record[1], postCount: record[2] }] : [];
  });
  return filterCharacterDictionaryEntries(candidates, query, sort).slice(0, limit);
};

export const preloadTagDictionary = () => {
  void loadManifest().then(async manifest => {
    // 预热中文角色补全所需的大文件：角色搜索记录（数 MB），聚焦输入框时提前加载，减少首字联想等待
    if (manifest.characterSearchRecords && !characterSearchRecordsPromise) {
      await loadCharacterSearchRecords(manifest).catch(error => console.warn('Character search records preload failed:', error));
    }
  }).catch(error => console.warn('Tag autocomplete is unavailable:', error));
};

export const resetTagDictionaryCache = () => {
  cacheVersion = Date.now();
  dictionaryGeneration++;
  manifestPromise = null;
  shardPromises.clear();
  characterSearchShardPromises.clear();
  characterSearchRecordsPromise = null;
};
