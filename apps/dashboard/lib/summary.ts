import 'server-only';
import changes from '@/locales/en/changes.json';
import type { Translator } from './i18n';

interface Pattern {
  key: string;
  names: string[];
  match: RegExp;
}

const LOCALIZED = new Set(['module', 'kind', 'rule', 'game', 'status', 'type']);
const PART = /, | and /;

const patterns: Pattern[] = Object.keys(changes).map((key) => {
  const names: string[] = [];
  const source = key
    .split(/(\{\w+\})/)
    .map((piece) => {
      const name = /^\{(\w+)\}$/.exec(piece)?.[1];
      if (!name) return piece.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      names.push(name);
      return name === 'n' || name === 'count' ? '([\\d.,]+)' : '(.+)';
    })
    .join('');
  return { key, names, match: new RegExp(`^${source}$`, 's') };
});

export function changeText(t: Translator, summary: string): string {
  if (t.lang === 'en') return summary;
  for (const { key, names, match } of patterns) {
    const found = match.exec(summary);
    if (!found) continue;
    const vars = Object.fromEntries(
      names.map((name, index) => {
        const text = found[index + 1] ?? '';
        if (name === 'parts') return [name, t.list(text.split(PART).map((part) => t.raw(part)))];
        return [name, LOCALIZED.has(name) ? t.raw(text) : text];
      }),
    );
    return t.raw(key, vars);
  }
  return summary;
}
