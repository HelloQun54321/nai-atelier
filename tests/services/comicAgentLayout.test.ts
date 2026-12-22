import { describe, expect, it } from 'vitest';
import { applyComicLayout, bubbleStyleLayout } from '../../services/comic/comicAgentLayout';
import { createInitialComicDraft } from '../../services/comic/comicGeometry';
import { syncComicLayerStack } from '../../services/comic/comicLayers';

describe('漫画助手嵌字', () => {
  const page = createInitialComicDraft();
  const add = { kind: 'text', x: 0.5, y: 0.5, text: '砰' };
  const apply = (items: unknown[]) => applyComicLayout(page, { pageId: page.id, items }, 'comic-sans');
  it('两个重叠元素可分别定位，完整保留文字和另一图层', () => {
    const { next, ids } = apply([add, add]);
    const moved = applyComicLayout(next, { pageId: page.id, items: [{ kind: 'text', id: ids[1], x: 0.8 }] }, 'comic-sans');
    expect(moved.next.texts).toEqual([next.texts[0], { ...next.texts[1], x: 0.8 }]);
  });
  it('新建可带样式，局部更新保留文字、位置、旋转和关闭的尾巴', () => {
    const { next, ids } = apply([{ ...add, kind: 'bubble', fillColor: 'transparent', strokeWidth: 0, textColor: '#eEDDcc' }]);
    const bubble = next.bubbles[0];
    expect(bubble).toMatchObject({ fillColor: 'transparent', strokeWidth: 0, textColor: '#eEDDcc' });
    bubble.rotation = 12;
    bubble.hasTail = false;
    const style = { shape: 'thought', width: 0.4, strokeColor: 'transparent' };
    const edited = applyComicLayout(next, bubbleStyleLayout({ pageId: next.id, ids, style }), 'other');
    expect(edited.next.bubbles).toEqual([{ ...bubble, ...style }]);
  });

  it('图片气泡仅在明确换形状时解除底图引用', () => {
    const { next, ids } = apply([{ ...add, kind: 'bubble' }]);
    const custom = { customAssetId: 'asset', customImageUrl: '/api/assets/asset' };
    Object.assign(next.bubbles[0], custom);
    const edit = (style: object) => applyComicLayout(next, bubbleStyleLayout({ pageId: next.id, ids, style }), 'font').next.bubbles[0];
    expect(edit({ textColor: '#123456', height: 0.2 })).toMatchObject({ ...custom, textColor: '#123456', height: 0.2 });
    expect(() => edit({ fillColor: '#123456' })).toThrow('图片底图');
    expect(edit({ shape: 'caption', fillColor: '#123456' })).toMatchObject({
      shape: 'caption', hasTail: false, fillColor: '#123456', customImageUrl: undefined, customAssetId: undefined,
    });
    expect(next.bubbles[0]).toMatchObject(custom);
    delete next.bubbles[0].customImageUrl;
    expect(edit({ fillColor: '#abcdef' })).toMatchObject({ fillColor: '#abcdef', customAssetId: 'asset' });
  });

  it('错误样式、非样式字段与失效 ID 不得造成部分写入或新建图层', () => {
    const { next, ids } = apply([{ ...add, kind: 'bubble' }]);
    const original = structuredClone(next.bubbles);
    const edit = (style: object, targets = ids) => applyComicLayout(next, bubbleStyleLayout({ pageId: next.id, ids: targets, style }), 'font');
    for (const style of [{}, { id: 'x' }, { text: '新台词' }, { shape: 'circle' }, { fillColor: 'url(#x)' },
      { textColor: 'transparent' }, { strokeColor: '#zzz' }, { strokeWidth: -1 }, { strokeWidth: 11 },
      { width: 0 }, { height: 1.1 }, { fontSize: NaN }, { shape: null }]) {
      expect(() => edit(style)).toThrow();
    }
    expect(() => edit({ width: 0.5 }, [...ids, 'missing'])).toThrow('找不到');
    expect(() => edit({ width: 0.5 }, [])).toThrow('气泡 ID');
    expect(next.bubbles).toEqual(original);
  });

  it('更新已有图层时保留扩展元数据字段', () => {
    const { next, ids } = apply([{ ...add, kind: 'bubble' }, { ...add, kind: 'text' }]);
    Object.assign(next.bubbles[0], { aiPromptTags: 'tag', aiDescription: 'desc', meta: { a: 1 } });
    Object.assign(next.texts[0], { aiPromptTags: 'text-tag', aiDescription: 'text-desc', meta: { b: 2 } });
    const edited = applyComicLayout(next, {
      pageId: next.id,
      items: [{ kind: 'bubble', id: ids[0], x: 0.2 }, { kind: 'text', id: ids[1], y: 0.7 }],
    }, 'font').next;
    expect(edited.bubbles[0]).toMatchObject({ aiPromptTags: 'tag', aiDescription: 'desc', meta: { a: 1 } });
    expect(edited.texts[0]).toMatchObject({ aiPromptTags: 'text-tag', aiDescription: 'text-desc', meta: { b: 2 } });
  });

  it('拒绝超过 2000 字符的图层文本且整批不部分写入', () => {
    const { next } = apply([{ ...add, kind: 'bubble', text: '长'.repeat(2000) }]);
    const before = structuredClone(next);
    expect(() => applyComicLayout(next, {
      pageId: next.id,
      items: [
        { kind: 'text', x: 0.2, y: 0.2, text: '正常' },
        { kind: 'text', x: 0.3, y: 0.3, text: '超'.repeat(2001) },
      ],
    }, 'font')).toThrow('2000');
    expect(next.bubbles).toEqual(before.bubbles);
    expect(next.texts).toEqual(before.texts);
  });

  it('创建带台词气泡，拒绝锁定图层、过期页面与无效批次', () => {
    const { next, ids } = apply([{ ...add, kind: 'bubble', text: '你好', width: 0.25 }]);
    const synced = syncComicLayerStack(next);
    const node = synced.layerStack!.find(layer => layer.refId === ids[0])!;
    node.locked = true;
    expect(() => applyComicLayout(synced, { pageId: page.id, items: [{ kind: 'bubble', id: ids[0], x: 0.1 }] }, 'comic-sans')).toThrow('锁定');
    expect(() => applyComicLayout(next, { pageId: 'different', items: [add] }, 'comic-sans')).toThrow('切换');
    expect(() => apply([add, { ...add, x: 1.5 }])).toThrow('范围');
    expect(page.texts).toHaveLength(0);
  });
});
