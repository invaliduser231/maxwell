'use server';

import { MetricsStore } from '@maxwell/core/stores/metrics';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import type { Result } from '@/lib/actions';
import { db } from '@/lib/db';
import { operatorSession } from '@/lib/operator';

const input = z.object({ id: z.string().regex(/^\d{1,19}$/), resolved: z.boolean() });

export async function resolveProblem(raw: z.input<typeof input>): Promise<Result> {
  if (!(await operatorSession())) return { ok: false, error: 'Sign in again.' };
  const { id, resolved } = input.parse(raw);
  await new MetricsStore(db().sql).resolve(id, resolved);
  revalidatePath('/admin', 'layout');
  return { ok: true };
}
