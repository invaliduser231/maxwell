import 'server-only';
import { notFound } from 'next/navigation';
import { requireUser } from './access';
import { env } from './env';
import type { FluxerUser } from './fluxer';
import { getSession } from './session';

export function isOperator(userId: string): boolean {
  return env().OWNER_IDS.includes(userId);
}

export async function requireOperator(next: string): Promise<FluxerUser> {
  const user = await requireUser(next);
  if (!isOperator(user.id)) notFound();
  return user;
}

export async function operatorSession(): Promise<FluxerUser | null> {
  const session = await getSession();
  if (!session || !isOperator(session.user.id)) return null;
  return session.user;
}
