import { type Birthday, validBirthday } from '@maxwell/core/modules/birthdays';

export type ParsedBirthday = Birthday | 'ambiguous' | null;

const MONTH_LOCALES = ['en', 'de', 'es'];

function fold(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

function monthNames(): Map<string, number> {
  const names = new Map<string, number>();
  for (const lang of MONTH_LOCALES) {
    for (const width of ['long', 'short'] as const) {
      const format = new Intl.DateTimeFormat(lang, { month: width, timeZone: 'UTC' });
      for (let month = 1; month <= 12; month++) {
        const name = fold(format.format(Date.UTC(2000, month - 1, 1))).replace(/\.$/, '');
        names.set(name, month);
        if (name.length > 3) names.set(name.slice(0, 3), month);
      }
    }
  }
  return names;
}

const MONTHS = monthNames();

function checked(month: number, day: number): Birthday | null {
  return validBirthday(month, day) ? { month, day } : null;
}

function numeric(first: number, second: number): ParsedBirthday {
  if (first > 12) return checked(second, first);
  if (second > 12 || first === second) return checked(first, second);
  return 'ambiguous';
}

export function parseBirthday(input: string): ParsedBirthday {
  const text = fold(input.trim())
    .replace(/,/g, ' ')
    .replace(/\s+(?:de|of)\s+/g, ' ')
    .replace(/\s+/g, ' ');

  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(text);
  if (iso) return checked(Number(iso[2]), Number(iso[3]));

  const dotted = /^(\d{1,2})\.(\d{1,2})\.?(?:\d{2}|\d{4})?$/.exec(text);
  if (dotted) return checked(Number(dotted[2]), Number(dotted[1]));

  const slashed = /^(\d{1,2})[/-](\d{1,2})(?:[/-](?:\d{2}|\d{4}))?$/.exec(text);
  if (slashed) return numeric(Number(slashed[1]), Number(slashed[2]));

  const dayFirst = /^(\d{1,2})(?:st|nd|rd|th|\.)?\s?([a-z]+)\.?(?:\s\d{4})?$/.exec(text);
  if (dayFirst) {
    const month = MONTHS.get(dayFirst[2] ?? '');
    return month ? checked(month, Number(dayFirst[1])) : null;
  }

  const monthFirst = /^([a-z]+)\.?\s(\d{1,2})(?:st|nd|rd|th|\.)?(?:\s\d{4})?$/.exec(text);
  if (monthFirst) {
    const month = MONTHS.get(monthFirst[1] ?? '');
    return month ? checked(month, Number(monthFirst[2])) : null;
  }
  return null;
}
