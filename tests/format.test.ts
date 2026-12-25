import { describe, expect, test } from 'vitest';
import {
  calendarDaysBetween,
  formatDate,
  formatDaysAgo,
  formatDuration,
  formatLongDate,
  formatTime,
  fromDateTimeInput,
  localDate,
  toDateTimeInput,
} from '../src/logic/dates.ts';
import {
  formatChange,
  formatEstimate,
  formatVolume,
  formatWeight,
  isRepsText,
  isWeightText,
  ordinal,
  parseReps,
  parseWeight,
  plural,
} from '../src/logic/numbers.ts';
import { backupStatus } from '../src/logic/reminder.ts';

describe('typing numbers', () => {
  test('weight accepts a comma or a dot', () => {
    expect(parseWeight('62.5')).toBe(62.5);
    expect(parseWeight('62,5')).toBe(62.5);
    expect(parseWeight('60')).toBe(60);
    expect(parseWeight('0')).toBe(0);
    expect(parseWeight('62,')).toBe(62);
    expect(parseWeight(',5')).toBe(0.5);
  });

  test('anything that is not one number is refused', () => {
    for (const text of ['', ',', '.', '1.2.3', '1,000.5', '-5', '12a', '12345', '1.2345']) {
      expect(parseWeight(text), text).toBeNull();
    }
  });

  test('half-typed weights are allowed in the field', () => {
    for (const text of ['', '6', '62', '62,', '62.', '62,5']) expect(isWeightText(text), text).toBe(true);
    for (const text of ['62,5,', '6 2', 'kg', '-']) expect(isWeightText(text), text).toBe(false);
  });

  test('reps are whole numbers from 1', () => {
    expect(parseReps('8')).toBe(8);
    for (const text of ['', '0', '8.5', '-1', '1000']) expect(parseReps(text), text).toBeNull();
    expect(isRepsText('12')).toBe(true);
    expect(isRepsText('8,')).toBe(false);
  });
});

describe('showing numbers', () => {
  test('weights drop trailing zeros and rounding noise', () => {
    expect(formatWeight(60)).toBe('60');
    expect(formatWeight(62.5)).toBe('62.5');
    expect(formatWeight(0.1 + 0.2)).toBe('0.3');
  });
  test('changes carry a sign', () => {
    expect(formatChange(2.5)).toBe('+2.5');
    expect(formatChange(-1)).toBe('−1');
    expect(formatChange(0)).toBe('0');
    expect(formatChange(1234.4, formatVolume)).toBe('+1,234');
    expect(formatChange(0.2, formatVolume)).toBe('0');
  });
  test('volume, estimates, plurals and ordinals', () => {
    expect(formatVolume(12345.6)).toBe('12,346');
    expect(formatEstimate(79.1667)).toBe('79.2');
    expect([plural(1, 'set'), plural(2, 'set')]).toEqual(['1 set', '2 sets']);
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22].map(ordinal)).toEqual(
      ['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '22nd'],
    );
  });
});

describe('dates are stored in UTC and shown in local time', () => {
  // 02:30 on the 26th in UTC is still the evening of the 25th in New York.
  const iso = '2026-12-26T02:30:00.000Z';
  const now = new Date('2026-12-28T15:00:00.000Z');

  test('formatting uses the local day and time', () => {
    expect(formatDate(iso, now)).toBe('Fri 25 Dec');
    expect(formatLongDate(iso)).toBe('Friday 25 December');
    expect(formatTime(iso)).toBe('21:30');
    expect(localDate(iso)).toBe('2026-12-25');
  });

  test('another year is spelled out', () => {
    expect(formatDate(iso, new Date('2027-01-05T15:00:00.000Z'))).toBe('Fri 25 Dec 2026');
  });

  test('days ago counts local calendar days', () => {
    expect(formatDaysAgo(iso, new Date('2026-12-26T04:00:00.000Z'))).toBe('Today');
    expect(formatDaysAgo(iso, new Date('2026-12-26T06:00:00.000Z'))).toBe('Yesterday');
    expect(formatDaysAgo(iso, now)).toBe('3 days ago');
  });

  test('daylight saving changes do not lose or add a day', () => {
    // US clocks went forward on 8 March 2026.
    expect(calendarDaysBetween('2026-03-07T17:00:00.000Z', new Date('2026-03-09T16:00:00.000Z'))).toBe(2);
  });

  test('the date field round-trips through local time', () => {
    expect(toDateTimeInput(iso)).toBe('2026-12-25T21:30');
    expect(fromDateTimeInput('2026-12-25T21:30')).toBe(iso);
    expect(fromDateTimeInput('')).toBeNull();
  });

  test('durations', () => {
    expect(formatDuration(52 * 60_000)).toBe('52 min');
    expect(formatDuration(60 * 60_000)).toBe('1 h');
    expect(formatDuration(72 * 60_000)).toBe('1 h 12 min');
  });
});

describe('backup reminder', () => {
  const now = new Date('2026-06-30T15:00:00.000Z');
  const days = (n: number): string => new Date(now.getTime() - n * 86_400_000).toISOString();

  test('nothing logged yet: nothing to remind about', () => {
    expect(backupStatus(null, [], now)).toEqual({ due: false, sessionsSince: 0 });
  });
  test('due 14 days after the last backup, not 13', () => {
    expect(backupStatus(days(13), [days(5)], now).due).toBe(false);
    expect(backupStatus(days(14), [days(5)], now).due).toBe(true);
  });
  test('due after 8 sessions, not 7', () => {
    const recent = (count: number) => Array.from({ length: count }, (_, i) => days(5 - i * 0.5));
    expect(backupStatus(days(6), recent(7), now)).toEqual({ due: false, sessionsSince: 7 });
    expect(backupStatus(days(6), recent(8), now)).toEqual({ due: true, sessionsSince: 8 });
  });
  test('sessions from before the last backup do not count', () => {
    expect(backupStatus(days(2), [days(9), days(8), days(1)], now).sessionsSince).toBe(1);
  });
  test('never backed up: counts from the first session', () => {
    expect(backupStatus(null, [days(3), days(13)], now).due).toBe(false);
    expect(backupStatus(null, [days(3), days(14)], now).due).toBe(true);
  });
});
