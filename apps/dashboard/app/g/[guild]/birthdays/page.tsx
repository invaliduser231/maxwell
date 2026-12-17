import { generalConfig } from '@maxwell/core';
import { birthdaysConfig, localNow, nextBirthday } from '@maxwell/core/modules/birthdays';
import { BirthdayStore } from '@maxwell/core/stores/birthdays';
import { ModuleShell } from '@/components/module-shell';
import { db } from '@/lib/db';
import { titled } from '@/lib/i18n/server';
import { loadModule } from '@/lib/module';
import { people } from '@/lib/people';
import { BirthdaysForm, type Upcoming } from './birthdays-form';

export const generateMetadata = titled('Birthdays');

const SHOWN = 50;

export default async function BirthdaysPage({ params }: { params: Promise<{ guild: string }> }) {
  const { guild } = await params;
  const loaded = await loadModule(guild, 'birthdays', birthdaysConfig);
  const [entries, general] = await Promise.all([
    new BirthdayStore(db().sql).all(guild),
    db().modules.get(guild, 'general', generalConfig),
  ]);
  const today = localNow(new Date(), general.timezone);
  const next = entries
    .map((entry) => ({ ...entry, days: nextBirthday(entry, today).days }))
    .sort((a, b) => a.days - b.days || a.userId.localeCompare(b.userId))
    .slice(0, SHOWN);
  const found = await people(
    next.map((entry) => entry.userId),
    SHOWN,
  );
  const upcoming: Upcoming[] = next.map((entry) => {
    const person = found.get(entry.userId);
    return {
      userId: entry.userId,
      month: entry.month,
      day: entry.day,
      days: entry.days,
      name: person?.name ?? entry.userId,
      avatar: person?.avatar ?? null,
    };
  });
  const { user } = loaded.access;

  return (
    <ModuleShell {...loaded.shell}>
      <BirthdaysForm
        upcoming={upcoming}
        total={entries.length}
        viewer={{ id: user.id, name: user.displayName }}
      />
    </ModuleShell>
  );
}
