import type { SamplePoint } from '@maxwell/core/stores/metrics-read';
import { BLUE, Chart, ORANGE, Ranking, type Unit } from '@/components/chart';
import { Empty, Grid, Panel } from '@/components/ui';
import type { Key } from '@/lib/i18n';
import { getT, titled } from '@/lib/i18n/server';
import { reader } from '@/lib/metrics';
import { bucketSize, fill, lookup, rangeOf, sampleSeconds, steps } from '@/lib/metrics-range';
import { requireOperator } from '@/lib/operator';
import { age, bytes, duration } from '@/lib/time';
import { megabytes } from '../format';
import { Amount, At, PageHead, Tiles } from '../parts';

export const generateMetadata = titled('System');

const events: Record<string, Key> = {
  message: 'Messages',
  messageEdit: 'Edited messages',
  messageRemove: 'Deleted messages',
  reaction: 'Reactions',
  reactionRemove: 'Removed reactions',
  memberJoin: 'Joins',
  memberLeave: 'Leaves',
  memberUpdate: 'Member changes',
  voiceUpdate: 'Voice',
  auditLog: 'Audit log',
};

export default async function SystemPage({
  searchParams,
}: {
  searchParams: Promise<{ range?: string }>;
}) {
  await requireOperator('/admin/system');
  const now = new Date();
  const range = rangeOf((await searchParams).range, '1', now.getTime());
  const seconds = sampleSeconds(range.days);
  const bucket = range.days <= 7 ? 'hour' : 'day';
  const store = reader();
  const [t, bot, dashboard, latest, runs, database, jobs, traffic, kinds] = await Promise.all([
    getT(),
    store.samples('bot', range.span, seconds),
    store.samples('dashboard', range.span, seconds),
    store.latest(),
    store.runs(10),
    store.database(),
    store.jobs(),
    store.counterSeries(range.span, bucket, ['event.message']),
    store.counters(range.span, 'event.'),
  ]);
  const until = new Date(Math.min(range.span.to.getTime(), now.getTime()));
  const times = steps({ from: range.span.from, to: until }, seconds * 1000);
  const buckets = steps({ from: range.span.from, to: until }, bucketSize(bucket));
  const sample = latest.find((entry) => entry.source === 'bot');
  const live = sample && now.getTime() - Date.parse(sample.at) < 3 * 60_000 ? sample : null;
  const run = runs[0];
  const both = (pick: (row: SamplePoint) => number | null) => [
    { name: 'Bot', color: BLUE, values: lookup(times, bot, pick) },
    { name: 'Dashboard', color: ORANGE, values: lookup(times, dashboard, pick) },
  ];
  const charts: {
    title: Key;
    unit: Unit;
    pick: (row: SamplePoint) => number | null;
    limit?: number | null;
  }[] = [
    {
      title: 'Memory',
      unit: 'bytes',
      pick: (row) => row.memory,
      limit: sample?.memoryLimit,
    },
    { title: 'CPU', unit: 'percent', pick: (row) => row.cpu },
    { title: 'Event loop delay', unit: 'ms', pick: (row) => row.lag },
    { title: 'Database response', unit: 'ms', pick: (row) => row.dbMs },
  ];

  return (
    <>
      <PageHead title={t('System')} range={range.key} options={['1', '7', '30', '90']} />
      <Tiles
        tiles={[
          {
            label: t('Memory'),
            value: live ? megabytes(t, live.memory) : t('Offline'),
            note: live?.memoryLimit
              ? t('of {limit}', { limit: megabytes(t, live.memoryLimit) })
              : null,
            meter: live?.memoryLimit ? live.memory / live.memoryLimit : null,
          },
          { label: 'CPU', value: live ? `${t.count(live.cpu)} %` : t('Offline') },
          {
            label: t('Fluxer response'),
            value: live?.ping ? `${t.count(live.ping)} ms` : t('Offline'),
          },
          {
            label: t('Running for'),
            value: live && run ? age(t, now.getTime() - Date.parse(run.startedAt)) : t('Offline'),
            note: run?.version?.slice(0, 7),
          },
          { label: t('Database'), value: bytes(t, database.bytes) },
          {
            label: t('Waiting jobs'),
            value: t.count(jobs.waiting),
            note: jobs.late > 0 ? t('{count} late', { count: jobs.late }) : null,
          },
        ]}
      />
      <Grid>
        {charts.map((chart) => (
          <Panel key={chart.title} title={t(chart.title)} span={6}>
            <Chart
              label={t(chart.title)}
              times={times}
              unit={chart.unit}
              series={both(chart.pick)}
              limit={chart.limit ? { name: t('Limit'), value: chart.limit } : null}
            />
          </Panel>
        ))}
        <Panel title={bucket === 'hour' ? t('Messages per hour') : t('Messages per day')} span={8}>
          <Chart
            kind="bars"
            label={t('Messages')}
            times={buckets}
            series={[
              {
                name: t('Messages'),
                color: BLUE,
                values: fill(buckets, traffic['event.message'] ?? []),
              },
            ]}
          />
        </Panel>
        <Panel title={t('Events')} span={4}>
          {kinds.size === 0 ? (
            <Empty>{t('Nothing counted yet.')}</Empty>
          ) : (
            <Ranking
              items={[...kinds]
                .filter(([key]) => events[key])
                .slice(0, 7)
                .map(([key, value]) => ({ key, name: t(events[key] as Key), value }))}
            />
          )}
        </Panel>
        <Panel title={t('Restarts')} span={8}>
          {runs.length === 0 ? (
            <Empty>{t('Nothing counted yet.')}</Empty>
          ) : (
            <div className="mx-scroll">
              <table className="mx-table">
                <thead>
                  <tr>
                    <th scope="col">{t('Started')}</th>
                    <th scope="col">{t('Ran for')}</th>
                    <th scope="col" className="mx-num">
                      {t('Peak memory')}
                    </th>
                    <th scope="col">{t('Version')}</th>
                    <th scope="col">{t('End')}</th>
                  </tr>
                </thead>
                <tbody>
                  {runs.map((entry, index) => (
                    <tr key={entry.id}>
                      <td>
                        <At at={entry.startedAt} />
                      </td>
                      <td>
                        {duration(
                          t,
                          Date.parse(entry.stoppedAt ?? entry.seenAt) - Date.parse(entry.startedAt),
                        )}
                      </td>
                      <td className="mx-num">
                        <Amount value={entry.peak} unit="bytes" />
                      </td>
                      <td className="mx-mono">{entry.version?.slice(0, 7)}</td>
                      <td>
                        {entry.stoppedAt ? (
                          <span className="mx-muted">{t('Stopped')}</span>
                        ) : index === 0 ? (
                          <span className="mx-up">{t('Running')}</span>
                        ) : (
                          <span className="mx-down">{t('Crashed')}</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
        <Panel title={t('Largest tables')} span={4}>
          <div className="mx-scroll">
            <table className="mx-table">
              <tbody>
                {database.tables.map((table) => (
                  <tr key={table.name}>
                    <td className="mx-mono">{table.name}</td>
                    <td className="mx-num">{bytes(t, table.bytes)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      </Grid>
    </>
  );
}
