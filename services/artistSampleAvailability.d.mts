import type { ArtistOwnSample, ArtistSampleCatalog, ArtistSamplePack, ArtistSampleRemoval } from './artistSamples';

export function isArtistSampleModelForPack(pack: ArtistSamplePack, model?: string): boolean;
export function isArtistSampleSourceForPack(pack: ArtistSamplePack, source?: { model?: string } | null): boolean;
export function isArtistOwnSampleForPack(sample: ArtistOwnSample, pack?: ArtistSamplePack): boolean;
export function isArtistOwnSampleRemoved(sample: ArtistOwnSample, removedSamples?: ArtistSampleRemoval[]): boolean;
export function getArtistSampleCatalogImageIndices(catalog: ArtistSampleCatalog, removedSamples?: ArtistSampleRemoval[]): Map<string, number>;
export function getAvailableArtistSampleCatalogTags(catalog: ArtistSampleCatalog, removedSamples?: ArtistSampleRemoval[]): string[];
