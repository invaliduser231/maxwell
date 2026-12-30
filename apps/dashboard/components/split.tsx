'use client';

import type { ReactNode } from 'react';
import { useT } from './i18n';
import { Grid } from './ui';

export function Split({
  open,
  onBack,
  children,
}: {
  open: boolean;
  onBack: () => void;
  children: ReactNode;
}) {
  const t = useT();
  return (
    <div className="mx-split" data-detail={open ? 'open' : 'closed'}>
      <button type="button" className="mx-btn mx-btn-ghost mx-split-back" onClick={onBack}>
        <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true">
          <path
            d="M15 6l-6 6 6 6"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        {t('Back to the list')}
      </button>
      <Grid>{children}</Grid>
    </div>
  );
}
