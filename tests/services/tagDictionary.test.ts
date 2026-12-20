// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  cleanChineseTagText,
  filterCharacterDictionaryEntries,
  getCharacterDictionaryEntries,
  getCharacterDictionaryPage,
  getPopularArtistDictionary,
  lookupTagCatalogEntries,
  lookupTagDictionaryEntries,
  resetTagDictionaryCache,
  searchCharacterDictionary,
  searchTagDictionary,
} from '../../services/tagDictionary';

type ShardEntry = [name: string, chinese: string, category: number, postCount: number, source: number];

const makeManifest = (generatedAt: string) => ({
  version: 1,
  generatedAt,
  count: 1,
  categoryCounts: {},
  categories: {},
  // 两字符英文查询走 shards[key]
  shards: { be: `shard-be-${generatedAt}.json` },
  chineseShards: {},
  popular: {},
  popularArtists: [],
  artistPageSize: 500,
  artistPages: [],
  artistNamePages: [],
  popularCharacters: [],
  characterPageSize: 500,
  characterPages: [],
  characterNamePages: [],
  characterSearchShardCount: 0,
  characterSearchShards: [],
  characterSearchRecords: '',
});

describe('tagDictionary reset 竞态', () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
    resetTagDictionaryCache();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    resetTagDictionaryCache();
  });

  const respondJson = (payload: unknown) => ({
    ok: true,
    status: 200,
    json: async () => payload,
  }) as Response;

  it('角色分组读取完整轻量名单且共享缓存，不受普通分页或搜索200条限制', async () => {
    const records = Array.from({ length: 260 }, (_, index) => [`role_${index}`, `角色${index}`, 260 - index]);
    const fetchMock = vi.fn(async (url: string) => respondJson(String(url).includes('manifest.json')
      ? { ...makeManifest('groups'), characterSearchRecords: 'character-records.json' } : records));
    vi.stubGlobal('fetch', fetchMock);
    const first = await getCharacterDictionaryEntries();
    expect(first).toHaveLength(260);
    expect(first[259]).toEqual({ name: 'role_259', chinese: '角色259', postCount: 1 });
    first[0].name = '本次调用的副本';
    expect((await getCharacterDictionaryEntries())[0].name).toBe('role_0');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls.map(([url]) => String(url))).toContain('/tag-data/character-records.json?v=groups');
  });

  it('分组角色筛选复用中英文多字段匹配和相关度排序，不截断后面的精确成员', () => {
    const entries = [
      ...Array.from({ length: 230 }, (_, index) => ({ name: `rem_variant_${index}`, chinese: '雷姆（其他作品）', postCount: 500 - index })),
      { name: 'rem_(re:zero)', chinese: '雷姆（从零开始）', postCount: 1 },
      { name: 'emilia_(re:zero)', chinese: '爱蜜莉雅（从零开始）', postCount: 900 },
    ];
    expect(filterCharacterDictionaryEntries(entries, '雷姆 从零').map(entry => entry.name)).toEqual(['rem_(re:zero)']);
    expect(filterCharacterDictionaryEntries(entries, 'rem re zero').map(entry => entry.name)).toEqual(['rem_(re:zero)']);
    expect(filterCharacterDictionaryEntries(entries, '', 'least')[0].name).toBe('rem_(re:zero)');
    expect(entries.at(-2)).not.toHaveProperty('matchReason');
  });

  it('批量精确识别画师和角色，不依赖中文，不把前缀或普通Tag当目录项，重复共享分片缓存', async () => {
    const entries: ShardEntry[] = [
      ['best_artist', '', 1, 42, 0], ['best_character', '', 4, 31, 0],
      ['best artist extra', '其他画师', 1, 100, 0], ['beautiful', '美丽', 0, 99, 0],
    ];
    const fetchMock = vi.fn(async (url: string) => respondJson(String(url).includes('manifest.json') ? makeManifest('catalog') : entries));
    vi.stubGlobal('fetch', fetchMock);
    const result = await lookupTagCatalogEntries(['BEST ARTIST', 'best_artist', 'best_character', 'best', 'beautiful']);
    expect([...result.keys()]).toEqual(['best artist', 'best character']);
    expect(result.get('best artist')).toMatchObject({ name: 'best_artist', chinese: '', category: 1, postCount: 42 });
    expect(result.get('best character')?.category).toBe(4);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    await lookupTagCatalogEntries(['best_artist']);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  /** 构造「旧 shard 在途时 reset」的真实竞态时序：旧 shard 挂起、放行后应作废并重试新 URL */
  it('reset 后在途旧分片请求作废：按新 manifest 的 URL 重试并返回新数据', async () => {
    const oldShard: ShardEntry[] = [['be-old', '旧词', 0, 10, 0]];
    const newShard: ShardEntry[] = [['be-new', '新词', 0, 20, 0]];

    // 旧代 shard 的放行闸
    let releaseOldShard!: (response: Response) => void;
    const oldShardPending = new Promise<Response>(resolve => { releaseOldShard = resolve; });

    let manifestCalls = 0;
    const fetchMock = vi.fn((url: string) => {
      const path = String(url);
      if (path.includes('manifest.json')) {
        // reset 前第 1 次 manifest → gen-a；reset 后重试的 manifest（新 ?v=）→ gen-b
        manifestCalls++;
        const generatedAt = manifestCalls === 1 ? 'gen-a' : 'gen-b';
        return Promise.resolve(respondJson(makeManifest(generatedAt)));
      }
      if (path.includes('shard-be-gen-b.json')) return Promise.resolve(respondJson(newShard));
      if (path.includes('shard-be-gen-a.json')) return oldShardPending; // 旧代 shard 在途
      return Promise.resolve(respondJson([]));
    });
    vi.stubGlobal('fetch', fetchMock);

    const firstQuery = searchTagDictionary('be');
    // 等 manifest 落地、旧 shard 请求已发出（在途）：fetch mock 无真实 IO，flush 微任务链
    for (let i = 0; i < 20; i++) await Promise.resolve();
    expect(fetchMock.mock.calls.length).toBe(2); // manifest(gen-a) + 旧 shard(挂起)

    // reset 发生在旧分片请求在途时
    resetTagDictionaryCache();

    // 放行旧分片 → 落地时代际不匹配 → 丢弃并重试（新 manifest → 新 shard URL）
    releaseOldShard(respondJson(oldShard));
    const suggestions = await firstQuery;

    // 旧分片 'be-old' 词条被丢弃，返回新代数据
    expect(suggestions.map(s => s.name)).toEqual(['be-new']);
    expect(fetchMock.mock.calls.length).toBe(4); // manifest-a + shard-a + manifest-b + shard-b
    const urls = fetchMock.mock.calls.map(([url]) => String(url));
    expect(urls.filter(u => u.includes('manifest.json'))).toHaveLength(2);
    expect(urls.some(u => u.includes('shard-be-gen-b.json'))).toBe(true);
  });

  it('无 reset 时普通搜索不受影响（manifest 与分片只请求一次并缓存）', async () => {
    const shard: ShardEntry[] = [['beautiful', '美丽', 0, 99, 0]];
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(respondJson(makeManifest('gen-a')))
      .mockResolvedValueOnce(respondJson(shard));
    vi.stubGlobal('fetch', fetchMock);

    const first = await searchTagDictionary('beautiful');
    expect(first.map(s => s.name)).toEqual(['beautiful']);
    // manifest + shard 各一次，shard 进缓存
    expect(fetchMock).toHaveBeenCalledTimes(2);

    // 再次搜索同前缀：命中缓存，不再发网络请求
    fetchMock.mockClear();
    const second = await searchTagDictionary('be');
    expect(second.map(s => s.name)).toEqual(['beautiful']);
    expect(fetchMock).toHaveBeenCalledTimes(0);
  });

  it('cleanChineseTagText 清洗原始下划线与全角括号多余空白', () => {
    expect(cleanChineseTagText('玛修·基列莱特（Fate/Grand_Order）')).toBe('玛修·基列莱特（Fate/Grand Order）');
    expect(cleanChineseTagText('丰川祥子（BanG_Dream!）')).toBe('丰川祥子（BanG Dream!）');
    expect(cleanChineseTagText('爱莉希雅（herrscher_of_human:_ego）（崩坏3）')).toBe('爱莉希雅（herrscher of human: ego）（崩坏3）');
    expect(cleanChineseTagText('日野下花帆（Love_Live!_莲之空女学院学园偶像俱乐部）')).toBe('日野下花帆（Love Live! 莲之空女学院学园偶像俱乐部）');
    expect(cleanChineseTagText('薇薇安娜_多布罗斯拉瓦（ ex-voto）（明日方舟）')).toBe('薇薇安娜 多布罗斯拉瓦（ex-voto）（明日方舟）');
    expect(cleanChineseTagText('锈（_.flow）')).toBe('锈（.flow）');
    expect(cleanChineseTagText('  （ herrscher of human ）  ')).toBe('（herrscher of human）');
    expect(cleanChineseTagText('___')).toBe('');
    expect(cleanChineseTagText('')).toBe('');
  });

  it('运行时读取旧版 v7 词库时自动清洗中文译名下划线与空白（含建议、画师、角色分页与全量记录）', async () => {
    const dirtyShard: ShardEntry[] = [
      ['mash kyrielight', '玛修·基列莱特（Fate/Grand_Order）', 4, 21339, 0],
      ['blue eyes', '蓝_眼睛', 0, 9000, 0],
    ];
    const dirtyArtist: ShardEntry = ['dirty_artist', '画师_A（BanG_Dream!）', 1, 500, 0];
    const dirtyRecords: [string, string, number][] = [
      ['mash kyrielight', '玛修·基列莱特（Fate/Grand_Order）', 21339],
      ['duchess (elden ring)', '', 200],
    ];
    const manifest = {
      ...makeManifest('dirty-v7'),
      version: 7,
      categoryCounts: { character: 1, artist: 1 },
      shards: { ma: 'shard-ma.json' },
      popularArtists: [dirtyArtist],
      characterPages: ['char-0000.json'],
      characterSearchRecords: 'char-records.json',
    };
    const fetchMock = vi.fn(async (url: string) => {
      const target = String(url);
      if (target.includes('manifest.json')) return respondJson(manifest);
      if (target.includes('shard-ma.json')) return respondJson(dirtyShard);
      if (target.includes('char-0000.json')) return respondJson([dirtyShard[0]]);
      if (target.includes('char-records.json')) return respondJson(dirtyRecords);
      return respondJson([]);
    });
    vi.stubGlobal('fetch', fetchMock);

    const suggestions = await searchTagDictionary('ma', 5);
    expect(suggestions[0].chinese).toBe('玛修·基列莱特（Fate/Grand Order）');

    const exact = await lookupTagDictionaryEntries(['mash kyrielight']);
    expect(exact.get('mash kyrielight')?.chinese).toBe('玛修·基列莱特（Fate/Grand Order）');

    const artists = await getPopularArtistDictionary(10);
    expect(artists[0].chinese).toBe('画师 A（BanG Dream!）');

    const page = await getCharacterDictionaryPage(0);
    expect(page.entries[0].chinese).toBe('玛修·基列莱特（Fate/Grand Order）');

    const records = await getCharacterDictionaryEntries();
    expect(records).toEqual([
      { name: 'mash kyrielight', chinese: '玛修·基列莱特（Fate/Grand Order）', postCount: 21339 },
      { name: 'duchess (elden ring)', chinese: '', postCount: 200 },
    ]);
  });

  it('单汉字角色检索走全量轻量记录，匹配前缀/名中/名尾/括号且兼容无译名角色', async () => {
    const records: [string, string, number][] = [
      ['zero (code geass)', '零（叛逆的鲁路修）', 500],
      ['zero_two', '零二', 8000],
      ['hitoki', '人识·零崎', 200],
      ['sakurai_rei', '樱井零', 350],
      ['rem (re:zero)', '雷姆（从零开始）', 12000],
      ['untranslated_hero', '', 900],
      ['other_char', '初音未来', 50000],
    ];
    const manifest = {
      ...makeManifest('single-cjk'),
      version: 7,
      characterSearchShardCount: 128,
      characterSearchShards: ['0000.json'],
      characterSearchRecords: 'char-records.json',
    };
    const fetchMock = vi.fn(async (url: string) => {
      const target = String(url);
      if (target.includes('manifest.json')) return respondJson(manifest);
      if (target.includes('char-records.json')) return respondJson(records);
      return respondJson({});
    });
    vi.stubGlobal('fetch', fetchMock);

    const results = await searchCharacterDictionary('零', 20);
    expect(results.map(item => item.name)).toEqual([
      'zero (code geass)',
      'zero_two',
      'sakurai_rei',
      'hitoki',
      'rem (re:zero)',
    ]);

    // 无中文译名角色也能被英文搜索与单字符搜索正常命中，不崩溃也不误标中文名
    const englishSingle = await searchCharacterDictionary('u', 20);
    expect(englishSingle.map(item => item.name)).toContain('untranslated_hero');
    expect(englishSingle.find(item => item.name === 'untranslated_hero')?.chinese).toBe('');
    expect(englishSingle.find(item => item.name === 'untranslated_hero')?.matchReason).toBe('英文 Tag');
  });

  it('按分类编号过滤词条且不被高频普通词挤出，单字符查询限定画师／角色时纳入热门榜单', async () => {
    const shard: ShardEntry[] = [
      ['star_sky', '星空', 0, 50000, 1],
      ['star_light', '星光', 0, 40000, 1],
      ['star_artist', '星画师', 1, 800, 1],
      ['star_series', '星之作品', 3, 600, 0],
      ['star_hero', '星主角', 4, 500, 1],
      ['star_meta', '星元数据', 5, 300, 0],
    ];
    const manifest = {
      ...makeManifest('cat'),
      shards: { st: 'shard-st-cat.json' },
      popular: { s: [['sky', '天空', 0, 99999, 1]] as ShardEntry[] },
      popularArtists: [['sakimichan', '画师S', 1, 30000, 1]] as ShardEntry[],
      popularCharacters: [['saber', '阿尔托莉雅', 4, 90000, 1]] as ShardEntry[],
    };
    const fetchMock = vi.fn(async (url: string) => respondJson(String(url).includes('manifest.json') ? manifest : shard));
    vi.stubGlobal('fetch', fetchMock);

    expect((await searchTagDictionary('st', 10, { categories: [1] })).map(item => item.name)).toEqual(['star_artist']);
    expect((await searchTagDictionary('st', 10, { categories: [3] })).map(item => item.name)).toEqual(['star_series']);
    expect((await searchTagDictionary('st', 10, { categories: [4] })).map(item => item.name)).toEqual(['star_hero']);
    expect((await searchTagDictionary('st', 10, { categories: [5] })).map(item => item.name)).toEqual(['star_meta']);
    expect((await searchTagDictionary('s', 10, { categories: [1] })).map(item => item.name)).toEqual(['sakimichan']);
    expect((await searchTagDictionary('s', 10, { categories: [4] })).map(item => item.name)).toEqual(['saber']);
  });
});

it('本机尚无词库（清单 404）时提示去设置下载，其他失败保留状态码，均可再次请求', async () => {
  resetTagDictionaryCache();
  // 新装手机 APK 曾直接显示英文「Tag dictionary manifest failed: 404」。
  const fetchMock = vi.fn()
    .mockResolvedValueOnce(new Response('{}', { status: 404 }))
    .mockResolvedValueOnce(new Response('', { status: 503 }));
  vi.stubGlobal('fetch', fetchMock);
  await expect(searchTagDictionary('blue')).rejects.toThrow('尚未下载 Tag 词库，请在全局设置「本地资源与模型」中更新 Tag 补全词库');
  await expect(searchTagDictionary('blue')).rejects.toThrow('Tag 词库读取失败（503），请稍后重试');
  expect(fetchMock).toHaveBeenCalledTimes(2);
  vi.unstubAllGlobals();
});
