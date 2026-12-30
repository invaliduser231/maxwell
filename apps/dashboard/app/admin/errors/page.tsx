import { Chart, RED, YELLOW } from '@/components/chart';
import { Grid, Panel } from '@/components/ui';
import { getT, titled } from '@/lib/i18n/server';
import { reader } from '@/lib/metrics';
import { bucketSize, fill, rangeOf, steps } from '@/lib/metrics-range';
import { requireOperator } from '@/lib/operator';
import { PageHead } from '../parts';
import { ProblemList } from './problem-list';

export const generateMetadata = titled('Errors');

export default async function ErrorsPage({
  searchParams,
}: {
  searchParams: Promise<{ range?: string; open?: string }>;
}) {
  await requireOperator('/admin/errors');
  const query = await searchParams;
  const range = rangeOf(query.range, '30');
  const store = reader();
  const [t, series, problems] = await Promise.all([
    getT(),
    store.counterSeries(range.span, 'day', ['problem.error', 'problem.warn']),
    store.problems({ limit: 300 }),
  ]);
  const hits = await store.hits(problems.map((problem) => problem.id));
  const times = steps(range.span, bucketSize('day'));

  return (
    <>
      <PageHead title={t('Errors')} range={range.key} />
      <Grid>
        <Panel title={t('Per day')} span={12}>
          <Chart
            kind="bars"
            label={t('Errors per day')}
            times={times}
            series={[
              {
                name: t('Errors'),
                color: RED,
                values: fill(times, series['problem.error'] ?? []),
              },
              {
                name: t('Warnings'),
                color: YELLOW,
                values: fill(times, series['problem.warn'] ?? []),
              },
            ]}
          />
        </Panel>
        <ProblemList
          problems={problems}
          hits={hits}
          initial={query.open ?? null}
          now={new Date().toISOString()}
        />
      </Grid>
    </>
  );
}
