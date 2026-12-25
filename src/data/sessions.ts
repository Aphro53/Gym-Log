import { defaultSetCounts, type SetCounts } from '../logic/setCounts.ts';
import { db } from './db.ts';
import { UserError } from './errors.ts';
import { findLastTime, getActiveSession } from './history.ts';
import { newId } from './ids.ts';
import { getCompareScope } from './settings.ts';
import type { Session, SessionExercise, SetKind, SetRow } from './types.ts';

const SESSION_TABLES = [db.sessions, db.sessionExercises, db.sets];

function blankSets(sessionExerciseId: string, counts: SetCounts): SetRow[] {
  const kinds: SetKind[] = [
    ...Array<SetKind>(counts.warmup).fill('warmup'),
    ...Array<SetKind>(counts.working).fill('working'),
  ];
  return kinds.map((kind, order) => ({
    id: newId(),
    sessionExerciseId,
    order,
    kind,
    weight: null,
    reps: null,
    completedAt: null,
  }));
}

/**
 * Starts a session: copies the workout's name, exercise names and order into
 * it, and lays out blank sets. If this workout is already in progress, returns
 * that session instead, so a double tap cannot start two.
 */
export async function startSession(workoutId: string, now = new Date()): Promise<string> {
  const tables = [db.workouts, db.workoutExercises, db.exercises, db.settings, ...SESSION_TABLES];
  return db.transaction('rw', tables, async () => {
    const active = await getActiveSession();
    if (active?.workoutId === workoutId) return active.id;
    if (active) throw new UserError(`${active.workoutName} is still in progress.`);

    const workout = await db.workouts.get(workoutId);
    const places = await db.workoutExercises.where('workoutId').equals(workoutId).sortBy('order');
    if (!workout || places.length === 0) throw new UserError('Add an exercise to this workout first.');

    const session: Session = {
      id: newId(),
      workoutId,
      workoutName: workout.name,
      status: 'active',
      startedAt: now.toISOString(),
      finishedAt: null,
    };
    const scope = await getCompareScope();
    const exercises = await db.exercises.bulkGet(places.map((place) => place.exerciseId));
    const entries: SessionExercise[] = [];
    const sets: SetRow[] = [];

    for (const [order, exercise] of exercises.entries()) {
      if (!exercise) continue;
      const entry: SessionExercise = {
        id: newId(),
        sessionId: session.id,
        exerciseId: exercise.id,
        exerciseName: exercise.name,
        order,
        performedOrder: null,
        skipped: false,
        note: '',
        swappedFrom: null,
      };
      const last = await findLastTime({ exerciseId: exercise.id, workoutId, before: session.startedAt, scope });
      entries.push(entry);
      sets.push(...blankSets(entry.id, defaultSetCounts(last?.sets ?? null, order === 0)));
    }

    await db.sessions.add(session);
    await db.sessionExercises.bulkAdd(entries);
    await db.sets.bulkAdd(sets);
    return session.id;
  });
}

/** Saves what is typed so far. A ticked set always keeps both of its numbers. */
export async function updateSet(
  setId: string,
  change: Partial<Pick<SetRow, 'weight' | 'reps'>>,
): Promise<void> {
  await db.sets
    .where('id')
    .equals(setId)
    .modify((set) => {
      const next = { ...set, ...change };
      if (set.completedAt !== null && (next.weight === null || next.reps === null)) return;
      Object.assign(set, change);
    });
}

/** Ticks a set off with the numbers on screen, and notes when its exercise was first done. */
export async function completeSet(
  setId: string,
  values: { weight: number; reps: number },
  now = new Date(),
): Promise<void> {
  await db.transaction('rw', SESSION_TABLES, async () => {
    const set = await db.sets.get(setId);
    const entry = set && (await db.sessionExercises.get(set.sessionExerciseId));
    const session = entry && (await db.sessions.get(entry.sessionId));
    if (!session) return;
    // A set added while editing an old session belongs to that day, not today.
    const completedAt = session.finishedAt ?? now.toISOString();
    await db.sets.update(setId, { ...values, completedAt });
    if (entry.performedOrder === null) {
      const entries = await db.sessionExercises.where('sessionId').equals(session.id).toArray();
      const latest = Math.max(...entries.map((other) => other.performedOrder ?? 0));
      await db.sessionExercises.update(entry.id, { performedOrder: latest + 1, skipped: false });
    }
  });
}

export async function uncompleteSet(setId: string): Promise<void> {
  await db.transaction('rw', SESSION_TABLES, async () => {
    const set = await db.sets.get(setId);
    if (!set) return;
    await db.sets.update(setId, { completedAt: null });
    await clearOrderIfUndone(set.sessionExerciseId);
  });
}

/** An exercise with no ticked sets has not been done, so it has no place in the order. */
async function clearOrderIfUndone(entryId: string): Promise<void> {
  const sets = await db.sets.where('sessionExerciseId').equals(entryId).toArray();
  if (sets.every((set) => set.completedAt === null)) {
    await db.sessionExercises.update(entryId, { performedOrder: null });
  }
}

async function saveSetOrder(sets: SetRow[]): Promise<void> {
  await db.sets.bulkPut(sets.map((set, order) => ({ ...set, order })));
}

/** Adds a blank set: warm-ups go after the last warm-up, working sets at the end. */
export async function addSet(entryId: string, kind: SetKind): Promise<void> {
  await db.transaction('rw', db.sets, async () => {
    const sets = await db.sets.where('sessionExerciseId').equals(entryId).sortBy('order');
    const index = kind === 'warmup' ? sets.findLastIndex((set) => set.kind === 'warmup') + 1 : sets.length;
    const added = blankSets(entryId, { warmup: 0, working: 0, [kind]: 1 });
    await saveSetOrder(sets.toSpliced(index, 0, ...added));
  });
}

export async function removeSet(setId: string): Promise<void> {
  await db.transaction('rw', SESSION_TABLES, async () => {
    const set = await db.sets.get(setId);
    if (!set) return;
    await db.sets.delete(setId);
    await saveSetOrder(await db.sets.where('sessionExerciseId').equals(set.sessionExerciseId).sortBy('order'));
    await clearOrderIfUndone(set.sessionExerciseId);
  });
}

export async function setSetKind(setId: string, kind: SetKind): Promise<void> {
  await db.sets.update(setId, { kind });
}

export async function setNote(entryId: string, note: string): Promise<void> {
  await db.sessionExercises.update(entryId, { note });
}

export async function setSkipped(entryId: string, skipped: boolean): Promise<void> {
  await db.sessionExercises.update(entryId, { skipped });
}

/**
 * Swaps in another exercise for this session only; the workout is untouched.
 * If some sets were already ticked, they stay under the original exercise and
 * the new one is added alongside it. Returns the entry to carry on with.
 */
export async function swapExercise(entryId: string, exerciseId: string): Promise<string> {
  const tables = [db.exercises, db.settings, ...SESSION_TABLES];
  return db.transaction('rw', tables, async () => {
    const entry = await db.sessionExercises.get(entryId);
    const session = entry && (await db.sessions.get(entry.sessionId));
    const exercise = await db.exercises.get(exerciseId);
    if (!session || !exercise) throw new UserError('That exercise is no longer available.');
    const taken = await db.sessionExercises.where({ sessionId: session.id, exerciseId }).first();
    if (taken) throw new UserError(`${exercise.name} is already in this session.`);

    const last = await findLastTime({
      exerciseId,
      workoutId: session.workoutId,
      before: session.startedAt,
      scope: await getCompareScope(),
    });
    const counts = defaultSetCounts(last?.sets ?? null, entry.order === 0);
    const original = entry.swappedFrom ?? { exerciseId: entry.exerciseId, exerciseName: entry.exerciseName };
    const replacement = {
      exerciseId,
      exerciseName: exercise.name,
      swappedFrom: original.exerciseId === exerciseId ? null : original,
    };

    const sets = await db.sets.where('sessionExerciseId').equals(entryId).toArray();
    const undone = sets.filter((set) => set.completedAt === null).map((set) => set.id);
    await db.sets.bulkDelete(undone);

    if (undone.length === sets.length) {
      await db.sessionExercises.update(entryId, { ...replacement, skipped: false });
      await db.sets.bulkAdd(blankSets(entryId, counts));
      return entryId;
    }
    const added: SessionExercise = {
      ...entry,
      ...replacement,
      id: newId(),
      performedOrder: null,
      note: '',
    };
    await db.sessionExercises.add(added);
    await db.sets.bulkAdd(blankSets(added.id, counts));
    return added.id;
  });
}

/**
 * Drops sets that were never ticked, marks exercises with nothing done as
 * skipped, and renumbers the order performed from 1 with no gaps.
 */
export async function tidySession(sessionId: string): Promise<void> {
  await db.transaction('rw', SESSION_TABLES, async () => {
    const entries = await db.sessionExercises.where('sessionId').equals(sessionId).toArray();
    const sets = await db.sets
      .where('sessionExerciseId')
      .anyOf(entries.map((entry) => entry.id))
      .toArray();
    await db.sets.bulkDelete(sets.filter((set) => set.completedAt === null).map((set) => set.id));

    const done = new Set(sets.filter((set) => set.completedAt !== null).map((set) => set.sessionExerciseId));
    const inOrder = entries
      .filter((entry) => done.has(entry.id))
      .sort((a, b) => (a.performedOrder ?? Infinity) - (b.performedOrder ?? Infinity));
    await db.sessionExercises.bulkPut(
      entries.map((entry) => ({
        ...entry,
        skipped: !done.has(entry.id),
        performedOrder: done.has(entry.id) ? inOrder.indexOf(entry) + 1 : null,
      })),
    );
  });
}

export async function finishSession(sessionId: string, finishedAt: string): Promise<void> {
  await db.transaction('rw', SESSION_TABLES, async () => {
    await tidySession(sessionId);
    await db.sessions.update(sessionId, { status: 'finished', finishedAt });
  });
}

export async function setSessionTimes(sessionId: string, startedAt: string, finishedAt: string): Promise<void> {
  await db.sessions.update(sessionId, { startedAt, finishedAt });
}

/** Deletes one session and everything logged in it. */
export async function deleteSession(sessionId: string): Promise<void> {
  await db.transaction('rw', SESSION_TABLES, async () => {
    const entryIds = await db.sessionExercises.where('sessionId').equals(sessionId).primaryKeys();
    await db.sets.where('sessionExerciseId').anyOf(entryIds).delete();
    await db.sessionExercises.bulkDelete(entryIds);
    await db.sessions.delete(sessionId);
  });
}
