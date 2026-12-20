import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getCollectionSourceImage: vi.fn(),
  getCoverSet: vi.fn(),
  getMobileOriginalUrl: vi.fn((url: string) => `mobile:${url}`),
}));

vi.mock('../../services/collectionFavorites', () => ({ getCollectionSourceImage: mocks.getCollectionSourceImage }));
vi.mock('../../services/danbooruService', () => ({ danbooruService: { getCoverSet: mocks.getCoverSet } }));
vi.mock('../../services/mobileImageCache', () => ({ getMobileOriginalUrl: mocks.getMobileOriginalUrl }));

import { buildCharacterVariantIndex, characterVariantFavoriteTarget, groupCharacterVariantKeys, resolveCharacterVariantMembershipKeys } from '../../services/characterVariants';
import type { CollectionImage } from '../../services/collectionFavorites';
import type { CharacterDictionaryEntry } from '../../services/tagDictionary';

const entry = (name: string, chinese = ''): CharacterDictionaryEntry => ({ name, chinese, postCount: 1 });
const base = 'ulrich von hutten (azur lane)';
const variants = ['ulrich von hutten (mayhem maid) (azur lane)', 'ulrich_von_hutten (ignition matrician) (azur lane)', 'ulrich von hutten (what comes after the bell) (azur lane)', 'ulrich von hutten (liebestrank) (azur lane)'];
const catalogKey = (tag: string) => `catalog:${tag}`;
const variantIndex = () => buildCharacterVariantIndex([base, ...variants].map(item => entry(item)));
const image = (sourceId: string, imageUrl = `https://${sourceId}.png`): CollectionImage => ({ sourceId, sourceType: 'character', imageUrl, title: sourceId });

beforeEach(() => {
  mocks.getCollectionSourceImage.mockReset();
  mocks.getCoverSet.mockReset();
  mocks.getMobileOriginalUrl.mockClear();
});
afterEach(() => vi.restoreAllMocks());

describe('buildCharacterVariantIndex', () => {
  it('只把同基础名、同作品且基础 Tag 存在的四个变体归为一组', () => {
    const names = ['ulrich von hutten (azur lane)', ...variants];
    const index = buildCharacterVariantIndex(names.map(item => entry(item)));
    expect(index.get('ulrich von hutten (liebestrank) (azur lane)')?.map(item => item.name)).toEqual(names);
  });

  it('不猜测多候选跨作品、cosplay、meme 或复杂括号关系', () => {
    const names = [
      'ulrich von hutten (azur lane)', 'ulrich von hutten (other game)', variants[0],
      'ulrich von hutten (mayhem maid) (another series)', 'ulrich von hutten (azur lane) (mayhem maid)',
      'ulrich von hutten (cosplay) (azur lane)', 'ulrich von hutten (meme) (azur lane)',
      'ulrich von hutten (summer (alt)) (azur lane)',
    ];
    const index = buildCharacterVariantIndex(names.map(item => entry(item)));
    expect(index.has('ulrich von hutten (mayhem maid) (another series)')).toBe(false);
    expect(index.has('ulrich von hutten (azur lane) (mayhem maid)')).toBe(false);
    expect(index.has('ulrich von hutten (cosplay) (azur lane)')).toBe(false);
    expect(index.has('ulrich von hutten (meme) (azur lane)')).toBe(false);
    expect(index.has('ulrich von hutten (summer (alt)) (azur lane)')).toBe(false);
  });

  it('规则 B：安全归并单括号服装/形态/版本变体与同作品变体', () => {
    const entries: CharacterDictionaryEntry[] = [
      entry('hatsune miku', '初音未来（VOCALOID）'),
      entry('hatsune miku (append)', '初音未来（Append）'),
      entry('hatsune miku (deep sea girl)', '深海少女（VOCALOID）'),
      entry('hatsune miku (ichi no sakura oka)', '初音未来（一之樱）（VOCALOID）'),
      entry('akemi homura', '晓美焰（魔法少女小圆）'),
      entry('akemi homura (magical girl)', '晓美焰（魔法少女）'),
      entry('gawr gura', '噶呜·古拉（hololive）'),
      entry('gawr gura (1st costume)', '噶呜·古拉（初始服装）（hololive）'),
      entry('konpaku youmu', '魂魄妖梦（东方Project）'),
      entry('konpaku youmu (ghost)', '魂魄妖梦（半灵）'),
      entry('kasane teto', '重音Teto（UTAU）'),
      entry('kasane teto (sv)', '重音特（Synthesizer_V）'),
      entry('kasane teto (utau)', '重音Teto（UTAU原设）'),
      entry('hatsune miku (cosplay)', '初音未来（Cosplay）'),
    ];
    const index = buildCharacterVariantIndex(entries);
    expect(index.get('hatsune miku (append)')?.map(item => item.name)).toEqual([
      'hatsune miku',
      'hatsune miku (append)',
      'hatsune miku (deep sea girl)',
      'hatsune miku (ichi no sakura oka)',
    ]);
    expect(index.get('akemi homura (magical girl)')?.[0].name).toBe('akemi homura');
    expect(index.get('gawr gura (1st costume)')?.[0].name).toBe('gawr gura');
    expect(index.get('konpaku youmu (ghost)')?.[0].name).toBe('konpaku youmu');
    expect(index.get('kasane teto (sv)')?.map(item => item.name)).toEqual([
      'kasane teto',
      'kasane teto (sv)',
      'kasane teto (utau)',
    ]);
    expect(index.has('hatsune miku (cosplay)')).toBe(false);
  });

  it('规则 B 负例：绝不把同名不同作品或作品歧义消解标签误并入无括号基础条目', () => {
    const entries: CharacterDictionaryEntry[] = [
      entry("jeanne d'arc", '贞德（Fate）'),
      entry("jeanne d'arc (fate)", '贞德（Fate）'),
      entry('okita souji', '冲田总司（Fate）'),
      entry('okita souji (fate)', '冲田总司（Fate）'),
      entry('tsukuyo', '月咏'),
      entry('tsukuyo (blue archive)', '月咏（蔚蓝档案）'),
      entry('akali', '阿卡丽（英雄联盟）'),
      entry('akali (league)', '阿卡丽（英雄联盟）'),
    ];
    const index = buildCharacterVariantIndex(entries);
    expect(index.has("jeanne d'arc (fate)")).toBe(false);
    expect(index.has('okita souji (fate)')).toBe(false);
    expect(index.has('tsukuyo (blue archive)')).toBe(false);
    expect(index.has('akali (league)')).toBe(false);
  });

  it('规则 C：跨作品联动变体仅在全词库唯一存在单作品基础且通过 C1/C2/C3 校验时归入', () => {
    const entries: CharacterDictionaryEntry[] = [
      // C3：非泛化单名（含数字/空格）
      entry('2b (nier:automata)', '2B（尼尔：机械纪元）'),
      entry('2b (brief respite) (azur lane)', '2B（休息的片刻）（碧蓝航线）'),
      entry('2b (cosplay) (azur lane)', '2B（Cosplay）（碧蓝航线）'),
      entry('the punisher (character)', '惩罚者'),
      entry('the punisher (aqua arsenal) (marvel)', '惩罚者（水上武器库）（漫威）'),
      // C1：括号顺序颠倒
      entry('pyra (xenoblade)', '焰（异度神剑）'),
      entry('pyra (xenoblade) (prototype)', '焰（原型）（异度神剑）'),
      // C2：作品名前缀/缩写同根
      entry('index (toaru majutsu no index)', '茵蒂克丝（魔法禁书目录）'),
      entry("index (john's pen mode) (toaru)", '茵蒂克丝（约翰的笔模式）（魔法禁书目录）'),
      // 负例：多候选同名、已有裸基础、泛化单名与舰艇拟人
      entry('sakura (naruto)', '春野樱（火影忍者）'),
      entry('sakura (street fighter)', '春日野樱（街头霸王）'),
      entry('sakura (swimsuit) (collab)', '樱（泳装）（联动）'),
      entry('james moriarty', '詹姆斯·莫里亚蒂'),
      entry('james moriarty (honkai impact)', '詹姆斯·莫里亚蒂（崩坏）'),
      entry('james moriarty (archer) (fate)', '詹姆斯·莫里亚蒂（Archer）（Fate）'),
      entry('freddy (spy x family)', '弗雷迪（间谍过家家）'),
      entry('freddy (fenrir) (dislyte)', '弗雷迪（芬里尔）（众神派对）'),
      entry('liam (wuthering waves)', '利亚姆（鸣潮）'),
      entry('liam (xolotl) (dislyte)', '利亚姆（希洛特）（众神派对）'),
      entry('js kaga (kancolle)', '加贺（舰队Collection）'),
      entry('js kaga (ddh-184) (personification)', '加贺（DDH-184）（拟人化）'),
    ];
    const index = buildCharacterVariantIndex(entries);
    expect(index.get('2b (brief respite) (azur lane)')?.map(item => item.name)).toEqual([
      '2b (nier:automata)',
      '2b (brief respite) (azur lane)',
    ]);
    expect(index.get('the punisher (aqua arsenal) (marvel)')?.[0].name).toBe('the punisher (character)');
    expect(index.get('pyra (xenoblade) (prototype)')?.[0].name).toBe('pyra (xenoblade)');
    expect(index.get("index (john's pen mode) (toaru)")?.[0].name).toBe('index (toaru majutsu no index)');
    expect(index.has('2b (cosplay) (azur lane)')).toBe(false);
    expect(index.has('sakura (swimsuit) (collab)')).toBe(false);
    expect(index.has('james moriarty (archer) (fate)')).toBe(false);
    expect(index.has('freddy (fenrir) (dislyte)')).toBe(false);
    expect(index.has('liam (xolotl) (dislyte)')).toBe(false);
    expect(index.has('js kaga (ddh-184) (personification)')).toBe(false);
  });
});

describe('characterVariantFavoriteTarget', () => {
  const group = variants.map((tag, index) => ({ tag, title: `胡滕变体 ${index + 1}`, prompt: `prompt ${index + 1}` }));

  it('仅大小写／下划线归一化用于定位，返回的成员 sourceId 保留原始 Tag', async () => {
    const target = characterVariantFavoriteTarget(image('ulrich_von_hutten_(liebestrank)_(azur_lane)'), group);
    expect(target.groupSourceIds).toEqual(group.map(item => item.tag));
    expect(target.sourceId).toBe('ulrich_von_hutten_(liebestrank)_(azur_lane)');
    mocks.getCoverSet.mockResolvedValue({ representative: { id: 9, sampleUrl: 'cover.png' }, candidates: [] });
    const result = await target.getGroup!();
    expect(result.map(item => item.sourceId)).toEqual(group.map(item => item.tag));
  });

  it('复用当前用户已收藏的成员，其他变体取代表封面且每个成员独立保留提示词', async () => {
    const saved = { ...image(group[0].tag, 'saved.png'), prompt: 'saved prompt' };
    mocks.getCollectionSourceImage.mockImplementation((type: string, tag: string) => type === 'character' && tag === group[0].tag ? saved : undefined);
    mocks.getCoverSet.mockResolvedValue({ representative: { id: 22, sampleUrl: 'representative.png' }, candidates: [{ id: 33, sampleUrl: 'other.png' }] });
    const result = await characterVariantFavoriteTarget(image('clicked'), group).getGroup!();
    expect(result[0]).toBe(saved);
    expect(mocks.getCoverSet).toHaveBeenCalledTimes(3);
    expect(result.slice(1).map(item => item.imageId)).toEqual(['22', '22', '22']);
    expect(result.slice(1).map(item => item.sourceId)).toEqual(group.slice(1).map(item => item.tag));
    expect(result.slice(1).map(item => item.prompt)).toEqual(['prompt 2', 'prompt 3', 'prompt 4']);
  });

  it('当前点击图优先，fixedSrc 直接使用，缺失封面时抛错', async () => {
    const groupWithFixed = group.map((item, index) => ({ ...item, ...(index === 1 ? { fixedSrc: 'fixed.png' } : {}) }));
    mocks.getCoverSet.mockResolvedValue({ representative: { id: 1, sampleUrl: 'cover.png' }, candidates: [] });
    const clicked = image(group[0].tag, 'clicked.png');
    const result = await characterVariantFavoriteTarget(clicked, groupWithFixed).getGroup!();
    expect(result[0]).toBe(clicked);
    expect(result[1].imageUrl).toBe('mobile:fixed.png');
    expect(mocks.getCoverSet).toHaveBeenCalledTimes(2);
    mocks.getCoverSet.mockResolvedValue({ representative: undefined, candidates: [] });
    await expect(characterVariantFavoriteTarget(image('other'), group.slice(0, 2)).getGroup!()).rejects.toThrow('代表封面');
  });

  it('不为单成员组构造收藏分组', () => {
    const current = image('only');
    expect(characterVariantFavoriteTarget(current, [group[0]])).toBe(current);
  });
});

describe('groupCharacterVariantKeys', () => {
  it('按首次出现位置只输出一次家族，并以范围内基础角色为代表', () => {
    const keys = [catalogKey(variants[2]), 'custom:one', catalogKey(base), catalogKey(variants[0]), catalogKey(variants[1]), catalogKey(variants[3])];
    expect(groupCharacterVariantKeys(keys, variantIndex())).toEqual([
      { id: catalogKey(base), representativeKey: catalogKey(base), memberKeys: [catalogKey(base), catalogKey(variants[2]), catalogKey(variants[0]), catalogKey(variants[1]), catalogKey(variants[3])] },
      { id: 'custom:one', representativeKey: 'custom:one', memberKeys: ['custom:one'] },
    ]);
  });

  it('基础角色不在范围时以排序首个成员代表，家族 id 仍使用原版 Tag', () => {
    const keys = [catalogKey(variants[3]), catalogKey(variants[1])];
    expect(groupCharacterVariantKeys(keys, variantIndex())).toEqual([
      { id: catalogKey(base), representativeKey: catalogKey(variants[3]), memberKeys: [catalogKey(variants[3]), catalogKey(variants[1])] },
    ]);
  });

  it('显式范围可补入尚未加载的同族成员，成员顺序沿用范围且代表排首位', () => {
    const keys = [catalogKey(variants[2])];
    const eligible = new Set([catalogKey(variants[1]), catalogKey(variants[2]), catalogKey(base), catalogKey(variants[0]), catalogKey(variants[3])]);
    expect(groupCharacterVariantKeys(keys, variantIndex(), eligible)).toEqual([
      { id: catalogKey(base), representativeKey: catalogKey(base), memberKeys: [catalogKey(base), catalogKey(variants[1]), catalogKey(variants[2]), catalogKey(variants[0]), catalogKey(variants[3])] },
    ]);
  });

  it('custom 同名身份与未知 Tag 保持独立，重复 key 只输出一次', () => {
    const keys = ['custom:first', 'custom:second', 'custom:first', catalogKey('unindexed character')];
    expect(groupCharacterVariantKeys(keys, variantIndex())).toEqual([
      { id: 'custom:first', representativeKey: 'custom:first', memberKeys: ['custom:first'] },
      { id: 'custom:second', representativeKey: 'custom:second', memberKeys: ['custom:second'] },
      { id: catalogKey('unindexed character'), representativeKey: catalogKey('unindexed character'), memberKeys: [catalogKey('unindexed character')] },
    ]);
  });

  it('忽略不在显式范围内的 seed，并按首个符合范围的身份定位家族', () => {
    const keys = [catalogKey(variants[0]), 'custom:between', catalogKey(variants[1])];
    const eligible = new Set(['custom:between', catalogKey(variants[1])]);
    expect(groupCharacterVariantKeys(keys, variantIndex(), eligible)).toEqual([
      { id: 'custom:between', representativeKey: 'custom:between', memberKeys: ['custom:between'] },
      { id: catalogKey(base), representativeKey: catalogKey(variants[1]), memberKeys: [catalogKey(variants[1])] },
    ]);
  });

  it('旧来源 Tag 的大小写和下划线不匹配词库原文时仍按原 key 独立回显', () => {
    const legacyKey = 'catalog:ULRICH_VON_HUTTEN_(MAYHEM_MAID)_(AZUR_LANE)';
    expect(groupCharacterVariantKeys([legacyKey], variantIndex(), new Set([legacyKey]))).toEqual([
      { id: legacyKey, representativeKey: legacyKey, memberKeys: [legacyKey] },
    ]);
  });
});

describe('resolveCharacterVariantMembershipKeys', () => {
  it('从任一目录角色补齐原版和全量变体，不把自定义同名身份混入词库家族', () => {
    const custom = 'custom:character-chain';
    const result = resolveCharacterVariantMembershipKeys([catalogKey(variants[2]), custom], variantIndex());
    expect(result).toEqual(expect.arrayContaining([catalogKey(base), ...variants.map(catalogKey), custom]));
    expect(result).toHaveLength(6);
  });

  it('保留无家族的原 key 并按 Set 语义去重', () => {
    const keys = ['custom:one', catalogKey('unknown character'), 'custom:one'];
    expect(resolveCharacterVariantMembershipKeys(keys, variantIndex())).toEqual(['custom:one', catalogKey('unknown character')]);
  });

  it('旧下划线和大小写 alias 保留原身份，同时补齐 canonical 家族且不重复', () => {
    const alias = 'catalog:ULRICH_VON_HUTTEN_(MAYHEM_MAID)_(AZUR_LANE)';
    const result = resolveCharacterVariantMembershipKeys([alias, catalogKey(base), alias], variantIndex());
    expect(result[0]).toBe(alias);
    expect(result).toEqual(expect.arrayContaining([alias, catalogKey(base), ...variants.map(catalogKey)]));
    expect(result).toHaveLength(6);
  });
});
