import { describe, expect, it } from 'vitest';
import { fitsNative, nativeHours, votersByUser } from '../../src/modules/events/polls.js';

describe('native polls', () => {
  it('only uses Fluxer polls for questions and answers it accepts', () => {
    expect(fitsNative({ question: 'Lunch?', options: ['Pizza', 'Sushi'] })).toBe(true);
    expect(fitsNative({ question: 'Lunch?', options: ['x'.repeat(56)] })).toBe(false);
    expect(fitsNative({ question: 'q'.repeat(301), options: ['a'] })).toBe(false);
    expect(fitsNative({ question: 'Lunch?', options: Array.from({ length: 11 }, () => 'a') })).toBe(
      false,
    );
  });

  it('rounds the length up to whole hours within the limits', () => {
    const now = Date.UTC(2026, 11, 12, 10);
    expect(nativeHours(null, now)).toBe(768);
    expect(nativeHours(new Date(now + 30 * 60_000), now)).toBe(1);
    expect(nativeHours(new Date(now + 25 * 3_600_000 + 1), now)).toBe(26);
    expect(nativeHours(new Date(now - 1), now)).toBe(1);
  });

  it('groups voters by member', () => {
    expect(
      votersByUser([
        ['1', '2'],
        ['2', '3'],
      ]),
    ).toEqual(
      new Map([
        ['1', [0]],
        ['2', [0, 1]],
        ['3', [1]],
      ]),
    );
  });
});
