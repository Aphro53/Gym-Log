import { UserError } from '../data/errors.ts';
import { showNotice } from '../ui/notices.tsx';

/**
 * Runs a database write from the interface.
 *
 * iOS can drop the database connection while the app is in the background.
 * Dexie reconnects on the next call, so a failed write is tried once more. If
 * it still fails, say so plainly rather than let a set go missing unnoticed.
 */
export async function save<T>(write: () => Promise<T>): Promise<T | undefined> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await write();
    } catch (error) {
      if (error instanceof UserError) {
        showNotice(error.message);
        return undefined;
      }
      if (attempt === 2) {
        console.error(error);
        showNotice('That change was not saved. Close the app, open it again and check your last entry.', {
          stays: true,
        });
        return undefined;
      }
    }
  }
}
