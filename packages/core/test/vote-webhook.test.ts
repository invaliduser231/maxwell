import { generateKeyPairSync, type KeyObject, sign } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CheckBudget, FluxerList, type Votes } from '../src/votes/votes.js';
import { VoteWebhook, WebhookKeys } from '../src/votes/webhook.js';

const NOW = Date.parse('2026-12-30T19:00:00Z');
const BOT = '1428837012345678901';
const VOTER = '1390557788990011223';

const pair = () => generateKeyPairSync('ed25519');
const pem = (key: KeyObject) => key.export({ type: 'spki', format: 'pem' }).toString();

let published: { id: string; key: KeyObject }[] = [];
let online = true;
const fetched = vi.fn();

function vote(patch: Record<string, unknown> = {}, bot: Record<string, unknown> = {}) {
  return JSON.stringify({
    id: 'evt_1',
    type: 'bot.voted',
    created_at: '2026-12-30T19:00:00Z',
    test: false,
    data: {
      bot: { id: '7c1e2a90', fluxer_bot_id: BOT, slug: 'maxwell', name: 'Maxwell', ...bot },
      voter: { fluxer_id: VOTER, username: 'hunter' },
      votes_total: 40,
    },
    ...patch,
  });
}

function request(
  body: string,
  key: KeyObject,
  { at = NOW, keyId = 'a', headers = {} as Record<string, string | null> } = {},
) {
  const timestamp = String(Math.floor(at / 1000));
  const signature = sign(null, Buffer.from(`evt_1.${timestamp}.${body}`), key).toString('base64');
  const all: Record<string, string | null> = {
    'webhook-id': 'evt_1',
    'webhook-timestamp': timestamp,
    'webhook-signature': `v1a,${signature}`,
    'fluxerlist-key-id': keyId,
    ...headers,
  };
  return { body, header: (name: string) => all[name] ?? null };
}

describe('vote webhook', () => {
  const first = pair();
  const second = pair();
  let clock = NOW;
  const add = vi.fn(async (ids: string[]) => ids.length);
  const create = () =>
    new VoteWebhook(
      { add } as unknown as Votes,
      new WebhookKeys('https://list.test/', () => clock),
      BOT,
      () => clock,
    );

  beforeEach(() => {
    clock = NOW;
    online = true;
    published = [{ id: 'a', key: first.publicKey }];
    vi.stubGlobal('fetch', async (url: string) => {
      fetched(url);
      if (!online) throw new Error('offline');
      return Response.json({
        keys: published.map((entry) => ({ id: entry.id, alg: 'Ed25519', pem: pem(entry.key) })),
      });
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    add.mockClear();
    fetched.mockClear();
  });

  it('stores a signed vote and reuses the key', async () => {
    const webhook = create();
    expect(await webhook.handle(request(vote(), first.privateKey))).toBe(204);
    expect(await webhook.handle(request(vote(), first.privateKey))).toBe(204);
    expect(add).toHaveBeenCalledWith([VOTER]);
    expect(fetched).toHaveBeenCalledTimes(1);
    expect(fetched).toHaveBeenCalledWith('https://list.test/api/v1/webhooks/public-key');
  });

  it('turns away forged, changed, old and unsigned requests', async () => {
    const webhook = create();
    const real = request(vote(), first.privateKey);
    const old = request(vote(), first.privateKey, { at: NOW - 6 * 60_000 });
    expect(await webhook.handle(request(vote(), second.privateKey))).toBe(401);
    expect(await webhook.handle({ ...real, body: vote({ id: 'evt_2' }) })).toBe(401);
    expect(await webhook.handle(old)).toBe(401);
    const broken: Record<string, string | null>[] = [
      { 'webhook-signature': null },
      { 'webhook-signature': 'v1a,AAAA' },
      { 'webhook-id': null },
      { 'webhook-id': 'evt_9' },
      { 'webhook-timestamp': 'soon' },
    ];
    for (const headers of broken) {
      expect(await webhook.handle(request(vote(), first.privateKey, { headers }))).toBe(401);
    }
    expect(add).not.toHaveBeenCalled();
  });

  it('answers tests and other events without storing anything', async () => {
    const webhook = create();
    for (const body of [
      vote({ type: 'webhook.test', test: true, data: {} }),
      vote({ test: true }),
      vote({ type: 'bot.vote_removed' }),
      vote({}, { id: 'x', fluxer_bot_id: '5', slug: 'other' }),
    ]) {
      expect(await webhook.handle(request(body, first.privateKey))).toBe(204);
    }
    expect(await webhook.handle(request('nope', first.privateKey))).toBe(400);
    expect(await webhook.handle(request(vote({ data: {} }), first.privateKey))).toBe(400);
    expect(add).not.toHaveBeenCalled();
  });

  it('picks up a new key and survives an outage of the key list', async () => {
    const webhook = create();
    expect(await webhook.handle(request(vote(), first.privateKey))).toBe(204);
    published = [{ id: 'b', key: second.publicKey }];
    clock += 2 * 60_000;
    const next = { at: clock, keyId: 'b' };
    expect(await webhook.handle(request(vote(), second.privateKey, next))).toBe(204);
    online = false;
    clock += 2 * 60 * 60_000;
    expect(
      await webhook.handle(request(vote(), second.privateKey, { at: clock, keyId: 'b' })),
    ).toBe(204);
  });

  it('asks for a retry when no key could be loaded', async () => {
    online = false;
    const webhook = create();
    expect(await webhook.handle(request(vote(), first.privateKey))).toBe(503);
    expect(await webhook.handle(request(vote(), first.privateKey))).toBe(503);
    expect(fetched).toHaveBeenCalledTimes(1);
  });
});

describe('fluxerlist', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('sends the server count', async () => {
    const calls: [string, RequestInit][] = [];
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      calls.push([url, init]);
      return Response.json({ serverCount: 81 });
    });
    const list = new FluxerList({ apiBase: 'https://list.test', apiKey: 'k', botId: BOT });
    await list.postServerCount(81);
    expect(calls[0]?.[0]).toBe(`https://list.test/api/v1/bots/${BOT}/stats`);
    expect(calls[0]?.[1]).toMatchObject({ method: 'POST', body: '{"serverCount":81}' });
  });

  it('lets someone check again soon, but not endlessly', () => {
    const budget = new CheckBudget();
    expect(budget.take('1', NOW)).toBe(true);
    expect(budget.take('1', NOW + 5_000)).toBe(false);
    for (const minute of [1, 2, 3]) expect(budget.take('1', NOW + minute * 60_000)).toBe(true);
    expect(budget.take('1', NOW + 4 * 60_000)).toBe(false);
    expect(budget.take('1', NOW + 11 * 60_000)).toBe(true);
    for (let user = 2; user < 27; user++) budget.take(String(user), NOW + 11 * 60_000);
    expect(budget.take('99', NOW + 11 * 60_000)).toBe(false);
    expect(budget.take('99', NOW + 26 * 60 * 60_000)).toBe(true);
  });
});
