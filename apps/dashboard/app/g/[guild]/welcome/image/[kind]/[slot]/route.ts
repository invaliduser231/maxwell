import { welcomeAssetKey } from '@maxwell/core/cards/design';
import { db } from '@/lib/db';
import { viewer } from '@/lib/guard';

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ guild: string; kind: string; slot: string }> },
) {
  const { guild, kind, slot } = await params;
  if (kind !== 'join' && kind !== 'leave') return new Response(null, { status: 404 });
  if (!/^[a-z0-9]{1,12}$/.test(slot)) return new Response(null, { status: 404 });
  const check = await viewer(guild, 'welcome');
  if ('error' in check) return new Response(null, { status: 404 });
  const [row] = await db().sql<{ data: Uint8Array; contentType: string }[]>`
    select data, content_type as "contentType" from guild_assets
    where guild_id = ${guild} and key = ${welcomeAssetKey(kind, slot)}
  `;
  if (!row) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(row.data), {
    headers: {
      'content-type': row.contentType,
      'cache-control': 'private, max-age=300',
      'x-content-type-options': 'nosniff',
    },
  });
}
