export interface ParsedCharacterDisplay {
  fullName: string;
  displayName: string;
  workName: string;
  variantLabel: string;
}

/** 仅作为作品/引擎名（即使英文侧有版本限定词如 `sv` / `deep sea girl`）的括号标签。 */
const SERIES_QUALIFIER_PATTERN = /^(?:utau|vocaloid|synthesizer v|synth ?v|cevio)$/i;

/**
 * 角色括号限定词判断（用于区分服装/性别/形态/版本变体与作品名）。
 * 采用整段锚定匹配，避免将 `hollow knight`、`summer pockets`、`魔法少女小圆` 等作品名误判为变体。
 */
const CHARACTER_VARIANT_QUALIFIER_PATTERN = new RegExp(
  `^(?:${[
    // 英文：性别、年龄、体型、种族/形态
    '(?:male|female|boy|girl|young|younger|adult|child|kid|loli|shota|old|older|aged|elder|teen|timeskip|post[- ]timeskip|pre[- ]timeskip|genderbent|genderswap|human|ghost|spirit|cat|dog|fox|wolf|bear|bunny|dragon|slime|chibi|smol|mini|tallman|dwarf|elf|demon|angel|vampire|zombie|mermaid|centaur|robot|mecha|cyborg|doll|plush|pet|feral|furry|anthro|monster|beast|blob|full|hangry)',
    // 英文：服装、制服、装扮、季节/节日造型
    '(?:\\d+(?:st|nd|rd|th)\\s+(?:costume|outfit|uniform|dress|suit|form|stage|version|ver\\.?))',
    '(?:first|second|third|fourth|final|\\d+(?:st|nd|rd|th))\\s+(?:ascension|form|forme|stage|phase|outfit|costume|version)',
    '(?:(?:.+\\s+)?(?:costume|outfit|uniform|dress|armor|armour|wear|attire|plugsuit|bodysuit|catsuit|swimsuit|bikini|yukata|kimono|hanfu|cheongsam|qipao|hoodie|sweater|coat|jacket|apron|robe|cloak|cape|jersey|sportswear|loungewear|sleepwear|nightgown|pajamas|school uniform|gym uniform|china dress|bunny girl|shrine maiden|race queen|formal|gala|wedding|bride|groom|tuxedo))',
    '(?:(?:original|bunny|battle|combat|racing|pilot|space|flight|stealth|mech|power|swim|zero|plug|body|cat)\\s+suit|suit)',
    '(?:(?:tactical|battle|combat|waterfront|winter|summer)\\s+gear)',
    '(?:maid|butler|bunny|nurse|waitress|waiter|idol|cheerleader|sailor|casual|streetwear|santa|reindeer|halloween|christmas|xmas|new year|valentine|easter|summer|winter|spring|autumn|fall|festival|concert|stage|battle|combat|tactical|military|police|pilot|chef|doctor|teacher|student|miko|priest|priestess|nun|witch|wizard|knight|princess|prince|queen|king|pirate|cowboy|ninja|samurai|shinobi|racing|sports|snow|sakura|initial|default|original|classic|retro|vintage|proto|prototype|concept|beta|alpha|alt|alternate|alternative|recolor|shiny|palette|damaged|injured|wet|unmasked|masked|helmet|hooded|armored|unarmored|sleeping|sleep)',
    // 英文：变体形态、职阶、再临、版本与声库版本
    '(?:magical girl|demi-servant|servant|alter|lily|avenger|ruler|archer|saber|lancer|rider|caster|assassin|berserker|foreigner|pretender|mooncancer|moon cancer|shielder|extra)',
    '(?:deep sea girl|dangerous beast|original suit|old design|new design|pc[- ]98|windows|timeskip|senpai|kouhai)',
    '(?:(?:.+\\s+)?(?:form|forme|mode|state|ascension|ver\\.?|version|variant|edition|design|model|style|skin))',
    '(?:(?:ver\\.?|version|stage|phase|mark|mk\\.?|model)\\s*[\\w.-]+|type\\s+[\\w.-]+|type[- ]?\\d[\\w.-]*)',
    '(?:append|nt|sv|utau|v\\d+(?:\\.\\d+)*|v4x|vocaloid\\s*\\d+|\\d+\\.\\d+)',
    '(?:solid|soft|dark|light|sweet|vivid|whisper|power|normal|base|true|fake|shadow|evil|corrupted|awakened|mega|gmax|gigantamax|alolan|galarian|hisuian|paldean|regional)',
    '(?:no\\s+(?:hat|jacket|coat|glasses|mask|helmet|cape|cloak|apron|scarf|tie|ribbon|gloves|boots|shoes|armor|hood)|glasses|hat|ponytail|twintails|short hair|long hair|hair down|hair up)',
    // 中文：性别、年龄、体型、种族/形态
    '(?:男|男性|女|女性|少年|少女|青年|幼年|童年|成年|老年|长大|年轻|小孩|正太|萝莉|时间跳跃后|时间跳跃前|性转|半灵|人类|人类形态|猫|猫形态|犬|狗|狐|狐狸|兽化|q版|玩偶|娃娃|人形|拟人|拟人化|塔尔曼|球状形象|满腹花纹|空腹花纹)',
    // 中文：服装、造型、季节、节日（含常见后缀）
    '(?:初始服装|初始|默认|原设|经典|经典战衣|原版|旧设|新设|初期|限定|换装|皮肤|异色|异色版|闪光|泳装|水着|比基尼|死库水|兔女郎|女仆|执事|护士|水手服|校服|体操服|运动服|睡衣|浴衣|和服|巫女|旗袍|汉服|婚纱|花嫁|新娘|圣诞|万圣节|新春|正月|新年|情人节|夏日|夏季|冬装|冬季|春装|秋季|秋装|祭典|赛车|偶像|啦啦队|修女|神父|骑士|装甲|铠甲|机甲|原型|私服|便服|常服|礼服|洋装|连衣裙|裙装|战衣|战斗服|战斗装|演出服|舞台装|制服|战损|受损|破损|长发|短发|马尾|双马尾|披发|眼镜|无帽|脱外套|面具|摘面具|戴面具)',
    '(?:第[一二三四五六七八九十\\d]+(?:套服装|再临|阶段|形态|破|次?突破))',
    '(?:灵基突破|限界突破)',
    '(?:.*(?:服装|制服|决战服|战衣|战斗服|礼服|女仆装|校服|体操服|运动服|水手服|泳装|泳装版|私服版|异色版|形态|模式|再临|套装|原设))',
    // 中文：职阶、形态、版本
    '(?:魔法少女|亚从者|状态|阶段|满破|初破|二破|三破|四破|终破|觉醒|黑化|暗堕|堕落|反转|异格|sp|alter|lily|幼体|完全体|究极体|成熟期|成长期|超级|超进化|阿罗拉|伽勒尔|洗翠|帕底亚|版本|初代|二代|三代|雪未来|雪初音|樱初音|赛车初音|深海少女|危险野兽|改|改二|乙改|丙改|丁改|mod\\d*)',
  ].join('|')})$`,
  'i',
);

const TRAILING_GROUPS_PATTERN = /^(.+?)\s*((?:[（(][^（）()]+[）)]\s*)+)$/;
const GROUP_ITEM_PATTERN = /[（(]([^（）()]+)[）)]/g;

/** 规范化角色展示文本：下划线转空格、合并空白，并去除全角括号内外紧贴的多余空白。 */
export function cleanCharacterLabelText(raw: string): string {
  if (!raw) return '';
  return raw
    .replaceAll('_', ' ')
    .replace(/\s+/g, ' ')
    .replace(/\s*（\s*/g, '（')
    .replace(/\s*）\s*/g, '）')
    .trim();
}

/** 判断括号限定词是否属于服装/性别/形态/版本变体（而非作品名）。 */
export function isVariantQualifier(qualifier: string): boolean {
  const cleaned = cleanCharacterLabelText(qualifier);
  if (!cleaned) return false;
  return CHARACTER_VARIANT_QUALIFIER_PATTERN.test(cleaned);
}

function splitTrailingParenGroups(text: string): { base: string; groups: string[] } | null {
  const match = TRAILING_GROUPS_PATTERN.exec(text);
  if (!match) return null;
  const groups = [...match[2].matchAll(GROUP_ITEM_PATTERN)]
    .map(part => cleanCharacterLabelText(part[1]))
    .filter(Boolean);
  if (groups.length === 0) return null;
  const base = cleanCharacterLabelText(match[1]);
  if (!base) return null;
  return { base, groups };
}

function wrapGroups(groups: readonly string[], useFullwidth: boolean): string {
  const open = useFullwidth ? '（' : ' (';
  const close = useFullwidth ? '）' : ')';
  return groups.map(group => `${open}${group}${close}`).join('');
}

/** 拆解角色展示名、作品名与变体限定，避免把性别/服装/形态误拆成作品名。 */
export function parseCharacterDisplay(entry: { name: string; chinese?: string }): ParsedCharacterDisplay {
  const cleanedChinese = cleanCharacterLabelText(entry.chinese || '');
  const cleanedName = cleanCharacterLabelText(entry.name || '');
  const usingChinese = Boolean(cleanedChinese);
  const fullName = usingChinese ? cleanedChinese : cleanedName;
  if (!fullName) {
    return { fullName: '', displayName: '', workName: '', variantLabel: '' };
  }

  const parsedTarget = splitTrailingParenGroups(fullName);
  if (!parsedTarget) {
    return { fullName, displayName: fullName, workName: '', variantLabel: '' };
  }

  const { base, groups } = parsedTarget;
  const parsedEnglish = usingChinese ? splitTrailingParenGroups(cleanedName) : null;
  const englishGroups = parsedEnglish?.groups ?? [];
  const lastGroup = groups[groups.length - 1];

  if (groups.length >= 2) {
    const lastIsVariant = isVariantQualifier(lastGroup);
    if (lastIsVariant) {
      return {
        fullName,
        displayName: `${base}${wrapGroups(groups, usingChinese)}`,
        workName: '',
        variantLabel: groups.join(' · '),
      };
    }
    const variantGroups = groups.slice(0, -1);
    return {
      fullName,
      displayName: `${base}${wrapGroups(variantGroups, usingChinese)}`,
      workName: lastGroup,
      variantLabel: variantGroups.join(' · '),
    };
  }

  // 单个括号限定：中文为 `VOCALOID`/`UTAU`/`Synthesizer V` 等引擎名时一律提取为作品名
  const lastIsSeriesLabel = usingChinese && SERIES_QUALIFIER_PATTERN.test(lastGroup);
  const lastIsVariant = !lastIsSeriesLabel && (
    isVariantQualifier(lastGroup)
    || (usingChinese && englishGroups.length >= 1 && isVariantQualifier(englishGroups[englishGroups.length - 1]))
  );

  if (lastIsVariant) {
    return {
      fullName,
      displayName: `${base}${wrapGroups([lastGroup], usingChinese)}`,
      workName: '',
      variantLabel: lastGroup,
    };
  }

  return {
    fullName,
    displayName: base,
    workName: lastGroup,
    variantLabel: '',
  };
}
