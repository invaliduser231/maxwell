import type { Bucket, Point, Span } from '@maxwell/core/stores/metrics-read';
import { DAY, HOUR, MINUTE } from './time';

export type RangeKey = '1' | '7' | '30' | '90';

export interface Range {
  key: RangeKey;
  days: number;
  span: Span;
  before: Span;
}

export function rangeOf(value: string | undefined, fallback: RangeKey, now = Date.now()): Range {
  const key =
    value === '7' || value === '30' || value === '90' || (value === '1' && fallback === '1')
      ? value
      : fallback;
  const days = Number(key);
  const to = days === 1 ? now : (Math.floor(now / DAY) + 1) * DAY;
  const from = to - days * DAY;
  return {
    key,
    days,
    span: { from: new Date(from), to: new Date(to) },
    before: { from: new Date(from - days * DAY), to: new Date(from) },
  };
}

export function steps(span: Span, size: number): string[] {
  const first = Math.ceil(span.from.getTime() / size) * size;
  const count = Math.max(0, Math.ceil((span.to.getTime() - first) / size));
  return Array.from({ length: count }, (_, index) => new Date(first + index * size).toISOString());
}

export function bucketSize(bucket: Bucket): number {
  return bucket === 'hour' ? HOUR : DAY;
}

export function sampleSeconds(days: number): number {
  const minutes = days === 1 ? 5 : days === 7 ? 60 : days === 30 ? 240 : 720;
  return (minutes * MINUTE) / 1000;
}

export function fill(times: readonly string[], points: readonly Point[]): number[] {
  const found = new Map(points.map((point) => [point.at, point.value]));
  return times.map((at) => found.get(at) ?? 0);
}

export function lookup<T extends { at: string }>(
  times: readonly string[],
  rows: readonly T[],
  pick: (row: T) => number | null,
): (number | null)[] {
  const found = new Map(rows.map((row) => [row.at, row]));
  return times.map((at) => {
    const row = found.get(at);
    return row ? pick(row) : null;
  });
}

export function dayStart(day: string): string {
  return `${day}T00:00:00.000Z`;
}

const TREND_BASE = 10;

export function trend(now: number, before: number): number | null {
  return before >= TREND_BASE ? Math.round(((now - before) / before) * 100) : null;
}
