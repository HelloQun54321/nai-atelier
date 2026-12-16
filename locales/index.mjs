import messages from './messages.json' with { type: 'json' };
import {
  LANGUAGES,
  agentLanguagePolicy,
  compileMessageTemplates,
  interpolateMessage,
  matchCompiledTemplates,
  normalizeLanguage,
} from './languages.mjs';

export { LANGUAGES, agentLanguagePolicy, normalizeLanguage };

// 惰性按语种编译模板正则：简中零编译，非简中仅在首次发生整句模板回退时编译并缓存。
const templatesByIndex = new Map();
const getTemplatesForIndex = index => {
  let cached = templatesByIndex.get(index);
  if (!cached) {
    cached = compileMessageTemplates(Object.entries(messages), variants => variants?.[index]);
    templatesByIndex.set(index, cached);
  }
  return cached;
};

export const translate = (language, message, values = []) => {
  const source = typeof message === 'string' ? message : String(message ?? '');
  const index = LANGUAGES.findIndex(item => item.code === normalizeLanguage(language)) - 1;
  let translated = index < 0 ? source : messages[source]?.[index];
  let arguments_ = values;
  if (index >= 0 && translated === undefined && !values.length) {
    const matched = matchCompiledTemplates(getTemplatesForIndex(index), source);
    if (matched) {
      translated = matched.translated;
      arguments_ = matched.args;
    }
  }
  return interpolateMessage(translated ?? source, arguments_);
};
