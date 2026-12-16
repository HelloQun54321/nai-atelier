export type LanguageCode = 'zh-CN' | 'zh-TW' | 'en' | 'ja' | 'ko';

export interface LanguageOption {
  code: LanguageCode;
  name: string;
  instruction: string;
}

export interface CompiledMessageTemplate {
  positions: number[];
  value: string;
  pattern: RegExp;
}

export declare const LANGUAGES: readonly LanguageOption[];
export declare const normalizeLanguage: (value: unknown) => LanguageCode;
export declare const interpolateMessage: (template: string, values?: readonly unknown[]) => string;
export declare const compileMessageTemplates: <T>(
  entries: [string, T][],
  pickValue: (raw: T) => string | undefined,
) => CompiledMessageTemplate[];
export declare const matchCompiledTemplates: (
  templates: CompiledMessageTemplate[],
  source: string,
) => { translated: string; args: string[] } | null;
export declare const agentLanguagePolicy: (value: unknown) => string;
