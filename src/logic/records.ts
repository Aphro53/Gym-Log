import type { LoggedSet } from './sets.ts';
import { estimateOneRepMax, workingSets } from './stats.ts';

/** Ignores rounding noise, so 60 × 10 and 80 × 1 count as the same estimate. */
const beats = (a: number, b: number): boolean => a - b > 1e-6;

export interface RecordSource {
  sessionId: string;
  startedAt: string;
  sets: readonly LoggedSet[];
}

export interface RecordSet {
  weight: number;
  reps: number;
  sessionId: string;
  startedAt: string;
}

export interface PersonalRecords {
  heaviest: RecordSet | null;
  oneRepMax: (RecordSet & { estimate: number }) | null;
  /** The most reps done at each weight ever used, heaviest first. */
  repsAtWeight: RecordSet[];
}

/**
 * Personal records over working sets only. Matching a record does not replace
 * it, so each one keeps the date it was first set.
 */
export function personalRecords(history: readonly RecordSource[]): PersonalRecords {
  let heaviest: PersonalRecords['heaviest'] = null;
  let oneRepMax: PersonalRecords['oneRepMax'] = null;
  const repsAtWeight = new Map<number, RecordSet>();

  const oldestFirst = [...history].sort((a, b) => (a.startedAt < b.startedAt ? -1 : 1));
  for (const { sessionId, startedAt, sets } of oldestFirst) {
    for (const { weight, reps } of workingSets(sets)) {
      const set: RecordSet = { weight, reps, sessionId, startedAt };

      const best = repsAtWeight.get(weight);
      if (!best || reps > best.reps) repsAtWeight.set(weight, set);

      // Bodyweight sets are logged as 0 kg, which is not a weight record.
      if (weight === 0) continue;

      if (!heaviest || weight > heaviest.weight || (weight === heaviest.weight && reps > heaviest.reps)) {
        heaviest = set;
      }
      const estimate = estimateOneRepMax(weight, reps);
      if (!oneRepMax || beats(estimate, oneRepMax.estimate)) oneRepMax = { ...set, estimate };
    }
  }

  return {
    heaviest,
    oneRepMax,
    repsAtWeight: [...repsAtWeight.values()].sort((a, b) => b.weight - a.weight),
  };
}

export type NewRecord =
  | { kind: 'heaviest'; weight: number }
  | { kind: 'one-rep-max'; estimate: number }
  | { kind: 'reps-at-weight'; weight: number; reps: number };

/**
 * Records broken by these sets, given the records that stood before them. A
 * first-ever session sets no records: there was nothing to beat.
 */
export function newRecords(before: PersonalRecords, sets: readonly LoggedSet[]): NewRecord[] {
  const now = personalRecords([{ sessionId: '', startedAt: '', sets }]);
  const records: NewRecord[] = [];

  if (before.heaviest && now.heaviest && now.heaviest.weight > before.heaviest.weight) {
    records.push({ kind: 'heaviest', weight: now.heaviest.weight });
  }
  if (before.oneRepMax && now.oneRepMax && beats(now.oneRepMax.estimate, before.oneRepMax.estimate)) {
    records.push({ kind: 'one-rep-max', estimate: now.oneRepMax.estimate });
  }
  for (const { weight, reps } of now.repsAtWeight) {
    const previous = before.repsAtWeight.find((record) => record.weight === weight);
    if (previous && reps > previous.reps) records.push({ kind: 'reps-at-weight', weight, reps });
  }
  return records;
}
