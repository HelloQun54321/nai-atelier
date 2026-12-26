import { describe, expect, it } from 'vitest';
import { createInitialComicDraft } from '../../services/comic/comicGeometry';
import { buildStoryboardPanelsFromPlan, type ComicApplyStoryboardInput } from '../../services/comic/comicStoryboardApply';
import type { ComicBookCastMember } from '../../services/comic/comicTypes';

const castMembers: ComicBookCastMember[] = [
  {
    id: 'cast-1',
    label: '女主',
    prompt: '1girl, silver hair',
    negativePrompt: 'bad hands',
    characterChainId: 'chain-1',
    reference: { assetId: 'asset-1', type: 'character_style', strength: 1, fidelity: 1 },
  },
];

describe('comicStoryboardApply', () => {
  it('把 guidePanels + 页级 anchors 转为合法分镜格与格内局部锚点', () => {
    const draft = createInitialComicDraft();
    draft.backgroundColor = '#f3f4f6';
    draft.panels[0].borderWidth = 5;
    draft.panels[0].borderColor = '#123456';

    const result = buildStoryboardPanelsFromPlan(draft, {
      title: '雨夜追踪',
      layoutLockMode: 'txt2img',
      dialogueMode: 'ai-bubble',
      guidePanels: [
        {
          label: '第 1 格',
          summary: '女主在雨中回头',
          visualNote: 'wide shot, rainy street',
          x: 0.04,
          y: 0.04,
          width: 0.92,
          height: 0.44,
        },
        {
          label: '第 2 格',
          summary: '特写',
          visualNote: 'close-up, wet hair',
          x: 0.04,
          y: 0.52,
          width: 0.92,
          height: 0.44,
          borderless: true,
        },
      ],
      anchors: [
        { kind: 'character', label: '女主', prompt: '1girl, silver hair', x: 0.5, y: 0.26 },
        { kind: 'bubble', label: '对白', bubbleText: '站住！', bubbleShape: 'shout', x: 0.5, y: 0.74 },
      ],
    });

    expect(result.title).toBe('雨夜追踪');
    expect(result.panelCount).toBe(2);
    expect(result.anchorCount).toBe(2);
    expect(result.layoutLockMode).toBe('txt2img');
    expect(result.dialogueMode).toBe('ai-bubble');

    const [first, second] = result.panels;
    expect(first.prompt).toBe('wide shot, rainy street, 女主在雨中回头');
    expect(first.borderWidth).toBe(5);
    expect(first.borderColor).toBe('#123456');
    expect(first.backgroundColor).toBe('#f3f4f6');
    expect(first.zIndex).toBe(1);
    expect(second.zIndex).toBe(2);
    expect(second.borderWidth).toBe(0);
    expect(first.name).toBe('第 1 格');

    expect(first.anchors).toHaveLength(1);
    expect(first.anchors[0]).toMatchObject({
      kind: 'character',
      label: '女主',
      prompt: '1girl, silver hair',
      enabled: true,
    });
    expect(first.anchors[0].x).toBeCloseTo(0.5, 3);
    expect(first.anchors[0].y).toBeCloseTo(0.5, 3);

    expect(second.anchors).toHaveLength(1);
    expect(second.anchors[0]).toMatchObject({
      kind: 'bubble',
      label: '对白',
      bubbleText: '站住！',
      bubbleShape: 'shout',
    });
    expect(second.anchors[0].x).toBeCloseTo(0.5, 3);
    expect(second.anchors[0].y).toBeCloseTo(0.5, 3);
  });

  it('把格缝锚点落到最近格并把局部坐标钳位到 0.06..0.94，多边形顶点钳位到 0..1', () => {
    const draft = createInitialComicDraft();
    const result = buildStoryboardPanelsFromPlan(draft, {
      guidePanels: [
        {
          label: '上格',
          x: 0.04,
          y: 0.04,
          width: 0.92,
          height: 0.44,
          points: [
            { x: -0.2, y: 0.04 },
            { x: 1.2, y: 0.04 },
            { x: 1.2, y: 0.48 },
            { x: -0.2, y: 0.48 },
          ],
        },
        { label: '下格', x: 0.04, y: 0.52, width: 0.92, height: 0.44 },
      ],
      anchors: [
        { kind: 'character', label: '女武神', prompt: '1girl', x: 0.5, y: 0.49 },
      ],
    });

    for (const point of result.panels[0].points) {
      expect(point.x).toBeGreaterThanOrEqual(0);
      expect(point.x).toBeLessThanOrEqual(1);
      expect(point.y).toBeGreaterThanOrEqual(0);
      expect(point.y).toBeLessThanOrEqual(1);
    }
    expect(result.panels[0].anchors).toHaveLength(1);
    expect(result.panels[1].anchors).toHaveLength(0);
    const anchor = result.panels[0].anchors[0];
    expect(anchor.x).toBeCloseTo(0.5, 3);
    expect(anchor.y).toBe(0.94);
  });

  it('clean-vector 过滤气泡锚点，ai-bubble 保留气泡；castId 自动回填角色词且显式字段优先', () => {
    const draft = createInitialComicDraft();
    const input: ComicApplyStoryboardInput = {
      guidePanels: [{ label: '第 1 格', x: 0.04, y: 0.04, width: 0.92, height: 0.92 }],
      anchors: [
        { kind: 'character', castId: 'cast-1', x: 0.5, y: 0.5 },
        { kind: 'character', label: '女主', x: 0.4, y: 0.4 },
        { kind: 'character', label: '配角', prompt: '1boy', x: 0.3, y: 0.3 },
        { kind: 'bubble', label: '气泡', bubbleText: '喂', x: 0.5, y: 0.2 },
      ],
    };

    const clean = buildStoryboardPanelsFromPlan(draft, input, castMembers);
    expect(clean.dialogueMode).toBe('clean-vector');
    expect(clean.anchorCount).toBe(3);
    expect(clean.panels[0].anchors.map(anchor => anchor.kind)).toEqual(['character', 'character', 'character']);
    expect(clean.panels[0].anchors[0]).toMatchObject({
      label: '女主',
      prompt: '1girl, silver hair',
      negativePrompt: 'bad hands',
      sourceCharacterId: 'chain-1',
    });
    expect(clean.panels[0].anchors[1]).toMatchObject({
      label: '女主',
      prompt: '1girl, silver hair',
      sourceCharacterId: 'chain-1',
    });

    const ai = buildStoryboardPanelsFromPlan(draft, { ...input, dialogueMode: 'ai-bubble' }, castMembers);
    expect(ai.dialogueMode).toBe('ai-bubble');
    expect(ai.anchorCount).toBe(4);
    expect(ai.panels[0].anchors[3]).toMatchObject({
      kind: 'bubble',
      bubbleText: '喂',
      bubbleShape: 'oval',
    });

    const explicit = buildStoryboardPanelsFromPlan(draft, {
      dialogueMode: 'clean-vector',
      guidePanels: [{ label: '第 1 格', x: 0.04, y: 0.04, width: 0.92, height: 0.92 }],
      anchors: [{
        kind: 'character',
        castId: 'cast-1',
        label: '雨中女主',
        prompt: 'custom prompt',
        negativePrompt: 'custom neg',
        sourceCharacterId: 'explicit-chain',
        x: 0.5,
        y: 0.5,
      }],
    }, castMembers);
    expect(explicit.panels[0].anchors[0]).toMatchObject({
      label: '雨中女主',
      prompt: 'custom prompt',
      negativePrompt: 'custom neg',
      sourceCharacterId: 'explicit-chain',
    });
  });

  it('preserveExistingPanels 按索引/id 就地更新词与锚点，不覆写原有几何', () => {
    const draft = createInitialComicDraft();
    const existing = draft.panels[0];
    const originalPoints = existing.points.map(point => ({ ...point }));

    const result = buildStoryboardPanelsFromPlan(draft, {
      preserveExistingPanels: true,
      panels: [{
        id: existing.id,
        prompt: '新画面词',
        negativePrompt: 'bad anatomy',
        x: 0,
        y: 0,
        width: 0.1,
        height: 0.1,
        anchors: [{ kind: 'character', label: '甲', prompt: '1girl', x: 1.4, y: -0.2 }],
      }],
    });

    expect(result.panelCount).toBe(draft.panels.length);
    expect(result.panels[0].points).toEqual(originalPoints);
    expect(result.panels[0].prompt).toBe('新画面词');
    expect(result.panels[0].negativePrompt).toBe('bad anatomy');
    expect(result.panels[0].anchors).toHaveLength(1);
    expect(result.panels[0].anchors[0].x).toBe(0.94);
    expect(result.panels[0].anchors[0].y).toBe(0.06);
    expect(result.panels[1].prompt).toBe(draft.panels[1].prompt);
  });

  it('每格锚点遵守 24 个硬上限，空格规划抛出中文错误', () => {
    const draft = createInitialComicDraft();
    const anchors = Array.from({ length: 30 }, (_, index) => ({
      kind: 'character' as const,
      label: `角色 ${index + 1}`,
      prompt: `character ${index + 1}`,
      x: 0.5,
      y: 0.5,
    }));
    const result = buildStoryboardPanelsFromPlan(draft, {
      guidePanels: [{ label: '第 1 格', x: 0.04, y: 0.04, width: 0.92, height: 0.92 }],
      anchors,
    });
    expect(result.panels[0].anchors).toHaveLength(24);
    expect(result.anchorCount).toBe(24);

    expect(() => buildStoryboardPanelsFromPlan(draft, { guidePanels: [] })).toThrow(/分镜规划未包含任何有效分镜格/);
    expect(() => buildStoryboardPanelsFromPlan(draft, { panels: [] })).toThrow(/分镜规划未包含任何有效分镜格/);
  });
});
