import { describe, expect, test } from 'vitest';
import { newRecords, personalRecords, type RecordSource } from '../src/logic/records.ts';
import { defaultSetCounts } from '../src/logic/setCounts.ts';
import { estimateOneRepMax, setStats, totalVolume } from '../src/logic/stats.ts';
import { sets } from './helpers.ts';

describe('estimated 1RM', () => {
  test('uses Epley: weight × (1 + reps / 30)', () => {
    expect(estimateOneRepMax(60, 10)).toBeCloseTo(80);
    expect(estimateOneRepMax(100, 5)).toBeCloseTo(116.667, 3);
    expect(estimateOneRepMax(62.5, 8)).toBeCloseTo(79.167, 3);
  });

  test('a single rep is the weight itself, not weight × 31/30', () => {
    expect(estimateOneRepMax(100, 1)).toBe(100);
  });
});

describe('session stats', () => {
  test('warm-ups are left out of top weight, volume and estimated 1RM', () => {
    const stats = setStats(sets('W100x10', '60x8', '62.5x6'))!;
    expect(stats.topWeight).toBe(62.5);
    expect(stats.volume).toBe(60 * 8 + 62.5 * 6);
    expect(stats.oneRepMax).toBeCloseTo(estimateOneRepMax(60, 8));
  });

  test('warm-ups alone give no stats', () => {
    expect(setStats(sets('W40x10'))).toBeNull();
    expect(totalVolume(sets('W40x10'))).toBe(0);
  });
});

describe('personal records', () => {
  const session = (day: number, ...texts: string[]): RecordSource => ({
    sessionId: `s${day}`,
    startedAt: `2026-03-${String(day).padStart(2, '0')}T10:00:00.000Z`,
    sets: sets(...texts),
  });

  test('finds the heaviest weight, best estimate and most reps at each weight', () => {
    const records = personalRecords([
      session(1, '60x8', '60x10', '55x12'),
      session(8, '70x3', '60x9'),
      session(15, '55x15'),
    ]);
    expect(records.heaviest).toMatchObject({ weight: 70, reps: 3, sessionId: 's8' });
    expect(records.oneRepMax).toMatchObject({ weight: 55, reps: 15, sessionId: 's15' });
    expect(records.oneRepMax!.estimate).toBeCloseTo(82.5);
    expect(records.repsAtWeight.map((r) => [r.weight, r.reps, r.sessionId])).toEqual([
      [70, 3, 's8'],
      [60, 10, 's1'],
      [55, 15, 's15'],
    ]);
  });

  test('warm-ups never set a record', () => {
    const records = personalRecords([session(1, 'W200x20', '60x8')]);
    expect(records.heaviest?.weight).toBe(60);
    expect(records.repsAtWeight).toHaveLength(1);
  });

  test('matching a record later keeps the first date, whatever order history arrives in', () => {
    const records = personalRecords([session(20, '60x8'), session(2, '60x8')]);
    expect(records.heaviest?.sessionId).toBe('s2');
    expect(records.repsAtWeight[0]?.sessionId).toBe('s2');
  });

  test('bodyweight sets count for reps, but not as a weight or an estimate', () => {
    const records = personalRecords([session(1, '0x12')]);
    expect(records.heaviest).toBeNull();
    expect(records.oneRepMax).toBeNull();
    expect(records.repsAtWeight).toMatchObject([{ weight: 0, reps: 12 }]);
  });

  test('reports the records a session broke', () => {
    const before = personalRecords([session(1, '60x8', '55x12')]);
    expect(newRecords(before, sets('W80x5', '62.5x8', '55x13'))).toEqual([
      { kind: 'heaviest', weight: 62.5 },
      { kind: 'one-rep-max', estimate: expect.closeTo(79.17, 1) },
      { kind: 'reps-at-weight', weight: 55, reps: 13 },
    ]);
  });

  test('matching old numbers, or having no history, breaks no records', () => {
    expect(newRecords(personalRecords([session(1, '60x8')]), sets('60x8', '60x7'))).toEqual([]);
    expect(newRecords(personalRecords([]), sets('60x8'))).toEqual([]);
  });

  test('rounding noise is not a record: 60 × 10 and 80 × 1 are the same estimate', () => {
    const records = newRecords(personalRecords([session(1, '80x1')]), sets('60x10'));
    expect(records.some((record) => record.kind === 'one-rep-max')).toBe(false);
  });
});

describe('default set counts', () => {
  test('with no history, the first exercise gets a warm-up and three working sets', () => {
    expect(defaultSetCounts(null, true)).toEqual({ warmup: 1, working: 3 });
  });
  test('with no history, every other exercise gets three working sets', () => {
    expect(defaultSetCounts(null, false)).toEqual({ warmup: 0, working: 3 });
  });
  test('with history, last time wins, first exercise or not', () => {
    const last = sets('W30x10', 'W40x8', '60x8', '60x8', '60x8', '55x10', '50x12');
    expect(defaultSetCounts(last, false)).toEqual({ warmup: 2, working: 5 });
    expect(defaultSetCounts(sets('60x8', '60x8'), true)).toEqual({ warmup: 0, working: 2 });
  });
  test('stopping after the warm-up last time does not leave zero working sets', () => {
    expect(defaultSetCounts(sets('W40x10'), true)).toEqual({ warmup: 1, working: 3 });
  });
});
