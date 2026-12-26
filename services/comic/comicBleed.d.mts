import type { ComicPoint } from './comicTypes';

export type ComicSide = 'top' | 'right' | 'bottom' | 'left';
export type ComicSides = Partial<Record<ComicSide, boolean>>;
export function pageBleedSide(a: ComicPoint, b: ComicPoint, eps?: number): ComicSide | undefined;
export function isFullPageBleedEdge(a: ComicPoint, b: ComicPoint, eps?: number): boolean;
export function getPageBleedEdges(points: readonly ComicPoint[], eps?: number): Record<ComicSide, boolean>;
export function resolveComicFrameColor(color: string | undefined, isFlashback: boolean): string;
export function panelFrameSegments(points: readonly ComicPoint[], width: number, height: number, rotation?: number): ComicPoint[][];
export function panelFramePath(points: readonly ComicPoint[], width: number, height: number, rotation?: number): string;
