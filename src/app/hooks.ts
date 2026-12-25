import { useEffect, useState } from 'react';

/** The current time, refreshed often enough for "42 min" to stay true. */
export function useNow(everyMs = 15_000): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const update = (): void => setNow(new Date());
    const timer = setInterval(update, everyMs);
    // Timers pause while the app is in the background.
    document.addEventListener('visibilitychange', update);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', update);
    };
  }, [everyMs]);
  return now;
}

const PAGE = 50;
const opened = new Map<string, number>();

/**
 * Shows a long list a page at a time, so it stays quick after years of use.
 * How far each list was opened is remembered, so going back lands in the same place.
 */
export function usePages<T>(list: string, items: readonly T[]): { shown: T[]; more: (() => void) | null } {
  const [limit, setLimit] = useState(opened.get(list) ?? PAGE);
  const more = (): void => {
    opened.set(list, limit + PAGE);
    setLimit(limit + PAGE);
  };
  return { shown: items.slice(0, limit), more: items.length > limit ? more : null };
}

/** Keeps the screen on while `active`, where Wake Lock is supported. */
export function useWakeLock(active: boolean): void {
  useEffect(() => {
    if (!active || !('wakeLock' in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let stopped = false;

    const acquire = async (): Promise<void> => {
      if (stopped || document.visibilityState !== 'visible' || (lock && !lock.released)) return;
      try {
        const next = await navigator.wakeLock.request('screen');
        if (stopped) void next.release();
        else lock = next;
      } catch {
        // Refused, for example in Low Power Mode. The screen just sleeps as usual.
      }
    };

    void acquire();
    // iOS releases the lock whenever the app is hidden, and may only grant the
    // first one after a tap.
    document.addEventListener('visibilitychange', acquire);
    document.addEventListener('click', acquire);
    return () => {
      stopped = true;
      document.removeEventListener('visibilitychange', acquire);
      document.removeEventListener('click', acquire);
      void lock?.release();
    };
  }, [active]);
}
