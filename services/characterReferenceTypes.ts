import type { CharacterReferenceSelection } from '../types';

/** 官方 Precise Reference 单次请求的参考图上限（`media-gateway.mjs` 的构造器同源）。 */
export const MAX_CHARACTER_REFERENCES = 16;

/**
 * 与官方 Precise Reference 公开的 Description 类型保持一致（Character / Style /
 * Costume / Character & Style）；官方内部预留的 delta 仅在协议与旧数据层兼容，不在界面暴露。
 * label 是词典键，界面统一用 t() 取值。
 */
export const CHARACTER_REFERENCE_TYPES: Array<{ value: CharacterReferenceSelection['type']; label: string; hint: string }> = [
  { value: 'character', label: '角色', hint: '保留人物身份与外观' },
  { value: 'style', label: '画风', hint: '参考图像的风格表现' },
  { value: 'costume', label: '服装', hint: '服装与配饰' },
  { value: 'character_style', label: '角色与画风', hint: '同时参考人物和风格' },
];

/** 未知或旧值按官方默认的「角色与画风」显示，与新建参考的默认类型一致。 */
export const characterReferenceTypeLabel = (type: string) => {
  if (type === 'delta') return '变化';
  return CHARACTER_REFERENCE_TYPES.find(item => item.value === type)?.label ?? '角色与画风';
};

/** 在支持 V5 服装参考的模型下，展示含「优先同款服装」开关态的清晰类型文本。 */
export const characterReferenceTypeDisplayLabel = (
  slot: Pick<CharacterReferenceSelection, 'type' | 'preferSameOutfit'>,
  supportsOutfitReferences: boolean,
) => {
  if (supportsOutfitReferences) {
    if (slot.type === 'character' && slot.preferSameOutfit === true) return '角色 · 同款服装';
    if (slot.type === 'character_style' && slot.preferSameOutfit === false) return '角色与画风 · 任意服装';
  }
  return characterReferenceTypeLabel(slot.type);
};
