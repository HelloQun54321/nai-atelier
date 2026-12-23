export interface ComicStoryboardCastItem {
  name: string;
  prompt: string;
}

export interface ComicStoryboardCustomAssetItem {
  id: string;
  kind?: string;
  name: string;
  aiDescription?: string;
  aiPromptTags?: string;
  tags?: string[];
}

export type ComicStoryboardBubbleShape =
  | 'soft'
  | 'oval'
  | 'rounded'
  | 'caption'
  | 'shout'
  | 'harsh'
  | 'thought'
  | 'ellipse-mind'
  | 'polygon'
  | 'concentration'
  | 'strokes'
  | 'double-strokes';

export interface ComicStoryboardGuidePanelInput {
  id?: string;
  label: string;
  summary?: string;
  visualNote?: string;
  x: number;
  y: number;
  width: number;
  height: number;
  points?: Array<{ x: number; y: number }>;
  bleed?: boolean;
  inset?: boolean;
  borderless?: boolean;
  speedlines?: boolean;
  fillColor?: string;
  customAssetId?: string;
  aiPromptTags?: string;
  aiDescription?: string;
  meta?: Record<string, unknown>;
}

export interface ComicStoryboardInput {
  storyPrompt: string;
  targetPanelCount?: number;
  width?: number;
  height?: number;
  colorMode?: 'color' | 'monochrome';
  dialogueMode?: 'clean-vector' | 'ai-bubble' | 'empty-bubble' | 'ai-text';
  castCharacters?: ComicStoryboardCastItem[];
  customAssets?: ComicStoryboardCustomAssetItem[];
  existingGuidePanels?: ComicStoryboardGuidePanelInput[];
  preserveExistingLayout?: boolean;
}

export interface ComicStoryboardResult {
  title?: string;
  layoutHint: string;
  guidePanels: Array<{
    id?: string;
    label: string;
    summary: string;
    visualNote?: string;
    x: number;
    y: number;
    width: number;
    height: number;
    points?: Array<{ x: number; y: number }>;
    bleed?: boolean;
    inset?: boolean;
    borderless?: boolean;
    speedlines?: boolean;
    fillColor?: string;
    customAssetId?: string;
    aiPromptTags?: string;
    aiDescription?: string;
    meta?: Record<string, unknown>;
  }>;
  anchors: Array<{
    kind: 'character' | 'scene' | 'bubble' | 'inset';
    label: string;
    prompt: string;
    negativePrompt: string;
    x: number;
    y: number;
    enabled: boolean;
    bubbleShape?: ComicStoryboardBubbleShape;
    bubbleText?: string;
    customAssetId?: string;
    aiPromptTags?: string;
    meta?: Record<string, unknown>;
  }>;
  provider?: string;
  providerName?: string;
  model?: string;
  source?: 'inherit' | 'saved' | 'custom';
  creativeDirectUsed?: boolean;
}

export function buildComicStoryboardSystemPrompt(options?: {
  creativeDirect?: boolean;
  creativeDirectRules?: string;
  customAssets?: ComicStoryboardCustomAssetItem[];
}): string;
export function buildComicStoryboardUserMessage(input?: ComicStoryboardInput): string;
export function parseComicStoryboardResponse(
  rawText: string,
  options?: {
    dialogueMode?: 'clean-vector' | 'ai-bubble' | 'empty-bubble' | 'ai-text';
    existingGuidePanels?: ComicStoryboardInput['existingGuidePanels'];
    preserveExistingLayout?: boolean;
  },
): ComicStoryboardResult;
