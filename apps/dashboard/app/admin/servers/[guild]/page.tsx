import Link from 'next/link';
import { notFound } from 'next/navigation';
import { BLUE, Chart, ORANGE, Ranking } from '@/components/chart';
import { Avatar, Chip, Empty, Grid, Panel, Row } from '@/components/ui';
import type { Key } from '@/lib/i18n';
import { getT, titled } from '@/lib/i18n/server';
import { defaultModules, reader, toggleable } from '@/lib/metrics';
import { bucketSize, dayStart, lookup, rangeOf, steps } from '@/lib/metrics-range';
import { requireOperator } from '@/lib/operator';
import { POLE_COLOR } from '@/lib/pages';
import { commandName, countTrend } from '../../format';
import { Ago, At, PageHead, Tiles } from '../../parts';

export const generateMetadata = titled('Servers');

export default async function ServerPage({
  params,
  searchParams,
}: {
  params: Promise<{ guild: string }>;
  searchParams: Promise<{ range?: string }>;
}) {
  await requireOperator('/admin/servers');
  const { guild } = await params;
  if (!/^\d{1,20}$/.test(guild)) notFound();
  const now = new Date();
  const range = rangeOf((await searchParams).range, '30', now.getTime());
  const store = reader();
  const [t, servers, rows, commands, overrides, problems] = await Promise.all([
    getT(),
    store.servers(range.span, defaultModules),
    store.serverDays(guild, range.span),
    store.serverCommands(guild, range.span),
    store.moduleOverrides(guild),
    store.problems({ guildId: guild, limit: 6 }),
  ]);
  const server = servers.find((entry) => entry.id === guild);
  if (!server) notFound();

  const times = steps(range.span, bucketSize('day'));
  const days = rows.map((row) => ({ ...row, at: dayStart(row.day) }));
  const modules = toggleable.filter((definition) => {
    const [on, off] = overrides.get(definition.key) ?? [0, 0];
    return on > 0 || (definition.defaultEnabled && off === 0);
  });

  return (
    <>
      <Link href="/admin/servers" className="mx-sub">
        {t('All servers')}
      </Link>
      <PageHead
        range={range.key}
        title={
          <span style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <Avatar src={server.iconUrl} name={server.name} size={36} />
            {server.name}
          </span>
        }
      />
      <Tiles
        tiles={[
          {
            label: t('Members'),
            value: t.count(server.members ?? 0),
            trend: countTrend(t, (server.members ?? 0) - (server.membersBefore ?? 0)),
          },
          { label: t('Commands'), value: t.count(server.commands) },
          { label: t('Messages'), value: t.count(server.messages) },
          {
            label: t('Modules'),
            value: t.count(modules.length),
            note: t('of {limit}', { limit: t.count(toggleable.length) }),
          },
        ]}
      />
      <Grid>
        <Panel title={t('Members')} span={6}>
          <Chart
            label={t('Members')}
            times={times}
            series={[
              {
                name: t('Members'),
                color: ORANGE,
                values: lookup(times, days, (row) => row.members),
              },
            ]}
          />
        </Panel>
        <Panel title={t('Commands per day')} span={6}>
          <Chart
            kind="bars"
            label={t('Commands per day')}
            times={times}
            series={[
              {
                name: t('Commands'),
                color: BLUE,
                values: lookup(times, days, (row) => row.commands).map((value) => value ?? 0),
              },
            ]}
          />
        </Panel>
        <Panel title={t('Most used')} span={4}>
          {commands.length === 0 ? (
            <Empty>{t('No commands yet.')}</Empty>
          ) : (
            <Ranking
              items={commands.map((row) => ({
                key: row.command,
                name: commandName(t, row.command),
                value: row.uses,
              }))}
            />
          )}
        </Panel>
        <Panel title={t('Modules')} span={4}>
          <div className="mx-panel-body mx-chips" style={{ flexDirection: 'row' }}>
            {modules.map((definition) => (
              <Chip key={definition.key} color={POLE_COLOR[definition.pole]}>
                {t(definition.name as Key)}
              </Chip>
            ))}
          </div>
        </Panel>
        <Panel title={t('Details')} span={4}>
          <Row title={t('Server ID')}>
            <span className="mx-mono">{server.id}</span>
          </Row>
          {server.joinedAt ? (
            <Row title={t('Joined')}>
              <span className="mx-sub">
                <At at={server.joinedAt} />
              </span>
            </Row>
          ) : null}
          {server.leftAt ? (
            <Row title={t('Left')}>
              <span className="mx-sub">
                <At at={server.leftAt} />
              </span>
            </Row>
          ) : null}
        </Panel>
        {problems.length > 0 ? (
          <Panel title={t('Errors')} span={12}>
            {problems.map((problem) => (
              <Row
                key={problem.id}
                title={
                  <a className="mx-pick" href={`/admin/errors?open=${problem.id}`}>
                    {problem.detail ?? problem.title}
                  </a>
                }
                sub={problem.title}
              >
                <span className="mx-sub">
                  <Ago at={problem.lastAt} now={now.toISOString()} />
                </span>
              </Row>
            ))}
          </Panel>
        ) : null}
      </Grid>
    </>
  );
}
