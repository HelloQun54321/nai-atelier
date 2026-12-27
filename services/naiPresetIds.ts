import type { NAIParams } from '../types';

const LEGACY_QUALITY_DEFAULT = 'standard';
const LEGACY_UC_IDS = ['heavy', 'light', 'furryFocus', 'humanFocus', 'none'];

/** 生成请求和创作轨迹共用旧版预设到当前 ID 的映射。 */
export const resolvePresetId = (params: NAIParams, field: 'quality' | 'uc') => {
  if (field === 'quality') {
    if (typeof params.qualityPresetId === 'string' && params.qualityPresetId.trim()) return params.qualityPresetId.trim();
    return params.qualityToggle === false ? 'none' : LEGACY_QUALITY_DEFAULT;
  }
  if (typeof params.ucPresetId === 'string' && params.ucPresetId.trim()) return params.ucPresetId.trim();
  const legacyId = Number.isInteger(params.ucPreset) ? LEGACY_UC_IDS[Math.max(0, Math.min(4, params.ucPreset as number))] : undefined;
  return legacyId || 'heavy';
};
