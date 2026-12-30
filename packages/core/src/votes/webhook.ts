import { createPublicKey, type KeyObject, verify } from 'node:crypto';
import { z } from 'zod';
import type { Votes } from './votes.js';

const KEYS_FRESH = 60 * 60_000;
const KEYS_RETRY = 60_000;
const CLOCK_DRIFT = 5 * 60_000;

const keyList = z.object({
  keys: z.array(z.object({ id: z.string(), alg: z.string(), pem: z.string() })),
});

const event = z.object({ type: z.string(), test: z.boolean().default(false), data: z.unknown() });

const voted = z.object({
  bot: z.object({ id: z.string(), fluxer_bot_id: z.string(), slug: z.string() }).partial(),
  voter: z.object({ fluxer_id: z.string().regex(/^\d{1,21}$/) }),
});

export class WebhookKeys {
  #keys = new Map<string, KeyObject>();
  #loadedAt = 0;
  #triedAt = 0;
  #loading: Promise<void> | null = null;

  constructor(
    private readonly apiBase: string,
    private readonly now: () => number = Date.now,
  ) {}

  async list(wanted: string | null): Promise<KeyObject[]> {
    const stale = this.now() - this.#loadedAt > KEYS_FRESH;
    const unknown = wanted !== null && !this.#keys.has(wanted);
    if ((stale || unknown) && this.now() - this.#triedAt > KEYS_RETRY) {
      this.#loading ??= this.#load().finally(() => {
        this.#loading = null;
      });
    }
    await this.#loading;
    return [...this.#keys.values()];
  }

  async #load(): Promise<void> {
    this.#triedAt = this.now();
    try {
      const response = await fetch(
        `${this.apiBase.replace(/\/+$/, '')}/api/v1/webhooks/public-key`,
        { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(5_000) },
      );
      if (!response.ok) return;
      const { keys } = keyList.parse(await response.json());
      const parsed = keys
        .filter((key) => key.alg === 'Ed25519')
        .map((key) => [key.id, createPublicKey(key.pem)] as const);
      if (parsed.length === 0) return;
      this.#keys = new Map(parsed);
      this.#loadedAt = this.now();
    } catch {}
  }
}

export interface WebhookRequest {
  header: (name: string) => string | null;
  body: string;
}

export class VoteWebhook {
  constructor(
    private readonly votes: Votes,
    private readonly keys: WebhookKeys,
    private readonly botId: string,
    private readonly now: () => number = Date.now,
  ) {}

  async handle(request: WebhookRequest): Promise<number> {
    const id = request.header('webhook-id');
    const timestamp = request.header('webhook-timestamp') ?? '';
    const signatures = (request.header('webhook-signature') ?? '')
      .split(' ')
      .filter((entry) => entry.startsWith('v1a,'))
      .slice(0, 5)
      .map((entry) => Buffer.from(entry.slice(4), 'base64'))
      .filter((signature) => signature.length === 64);
    if (!id || !/^\d{1,12}$/.test(timestamp) || signatures.length === 0) return 401;
    if (Math.abs(this.now() - Number(timestamp) * 1000) > CLOCK_DRIFT) return 401;

    const keys = await this.keys.list(request.header('fluxerlist-key-id'));
    if (keys.length === 0) return 503;
    const signed = Buffer.from(`${id}.${timestamp}.${request.body}`);
    const genuine = signatures.some((signature) =>
      keys.some((key) => verify(null, signed, key, signature)),
    );
    if (!genuine) return 401;

    let json: unknown;
    try {
      json = JSON.parse(request.body);
    } catch {
      return 400;
    }
    const parsed = event.safeParse(json);
    if (!parsed.success) return 400;
    if (parsed.data.type !== 'bot.voted' || parsed.data.test) return 204;
    const vote = voted.safeParse(parsed.data.data);
    if (!vote.success) return 400;
    const { bot, voter } = vote.data;
    if ([bot.fluxer_bot_id, bot.id, bot.slug].includes(this.botId)) {
      await this.votes.add([voter.fluxer_id]);
    }
    return 204;
  }
}
