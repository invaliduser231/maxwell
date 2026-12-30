'use client';

import type { CommandStats } from '@maxwell/core/stores/metrics-read';
import { useState } from 'react';
import { SearchInput } from '@/components/controls';
import { useT } from '@/components/i18n';
import { Empty, Panel } from '@/components/ui';
import type { Key } from '@/lib/i18n';
import { trend } from '@/lib/metrics-range';
import { allPages } from '@/lib/pages';
import { commandName, percentTrend } from '../format';

type Column = 'uses' | 'failures' | 'average' | 'slowest';

const columns: { key: Column; label: Key }[] = [
  { key: 'uses', label: 'Used' },
  { key: 'failures', label: 'With errors' },
  { key: 'average', label: 'Average' },
  { key: 'slowest', label: 'Slowest' },
];

export function CommandTable({ rows }: { rows: CommandStats[] }) {
  const t = useT();
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<Column>('uses');
  const needle = query.trim().toLowerCase();
  const moduleName = (key: string) => {
    const page = allPages.find((entry) => entry.key === key);
    return page ? t(page.name) : key;
  };
  const shown = rows
    .filter(
      (row) =>
        commandName(t, row.command).toLowerCase().includes(needle) ||
        moduleName(row.module).toLowerCase().includes(needle),
    )
    .sort((a, b) => b[sort] - a[sort]);

  return (
    <Panel
      title={t('All commands')}
      actions={<SearchInput label={t('Search')} value={query} onChange={setQuery} />}
    >
      {shown.length === 0 ? (
        <Empty>{t('No commands yet.')}</Empty>
      ) : (
        <div className="mx-scroll">
          <table className="mx-table">
            <thead>
              <tr>
                <th scope="col">{t('Command')}</th>
                <th scope="col">{t('Module')}</th>
                {columns.map((column) => (
                  <th
                    key={column.key}
                    scope="col"
                    className="mx-num"
                    aria-sort={sort === column.key ? 'descending' : undefined}
                  >
                    <button type="button" onClick={() => setSort(column.key)}>
                      {t(column.label)}
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {shown.map((row) => {
                const change = percentTrend(trend(row.uses, row.before));
                return (
                  <tr key={row.command}>
                    <td style={{ fontWeight: 500 }}>{commandName(t, row.command)}</td>
                    <td className="mx-muted">{moduleName(row.module)}</td>
                    <td className="mx-num">
                      {change ? (
                        <span
                          className={
                            change.good === null ? 'mx-muted' : change.good ? 'mx-up' : 'mx-down'
                          }
                        >
                          {`${change.text} `}
                        </span>
                      ) : null}
                      {t.count(row.uses)}
                    </td>
                    <td className={`mx-num${row.failures > 0 ? ' mx-down' : ' mx-muted'}`}>
                      {t.count(row.failures)}
                    </td>
                    <td className="mx-num">{`${t.count(row.average)} ms`}</td>
                    <td className="mx-num">{`${t.count(row.slowest)} ms`}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}
