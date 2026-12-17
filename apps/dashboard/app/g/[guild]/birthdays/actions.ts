'use server';

import { BirthdayStore } from '@maxwell/core/stores/birthdays';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import type { Result } from '@/lib/actions';
import { db } from '@/lib/db';
import { editor } from '@/lib/guard';

const snowflake = z.string().regex(/^\d{1,21}$/);

export async function removeBirthday(guildId: string, userId: string): Promise<Result> {
  if (!snowflake.safeParse(userId).success) return { ok: false, error: 'Unknown member.' };
  const check = await editor(guildId, 'birthdays');
  if ('error' in check) return { ok: false, error: check.error };
  const { sql, audit } = db();
  if (!(await new BirthdayStore(sql).remove(guildId, userId))) {
    return { ok: false, error: 'That birthday is already gone.' };
  }
  await audit.record({
    guildId,
    actor: { id: check.access.user.id },
    module: 'birthdays',
    action: 'remove',
    summary: 'Removed a birthday',
    before: { userId },
    undo: null,
  });
  revalidatePath(`/g/${guildId}/birthdays`);
  return { ok: true };
}
