import { useSyncExternalStore } from 'react';

/**
 * Service worker registration, written by hand for one reason: the page must
 * only ever reload because the user asked it to. A new version is downloaded
 * in the background and then waits.
 */

let waiting: ServiceWorker | null = null;
const listeners = new Set<() => void>();

function setWaiting(worker: ServiceWorker | null): void {
  waiting = worker;
  listeners.forEach((listener) => listener());
}

export async function registerServiceWorker(): Promise<void> {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  const base = import.meta.env.BASE_URL;
  const registration = await navigator.serviceWorker.register(`${base}sw.js`, { scope: base });

  const follow = (worker: ServiceWorker | null): void => {
    const check = (): void => {
      // With no active worker this is the first install, not an update.
      if (worker?.state === 'installed' && registration.active) setWaiting(worker);
    };
    worker?.addEventListener('statechange', check);
    check();
  };
  follow(registration.waiting);
  follow(registration.installing);
  registration.addEventListener('updatefound', () => follow(registration.installing));

  // Safari does not look for a new version on every start, and an installed app
  // can stay open for days. So ask on every start and on every return.
  const lookForUpdate = (): void => {
    if (document.visibilityState === 'visible' && navigator.onLine) registration.update().catch(() => undefined);
  };
  if (registration.active) lookForUpdate();
  document.addEventListener('visibilitychange', lookForUpdate);
}

/** True once a new version has been downloaded and is ready to use. */
export function useUpdateReady(): boolean {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => waiting !== null,
  );
}

/** Switches to the new version. Only call this from a tap. */
export function applyUpdate(): void {
  const worker = waiting;
  if (!worker) return;
  const reloadOnceActive = (): void => {
    if (worker.state === 'activated') location.reload();
  };
  worker.addEventListener('statechange', reloadOnceActive);
  worker.postMessage({ type: 'SKIP_WAITING' });
  reloadOnceActive();
}
