import { gamesConfig } from '@maxwell/core/modules/games';
import { describe, expect, it, vi } from 'vitest';
import { renderShip } from '../../src/cards/ship.js';
import { defaultStyle } from '../../src/cards/theme.js';
import type { GuildContext } from '../../src/commands/types.js';
import type { Games } from '../../src/modules/games/service.js';
import { Ship, shipName, shipScore, shipTier } from '../../src/modules/games/ship.js';
import type { MemberRef } from '../../src/platform/types.js';

const guildId = '900000000000000001';
const lena = '300000000000000001';
const max = '300000000000000002';
const kim = '300000000000000003';
const robot = '300000000000000004';
const maxwell = '100000000000000001';

describe('ship math', () => {
  it('gives every pair one fixed score no matter the order', () => {
    const score = shipScore(lena, max);
    expect(score).toBe(shipScore(max, lena));
    expect(score).toBe(shipScore(lena, max));
    expect(score).toBeGreaterThanOrEqual(0);
    expect(score).toBeLessThanOrEqual(100);
    expect(shipScore(lena, lena)).toBe(100);
  });

  it('spreads scores over the whole range', () => {
    const scores = new Set(
      Array.from({ length: 400 }, (_, i) =>
        shipScore(lena, String(400000000000000000n + BigInt(i))),
      ),
    );
    expect(scores.size).toBeGreaterThan(80);
  });

  it('sorts scores into tiers', () => {
    expect(shipTier(0)).toBe('none');
    expect(shipTier(10)).toBe('low');
    expect(shipTier(49)).toBe('meh');
    expect(shipTier(50)).toBe('maybe');
    expect(shipTier(89)).toBe('good');
    expect(shipTier(99)).toBe('great');
    expect(shipTier(100)).toBe('perfect');
  });

  it('builds a ship name from both names', () => {
    expect(shipName('Eyeflame', 'Bit')).toBe('Eyebit');
    expect(shipName('Bit', 'Eyeflame')).toBe('Biflame');
    expect(shipName('Lena', 'Max')).toBe('Lemax');
    expect(shipName('Max', 'Lena')).toBe('Malena');
    expect(shipName('Ñoño_99', 'Ana')).toBe('Ñoana');
    expect(shipName('🔥🔥', 'Bit')).toBe('🔥🔥bit');
  });

  it('draws a card', async () => {
    const { placeholder } = await import('../../src/cards/avatar.js');
    const face = await placeholder('Lena', defaultStyle.theme);
    const png = await renderShip({
      left: { name: 'Lena', avatar: face },
      right: { name: 'Max', avatar: face },
      percent: 42,
      title: 'Lemax',
      verdict: 'Could work.',
    });
    expect(png.subarray(1, 4).toString()).toBe('PNG');
  });
});

function member(id: string, name: string, bot = false): MemberRef {
  return {
    guildId,
    user: { id, username: name.toLowerCase(), displayName: name, bot, avatarUrl: null },
    nick: null,
    roles: [],
    joinedAt: new Date(0),
    timeoutUntil: null,
  } as unknown as MemberRef;
}

const people: Record<string, MemberRef> = {
  [lena]: member(lena, 'Lena'),
  [max]: member(max, 'Max'),
  [kim]: member(kim, 'Kim'),
  [robot]: member(robot, 'Robot', true),
};

function setup(options: { optedOut?: string[]; files?: boolean; enabled?: boolean } = {}) {
  const config = gamesConfig.parse({ ship: { enabled: options.enabled ?? true } });
  const optedOut = new Set(options.optedOut ?? []);
  const replies: unknown[] = [];
  const store = {
    shipOptedOut: vi.fn(
      async (_g: string, ids: readonly string[]) => new Set(ids.filter((id) => optedOut.has(id))),
    ),
    setShip: vi.fn(async (_g: string, id: string, on: boolean) => {
      if (on) optedOut.delete(id);
      else optedOut.add(id);
    }),
  };
  const platform = {
    selfId: maxwell,
    member: vi.fn(async (_g: string, id: string) => people[id] ?? null),
    missingBotPermissions: vi.fn(async () => (options.files === false ? ['AttachFiles'] : [])),
    recentMessages: vi.fn(async () =>
      [lena, max, kim, robot, max].map((id) => ({
        author: { id, bot: id === robot },
        fromWebhook: false,
      })),
    ),
  };
  const games = {
    config: async () => config,
    allowed: vi.fn(async (_ctx: unknown, enabled: boolean) => enabled),
    store,
    services: { cards: { forGuild: async () => defaultStyle } },
  } as unknown as Games;
  const ctx = (author = lena) =>
    ({
      guildId,
      prefix: 'm!',
      message: { author: { id: author }, channelId: '500000000000000001' },
      platform,
      services: { log: { warn: vi.fn() } },
      reply: vi.fn(async (out: unknown) => {
        replies.push(out);
        return '1';
      }),
    }) as unknown as GuildContext;
  return { ship: new Ship(games), ctx, replies, store, optedOut };
}

const content = (reply: unknown) =>
  typeof reply === 'string' ? reply : ((reply as { content?: string }).content ?? '');

describe('ship command', () => {
  it('ships the author with a member and sends a card without pinging', async () => {
    const { ship, ctx, replies } = setup();
    await ship.run(ctx(), max);
    const [reply] = replies as { content: string; files: unknown[]; mentionUsers: string[] }[];
    expect(reply?.content).toBe(`<@${lena}> + <@${max}>`);
    expect(reply?.files).toHaveLength(1);
    expect(reply?.mentionUsers).toEqual([]);
  });

  it('falls back to text without the right to attach files', async () => {
    const { ship, ctx, replies } = setup({ files: false });
    await ship.run(ctx(), lena, max);
    expect(content(replies[0])).toContain(`**Lemax**: ${shipScore(lena, max)}%.`);
  });

  it('finds the best match among people who wrote in the channel', async () => {
    const { ship, ctx, replies } = setup({ files: false });
    await ship.run(ctx());
    const best = shipScore(lena, max) >= shipScore(lena, kim) ? max : kim;
    expect(content(replies[0])).toContain(`Your best match here is <@${best}>.`);
  });

  it('respects members who turned shipping off', async () => {
    const { ship, ctx, replies } = setup({ optedOut: [max], files: false });
    await ship.run(ctx(), max);
    expect(content(replies[0])).toBe("Max doesn't want to be shipped.");
    await ship.run(ctx());
    expect(content(replies[1])).toContain(`<@${kim}>`);
    await ship.run(ctx(max), lena);
    expect(content(replies[2])).toContain('You turned shipping off.');
  });

  it('has its own answers for Maxwell, bots and shipping yourself', async () => {
    const { ship, ctx, replies } = setup({ files: false });
    await ship.run(ctx(), maxwell);
    await ship.run(ctx(), robot);
    await ship.run(ctx(), lena);
    expect(content(replies[0])).toMatch(/bot|No|Flattering/);
    expect(content(replies[1])).toMatch(/Bots|bot/);
    expect(content(replies[2])).toContain('**Lena**: 100%.');
  });

  it('turns shipping off and on', async () => {
    const { ship, ctx, optedOut } = setup();
    await ship.toggle(ctx(), false);
    expect(optedOut.has(lena)).toBe(true);
    await ship.toggle(ctx(), true);
    expect(optedOut.has(lena)).toBe(false);
  });

  it('stays quiet when the community turned it off', async () => {
    const { ship, ctx, replies } = setup({ enabled: false });
    await ship.run(ctx(), max);
    expect(replies).toEqual([]);
  });
});
