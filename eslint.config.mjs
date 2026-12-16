// ESLint 9 扁平配置：只开与正确性相关的规则（TS 推荐 + react-hooks），
// 风格类规则一概不管，避免与现有代码风格冲突。规则说明见 AGENTS.md。
import tseslint from 'typescript-eslint';
import reactHooks from 'eslint-plugin-react-hooks';

export default tseslint.config(
  {
    ignores: ['dist/**', 'node_modules/**', '.desktop-build/**', '.android-build/**', 'android/**', 'release/**', 'local-data/**', 'local-cache/**', 'public/**', 'browser-extension/**', '.wrangler/**', 'tests/.tmp/**', 'logs/**'],
  },
  ...tseslint.configs.recommended,
  {
    rules: {
      // 本库大量"刻意保留的函数参数"（接口形状对齐），只检查未使用的局部变量
      '@typescript-eslint/no-unused-vars': ['warn', { args: 'none', varsIgnorePattern: '^_', caughtErrors: 'none' }],
      // 本库惯用 `cond && effect()` 与短路语句风格
      '@typescript-eslint/no-unused-expressions': 'off',
    },
  },
  {
    files: ['**/*.{ts,tsx}'],
    plugins: {
      'react-hooks': reactHooks,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      // 存量代码有约 60 处 any，逐步收敛；先降为 warn 不阻塞提交
      '@typescript-eslint/no-explicit-any': 'warn',
      // 27 处存量依赖告警是真实风险项，先以 warn 呈现，逐个人工确认后收敛为 error
      'react-hooks/exhaustive-deps': 'warn',
      // 全站图标规范：淘汰 Wand2，统一使用 WandSparkles
      'no-restricted-imports': ['error', {
        paths: [{
          name: 'lucide-react',
          importNames: ['Wand2'],
          message: '全站已淘汰 Wand2，请统一使用 WandSparkles。',
        }],
      }],
    },
  },
  {
    // 组件测试反脆弱红线：禁止用 expect(...tagName...) 锁死 HTML 标签，禁止组件测试读源码文件
    files: ['tests/components/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': ['error', {
        paths: [
          { name: 'lucide-react', importNames: ['Wand2'], message: '全站已淘汰 Wand2，请统一使用 WandSparkles。' },
          { name: 'node:fs', message: '组件测试禁止读取源码或 CSS 文件，请测真实行为。' },
          { name: 'fs', message: '组件测试禁止读取源码或 CSS 文件，请测真实行为。' },
        ],
      }],
      'no-restricted-syntax': ['error', {
        selector: 'CallExpression[callee.name="expect"] MemberExpression[property.name="tagName"]',
        message: '禁止断言 DOM tagName（脆弱 UI 警察测试），请改测语义角色或真实行为。',
      }],
    },
  },
  {
    // Node 侧脚本（网关、桥接、Agent）不是 React 组件，hooks 规则不适用
    files: ['scripts/**/*.mjs', 'tests/**/*.mjs', '*.mjs'],
    rules: {
      'react-hooks/rules-of-hooks': 'off',
      'react-hooks/exhaustive-deps': 'off',
    },
  },
);
