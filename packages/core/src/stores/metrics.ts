import type { Sql } from '../db/sql.js';
import type { MetricsBatch, MetricsSource } from '../metrics/recorder.js';
import type { ProcessSample } from '../metrics/sampler.js';

export interface SampleInput extends ProcessSample {
  dbMs: number | null;
  ping: number | null;
}

export interface GuildSnapshot {
  id: string;
  name: string;
  iconUrl: string | null;
  members: number | null;
}

export const METRICS_RETENTION = {
  usageDays: 365,
  guildCommandDays: 90,
  sampleDays: 90,
  hitDays: 30,
  problemDays: 90,
} as const;

const CHUNK = 500;

function chunks<T>(rows: readonly T[]): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < rows.length; i += CHUNK) out.push(rows.slice(i, i + CHUNK));
  return out;
}

export class MetricsStore {
  constructor(private readonly sql: Sql) {}

  async write(batch: MetricsBatch): Promise<void> {
    if (Object.values(batch).every((rows) => rows.length === 0)) return;
    await this.sql.begin(async (tx) => {
      for (const rows of chunks(batch.commands)) {
        await tx`
          insert into metrics_commands ${tx(rows, 'hour', 'command', 'module', 'uses', 'failures', 'ms', 'slowest')}
          on conflict (hour, command) do update set
            module = excluded.module,
            uses = metrics_commands.uses + excluded.uses,
            failures = metrics_commands.failures + excluded.failures,
            ms = metrics_commands.ms + excluded.ms,
            slowest = greatest(metrics_commands.slowest, excluded.slowest)
        `;
      }
      for (const group of chunks(batch.guildCommands)) {
        const rows = group.map(({ guildId, ...row }) => ({ guild_id: guildId, ...row }));
        await tx`
          insert into metrics_guild_commands ${tx(rows, 'guild_id', 'day', 'command', 'uses', 'failures')}
          on conflict (guild_id, day, command) do update set
            uses = metrics_guild_commands.uses + excluded.uses,
            failures = metrics_guild_commands.failures + excluded.failures
        `;
      }
      for (const group of chunks(batch.guildDays)) {
        const rows = group.map(({ guildId, ...row }) => ({ guild_id: guildId, ...row }));
        await tx`
          insert into metrics_guild_days ${tx(rows, 'guild_id', 'day', 'messages', 'commands')}
          on conflict (guild_id, day) do update set
            messages = metrics_guild_days.messages + excluded.messages,
            commands = metrics_guild_days.commands + excluded.commands
        `;
      }
      for (const rows of chunks(batch.counters)) {
        await tx`
          insert into metrics_counters ${tx(rows, 'hour', 'name', 'value')}
          on conflict (hour, name) do update set value = metrics_counters.value + excluded.value
        `;
      }
      for (const row of batch.days) {
        await tx`
          insert into metrics_days (day, guilds, members, joined, lost)
          values (
            ${row.day},
            coalesce((select guilds from metrics_days order by day desc limit 1), 0),
            (select members from metrics_days order by day desc limit 1),
            ${row.joined},
            ${row.lost}
          )
          on conflict (day) do update set
            joined = metrics_days.joined + excluded.joined,
            lost = metrics_days.lost + excluded.lost
        `;
      }
      for (const problem of batch.problems) {
        const [saved] = await tx<{ id: string }[]>`
          insert into metrics_problems (
            fingerprint, source, level, title, detail, context, stack, count, first_at, last_at
          ) values (
            ${problem.fingerprint}, ${problem.source}, ${problem.level}, ${problem.title},
            ${problem.detail}, ${problem.context}, ${problem.stack}, ${problem.count},
            ${problem.firstAt}, ${problem.lastAt}
          )
          on conflict (fingerprint) do update set
            detail = excluded.detail,
            stack = excluded.stack,
            count = metrics_problems.count + excluded.count,
            last_at = greatest(metrics_problems.last_at, excluded.last_at),
            resolved_at = null
          returning id
        `;
        if (!saved) continue;
        const rows = problem.hits.map((hit) => ({
          problem_id: saved.id,
          at: hit.at,
          code: hit.code,
          guild_id: hit.guildId,
        }));
        await tx`insert into metrics_problem_hits ${tx(rows)}`;
      }
    });
  }

  async sample(source: MetricsSource, sample: SampleInput, at = new Date()): Promise<void> {
    await this.sql`
      insert into metrics_samples (
        source, at, rss, heap, external, memory, memory_limit, cpu, lag, db_ms, ping
      ) values (
        ${source}, ${at}, ${sample.rss}, ${sample.heap}, ${sample.external}, ${sample.memory},
        ${sample.memoryLimit}, ${sample.cpu}, ${sample.lag}, ${sample.dbMs}, ${sample.ping}
      )
      on conflict (source, at) do nothing
    `;
  }

  async latency(): Promise<number | null> {
    const started = performance.now();
    try {
      await this.sql`select 1`;
      return performance.now() - started;
    } catch {
      return null;
    }
  }

  async guilds(list: readonly GuildSnapshot[], at = new Date()): Promise<void> {
    const day = at.toISOString().slice(0, 10);
    const members = list.reduce((sum, guild) => sum + (guild.members ?? 0), 0);
    await this.sql.begin(async (tx) => {
      for (const group of chunks(list)) {
        const rows = group.map((guild) => ({
          guild_id: guild.id,
          name: guild.name,
          icon_url: guild.iconUrl,
          members: guild.members,
          active: true,
          updated_at: at,
        }));
        await tx`
          insert into metrics_guilds ${tx(rows)}
          on conflict (guild_id) do update set
            name = excluded.name,
            icon_url = excluded.icon_url,
            members = excluded.members,
            active = true,
            updated_at = excluded.updated_at
        `;
        const days = group.map((guild) => ({ guild_id: guild.id, day, members: guild.members }));
        await tx`
          insert into metrics_guild_days ${tx(days)}
          on conflict (guild_id, day) do update set members = excluded.members
        `;
      }
      await tx`update metrics_guilds set active = false where active and updated_at < ${at}`;
      await tx`
        insert into metrics_days (day, guilds, members) values (${day}, ${list.length}, ${members})
        on conflict (day) do update set guilds = excluded.guilds, members = excluded.members
      `;
    });
  }

  async startRun(version: string | null): Promise<string> {
    const [row] = await this.sql<{ id: string }[]>`
      insert into metrics_runs (version) values (${version}) returning id
    `;
    if (!row) throw new Error('could not start a run');
    return row.id;
  }

  async beat(runId: string, memory: number): Promise<void> {
    await this.sql`
      update metrics_runs set seen_at = now(), peak = greatest(peak, ${memory}) where id = ${runId}
    `;
  }

  async stopRun(runId: string): Promise<void> {
    await this.sql`
      update metrics_runs set seen_at = now(), stopped_at = now() where id = ${runId}
    `;
  }

  async resolve(problemId: string, resolved: boolean): Promise<boolean> {
    const rows = await this.sql`
      update metrics_problems set resolved_at = ${resolved ? new Date() : null}
      where id = ${problemId}
      returning id
    `;
    return rows.length > 0;
  }

  async prune(now = Date.now()): Promise<number> {
    const before = (days: number) => new Date(now - days * 86_400_000);
    const usage = before(METRICS_RETENTION.usageDays);
    const removed = await Promise.all([
      this.sql`delete from metrics_commands where hour < ${usage}`,
      this.sql`delete from metrics_counters where hour < ${usage}`,
      this.sql`delete from metrics_guild_days where day < ${usage}`,
      this.sql`delete from metrics_runs where seen_at < ${usage}`,
      this.sql`
        delete from metrics_guild_commands
        where day < ${before(METRICS_RETENTION.guildCommandDays)}
      `,
      this.sql`delete from metrics_samples where at < ${before(METRICS_RETENTION.sampleDays)}`,
      this.sql`delete from metrics_problem_hits where at < ${before(METRICS_RETENTION.hitDays)}`,
      this
        .sql`delete from metrics_problems where last_at < ${before(METRICS_RETENTION.problemDays)}`,
    ]);
    return removed.reduce((sum, result) => sum + result.count, 0);
  }
}
