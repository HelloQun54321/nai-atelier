import path from 'path';
import { readFileSync } from 'fs';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const packageJson = JSON.parse(
  readFileSync(new URL('./package.json', import.meta.url), 'utf-8')
) as { version?: string };

const LOCALE_INDEX_BY_CODE: Record<string, number> = {
  'zh-TW': 0,
  en: 1,
  ja: 2,
  ko: 3,
};

const VIRTUAL_LOCALE_PREFIX = 'virtual:atelier-locale/';
const RESOLVED_LOCALE_PREFIX = `\0${VIRTUAL_LOCALE_PREFIX}`;

/**
 * 构建期按语种拆出单语翻译分包（唯一事实源仍为 locales/messages.json）：
 * - 拦截 services/localeLoader.ts，在浏览器构建中替换为按语种动态加载单语分包（简中 0 KB，主包直降 ~1.7 MB）；
 * - Vitest 使用独立配置不加载本插件，直接走 services/localeLoader.ts 的同步词典，零改动全绿。
 */
function atelierSplitLocalesPlugin(): Plugin {
  const messagesPath = path.resolve(__dirname, 'locales/messages.json');
  const localeLoaderPath = path.resolve(__dirname, 'services/localeLoader.ts').replaceAll('\\', '/');
  const isVitest = Boolean(process.env.VITEST);

  return {
    name: 'atelier-split-locales',
    enforce: 'pre',
    resolveId(id) {
      if (id.startsWith(VIRTUAL_LOCALE_PREFIX)) return `\0${id}`;
      return null;
    },
    load(id) {
      const normalizedId = id.replaceAll('\\', '/').split('?')[0];
      if (!isVitest && normalizedId === localeLoaderPath) {
        return [
          'export const syncTranslate = null;',
          'export const loadLocalePack = async (lang) => {',
          "  if (lang === 'zh-TW') return (await import('virtual:atelier-locale/zh-TW')).default;",
          "  if (lang === 'en') return (await import('virtual:atelier-locale/en')).default;",
          "  if (lang === 'ja') return (await import('virtual:atelier-locale/ja')).default;",
          "  if (lang === 'ko') return (await import('virtual:atelier-locale/ko')).default;",
          '  return null;',
          '};',
        ].join('\n');
      }
      if (id.startsWith(RESOLVED_LOCALE_PREFIX)) {
        const lang = id.slice(RESOLVED_LOCALE_PREFIX.length);
        const index = LOCALE_INDEX_BY_CODE[lang];
        if (index === undefined) return 'export default {};';
        this.addWatchFile(messagesPath);
        const raw = JSON.parse(readFileSync(messagesPath, 'utf-8')) as Record<string, string[]>;
        const singlePack: Record<string, string> = {};
        for (const [key, variants] of Object.entries(raw)) {
          if (Array.isArray(variants) && typeof variants[index] === 'string') {
            singlePack[key] = variants[index];
          }
        }
        return `export default ${JSON.stringify(singlePack)};`;
      }
      return null;
    },
  };
}

export default defineConfig({
  server: {
    port: 3000,
    // 仅本机可访问：vite dev server 会暴露开发机文件系统（Dependabot 报告的 4 条文件读取类
    // 漏洞的暴露面），绑回环后局域网设备彻底不可达。手机预览移动端走 dev:local 的构建产物，
    // 不经过这里。
    host: '127.0.0.1',
  },
  plugins: [atelierSplitLocalesPlugin(), react(), tailwindcss()],
  define: {
    '__APP_VERSION__': JSON.stringify(packageJson.version || '0.0.0'),
  },
  build: {
    chunkSizeWarningLimit: 1200,
    rollupOptions: {
      output: {
        manualChunks(id) {
          const normalized = id.replaceAll('\\', '/');
          if (normalized.includes('/node_modules/react/') || normalized.includes('/node_modules/react-dom/') || normalized.includes('/node_modules/scheduler/')) {
            return 'vendor-react';
          }
          if (normalized.includes('/node_modules/lucide-react/')) {
            return 'vendor-icons';
          }
          if (normalized.includes('/node_modules/fast-png/') || normalized.includes('/node_modules/pako/') || normalized.includes('/node_modules/iobuffer/')) {
            return 'vendor-png';
          }
          return undefined;
        },
      },
    },
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, '.'),
    },
  },
});
