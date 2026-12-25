import { beforeEach, describe, expect, test } from 'vitest';
import { db } from '../src/data/db.ts';
import {
  createExercise,
  getExercises,
  removeExercise,
  renameExercise,
  restoreExercise,
} from '../src/data/exercises.ts';
import { findLastTime, getExerciseHistory } from '../src/data/history.ts';
import { deleteSession } from '../src/data/sessions.ts';
import {
  addExerciseToWorkout,
  createWorkout,
  deleteWorkout,
  getWorkoutDetail,
  getWorkouts,
  moveInWorkout,
  moveWorkout,
  removeFromWorkout,
  renameWorkout,
  replaceInWorkout,
} from '../src/data/workouts.ts';
import { asText, exerciseId, freshDatabase, loggedIn, logSession, workoutId } from './helpers.ts';

beforeEach(freshDatabase);

const names = async (workout: string): Promise<string[]> =>
  (await getWorkoutDetail(await workoutId(workout)))!.items.map(({ exercise }) => exercise.name);

const placeId = async (workout: string, exercise: string): Promise<string> =>
  (await getWorkoutDetail(await workoutId(workout)))!.items.find((item) => item.exercise.name === exercise)!.place.id;

/** The raw stored rows of every session, exactly as they are on disk. */
const storedSessions = async (): Promise<unknown> => ({
  sessions: await db.sessions.toArray(),
  sessionExercises: await db.sessionExercises.toArray(),
  sets: await db.sets.toArray(),
});

describe('starting data', () => {
  test('has the four workouts in order, with 17 exercises between them', async () => {
    expect((await getWorkouts()).map((workout) => workout.name)).toEqual(['Push A', 'Push B', 'Pull A', 'Pull B']);
    expect(await names('Push A')).toEqual([
      'Incline chest press',
      'Cable lateral raise',
      'Pec deck',
      'Overhead cable triceps extension',
    ]);
    expect(await names('Push B')).toEqual([
      'Flatter chest press',
      'Cable lateral raise',
      'Cable flies',
      'Triceps pushdown / overhead extension',
    ]);
    expect(await names('Pull A')).toEqual([
      'Lat pulldown (wide bar)',
      'Reverse cable crossover',
      'Chest-supported row (elbows in, vertical handles)',
      'DB preacher curl (palm-up)',
      'Wrist curl (palm-up)',
      'Reverse wrist curl (palm-down)',
    ]);
    expect(await names('Pull B')).toEqual([
      'Lat pulldown (narrow neutral handle)',
      'Reverse cable crossover',
      'Chest-supported row (elbows out, horizontal handles)',
      'Bayesian curl',
      'Reverse curl (EZ-bar or cable)',
    ]);
    expect(await getExercises()).toHaveLength(17);
  });

  test('exercises with the same name share one record', async () => {
    const raise = await exerciseId('Cable lateral raise');
    expect(await db.workoutExercises.where('exerciseId').equals(raise).count()).toBe(2);
  });

  test('is only added on first launch, even after everything is deleted', async () => {
    for (const workout of await getWorkouts()) await deleteWorkout(workout.id);
    db.close();
    await db.open();
    expect(await getWorkouts()).toEqual([]);
  });

  test('has no tags anywhere', async () => {
    const rows = [
      ...(await db.exercises.toArray()),
      ...(await db.workouts.toArray()),
      ...(await db.workoutExercises.toArray()),
    ];
    expect(rows.some((row) => 'tag' in row)).toBe(false);
    expect(rows.some((row) => 'name' in row && /\[[A-Z]\]/.test(row.name))).toBe(false);
  });
});

describe('editing a workout leaves past sessions unchanged', () => {
  test('every kind of edit, one after another, changes nothing already logged', async () => {
    const first = await logSession('Push A', '2026-03-02T17:00:00.000Z', [
      ['Pec deck', ['50x10', '50x10']],
      ['Incline chest press', ['W40x10', '60x8']],
      ['Cable lateral raise', ['10x12']],
    ]);
    await logSession('Push B', '2026-03-04T17:00:00.000Z', [['Cable flies', ['15x12']]]);
    const before = await storedSessions();
    const shownBefore = await loggedIn(first);
    const pushA = await workoutId('Push A');

    await renameWorkout(pushA, 'Chest day');
    await renameExercise(await exerciseId('Incline chest press'), 'Incline press (Hammer)');
    await moveInWorkout(await placeId('Chest day', 'Pec deck'), -1);
    await replaceInWorkout(await placeId('Chest day', 'Cable lateral raise'), await createExercise('DB lateral raise'));
    await removeFromWorkout(await placeId('Chest day', 'Pec deck'));
    await addExerciseToWorkout(pushA, await createExercise('Dips'));
    await moveWorkout(pushA, 1);
    expect(await names('Chest day')).toEqual([
      'Incline press (Hammer)',
      'DB lateral raise',
      'Overhead cable triceps extension',
      'Dips',
    ]);
    expect(await storedSessions()).toEqual(before);

    await removeExercise(await exerciseId('Pec deck'));
    await deleteWorkout(pushA);
    expect(await storedSessions()).toEqual(before);
    expect(await loggedIn(first)).toEqual(shownBefore);
  });

  test('a session logged under the old name keeps it, while new ones use the new name', async () => {
    const old = await logSession('Push A', '2026-03-02T17:00:00.000Z', [['Pec deck', ['50x10']]]);
    await renameExercise(await exerciseId('Pec deck'), 'Pec fly machine');
    const recent = await logSession('Push A', '2026-03-09T17:00:00.000Z', [['Pec fly machine', ['52.5x10']]]);
    expect((await loggedIn(old))[0]![0]).toBe('Pec deck');
    expect((await loggedIn(recent))[0]![0]).toBe('Pec fly machine');
  });
});

describe('exercise history through edits', () => {
  test('renaming keeps the history', async () => {
    await logSession('Push A', '2026-03-02T17:00:00.000Z', [['Pec deck', ['50x10']]]);
    const id = await exerciseId('Pec deck');
    await renameExercise(id, 'Pec fly machine');
    expect((await getExerciseHistory(id)).map((item) => asText(item.sets))).toEqual([['50x10']]);
  });

  test('replacing switches to an exercise with its own history', async () => {
    await logSession('Push A', '2026-03-02T17:00:00.000Z', [['Pec deck', ['50x10']]]);
    await logSession('Push B', '2026-03-04T17:00:00.000Z', [['Cable flies', ['15x12']]]);
    await replaceInWorkout(await placeId('Push A', 'Pec deck'), await exerciseId('Cable flies'));
    const last = await findLastTime({
      exerciseId: await exerciseId('Cable flies'),
      workoutId: await workoutId('Push A'),
      before: '2027-01-01T00:00:00.000Z',
      scope: 'same-workout',
    });
    expect(asText(last!.sets)).toEqual(['15x12']);
    expect(last!.isFallback).toBe(true);
  });

  test('names stay unique: creating a taken name reuses it, renaming to one is refused', async () => {
    expect(await createExercise('  pec   DECK ')).toBe(await exerciseId('Pec deck'));
    await expect(renameExercise(await exerciseId('Cable flies'), 'Pec deck')).rejects.toThrow(
      'You already have an exercise called Pec deck.',
    );
    await expect(createExercise('   ')).rejects.toThrow('Enter a name.');
  });

  test('changing only the capitals in a name is allowed', async () => {
    const id = await exerciseId('Pec deck');
    await renameExercise(id, 'Pec Deck');
    expect((await db.exercises.get(id))?.name).toBe('Pec Deck');
  });
});

describe('removing exercises', () => {
  test('with history: archived, taken out of workouts, and restorable', async () => {
    await logSession('Push A', '2026-03-02T17:00:00.000Z', [['Cable lateral raise', ['10x12']]]);
    const id = await exerciseId('Cable lateral raise');
    expect(await removeExercise(id, new Date('2026-04-01T09:00:00.000Z'))).toBe('archived');
    expect(await names('Push A')).not.toContain('Cable lateral raise');
    expect(await names('Push B')).toEqual([
      'Flatter chest press',
      'Cable flies',
      'Triceps pushdown / overhead extension',
    ]);
    const places = await db.workoutExercises.where('workoutId').equals(await workoutId('Push B')).sortBy('order');
    expect(places.map((place) => place.order)).toEqual([0, 1, 2]);
    expect(await getExerciseHistory(id)).toHaveLength(1);

    await restoreExercise(id);
    expect((await db.exercises.get(id))?.archivedAt).toBeNull();
  });

  test('without history: deleted', async () => {
    const id = await exerciseId('Bayesian curl');
    expect(await removeExercise(id)).toBe('deleted');
    expect(await db.exercises.get(id)).toBeUndefined();
  });

  test('creating an archived name again brings the exercise back with its history', async () => {
    await logSession('Push A', '2026-03-02T17:00:00.000Z', [['Pec deck', ['50x10']]]);
    const id = await exerciseId('Pec deck');
    await removeExercise(id);
    expect(await createExercise('Pec deck')).toBe(id);
    expect((await db.exercises.get(id))?.archivedAt).toBeNull();
    expect(await getExerciseHistory(id)).toHaveLength(1);
  });
});

describe('workouts', () => {
  test('can be created, reordered and deleted', async () => {
    const legs = await createWorkout(' Legs ');
    await moveWorkout(legs, -1);
    await deleteWorkout(await workoutId('Push A'));
    const workouts = await getWorkouts();
    expect(workouts.map((workout) => [workout.order, workout.name])).toEqual([
      [0, 'Push B'],
      [1, 'Pull A'],
      [2, 'Legs'],
      [3, 'Pull B'],
    ]);
  });

  test('moving past either end does nothing', async () => {
    await moveWorkout(await workoutId('Push A'), -1);
    await moveInWorkout(await placeId('Push A', 'Overhead cable triceps extension'), 1);
    expect((await getWorkouts())[0]?.name).toBe('Push A');
    expect((await names('Push A')).at(-1)).toBe('Overhead cable triceps extension');
  });

  test('an exercise cannot be in the same workout twice', async () => {
    await expect(addExerciseToWorkout(await workoutId('Push A'), await exerciseId('Pec deck'))).rejects.toThrow(
      'That exercise is already in this workout.',
    );
  });

  test('deleting a session does not touch the workout', async () => {
    const id = await logSession('Push A', '2026-03-02T17:00:00.000Z', [['Pec deck', ['50x10']]]);
    await deleteSession(id);
    expect(await names('Push A')).toHaveLength(4);
  });
});
