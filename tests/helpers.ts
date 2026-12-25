import { db, readDataset } from '../src/data/db.ts';
import { getExercises } from '../src/data/exercises.ts';
import { getSessionDetail, type SessionExerciseDetail } from '../src/data/history.ts';
import { addSet, completeSet, finishSession, removeSet, startSession } from '../src/data/sessions.ts';
import { DATA_TABLES, type Dataset, type SetKind } from '../src/data/types.ts';
import { getWorkouts } from '../src/data/workouts.ts';
import { formatSet, parseReps, parseWeight } from '../src/logic/numbers.ts';
import { loggedSets, type LoggedSet } from '../src/logic/sets.ts';

/** A brand new database, as on first launch. */
export async function freshDatabase(): Promise<void> {
  await db.delete();
  await db.open();
}

export async function workoutId(name: string): Promise<string> {
  const workout = (await getWorkouts()).find((item) => item.name === name);
  if (!workout) throw new Error(`No workout called ${name}`);
  return workout.id;
}

export async function exerciseId(name: string): Promise<string> {
  const exercise = (await getExercises()).find((item) => item.name === name);
  if (!exercise) throw new Error(`No exercise called ${name}`);
  return exercise.id;
}

export async function entryFor(sessionId: string, exerciseName: string): Promise<SessionExerciseDetail> {
  const detail = await getSessionDetail(sessionId);
  const item = detail?.exercises.find(({ entry }) => entry.exerciseName === exerciseName);
  if (!item) throw new Error(`${exerciseName} is not in that session`);
  return item;
}

/** Reads "60x8" as a working set and "W40x10" as a warm-up. */
export function sets(...texts: string[]): LoggedSet[] {
  return texts.map((text) => {
    const [, warmup, weight, reps] = /^(W?)([\d.]+)x(\d+)$/.exec(text) ?? [];
    return { kind: warmup ? 'warmup' : 'working', weight: parseWeight(weight!)!, reps: parseReps(reps!)! };
  });
}

/** The reverse of `sets`, for readable assertions. */
export function asText(logged: readonly LoggedSet[]): string[] {
  return logged.map((set) => `${set.kind === 'warmup' ? 'W' : ''}${formatSet(set).replace(' × ', 'x')}`);
}

async function layOut(entryId: string, wanted: LoggedSet[]): Promise<void> {
  for (const kind of ['warmup', 'working'] satisfies SetKind[]) {
    const target = wanted.filter((set) => set.kind === kind).length;
    for (;;) {
      const rows = await db.sets.where('sessionExerciseId').equals(entryId).sortBy('order');
      const have = rows.filter((row) => row.kind === kind);
      if (have.length === target) break;
      if (have.length < target) await addSet(entryId, kind);
      else await removeSet(have.at(-1)!.id);
    }
  }
}

/** Ticks off sets for one exercise, a minute apart. */
export async function logSets(sessionId: string, exerciseName: string, wanted: string[], from: Date): Promise<void> {
  const { entry } = await entryFor(sessionId, exerciseName);
  const values = sets(...wanted);
  await layOut(entry.id, values);
  const rows = await db.sets.where('sessionExerciseId').equals(entry.id).sortBy('order');
  for (const [i, row] of rows.entries()) {
    const { weight, reps } = values[i]!;
    await completeSet(row.id, { weight, reps }, new Date(from.getTime() + i * 60_000));
  }
}

/** Runs a whole session through the app's own functions, exercises in the order given. */
export async function logSession(
  workout: string,
  startedAt: string,
  exercises: Array<[name: string, sets: string[]]>,
  minutes = 50,
): Promise<string> {
  const start = new Date(startedAt);
  const id = await startSession(await workoutId(workout), start);
  for (const [i, [name, wanted]] of exercises.entries()) {
    await logSets(id, name, wanted, new Date(start.getTime() + (i + 1) * 8 * 60_000));
  }
  await finishSession(id, new Date(start.getTime() + minutes * 60_000).toISOString());
  return id;
}

/** What was logged for each exercise, in the order the session lists them. */
export async function loggedIn(sessionId: string): Promise<Array<[string, string[]]>> {
  const detail = await getSessionDetail(sessionId);
  return detail!.exercises.map(({ entry, sets: rows }) => [entry.exerciseName, asText(loggedSets(rows))]);
}

export async function allData(): Promise<Dataset> {
  return db.transaction('r', DATA_TABLES.map((name) => db.table(name)), (tx) => readDataset(tx));
}
