/** 画师浏览、Roll 串和创作助手共用样张包的可用性与移除规则。 */
export const isArtistSampleModelForPack = (pack, model = '') =>
  pack === 'v45' ? /^nai-diffusion-4-5-/.test(model) && !model.endsWith('-inpainting') : /^nai-diffusion-5-full(?:-medium)?$/.test(model);
export const isArtistSampleSourceForPack = (pack, source) =>
  pack === 'v45' || source?.model === 'nai-diffusion-5-full';
export const isArtistOwnSampleForPack = (sample, pack = sample.pack) =>
  sample.pack === pack && (pack === 'v45' || isArtistSampleModelForPack(pack, sample.params?.model));
export const isArtistOwnSampleRemoved = (sample, removedSamples = []) =>
  removedSamples.some(item => item.source === 'own' && item.pack === sample.pack && item.id === sample.id);

export function getArtistSampleCatalogImageIndices(catalog, removedSamples = []) {
  const removals = new Map();
  for (const item of removedSamples) if (item.source === 'pack' && item.pack === catalog.pack && item.revision === catalog.revision) {
    const entry = removals.get(item.tag) || { count: 1, indices: new Set() };
    entry.count = Math.max(entry.count, item.imageCount); entry.indices.add(item.index); removals.set(item.tag, entry);
  }
  const available = new Map();
  for (const tag of catalog.tags) {
    const removal = removals.get(tag); let index = 0;
    while (removal?.indices.has(index)) index++;
    if (!removal || index < removal.count) available.set(tag, index);
  }
  return available;
}
export const getAvailableArtistSampleCatalogTags = (catalog, removedSamples = []) =>
  [...getArtistSampleCatalogImageIndices(catalog, removedSamples).keys()];
