export type StorageProtection = 'protected' | 'not-protected' | 'unknown';

/**
 * Asks the browser not to clear the app's data when the phone runs low on
 * space. Safari decides on its own and usually agrees for installed apps.
 */
export async function requestProtectedStorage(): Promise<StorageProtection> {
  if (!navigator.storage?.persist) return 'unknown';
  try {
    const granted = (await navigator.storage.persisted()) || (await navigator.storage.persist());
    return granted ? 'protected' : 'not-protected';
  } catch {
    return 'unknown';
  }
}

/** True when running from the Home Screen rather than in a browser tab. */
export function isInstalled(): boolean {
  return (
    matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

export const isIPhone = (): boolean => /iPhone/.test(navigator.userAgent);
