import { useEffect, useSyncExternalStore } from 'react';

interface Notice {
  id: number;
  text: string;
  /** Stays until dismissed. For problems that must not be missed. */
  stays: boolean;
}

let current: Notice | null = null;
let nextId = 1;
const listeners = new Set<() => void>();

function set(notice: Notice | null): void {
  current = notice;
  listeners.forEach((listener) => listener());
}

/** Shows a short message at the top of the screen, clear of the buttons. */
export function showNotice(text: string, { stays = false } = {}): void {
  set({ id: nextId++, text, stays });
}

/** Long enough to read, and gone soon after. */
const readingTime = (text: string): number => Math.max(2500, text.length * 85);

export function NoticeHost() {
  const notice = useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => current,
  );

  useEffect(() => {
    if (!notice || notice.stays) return;
    const timer = setTimeout(() => set(null), readingTime(notice.text));
    return () => clearTimeout(timer);
  }, [notice]);

  return (
    <div className="notice-area" role="status">
      {notice && (
        <div className="notice" key={notice.id}>
          <span>{notice.text}</span>
          {notice.stays && (
            <button type="button" onClick={() => set(null)}>
              OK
            </button>
          )}
        </div>
      )}
    </div>
  );
}
