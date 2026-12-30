'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState, useTransition } from 'react';
import { checkVote } from '@/lib/actions';
import { lockedCount } from '@/lib/pages';
import { useGuild } from './guild';
import { useT } from './i18n';
import { Callout } from './ui';

function VoteButtons() {
  const { voteUrl } = useGuild();
  const t = useT();
  const router = useRouter();
  const [label, setLabel] = useState<string | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    if (!label) return;
    const timer = setTimeout(() => setLabel(null), 5_000);
    return () => clearTimeout(timer);
  }, [label]);

  const check = () =>
    start(async () => {
      const result = await checkVote();
      if (result.ok && result.data?.voted) {
        router.refresh();
        return;
      }
      setLabel(result.ok ? t('No vote found yet') : t.raw(result.error));
    });

  return (
    <div className="mx-inline">
      {voteUrl ? (
        <a className="mx-btn mx-btn-primary" href={voteUrl} target="_blank" rel="noreferrer">
          {t('Vote on fluxerlist')}
        </a>
      ) : null}
      <button type="button" className="mx-btn" disabled={pending} onClick={check}>
        {label ?? t('I voted, check again')}
      </button>
    </div>
  );
}

export function VoteBanner() {
  const t = useT();
  return (
    <Callout action={<VoteButtons />}>
      {t('One vote on fluxerlist unlocks {count} modules.', { count: lockedCount })}
    </Callout>
  );
}

export function VoteLock({ module }: { module: string }) {
  const t = useT();
  return (
    <div role="dialog" aria-labelledby="vote-title" className="mx-vote">
      <img src="/mascot/thinking.svg" alt="" width={64} height={64} />
      <h2 id="vote-title">{t('{module} opens with a vote', { module })}</h2>
      <p>
        {t('One vote on fluxerlist unlocks {module} and {count} more modules.', {
          module,
          count: lockedCount - 1,
        })}
      </p>
      <VoteButtons />
    </div>
  );
}
