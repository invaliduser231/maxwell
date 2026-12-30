'use client';

import {
  type KeyboardEvent,
  type PointerEvent,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import type { Translator } from '@/lib/i18n';
import { useT } from './i18n';

export type Unit = 'count' | 'bytes' | 'percent' | 'ms';

export interface Series {
  name: string;
  color: string;
  values: (number | null)[];
}

export interface Limit {
  name: string;
  value: number;
}

export const BLUE = '#3A9EEA';
export const ORANGE = '#F26B3A';
export const RED = '#EC5B78';
export const YELLOW = '#F2C14E';

const DAY = 86_400_000;
const MB = 1024 * 1024;
const HEIGHT = 180;

const noop = () => () => {};

export function useZone(): string {
  return useSyncExternalStore(
    noop,
    () => Intl.DateTimeFormat().resolvedOptions().timeZone,
    () => 'UTC',
  );
}

function decimal(t: Translator, value: number, digits: number): string {
  return value.toLocaleString(t.locale, { maximumFractionDigits: digits });
}

export function amount(t: Translator, value: number, unit: Unit): string {
  if (unit === 'bytes') {
    return value >= 1024 * MB
      ? `${decimal(t, value / (1024 * MB), 1)} GB`
      : `${decimal(t, value / MB, 0)} MB`;
  }
  if (unit === 'percent') return `${decimal(t, value, value < 10 ? 1 : 0)} %`;
  if (unit === 'ms') return `${decimal(t, value, value < 10 ? 1 : 0)} ms`;
  return t.count(value);
}

function niceStep(range: number, unit: Unit): number {
  const rough = Math.max(range / 4, Number.EPSILON);
  if (unit === 'bytes') return 2 ** Math.ceil(Math.log2(Math.max(rough, MB)));
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 5, 10].map((factor) => factor * power).find((value) => value >= rough);
  return Math.max(step ?? rough, unit === 'count' ? 1 : 0);
}

function scale(
  top: number,
  bottom: number,
  unit: Unit,
): { min: number; max: number; ticks: number[] } {
  const floor = bottom > top * 0.6 ? bottom : 0;
  const step = niceStep(top - floor || top || 1, unit);
  const min = Math.floor(floor / step) * step;
  const max = Math.max(Math.ceil(top / step) * step, min + step);
  const ticks = Array.from(
    { length: Math.round((max - min) / step) + 1 },
    (_, i) => min + i * step,
  );
  return { min, max, ticks };
}

function labeller(t: Translator, times: readonly string[], zone: string) {
  const first = Date.parse(times[0] ?? '');
  const gap = Date.parse(times[1] ?? '') - first;
  const daily = gap >= DAY;
  const span = Date.parse(times.at(-1) ?? '') - first;
  const timeZone = daily ? 'UTC' : zone;
  const day = new Intl.DateTimeFormat(t.locale, { timeZone, day: 'numeric', month: 'short' });
  const clock = new Intl.DateTimeFormat(t.locale, {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  return {
    axis: (at: string) => (!daily && span <= DAY ? clock : day).format(new Date(at)),
    full: (at: string) =>
      daily
        ? day.format(new Date(at))
        : `${day.format(new Date(at))}, ${clock.format(new Date(at))}`,
  };
}

function segments(values: readonly (number | null)[]): number[][] {
  const out: number[][] = [];
  let current: number[] = [];
  values.forEach((value, index) => {
    if (value === null) {
      if (current.length > 0) out.push(current);
      current = [];
    } else current.push(index);
  });
  if (current.length > 0) out.push(current);
  return out;
}

export function Chart({
  label,
  kind = 'line',
  times,
  series,
  unit = 'count',
  limit,
  height = HEIGHT,
}: {
  label: string;
  kind?: 'line' | 'bars' | 'grouped';
  times: string[];
  series: Series[];
  unit?: Unit;
  limit?: Limit | null;
  height?: number;
}) {
  const t = useT();
  const zone = useZone();
  const plot = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState<number | null>(null);
  const bars = kind !== 'line';
  const stacked = kind === 'bars';
  const count = times.length;
  const all = series.flatMap((entry) => entry.values.filter((value) => value !== null));
  const totals = times.map((_, index) =>
    series.reduce((sum, entry) => sum + (entry.values[index] ?? 0), 0),
  );
  const top = Math.max(0, limit?.value ?? 0, ...(stacked ? totals : all));
  const bottom = bars || limit || all.length === 0 ? 0 : Math.min(...all);
  const { min, max, ticks } = scale(top, bottom, unit);
  const y = (value: number) => ((value - min) / (max - min)) * 100;
  const x = (index: number) =>
    bars ? ((index + 0.5) / count) * 100 : count > 1 ? (index / (count - 1)) * 100 : 50;
  const text = labeller(t, times, zone);
  const shown = active !== null && active < count ? active : null;
  const labels = [0, 1, 2, 3, 4]
    .map((step) => Math.round((step / 4) * (count - 1)))
    .filter((value, index, list) => list.indexOf(value) === index);

  const move = (event: PointerEvent) => {
    const box = plot.current?.getBoundingClientRect();
    if (!box || count === 0) return;
    const ratio = Math.min(Math.max((event.clientX - box.left) / box.width, 0), 1);
    setActive(
      bars ? Math.min(Math.floor(ratio * count), count - 1) : Math.round(ratio * (count - 1)),
    );
  };
  const key = (event: KeyboardEvent) => {
    const step = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0;
    if (step === 0) return;
    event.preventDefault();
    setActive((value) =>
      Math.min(Math.max((value ?? count - (step > 0 ? 2 : 0)) + step, 0), count - 1),
    );
  };

  return (
    <div className="mx-chart">
      {series.length > 1 ? (
        <div className="mx-chart-legend">
          {series.map((entry) => (
            <span key={entry.name}>
              <span className="mx-dot" style={{ background: entry.color }} />
              {entry.name}
            </span>
          ))}
        </div>
      ) : null}
      <div className="mx-chart-frame" style={{ minHeight: height }}>
        {ticks.map((tick) => (
          <div key={tick} className="mx-chart-tick" style={{ bottom: `${y(tick)}%` }}>
            <span>{amount(t, tick, unit)}</span>
          </div>
        ))}
        <div
          ref={plot}
          className="mx-chart-plot"
          role="application"
          aria-label={label}
          // biome-ignore lint/a11y/noNoninteractiveTabindex: arrow keys move the readout
          tabIndex={0}
          onPointerMove={move}
          onPointerDown={move}
          onPointerLeave={() => setActive(null)}
          onBlur={() => setActive(null)}
          onKeyDown={key}
        >
          {limit ? (
            <div className="mx-chart-limit" style={{ bottom: `${y(limit.value)}%` }}>
              <span>{`${limit.name} ${amount(t, limit.value, unit)}`}</span>
            </div>
          ) : null}
          {bars ? (
            times.map((at, index) => (
              <div
                key={at}
                className={stacked ? 'mx-chart-band' : 'mx-chart-band mx-chart-side'}
                data-active={shown === index || undefined}
                style={{ left: `${(index / count) * 100}%`, width: `${100 / count}%` }}
              >
                {series.map((entry) => {
                  const value = entry.values[index] ?? 0;
                  return value > 0 || !stacked ? (
                    <span
                      key={entry.name}
                      style={{
                        height: `${y(value)}%`,
                        background: entry.color,
                        visibility: value > 0 ? undefined : 'hidden',
                      }}
                    />
                  ) : null;
                })}
              </div>
            ))
          ) : (
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
              {series.map((entry) =>
                segments(entry.values).map((part) => {
                  const line = part
                    .map((index) => `${x(index)},${100 - y(entry.values[index] ?? 0)}`)
                    .join(' ');
                  const start = part[0] ?? 0;
                  const end = part.at(-1) ?? 0;
                  return (
                    <g key={`${entry.name}-${start}`}>
                      {series.length === 1 && min === 0 ? (
                        <polygon
                          points={`${x(start)},100 ${line} ${x(end)},100`}
                          fill={entry.color}
                          fillOpacity="0.1"
                        />
                      ) : null}
                      <polyline
                        points={start === end ? `${line} ${line}` : line}
                        fill="none"
                        stroke={entry.color}
                        strokeWidth="2"
                        strokeLinejoin="round"
                        strokeLinecap="round"
                        vectorEffect="non-scaling-stroke"
                      />
                    </g>
                  );
                }),
              )}
            </svg>
          )}
          {shown !== null && !bars ? (
            <>
              <div className="mx-chart-cross" style={{ left: `${x(shown)}%` }} />
              {series.map((entry) => {
                const value = entry.values[shown];
                return value === null || value === undefined ? null : (
                  <span
                    key={entry.name}
                    className="mx-chart-point"
                    style={{
                      left: `${x(shown)}%`,
                      bottom: `${y(value)}%`,
                      background: entry.color,
                    }}
                  />
                );
              })}
            </>
          ) : null}
          {shown !== null ? (
            <div
              className="mx-chart-tip"
              aria-live="polite"
              style={x(shown) > 55 ? { right: `${100 - x(shown)}%` } : { left: `${x(shown)}%` }}
            >
              <span className="mx-sub">{text.full(times[shown] ?? '')}</span>
              {series.map((entry) => {
                const value = entry.values[shown];
                return (
                  <span key={entry.name} className="mx-chart-value">
                    <i style={{ background: entry.color }} />
                    <b>
                      {value === null || value === undefined
                        ? t('No data')
                        : amount(t, value, unit)}
                    </b>
                    {entry.name}
                  </span>
                );
              })}
            </div>
          ) : null}
        </div>
      </div>
      <div className="mx-chart-axis">
        {labels.map((index) => (
          <span
            key={index}
            style={{
              left: `${x(index)}%`,
              transform: `translateX(${bars ? -50 : index === 0 ? 0 : index === count - 1 ? -100 : -50}%)`,
            }}
          >
            {text.axis(times[index] ?? '')}
          </span>
        ))}
      </div>
    </div>
  );
}

export function Ranking({
  items,
  color = BLUE,
}: {
  items: { key: string; name: string; value: number; href?: string }[];
  color?: string;
}) {
  const t = useT();
  const top = Math.max(1, ...items.map((item) => item.value));
  return (
    <div className="mx-panel-body" style={{ gap: 10 }}>
      {items.map((item) => (
        <div key={item.key} className="mx-rank">
          <span className="mx-ellipsis">
            {item.href ? <a href={item.href}>{item.name}</a> : item.name}
          </span>
          <span className="mx-num">{t.count(item.value)}</span>
          <div className="mx-bar">
            <span style={{ width: `${(item.value / top) * 100}%`, background: color }} />
          </div>
        </div>
      ))}
    </div>
  );
}
