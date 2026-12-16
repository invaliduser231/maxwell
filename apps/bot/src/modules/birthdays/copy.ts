import type { Birthday } from '@maxwell/core/modules/birthdays';
import { mention } from '../../commands/mentions.js';
import { catalog } from '../../i18n/catalog.js';
import { locale } from '../../i18n/language.js';
import en from '../../locales/en/birthdays.json' with { type: 'json' };

export function birthdayDate(birthday: Birthday): string {
  return new Intl.DateTimeFormat(locale(), {
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  }).format(Date.UTC(2000, birthday.month - 1, birthday.day));
}

export const copy = catalog('birthdays', en, (m) => ({
  saved: (birthday: Birthday) => m.saved({ date: birthdayDate(birthday) }),
  savedToday: (birthday: Birthday) => m.savedToday({ date: birthdayDate(birthday) }),
  yours: (birthday: Birthday) => m.yours({ date: birthdayDate(birthday) }),
  none: (prefix: string) => m.none({ prefix }),
  invalid: (prefix: string) => m.invalid({ prefix }),
  ambiguous: (prefix: string) => m.ambiguous({ prefix }),
  notAllowed: (roleIds: readonly string[]) =>
    m.notAllowed({ roles: roleIds.map((id) => mention.role(id)).join(', ') }),
  removedOther: (userId: string) => m.removedOther({ user: mention.user(userId) }),
  listLine: (date: string, userId: string) => m.listLine({ date, user: mention.user(userId) }),
  inDays: (days: number) => m.inDays({ days }),
  empty: (prefix: string) => m.empty({ prefix }),
}));

export const audit = {
  removed: 'Removed a birthday',
};

export const reasons = {
  birthday: 'Birthday',
  over: 'Birthday is over',
};
