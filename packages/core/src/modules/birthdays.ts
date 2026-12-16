import { z } from 'zod';
import { defineModule } from './types.js';

const id = z.string().regex(/^\d{1,21}$/);

export const birthdayVariables = ['user', 'name', 'server'] as const;

export const birthdaysConfig = z.object({
  channelId: id.nullable().default(null),
  message: z.string().max(2000).default('Happy birthday, {user}!'),
  ping: z.boolean().default(true),
  roleId: id.nullable().default(null),
  hour: z.number().int().min(0).max(23).default(0),
  requiredRoleIds: z.array(id).max(10).default([]),
});

export type BirthdaysConfig = z.infer<typeof birthdaysConfig>;

export interface Birthday {
  month: number;
  day: number;
}

export interface LocalDate {
  year: number;
  month: number;
  day: number;
}

const MONTH_DAYS = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

export function validBirthday(month: number, day: number): boolean {
  if (!Number.isInteger(month) || !Number.isInteger(day)) return false;
  const most = MONTH_DAYS[month - 1];
  return most !== undefined && day >= 1 && day <= most;
}

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

export function celebratedOn(date: LocalDate): Birthday[] {
  const today = [{ month: date.month, day: date.day }];
  if (date.month === 2 && date.day === 28 && !isLeapYear(date.year)) {
    today.push({ month: 2, day: 29 });
  }
  return today;
}

export function localNow(now: Date, timezone: string): LocalDate & { hour: number } {
  let parts: Intl.DateTimeFormatPart[];
  try {
    parts = new Intl.DateTimeFormat('en-US', {
      timeZone: timezone,
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      hourCycle: 'h23',
    }).formatToParts(now);
  } catch {
    return localNow(now, 'UTC');
  }
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((entry) => entry.type === type)?.value ?? 0);
  return { year: part('year'), month: part('month'), day: part('day'), hour: part('hour') % 24 };
}

export function isoDate(date: LocalDate): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.year}-${pad(date.month)}-${pad(date.day)}`;
}

export function nextBirthday(birthday: Birthday, today: LocalDate): LocalDate & { days: number } {
  const on = (year: number): LocalDate => ({
    year,
    month: birthday.month,
    day: birthday.month === 2 && birthday.day === 29 && !isLeapYear(year) ? 28 : birthday.day,
  });
  const stamp = (date: LocalDate) => Date.UTC(date.year, date.month - 1, date.day);
  let next = on(today.year);
  if (stamp(next) < stamp(today)) next = on(today.year + 1);
  return { ...next, days: Math.round((stamp(next) - stamp(today)) / 86_400_000) };
}

export default defineModule({
  key: 'birthdays',
  name: 'Birthdays',
  description: 'Birthday wishes and a role for the day.',
  group: 'community',
  pole: 'north',
  voteLocked: false,
  defaultEnabled: false,
  toggleable: true,
  config: birthdaysConfig,
  migrations: [
    {
      id: '1-dates',
      up: `
        create table birthdays_dates (
          guild_id bigint not null,
          user_id bigint not null,
          month smallint not null check (month between 1 and 12),
          day smallint not null check (day between 1 and 31),
          celebrated_on date,
          created_at timestamptz not null default now(),
          primary key (guild_id, user_id)
        );
        create index birthdays_dates_day on birthdays_dates (guild_id, month, day);
      `,
    },
  ],
});
