import { useSyncExternalStore } from 'react';
import {
  LANGUAGES,
  compileMessageTemplates,
  interpolateMessage,
  matchCompiledTemplates,
  normalizeLanguage,
} from '../locales/languages.mjs';
import { loadLocalePack, syncTranslate } from './localeLoader';

export type Language = 'zh-CN' | 'zh-TW' | 'en' | 'ja' | 'ko';
export { LANGUAGES };
const STORAGE_KEY = 'nai_language';
const listeners = new Set<() => void>();
let language: Language = 'zh-CN';
let packRevision = 0;

type CompiledTemplate = { positions: number[]; value: string; pattern: RegExp };
const loadedPacks = new Map<Language, Record<string, string>>();
const compiledTemplates = new Map<Language, CompiledTemplate[]>();
const pendingPacks = new Map<Language, Promise<void>>();

const notifyListeners = () => {
  listeners.forEach(listener => listener());
};

const ensureLocalePack = (target: Language) => {
  if (syncTranslate || target === 'zh-CN' || loadedPacks.has(target)) return;
  if (pendingPacks.has(target)) return;
  const task = loadLocalePack(target)
    .then(pack => {
      if (!pack) return;
      loadedPacks.set(target, pack);
      compiledTemplates.delete(target);
      packRevision += 1;
      if (language === target && typeof document !== 'undefined') {
        document.title = translateBrowser(language, 'NAI Atelier · NovelAI 创作工坊');
      }
      notifyListeners();
    })
    .catch(() => { /* 加载失败静默回退原文，不阻断页面 */ })
    .finally(() => {
      pendingPacks.delete(target);
    });
  pendingPacks.set(target, task);
};

const translateBrowser = (lang: Language, message: string | number | null | undefined, values: readonly unknown[] = []): string => {
  if (syncTranslate) return syncTranslate(lang, message, values);
  const source = typeof message === 'string' ? message : String(message ?? '');
  if (lang === 'zh-CN') return interpolateMessage(source, values);
  const pack = loadedPacks.get(lang);
  if (!pack) {
    ensureLocalePack(lang);
    return interpolateMessage(source, values);
  }
  let translated: string | undefined = pack[source];
  let arguments_ = values;
  if (translated === undefined && !values.length) {
    let templates = compiledTemplates.get(lang);
    if (!templates) {
      templates = compileMessageTemplates(Object.entries(pack), (value: string) => value);
      compiledTemplates.set(lang, templates);
    }
    const matched = matchCompiledTemplates(templates, source);
    if (matched) {
      translated = matched.translated;
      arguments_ = matched.args;
    }
  }
  return interpolateMessage(translated ?? source, arguments_);
};

const readLanguage = (): Language => {
  try { return normalizeLanguage(localStorage.getItem(STORAGE_KEY) || window.atelierLanguage?.initial) as Language; }
  catch { return 'zh-CN'; }
};
const applyLanguage = () => {
  ensureLocalePack(language);
  if (typeof document !== 'undefined') {
    document.documentElement.lang = language;
    document.title = translateBrowser(language, 'NAI Atelier · NovelAI 创作工坊');
  }
  notifyListeners();
};
export const getLanguage = () => language;
const mirrorLanguage = () => {
  void window.atelierLanguage?.set(language).catch(() => { /* 桌面镜像失败不阻断界面切换。 */ });
};
export const restoreLanguage = () => { language = readLanguage(); applyLanguage(); mirrorLanguage(); };
export const setLanguage = (value: Language) => {
  language = normalizeLanguage(value) as Language;
  try { localStorage.setItem(STORAGE_KEY, language); } catch { /* 存储不可用时仍保留本次会话的选择。 */ }
  applyLanguage();
  mirrorLanguage();
};
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
const getSnapshot = () => `${language}:${packRevision}`;
export const useLanguage = () => {
  useSyncExternalStore(subscribe, getSnapshot, () => 'zh-CN:0');
  return language;
};
// Apple 键盘以 ⌘ 为主修饰键；快捷键处理已同时接受 metaKey，这里只统一界面提示文案。
const APPLE_KEYBOARD = typeof navigator !== 'undefined' && /Mac|iPad/.test(navigator.platform || navigator.userAgent || '');
export const platformShortcutText = (text: string, apple = APPLE_KEYBOARD) => apple ? text.replace(/\bCtrl\s*\+\s*(?=[A-Za-z0-9])/g, '⌘').replace(/\bCtrl\b/g, '⌘') : text;
export const t = (message: string | number | null | undefined, values: readonly unknown[] = []) => {
  const translated = translateBrowser(language, message, values);
  return APPLE_KEYBOARD && typeof message === 'string' && message.includes('Ctrl') ? platformShortcutText(translated) : translated;
};
if (typeof window !== 'undefined') {
  restoreLanguage();
  window.addEventListener('storage', event => { if (event.key === STORAGE_KEY || event.key === null) restoreLanguage(); });
}
