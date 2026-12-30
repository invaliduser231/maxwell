'use client';

import type { ServerRow } from '@maxwell/core/stores/metrics-read';
import Link from 'next/link';
import { useState } from 'react';
import { SearchInput, Seg } from '@/components/controls';
import { useT } from '@/components/i18n';
import { Avatar, Empty, Panel } from '@/components/ui';
import type { Key } from '@/lib/i18n';
import { signed } from '../format';
import { Ago, LastDay } from '../parts';

type Column = 'name' | 'members' | 'commands' | 'messages' | 'modules' | 'joinedAt' | 'lastUsed';

const columns: { key: Column; label: Key }[] = [
  { key: 'name', label: 'Server' },
  { key: 'members', label: 'Members' },
  { key: 'commands', label: 'Commands' },
  { key: 'messages', label: 'Messages' },
  { key: 'modules', label: 'Modules' },
  { key: 'joinedAt', label: 'Joined' },
  { key: 'lastUsed', label: 'Last used' },
];
const numeric = new Set<Column>(['members', 'commands', 'messages', 'modules']);

function compare(a: ServerRow, b: ServerRow, key: Column): number {
  if (key === 'name') return a.name.localeCompare(b.name);
  const left = a[key] ?? '';
  const right = b[key] ?? '';
  return left === right ? a.name.localeCompare(b.name) : left < right ? 1 : -1;
}

export function ServerTable({ servers, now }: { servers: ServerRow[]; now: string }) {
  const t = useT();
  const [query, setQuery] = useState('');
  const [view, setView] = useState<'active' | 'left'>('active');
  const [sort, setSort] = useState<{ key: Column; flipped: boolean }>({
    key: 'members',
    flipped: false,
  });
  const needle = query.trim().toLowerCase();
  const rows = servers
    .filter((server) => server.active === (view === 'active'))
    .filter((server) => server.name.toLowerCase().includes(needle) || server.id === needle)
    .sort((a, b) => compare(a, b, sort.key) * (sort.flipped ? -1 : 1));

  return (
    <Panel
      title={t('All servers')}
      span={12}
      actions={
        <>
          <Seg
            label={t('Status')}
            value={view}
            options={[
              { value: 'active', label: t('Active') },
              { value: 'left', label: t('Left') },
            ]}
            view
            onChange={setView}
          />
          <SearchInput label={t('Search')} value={query} onChange={setQuery} />
        </>
      }
    >
      {rows.length === 0 ? (
        <Empty>{t('No servers found.')}</Empty>
      ) : (
        <div className="mx-scroll">
          <table className="mx-table">
            <thead>
              <tr>
                {columns.map((column) => (
                  <th
                    key={column.key}
                    scope="col"
                    className={numeric.has(column.key) ? 'mx-num' : undefined}
                    aria-sort={
                      sort.key !== column.key
                        ? undefined
                        : (column.key === 'name') === sort.flipped
                          ? 'descending'
                          : 'ascending'
                    }
                  >
                    <button
                      type="button"
                      onClick={() =>
                        setSort((value) => ({
                          key: column.key,
                          flipped: value.key === column.key && !value.flipped,
                        }))
                      }
                    >
                      {t(column.label)}
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((server) => {
                const change =
                  (server.members ?? 0) - (server.membersBefore ?? server.members ?? 0);
                return (
                  <tr key={server.id}>
                    <td>
                      <Link
                        className="mx-pick"
                        href={`/admin/servers/${server.id}`}
                        style={{ display: 'flex', alignItems: 'center', gap: 10 }}
                      >
                        <Avatar src={server.iconUrl} name={server.name} size={26} />
                        <span className="mx-ellipsis" style={{ maxWidth: 260, fontWeight: 500 }}>
                          {server.name}
                        </span>
                      </Link>
                    </td>
                    <td className="mx-num">
                      {change !== 0 ? (
                        <span className={change > 0 ? 'mx-up' : 'mx-down'}>
                          {`${signed(t, change)} `}
                        </span>
                      ) : null}
                      {t.count(server.members ?? 0)}
                    </td>
                    <td className="mx-num">{t.count(server.commands)}</td>
                    <td className="mx-num">{t.count(server.messages)}</td>
                    <td className="mx-num">{t.count(server.modules)}</td>
                    <td>{server.joinedAt ? <Ago at={server.joinedAt} now={now} /> : null}</td>
                    <td>
                      {server.lastUsed ? (
                        <LastDay day={server.lastUsed} now={now} />
                      ) : (
                        <span className="mx-muted">{t('Not used')}</span>
                      )}
                    </td>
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
