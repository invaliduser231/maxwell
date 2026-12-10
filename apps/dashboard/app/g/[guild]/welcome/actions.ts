'use server';

import { welcomeAssetKey } from '@maxwell/core/cards/design';
import { revalidatePath } from 'next/cache';
import type { Result } from '@/lib/actions';
import { db } from '@/lib/db';
import { editor } from '@/lib/guard';
import { sniffImage } from '@/lib/image-type';

const MAX_BYTES = 1_000_000;

type Kind = 'join' | 'leave';

function isKind(value: unknown): value is Kind {
  return value === 'join' || value === 'leave';
}

function isSlot(value: unknown): value is string {
  return typeof value === 'string' && /^[a-z0-9]{1,12}$/.test(value);
}

export async function uploadCardImage(
  guildId: string,
  kind: Kind,
  slot: string,
  form: FormData,
): Promise<Result<{ version: number }>> {
  if (!isKind(kind) || !isSlot(slot)) return { ok: false, error: 'Unknown card.' };
  const check = await editor(guildId, 'welcome');
  if ('error' in check) return { ok: false, error: check.error };
  const file = form.get('image');
  if (!(file instanceof Blob)) return { ok: false, error: 'Pick an image.' };
  if (file.size > MAX_BYTES) return { ok: false, error: 'Use an image under 1 MB.' };
  const bytes = new Uint8Array(await file.arrayBuffer());
  const type = sniffImage(bytes);
  if (!type) return { ok: false, error: 'Use a PNG, JPEG or WebP image.' };
  const { sql, audit } = db();
  const [row] = await sql.begin(async (tx) => {
    await tx`insert into guilds (id) values (${guildId}) on conflict (id) do nothing`;
    return tx<{ updatedAt: Date }[]>`
      insert into guild_assets (guild_id, key, content_type, data)
      values (${guildId}, ${welcomeAssetKey(kind, slot)}, ${type}, ${Buffer.from(bytes)})
      on conflict (guild_id, key) do update
        set data = excluded.data, content_type = excluded.content_type, updated_at = now()
      returning updated_at as "updatedAt"
    `;
  });
  await audit.record({
    guildId,
    actor: { id: check.access.user.id },
    module: 'welcome',
    action: `${kind}.image.upload`,
    summary: kind === 'join' ? 'Uploaded a welcome card image' : 'Uploaded a goodbye card image',
    after: { slot, bytes: bytes.byteLength, type },
    undo: null,
  });
  revalidatePath(`/g/${guildId}/welcome`);
  return { ok: true, data: { version: row?.updatedAt.getTime() ?? Date.now() } };
}

export async function removeCardImage(guildId: string, kind: Kind, slot: string): Promise<Result> {
  if (!isKind(kind) || !isSlot(slot)) return { ok: false, error: 'Unknown card.' };
  const check = await editor(guildId, 'welcome');
  if ('error' in check) return { ok: false, error: check.error };
  const { sql, audit } = db();
  const removed = await sql`
    delete from guild_assets
    where guild_id = ${guildId} and key = ${welcomeAssetKey(kind, slot)}
    returning 1
  `;
  if (removed.length > 0) {
    await audit.record({
      guildId,
      actor: { id: check.access.user.id },
      module: 'welcome',
      action: `${kind}.image.remove`,
      summary:
        kind === 'join' ? 'Removed the welcome card image' : 'Removed the goodbye card image',
      undo: null,
    });
  }
  revalidatePath(`/g/${guildId}/welcome`);
  return { ok: true };
}
