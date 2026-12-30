import type { FluxerList, Votes } from '@maxwell/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import general from '../../src/modules/general/index.js';

const HOUR = 60 * 60_000;

function start(post: (count: number) => Promise<void>, listing = true) {
  const jobs = new Map<string, () => Promise<void>>();
  const planned: { kind: string; runAt?: Date }[] = [];
  const events = new Map<string, () => unknown>();
  const guilds = { count: 81 };
  const warn = vi.fn();
  const ctx = {
    services: {
      platform: { guildRefs: () => Array.from({ length: guilds.count }, (_, id) => ({ id })) },
      log: { warn, info: vi.fn() },
      votes: {} as Votes,
      listing: listing ? ({ postServerCount: post } as unknown as FluxerList) : null,
      sql: null,
    },
    on: (event: string, handler: () => unknown) => events.set(event, handler),
    job: (kind: string, handler: () => Promise<void>) => jobs.set(kind, handler),
    schedule: async (kind: string, input: { runAt?: Date }) =>
      planned.push({ kind, runAt: input.runAt }),
    onShutdown: () => {},
    privacy: () => {},
  };
  general.setup?.(ctx as never);
  return {
    guilds,
    planned,
    warn,
    ready: () => events.get('ready')?.(),
    run: async () => jobs.get('listing.stats')?.(),
  };
}

describe('server count on fluxerlist', () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: Date.parse('2026-12-30T19:00:00Z') });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('sends changes and repeats an unchanged number twice a day', async () => {
    const post = vi.fn(async () => {});
    const bot = start(post);
    await bot.run();
    await bot.run();
    expect(post.mock.calls).toEqual([[81]]);
    bot.guilds.count = 82;
    await bot.run();
    expect(post).toHaveBeenLastCalledWith(82);
    vi.advanceTimersByTime(13 * HOUR);
    await bot.run();
    expect(post).toHaveBeenCalledTimes(3);
    expect(bot.planned.at(-1)?.runAt?.getTime()).toBe(Date.now() + HOUR);
  });

  it('keeps going after an error and never sends zero', async () => {
    const post = vi.fn(async () => {
      throw new Error('429');
    });
    const bot = start(post);
    await bot.run();
    expect(bot.warn).toHaveBeenCalledTimes(1);
    expect(bot.planned).toHaveLength(1);
    bot.guilds.count = 0;
    await bot.run();
    expect(post).toHaveBeenCalledTimes(1);
  });

  it('stays quiet without a listing', async () => {
    const post = vi.fn(async () => {});
    const bot = start(post, false);
    await bot.ready();
    expect(bot.planned.some((entry) => entry.kind === 'listing.stats')).toBe(false);
  });
});
