import { beforeEach, describe, expect, test } from 'vitest';
import { findLastTime, getSessionDetail } from '../src/data/history.ts';
import { setCompareScope } from '../src/data/settings.ts';
import { startSession } from '../src/data/sessions.ts';
import type { CompareScope } from '../src/data/types.ts';
import { asText, entryFor, exerciseId, freshDatabase, logSession, workoutId } from './helpers.ts';

beforeEach(freshDatabase);

const FUTURE = '2027-01-01T00:00:00.000Z';

async function lastTime(exercise: string, workout: string, scope: CompareScope = 'same-workout', before = FUTURE) {
  const found = await findLastTime({
    exerciseId: await exerciseId(exercise),
    workoutId: await workoutId(workout),
    before,
    scope,
  });
  return found && { sets: asText(found.sets), workout: found.workoutName, isFallback: found.isFallback };
}

describe('finding "last time"', () => {
  test('no history at all gives nothing', async () => {
    expect(await lastTime('Pec deck', 'Push A')).toBeNull();
  });

  test('uses the latest session of the same workout, even if another workout is more recent', async () => {
    await logSession('Push A', '2026-03-02T17:00:00.000Z', [['Cable lateral raise', ['10x12']]]);
    await logSession('Push A', '2026-03-09T17:00:00.000Z', [['Cable lateral raise', ['10x14']]]);
    await logSession('Push B', '2026-03-12T17:00:00.000Z', [['Cable lateral raise', ['12.5x10']]]);

    expect(await lastTime('Cable lateral raise', 'Push A')).toEqual({
      sets: ['10x14'],
      workout: 'Push A',
      isFallback: false,
    });
  });

  test('"any workout" uses the most recent session, wherever it was', async () => {
    await logSession('Push A', '2026-03-09T17:00:00.000Z', [['Cable lateral raise', ['10x14']]]);
    await logSession('Push B', '2026-03-12T17:00:00.000Z', [['Cable lateral raise', ['12.5x10']]]);

    expect(await lastTime('Cable lateral raise', 'Push A', 'any-workout')).toEqual({
      sets: ['12.5x10'],
      workout: 'Push B',
      isFallback: false,
    });
  });

  test('falls back to any workout when this one has no history, and says so', async () => {
    await logSession('Push A', '2026-03-09T17:00:00.000Z', [['Cable lateral raise', ['10x14']]]);

    expect(await lastTime('Cable lateral raise', 'Push B')).toEqual({
      sets: ['10x14'],
      workout: 'Push A',
      isFallback: true,
    });
  });

  test('looks past a session where the exercise was skipped', async () => {
    await logSession('Push A', '2026-03-02T17:00:00.000Z', [['Pec deck', ['50x10']], ['Incline chest press', ['60x8']]]);
    await logSession('Push A', '2026-03-09T17:00:00.000Z', [['Incline chest press', ['62.5x8']]]);

    expect((await lastTime('Pec deck', 'Push A'))?.sets).toEqual(['50x10']);
    expect((await lastTime('Incline chest press', 'Push A'))?.sets).toEqual(['62.5x8']);
  });

  test('an unfinished session is never "last time"', async () => {
    await logSession('Push A', '2026-03-02T17:00:00.000Z', [['Pec deck', ['50x10']]]);
    await startSession(await workoutId('Push A'), new Date('2026-03-09T17:00:00.000Z'));
    expect((await lastTime('Pec deck', 'Push A'))?.sets).toEqual(['50x10']);
  });

  test('for an older session, only what came before it counts', async () => {
    await logSession('Push A', '2026-03-02T17:00:00.000Z', [['Pec deck', ['50x10']]]);
    const second = '2026-03-09T17:00:00.000Z';
    await logSession('Push A', second, [['Pec deck', ['52.5x10']]]);
    await logSession('Push A', '2026-03-16T17:00:00.000Z', [['Pec deck', ['55x10']]]);
    expect((await lastTime('Pec deck', 'Push A', 'same-workout', second))?.sets).toEqual(['50x10']);
  });
});

describe('exercises done in a different order from last time', () => {
  test('each exercise finds its own numbers, whatever position it was done in', async () => {
    await logSession('Push A', '2026-03-02T17:00:00.000Z', [
      ['Incline chest press', ['W40x10', '60x8', '60x8']],
      ['Cable lateral raise', ['10x12']],
      ['Pec deck', ['50x10']],
      ['Overhead cable triceps extension', ['25x12']],
    ]);
    // Reversed the next week because the machines were taken.
    await logSession('Push A', '2026-03-09T17:00:00.000Z', [
      ['Overhead cable triceps extension', ['27.5x12']],
      ['Pec deck', ['52.5x10']],
      ['Cable lateral raise', ['10x13']],
      ['Incline chest press', ['62.5x8']],
    ]);

    expect((await lastTime('Incline chest press', 'Push A'))?.sets).toEqual(['62.5x8']);
    expect((await lastTime('Cable lateral raise', 'Push A'))?.sets).toEqual(['10x13']);
    expect((await lastTime('Pec deck', 'Push A'))?.sets).toEqual(['52.5x10']);
    expect((await lastTime('Overhead cable triceps extension', 'Push A'))?.sets).toEqual(['27.5x12']);
  });
});

describe('set counts when a session starts', () => {
  const layout = async (sessionId: string, exercise: string) =>
    (await entryFor(sessionId, exercise)).sets.map((set) => set.kind);

  test('first time: one warm-up and three working sets for the first exercise, three working sets for the rest', async () => {
    const id = await startSession(await workoutId('Pull A'), new Date('2026-03-02T17:00:00.000Z'));
    const detail = await getSessionDetail(id);
    expect(detail!.exercises.map(({ sets }) => sets.map((set) => set.kind))).toEqual([
      ['warmup', 'working', 'working', 'working'],
      ...Array(5).fill(['working', 'working', 'working']),
    ]);
  });

  test('the default follows the saved order, not the order things were done in', async () => {
    await logSession('Push A', '2026-03-02T17:00:00.000Z', [
      ['Pec deck', ['50x10', '50x10']],
      ['Incline chest press', ['W30x12', 'W45x6', '60x8', '60x8', '60x7', '55x10']],
    ]);
    const id = await startSession(await workoutId('Push A'), new Date('2026-03-09T17:00:00.000Z'));

    expect(await layout(id, 'Pec deck')).toEqual(['working', 'working']);
    expect(await layout(id, 'Incline chest press')).toEqual([
      'warmup',
      'warmup',
      'working',
      'working',
      'working',
      'working',
    ]);
    // Skipped last time and never done before: back to the standard three.
    expect(await layout(id, 'Cable lateral raise')).toEqual(['working', 'working', 'working']);
  });

  test('a shared exercise takes its counts from the other workout until this one has history', async () => {
    await logSession('Pull A', '2026-03-02T17:00:00.000Z', [['Reverse cable crossover', ['W5x15', '10x12', '10x12']]]);
    const id = await startSession(await workoutId('Pull B'), new Date('2026-03-04T17:00:00.000Z'));
    expect(await layout(id, 'Reverse cable crossover')).toEqual(['warmup', 'working', 'working']);
  });

  test('with the toggle on "any workout", counts follow the most recent session anywhere', async () => {
    await logSession('Push A', '2026-03-02T17:00:00.000Z', [['Cable lateral raise', ['10x12', '10x12']]]);
    await logSession('Push B', '2026-03-05T17:00:00.000Z', [['Cable lateral raise', ['10x12', '10x12', '10x12', '10x12']]]);
    await setCompareScope('any-workout');
    const id = await startSession(await workoutId('Push A'), new Date('2026-03-09T17:00:00.000Z'));
    expect(await layout(id, 'Cable lateral raise')).toHaveLength(4);
  });
});
