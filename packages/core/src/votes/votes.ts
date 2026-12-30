import type { Sql } from '../db/sql.js';
import { notifyLive } from '../live/live.js';
import type { Logger } from '../log.js';

export interface FluxerListOptions {
  apiBase: string;
  apiKey: string;
  botId: string;
  timeoutMs?: number;
}

export const VOTED = 'voted';

const VOTER_ID = /"fluxerId"\s*:\s*"?(\d+)"?/g;

export function extractVoterIds(body: string): string[] {
  return [...body.matchAll(VOTER_ID)].map((match) => match[1] ?? '').filter(Boolean);
}

export class FluxerList {
  constructor(private readonly options: FluxerListOptions) {}

  private async request(path: string, body?: unknown): Promise<Response> {
    const base = this.options.apiBase.replace(/\/+$/, '');
    const response = await fetch(
      `${base}/api/v1/bots/${encodeURIComponent(this.options.botId)}${path}`,
      {
        method: body === undefined ? 'GET' : 'POST',
        headers: {
          authorization: `Bearer ${this.options.apiKey}`,
          accept: 'application/json',
          ...(body === undefined ? {} : { 'content-type': 'application/json' }),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(this.options.timeoutMs ?? 10_000),
      },
    );
    if (!response.ok) throw new Error(`fluxerlist ${path}: ${response.status}`);
    return response;
  }

  async voters(page: number, limit = 100): Promise<string[]> {
    const response = await this.request(`/voters?page=${page}&limit=${limit}`);
    return extractVoterIds(await response.text());
  }

  async hasVoted(userId: string): Promise<boolean> {
    const response = await this.request(`/check?fluxerId=${encodeURIComponent(userId)}`);
    const body = (await response.json().catch(() => null)) as { voted?: unknown } | null;
    return body?.voted === true;
  }

  async postServerCount(serverCount: number): Promise<void> {
    await this.request('/stats', { serverCount });
  }
}

const DAY = 24 * 60 * 60_000;
const CHECK_GAP = 10_000;
const CHECK_WINDOW = 10 * 60_000;
const CHECKS_PER_USER = 4;
const CHECKS_PER_DAY = 30;

export class CheckBudget {
  readonly #users = new Map<string, number[]>();
  #all: number[] = [];

  take(userId: string, now = Date.now()): boolean {
    this.#all = this.#all.filter((at) => at > now - DAY);
    if (this.#all.length >= CHECKS_PER_DAY) return false;
    const recent = (this.#users.get(userId) ?? []).filter((at) => at > now - CHECK_WINDOW);
    if (recent.length >= CHECKS_PER_USER) return false;
    if (recent.some((at) => at > now - CHECK_GAP)) return false;
    if (this.#users.size > 1_000) this.#users.clear();
    this.#users.set(userId, [...recent, now]);
    this.#all.push(now);
    return true;
  }
}

export class Votes {
  readonly #budget = new CheckBudget();

  constructor(
    private readonly sql: Sql,
    private readonly api: FluxerList | null,
    private readonly log: Logger,
  ) {}

  get enabled(): boolean {
    return this.api !== null;
  }

  async hasVoted(userId: string): Promise<boolean> {
    const [row] = await this.sql`select 1 from voters where user_id = ${userId}`;
    return row !== undefined;
  }

  async check(userId: string): Promise<boolean> {
    if (await this.hasVoted(userId)) return true;
    if (!this.api) return false;
    if (!this.#budget.take(userId)) return false;
    try {
      if (!(await this.api.hasVoted(userId))) return false;
    } catch (error) {
      this.log.warn({ err: error }, 'vote check failed');
      return false;
    }
    await this.add([userId]);
    return true;
  }

  async add(userIds: string[]): Promise<number> {
    if (userIds.length === 0) return 0;
    const rows = await this.sql<{ id: string }[]>`
      insert into voters (user_id) select unnest(${userIds}::bigint[])
      on conflict (user_id) do nothing
      returning user_id::text as id
    `;
    for (const row of rows) await notifyLive(this.sql, row.id, VOTED);
    return rows.length;
  }

  async sync(maxPages = 50): Promise<number> {
    if (!this.api) return 0;
    let added = 0;
    for (let page = 1; page <= maxPages; page++) {
      const ids = await this.api.voters(page);
      if (ids.length === 0) break;
      const fresh = await this.add(ids);
      added += fresh;
      if (fresh < ids.length) break;
    }
    return added;
  }
}
