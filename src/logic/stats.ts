import type { LoggedSet } from './sets.ts';

/** Warm-ups never count towards records, charts, volume or estimates. */
export function workingSets(sets: readonly LoggedSet[]): LoggedSet[] {
  return sets.filter((set) => set.kind === 'working');
}

/** Epley: weight × (1 + reps / 30). For a single rep, the weight itself. */
export function estimateOneRepMax(weight: number, reps: number): number {
  return reps === 1 ? weight : weight * (1 + reps / 30);
}

export interface SetStats {
  topWeight: number;
  volume: number;
  oneRepMax: number;
}

/** Null when there were no working sets. */
export function setStats(sets: readonly LoggedSet[]): SetStats | null {
  const working = workingSets(sets);
  if (working.length === 0) return null;
  return {
    topWeight: Math.max(...working.map((set) => set.weight)),
    volume: totalVolume(sets),
    oneRepMax: Math.max(...working.map((set) => estimateOneRepMax(set.weight, set.reps))),
  };
}

export function totalVolume(sets: readonly LoggedSet[]): number {
  return workingSets(sets).reduce((sum, set) => sum + set.weight * set.reps, 0);
}
