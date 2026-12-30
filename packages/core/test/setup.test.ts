import { describe, expect, it } from 'vitest';
import { catalog } from '../src/modules/catalog.js';
import { setupGap } from '../src/modules/setup.js';

const fresh = (key: string) => catalog.find((entry) => entry.key === key)?.config.parse({});

describe('setup gaps', () => {
  it('names what a fresh module is missing', () => {
    const gaps = Object.fromEntries(
      catalog.map((entry) => [entry.key, setupGap(entry.key, fresh(entry.key))]),
    );
    expect(Object.fromEntries(Object.entries(gaps).filter(([, gap]) => gap))).toEqual({
      welcome: 'channel',
      logs: 'channel',
      starboard: 'channel',
      suggestions: 'channel',
      birthdays: 'channel',
      tickets: 'panel',
      automod: 'rules',
      security: 'rules',
      roles: 'empty',
      counters: 'empty',
      feeds: 'empty',
      commands: 'empty',
      forms: 'empty',
      voice: 'empty',
    });
  });

  it('is quiet once something is set', () => {
    const welcome = fresh('welcome') as { join: object };
    expect(setupGap('welcome', { ...welcome, join: { enabled: true, channelId: '1' } })).toBeNull();
    const logs = fresh('logs') as object;
    expect(setupGap('logs', { ...logs, defaultChannelId: '1' })).toBeNull();
    const automod = fresh('automod') as { rules: object };
    const rules = { ...automod.rules, spam: { mode: 'log' } };
    expect(setupGap('automod', { ...automod, rules })).toBeNull();
    expect(setupGap('tickets', { panels: [], modmail: { enabled: true } })).toBeNull();
  });
});
