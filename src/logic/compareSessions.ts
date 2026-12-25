import type { SessionDetail } from '../data/history.ts';
import { loggedSets, pairSets, type SetPair } from './sets.ts';

export interface ComparedSide {
  /** The order it was done in that day, from 1. Null if it was skipped. */
  performedOrder: number | null;
}

export interface ExerciseComparison {
  exerciseId: string;
  name: string;
  /** Null when that session did not include the exercise. */
  earlier: ComparedSide | null;
  later: ComparedSide | null;
  pairs: SetPair[];
}

/**
 * Compares two sessions exercise by exercise. Exercises are matched by id, so
 * neither the order they were done in nor a rename affects the result.
 */
export function compareSessions(earlier: SessionDetail, later: SessionDetail): ExerciseComparison[] {
  const before = new Map(earlier.exercises.map((item) => [item.entry.exerciseId, item]));
  const after = new Map(later.exercises.map((item) => [item.entry.exerciseId, item]));

  // The later session leads, then whatever was only in the earlier one.
  const ids = [...after.keys(), ...[...before.keys()].filter((id) => !after.has(id))];

  return ids.map((exerciseId) => {
    const a = before.get(exerciseId);
    const b = after.get(exerciseId);
    return {
      exerciseId,
      name: (b ?? a)!.entry.exerciseName,
      earlier: a ? { performedOrder: a.entry.performedOrder } : null,
      later: b ? { performedOrder: b.entry.performedOrder } : null,
      pairs: pairSets(loggedSets(a?.sets ?? []), loggedSets(b?.sets ?? [])),
    };
  });
}
