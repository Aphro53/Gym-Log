import type { SetKind, SetRow } from '../data/types.ts';

/** A set that was done, with both numbers filled in. */
export interface LoggedSet {
  kind: SetKind;
  weight: number;
  reps: number;
}

export type Mark = 'better' | 'worse' | 'same' | 'mixed';

/** Keeps only the sets that were ticked off, in order. */
export function loggedSets(rows: readonly SetRow[]): LoggedSet[] {
  return [...rows]
    .sort((a, b) => a.order - b.order)
    .flatMap(({ kind, weight, reps, completedAt }) =>
      completedAt !== null && weight !== null && reps !== null ? [{ kind, weight, reps }] : [],
    );
}

/**
 * Better: one number is higher and the other is not lower.
 * Worse: one number is lower and the other is not higher.
 * Mixed: one went up and the other went down.
 */
export function compareSet(
  now: { weight: number; reps: number },
  last: { weight: number; reps: number },
): Mark {
  const weight = Math.sign(now.weight - last.weight);
  const reps = Math.sign(now.reps - last.reps);
  if (weight === 0 && reps === 0) return 'same';
  if (weight >= 0 && reps >= 0) return 'better';
  if (weight <= 0 && reps <= 0) return 'worse';
  return 'mixed';
}

/**
 * Numbers warm-ups and working sets separately, each from 1. An extra warm-up
 * therefore never shifts which working sets get compared.
 */
export function numberSets<T extends { kind: SetKind }>(sets: readonly T[]): Array<{ set: T; number: number }> {
  const counts: Record<SetKind, number> = { warmup: 0, working: 0 };
  return sets.map((set) => ({ set, number: ++counts[set.kind] }));
}

/** The set of this kind with this number, if there was one. */
export function findSet(sets: readonly LoggedSet[], kind: SetKind, number: number): LoggedSet | null {
  return sets.filter((set) => set.kind === kind)[number - 1] ?? null;
}

export interface SetPair {
  kind: SetKind;
  number: number;
  earlier: LoggedSet | null;
  later: LoggedSet | null;
  /** Null when the set exists on one side only. */
  mark: Mark | null;
}

/** Lines up two lists of sets: warm-ups with warm-ups, working sets with working sets. */
export function pairSets(earlier: readonly LoggedSet[], later: readonly LoggedSet[]): SetPair[] {
  return (['warmup', 'working'] as const).flatMap((kind) => {
    const before = earlier.filter((set) => set.kind === kind);
    const after = later.filter((set) => set.kind === kind);
    return Array.from({ length: Math.max(before.length, after.length) }, (_, i) => {
      const a = before[i] ?? null;
      const b = after[i] ?? null;
      return { kind, number: i + 1, earlier: a, later: b, mark: a && b ? compareSet(b, a) : null };
    });
  });
}

/** "W1" for the first warm-up, "1" for the first working set. */
export function setLabel(kind: SetKind, number: number): string {
  return kind === 'warmup' ? `W${number}` : String(number);
}

/** The spoken version of a label, for screen readers. */
export function setName(kind: SetKind, number: number): string {
  return kind === 'warmup' ? `Warm-up set ${number}` : `Working set ${number}`;
}
