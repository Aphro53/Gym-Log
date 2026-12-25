import { db } from './db.ts';
import { UserError } from './errors.ts';
import { newId } from './ids.ts';
import type { Exercise, Workout } from './types.ts';

export const cleanName = (name: string): string => name.trim().replace(/\s+/g, ' ');

const sameName = (a: string, b: string): boolean => cleanName(a).toLowerCase() === cleanName(b).toLowerCase();

export function requireName(name: string): string {
  const clean = cleanName(name);
  if (!clean) throw new UserError('Enter a name.');
  return clean;
}

/** The library, A to Z. */
export async function getExercises(): Promise<Exercise[]> {
  const exercises = await db.exercises.toArray();
  return exercises.sort((a, b) => a.name.localeCompare(b.name, 'en'));
}

async function findByName(name: string): Promise<Exercise | undefined> {
  return db.exercises.filter((exercise) => sameName(exercise.name, name)).first();
}

/**
 * Creates an exercise and returns its id. One name means one record: if the
 * name exists, that exercise is used, and brought back if it was archived.
 */
export async function createExercise(name: string, now = new Date()): Promise<string> {
  const clean = requireName(name);
  return db.transaction('rw', db.exercises, async () => {
    const existing = await findByName(clean);
    if (existing) {
      if (existing.archivedAt !== null) await restoreExercise(existing.id);
      return existing.id;
    }
    return db.exercises.add({ id: newId(), name: clean, createdAt: now.toISOString(), archivedAt: null });
  });
}

/** Renames an exercise everywhere from now on. Past sessions keep the name they were logged with. */
export async function renameExercise(id: string, name: string): Promise<void> {
  const clean = requireName(name);
  await db.transaction('rw', db.exercises, async () => {
    const existing = await findByName(clean);
    if (existing && existing.id !== id) {
      throw new UserError(
        existing.archivedAt === null
          ? `You already have an exercise called ${existing.name}.`
          : `An archived exercise is already called ${existing.name}. You can restore it from Exercises.`,
      );
    }
    await db.exercises.update(id, { name: clean });
  });
}

export interface ExerciseUsage {
  /** Workouts that include the exercise now. */
  workouts: Workout[];
  /** True if any session refers to it, even one where it was skipped. */
  hasHistory: boolean;
}

export async function getExerciseUsage(id: string): Promise<ExerciseUsage> {
  const places = await db.workoutExercises.where('exerciseId').equals(id).toArray();
  const workouts = await db.workouts.bulkGet(places.map((place) => place.workoutId));
  const sessions = await db.sessionExercises.where('exerciseId').equals(id).count();
  return {
    workouts: workouts.filter((workout) => workout !== undefined).sort((a, b) => a.order - b.order),
    hasHistory: sessions > 0,
  };
}

/**
 * Takes an exercise out of every workout. With history it is archived, so past
 * sessions and progress stay intact; without any, it is deleted.
 */
export async function removeExercise(id: string, now = new Date()): Promise<'archived' | 'deleted'> {
  const tables = [db.exercises, db.workouts, db.workoutExercises, db.sessionExercises];
  return db.transaction('rw', tables, async () => {
    const { hasHistory } = await getExerciseUsage(id);
    const places = await db.workoutExercises.where('exerciseId').equals(id).toArray();
    await db.workoutExercises.bulkDelete(places.map((place) => place.id));
    for (const { workoutId } of places) await renumberWorkout(workoutId);
    if (hasHistory) {
      await db.exercises.update(id, { archivedAt: now.toISOString() });
      return 'archived';
    }
    await db.exercises.delete(id);
    return 'deleted';
  });
}

export async function restoreExercise(id: string): Promise<void> {
  await db.exercises.update(id, { archivedAt: null });
}

/** Closes gaps in a workout's exercise order. */
export async function renumberWorkout(workoutId: string): Promise<void> {
  const places = await db.workoutExercises.where('workoutId').equals(workoutId).sortBy('order');
  await db.workoutExercises.bulkPut(places.map((place, order) => ({ ...place, order })));
}
