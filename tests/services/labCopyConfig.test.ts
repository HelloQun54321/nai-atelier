import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  buildLabCopySnapshot,
  clearLabCopyHistory,
  formatLabCopyAsJson,
  formatLabCopyAsText,
  hasLabCopyableContent,
  MAX_LAB_COPY_HISTORY,
  readLabCopyHistory,
  recordLabCopyHistory,
} from '../../services/labCopyConfig';
import { extractRawMetadataFromJsonText, parseNovelAIMetadata } from '../../services/metadataService';
import type { NAIParams } from '../../types';

const sampleParams = (patch: Partial<NAIParams> = {}): NAIParams => ({
  model: 'nai-diffusion-5-full',
  width: 832,
  height: 1216,
  steps: 28,
  scale: 5,
  sampler: 'k_euler_ancestral',
  noiseSchedule: 'karras',
  seed: 123456,
  qualityToggle: true,
  ucPreset: 4,
  cfgRescale: 0.2,
  variety: true,
  useCoords: true,
  characters: [
    { id: 'c1', name: '初音', prompt: 'hatsune miku, smiling', negativePrompt: 'bad hands', x: 0.2, y: 0.7, enabled: true },
    { id: 'c2', name: '已停用角色', prompt: 'should skip', negativePrompt: 'skip neg', x: 0.5, y: 0.5, enabled: false },
    { id: 'c3', name: '空角色', prompt: '   ', negativePrompt: '', x: 0.5, y: 0.5, enabled: true },
    { id: 'c4', prompt: 'girl2, waving', negativePrompt: '', x: 0.8, y: 0.6, enabled: true },
  ],
  ...patch,
});

describe('labCopyConfig', () => {
  it('构建快照只保留已启用且非空的角色，并支持 Medium 模型屏蔽负面词', () => {
    const snap = buildLabCopySnapshot({
      positive: '1girl, masterpiece',
      negative: 'lowres, bad anatomy',
      params: sampleParams(),
    });
    expect(snap.characters).toHaveLength(2);
    expect(snap.characters[0]).toMatchObject({ name: '初音', prompt: 'hatsune miku, smiling', negativePrompt: 'bad hands', x: 0.2, y: 0.7 });
    expect(snap.characters[1]).toMatchObject({ prompt: 'girl2, waving', negativePrompt: '', x: 0.8, y: 0.6 });

    const mediumSnap = buildLabCopySnapshot({
      positive: '1girl',
      negative: 'should hide',
      params: sampleParams({ model: 'nai-diffusion-5-full-medium' }),
    });
    expect(mediumSnap.negative).toBe('');
    expect(mediumSnap.characters[0].negativePrompt).toBe('');
  });

  it('可读文本格式按勾选输出正负面、角色与参数，未启用角色不出现', () => {
    const snap = buildLabCopySnapshot({
      positive: '1girl, outdoor',
      negative: 'lowres',
      params: sampleParams(),
    });
    const text = formatLabCopyAsText(snap, { positive: true, negative: true, characters: true, params: true });
    expect(text).toContain('正面：\n1girl, outdoor');
    expect(text).toContain('负面：\nlowres');
    expect(text).toContain('角色 1（初音，坐标 0.2, 0.7）：\nhatsune miku, smiling');
    expect(text).toContain('角色 1（初音，坐标 0.2, 0.7） 负面：\nbad hands');
    expect(text).toContain('角色 2（坐标 0.8, 0.6）：\ngirl2, waving');
    expect(text).not.toContain('should skip');
    expect(text).toContain('832×1216');
    expect(text).toContain('Seed：123456');
    expect(text).toContain('Variety+：开');
  });

  it('JSON 格式可被 metadataService 无损解析（完整配置与仅角色局部复制均成立）', () => {
    const snap = buildLabCopySnapshot({
      positive: '1girl, cinematic lighting',
      negative: 'blurry',
      params: sampleParams({ qualityToggle: false, ucPreset: 1 }),
    });

    // 1. 完整配置往返
    const fullJson = formatLabCopyAsJson(snap, { positive: true, negative: true, characters: true, params: true });
    const parsedFull = parseNovelAIMetadata(extractRawMetadataFromJsonText(fullJson));
    expect(parsedFull.prompt).toBe('1girl, cinematic lighting');
    expect(parsedFull.negativePrompt).toBe('blurry');
    expect(parsedFull.params.model).toBe('nai-diffusion-5-full');
    expect(parsedFull.params.steps).toBe(28);
    expect(parsedFull.params.scale).toBe(5);
    expect(parsedFull.params.seed).toBe(123456);
    expect(parsedFull.params.cfgRescale).toBe(0.2);
    expect(parsedFull.params.variety).toBe(true);
    expect(parsedFull.params.qualityToggle).toBe(false);
    expect(parsedFull.params.ucPreset).toBe(1);
    expect(parsedFull.params.useCoords).toBe(true);
    expect(parsedFull.params.characters).toHaveLength(2);
    expect(parsedFull.params.characters?.[0]).toMatchObject({ name: '初音', prompt: 'hatsune miku, smiling', negativePrompt: 'bad hands', x: 0.2, y: 0.7 });
    expect(parsedFull.copyParts).toEqual({ positive: true, negative: true, characters: true, params: true });

    // 2. 仅复制所有角色：解析后保留 copyParts 标记，不把原始 JSON 字符串当成全局正面
    const charsOnlyJson = formatLabCopyAsJson(snap, { positive: false, negative: false, characters: true, params: false });
    const parsedChars = parseNovelAIMetadata(extractRawMetadataFromJsonText(charsOnlyJson));
    expect(parsedChars.prompt).toBe('');
    expect(parsedChars.negativePrompt).toBe('');
    expect(parsedChars.copyParts).toEqual({ positive: false, negative: false, characters: true, params: false });
    expect(parsedChars.params.useCoords).toBe(true);
    expect(parsedChars.params.characters).toHaveLength(2);
    expect(parsedChars.params.characters?.[0]).toMatchObject({ name: '初音', prompt: 'hatsune miku, smiling', negativePrompt: 'bad hands' });
  });

  it('hasLabCopyableContent 正确判断勾选范围是否有可复制内容', () => {
    const emptySnap = buildLabCopySnapshot({
      positive: '',
      negative: '',
      params: sampleParams({ characters: [] }),
    });
    expect(hasLabCopyableContent(emptySnap, { positive: true, negative: true, characters: true, params: false })).toBe(false);
    expect(hasLabCopyableContent(emptySnap, { positive: false, negative: false, characters: false, params: true })).toBe(true);
  });
});

describe('labCopyHistory', () => {
  const store = new Map<string, string>();
  beforeEach(() => {
    store.clear();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => { store.set(key, value); },
      removeItem: (key: string) => { store.delete(key); },
      clear: () => { store.clear(); },
    });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('记录无损 JSON 摘要、按内容去重并限制最多保留条数', () => {
    const snap = buildLabCopySnapshot({
      positive: '1girl, cinematic lighting',
      negative: 'lowres',
      params: sampleParams(),
      sourceName: '测试画风',
    });

    const first = recordLabCopyHistory(snap, { positive: false, negative: false, characters: true, params: false }, 1000);
    expect(first).toHaveLength(1);
    expect(first[0]).toMatchObject({
      label: '仅角色 (2)',
      preview: '初音 · girl2, waving',
      sourceName: '测试画风',
      characterCount: 2,
    });
    const parsed = parseNovelAIMetadata(extractRawMetadataFromJsonText(first[0].json));
    expect(parsed.copyParts).toEqual({ positive: false, negative: false, characters: true, params: false });
    expect(parsed.params.characters).toHaveLength(2);

    // 同一内容再次复制时去重置顶，不产生重复条目
    const deduped = recordLabCopyHistory(snap, { positive: false, negative: false, characters: true, params: false }, 2000);
    expect(deduped).toHaveLength(1);
    expect(deduped[0].copiedAt).toBe(2000);

    // 超过上限时截断为 MAX_LAB_COPY_HISTORY
    for (let i = 0; i < MAX_LAB_COPY_HISTORY + 3; i += 1) {
      const nextSnap = buildLabCopySnapshot({
        positive: `prompt_${i}`,
        negative: '',
        params: sampleParams({ characters: [] }),
      });
      recordLabCopyHistory(nextSnap, { positive: true, negative: false, characters: false, params: false }, 3000 + i);
    }
    const list = readLabCopyHistory();
    expect(list).toHaveLength(MAX_LAB_COPY_HISTORY);
    expect(list[0].preview).toBe(`prompt_${MAX_LAB_COPY_HISTORY + 2}`);

    clearLabCopyHistory();
    expect(readLabCopyHistory()).toEqual([]);
  });
});
