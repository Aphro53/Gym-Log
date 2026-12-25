import type { Dataset } from './types.ts';

/**
 * One step in the life of the database.
 *
 * `migrate` turns the previous version's data into this version's. It runs in
 * two places: when the app opens an older database on the phone, and when an
 * older backup file is imported. Writing it once keeps the two in step.
 */
export interface SchemaVersion {
  version: number;
  /** Dexie index definitions, for the tables that changed. */
  stores: Record<string, string | null>;
  /** Omit when only indexes changed. */
  migrate?: (data: Dataset) => Dataset;
}

/**
 * To change the schema: add an entry with the next version number. Never edit
 * or remove an entry that has shipped, because phones still hold that version.
 *
 * Dexie runs every missing step in one transaction, so if a step throws, the
 * database stays exactly as it was.
 */
export const SCHEMA: SchemaVersion[] = [
  {
    version: 1,
    stores: {
      exercises: 'id',
      workouts: 'id',
      workoutExercises: 'id, workoutId, exerciseId, &[workoutId+exerciseId]',
      sessions: 'id, status, workoutId, startedAt',
      sessionExercises: 'id, sessionId, exerciseId, &[sessionId+exerciseId]',
      sets: 'id, sessionExerciseId',
      settings: 'key',
    },
  },
];

export function latestVersion(schema: SchemaVersion[] = SCHEMA): number {
  return schema[schema.length - 1]!.version;
}

/** Brings data written by schema `from` up to the latest version. */
export function migrateDataset(data: Dataset, from: number, schema: SchemaVersion[] = SCHEMA): Dataset {
  return schema
    .filter((step) => step.version > from)
    .reduce((current, step) => (step.migrate ? step.migrate(current) : current), data);
}
