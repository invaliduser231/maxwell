import type { Sql } from '../db/sql.js';
import type { Birthday } from '../modules/birthdays.js';

export interface BirthdayEntry extends Birthday {
  userId: string;
}

export class BirthdayStore {
  constructor(private readonly sql: Sql) {}

  async set(
    guildId: string,
    userId: string,
    birthday: Birthday,
    celebratedOn: string | null,
  ): Promise<void> {
    await this.sql`
      insert into birthdays_dates (guild_id, user_id, month, day, celebrated_on)
      values (${guildId}, ${userId}, ${birthday.month}, ${birthday.day}, ${celebratedOn})
      on conflict (guild_id, user_id) do update set
        month = excluded.month,
        day = excluded.day,
        celebrated_on = greatest(birthdays_dates.celebrated_on, excluded.celebrated_on)
    `;
  }

  async get(guildId: string, userId: string): Promise<Birthday | null> {
    const [row] = await this.sql<Birthday[]>`
      select month, day from birthdays_dates where guild_id = ${guildId} and user_id = ${userId}
    `;
    return row ?? null;
  }

  async remove(guildId: string, userId: string): Promise<boolean> {
    const rows = await this.sql`
      delete from birthdays_dates where guild_id = ${guildId} and user_id = ${userId}
      returning user_id
    `;
    return rows.length > 0;
  }

  async all(guildId: string): Promise<BirthdayEntry[]> {
    return this.sql<BirthdayEntry[]>`
      select user_id::text as "userId", month, day from birthdays_dates
      where guild_id = ${guildId}
      order by month, day, user_id
    `;
  }

  async due(guildId: string, days: readonly Birthday[], today: string): Promise<string[]> {
    if (days.length === 0) return [];
    const rows = await this.sql<{ userId: string }[]>`
      select user_id::text as "userId" from birthdays_dates
      where guild_id = ${guildId}
        and (month, day) in (
          select * from unnest(
            ${days.map((entry) => entry.month)}::smallint[],
            ${days.map((entry) => entry.day)}::smallint[]
          )
        )
        and (celebrated_on is null or celebrated_on < ${today}::date)
      order by user_id
    `;
    return rows.map((row) => row.userId);
  }

  async celebrate(guildId: string, userIds: readonly string[], today: string): Promise<void> {
    if (userIds.length === 0) return;
    await this.sql`
      update birthdays_dates set celebrated_on = ${today}::date
      where guild_id = ${guildId} and user_id = any(${[...userIds]}::bigint[])
    `;
  }

  async guilds(): Promise<string[]> {
    const rows = await this.sql<{ guildId: string }[]>`
      select distinct guild_id::text as "guildId" from birthdays_dates
    `;
    return rows.map((row) => row.guildId);
  }
}
