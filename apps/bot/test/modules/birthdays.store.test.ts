import { connect, migrate, type Sql } from '@maxwell/core';
import definition from '@maxwell/core/modules/birthdays';
import { BirthdayStore } from '@maxwell/core/stores/birthdays';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createLogger } from '../../src/log.js';

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)('BirthdayStore', () => {
  let sql: Sql;
  let store: BirthdayStore;
  const guild = String(
    BigInt(Date.now()) * 1_000_000n + BigInt(Math.floor(Math.random() * 1_000_000)),
  );
  const lena = '300000000000000001';
  const max = '300000000000000002';
  const leap = '300000000000000003';

  beforeAll(async () => {
    sql = connect(url as string);
    await migrate(sql, createLogger('silent', false), [
      { module: 'birthdays', migrations: definition.migrations },
    ]);
    store = new BirthdayStore(sql);
  });

  afterAll(async () => {
    await sql`delete from birthdays_dates where guild_id = ${guild}`;
    await sql.end();
  });

  it('saves, finds what is due once and removes birthdays', async () => {
    await store.set(guild, lena, { month: 12, day: 15 }, null);
    await store.set(guild, max, { month: 12, day: 16 }, null);
    await store.set(guild, leap, { month: 2, day: 29 }, null);
    expect(await store.get(guild, lena)).toEqual({ month: 12, day: 15 });
    expect(await store.guilds()).toContain(guild);

    expect(await store.due(guild, [{ month: 12, day: 15 }], '2026-12-15')).toEqual([lena]);
    await store.celebrate(guild, [lena], '2026-12-15');
    expect(await store.due(guild, [{ month: 12, day: 15 }], '2026-12-15')).toEqual([]);
    expect(await store.due(guild, [{ month: 12, day: 15 }], '2027-12-15')).toEqual([lena]);
    expect(
      await store.due(
        guild,
        [
          { month: 2, day: 28 },
          { month: 2, day: 29 },
        ],
        '2027-02-28',
      ),
    ).toEqual([leap]);

    expect((await store.all(guild)).map((entry) => entry.userId)).toEqual([leap, lena, max]);
    expect(await store.remove(guild, max)).toBe(true);
    expect(await store.remove(guild, max)).toBe(false);
  });

  it('does not reset the celebration when someone saves their birthday again', async () => {
    await store.set(guild, lena, { month: 12, day: 15 }, null);
    expect(await store.due(guild, [{ month: 12, day: 15 }], '2026-12-15')).toEqual([]);
    await store.set(guild, max, { month: 12, day: 15 }, '2026-12-15');
    expect(await store.due(guild, [{ month: 12, day: 15 }], '2026-12-15')).toEqual([]);
  });
});
