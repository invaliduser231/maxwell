import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { migrate } from '../src/db/migrate.js';
import { coreMigrations } from '../src/db/migrations.js';
import { connect, type Sql } from '../src/db/sql.js';
import { silentLogger } from '../src/log.js';
import { describeProblem, scrub } from '../src/metrics/problems.js';
import { MetricsRecorder } from '../src/metrics/recorder.js';
import { memoryLimit, ProcessSampler, workingSet } from '../src/metrics/sampler.js';
import { RetentionStore } from '../src/retention.js';
import { MetricsStore } from '../src/stores/metrics.js';
import { MetricsReader } from '../src/stores/metrics-read.js';

const noon = new Date('2026-05-10T12:20:00Z');
const span = { from: new Date('2026-05-04T00:00:00Z'), to: new Date('2026-05-11T00:00:00Z') };
const before = { from: new Date('2026-04-27T00:00:00Z'), to: span.from };

describe('problems', () => {
  it('removes ids and secrets', () => {
    expect(scrub('member 410000000000000009 of 12')).toBe('member <id> of 12');
    expect(scrub('postgres://bot:pw@db:5432/x')).toBe('postgres://<secret>@db:5432/x');
    expect(scrub('POST /webhooks/123/abc-DEF?wait=1')).toBe('POST /webhooks/123/<token>?wait=1');
  });

  it('groups the same failure and keeps different ones apart', () => {
    const make = (message: string, fields = {}) =>
      describeProblem('error', 'command failed', { err: new Error(message), ...fields });
    const [a, b, c] = ['after 120 ms', 'after 98 ms', 'no route'].map((text) => make(text));
    expect(a?.fingerprint).toBe(b?.fingerprint);
    expect(a?.fingerprint).not.toBe(c?.fingerprint);
    expect(make('x', { command: 'rank' }).fingerprint).not.toBe(make('x').fingerprint);
  });

  it('keeps the code and the server but no custom command id', () => {
    const problem = describeProblem('warn', 'failed', {
      guild: '9',
      code: 'E-1A2B',
      command: '42',
    });
    expect(problem).toMatchObject({ guildId: '9', code: 'E-1A2B', context: null, detail: null });
  });
});

describe('recorder', () => {
  it('adds up and hands everything out once', () => {
    const recorder = new MetricsRecorder('bot');
    const use = { command: 'rank', module: 'levels', guildId: '9' };
    recorder.command({ ...use, ms: 10, ok: true }, noon);
    recorder.command({ ...use, ms: 30, ok: false }, noon);
    recorder.command({ ...use, guildId: null, ms: 5, ok: true }, noon);
    recorder.message('9', noon);
    const batch = recorder.drain();
    expect(batch.commands).toMatchObject([{ uses: 3, failures: 1, ms: 45, slowest: 30 }]);
    expect(batch.guildCommands).toMatchObject([{ guildId: '9', uses: 2, failures: 1 }]);
    expect(batch.guildDays).toMatchObject([{ messages: 1, commands: 2 }]);
    expect(recorder.drain().commands).toEqual([]);
    recorder.command({ ...use, ms: 1, ok: true }, noon);
    recorder.restore(batch);
    expect(recorder.drain().commands).toMatchObject([{ uses: 4 }]);
  });
});

describe('sampler', () => {
  it('reads container memory without the file cache', async () => {
    expect(workingSet('1000\n', 'anon 5\ninactive_file 300\n')).toBe(700);
    expect(workingSet(null, null)).toBeNull();
    expect(memoryLimit('max\n')).toBeNull();
    const dir = await mkdtemp(join(tmpdir(), 'maxwell-cgroup-'));
    await writeFile(join(dir, 'memory.current'), '5000\n');
    await writeFile(join(dir, 'memory.stat'), 'inactive_file 1000\n');
    await writeFile(join(dir, 'memory.max'), '9000\n');
    const sampler = new ProcessSampler(dir);
    await new Promise((resolve) => setTimeout(resolve, 60));
    const sample = await sampler.take();
    sampler.stop();
    await rm(dir, { recursive: true });
    expect(sample).toMatchObject({ memory: 4000, memoryLimit: 9000 });
    expect(sample.cpu).toBeGreaterThanOrEqual(0);
    expect(sample.lag).toBeGreaterThanOrEqual(0);
  });
});

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)('metrics store', () => {
  let sql: Sql;
  let store: MetricsStore;
  let reader: MetricsReader;
  const schema = `metrics_${Date.now()}`;
  const guild = '900000000000000777';

  beforeAll(async () => {
    const admin = connect(url as string);
    await admin.unsafe(`create schema ${schema}`);
    await admin.end();
    const scoped = new URL(url as string);
    scoped.searchParams.set('search_path', schema);
    sql = connect(scoped.toString());
    await migrate(
      sql,
      silentLogger,
      [],
      coreMigrations.filter((migration) => migration.id < 12),
    );
    await sql`
      insert into guilds (id, joined_at, left_at) values
        (${guild}, now() - interval '3 days', null),
        (2, now() - interval '3 days', now() - interval '1 day')
    `;
    await migrate(sql, silentLogger);
    store = new MetricsStore(sql);
    reader = new MetricsReader(sql);
  });

  afterAll(async () => {
    await sql.unsafe(`drop schema ${schema} cascade`);
    await sql.end();
  });

  it('fills the growth history from known servers', async () => {
    const days = await reader.growth({
      from: new Date(Date.now() - 5 * 86_400_000),
      to: new Date(Date.now() + 86_400_000),
    });
    expect(days.map((day) => [day.guilds, day.joined, day.lost])).toEqual([
      [2, 2, 0],
      [2, 0, 0],
      [1, 0, 1],
      [1, 0, 0],
    ]);
  });

  it('counts commands per range', async () => {
    const recorder = new MetricsRecorder('bot');
    const use = { command: 'rank', module: 'levels', guildId: guild, ok: true };
    recorder.command({ ...use, ms: 20 }, noon);
    recorder.command({ ...use, ms: 40 }, noon);
    recorder.command({ ...use, ms: 90 }, new Date('2026-05-01T10:00:00Z'));
    recorder.skip('unknown', noon);
    await store.write(recorder.drain());
    recorder.command({ ...use, ms: 60, ok: false }, noon);
    await store.write(recorder.drain());

    expect(await reader.commands(span, before)).toEqual([
      {
        command: 'rank',
        module: 'levels',
        uses: 3,
        before: 1,
        failures: 1,
        average: 40,
        slowest: 60,
      },
    ]);
    expect(await reader.commandSeries(span, 'day')).toEqual([
      { at: '2026-05-10T00:00:00.000Z', value: 3 },
    ]);
    expect(await reader.counters(span, 'skip.')).toEqual(new Map([['unknown', 1]]));
    expect(await reader.serverCommands(guild, span)).toEqual([{ command: 'rank', uses: 3 }]);
  });

  it('knows the servers, their size and their modules', async () => {
    const other = { id: '3', name: 'Other', iconUrl: null, members: 5 };
    await store.guilds([{ id: guild, name: 'Magnets', iconUrl: null, members: 100 }, other], noon);
    await store.guilds(
      [{ id: guild, name: 'Magnets', iconUrl: null, members: 120 }],
      new Date('2026-05-10T12:30:00Z'),
    );
    await sql`insert into guild_modules (guild_id, module, enabled) values
      (${guild}, 'levels', true), (${guild}, 'logs', false)`;
    const servers = await reader.servers(span, ['logs', 'games']);
    expect(servers.find((server) => server.id === guild)).toMatchObject({
      name: 'Magnets',
      members: 120,
      active: true,
      commands: 3,
      modules: 2,
      lastUsed: '2026-05-10',
    });
    expect(servers.find((server) => server.id === '3')?.active).toBe(false);
    expect((await reader.growth(span)).at(-1)).toMatchObject({ guilds: 1, members: 120 });
  });

  it('groups problems, finds them by code and reopens them', async () => {
    const recorder = new MetricsRecorder('bot');
    const fail = (code: string) =>
      recorder.problem('error', 'command failed', { err: new Error('boom'), code, guild });
    fail('E-1A2B');
    fail('E-3C4D');
    await store.write(recorder.drain());
    const [problem] = await reader.problems({ query: 'e-3c4d' });
    expect(problem).toMatchObject({ count: 2, detail: 'Error: boom', resolvedAt: null });
    expect(await reader.problems({ query: 'E-9999' })).toEqual([]);
    expect((await reader.problems({ guildId: guild })).length).toBe(1);
    const hits = await reader.hits([problem?.id ?? '']);
    expect(hits.map((hit) => [hit.code, hit.guild])).toContainEqual(['E-1A2B', 'Magnets']);

    await store.resolve(problem?.id ?? '', true);
    expect(await reader.openProblems()).toBe(0);
    fail('E-5E6F');
    await store.write(recorder.drain());
    expect(await reader.openProblems()).toBe(1);
  });

  it('records samples and runs', async () => {
    const sample = { rss: 9, heap: 4, external: 1, memory: 7, memoryLimit: 20, cpu: 3, lag: 2 };
    const at = (minute: number) => new Date(noon.getTime() + minute * 60_000);
    await store.sample('bot', { ...sample, dbMs: 1, ping: 40 }, at(0));
    await store.sample('bot', { ...sample, memory: 12, dbMs: null, ping: null }, at(1));
    const points = await reader.samples('bot', span, 300);
    expect(points).toMatchObject([{ memory: 12, dbMs: 1, ping: 40 }]);

    const crashed = await store.startRun('abc');
    await store.beat(crashed, 500);
    const clean = await store.startRun('def');
    await store.stopRun(clean);
    const runs = await reader.runs();
    expect(runs.map((run) => [run.version, run.peak, run.stoppedAt !== null])).toEqual([
      ['def', 0, true],
      ['abc', 500, false],
    ]);
  });

  it('forgets a server that is gone but keeps the totals', async () => {
    await sql`update guilds set left_at = now() - interval '40 days' where id = ${guild}`;
    await new RetentionStore(sql).purgeLeftGuilds(new Date(Date.now() - 30 * 86_400_000));
    expect((await reader.servers(span, [])).some((server) => server.id === guild)).toBe(false);
    expect((await reader.hits((await reader.problems()).map((entry) => entry.id))).length).toBe(0);
    expect((await reader.totals(span)).commands).toBe(3);
  });

  it('prunes old rows', async () => {
    expect(await store.prune(noon.getTime() + 400 * 86_400_000)).toBeGreaterThan(0);
    expect((await reader.totals(span)).commands).toBe(0);
  });
});
