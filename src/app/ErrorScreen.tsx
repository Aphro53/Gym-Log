import { Component, type ReactNode } from 'react';
import { createBackupFile } from '../backup/backup.ts';
import { shareFile } from '../backup/shareFile.ts';

/** If a screen crashes, the data is still there: offer a way back and a way to save it. */
export class ErrorScreen extends Component<{ children: ReactNode }, { error: Error | null }> {
  override state = { error: null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  override render() {
    const { error } = this.state as { error: Error | null };
    if (!error) return this.props.children;
    return (
      <div className="screen">
        <main className="content content-low">
          <h1>Something went wrong</h1>
          <p>Your workouts are still on this phone. Reopening the app usually fixes it.</p>
          <p className="muted">{error.message}</p>
        </main>
        <footer className="bottom">
          <button type="button" className="button" onClick={async () => shareFile(await createBackupFile())}>
            Export backup
          </button>
          <button
            type="button"
            className="button button-main"
            onClick={() => {
              location.hash = '';
              location.reload();
            }}
          >
            Reopen
          </button>
        </footer>
      </div>
    );
  }
}
