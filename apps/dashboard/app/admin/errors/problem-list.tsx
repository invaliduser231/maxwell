'use client';

import type { HitView, ProblemView } from '@maxwell/core/stores/metrics-read';
import Link from 'next/link';
import { useState, useTransition } from 'react';
import { RED, YELLOW } from '@/components/chart';
import { SearchInput, Seg } from '@/components/controls';
import { useT } from '@/components/i18n';
import { Empty, Panel } from '@/components/ui';
import { Ago, At } from '../parts';
import { resolveProblem } from './actions';

type View = 'error' | 'warn' | 'done';

function matches(problem: ProblemView, hits: readonly HitView[], needle: string): boolean {
  if (!needle) return true;
  return [problem.title, problem.detail, problem.context, ...hits.map((hit) => hit.code)].some(
    (value) => value?.toLowerCase().includes(needle),
  );
}

export function ProblemList({
  problems,
  hits,
  initial,
  now,
}: {
  problems: ProblemView[];
  hits: HitView[];
  initial: string | null;
  now: string;
}) {
  const t = useT();
  const viewOf = (problem: ProblemView): View => (problem.resolvedAt ? 'done' : problem.level);
  const start = problems.find((problem) => problem.id === initial);
  const [view, setView] = useState<View>(start ? viewOf(start) : 'error');
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(initial);
  const [pending, run] = useTransition();
  const needle = query.trim().toLowerCase();
  const hitsOf = (id: string) => hits.filter((hit) => hit.problemId === id);
  const count = (wanted: View) => problems.filter((entry) => viewOf(entry) === wanted).length;
  const shown = problems.filter(
    (problem) => viewOf(problem) === view && matches(problem, hitsOf(problem.id), needle),
  );

  return (
    <Panel
      span={12}
      title={t('Causes')}
      actions={
        <>
          <Seg
            label={t('Status')}
            value={view}
            options={[
              { value: 'error', label: `${t('Errors')} ${t.count(count('error'))}` },
              { value: 'warn', label: `${t('Warnings')} ${t.count(count('warn'))}` },
              { value: 'done', label: `${t('Resolved')} ${t.count(count('done'))}` },
            ]}
            view
            onChange={setView}
          />
          <SearchInput label={t('Search')} value={query} onChange={setQuery} />
        </>
      }
    >
      {shown.length === 0 ? (
        <Empty mood={view === 'done' || needle ? undefined : 'happy'}>{t('Nothing here.')}</Empty>
      ) : null}
      {shown.map((problem) => {
        const expanded = open === problem.id;
        return (
          <div key={problem.id}>
            <button
              type="button"
              className="mx-row mx-row-button"
              aria-expanded={expanded}
              onClick={() => setOpen(expanded ? null : problem.id)}
            >
              <span
                className="mx-dot"
                style={{ background: problem.level === 'error' ? RED : YELLOW }}
              />
              <span className="mx-row-main">
                <span className="mx-row-title mx-ellipsis">{problem.detail ?? problem.title}</span>
                <span className="mx-sub mx-ellipsis">
                  {[problem.detail ? problem.title : null, problem.context]
                    .filter(Boolean)
                    .join(', ')}
                </span>
              </span>
              <span className="mx-sub">
                <Ago at={problem.lastAt} now={now} />
              </span>
              <span className="mx-chip mx-num">{t.count(problem.count)}</span>
            </button>
            {expanded ? (
              <div className="mx-problem-body">
                {problem.stack ? <pre>{problem.stack}</pre> : null}
                <div className="mx-scroll">
                  <table className="mx-table">
                    <thead>
                      <tr>
                        <th scope="col">{t('Happened')}</th>
                        <th scope="col">{t('Server')}</th>
                        <th scope="col">{t('Code')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {hitsOf(problem.id).map((hit) => (
                        <tr key={`${hit.at}-${hit.code}-${hit.guildId}`}>
                          <td>
                            <At at={hit.at} />
                          </td>
                          <td>
                            {hit.guildId ? (
                              <Link href={`/admin/servers/${hit.guildId}`}>
                                {hit.guild ?? hit.guildId}
                              </Link>
                            ) : (
                              <span className="mx-muted">{t('None')}</span>
                            )}
                          </td>
                          <td className="mx-mono">{hit.code}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="mx-between">
                  <span className="mx-sub">
                    {t('First seen')} <At at={problem.firstAt} />
                  </span>
                  <button
                    type="button"
                    className="mx-btn"
                    disabled={pending}
                    onClick={() =>
                      run(async () => {
                        await resolveProblem({ id: problem.id, resolved: !problem.resolvedAt });
                      })
                    }
                  >
                    {problem.resolvedAt ? t('Reopen') : t('Mark as resolved')}
                  </button>
                </div>
              </div>
            ) : null}
          </div>
        );
      })}
    </Panel>
  );
}
