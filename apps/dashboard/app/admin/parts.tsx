'use client';

import { usePathname, useRouter } from 'next/navigation';
import { type ReactNode, useTransition } from 'react';
import { amount, type Unit, useZone } from '@/components/chart';
import { Seg } from '@/components/controls';
import { useT } from '@/components/i18n';
import type { Key } from '@/lib/i18n';
import type { RangeKey } from '@/lib/metrics-range';
import { ago, DAY, fullDate } from '@/lib/time';

const labels: Record<RangeKey, Key> = {
  '1': '24 hours',
  '7': '7 days',
  '30': '30 days',
  '90': '90 days',
};

export function PageHead({
  title,
  range,
  options = ['7', '30', '90'],
}: {
  title: ReactNode;
  range: RangeKey;
  options?: RangeKey[];
}) {
  const t = useT();
  const router = useRouter();
  const pathname = usePathname();
  const [pending, start] = useTransition();
  return (
    <div className="mx-between" style={{ gap: 12, flexWrap: 'wrap' }}>
      <h1 className="mx-h1">{title}</h1>
      <Seg
        label={t('Range')}
        value={range}
        options={options.map((value) => ({ value, label: t(labels[value]) }))}
        disabled={pending}
        view
        onChange={(next) => start(() => router.push(`${pathname}?range=${next}`))}
      />
    </div>
  );
}

export interface Tile {
  label: string;
  value: string;
  trend?: { text: string; good: boolean | null } | null;
  note?: string | null;
  meter?: number | null;
}

function meterColor(share: number): string {
  return share >= 0.9
    ? 'var(--mx-danger)'
    : share >= 0.75
      ? 'var(--mx-warning)'
      : 'var(--mx-south)';
}

export function Tiles({ tiles }: { tiles: Tile[] }) {
  return (
    <div className="mx-panel mx-tiles">
      {tiles.map((tile) => (
        <div key={tile.label} className="mx-stat">
          <span className="mx-stat-label">{tile.label}</span>
          <span className="mx-stat-value">{tile.value}</span>
          {tile.trend || tile.note ? (
            <span className="mx-sub">
              {tile.trend ? (
                <span
                  className={
                    tile.trend.good === null ? undefined : tile.trend.good ? 'mx-up' : 'mx-down'
                  }
                >
                  {tile.trend.text}
                </span>
              ) : null}
              {tile.trend && tile.note ? ' ' : null}
              {tile.note}
            </span>
          ) : null}
          {tile.meter !== null && tile.meter !== undefined ? (
            <div className="mx-bar">
              <span
                style={{
                  width: `${Math.min(100, Math.max(1, tile.meter * 100))}%`,
                  background: meterColor(tile.meter),
                }}
              />
            </div>
          ) : null}
        </div>
      ))}
    </div>
  );
}

export function Ago({ at, now }: { at: string; now: string }) {
  const t = useT();
  const zone = useZone();
  return (
    <time dateTime={at} title={fullDate(t, at, zone)}>
      {ago(t, at, now)}
    </time>
  );
}

export function LastDay({ day, now }: { day: string; now: string }) {
  const t = useT();
  const days = Math.floor((Date.parse(now) - Date.parse(day)) / DAY);
  if (days <= 0) return <>{t('Today')}</>;
  if (days === 1) return <>{t('Yesterday')}</>;
  return <>{t('{n, plural, one {# day ago} other {# days ago}}', { n: days })}</>;
}

export function At({ at }: { at: string }) {
  const t = useT();
  const zone = useZone();
  return <time dateTime={at}>{fullDate(t, at, zone)}</time>;
}

export function Amount({ value, unit }: { value: number; unit: Unit }) {
  return <>{amount(useT(), value, unit)}</>;
}
