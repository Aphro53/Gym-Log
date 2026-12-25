import { useSyncExternalStore } from 'react';

/**
 * Routes live in the URL hash ("#/history"). GitHub Pages has no server-side
 * routing, and hashes work under any base path, online or off.
 */

interface EntryState {
  /** How many steps into the app this entry is, so "back" knows if it can go back. */
  depth: number;
  scroll?: number;
}

const listeners = new Set<() => void>();
const notify = (): void => listeners.forEach((listener) => listener());
const entryState = (): EntryState => (history.state as EntryState | null) ?? { depth: 0 };
const currentRoute = (): string => location.hash.slice(1) || '/';

export function navigate(route: string, { replace = false } = {}): void {
  const { depth } = entryState();
  if (replace) {
    history.replaceState({ depth }, '', `#${route}`);
  } else {
    history.replaceState({ depth, scroll: scrollY }, '');
    history.pushState({ depth: depth + 1 }, '', `#${route}`);
  }
  notify();
  scrollTo(0, 0);
}

/** Goes back inside the app, or to `fallback` when this is the first screen opened. */
export function goBack(fallback: string): void {
  if (entryState().depth > 0) history.back();
  else navigate(fallback, { replace: true });
}

/** Screens fill in from the database, so wait for the page to be tall enough again. */
function restoreScroll(): void {
  const target = entryState().scroll ?? 0;
  let framesLeft = 30;
  const attempt = (): void => {
    scrollTo(0, target);
    framesLeft -= 1;
    if (framesLeft > 0 && Math.abs(scrollY - target) > 1) requestAnimationFrame(attempt);
  };
  requestAnimationFrame(attempt);
}

export function startRouter(): void {
  history.scrollRestoration = 'manual';
  addEventListener('popstate', () => {
    notify();
    restoreScroll();
  });
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export interface Route {
  parts: string[];
  query: URLSearchParams;
}

export function useRoute(): Route {
  const route = useSyncExternalStore(subscribe, currentRoute);
  const [path = '', query = ''] = route.split('?');
  return { parts: path.split('/').filter(Boolean), query: new URLSearchParams(query) };
}
