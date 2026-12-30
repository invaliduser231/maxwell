import { builtinCommands, skipReasons } from '@maxwell/core';
import { BLUE, Chart, Ranking } from '@/components/chart';
import { Chip, Empty, Grid, Panel } from '@/components/ui';
import { db } from '@/lib/db';
import type { Key } from '@/lib/i18n';
import { getT, titled } from '@/lib/i18n/server';
import { reader, toggleable } from '@/lib/metrics';
import { bucketSize, fill, rangeOf, steps, trend } from '@/lib/metrics-range';
import { requireOperator } from '@/lib/operator';
import { percentTrend } from '../format';
import { PageHead, Tiles } from '../parts';
import { CommandTable } from './command-table';

export const generateMetadata = titled('Commands');

const skipped: Record<(typeof skipReasons)[number], Key> = {
  unknown: 'Unknown command',
  usage: 'Wrong usage',
  denied: 'Missing rights',
  off: 'Module off',
  cooldown: 'Too fast',
  bot: 'Bot missing rights',
};

export default async function CommandsPage({
  searchParams,
}: {
  searchParams: Promise<{ range?: string }>;
}) {
  await requireOperator('/admin/commands');
  const range = rangeOf((await searchParams).range, '30');
  const store = reader();
  const [t, series, rows, totals, earlier, skips, growth, overrides, builtin] = await Promise.all([
    getT(),
    store.commandSeries(range.span, 'day'),
    store.commands(range.span, range.before),
    store.totals(range.span),
    store.totals(range.before),
    store.counters(range.span, 'skip.'),
    store.growth(range.span),
    store.moduleOverrides(),
    builtinCommands(db().sql),
  ]);
  const times = steps(range.span, bucketSize('day'));
  const guilds = growth.at(-1)?.guilds ?? 0;
  const time = rows.reduce((sum, row) => sum + row.average * row.uses, 0);
  const average = totals.commands > 0 ? time / totals.commands : 0;
  const seen = new Set(rows.map((row) => row.command.split(' ')[0]));
  const unused = builtin.filter((command) => !seen.has(command.name));
  const adoption = toggleable
    .map((definition) => {
      const [on, off] = overrides.get(definition.key) ?? [0, 0];
      return {
        key: definition.key,
        name: t(definition.name as Key),
        value: definition.defaultEnabled ? Math.max(0, guilds - off) : on,
      };
    })
    .sort((a, b) => b.value - a.value);
  const reasons = skipReasons
    .map((reason) => ({ key: reason, name: t(skipped[reason]), value: skips.get(reason) ?? 0 }))
    .filter((entry) => entry.value > 0)
    .sort((a, b) => b.value - a.value);

  return (
    <>
      <PageHead title={t('Commands')} range={range.key} />
      <Tiles
        tiles={[
          {
            label: t('Used'),
            value: t.count(totals.commands),
            trend: percentTrend(trend(totals.commands, earlier.commands)),
          },
          { label: t('Per day'), value: t.count(totals.commands / range.days) },
          {
            label: t('With errors'),
            value: t.count(totals.failures),
            trend: percentTrend(trend(totals.failures, earlier.failures), false),
          },
          { label: t('Average time'), value: `${t.count(average)} ms` },
        ]}
      />
      <Grid>
        <Panel title={t('Commands per day')} span={8}>
          <Chart
            kind="bars"
            label={t('Commands per day')}
            times={times}
            series={[{ name: t('Commands'), color: BLUE, values: fill(times, series) }]}
          />
        </Panel>
        <Panel title={t('Not run')} span={4}>
          {reasons.length === 0 ? (
            <Empty>{t('Nothing counted yet.')}</Empty>
          ) : (
            <Ranking items={reasons} />
          )}
        </Panel>
        <div className="mx-col mx-s8">
          <CommandTable rows={rows} />
        </div>
        <div className="mx-col mx-s4">
          <Panel title={t('Modules by servers')}>
            <Ranking items={adoption} />
          </Panel>
          {unused.length > 0 ? (
            <Panel title={t('Not used')}>
              <div className="mx-panel-body mx-chips" style={{ flexDirection: 'row' }}>
                {unused.map((command) => (
                  <Chip key={command.name}>{command.name}</Chip>
                ))}
              </div>
            </Panel>
          ) : null}
        </div>
      </Grid>
    </>
  );
}
