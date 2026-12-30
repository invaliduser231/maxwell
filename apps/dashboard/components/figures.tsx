'use client';

import type { ReactNode } from 'react';
import { useT } from './i18n';

export interface Trend {
  text: string;
  up: boolean;
  good: boolean;
}

export interface Figure {
  label: string;
  value: ReactNode;
  note?: ReactNode;
  trend?: Trend | null;
  spark?: number[];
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
            {item.trend || item.note ? (
              <span className="mx-figure-note">
                {item.trend ? <TrendPill trend={item.trend} /> : null}
                {item.note}
              </span>
            ) : null}
          </dd>
          {item.spark ? <Spark values={item.spark} trend={item.trend ?? null} /> : null}
        </div>
      ))}
    </dl>
  );
}

function TrendPill({ trend }: { trend: Trend }) {
  return (
    <span className={trend.good ? 'mx-trend mx-trend-good' : 'mx-trend mx-trend-bad'}>
      <svg width="12" height="12" viewBox="0 0 24 24" aria-hidden="true">
        <path
          d={trend.up ? 'M6 18L18 6M9 6h9v9' : 'M6 6l12 12M9 18h9V9'}
          fill="none"
          stroke="currentColor"
          strokeWidth="2.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      {trend.text}
    </span>
  );
}

function Spark({ values, trend }: { values: number[]; trend: Trend | null }) {
  const max = Math.max(...values);
  const min = Math.min(...values);
  if (values.length < 2 || max === min) return null;
  const color = trend ? (trend.good ? '#2EB67D' : '#EC5B78') : '#8F939B';
  const line = values
    .map((value, index) => {
      const x = (index / (values.length - 1)) * 72;
      const y = 31 - ((value - min) / (max - min)) * 28;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
  return (
    <svg className="mx-spark" viewBox="0 0 72 34" aria-hidden="true">
      <polygon points={`0,34 ${line} 72,34`} fill={color} fillOpacity="0.12" />
      <polyline
        points={line}
        fill="none"
        stroke={color}
        strokeWidth="1.8"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </svg>
  );
}
