import { calendarDaysBetween } from './dates.ts';

const REMIND_AFTER_DAYS = 14;
const REMIND_AFTER_SESSIONS = 8;

export interface BackupStatus {
  due: boolean;
  /** Sessions finished since the last backup, or ever if there has been none. */
  sessionsSince: number;
}

/**
 * A backup is due 14 days or 8 sessions after the last one, whichever comes
 * first. Before the first backup, the clock starts at the first session.
 */
export function backupStatus(
  lastBackupAt: string | null,
  finishedAt: readonly string[],
  now = new Date(),
): BackupStatus {
  const since = lastBackupAt === null ? finishedAt : finishedAt.filter((iso) => iso > lastBackupAt);
  const start = lastBackupAt ?? finishedAt.reduce<string | null>((min, iso) => (min && min < iso ? min : iso), null);
  if (start === null) return { due: false, sessionsSince: 0 };
  return {
    due: since.length >= REMIND_AFTER_SESSIONS || calendarDaysBetween(start, now) >= REMIND_AFTER_DAYS,
    sessionsSince: since.length,
  };
}
