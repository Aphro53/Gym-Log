import type { SetKind } from '../data/types.ts';
import type { LoggedSet } from './sets.ts';

export type SetCounts = Record<SetKind, number>;

const WORKING_SETS = 3;

/**
 * How many sets to lay out for an exercise. Only a starting point: any set can
 * be added, removed or switched between warm-up and working.
 *
 * With history, repeat last time's counts. Without it, the first exercise in
 * the workout's saved order gets a warm-up and three working sets, and every
 * other exercise gets three working sets.
 */
export function defaultSetCounts(lastSets: readonly LoggedSet[] | null, isFirstInWorkout: boolean): SetCounts {
  if (!lastSets || lastSets.length === 0) {
    return { warmup: isFirstInWorkout ? 1 : 0, working: WORKING_SETS };
  }
  const warmup = lastSets.filter((set) => set.kind === 'warmup').length;
  // Stopping after the warm-up is not a plan to do no working sets next time.
  return { warmup, working: lastSets.length - warmup || WORKING_SETS };
}
