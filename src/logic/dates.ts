/**
 * Dates are stored in UTC. Everything here reads them through local-time
 * getters, so what is shown always matches the phone's clock.
 */

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const DAY_MS = 24 * 60 * 60 * 1000;
const pad = (n: number): string => String(n).padStart(2, '0');

/** "Mon 15 Dec", with the year added when it is not this year. */
export function formatDate(iso: string, now = new Date()): string {
  const date = new Date(iso);
  const text = `${DAYS[date.getDay()]!.slice(0, 3)} ${date.getDate()} ${MONTHS[date.getMonth()]!.slice(0, 3)}`;
  return date.getFullYear() === now.getFullYear() ? text : `${text} ${date.getFullYear()}`;
}

/** "Friday 25 December" */
export function formatLongDate(iso: string): string {
  const date = new Date(iso);
  return `${DAYS[date.getDay()]} ${date.getDate()} ${MONTHS[date.getMonth()]}`;
}

/** "December 2026" */
export function formatMonth(iso: string): string {
  const date = new Date(iso);
  return `${MONTHS[date.getMonth()]} ${date.getFullYear()}`;
}

/** "18:05" */
export function formatTime(iso: string): string {
  const date = new Date(iso);
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** Local calendar date, "2026-12-25". */
export function localDate(iso: string): string {
  const date = new Date(iso);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** The value a datetime-local input expects, "2026-12-25T18:05", in local time. */
export function toDateTimeInput(iso: string): string {
  return `${localDate(iso)}T${formatTime(iso)}`;
}

/** Reads a datetime-local input as local time and returns UTC, or null if it is not a date. */
export function fromDateTimeInput(value: string): string | null {
  const date = new Date(value);
  return value && !Number.isNaN(date.getTime()) ? date.toISOString() : null;
}

/** Calendar days between two moments in local time, so 23:50 to 00:10 is one day. */
export function calendarDaysBetween(from: string, to: Date): number {
  const start = new Date(from);
  const a = new Date(start.getFullYear(), start.getMonth(), start.getDate()).getTime();
  const b = new Date(to.getFullYear(), to.getMonth(), to.getDate()).getTime();
  return Math.round((b - a) / DAY_MS);
}

/** "Today", "Yesterday", "5 days ago". */
export function formatDaysAgo(iso: string, now = new Date()): string {
  const days = calendarDaysBetween(iso, now);
  if (days <= 0) return 'Today';
  if (days === 1) return 'Yesterday';
  return `${days} days ago`;
}

/** "52 min", "1 h 12 min" */
export function formatDuration(ms: number): string {
  const minutes = Math.max(0, Math.round(ms / 60000));
  if (minutes < 60) return `${minutes} min`;
  const rest = minutes % 60;
  return rest === 0 ? `${minutes / 60} h` : `${Math.floor(minutes / 60)} h ${rest} min`;
}

export function durationMs(startedAt: string, finishedAt: string): number {
  return Math.max(0, Date.parse(finishedAt) - Date.parse(startedAt));
}
