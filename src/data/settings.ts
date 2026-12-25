import { db } from './db.ts';
import type { CompareScope } from './types.ts';

export async function getLastBackupAt(): Promise<string | null> {
  return (await db.settings.get('lastBackupAt'))?.value ?? null;
}

export async function setLastBackupAt(iso: string): Promise<void> {
  await db.settings.put({ key: 'lastBackupAt', value: iso });
}

/** Defaults to the same workout until the toggle on the logging screen is used. */
export async function getCompareScope(): Promise<CompareScope> {
  const stored = (await db.settings.get('compareScope'))?.value;
  return stored === 'any-workout' ? 'any-workout' : 'same-workout';
}

export async function setCompareScope(scope: CompareScope): Promise<void> {
  await db.settings.put({ key: 'compareScope', value: scope });
}
