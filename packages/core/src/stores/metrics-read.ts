import type { Sql } from '../db/sql.js';
import type { ProblemLevel } from '../metrics/problems.js';
import type { MetricsSource } from '../metrics/recorder.js';

export interface Span {
  from: Date;
  to: Date;
}

export type Bucket = 'hour' | 'day';

export interface GrowthDay {
  day: string;
  guilds: number;
  members: number | null;
  joined: number;
  lost: number;
}

export interface Point {
  at: string;
  value: number;
}

export interface ServerRow {
  id: string;
  name: string;
  iconUrl: string | null;
  members: number | null;
  membersBefore: number | null;
  active: boolean;
  joinedAt: string | null;
  leftAt: string | null;
  messages: number;
  commands: number;
  modules: number;
  lastUsed: string | null;
}

export interface CommandStats {
  command: string;
  module: string;
  uses: number;
  before: number;
  failures: number;
  average: number;
  slowest: number;
}

export interface ProblemView {
  id: string;
  source: MetricsSource;
  level: ProblemLevel;
  title: string;
  detail: string | null;
  context: string | null;
  stack: string | null;
  count: number;
  firstAt: string;
  lastAt: string;
  resolvedAt: string | null;
}

export interface HitView {
  problemId: string;
  at: string;
  code: string | null;
  guildId: string | null;
  guild: string | null;
}

export interface SamplePoint {
  at: string;
  memory: number;
  heap: number;
  external: number;
  cpu: number;
  lag: number;
  dbMs: number | null;
  ping: number | null;
}

export interface LatestSample extends SamplePoint {
  source: MetricsSource;
  memoryLimit: number | null;
}

export interface RunView {
  id: string;
  version: string | null;
  startedAt: string;
  seenAt: string;
  stoppedAt: string | null;
  peak: number;
}

export interface TableSize {
  name: string;
  bytes: number;
  rows: number;
}

const iso = (value: Date | null) => value?.toISOString() ?? null;

export class MetricsReader {
  constructor(private readonly sql: Sql) {}

  async growth(span: Span): Promise<GrowthDay[]> {
    return this.sql<GrowthDay[]>`
      select day::text as day, guilds, members::float8 as members, joined, lost
      from metrics_days
      where day >= ${span.from}::timestamptz::date and day < ${span.to}::timestamptz::date
      order by day
    `;
  }

  async commandSeries(span: Span, bucket: Bucket): Promise<Point[]> {
    const rows = await this.sql<{ at: Date; value: number }[]>`
      select date_trunc(${bucket}, hour, 'UTC') as at, sum(uses)::int as value
      from metrics_commands where hour >= ${span.from} and hour < ${span.to}
      group by 1 order by 1
    `;
    return rows.map((row) => ({ at: row.at.toISOString(), value: row.value }));
  }

  async counterSeries(
    span: Span,
    bucket: Bucket,
    names: readonly string[],
  ): Promise<Record<string, Point[]>> {
    const rows = await this.sql<{ name: string; at: Date; value: number }[]>`
      select name, date_trunc(${bucket}, hour, 'UTC') as at, sum(value)::float8 as value
      from metrics_counters
      where hour >= ${span.from} and hour < ${span.to} and name = any(${[...names]}::text[])
      group by 1, 2 order by 2
    `;
    const out: Record<string, Point[]> = Object.fromEntries(names.map((name) => [name, []]));
    for (const row of rows) out[row.name]?.push({ at: row.at.toISOString(), value: row.value });
    return out;
  }

  async counters(span: Span, prefix: string): Promise<Map<string, number>> {
    const rows = await this.sql<{ name: string; value: number }[]>`
      select name, sum(value)::float8 as value from metrics_counters
      where hour >= ${span.from} and hour < ${span.to} and starts_with(name, ${prefix})
      group by 1 order by 2 desc
    `;
    return new Map(rows.map((row) => [row.name.slice(prefix.length), row.value]));
  }

  async totals(span: Span): Promise<{ commands: number; failures: number; errors: number }> {
    const [row] = await this.sql<{ commands: number; failures: number; errors: number }[]>`
      select
        (select coalesce(sum(uses), 0)::int from metrics_commands
          where hour >= ${span.from} and hour < ${span.to}) as commands,
        (select coalesce(sum(failures), 0)::int from metrics_commands
          where hour >= ${span.from} and hour < ${span.to}) as failures,
        (select coalesce(sum(value), 0)::int from metrics_counters
          where name = 'problem.error' and hour >= ${span.from} and hour < ${span.to}) as errors
    `;
    return row ?? { commands: 0, failures: 0, errors: 0 };
  }

  async commands(span: Span, before: Span, limit = 500): Promise<CommandStats[]> {
    return this.sql<CommandStats[]>`
      select command, max(module) as module,
        coalesce(sum(uses) filter (where hour >= ${span.from}), 0)::int as uses,
        coalesce(sum(uses) filter (where hour < ${before.to}), 0)::int as before,
        coalesce(sum(failures) filter (where hour >= ${span.from}), 0)::int as failures,
        coalesce(
          sum(ms) filter (where hour >= ${span.from})::float8
            / nullif(sum(uses) filter (where hour >= ${span.from}), 0), 0
        ) as average,
        coalesce(max(slowest) filter (where hour >= ${span.from}), 0)::int as slowest
      from metrics_commands
      where hour >= ${before.from} and hour < ${span.to}
      group by command
      having sum(uses) filter (where hour >= ${span.from}) > 0
      order by uses desc, command
      limit ${limit}
    `;
  }

  async servers(span: Span, defaults: readonly string[]): Promise<ServerRow[]> {
    const rows = await this.sql<
      (Omit<ServerRow, 'joinedAt' | 'leftAt'> & { joinedAt: Date | null; leftAt: Date | null })[]
    >`
      select m.guild_id::text as id, m.name, m.icon_url as "iconUrl", m.members, m.active,
        g.joined_at as "joinedAt", g.left_at as "leftAt",
        coalesce(d.messages, 0)::int as messages, coalesce(d.commands, 0)::int as commands,
        d.before as "membersBefore", d.last::text as "lastUsed",
        (select count(*)::int from unnest(${[...defaults]}::text[]) as key
          where not exists (
            select 1 from guild_modules x
            where x.guild_id = m.guild_id and x.module = key and x.enabled = false
          ))
        + (select count(*)::int from guild_modules x
          where x.guild_id = m.guild_id and x.enabled
            and x.module <> all(${[...defaults]}::text[])) as modules
      from metrics_guilds m
      left join guilds g on g.id = m.guild_id
      left join lateral (
        select sum(messages) as messages, sum(commands) as commands,
          (array_agg(members order by day) filter (where members is not null))[1] as before,
          max(day) filter (where commands > 0) as last
        from metrics_guild_days
        where guild_id = m.guild_id
          and day >= ${span.from}::timestamptz::date and day < ${span.to}::timestamptz::date
      ) d on true
      order by m.members desc nulls last, m.name
    `;
    return rows.map((row) => ({ ...row, joinedAt: iso(row.joinedAt), leftAt: iso(row.leftAt) }));
  }

  async serverDays(
    guildId: string,
    span: Span,
  ): Promise<{ day: string; members: number | null; messages: number; commands: number }[]> {
    return this.sql`
      select day::text as day, members, messages, commands from metrics_guild_days
      where guild_id = ${guildId}
        and day >= ${span.from}::timestamptz::date and day < ${span.to}::timestamptz::date
      order by day
    `;
  }

  async serverCommands(
    guildId: string,
    span: Span,
    limit = 12,
  ): Promise<{ command: string; uses: number }[]> {
    return this.sql`
      select command, sum(uses)::int as uses from metrics_guild_commands
      where guild_id = ${guildId}
        and day >= ${span.from}::timestamptz::date and day < ${span.to}::timestamptz::date
      group by 1 order by 2 desc, 1 limit ${limit}
    `;
  }

  async moduleOverrides(guildId: string | null = null): Promise<Map<string, [number, number]>> {
    const rows = await this.sql<{ module: string; on: number; off: number }[]>`
      select x.module, count(*) filter (where x.enabled)::int as on,
        count(*) filter (where x.enabled = false)::int as off
      from guild_modules x join metrics_guilds m on m.guild_id = x.guild_id
      where ${guildId ? this.sql`x.guild_id = ${guildId}` : this.sql`m.active`}
      group by 1
    `;
    return new Map(rows.map((row) => [row.module, [row.on, row.off]]));
  }

  async problems(
    options: {
      open?: boolean;
      level?: ProblemLevel;
      query?: string;
      guildId?: string;
      limit?: number;
    } = {},
  ): Promise<ProblemView[]> {
    const { open, level, query, guildId, limit = 100 } = options;
    const like = query ? `%${query.replace(/[\\%_]/g, '\\$&')}%` : null;
    const rows = await this.sql<
      (Omit<ProblemView, 'firstAt' | 'lastAt' | 'resolvedAt'> & {
        firstAt: Date;
        lastAt: Date;
        resolvedAt: Date | null;
      })[]
    >`
      select p.id, p.source, p.level, p.title, p.detail, p.context, p.stack, p.count,
        p.first_at as "firstAt", p.last_at as "lastAt", p.resolved_at as "resolvedAt"
      from metrics_problems p
      where true
        ${open === undefined ? this.sql`` : open ? this.sql`and p.resolved_at is null` : this.sql`and p.resolved_at is not null`}
        ${level ? this.sql`and p.level = ${level}` : this.sql``}
        ${guildId ? this.sql`and exists (select 1 from metrics_problem_hits h where h.problem_id = p.id and h.guild_id = ${guildId})` : this.sql``}
        ${
          query
            ? this
                .sql`and (p.title ilike ${like} or p.detail ilike ${like} or p.context ilike ${like}
                or exists (select 1 from metrics_problem_hits h
                  where h.problem_id = p.id and h.code = ${query.toUpperCase()}))`
            : this.sql``
        }
      order by p.last_at desc
      limit ${limit}
    `;
    return rows.map((row) => ({
      ...row,
      firstAt: row.firstAt.toISOString(),
      lastAt: row.lastAt.toISOString(),
      resolvedAt: iso(row.resolvedAt),
    }));
  }

  async openProblems(): Promise<number> {
    const [row] = await this.sql<{ count: number }[]>`
      select count(*)::int as count from metrics_problems
      where resolved_at is null and level = 'error'
    `;
    return row?.count ?? 0;
  }

  async hits(problemIds: readonly string[], each = 5): Promise<HitView[]> {
    if (problemIds.length === 0) return [];
    const rows = await this.sql<(Omit<HitView, 'at'> & { at: Date })[]>`
      select h.problem_id::text as "problemId", h.at, h.code, h.guild_id::text as "guildId",
        g.name as guild
      from unnest(${[...problemIds]}::bigint[]) as wanted (id)
      cross join lateral (
        select * from metrics_problem_hits where problem_id = wanted.id
        order by at desc limit ${each}
      ) h
      left join metrics_guilds g on g.guild_id = h.guild_id
      order by h.at desc
    `;
    return rows.map((row) => ({ ...row, at: row.at.toISOString() }));
  }

  async samples(source: MetricsSource, span: Span, seconds: number): Promise<SamplePoint[]> {
    const rows = await this.sql<(Omit<SamplePoint, 'at'> & { at: Date })[]>`
      select date_bin(make_interval(secs => ${seconds}), at, timestamptz '2020-01-01') as at,
        max(memory)::float8 as memory, max(heap)::float8 as heap,
        max(external)::float8 as external, avg(cpu)::float8 as cpu, max(lag)::float8 as lag,
        avg(db_ms)::float8 as "dbMs", avg(ping)::float8 as ping
      from metrics_samples
      where source = ${source} and at >= ${span.from} and at < ${span.to}
      group by 1 order by 1
    `;
    return rows.map((row) => ({ ...row, at: row.at.toISOString() }));
  }

  async latest(): Promise<LatestSample[]> {
    const rows = await this.sql<(Omit<LatestSample, 'at'> & { at: Date })[]>`
      select distinct on (source) source, at, memory::float8 as memory, heap::float8 as heap,
        external::float8 as external, memory_limit::float8 as "memoryLimit", cpu::float8 as cpu,
        lag::float8 as lag, db_ms::float8 as "dbMs", ping
      from metrics_samples where at > now() - interval '1 day'
      order by source, at desc
    `;
    return rows.map((row) => ({ ...row, at: row.at.toISOString() }));
  }

  async runs(limit = 20): Promise<RunView[]> {
    const rows = await this.sql<
      {
        id: string;
        version: string | null;
        startedAt: Date;
        seenAt: Date;
        stoppedAt: Date | null;
        peak: number;
      }[]
    >`
      select id, version, started_at as "startedAt", seen_at as "seenAt",
        stopped_at as "stoppedAt", peak::float8 as peak
      from metrics_runs order by started_at desc limit ${limit}
    `;
    return rows.map((row) => ({
      ...row,
      startedAt: row.startedAt.toISOString(),
      seenAt: row.seenAt.toISOString(),
      stoppedAt: iso(row.stoppedAt),
    }));
  }

  async database(limit = 8): Promise<{ bytes: number; tables: TableSize[] }> {
    const [[size], tables] = await Promise.all([
      this.sql<{ bytes: number }[]>`
        select pg_database_size(current_database())::float8 as bytes
      `,
      this.sql<TableSize[]>`
        select relname as name, pg_total_relation_size(relid)::float8 as bytes,
          n_live_tup::float8 as rows
        from pg_stat_user_tables order by 2 desc limit ${limit}
      `,
    ]);
    return { bytes: size?.bytes ?? 0, tables: [...tables] };
  }

  async jobs(): Promise<{ waiting: number; late: number; failing: number }> {
    const [row] = await this.sql<{ waiting: number; late: number; failing: number }[]>`
      select count(*)::int as waiting,
        count(*) filter (where run_at < now() - interval '2 minutes')::int as late,
        count(*) filter (where last_error is not null)::int as failing
      from jobs
    `;
    return row ?? { waiting: 0, late: 0, failing: 0 };
  }
}
