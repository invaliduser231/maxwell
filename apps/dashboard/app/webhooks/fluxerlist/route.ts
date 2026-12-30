import { VoteWebhook, WebhookKeys } from '@maxwell/core/votes/webhook';
import { db } from '@/lib/db';
import { env } from '@/lib/env';

export const dynamic = 'force-dynamic';

const MAX_BYTES = 32 * 1024;

let webhook: VoteWebhook | null = null;

function receiver(): VoteWebhook | null {
  const { FLUXERLIST_API_BASE, FLUXERLIST_API_KEY, FLUXERLIST_BOT_ID } = env();
  if (!FLUXERLIST_API_KEY || !FLUXERLIST_BOT_ID) return null;
  webhook ??= new VoteWebhook(db().votes, new WebhookKeys(FLUXERLIST_API_BASE), FLUXERLIST_BOT_ID);
  return webhook;
}

async function read(request: Request): Promise<string | null> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of request.body ?? []) {
    size += chunk.byteLength;
    if (size > MAX_BYTES) return null;
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

export async function POST(request: Request) {
  const target = receiver();
  if (!target) return new Response(null, { status: 404 });
  const body = await read(request);
  if (body === null) return new Response(null, { status: 413 });
  const status = await target.handle({ header: (name) => request.headers.get(name), body });
  return new Response(null, { status });
}
