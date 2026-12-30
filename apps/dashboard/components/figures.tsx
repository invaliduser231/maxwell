'use client';

import type { ReactNode } from 'react';
import { useT } from './i18n';

export interface Figure {
  label: string;
  value: ReactNode;
  note?: ReactNode;
}

export function Figures({
  items,
  label,
  inset = false,
}: {
  items: readonly Figure[];
  label?: string;
  inset?: boolean;
}) {
  const t = useT();
  return (
    <dl className={inset ? 'mx-figures mx-figures-inset' : 'mx-figures'} aria-label={label}>
      {items.map((item) => (
        <div key={item.label} className="mx-figure">
          <dt>{item.label}</dt>
          <dd>
            {item.value === null ? (
              <span className="mx-figure-none">{t('No data yet')}</span>
            ) : (
              <span className="mx-figure-value">{item.value}</span>
            )}
            {item.note ? <span className="mx-figure-note">{item.note}</span> : null}
          </dd>
        </div>
      ))}
    </dl>
  );
}
