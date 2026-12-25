import Dexie, { type EntityTable, type Transaction } from 'dexie';
import { SCHEMA, type SchemaVersion } from './migrations.ts';
import { startingData } from './seed.ts';
import {
  DATA_TABLES,
  type Dataset,
  type Exercise,
  type Session,
  type SessionExercise,
  type SetRow,
  type Setting,
  type Workout,
  type WorkoutExercise,
} from './types.ts';

export class GymDatabase extends Dexie {
  exercises!: EntityTable<Exercise, 'id'>;
  workouts!: EntityTable<Workout, 'id'>;
  workoutExercises!: EntityTable<WorkoutExercise, 'id'>;
  sessions!: EntityTable<Session, 'id'>;
  sessionExercises!: EntityTable<SessionExercise, 'id'>;
  sets!: EntityTable<SetRow, 'id'>;
  settings!: EntityTable<Setting, 'key'>;

  constructor(name = 'gym-log', schema: SchemaVersion[] = SCHEMA) {
    super(name);

    for (const { version, stores, migrate } of schema) {
      const step = this.version(version).stores(stores);
      if (migrate) {
        step.upgrade(async (tx) => {
          const migrated = migrate(await readDataset(tx));
          await writeDataset(tx, migrated);
        });
      }
    }

    // Dexie fires this only when it creates the database, so the starting
    // workouts appear once and never come back after being edited or deleted.
    this.on('populate', async (tx) => {
      const data = startingData(new Date());
      await tx.table('exercises').bulkAdd(data.exercises);
      await tx.table('workouts').bulkAdd(data.workouts);
      await tx.table('workoutExercises').bulkAdd(data.workoutExercises);
    });
  }
}

/** Reads every data table inside a transaction. */
export async function readDataset(tx: Transaction): Promise<Dataset> {
  const rows = await Promise.all(DATA_TABLES.map((name) => tx.table(name).toArray()));
  return Object.fromEntries(DATA_TABLES.map((name, i) => [name, rows[i]])) as unknown as Dataset;
}

/** Replaces every data table inside a transaction. If it throws, nothing changes. */
export async function writeDataset(tx: Transaction, data: Dataset): Promise<void> {
  for (const name of DATA_TABLES) {
    await tx.table(name).clear();
    await tx.table(name).bulkAdd(data[name]);
  }
}

export const db = new GymDatabase();
