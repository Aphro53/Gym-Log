import { db } from './db.ts';
import { UserError } from './errors.ts';
import { renumberWorkout, requireName } from './exercises.ts';
import { newId } from './ids.ts';
import type { Exercise, Workout, WorkoutExercise } from './types.ts';

/*
 * Editing workouts only ever writes to `workouts`, `workoutExercises` and
 * `exercises`. Sessions hold their own copies of names and order, so nothing
 * here can change or delete one.
 */

export async function getWorkouts(): Promise<Workout[]> {
  return db.workouts.toCollection().sortBy('order');
}

export interface WorkoutDetail {
  workout: Workout;
  items: Array<{ place: WorkoutExercise; exercise: Exercise }>;
}

export async function getWorkoutDetail(id: string): Promise<WorkoutDetail | null> {
  const workout = await db.workouts.get(id);
  if (!workout) return null;
  const places = await db.workoutExercises.where('workoutId').equals(id).sortBy('order');
  const exercises = await db.exercises.bulkGet(places.map((place) => place.exerciseId));
  return {
    workout,
    items: places.flatMap((place, i) => {
      const exercise = exercises[i];
      return exercise ? [{ place, exercise }] : [];
    }),
  };
}

export async function createWorkout(name: string, now = new Date()): Promise<string> {
  const clean = requireName(name);
  return db.transaction('rw', db.workouts, async () =>
    db.workouts.add({ id: newId(), name: clean, order: await db.workouts.count(), createdAt: now.toISOString() }),
  );
}

export async function renameWorkout(id: string, name: string): Promise<void> {
  await db.workouts.update(id, { name: requireName(name) });
}

/** Removes the workout. Its past sessions stay in the history. */
export async function deleteWorkout(id: string): Promise<void> {
  await db.transaction('rw', [db.workouts, db.workoutExercises], async () => {
    await db.workoutExercises.where('workoutId').equals(id).delete();
    await db.workouts.delete(id);
    const rest = await getWorkouts();
    await db.workouts.bulkPut(rest.map((workout, order) => ({ ...workout, order })));
  });
}

/** Returns the rows in their new order, or null if the move would go off the end. */
function moved<T extends { id: string; order: number }>(rows: T[], id: string, by: -1 | 1): T[] | null {
  const from = rows.findIndex((row) => row.id === id);
  const row = rows[from];
  const to = from + by;
  if (!row || to < 0 || to >= rows.length) return null;
  return rows
    .toSpliced(from, 1)
    .toSpliced(to, 0, row)
    .map((item, order) => ({ ...item, order }));
}

export async function moveWorkout(id: string, by: -1 | 1): Promise<void> {
  await db.transaction('rw', db.workouts, async () => {
    const rows = moved(await getWorkouts(), id, by);
    if (rows) await db.workouts.bulkPut(rows);
  });
}

async function requireAbsent(workoutId: string, exerciseId: string): Promise<void> {
  if (await db.workoutExercises.where({ workoutId, exerciseId }).first()) {
    throw new UserError('That exercise is already in this workout.');
  }
}

export async function addExerciseToWorkout(workoutId: string, exerciseId: string): Promise<void> {
  await db.transaction('rw', db.workoutExercises, async () => {
    await requireAbsent(workoutId, exerciseId);
    const order = await db.workoutExercises.where('workoutId').equals(workoutId).count();
    await db.workoutExercises.add({ id: newId(), workoutId, exerciseId, order });
  });
}

/** Puts a different exercise, with its own history, in the same place. */
export async function replaceInWorkout(placeId: string, exerciseId: string): Promise<void> {
  await db.transaction('rw', db.workoutExercises, async () => {
    const place = await db.workoutExercises.get(placeId);
    if (!place) return;
    await requireAbsent(place.workoutId, exerciseId);
    await db.workoutExercises.update(placeId, { exerciseId });
  });
}

/** Takes an exercise out of this workout. It stays in the library, with its history. */
export async function removeFromWorkout(placeId: string): Promise<void> {
  await db.transaction('rw', db.workoutExercises, async () => {
    const place = await db.workoutExercises.get(placeId);
    if (!place) return;
    await db.workoutExercises.delete(placeId);
    await renumberWorkout(place.workoutId);
  });
}

export async function moveInWorkout(placeId: string, by: -1 | 1): Promise<void> {
  await db.transaction('rw', db.workoutExercises, async () => {
    const place = await db.workoutExercises.get(placeId);
    if (!place) return;
    const places = await db.workoutExercises.where('workoutId').equals(place.workoutId).sortBy('order');
    const rows = moved(places, placeId, by);
    if (rows) await db.workoutExercises.bulkPut(rows);
  });
}
