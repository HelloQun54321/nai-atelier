import { comicColorHints } from './comicPromptShared';
import type { NAIParams } from '../../types';
import { createUuid } from '../id';
import { getDefaultStepsForModel, getNaiModelFixedSettings, getRuntimeNaiModelInfo } from '../naiModels';
import type { NaiRuntimeConfig } from '../naiRuntime';
import { parsePromptTags, removePromptTagTokens } from '../tagTranslations';
import { splitNaiTextPrompt, withTransparentPromptTags } from '../transparentBackground.mjs';
import { isComicBreakoutImageUrl } from './comicBookshelf';
import { getPanelBoundingBox, getPanelWorldPoints, matchFreeOpusResolution } from './comicGeometry';
import type { ComicBreakoutLayer, ComicPageDraft, ComicPanel } from './comicTypes';

const pageTags = [
  /^(?:comic|layout|has alpha|no humans|solo|\d+koma)$/,
  /\b(?:manga pages?|comic pages?|panels?|borders?|frames?|gutters?|koma|multiple views|split screen)\b/,
  /\b(?:speech bubbles?|speech balloons?|thought bubbles?|dialogue|captions?|lettering|sound effects?|text)\b/,
  /\b(?:backgrounds?|scenery|landscape|rooftops?|cityscape|skyline|outdoors?|indoors?|classrooms?|streets?|alleys?|buildings?|forest|beach|sky|clouds?)\b/,
];
const transparentNegatives = [
  'background', 'scenery', 'panel', 'border', 'frame', 'ground shadow', 'grey background', 'screentone background',
];

/** 只过滤继承的词。按原始偏移删除组内成员，避免拆散同组画师和权重。 */
function inheritedStyle(prompt: string, negative = false): string {
  const { description } = splitNaiTextPrompt(prompt);
  const excluded = parsePromptTags(description).filter(tag => {
    if (tag.artistPrefix || /^by\s/.test(tag.lookupTag)) return false;
    return negative
      ? /^(?:transparent background|has alpha)$/.test(tag.lookupTag)
      : pageTags.some(pattern => pattern.test(tag.lookupTag));
  });
  return removePromptTagTokens(description, excluded).trim();
}

type BreakoutPrompt = Pick<ComicBreakoutLayer, 'prompt' | 'negativePrompt'>;

type BreakoutOptions = { forceEmptySeed?: boolean; runtime?: NaiRuntimeConfig | null };

/** 前景与整页的分辨率、单次计费各自独立，预估与实际提交复用一份参数。 */
export function buildComicBreakoutParams(page: ComicPageDraft, panel: ComicPanel, options?: BreakoutOptions): NAIParams {
  const model = page.v5Model;
  const runtime = options?.runtime ?? undefined;
  const bounds = getPanelBoundingBox(getPanelWorldPoints(panel, page.width, page.height), page.width, page.height);
  const fixed = getNaiModelFixedSettings(model, runtime);
  return {
    model,
    ...matchFreeOpusResolution(bounds.width, bounds.height),
    steps: fixed?.steps ?? (page.steps || getDefaultStepsForModel(model)),
    scale: page.scale || 5,
    sampler: fixed?.sampler ?? (page.sampler || 'k_euler_ancestral'),
    noiseSchedule: page.noiseSchedule || 'karras',
    cfgRescale: fixed ? 0 : (page.cfgRescale ?? 0),
    variety: page.variety === true,
    qualityPresetId: page.qualityPresetId || 'standard',
    ucPresetId: fixed?.ucPresetId ?? (page.ucPresetId || 'light'),
    ...(options?.forceEmptySeed || page.seed === undefined ? {} : { seed: page.seed }),
    transparent: true,
    alphaMode: 'straight',
  };
}

/** 独立透明文生图。只取画风与常规参数，整页定位点、参考图和底图均不参与。 */
export function buildComicBreakoutRequest(
  page: ComicPageDraft,
  panel: ComicPanel,
  input: BreakoutPrompt,
  options?: BreakoutOptions,
): { prompt: string; negative: string; params: NAIParams } {
  const model = page.v5Model;
  const runtime = options?.runtime ?? undefined;
  if (!getRuntimeNaiModelInfo(model, runtime).supportsTransparentBackground) {
    throw new Error('当前模型不支持透明背景');
  }
  if (!input.prompt.trim()) throw new Error('请输入前景提示词');

  const color = comicColorHints(page.colorPreference);
  const style = inheritedStyle(page.globalBasePrompt);
  const subject = input.prompt.trim();
  const solo = parsePromptTags(subject).some(tag => tag.lookupTag === 'solo') ? '' : 'solo';
  const prompt = withTransparentPromptTags([style, color.positive, solo, subject].filter(Boolean).join(', '));
  const negative = [inheritedStyle(page.globalNegativePrompt, true), color.negative, input.negativePrompt?.trim()]
    .filter(Boolean).join(', ');
  const existing = new Set(parsePromptTags(negative).map(tag => tag.lookupTag));
  const params = buildComicBreakoutParams(page, panel, options);
  return {
    prompt,
    negative: [negative, ...transparentNegatives.filter(tag => !existing.has(tag))].filter(Boolean).join(', '),
    params,
  };
}

/** 初始位置以旋转后的实际格框为准，向页顶偏移格高的 10%。 */
export function positionBreakoutOnPanel(page: ComicPageDraft, panel: ComicPanel): { x: number; y: number } {
  const { cx, cy, height } = getPanelBoundingBox(getPanelWorldPoints(panel, page.width, page.height), 1, 1);
  return { x: Math.min(1, Math.max(0, cx)), y: Math.min(1, Math.max(0, cy - height * 0.1)) };
}

export function createComicBreakoutLayer(
  page: ComicPageDraft,
  panel: ComicPanel,
  input: BreakoutPrompt & Pick<ComicBreakoutLayer, 'imageUrl' | 'historyId' | 'seed'>,
): ComicBreakoutLayer {
  if (!isComicBreakoutImageUrl(input.imageUrl)) throw new Error('破格前景图片地址无效');
  return {
    id: createUuid(),
    homePanelId: panel.id,
    imageUrl: input.imageUrl.trim(),
    ...(input.historyId ? { historyId: input.historyId } : {}),
    ...positionBreakoutOnPanel(page, panel),
    scale: 1,
    rotation: 0,
    rimMode: 'smart',
    rimWidthPx: 2.5,
    allowBreakoutSides: { top: true },
    prompt: input.prompt,
    ...(input.negativePrompt !== undefined ? { negativePrompt: input.negativePrompt } : {}),
    ...(input.seed !== undefined ? { seed: input.seed } : {}),
    visible: true,
  };
}
