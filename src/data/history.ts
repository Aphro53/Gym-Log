import { loggedSets, type LoggedSet } from '../logic/sets.ts';
import { db } from './db.ts';
import type { CompareScope, Session, SessionExercise, SetRow } from './types.ts';

export interface SessionExerciseDetail {
  entry: SessionExercise;
  sets: SetRow[];
}

export interface SessionDetail {
  session: Session;
  exercises: SessionExerciseDetail[];
}

/** The workout's saved order. A swapped-in exercise shares its original's place and follows it. */
export function byPlannedOrder(a: SessionExerciseDetail, b: SessionExerciseDetail): number {
  return a.entry.order - b.entry.order || Number(a.entry.swappedFrom !== null) - Number(b.entry.swappedFrom !== null);
}

/** The order things were actually done in, with anything skipped at the end. */
export function byPerformedOrder(a: SessionExerciseDetail, b: SessionExerciseDetail): number {
  const first = a.entry.performedOrder ?? Infinity;
  const second = b.entry.performedOrder ?? Infinity;
  return first === second ? byPlannedOrder(a, b) : first - second;
}

/**
 * The sets of each entry, in order. One request per entry looks wasteful, but
 * Safari answers those ten times faster than a single `anyOf` query, which
 * steps through the rows one by one.
 */
function getSets(entries: readonly SessionExercise[]): Promise<SetRow[][]> {
  return Promise.all(entries.map(({ id }) => db.sets.where('sessionExerciseId').equals(id).sortBy('order')));
}

/** One session with its exercises and sets, or null if it does not exist. */
export async function getSessionDetail(sessionId: string): Promise<SessionDetail | null> {
  const session = await db.sessions.get(sessionId);
  if (!session) return null;
  const entries = await db.sessionExercises.where('sessionId').equals(sessionId).toArray();
  const sets = await getSets(entries);
  const exercises = entries.map((entry, i) => ({ entry, sets: sets[i]! }));
  return {
    session,
    exercises: exercises.sort(session.status === 'active' ? byPlannedOrder : byPerformedOrder),
  };
}

/** True once anything has been entered or changed, so that dropping the session would lose it. */
export function hasEntries(exercises: readonly SessionExerciseDetail[]): boolean {
  return exercises.some(
    ({ entry, sets }) =>
      entry.note !== '' ||
      entry.skipped ||
      entry.swappedFrom !== null ||
      sets.some((set) => set.weight !== null || set.reps !== null),
  );
}

/** The unfinished session, if there is one. There is never more than one. */
export async function getActiveSession(): Promise<Session | null> {
  return (await db.sessions.where('status').equals('active').first()) ?? null;
}

/** Finished sessions, newest first. */
export async function getFinishedSessions(workoutId?: string): Promise<Session[]> {
  const sessions = await db.sessions.where('status').equals('finished').toArray();
  return sessions
    .filter((session) => workoutId === undefined || session.workoutId === workoutId)
    .sort((a, b) => (a.startedAt < b.startedAt ? 1 : -1));
}

/** What was done for one exercise in one finished session. */
export interface Performance {
  sessionId: string;
  workoutId: string;
  workoutName: string;
  startedAt: string;
  note: string;
  sets: LoggedSet[];
}

interface PastEntry {
  entry: SessionExercise;
  session: Session;
}

/** Finished sessions that include the exercise, newest first. Always looked up by id. */
async function getPastEntries(exerciseId: string): Promise<PastEntry[]> {
  const [entries, sessions] = await Promise.all([
    db.sessionExercises.where('exerciseId').equals(exerciseId).toArray(),
    getFinishedSessions(),
  ]);
  const byId = new Map(sessions.map((session) => [session.id, session]));
  return entries
    .flatMap((entry) => {
      const session = byId.get(entry.sessionId);
      return session ? [{ entry, session }] : [];
    })
    .sort((a, b) => (a.session.startedAt < b.session.startedAt ? 1 : -1));
}

function toPerformance({ entry, session }: PastEntry, rows: SetRow[]): Performance {
  return {
    sessionId: session.id,
    workoutId: session.workoutId,
    workoutName: session.workoutName,
    startedAt: session.startedAt,
    note: entry.note,
    sets: loggedSets(rows),
  };
}

/** Everything done for an exercise, newest first, leaving out sessions where it was skipped. */
export async function getExerciseHistory(exerciseId: string): Promise<Performance[]> {
  const past = await getPastEntries(exerciseId);
  const sets = await getSets(past.map(({ entry }) => entry));
  return past
    .map((item, i) => toPerformance(item, sets[i]!))
    .filter((performance) => performance.sets.length > 0);
}

export interface LastTime extends Performance {
  /** True when this workout has no history for the exercise, so another workout's is used. */
  isFallback: boolean;
}

export interface LastTimeQuery {
  exerciseId: string;
  workoutId: string;
  /** Only sessions that started before this moment count. */
  before: string;
  scope: CompareScope;
}

/**
 * Finds what was done "last time": the most recent earlier session of the same
 * workout in which this exercise was actually done. If that workout has none,
 * it falls back to any workout and says so.
 */
export async function findLastTime({ exerciseId, workoutId, before, scope }: LastTimeQuery): Promise<LastTime | null> {
  const past = (await getPastEntries(exerciseId)).filter(({ session }) => session.startedAt < before);
  const candidates =
    scope === 'any-workout'
      ? past
      : [
          ...past.filter(({ session }) => session.workoutId === workoutId),
          ...past.filter(({ session }) => session.workoutId !== workoutId),
        ];

  for (const candidate of candidates) {
    const [sets] = await getSets([candidate.entry]);
    const performance = toPerformance(candidate, sets!);
    if (performance.sets.length > 0) {
      return {
        ...performance,
        isFallback: scope === 'same-workout' && performance.workoutId !== workoutId,
      };
    }
  }
  return null;
}
