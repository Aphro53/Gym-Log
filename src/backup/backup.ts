import { db, readDataset, writeDataset } from '../data/db.ts';
import { DATA_TABLES, type Dataset } from '../data/types.ts';
import { formatTime, localDate } from '../logic/dates.ts';
import { buildBackup, type BackupContents } from './backupFile.ts';
import { setsToCsv } from './csv.ts';

const dataTables = () => DATA_TABLES.map((name) => db.table(name));

/** Reads all tables at one moment, so the copy is consistent. */
export async function readAllData(): Promise<Dataset> {
  return db.transaction('r', dataTables(), (tx) => readDataset(tx));
}

/** "gym-log-2026-12-25-1805.json" */
function fileName(now: Date, extension: string): string {
  const iso = now.toISOString();
  return `gym-log-${localDate(iso)}-${formatTime(iso).replace(':', '')}.${extension}`;
}

export async function createBackupFile(now = new Date()): Promise<File> {
  const backup = buildBackup(await readAllData(), now);
  return new File([JSON.stringify(backup)], fileName(now, 'json'), { type: 'application/json' });
}

export async function createCsvFile(now = new Date()): Promise<File> {
  return new File([setsToCsv(await readAllData())], fileName(now, 'csv'), { type: 'text/csv' });
}

/**
 * Replaces all data with a checked backup, in one transaction. If any part
 * fails, the database rolls back and keeps what it had.
 */
export async function restoreBackup({ data, exportedAt }: BackupContents): Promise<void> {
  await db.transaction('rw', [...dataTables(), db.settings], async (tx) => {
    await writeDataset(tx, data);
    // The phone now holds exactly what the file holds, so that is the last backup.
    await db.settings.put({ key: 'lastBackupAt', value: exportedAt });
  });
}
