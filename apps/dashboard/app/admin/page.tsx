import { BLUE, Chart, ORANGE, Ranking, RED } from '@/components/chart';
import { Avatar, Empty, Grid, Panel, Row } from '@/components/ui';
import { getT } from '@/lib/i18n/server';
import { defaultModules, reader } from '@/lib/metrics';
import { bucketSize, dayStart, fill, lookup, rangeOf, steps, trend } from '@/lib/metrics-range';
import { requireOperator } from '@/lib/operator';
import { age, DAY } from '@/lib/time';
import { commandName, countTrend, megabytes, percentTrend } from './format';
import { Ago, PageHead, Tiles } from './parts';

const RECENT = 5;
const TOP = 7;

export default async function AdminPage({
  searchParams,
}: {
  searchParams: Promise<{ range?: string }>;
}) {
  await requireOperator('/admin');
  const now = new Date();
  const range = rangeOf((await searchParams).range, '30', now.getTime());
  const store = reader();
  const today = { from: new Date(range.span.to.getTime() - DAY), to: range.span.to };
  const [t, growth, commands, errors, totals, earlier, day, top, servers, problems, latest, runs] =
    await Promise.all([
      getT(),
      store.growth(range.span),
      store.commandSeries(range.span, 'day'),
      store.counterSeries(range.span, 'day', ['problem.error']),
      store.totals(range.span),
      store.totals(range.before),
      store.totals(today),
      store.commands(range.span, range.before, TOP),
      store.servers(range.span, defaultModules),
      store.problems({ open: true, level: 'error', limit: 5 }),
      store.latest(),
      store.runs(1),
    ]);

  const times = steps(range.span, bucketSize('day'));
  const days = growth.map((row) => ({ ...row, at: dayStart(row.day) }));
  const first = days[0];
  const last = days.at(-1);
  const members = days.filter((row) => row.members !== null);
  const bot = latest.find((sample) => sample.source === 'bot');
  const run = runs[0];
  const live = bot && now.getTime() - Date.parse(bot.at) < 3 * 60_000 ? bot : null;

  const moves = servers
    .flatMap((server) => [
      server.joinedAt ? { server, at: server.joinedAt, joined: true } : null,
      server.leftAt ? { server, at: server.leftAt, joined: false } : null,
    ])
    .filter((move) => move !== null)
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, RECENT);

  return (
    <>
      <PageHead title={t('Overview')} range={range.key} />
      <Tiles
        tiles={[
          {
            label: t('Servers'),
            value: t.count(last?.guilds ?? 0),
            trend: countTrend(t, (last?.guilds ?? 0) - (first?.guilds ?? 0)),
          },
          {
            label: t('Members'),
            value: t.count(last?.members ?? 0),
            trend: countTrend(t, (last?.members ?? 0) - (members[0]?.members ?? 0)),
          },
          {
            label: t('Commands'),
            value: t.count(totals.commands),
            trend: percentTrend(trend(totals.commands, earlier.commands)),
            note: t('{count} today', { count: day.commands }),
          },
          {
            label: t('Errors'),
            value: t.count(totals.errors),
            trend: percentTrend(trend(totals.errors, earlier.errors), false),
            note: t('{count} today', { count: day.errors }),
          },
          {
            label: t('Memory'),
            value: live ? megabytes(t, live.memory) : t('Offline'),
            note: live?.memoryLimit
              ? t('of {limit}', { limit: megabytes(t, live.memoryLimit) })
              : null,
            meter: live?.memoryLimit ? live.memory / live.memoryLimit : null,
          },
          {
            label: 'CPU',
            value: live ? `${t.count(live.cpu)} %` : t('Offline'),
            note:
              live && run
                ? t('Up {time}', { time: age(t, now.getTime() - Date.parse(run.startedAt)) })
                : null,
          },
        ]}
      />
      <Grid>
        <Panel title={t('Servers')} span={8}>
          <Chart
            label={t('Servers')}
            times={times}
            series={[
              {
                name: t('Servers'),
                color: ORANGE,
                values: lookup(times, days, (row) => row.guilds),
              },
            ]}
          />
        </Panel>
        <Panel title={t('Joined and left')} span={4}>
          {moves.length === 0 ? <Empty>{t('No servers yet.')}</Empty> : null}
          {moves.map(({ server, at, joined }) => (
            <Row
              key={`${server.id}-${at}`}
              leading={<Avatar src={server.iconUrl} name={server.name} size={28} />}
              title={
                <a className="mx-pick" href={`/admin/servers/${server.id}`}>
                  {server.name}
                </a>
              }
              sub={t('{n, plural, one {# member} other {# members}}', { n: server.members ?? 0 })}
            >
              <span className="mx-sub" style={{ textAlign: 'right' }}>
                <span className={joined ? 'mx-up' : 'mx-down'}>
                  {joined ? t('Joined') : t('Left')}
                </span>
                <br />
                <Ago at={at} now={now.toISOString()} />
              </span>
            </Row>
          ))}
        </Panel>
        <Panel title={t('Commands per day')} span={8}>
          <Chart
            kind="bars"
            label={t('Commands per day')}
            times={times}
            series={[{ name: t('Commands'), color: BLUE, values: fill(times, commands) }]}
          />
        </Panel>
        <Panel title={t('Most used')} span={4}>
          {top.length === 0 ? (
            <Empty>{t('No commands yet.')}</Empty>
          ) : (
            <Ranking
              items={top.map((row) => ({
                key: row.command,
                name: commandName(t, row.command),
                value: row.uses,
              }))}
            />
          )}
        </Panel>
        <Panel title={t('Errors per day')} span={8}>
          <Chart
            kind="bars"
            label={t('Errors per day')}
            times={times}
            series={[
              {
                name: t('Errors'),
                color: RED,
                values: fill(times, errors['problem.error'] ?? []),
              },
            ]}
          />
        </Panel>
        <Panel title={t('Latest errors')} span={4}>
          {problems.length === 0 ? <Empty mood="happy">{t('No open errors.')}</Empty> : null}
          {problems.map((problem) => (
            <Row
              key={problem.id}
              title={
                <a className="mx-pick" href={`/admin/errors?open=${problem.id}`}>
                  {problem.detail ?? problem.title}
                </a>
              }
              sub={<Ago at={problem.lastAt} now={now.toISOString()} />}
            >
              <span className="mx-chip mx-num">{t.count(problem.count)}</span>
            </Row>
          ))}
        </Panel>
      </Grid>
    </>
  );
}
