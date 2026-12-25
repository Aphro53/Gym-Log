import { beforeEach, describe, expect, test } from 'vitest';
import { getActiveSession, getSessionDetail, hasEntries } from '../src/data/history.ts';
import { setCompareScope } from '../src/data/settings.ts';
import { setNote, startSession, swapExercise, uncompleteSet } from '../src/data/sessions.ts';
import { getSessionReport, type SessionReport } from '../src/data/summary.ts';
import { entryFor, exerciseId, freshDatabase, logSession, logSets, workoutId } from './helpers.ts';

beforeEach(freshDatabase);

const FIRST = '2026-03-02T17:00:00.000Z';
const SECOND = '2026-03-09T17:00:00.000Z';

async function report(sessionId: string): Promise<SessionReport> {
  return (await getSessionReport(sessionId))!;
}

/** Each exercise done, with the mark for every set. */
const marksOf = ({ done }: SessionReport) =>
  done.map(({ entry, pairs }) => [entry.exerciseName, pairs.map((pair) => `${pair.kind} ${pair.number} ${pair.mark}`)]);

describe('session summary', () => {
  test('compares with last time by exercise, whatever order each session was done in', async () => {
    await logSession('Push A', FIRST, [
      ['Incline chest press', ['W40x10', '60x8', '60x8', '60x8']],
      ['Pec deck', ['50x10', '50x10']],
    ]);
    const second = await logSession('Push A', SECOND, [
      ['Pec deck', ['50x10', '50x9']],
      ['Incline chest press', ['W40x10', '62.5x8', '65x6', '60x8']],
    ]);

    const result = await report(second);
    expect(marksOf(result)).toEqual([
      ['Pec deck', ['working 1 same', 'working 2 worse']],
      ['Incline chest press', ['warmup 1 same', 'working 1 better', 'working 2 mixed', 'working 3 same']],
    ]);
    expect(result.marks).toEqual({ better: 1, worse: 1, same: 2, mixed: 1 });
    expect(result.previous?.session.startedAt).toBe(FIRST);
  });

  test('another number of warm-ups never shifts the working sets', async () => {
    await logSession('Push A', FIRST, [['Incline chest press', ['W30x12', '60x8', '57.5x8']]]);
    const second = await logSession('Push A', SECOND, [
      ['Incline chest press', ['W30x12', 'W40x8', 'W50x5', '62.5x8', '57.5x8']],
    ]);

    const result = await report(second);
    expect(marksOf(result)).toEqual([
      ['Incline chest press', ['warmup 1 same', 'warmup 2 null', 'warmup 3 null', 'working 1 better', 'working 2 same']],
    ]);
  });

  test('totals count working sets only', async () => {
    const id = await logSession('Push A', FIRST, [['Incline chest press', ['W40x10', '60x8', '60x10']]]);
    expect((await report(id)).totals).toEqual({ sets: 2, volume: 60 * 8 + 60 * 10 });
  });

  test('the first session has nothing to compare with and sets no records', async () => {
    const id = await logSession('Push A', FIRST, [['Pec deck', ['50x10']]]);
    const result = await report(id);
    expect(result.previous).toBeNull();
    expect(result.marks).toEqual({ better: 0, worse: 0, same: 0, mixed: 0 });
    expect(result.done[0]).toMatchObject({ last: null, records: [] });
  });

  test('names new records, but not for a warm-up', async () => {
    await logSession('Push A', FIRST, [['Pec deck', ['50x10', '45x12']]]);
    const id = await logSession('Push A', SECOND, [['Pec deck', ['W80x5', '52.5x8', '45x13']]]);
    expect((await report(id)).done[0]!.records).toEqual([
      { kind: 'heaviest', weight: 52.5 },
      { kind: 'reps-at-weight', weight: 45, reps: 13 },
    ]);
  });

  test('looking back, records and "last time" are what they were on that day', async () => {
    await logSession('Push A', FIRST, [['Pec deck', ['50x10']]]);
    const second = await logSession('Push A', SECOND, [['Pec deck', ['52.5x10']]]);
    await logSession('Push A', '2026-03-16T17:00:00.000Z', [['Pec deck', ['60x10']]]);

    const result = await report(second);
    expect(result.previous?.session.startedAt).toBe(FIRST);
    expect(result.done[0]!.records).toContainEqual({ kind: 'heaviest', weight: 52.5 });
  });

  test('follows the "any workout" toggle per exercise, but still totals against the same workout', async () => {
    const pushA = await logSession('Push A', FIRST, [['Cable lateral raise', ['10x12']]]);
    await logSession('Push B', '2026-03-05T17:00:00.000Z', [['Cable lateral raise', ['12.5x12']]]);
    const id = await logSession('Push A', SECOND, [['Cable lateral raise', ['11x12']]]);

    expect((await report(id)).marks.better).toBe(1);
    await setCompareScope('any-workout');
    const result = await report(id);
    expect(result.marks.worse).toBe(1);
    expect(result.done[0]!.last?.workoutName).toBe('Push B');
    expect(result.previous?.session.id).toBe(pushA);
  });
});

describe('the order in a summary', () => {
  const orderOf = ({ done }: SessionReport) => done.map(({ entry, outOfOrder }) => [entry.exerciseName, outOfOrder]);

  test('points out only what was done earlier or later than planned', async () => {
    const id = await logSession('Push A', FIRST, [
      ['Pec deck', ['50x10']],
      ['Incline chest press', ['60x8']],
      ['Cable lateral raise', ['10x12']],
      ['Overhead cable triceps extension', ['25x12']],
    ]);
    expect(orderOf(await report(id))).toEqual([
      ['Pec deck', true],
      ['Incline chest press', true],
      ['Cable lateral raise', true],
      ['Overhead cable triceps extension', false],
    ]);
  });

  test('leaving one out does not make the rest out of order', async () => {
    const id = await logSession('Push A', FIRST, [
      ['Incline chest press', ['60x8']],
      ['Pec deck', ['50x10']],
      ['Overhead cable triceps extension', ['25x12']],
    ]);
    const result = await report(id);
    expect(orderOf(result).map(([, outOfOrder]) => outOfOrder)).toEqual([false, false, false]);
    expect(result.notDone.map((entry) => entry.exerciseName)).toEqual(['Cable lateral raise']);
  });

  test('stays right before saving, after a set was unticked again', async () => {
    const id = await startSession(await workoutId('Push A'), new Date(FIRST));
    const at = (minute: number) => new Date(Date.parse(FIRST) + minute * 60_000);
    await logSets(id, 'Incline chest press', ['60x8'], at(5));
    await logSets(id, 'Pec deck', ['50x10'], at(10));
    await logSets(id, 'Cable lateral raise', ['10x12'], at(15));
    await uncompleteSet((await entryFor(id, 'Incline chest press')).sets[0]!.id);

    const result = await report(id);
    expect(result.done.map(({ entry }) => entry.exerciseName)).toEqual(['Pec deck', 'Cable lateral raise']);
    expect(result.notDone.map((entry) => entry.exerciseName)).toEqual([
      'Incline chest press',
      'Overhead cable triceps extension',
    ]);
  });
});

describe('knowing when discarding a session would lose something', () => {
  const entered = async (): Promise<boolean> => {
    const active = (await getActiveSession())!;
    return hasEntries((await getSessionDetail(active.id))!.exercises);
  };

  test('a new session is empty; a note or a swap is not nothing', async () => {
    const id = await startSession(await workoutId('Push A'), new Date(FIRST));
    expect(await entered()).toBe(false);

    const { entry } = await entryFor(id, 'Pec deck');
    await setNote(entry.id, 'Seat 4');
    expect(await entered()).toBe(true);
    await setNote(entry.id, '');
    expect(await entered()).toBe(false);

    await swapExercise(entry.id, await exerciseId('Cable flies'));
    expect(await entered()).toBe(true);
  });
});
