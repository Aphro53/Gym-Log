import { beforeEach, describe, expect, test } from 'vitest';
import { db } from '../src/data/db.ts';
import { getActiveSession, getSessionDetail } from '../src/data/history.ts';
import {
  addSet,
  completeSet,
  deleteSession,
  finishSession,
  removeSet,
  setNote,
  setSetKind,
  setSkipped,
  startSession,
  swapExercise,
  uncompleteSet,
  updateSet,
} from '../src/data/sessions.ts';
import { getWorkoutDetail } from '../src/data/workouts.ts';
import { compareSessions } from '../src/logic/compareSessions.ts';
import { asText, entryFor, exerciseId, freshDatabase, loggedIn, logSession, logSets, workoutId } from './helpers.ts';

beforeEach(freshDatabase);

const MONDAY = new Date('2026-03-02T17:00:00.000Z');
const at = (minutes: number): Date => new Date(MONDAY.getTime() + minutes * 60_000);

describe('logging a session', () => {
  test('starting copies the workout name, exercise names and order', async () => {
    const id = await startSession(await workoutId('Push A'), MONDAY);
    const detail = (await getSessionDetail(id))!;
    expect(detail.session).toMatchObject({ workoutName: 'Push A', status: 'active', startedAt: MONDAY.toISOString() });
    expect(detail.exercises.map(({ entry }) => [entry.order, entry.exerciseName])).toEqual([
      [0, 'Incline chest press'],
      [1, 'Cable lateral raise'],
      [2, 'Pec deck'],
      [3, 'Overhead cable triceps extension'],
    ]);
  });

  test('starting twice does not create two sessions, and a second workout has to wait', async () => {
    const first = await startSession(await workoutId('Push A'), MONDAY);
    expect(await startSession(await workoutId('Push A'), at(1))).toBe(first);
    await expect(startSession(await workoutId('Push B'), at(1))).rejects.toThrow('Push A is still in progress.');
    expect(await db.sessions.count()).toBe(1);
  });

  test('typed values are stored at once, before the set is ticked', async () => {
    const id = await startSession(await workoutId('Push A'), MONDAY);
    const { sets } = await entryFor(id, 'Pec deck');
    await updateSet(sets[0]!.id, { weight: 50 });
    await updateSet(sets[0]!.id, { reps: 10 });
    expect(await db.sets.get(sets[0]!.id)).toMatchObject({ weight: 50, reps: 10, completedAt: null });
  });

  test('a ticked set cannot be left without a number, but can be corrected', async () => {
    const id = await startSession(await workoutId('Push A'), MONDAY);
    const { sets } = await entryFor(id, 'Pec deck');
    await completeSet(sets[0]!.id, { weight: 50, reps: 10 }, at(1));
    await updateSet(sets[0]!.id, { weight: null });
    expect(await db.sets.get(sets[0]!.id)).toMatchObject({ weight: 50 });
    await updateSet(sets[0]!.id, { weight: 52.5 });
    expect(await db.sets.get(sets[0]!.id)).toMatchObject({ weight: 52.5, reps: 10, completedAt: at(1).toISOString() });
  });

  test('sets can be added, removed and switched between warm-up and working', async () => {
    const id = await startSession(await workoutId('Push A'), MONDAY);
    const kinds = async () => (await entryFor(id, 'Incline chest press')).sets.map((set) => set.kind);
    const { entry, sets } = await entryFor(id, 'Incline chest press');

    await addSet(entry.id, 'warmup');
    await addSet(entry.id, 'working');
    expect(await kinds()).toEqual(['warmup', 'warmup', 'working', 'working', 'working', 'working']);
    await removeSet(sets[1]!.id);
    expect(await kinds()).toEqual(['warmup', 'warmup', 'working', 'working', 'working']);
    await setSetKind(sets[2]!.id, 'warmup');
    expect(await kinds()).toEqual(['warmup', 'warmup', 'warmup', 'working', 'working']);
    const orders = (await entryFor(id, 'Incline chest press')).sets.map((set) => set.order);
    expect(orders).toEqual([0, 1, 2, 3, 4]);
  });

  test('finishing keeps ticked sets only and marks untouched exercises as skipped', async () => {
    const id = await startSession(await workoutId('Push A'), MONDAY);
    const { sets } = await entryFor(id, 'Pec deck');
    await completeSet(sets[0]!.id, { weight: 50, reps: 10 }, at(5));
    await updateSet(sets[1]!.id, { weight: 50 });
    await finishSession(id, at(40).toISOString());

    const detail = (await getSessionDetail(id))!;
    expect(detail.session).toMatchObject({ status: 'finished', finishedAt: at(40).toISOString() });
    expect(await loggedIn(id)).toEqual([
      ['Pec deck', ['50x10']],
      ['Incline chest press', []],
      ['Cable lateral raise', []],
      ['Overhead cable triceps extension', []],
    ]);
    expect(detail.exercises.map(({ entry }) => entry.skipped)).toEqual([false, true, true, true]);
    expect(await db.sets.count()).toBe(1);
    expect(await getActiveSession()).toBeNull();
  });

  test('deleting a session removes its sets and nothing else', async () => {
    const keep = await logSession('Push A', '2026-03-02T17:00:00.000Z', [['Pec deck', ['50x10']]]);
    const drop = await logSession('Push A', '2026-03-09T17:00:00.000Z', [['Pec deck', ['55x10']]]);
    await deleteSession(drop);
    expect(await getSessionDetail(drop)).toBeNull();
    expect((await loggedIn(keep))[0]).toEqual(['Pec deck', ['50x10']]);
    expect(await db.sets.count()).toBe(1);
    expect(await db.sessionExercises.count()).toBe(4);
  });
});

describe('order performed', () => {
  test('exercises can be done in any order, and switched between while unfinished', async () => {
    const id = await startSession(await workoutId('Push A'), MONDAY);
    const press = await entryFor(id, 'Incline chest press');
    const pec = await entryFor(id, 'Pec deck');
    const raise = await entryFor(id, 'Cable lateral raise');
    const tick = (setId: string, minute: number) => completeSet(setId, { weight: 20, reps: 10 }, at(minute));

    await tick(pec.sets[0]!.id, 2);
    await tick(press.sets[0]!.id, 5);
    await tick(pec.sets[1]!.id, 8);
    await tick(raise.sets[0]!.id, 11);
    await tick(press.sets[1]!.id, 14);

    // While the session is open the list stays in the workout's order.
    const open = (await getSessionDetail(id))!;
    expect(open.exercises.map(({ entry }) => [entry.exerciseName, entry.performedOrder])).toEqual([
      ['Incline chest press', 2],
      ['Cable lateral raise', 3],
      ['Pec deck', 1],
      ['Overhead cable triceps extension', null],
    ]);

    await finishSession(id, at(50).toISOString());
    const done = (await getSessionDetail(id))!;
    expect(done.exercises.map(({ entry }) => [entry.performedOrder, entry.exerciseName, entry.order])).toEqual([
      [1, 'Pec deck', 2],
      [2, 'Incline chest press', 0],
      [3, 'Cable lateral raise', 1],
      [null, 'Overhead cable triceps extension', 3],
    ]);
  });

  test('the workout keeps its saved order', async () => {
    await logSession('Push A', '2026-03-02T17:00:00.000Z', [
      ['Overhead cable triceps extension', ['25x12']],
      ['Incline chest press', ['60x8']],
    ]);
    const workout = (await getWorkoutDetail(await workoutId('Push A')))!;
    expect(workout.items.map(({ exercise }) => exercise.name)).toEqual([
      'Incline chest press',
      'Cable lateral raise',
      'Pec deck',
      'Overhead cable triceps extension',
    ]);
  });

  test('un-ticking an accidental first set gives up its place in the order', async () => {
    const id = await startSession(await workoutId('Push A'), MONDAY);
    const press = await entryFor(id, 'Incline chest press');
    const pec = await entryFor(id, 'Pec deck');
    await completeSet(press.sets[0]!.id, { weight: 40, reps: 10 }, at(1));
    await uncompleteSet(press.sets[0]!.id);
    await completeSet(pec.sets[0]!.id, { weight: 50, reps: 10 }, at(3));
    await completeSet(press.sets[0]!.id, { weight: 40, reps: 10 }, at(9));
    await finishSession(id, at(30).toISOString());
    expect((await loggedIn(id)).slice(0, 2).map(([name]) => name)).toEqual(['Pec deck', 'Incline chest press']);
  });
});

describe('skipping and swapping', () => {
  test('ticking a set on a skipped exercise brings it back', async () => {
    const id = await startSession(await workoutId('Push A'), MONDAY);
    const { entry, sets } = await entryFor(id, 'Pec deck');
    await setSkipped(entry.id, true);
    await completeSet(sets[0]!.id, { weight: 50, reps: 10 }, at(5));
    expect((await entryFor(id, 'Pec deck')).entry.skipped).toBe(false);
  });

  test('swapping before any set is ticked replaces the exercise for this session only', async () => {
    const id = await startSession(await workoutId('Push A'), MONDAY);
    const { entry } = await entryFor(id, 'Pec deck');
    await setNote(entry.id, 'Machine broken');
    const swappedId = await swapExercise(entry.id, await exerciseId('Cable flies'));

    expect(swappedId).toBe(entry.id);
    const swapped = await entryFor(id, 'Cable flies');
    expect(swapped.entry).toMatchObject({ order: 2, note: 'Machine broken', swappedFrom: { exerciseName: 'Pec deck' } });
    expect(swapped.sets).toHaveLength(3);
    const workout = (await getWorkoutDetail(await workoutId('Push A')))!;
    expect(workout.items.map(({ exercise }) => exercise.name)).toContain('Pec deck');
  });

  test('swapping part-way keeps the sets already done under the original exercise', async () => {
    const id = await startSession(await workoutId('Push A'), MONDAY);
    await logSets(id, 'Incline chest press', ['60x8'], at(1));
    const { entry, sets } = await entryFor(id, 'Pec deck');
    await completeSet(sets[0]!.id, { weight: 50, reps: 10 }, at(10));
    const swappedId = await swapExercise(entry.id, await exerciseId('Cable flies'));
    await completeSet((await entryFor(id, 'Cable flies')).sets[0]!.id, { weight: 15, reps: 12 }, at(15));
    await finishSession(id, at(40).toISOString());

    expect(swappedId).not.toBe(entry.id);
    expect((await loggedIn(id)).slice(0, 3)).toEqual([
      ['Incline chest press', ['60x8']],
      ['Pec deck', ['50x10']],
      ['Cable flies', ['15x12']],
    ]);
  });

  test('swapping back to the original clears the swap', async () => {
    const id = await startSession(await workoutId('Push A'), MONDAY);
    const { entry } = await entryFor(id, 'Pec deck');
    await swapExercise(entry.id, await exerciseId('Cable flies'));
    await swapExercise(entry.id, await exerciseId('Pec deck'));
    expect((await entryFor(id, 'Pec deck')).entry.swappedFrom).toBeNull();
  });

  test('an exercise already in the session cannot be swapped in twice', async () => {
    const id = await startSession(await workoutId('Push A'), MONDAY);
    const { entry } = await entryFor(id, 'Pec deck');
    await expect(swapExercise(entry.id, await exerciseId('Incline chest press'))).rejects.toThrow(
      'Incline chest press is already in this session.',
    );
  });

  test('a swapped-in exercise lays out its own usual number of sets', async () => {
    await logSession('Push B', '2026-02-20T17:00:00.000Z', [['Cable flies', ['W5x15', '15x12', '15x12']]]);
    const id = await startSession(await workoutId('Push A'), MONDAY);
    await swapExercise((await entryFor(id, 'Pec deck')).entry.id, await exerciseId('Cable flies'));
    expect((await entryFor(id, 'Cable flies')).sets.map((set) => set.kind)).toEqual(['warmup', 'working', 'working']);
  });
});

describe('comparing two sessions', () => {
  test('exercises match by id even when done in a different order, with different warm-ups', async () => {
    const first = await logSession('Push A', '2026-03-02T17:00:00.000Z', [
      ['Incline chest press', ['W40x10', 'W50x5', '60x8', '60x8']],
      ['Cable lateral raise', ['10x12', '10x12']],
      ['Pec deck', ['50x10']],
    ]);
    const second = await logSession('Push A', '2026-03-09T17:00:00.000Z', [
      ['Pec deck', ['52.5x9']],
      ['Incline chest press', ['W45x8', '62.5x8', '60x7', '55x10']],
      ['Cable lateral raise', ['10x12', '10x11']],
    ]);
    const rows = compareSessions((await getSessionDetail(first))!, (await getSessionDetail(second))!);
    const marks = rows.map(({ name, earlier, later, pairs }) => ({
      name,
      order: [earlier?.performedOrder, later?.performedOrder],
      pairs: pairs.map((pair) => `${pair.kind} ${pair.number} ${pair.mark}`),
    }));

    expect(marks).toEqual([
      { name: 'Pec deck', order: [3, 1], pairs: ['working 1 mixed'] },
      {
        name: 'Incline chest press',
        order: [1, 2],
        pairs: ['warmup 1 mixed', 'warmup 2 null', 'working 1 better', 'working 2 worse', 'working 3 null'],
      },
      { name: 'Cable lateral raise', order: [2, 3], pairs: ['working 1 same', 'working 2 worse'] },
      { name: 'Overhead cable triceps extension', order: [null, null], pairs: [] },
    ]);
  });

  test('added and removed exercises are reported as such', async () => {
    const first = await logSession('Push A', '2026-03-02T17:00:00.000Z', [['Pec deck', ['50x10']]]);
    const id = await startSession(await workoutId('Push A'), new Date('2026-03-09T17:00:00.000Z'));
    await swapExercise((await entryFor(id, 'Pec deck')).entry.id, await exerciseId('Cable flies'));
    await logSets(id, 'Cable flies', ['15x12'], new Date('2026-03-09T17:10:00.000Z'));
    await finishSession(id, '2026-03-09T18:00:00.000Z');

    const rows = compareSessions((await getSessionDetail(first))!, (await getSessionDetail(id))!);
    const added = rows.find((row) => row.name === 'Cable flies')!;
    const removed = rows.find((row) => row.name === 'Pec deck')!;
    expect(added.earlier).toBeNull();
    expect(added.pairs).toMatchObject([{ earlier: null, later: { weight: 15 }, mark: null }]);
    expect(removed.later).toBeNull();
    expect(asText([removed.pairs[0]!.earlier!])).toEqual(['50x10']);
  });
});
