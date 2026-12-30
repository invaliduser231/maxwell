import { describe, expect, it } from 'vitest';
import { moduleByKey } from '../src/modules/catalog.js';
import { defaultText, localizeConfig } from '../src/modules/default-texts.js';

const untranslated = new Set(['Spam']);

function strings(before: unknown, after: unknown, found: [string, string][] = []) {
  if (typeof before === 'string') found.push([before, String(after)]);
  else if (before && typeof before === 'object') {
    for (const [key, value] of Object.entries(before)) {
      strings(value, (after as Record<string, unknown>)[key], found);
    }
  }
  return found;
}

describe('default texts', () => {
  it('covers every default message a server sends', () => {
    for (const key of ['welcome', 'levels', 'birthdays', 'moderation', 'collection']) {
      const config = moduleByKey(key)?.config.parse({});
      const missing = strings(config, localizeConfig(key, config, 'de'))
        .filter(([text]) => /[A-Z].*[a-z]/.test(text) && !text.startsWith('#'))
        .filter(([text, local]) => text === local && !untranslated.has(text));
      expect(missing, key).toEqual([]);
    }
  });

  it('keeps own texts and follows a language change', () => {
    const own = { message: 'Glückwunsch {user}' };
    expect(localizeConfig('birthdays', own, 'de')).toEqual(own);
    const german = defaultText('Happy birthday, {user}!', 'de');
    expect(defaultText(german, 'es')).toBe('¡Feliz cumpleaños, {user}!');
    expect(defaultText(german, 'en')).toBe('Happy birthday, {user}!');
  });
});
