import Dexie from 'dexie';
import { beforeEach, expect, test } from 'vitest';
import { buildBackup, readBackup } from '../src/backup/backupFile.ts';
import { db, GymDatabase } from '../src/data/db.ts';
import { SCHEMA, type SchemaVersion } from '../src/data/migrations.ts';
import type { Dataset } from '../src/data/types.ts';
import { allData, freshDatabase, logSession } from './helpers.ts';

/*
 * These use the app's real schema plus a made-up next version, to prove that a
 * future update carries existing data over rather than wiping it.
 */

const next: SchemaVersion = {
  version: SCHEMA.at(-1)!.version + 1,
  stores: { exercises: 'id, name' },
  migrate: (data) => ({
    ...data,
    exercises: data.exercises.map((exercise) => ({ ...exercise, name: exercise.name.toUpperCase() })),
  }),
};

const upperCased = (data: Dataset): Dataset => next.migrate!(data);

beforeEach(async () => {
  await freshDatabase();
  await logSession('Push A', '2026-03-02T17:00:00.000Z', [['Pec deck', ['W40x10', '50x10']]]);
});

async function reopenWith(schema: SchemaVersion[]): Promise<GymDatabase> {
  db.close();
  const updated = new GymDatabase('gym-log', schema);
  await updated.open();
  return updated;
}

const read = async (database: Dexie): Promise<Dataset> => {
  const { DATA_TABLES } = await import('../src/data/types.ts');
  const rows = await Promise.all(DATA_TABLES.map((name) => database.table(name).toArray()));
  return Object.fromEntries(DATA_TABLES.map((name, i) => [name, rows[i]])) as unknown as Dataset;
};

test('updating the app keeps every row and applies the migration', async () => {
  const before = await allData();
  const updated = await reopenWith([...SCHEMA, next]);
  expect(updated.verno).toBe(next.version);
  expect(await read(updated)).toEqual(upperCased(before));
  updated.close();
});

test('if a migration fails, the update stops and the old data is intact', async () => {
  const before = await allData();
  const broken: SchemaVersion = {
    ...next,
    migrate: () => {
      throw new Error('bug in the migration');
    },
  };
  await expect(reopenWith([...SCHEMA, broken])).rejects.toThrow();
  const original = await reopenWith(SCHEMA);
  expect(await read(original)).toEqual(before);
  original.close();
});

test('updating never adds the starting workouts again', async () => {
  await db.workouts.clear();
  const updated = await reopenWith([...SCHEMA, next]);
  expect(await updated.workouts.count()).toBe(0);
  updated.close();
});

test('a backup from an older version is migrated the same way on import', async () => {
  const data = await allData();
  const old = JSON.stringify(buildBackup(data, new Date('2026-03-03T00:00:00.000Z')));
  expect(readBackup(old, [...SCHEMA, next]).data).toEqual(upperCased(data));
});
