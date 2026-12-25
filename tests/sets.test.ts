import { describe, expect, test } from 'vitest';
import { compareSet, findSet, loggedSets, numberSets, pairSets, type Mark } from '../src/logic/sets.ts';
import { sets } from './helpers.ts';

describe('comparing one set with the same set last time', () => {
  const last = { weight: 60, reps: 8 };
  const cases: Array<[weight: number, reps: number, mark: Mark, why: string]> = [
    [62.5, 9, 'better', 'both higher'],
    [62.5, 8, 'better', 'more weight, same reps'],
    [60, 9, 'better', 'same weight, more reps'],
    [60, 8, 'same', 'both equal'],
    [57.5, 8, 'worse', 'less weight, same reps'],
    [60, 7, 'worse', 'same weight, fewer reps'],
    [57.5, 7, 'worse', 'both lower'],
    [62.5, 7, 'mixed', 'more weight, fewer reps'],
    [57.5, 9, 'mixed', 'less weight, more reps'],
  ];
  test.each(cases)('%s kg × %s is %s: %s', (weight, reps, mark) => {
    expect(compareSet({ weight, reps }, last)).toBe(mark);
  });

  test('weights typed the same way are equal, decimals included', () => {
    expect(compareSet({ weight: Number('1.1'), reps: 5 }, { weight: Number('1.10'), reps: 5 })).toBe('same');
  });
});

describe('matching sets by kind and number', () => {
  test('warm-ups and working sets are numbered separately', () => {
    const numbered = numberSets(sets('W40x10', 'W50x5', '60x8', '60x8'));
    expect(numbered.map(({ set, number }) => `${set.kind} ${number}`)).toEqual([
      'warmup 1',
      'warmup 2',
      'working 1',
      'working 2',
    ]);
  });

  test('a working set turned into a warm-up in the middle does not take a working number', () => {
    const numbered = numberSets(sets('60x8', 'W30x12', '62.5x8'));
    expect(numbered.map(({ number }) => number)).toEqual([1, 1, 2]);
  });

  test('two warm-ups last time and one today still compares working set 1 with working set 1', () => {
    const last = sets('W40x10', 'W50x5', '60x8', '60x8', '57.5x9');
    const today = sets('W40x12', '62.5x8', '60x7', '57.5x9');
    expect(pairSets(last, today).map(({ kind, number, mark }) => [kind, number, mark])).toEqual([
      ['warmup', 1, 'better'],
      ['warmup', 2, null],
      ['working', 1, 'better'],
      ['working', 2, 'worse'],
      ['working', 3, 'same'],
    ]);
  });

  test('no warm-ups last time and two today: warm-ups have nothing to compare with', () => {
    const pairs = pairSets(sets('60x8'), sets('W20x10', 'W40x5', '60x9'));
    expect(pairs.map(({ mark }) => mark)).toEqual([null, null, 'better']);
    expect(pairs[0]).toMatchObject({ earlier: null, later: { weight: 20, reps: 10 } });
  });

  test('extra and missing sets show on one side only', () => {
    const [first, second] = pairSets(sets('60x8', '60x8'), sets('60x8'));
    expect(first?.mark).toBe('same');
    expect(second).toMatchObject({ earlier: { weight: 60, reps: 8 }, later: null, mark: null });
  });

  test('finding a set by kind and number', () => {
    const last = sets('W40x10', '60x8', '57.5x9');
    expect(findSet(last, 'working', 2)).toMatchObject({ weight: 57.5, reps: 9 });
    expect(findSet(last, 'warmup', 2)).toBeNull();
  });
});

test('only ticked sets count as logged, in their own order', () => {
  const row = { sessionExerciseId: 'e', kind: 'working' as const };
  const logged = loggedSets([
    { ...row, id: 'c', order: 2, weight: 55, reps: 10, completedAt: '2026-01-01T10:00:00.000Z' },
    { ...row, id: 'a', order: 0, weight: 60, reps: 8, completedAt: '2026-01-01T10:05:00.000Z' },
    { ...row, id: 'b', order: 1, weight: 60, reps: 8, completedAt: null },
  ]);
  expect(logged.map((set) => set.weight)).toEqual([60, 55]);
});
