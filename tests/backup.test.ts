import { beforeEach, describe, expect, test } from 'vitest';
import { createBackupFile, createCsvFile, restoreBackup } from '../src/backup/backup.ts';
import { readBackup } from '../src/backup/backupFile.ts';
import { db } from '../src/data/db.ts';
import { renameExercise } from '../src/data/exercises.ts';
import { getLastBackupAt } from '../src/data/settings.ts';
import { setNote, startSession, swapExercise } from '../src/data/sessions.ts';
import { deleteWorkout } from '../src/data/workouts.ts';
import type { Dataset } from '../src/data/types.ts';
import { allData, entryFor, exerciseId, freshDatabase, logSession, workoutId } from './helpers.ts';

beforeEach(freshDatabase);

const NOW = new Date('2026-04-01T12:00:00.000Z');

/** A database using every feature a backup has to carry. */
async function fillDatabase(): Promise<void> {
  const first = await logSession('Push A', '2026-03-02T17:00:00.000Z', [
    ['Pec deck', ['50x10', '52.5x8']],
    ['Incline chest press', ['W40x10', '60x8']],
  ]);
  await setNote((await entryFor(first, 'Pec deck')).entry.id, 'Seat 4, "slow" negatives\nגב ישר');
  await logSession('Pull A', '2026-03-04T17:00:00.000Z', [['Wrist curl (palm-up)', ['12x15']]]);
  await renameExercise(await exerciseId('Pec deck'), 'Pec fly machine');
  await deleteWorkout(await workoutId('Pull A'));
  const open = await startSession(await workoutId('Push B'), new Date('2026-03-30T17:00:00.000Z'));
  await swapExercise((await entryFor(open, 'Cable flies')).entry.id, await exerciseId('Pec fly machine'));
}

type Json = { app: string; schemaVersion: number; exportedAt: string; data: Record<keyof Dataset, any[]> };

async function backupText(change?: (backup: Json) => void): Promise<string> {
  const text = await (await createBackupFile(NOW)).text();
  if (!change) return text;
  const json = JSON.parse(text) as Json;
  change(json);
  return JSON.stringify(json);
}

describe('backup round trip', () => {
  test('exporting, wiping and importing brings back exactly the same data', async () => {
    await fillDatabase();
    const before = await allData();
    const text = await backupText();

    await freshDatabase();
    expect(await allData()).not.toEqual(before);
    await restoreBackup(readBackup(text));

    expect(await allData()).toEqual(before);
    expect(await backupText()).toBe(text);
    expect(await getLastBackupAt()).toBe(NOW.toISOString());
  });

  test('importing replaces what was there instead of merging', async () => {
    const empty = await backupText();
    await fillDatabase();
    await restoreBackup(readBackup(empty));
    expect(await db.sessions.count()).toBe(0);
    expect(await db.sets.count()).toBe(0);
    expect(await db.workouts.count()).toBe(4);
  });

  test('the preview describes what is in the file', async () => {
    await fillDatabase();
    const { exportedAt, summary } = readBackup(await backupText());
    expect(exportedAt).toBe(NOW.toISOString());
    expect(summary).toEqual({
      workouts: 3,
      exercises: 17,
      sessions: 2,
      sets: 5,
      firstSession: '2026-03-02T17:00:00.000Z',
      lastSession: '2026-03-04T17:00:00.000Z',
    });
  });

  test('the file is JSON, named by date and time', async () => {
    const file = await createBackupFile(NOW);
    expect(file.name).toBe('gym-log-2026-04-01-0800.json');
    expect(file.type).toBe('application/json');
  });
});

describe('a bad file leaves existing data untouched', () => {
  const badFiles: Array<[name: string, change: (backup: Json) => void, message: string]> = [
    ['another app', (b) => (b.app = 'other'), 'This is not a Gym Log backup.'],
    ['a newer version', (b) => (b.schemaVersion = 99), 'newer version of Gym Log'],
    ['a missing table', (b) => delete (b.data as Partial<Json['data']>).sets, 'sets is missing'],
    ['a wrong type', (b) => (b.data.sets[1].weight = '60'), 'sets, row 2: weight'],
    ['a negative weight', (b) => (b.data.sets[0].weight = -5), 'sets, row 1: weight'],
    ['a missing field', (b) => delete b.data.sessions[0].startedAt, 'sessions, row 1: startedAt'],
    ['a local-time date', (b) => (b.data.sessions[0].startedAt = '2026-03-02 17:00'), 'sessions, row 1: startedAt'],
    ['an unknown set kind', (b) => (b.data.sets[0].kind = 'drop'), 'sets, row 1: kind'],
    ['repeated ids', (b) => (b.data.sets[1].id = b.data.sets[0].id), 'sets has repeated ids'],
    ['sets without a session', (b) => b.data.sessionExercises.splice(0), 'a set belongs to no session'],
    ['a missing exercise', (b) => b.data.exercises.splice(0), 'points to something that is missing'],
    ['a ticked set without reps', (b) => (b.data.sets.find((s) => s.completedAt).reps = null), 'no weight or reps'],
    [
      'two unfinished sessions',
      (b) => b.data.sessions.forEach((s) => Object.assign(s, { status: 'active', finishedAt: null })),
      'more than one session is unfinished',
    ],
  ];

  test.each(badFiles)('%s', async (_name, change, message) => {
    await fillDatabase();
    const before = await allData();
    const text = await backupText(change);
    expect(() => readBackup(text)).toThrow(message);
    expect(await allData()).toEqual(before);
  });

  test('files that are not JSON, or not an object', () => {
    for (const text of ['', 'hello', '[]', 'null', '42', '{"app":"gym-log"']) {
      expect(() => readBackup(text), text).toThrow('This is not a Gym Log backup.');
    }
  });

  test('if writing fails half-way, everything rolls back', async () => {
    await fillDatabase();
    const before = await allData();
    const contents = readBackup(await backupText());
    // Get past the checks, then fail on the very last row of the last table.
    contents.data.sets.push({ ...contents.data.sets[0]! });
    await expect(restoreBackup(contents)).rejects.toThrow();
    expect(await allData()).toEqual(before);
    expect(await getLastBackupAt()).toBeNull();
  });
});

describe('CSV export', () => {
  test('one line per completed set, in the order performed, with awkward text quoted', async () => {
    await fillDatabase();
    const file = await createCsvFile(NOW);
    const text = await file.text();
    const [header, ...lines] = text.trimEnd().split('\r\n');

    expect(file.name).toBe('gym-log-2026-04-01-0800.csv');
    expect(header).toBe(
      'date,start_time,workout,exercise,order_done,set_type,set_number,weight_kg,reps,note,started_at_utc,session_id,exercise_id',
    );
    expect(lines).toHaveLength(5);
    expect(lines[0]).toMatch(/^2026-03-02,12:00,Push A,Pec deck,1,working,1,50,10,"Seat 4, ""slow"" negatives\nגב ישר",/);
    expect(lines[1]).toMatch(/^2026-03-02,12:00,Push A,Pec deck,1,working,2,52\.5,8,/);
    expect(lines[2]).toMatch(/^2026-03-02,12:00,Push A,Incline chest press,2,warm-up,1,40,10,,/);
    expect(lines[3]).toMatch(/^2026-03-02,12:00,Push A,Incline chest press,2,working,1,60,8,,/);
    expect(lines[4]).toMatch(/^2026-03-04,12:00,Pull A,Wrist curl \(palm-up\),1,working,1,12,15,,/);
  });

  test('starts with a byte order mark so Excel reads it as UTF-8', async () => {
    const bytes = new Uint8Array(await (await createCsvFile(NOW)).arrayBuffer());
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
  });
});
