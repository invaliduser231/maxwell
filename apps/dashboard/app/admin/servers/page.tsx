import { Chart, ORANGE } from '@/components/chart';
import { Grid, Panel } from '@/components/ui';
import { getT, titled } from '@/lib/i18n/server';
import { defaultModules, reader } from '@/lib/metrics';
import { bucketSize, dayStart, lookup, rangeOf, steps } from '@/lib/metrics-range';
import { requireOperator } from '@/lib/operator';
import { countTrend } from '../format';
import { PageHead, Tiles } from '../parts';
import { ServerTable } from './server-table';

export const generateMetadata = titled('Servers');

export default async function ServersPage({
  searchParams,
}: {
  searchParams: Promise<{ range?: string }>;
}) {
  await requireOperator('/admin/servers');
  const now = new Date();
  const range = rangeOf((await searchParams).range, '30', now.getTime());
  const store = reader();
  const [t, growth, servers] = await Promise.all([
    getT(),
    store.growth(range.span),
    store.servers(range.span, defaultModules),
  ]);
  const times = steps(range.span, bucketSize('day'));
  const days = growth.map((row) => ({ ...row, at: dayStart(row.day) }));
  const last = days.at(-1);
  const members = days.filter((row) => row.members !== null);
  const active = servers.filter((server) => server.active);
  const using = active.filter((server) => server.commands > 0).length;
  const sum = (pick: 'joined' | 'lost') => days.reduce((total, row) => total + row[pick], 0);

  return (
    <>
      <PageHead title={t('Servers')} range={range.key} />
      <Tiles
        tiles={[
          {
            label: t('Servers'),
            value: t.count(last?.guilds ?? 0),
            trend: countTrend(t, (last?.guilds ?? 0) - (days[0]?.guilds ?? 0)),
          },
          {
            label: t('Members'),
            value: t.count(last?.members ?? 0),
            trend: countTrend(t, (last?.members ?? 0) - (members[0]?.members ?? 0)),
          },
          { label: t('Joined'), value: t.count(sum('joined')) },
          { label: t('Left'), value: t.count(sum('lost')) },
          {
            label: t('Use commands'),
            value: active.length > 0 ? `${t.count((using / active.length) * 100)} %` : '0 %',
            note: t('{part} of {whole}', { part: using, whole: active.length }),
          },
        ]}
      />
      <Grid>
        <Panel title={t('Servers')} span={6}>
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
        <ServerTable servers={servers} now={now.toISOString()} />
      </Grid>
    </>
  );
}
