import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState, type ChangeEvent } from 'react';
import { save } from '../app/save.ts';
import { createBackupFile, createCsvFile, restoreBackup } from '../backup/backup.ts';
import { readBackup, type BackupContents } from '../backup/backupFile.ts';
import { shareFile } from '../backup/shareFile.ts';
import { db } from '../data/db.ts';
import { UserError } from '../data/errors.ts';
import { getActiveSession, getFinishedSessions } from '../data/history.ts';
import { getLastBackupAt, setLastBackupAt } from '../data/settings.ts';
import { formatDate, formatDaysAgo, formatTime } from '../logic/dates.ts';
import { plural } from '../logic/numbers.ts';
import { backupStatus } from '../logic/reminder.ts';
import { requestProtectedStorage, type StorageProtection } from '../pwa/storage.ts';
import { ask } from '../ui/dialogs.tsx';
import { TabScreen } from '../ui/layout.tsx';
import { showNotice } from '../ui/notices.tsx';

const PROTECTION: Record<StorageProtection, { title: string; detail: string }> = {
  protected: { title: 'Protected', detail: 'The phone will not clear your workouts to free up space.' },
  'not-protected': {
    title: 'Not protected',
    detail: 'The phone could clear your workouts if it runs very low on space. Installing the app to the Home Screen usually fixes this.',
  },
  unknown: { title: 'Unknown', detail: 'This browser does not say whether it protects stored data.' },
};

async function loadBackupInfo() {
  const [lastBackupAt, sessions] = await Promise.all([getLastBackupAt(), getFinishedSessions()]);
  return { lastBackupAt, status: backupStatus(lastBackupAt, sessions.map((session) => session.finishedAt!)) };
}

interface PreparedBackup {
  file: File;
  exportedAt: Date;
}

export function Settings() {
  const info = useLiveQuery(loadBackupInfo);
  const [prepared, setPrepared] = useState<PreparedBackup | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [protection, setProtection] = useState<StorageProtection | null>(null);
  const [offlineReady, setOfflineReady] = useState(false);

  useEffect(() => {
    void requestProtectedStorage().then(setProtection);
    void navigator.serviceWorker?.ready.then(() => setOfflineReady(true));
  }, []);

  const orSayItFailed = (run: () => Promise<void>) => () =>
    run().catch((error: unknown) => {
      console.error(error);
      showNotice('The export did not work. Try again.');
    });

  const exportBackup = orSayItFailed(async () => {
    let backup = prepared;
    if (!backup) {
      const exportedAt = new Date();
      backup = { file: await createBackupFile(exportedAt), exportedAt };
    }
    const result = await shareFile(backup.file);
    setPrepared(result === 'needs-tap' ? backup : null);
    if (result === 'cancelled' || result === 'needs-tap') return;
    await save(() => setLastBackupAt(backup.exportedAt.toISOString()));
    showNotice(result === 'shared' ? 'Backup exported.' : 'Backup downloaded.');
  });

  const exportCsv = orSayItFailed(async () => {
    const result = await shareFile(await createCsvFile());
    if (result === 'downloaded') showNotice('CSV downloaded.');
    if (result === 'needs-tap') showNotice('That took too long to prepare. Tap again to share it.');
  });

  const importBackup = async (event: ChangeEvent<HTMLInputElement>): Promise<void> => {
    const input = event.target;
    const file = input.files?.[0];
    if (!file) return;
    setProblem(null);
    try {
      const contents = readBackup(await file.text());
      if (await confirmImport(contents)) {
        await restoreBackup(contents);
        showNotice('Backup imported.');
      }
    } catch (error) {
      if (!(error instanceof UserError)) console.error(error);
      const reason = error instanceof UserError ? error.message : 'The import failed.';
      setProblem(`${reason} Nothing on this phone has changed.`);
    } finally {
      // Lets the same file be chosen again.
      input.value = '';
    }
  };

  return (
    <TabScreen tab="/settings" title="Settings">
      <section className="setting">
        <h2>Backup</h2>
        <p>
          {info?.lastBackupAt
            ? `Last backup ${formatDaysAgo(info.lastBackupAt).toLowerCase()}, ${formatDate(info.lastBackupAt)} at ${formatTime(info.lastBackupAt)}.`
            : 'No backup yet.'}{' '}
          {info && info.status.sessionsSince > 0 && `${plural(info.status.sessionsSince, 'session')} not backed up.`}
        </p>
        {info?.status.due && <p className="callout">Time for a new backup.</p>}
        <p className="muted">
          Your workouts are only on this phone. A backup is one file, and you choose where to save it.
        </p>
        <button type="button" className="button button-main" onClick={exportBackup}>
          {prepared ? 'Backup is ready. Tap to save it' : 'Export backup'}
        </button>
        <label className="button">
          Import backup
          <input type="file" className="visually-hidden" accept=".json,application/json" onChange={importBackup} />
        </label>
        {problem && (
          <p className="field-problem" role="alert">
            {problem}
          </p>
        )}
      </section>

      <section className="setting">
        <h2>Spreadsheet</h2>
        <p className="muted">Every completed set, one per line. For analysis; it cannot be imported back.</p>
        <button type="button" className="button" onClick={exportCsv}>
          Export sets as CSV
        </button>
      </section>

      <section className="setting">
        <h2>Storage</h2>
        <dl className="facts">
          <div>
            <dt>Data on this phone</dt>
            <dd>{protection ? PROTECTION[protection].title : 'Checking'}</dd>
          </div>
          <div>
            <dt>Works offline</dt>
            <dd>{offlineReady ? 'Ready' : 'Not yet'}</dd>
          </div>
          <div>
            <dt>Version</dt>
            <dd className="numbers">{__APP_VERSION__}</dd>
          </div>
        </dl>
        {protection && <p className="muted">{PROTECTION[protection].detail}</p>}
        <p className="muted">
          Removing the app from the Home Screen deletes everything in it. Export a backup before you do.
        </p>
      </section>
    </TabScreen>
  );
}

/** Shows what is in the file next to what it would replace. */
async function confirmImport({ exportedAt, summary }: BackupContents): Promise<boolean> {
  const [workouts, exercises, sessions, sets, active] = await Promise.all([
    db.workouts.count(),
    db.exercises.count(),
    db.sessions.where('status').equals('finished').count(),
    db.sets.filter((set) => set.completedAt !== null).count(),
    getActiveSession(),
  ]);
  const rows: Array<[label: string, file: number, phone: number]> = [
    ['Sessions', summary.sessions, sessions],
    ['Sets', summary.sets, sets],
    ['Workouts', summary.workouts, workouts],
    ['Exercises', summary.exercises, exercises],
  ];
  return ask.confirm({
    title: 'Replace everything on this phone?',
    message: (
      <>
        <p>
          Backup from {formatDate(exportedAt)} at {formatTime(exportedAt)}
          {summary.firstSession && summary.lastSession
            ? `, with sessions from ${formatDate(summary.firstSession)} to ${formatDate(summary.lastSession)}.`
            : ', with no sessions.'}
        </p>
        <table className="import-preview">
          <thead>
            <tr>
              <td />
              <th scope="col">In the file</th>
              <th scope="col">Here now</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(([label, inFile, onPhone]) => (
              <tr key={label}>
                <th scope="row">{label}</th>
                <td className="numbers">{inFile}</td>
                <td className="numbers">{onPhone}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p>
          What is here now will be deleted{active && `, including the unfinished ${active.workoutName} session`}. This cannot
          be undone.
        </p>
      </>
    ),
    action: 'Replace',
    danger: true,
  });
}
