/**
 * Everything the app stores.
 *
 * Timestamps are UTC ISO 8601 strings ("2026-12-25T18:05:00.000Z"), which also
 * sort correctly as text. They are only turned into local time for display.
 */

export type SetKind = 'warmup' | 'working';

/** Which earlier session counts as "last time". */
export type CompareScope = 'same-workout' | 'any-workout';

/** An exercise in the library. The id never changes, so history survives a rename. */
export interface Exercise {
  id: string;
  name: string;
  createdAt: string;
  /** Set when an exercise with history is removed: hidden, never deleted. */
  archivedAt: string | null;
}

export interface Workout {
  id: string;
  name: string;
  order: number;
  createdAt: string;
}

/** A place for an exercise in a workout. Editing these never touches past sessions. */
export interface WorkoutExercise {
  id: string;
  workoutId: string;
  exerciseId: string;
  order: number;
}

export interface Session {
  id: string;
  /** The workout may have been renamed or deleted since. */
  workoutId: string;
  /** Snapshot: the workout's name when the session started. */
  workoutName: string;
  status: 'active' | 'finished';
  startedAt: string;
  finishedAt: string | null;
}

export interface SessionExercise {
  id: string;
  sessionId: string;
  exerciseId: string;
  /** Snapshot: the exercise's name when the session started. */
  exerciseName: string;
  /** Snapshot: position in the workout when the session started, from 0. */
  order: number;
  /** The order it was actually done in, from 1. Null until a set is ticked. */
  performedOrder: number | null;
  skipped: boolean;
  note: string;
  /** Set when this exercise stood in for another one, for this session only. */
  swappedFrom: { exerciseId: string; exerciseName: string } | null;
}

export interface SetRow {
  id: string;
  sessionExerciseId: string;
  order: number;
  kind: SetKind;
  /** Kilograms. */
  weight: number | null;
  reps: number | null;
  /** When the set was ticked off. Null means it has not been done. */
  completedAt: string | null;
}

/** Small app settings. Not part of the workout data, and not in backups. */
export interface Setting {
  key: 'lastBackupAt' | 'compareScope';
  value: string;
}

/** A complete copy of the workout data: what a backup holds. */
export interface Dataset {
  exercises: Exercise[];
  workouts: Workout[];
  workoutExercises: WorkoutExercise[];
  sessions: Session[];
  sessionExercises: SessionExercise[];
  sets: SetRow[];
}

export const DATA_TABLES = [
  'exercises',
  'workouts',
  'workoutExercises',
  'sessions',
  'sessionExercises',
  'sets',
] as const satisfies ReadonlyArray<keyof Dataset>;
