import definition, {
  birthdaysConfig,
  celebratedOn,
  isoDate,
  localNow,
  nextBirthday,
  validBirthday,
} from '@maxwell/core/modules/birthdays';
import type { BirthdayStore } from '@maxwell/core/stores/birthdays';
import { describe, expect, it, vi } from 'vitest';
import { parseBirthday } from '../../src/modules/birthdays/parse.js';
import { BirthdayParty, unroleKey, wishes } from '../../src/modules/birthdays/party.js';
import type { MemberRef } from '../../src/platform/types.js';
import type { ModuleContext } from '../../src/runtime/module.js';

const guildId = '900000000000000001';
const lena = '300000000000000001';
const max = '300000000000000002';
const gone = '300000000000000003';
const role = '700000000000000001';
const verified = '700000000000000002';
const channel = '500000000000000001';

describe('birthday dates', () => {
  it('keeps its table prefixed with the module key', () => {
    for (const migration of definition.migrations) {
      for (const table of migration.up.matchAll(/create table (\w+)/g)) {
        expect(table[1]?.startsWith('birthdays_')).toBe(true);
      }
    }
  });

  it('reads the usual ways to write a birthday', () => {
    expect(parseBirthday('14.03')).toEqual({ month: 3, day: 14 });
    expect(parseBirthday('14.3.1995')).toEqual({ month: 3, day: 14 });
    expect(parseBirthday('1995-03-14')).toEqual({ month: 3, day: 14 });
    expect(parseBirthday('14/03')).toEqual({ month: 3, day: 14 });
    expect(parseBirthday('3/14')).toEqual({ month: 3, day: 14 });
    expect(parseBirthday('March 14th, 1995')).toEqual({ month: 3, day: 14 });
    expect(parseBirthday('14 mar')).toEqual({ month: 3, day: 14 });
    expect(parseBirthday('14. März')).toEqual({ month: 3, day: 14 });
    expect(parseBirthday('14 de marzo')).toEqual({ month: 3, day: 14 });
    expect(parseBirthday('1. Dezember')).toEqual({ month: 12, day: 1 });
    expect(parseBirthday('29.02')).toEqual({ month: 2, day: 29 });
  });

  it('refuses impossible dates and asks when day and month could swap', () => {
    expect(parseBirthday('4/3')).toBe('ambiguous');
    expect(parseBirthday('5/5')).toEqual({ month: 5, day: 5 });
    expect(parseBirthday('31.04')).toBeNull();
    expect(parseBirthday('30.02')).toBeNull();
    expect(parseBirthday('tomorrow')).toBeNull();
    expect(parseBirthday('14 smarch')).toBeNull();
    expect(validBirthday(13, 1)).toBe(false);
  });

  it('celebrates leap day birthdays on the 28th in other years', () => {
    expect(celebratedOn({ year: 2027, month: 2, day: 28 })).toEqual([
      { month: 2, day: 28 },
      { month: 2, day: 29 },
    ]);
    expect(celebratedOn({ year: 2028, month: 2, day: 28 })).toEqual([{ month: 2, day: 28 }]);
    expect(nextBirthday({ month: 2, day: 29 }, { year: 2027, month: 1, day: 1 })).toMatchObject({
      year: 2027,
      day: 28,
      days: 58,
    });
  });

  it('counts the days to the next birthday across the new year', () => {
    const today = { year: 2026, month: 12, day: 15 };
    expect(nextBirthday({ month: 12, day: 15 }, today).days).toBe(0);
    expect(nextBirthday({ month: 1, day: 2 }, today)).toMatchObject({ year: 2027, days: 18 });
  });

  it('reads the local date and hour of the community', () => {
    const at = new Date('2026-12-14T23:30:00Z');
    expect(localNow(at, 'Europe/Berlin')).toEqual({ year: 2026, month: 12, day: 15, hour: 0 });
    expect(localNow(at, 'America/New_York')).toMatchObject({ day: 14, hour: 18 });
    expect(localNow(at, 'Not/AZone')).toMatchObject({ day: 14, hour: 23 });
    expect(isoDate({ year: 2026, month: 3, day: 4 })).toBe('2026-03-04');
  });
});

function member(id: string, roles: string[] = [verified], bot = false): MemberRef {
  return {
    guildId,
    user: {
      id,
      username: `user${id}`,
      displayName: id === lena ? 'Lena' : 'Max_',
      bot,
      avatarUrl: '',
    },
    nick: null,
    roles,
    joinedAt: new Date(0),
    timeoutUntil: null,
  } as MemberRef;
}

function setup(patch: Record<string, unknown> = {}, enabled = true) {
  const config = birthdaysConfig.parse({ channelId: channel, roleId: role, ...patch });
  const saved = new Map<string, { month: number; day: number; celebrated: string | null }>([
    [lena, { month: 12, day: 15, celebrated: null }],
    [max, { month: 12, day: 15, celebrated: null }],
    [gone, { month: 12, day: 15, celebrated: null }],
  ]);
  const store = {
    guilds: async () => [guildId],
    due: async (_g: string, days: { month: number; day: number }[], today: string) =>
      [...saved]
        .filter(
          ([, entry]) =>
            days.some((day) => day.month === entry.month && day.day === entry.day) &&
            (entry.celebrated === null || entry.celebrated < today),
        )
        .map(([id]) => id),
    celebrate: async (_g: string, ids: string[], today: string) => {
      for (const id of ids) {
        const entry = saved.get(id);
        if (entry) entry.celebrated = today;
      }
    },
    remove: async (_g: string, id: string) => saved.delete(id),
  };
  const platform = {
    guildIds: () => [guildId, '900000000000000002'],
    isMember: vi.fn(async (_g: string, id: string) => id !== gone),
    member: vi.fn(async (_g: string, id: string) => member(id)),
    guild: async () => ({ id: guildId, name: 'Lab', memberCount: 10, iconUrl: null }),
    missingBotPermissions: vi.fn(async () => [] as string[]),
    send: vi.fn(async () => '1'),
    addRole: vi.fn(async () => {}),
    removeRole: vi.fn(async () => {}),
  };
  const ctx = {
    config: async () => config,
    enabled: async () => enabled,
    schedule: vi.fn(async () => '1'),
    services: {
      platform,
      settings: { config: async () => ({ timezone: 'Europe/Berlin' }) },
      log: { warn: vi.fn(), info() {}, debug() {}, error() {} },
    },
  } as unknown as ModuleContext<typeof birthdaysConfig>;
  const party = new BirthdayParty(ctx, store as unknown as BirthdayStore);
  return { party, platform, ctx, saved };
}

const morning = new Date('2026-12-15T08:00:00Z');

describe('birthday party', () => {
  it('wishes everyone in one message, gives the role for a day and forgets members who left', async () => {
    const { party, platform, ctx, saved } = setup();
    expect(await party.tick(morning)).toBe(2);
    expect(platform.send).toHaveBeenCalledTimes(1);
    expect(platform.send).toHaveBeenCalledWith(channel, {
      content: `Happy birthday, <@${lena}> and <@${max}>!`,
      mentionUsers: [lena, max],
    });
    expect(platform.addRole).toHaveBeenCalledTimes(2);
    expect(ctx.schedule).toHaveBeenCalledWith('unrole', {
      guildId,
      payload: { userId: lena, roleId: role },
      runAt: new Date('2026-12-16T08:00:00Z'),
      dedupeKey: unroleKey(guildId, lena, '2026-12-15'),
    });
    expect(saved.has(gone)).toBe(false);

    expect(await party.tick(new Date('2026-12-15T09:00:00Z'))).toBe(0);
    expect(platform.send).toHaveBeenCalledTimes(1);
  });

  it('waits for the hour the community picked, in its timezone', async () => {
    const { party, platform } = setup({ hour: 10 });
    expect(await party.tick(morning)).toBe(0);
    expect(await party.tick(new Date('2026-12-15T09:05:00Z'))).toBe(2);
    expect(platform.send).toHaveBeenCalledTimes(1);
  });

  it('skips members without a required role and does not ping when asked not to', async () => {
    const { party, platform } = setup({ requiredRoleIds: ['700000000000000009'], ping: false });
    platform.member.mockImplementation(async (_g: string, id: string) =>
      member(id, id === lena ? ['700000000000000009'] : []),
    );
    expect(await party.tick(morning)).toBe(1);
    expect(platform.send).toHaveBeenCalledWith(channel, {
      content: `Happy birthday, <@${lena}>!`,
      mentionUsers: [],
    });
  });

  it('leaves a role alone that the member already had', async () => {
    const { party, platform, ctx } = setup();
    platform.member.mockImplementation(async (_g: string, id: string) => member(id, [role]));
    await party.tick(morning);
    expect(platform.addRole).not.toHaveBeenCalled();
    expect(ctx.schedule).not.toHaveBeenCalled();
  });

  it('does nothing when the module is off or the channel is not writable', async () => {
    const off = setup({}, false);
    expect(await off.party.tick(morning)).toBe(0);
    const closed = setup({ roleId: null });
    closed.platform.missingBotPermissions.mockResolvedValue(['SendMessages']);
    await closed.party.tick(morning);
    expect(closed.platform.send).not.toHaveBeenCalled();
  });

  it('fills names and the server into the message', () => {
    expect(
      wishes('{name} turns a year older on {server}.', [member(lena), member(max)], 'Lab'),
    ).toBe('Lena and Max\\_ turns a year older on Lab.');
  });
});
