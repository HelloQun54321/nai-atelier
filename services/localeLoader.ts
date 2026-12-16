import { translate } from '../locales/index.mjs';

/**
 * 默认（测试与非 Vite 环境）直接同步委托全量词典；
 * 在 Vite 浏览器开发与生产构建时，由 vite.config.ts 的 atelierSplitLocalesPlugin
 * 自动替换为按语种动态加载单语分包（简体中文 0 KB，不把 locales/messages.json 打进主包）。
 */
export const syncTranslate: ((language: string, message: unknown, values?: readonly unknown[]) => string) | null = translate;

export const loadLocalePack = async (_language: string): Promise<Record<string, string> | null> => null;
