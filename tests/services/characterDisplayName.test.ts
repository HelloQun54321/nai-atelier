import { describe, expect, it } from 'vitest';
import { cleanCharacterLabelText, isVariantQualifier, parseCharacterDisplay } from '../../services/characterDisplayName';

describe('cleanCharacterLabelText', () => {
  it('将下划线转为空格、合并空白并清理全角括号内外紧贴空白', () => {
    expect(cleanCharacterLabelText('玛修·基列莱特（Fate/Grand_Order）')).toBe('玛修·基列莱特（Fate/Grand Order）');
    expect(cleanCharacterLabelText('  初音未来 （ VOCALOID ）  ')).toBe('初音未来（VOCALOID）');
    expect(cleanCharacterLabelText('一之濑明日奈 （ 兔女郎 ） （ 蔚蓝档案 ）')).toBe('一之濑明日奈（兔女郎）（蔚蓝档案）');
    expect(cleanCharacterLabelText('a___b   c')).toBe('a b c');
    expect(cleanCharacterLabelText('')).toBe('');
  });
});

describe('isVariantQualifier', () => {
  it('识别常见英文与中文变体、服装、性别与声库版本限定词', () => {
    for (const q of [
      '1st costume', 'magical girl', 'append', 'nt', 'sv', 'utau',
      'vocaloid4', 'ghost', 'young', 'adult', 'swimsuit', 'bunny',
      'maid', 'uniform', 'casual', 'winter', 'summer', 'pc-98',
      'alter', 'lily', 'deep sea girl', 'racing', 'snow', 'sakura',
      'ver. 2', 'second ascension', 'polar chaldea uniform', 'original suit',
      '女', '男', '初始服装', '魔法少女', '兔女郎', '泳装', '水着',
      '第二再临', '猫形态', '半灵', 'UTAU原设', '极地迦勒底制服',
    ]) {
      expect(isVariantQualifier(q), q).toBe(true);
    }
  });

  it('不把作品名或空字符串误判为变体限定词', () => {
    for (const work of [
      '', '   ', 'VOCALOID', 'Fate', 'Fate/Grand Order', 'blue archive',
      'azur lane', 'nier:automata', 'elden ring', 'hololive', '东方Project',
      '蔚蓝档案', '魔法少女小圆', '尼尔：机械纪元', 'hollow knight',
      'princess connect!', 'summer pockets', 'dark souls', 'angel beats!',
      "miss kobayashi's dragon maid", 'sakura wars', 'witch hat atelier',
      'guilty gear', 'metal gear', 'mobile suit', 'astral party',
      'type-moon', '天元突破', 'cevio', 'synthesizer v',
    ]) {
      expect(isVariantQualifier(work), work).toBe(false);
    }
  });
});

describe('parseCharacterDisplay', () => {
  it('拆解单括号作品名与下划线', () => {
    expect(parseCharacterDisplay({ name: 'hatsune miku', chinese: '初音未来（VOCALOID）' })).toEqual({
      fullName: '初音未来（VOCALOID）',
      displayName: '初音未来',
      workName: 'VOCALOID',
      variantLabel: '',
    });

    expect(parseCharacterDisplay({ name: 'mash kyrielight', chinese: '玛修·基列莱特（Fate/Grand_Order）' })).toEqual({
      fullName: '玛修·基列莱特（Fate/Grand Order）',
      displayName: '玛修·基列莱特',
      workName: 'Fate/Grand Order',
      variantLabel: '',
    });

    expect(parseCharacterDisplay({ name: '2b (nier:automata)', chinese: '2B（尼尔：机械纪元）' })).toEqual({
      fullName: '2B（尼尔：机械纪元）',
      displayName: '2B',
      workName: '尼尔：机械纪元',
      variantLabel: '',
    });
  });

  it('多括号时保留变体在展示名并提取末尾作品名', () => {
    expect(parseCharacterDisplay({ name: 'asuna (bunny) (blue archive)', chinese: '一之濑明日奈（兔女郎）（蔚蓝档案）' })).toEqual({
      fullName: '一之濑明日奈（兔女郎）（蔚蓝档案）',
      displayName: '一之濑明日奈（兔女郎）',
      workName: '蔚蓝档案',
      variantLabel: '兔女郎',
    });

    expect(parseCharacterDisplay({ name: 'fujimaru ritsuka (male)', chinese: '藤丸立香（男）（Fate/Grand_Order）' })).toEqual({
      fullName: '藤丸立香（男）（Fate/Grand Order）',
      displayName: '藤丸立香（男）',
      workName: 'Fate/Grand Order',
      variantLabel: '男',
    });

    expect(parseCharacterDisplay({ name: 'gawr gura (1st costume)', chinese: '噶呜·古拉（初始服装）（hololive）' })).toEqual({
      fullName: '噶呜·古拉（初始服装）（hololive）',
      displayName: '噶呜·古拉（初始服装）',
      workName: 'hololive',
      variantLabel: '初始服装',
    });
  });

  it('多括号但末位仍为变体限定时不误拆为作品名', () => {
    expect(parseCharacterDisplay({
      name: 'sessyoin kiara (swimsuit mooncancer) (second ascension)',
      chinese: '杀生院祈荒（泳装MoonCancer）（第二再临）',
    })).toEqual({
      fullName: '杀生院祈荒（泳装MoonCancer）（第二再临）',
      displayName: '杀生院祈荒（泳装MoonCancer）（第二再临）',
      workName: '',
      variantLabel: '泳装MoonCancer · 第二再临',
    });
  });

  it('单括号为性别、服装、形态或版本限定时保留在展示名', () => {
    expect(parseCharacterDisplay({ name: 'fujimaru ritsuka (female)', chinese: '藤丸立香（女）' })).toEqual({
      fullName: '藤丸立香（女）',
      displayName: '藤丸立香（女）',
      workName: '',
      variantLabel: '女',
    });

    expect(parseCharacterDisplay({ name: 'akemi homura (magical girl)', chinese: '晓美焰（魔法少女）' })).toEqual({
      fullName: '晓美焰（魔法少女）',
      displayName: '晓美焰（魔法少女）',
      workName: '',
      variantLabel: '魔法少女',
    });

    expect(parseCharacterDisplay({ name: 'kasane teto (sv)', chinese: '重音特（Synthesizer_V）' })).toEqual({
      fullName: '重音特（Synthesizer V）',
      displayName: '重音特',
      workName: 'Synthesizer V',
      variantLabel: '',
    });

    expect(parseCharacterDisplay({ name: 'hatsune miku (deep sea girl)', chinese: '深海少女（VOCALOID）' })).toEqual({
      fullName: '深海少女（VOCALOID）',
      displayName: '深海少女',
      workName: 'VOCALOID',
      variantLabel: '',
    });

    expect(parseCharacterDisplay({ name: 'kasane teto (utau)', chinese: '重音Teto（UTAU原设）' })).toEqual({
      fullName: '重音Teto（UTAU原设）',
      displayName: '重音Teto（UTAU原设）',
      workName: '',
      variantLabel: 'UTAU原设',
    });

    expect(parseCharacterDisplay({ name: 'kasane teto', chinese: '重音Teto（UTAU）' })).toEqual({
      fullName: '重音Teto（UTAU）',
      displayName: '重音Teto',
      workName: 'UTAU',
      variantLabel: '',
    });
  });

  it('未翻译角色回退到英文名并保留单括号形态或拆解作品名', () => {
    expect(parseCharacterDisplay({ name: 'duchess (elden ring)', chinese: '' })).toEqual({
      fullName: 'duchess (elden ring)',
      displayName: 'duchess',
      workName: 'elden ring',
      variantLabel: '',
    });

    expect(parseCharacterDisplay({ name: 'hatsune miku (append)', chinese: '' })).toEqual({
      fullName: 'hatsune miku (append)',
      displayName: 'hatsune miku (append)',
      workName: '',
      variantLabel: 'append',
    });
  });

  it('无括号与空输入原样返回', () => {
    expect(parseCharacterDisplay({ name: 'remilia scarlet', chinese: '蕾米莉亚·斯卡雷特' })).toEqual({
      fullName: '蕾米莉亚·斯卡雷特',
      displayName: '蕾米莉亚·斯卡雷特',
      workName: '',
      variantLabel: '',
    });

    expect(parseCharacterDisplay({ name: '', chinese: '' })).toEqual({
      fullName: '',
      displayName: '',
      workName: '',
      variantLabel: '',
    });
  });
});
