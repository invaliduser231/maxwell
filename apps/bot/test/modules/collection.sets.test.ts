import type { CardSet } from '@maxwell/core/modules/collection';
import { collectionConfig } from '@maxwell/core/modules/collection';
import type { Card } from '@maxwell/core/stores/collection';
import { describe, expect, it, vi } from 'vitest';
import type { Command, GuildContext } from '../../src/commands/types.js';
import { albumLayout, renderAlbum } from '../../src/modules/collection/album.js';
import { collectionCommands, findSet, setQuery } from '../../src/modules/collection/commands.js';
import type { Embed, OutgoingMessage } from '../../src/platform/types.js';

function set(name: string): CardSet {
  return {
    id: name.toLowerCase().replace(/\W+/g, '-'),
    name,
    deckId: null,
    cardIds: [],
    rewardAmount: 0,
    rewardRoleId: null,
  };
}

const sets = [
  set('Bleach Set'),
  set('Nintendo'),
  set('Minecraft'),
  set('Pokémon Rojo'),
  set('Pokémon Azul'),
];

describe('finding a set', () => {
  it('matches exact names, starts and parts, ignoring case and accents', () => {
    expect(findSet(sets, 'bleach set')).toBe(sets[0]);
    expect(findSet(sets, 'Bleach')).toBe(sets[0]);
    expect(findSet(sets, 'craft')).toBe(sets[2]);
    expect(findSet(sets, 'pokemon azul')).toBe(sets[4]);
  });

  it('returns every candidate when the name fits several', () => {
    expect(findSet(sets, 'pokemon')).toEqual([sets[3], sets[4]]);
  });

  it('reads a trailing number as the page unless it is part of a set name', () => {
    expect(setQuery(sets, 'Bleach 2')).toEqual({ query: 'Bleach', page: 1 });
    expect(setQuery(sets, 'bleach set')).toEqual({ query: 'bleach set', page: 0 });
    expect(setQuery([...sets, set('Season 2')], 'season 2')).toEqual({
      query: 'season 2',
      page: 0,
    });
  });

  it('returns nothing for unknown names', () => {
    expect(findSet(sets, 'Overlord')).toBeNull();
    expect(findSet(sets, '   ')).toBeNull();
  });
});

describe('album', () => {
  it('balances the grid so the last row is not left alone', () => {
    expect(albumLayout(22).columns).toBe(8);
    expect(albumLayout(9).columns).toBe(5);
    expect(albumLayout(3).columns).toBe(3);
    expect(albumLayout(173).columns).toBeLessThanOrEqual(16);
  });

  it('draws owned and missing slots', async () => {
    const png = await renderAlbum({
      title: 'Bleach Set',
      reward: 'Reward: 2200 Fluxis and @Shinigami',
      slots: Array.from({ length: 7 }, (_, i) => ({
        number: i + 1,
        name: `Card ${i + 1}`,
        color: '#4C8DF6',
        image: null,
        owned: i % 2 === 0,
      })),
    });
    expect(png.subarray(1, 4).toString()).toBe('PNG');
  });
});

const guildId = '900000000000000001';
const me = '300000000000000001';
const friend = '300000000000000002';

function card(n: number): Card {
  return {
    id: String(7000 + n),
    number: n,
    guildId,
    deck: 'anime',
    memberId: null,
    name: `Card ${n}`,
    description: '',
    rarity: 'common',
    assetKey: null,
    active: true,
    createdAt: new Date(0),
  };
}

function harness(options: { total: number; owned: number; files?: boolean }) {
  const cards = Array.from({ length: options.total }, (_, i) => card(i + 1));
  const config = collectionConfig.parse({
    sets: [
      {
        id: 'bleach',
        name: 'Bleach Set',
        cardIds: cards.map((c) => c.id),
        rewardAmount: 2200,
        rewardRoleId: '800000000000000001',
      },
    ],
  });
  const owned = new Set(cards.slice(0, options.owned).map((c) => c.id));
  const replies: OutgoingMessage[] = [];
  const paged: Embed[][] = [];
  const starts: number[] = [];
  const collection = {
    config: async () => config,
    style: async () => (await import('../../src/cards/theme.js')).defaultStyle,
    faces: { face: vi.fn(async () => ({ image: null })) },
    wallets: {
      active: async () => true,
      config: async () => ({ currency: { name: 'Fluxis', singular: 'Fluxi', symbol: 'F' } }),
    },
    store: {
      ownedIds: async () => owned,
      setsDone: async () => new Set<string>(),
      cards: async () => [],
      cardsByIds: async (_g: string, ids: readonly string[]) =>
        new Map(cards.filter((c) => ids.includes(c.id)).map((c) => [c.id, c])),
      holders: async (_g: string, ids: readonly string[]) =>
        new Map(ids.map((id) => [id, [{ userId: friend, count: 2 }]])),
    },
  };
  const commands = collectionCommands({ collection } as never);
  const sets = commands
    .find((c) => c.name === 'cards')
    ?.subcommands?.find((c) => c.name === 'sets') as Command;
  const ctx = (query: string) =>
    ({
      guildId,
      prefix: 'm!',
      message: { author: { id: me }, channelId: '500000000000000001' },
      args: { string: () => query },
      platform: {
        roles: async () => [{ id: '800000000000000001', name: 'Shinigami' }],
        missingBotPermissions: async () => (options.files === false ? ['AttachFiles'] : []),
      },
      services: {
        voice: { icon: () => '', empty: () => 'empty' },
        log: { warn: vi.fn() },
        pages: {
          send: vi.fn(async (_ctx: unknown, pages: Embed[], start = 0) => {
            paged.push(pages);
            starts.push(start);
          }),
        },
      },
      reply: vi.fn(async (out: OutgoingMessage) => {
        replies.push(out);
        return '1';
      }),
    }) as unknown as GuildContext;
  return {
    run: (query: string) => sets.run?.(ctx(query)) as Promise<void>,
    replies,
    paged,
    starts,
  };
}

describe('set details', () => {
  it('sends the album with the missing cards and who has them in one message', async () => {
    const { run, replies, paged } = harness({ total: 22, owned: 17 });
    await run('bleach');
    expect(paged).toHaveLength(0);
    const [reply] = replies;
    expect(reply?.files?.[0]?.name).toBe('album.png');
    const embed = reply?.embeds?.[0];
    expect(embed?.imageUrl).toBe('attachment://album.png');
    expect(embed?.description).toContain('**Card 18**');
    expect(embed?.description).toContain(`Has it: <@${friend}> x2`);
    expect(embed?.description).not.toContain('17 / 22');
  });

  it('pages long lists below the album', async () => {
    const { run, replies, paged } = harness({ total: 40, owned: 12 });
    await run('Bleach Set');
    expect(replies[0]?.files).toHaveLength(1);
    expect(replies[0]?.embeds?.[0]?.description).toBeUndefined();
    expect(paged[0]).toHaveLength(3);
    expect(paged[0]?.[0]?.title).toBeUndefined();
  });

  it('opens the page given after the set name', async () => {
    const { run, starts } = harness({ total: 40, owned: 12 });
    await run('Bleach 3');
    expect(starts).toEqual([2]);
  });

  it('falls back to text with the progress when files are not allowed', async () => {
    const { run, replies, paged } = harness({ total: 22, owned: 17, files: false });
    await run('bleach');
    expect(replies).toHaveLength(0);
    const description = paged[0]?.[0]?.description ?? '';
    expect(description).toContain('17 / 22');
    expect(description).toContain('Reward: **2,200** Fluxis');
  });

  it('says so when the set is complete', async () => {
    const { run, replies } = harness({ total: 5, owned: 5 });
    await run('bleach');
    expect(replies[0]?.embeds?.[0]?.description).toContain('You have every card of this set.');
    expect(replies[0]?.files).toHaveLength(1);
  });

  it('answers unknown sets', async () => {
    const { run, replies } = harness({ total: 5, owned: 1 });
    await run('Overlord');
    expect(replies[0]?.content).toContain('No set called Overlord');
  });
});
