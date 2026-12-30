import { CUSTOM_COMMAND } from '@maxwell/core/metrics/names';
import type { Translator } from '@/lib/i18n';
import type { Tile } from './parts';

export function commandName(t: Translator, name: string): string {
  return name === CUSTOM_COMMAND ? t('Custom commands') : name;
}

export function signed(t: Translator, value: number): string {
  return `${value > 0 ? '+' : ''}${t.count(value)}`;
}

export function percentTrend(value: number | null, upIsGood = true): Tile['trend'] {
  if (value === null) return null;
  return {
    text: `${value > 0 ? '+' : ''}${value} %`,
    good: value === 0 ? null : value > 0 === upIsGood,
  };
}

export function countTrend(t: Translator, value: number): Tile['trend'] {
  return { text: signed(t, value), good: value === 0 ? null : value > 0 };
}

export function megabytes(t: Translator, value: number): string {
  return `${t.count(value / (1024 * 1024))} MB`;
}
