// @vitest-environment jsdom
import { describe, expect, it, beforeEach } from 'vitest';
import {
  areAllLabSectionsLocked,
  countLockedCharacters,
  describePreservedLocks,
  mergeCharactersWithLocks,
  mergeImageEditDraftWithLocks,
  mergeParamsWithLocks,
  mergeTextToImageWithLocks,
} from '../../services/labLocks';
import { placeTagsInCharacterSlot } from '../../services/labModeTools';
import {
  createLabImageEditDraft,
  createLabWorkspaceSession,
  LAB_DEFAULT_PARAMS,
  loadLabWorkspaceSession,
  saveLabWorkspaceSession,
} from '../../services/labWorkspace';
import type { CharacterParams, NAIParams } from '../../types';

const makeParams = (overrides: Partial<NAIParams> = {}): NAIParams => ({
  ...LAB_DEFAULT_PARAMS,
  model: 'nai-diffusion-5-full',
  width: 832,
  height: 1216,
  steps: 28,
  scale: 5,
  sampler: 'k_euler_ancestral',
  seed: 1001,
  characters: [],
  ...overrides,
});

describe('labLocks 纯逻辑', () => {
  it('逐角色锁保留锁定槽位，并用新导入角色填充未锁槽位与顺延追加', () => {
    const current: CharacterParams[] = [
      { id: 'c1', name: '角色A', prompt: '1girl, red hair', x: 0.2, y: 0.5, locked: true },
      { id: 'c2', name: '角色B', prompt: '1boy, black hair', x: 0.8, y: 0.5 },
    ];
    const incoming: CharacterParams[] = [
      { id: 'n1', name: '新角色1', prompt: '1girl, silver hair', x: 0.5, y: 0.5 },
      { id: 'n2', name: '新角色2', prompt: '1girl, gold hair', x: 0.6, y: 0.5 },
    ];
    const merged = mergeCharactersWithLocks(current, incoming, { maxCharacters: 6 });
    expect(merged.lockedPreservedCount).toBe(1);
    expect(merged.characters.map(c => c.prompt)).toEqual([
      '1girl, red hair',
      '1girl, silver hair',
      '1girl, gold hair',
    ]);
    expect(merged.characters[0].locked).toBe(true);
    expect(merged.characters[1].locked).toBeUndefined();
  });

  it('锁定在中间槽位时保留原位，导入空角色列表时只删未锁角色', () => {
    const current: CharacterParams[] = [
      { id: 'c1', prompt: 'unlocked 1', x: 0.2, y: 0.5 },
      { id: 'c2', prompt: 'locked 2', x: 0.5, y: 0.5, locked: true },
      { id: 'c3', prompt: 'unlocked 3', x: 0.8, y: 0.5 },
    ];
    const replaced = mergeCharactersWithLocks(current, [{ id: 'n1', prompt: 'new 1', x: 0.3, y: 0.5 }], { maxCharacters: 6 });
    expect(replaced.characters.map(c => c.prompt)).toEqual(['new 1', 'locked 2']);

    const emptied = mergeCharactersWithLocks(current, [], { maxCharacters: 6 });
    expect(emptied.characters.map(c => c.prompt)).toEqual(['locked 2']);
  });

  it('自由实验室重置时若有锁定角色则只留锁定角色，不再多补空白角色', () => {
    const current: CharacterParams[] = [
      { id: 'c1', prompt: 'locked hero', x: 0.3, y: 0.5, locked: true },
      { id: 'c2', prompt: 'temp npc', x: 0.7, y: 0.5 },
    ];
    const reset = mergeCharactersWithLocks(
      current,
      [{ id: 'blank', prompt: '', x: 0.5, y: 0.5 }],
      { mode: 'reset', dropIncomingWhenLockedOnReset: true, maxCharacters: 6 },
    );
    expect(reset.characters.map(c => c.prompt)).toEqual(['locked hero']);
  });

  it('文生图合并尊重四大板块锁与角色独立锁，并保留锁定角色手动坐标开关', () => {
    const current = {
      basePrompt: 'artist:keep',
      subjectPrompt: 'forest',
      negativePrompt: 'keep neg',
      modules: [{ id: 'm1', name: 'M', content: 'glow', isActive: true, position: 'post' as const }],
      activeModules: { m1: true },
      params: makeParams({
        model: 'nai-diffusion-5-full',
        width: 1024,
        height: 1024,
        useCoords: true,
        vibes: { enabled: true, normalizeStrengths: true, slots: [{ vibeId: 'v1', encodingId: 'e1', informationExtracted: 1, strength: 0.6 }] },
        characters: [
          { id: 'c1', prompt: 'keep role', x: 0.2, y: 0.8, locked: true },
          { id: 'c2', prompt: 'replace role', x: 0.8, y: 0.2 },
        ],
      }),
    };
    const incoming = {
      basePrompt: 'artist:new',
      subjectPrompt: '',
      negativePrompt: 'new neg',
      modules: [],
      activeModules: {},
      params: makeParams({
        model: 'nai-diffusion-4-5-full',
        width: 832,
        height: 1216,
        useCoords: false,
        vibes: undefined,
        characters: [{ id: 'n1', prompt: 'imported role', x: 0.5, y: 0.5 }],
      }),
    };

    const merged = mergeTextToImageWithLocks(
      current,
      incoming,
      { negative: true, references: true, params: true },
      { maxCharacters: 6 },
    );

    expect(merged.next.basePrompt).toBe('artist:new');
    expect(merged.next.subjectPrompt).toBe('');
    expect(merged.next.negativePrompt).toBe('keep neg');
    expect(merged.next.params.model).toBe('nai-diffusion-5-full');
    expect(merged.next.params.width).toBe(1024);
    expect(merged.next.params.vibes?.slots).toHaveLength(1);
    expect(merged.next.params.useCoords).toBe(true);
    expect(merged.next.params.characters?.map(c => c.prompt)).toEqual(['keep role', 'imported role']);
    expect(describePreservedLocks(merged.preserved)).toBe('全局负面、1 个角色、参考、生成参数');
  });

  it('编辑模式合并尊重本模式的锁，包括 Strength/Noise 等编辑参数', () => {
    const current = createLabImageEditDraft('image-to-image', 'old edit prompt', 'old neg', makeParams({ steps: 28 }), {
      strength: 0.55,
      noise: 0.12,
      locks: { positive: true, params: true },
    });
    const merged = mergeImageEditDraftWithLocks(current, {
      prompt: 'new prompt',
      negativePrompt: 'new neg',
      strength: 0.8,
      noise: 0,
      params: makeParams({ steps: 40 }),
    });
    expect(merged.next.prompt).toBe('old edit prompt');
    expect(merged.next.negativePrompt).toBe('new neg');
    expect(merged.next.strength).toBe(0.55);
    expect(merged.next.noise).toBe(0.12);
    expect(merged.next.params.steps).toBe(28);
  });

  it('外部反推追加角色跳过已锁定槽位', () => {
    const characters: CharacterParams[] = [
      { id: 'c1', prompt: '', x: 0.5, y: 0.5, locked: true },
      { id: 'c2', prompt: '', x: 0.5, y: 0.5 },
    ];
    const placed = placeTagsInCharacterSlot(characters, '1girl, blue eyes', 6, () => ({ id: 'c3', prompt: '', x: 0.5, y: 0.5 }));
    expect(placed.slot).toBe(1);
    expect(placed.characters[0].prompt).toBe('');
    expect(placed.characters[1].prompt).toBe('1girl, blue eyes');

    const fullLocked = placeTagsInCharacterSlot(
      [{ id: 'c1', prompt: 'locked', x: 0.5, y: 0.5, locked: true }],
      'extra',
      1,
      () => ({ id: 'c2', prompt: '', x: 0.5, y: 0.5 }),
    );
    expect(fullLocked.slot).toBe(-1);
  });

  it('areAllLabSectionsLocked 与 countLockedCharacters 准确判断全锁状态', () => {
    const lockedChars: CharacterParams[] = [{ id: 'c1', prompt: 'a', x: 0.5, y: 0.5, locked: true }];
    expect(countLockedCharacters(lockedChars)).toBe(1);
    expect(areAllLabSectionsLocked({ positive: true, negative: true, references: true, params: true }, lockedChars)).toBe(true);
    expect(areAllLabSectionsLocked({ positive: true, negative: true, references: true, params: true }, [
      ...lockedChars,
      { id: 'c2', prompt: 'b', x: 0.5, y: 0.5 },
    ])).toBe(false);
  });
});

describe('labLocks 跨刷新与跨重启持久化', () => {
  beforeEach(() => {
    sessionStorage.clear();
    localStorage.clear();
  });

  it('四模式各自独立的板块锁与角色独立锁能经 localStorage 完整恢复', () => {
    const fallback = createLabWorkspaceSession('', '', '', makeParams(), {});
    const session = createLabWorkspaceSession('style a', '', 'neg a', makeParams({
      characters: [
        { id: 't1', prompt: 'txt role', x: 0.5, y: 0.5, locked: true },
        { id: 't2', prompt: 'txt role 2', x: 0.5, y: 0.5 },
      ],
    }), {});
    session.textToImage.locks = { positive: true, params: true };
    session.edits['image-to-image'].locks = { negative: true, references: true };
    session.edits['image-to-image'].params.characters = [{ id: 'e1', prompt: 'edit role', x: 0.5, y: 0.5, locked: true }];

    saveLabWorkspaceSession('playground', session, true);
    // 模拟浏览器重启：清空 sessionStorage，仅从 localStorage 恢复
    sessionStorage.clear();

    const restored = loadLabWorkspaceSession('playground', fallback, true);
    expect(restored.textToImage.locks).toEqual({ positive: true, params: true });
    expect(restored.textToImage.params.characters?.[0].locked).toBe(true);
    expect(restored.textToImage.params.characters?.[1].locked).toBeUndefined();
    expect(restored.edits['image-to-image'].locks).toEqual({ negative: true, references: true });
    expect(restored.edits['image-to-image'].params.characters?.[0].locked).toBe(true);
    expect(restored.edits.inpaint.locks).toBeUndefined();
  });

  it('mergeParamsWithLocks 清除当前或导入对象残留的 _local_edit 与耗时字段', () => {
    const current = makeParams() as NAIParams & { _local_edit?: unknown; _local_generation_duration_ms?: number };
    current._local_edit = { operation: 'image-to-image', strength: 0.73 };
    current._local_generation_duration_ms = 3200;
    const incoming = makeParams({ seed: 99 }) as NAIParams & { _local_edit?: unknown };
    incoming._local_edit = { operation: 'inpaint', strength: 1 };
    const merged = mergeParamsWithLocks(current, incoming, { params: true });
    expect(merged.params).not.toHaveProperty('_local_edit');
    expect(merged.params).not.toHaveProperty('_local_generation_duration_ms');
  });
});
