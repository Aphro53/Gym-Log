import type { Dataset } from '../data/types.ts';
import { formatTime, localDate } from '../logic/dates.ts';
import { numberSets } from '../logic/sets.ts';

const COLUMNS = [
  'date',
  'start_time',
  'workout',
  'exercise',
  'order_done',
  'set_type',
  'set_number',
  'weight_kg',
  'reps',
  'note',
  'started_at_utc',
  'session_id',
  'exercise_id',
];

function cell(value: string | number | null): string {
  const text = value === null ? '' : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

/** One line per completed set in finished sessions, oldest first. Dates and times are local. */
export function setsToCsv(data: Dataset): string {
  const entriesBySession = Map.groupBy(data.sessionExercises, (entry) => entry.sessionId);
  const setsByEntry = Map.groupBy(data.sets, (set) => set.sessionExerciseId);
  const sessions = data.sessions
    .filter((session) => session.status === 'finished')
    .sort((a, b) => (a.startedAt < b.startedAt ? -1 : 1));

  const lines = sessions.flatMap((session) =>
    (entriesBySession.get(session.id) ?? [])
      .toSorted((a, b) => (a.performedOrder ?? Infinity) - (b.performedOrder ?? Infinity))
      .flatMap((entry) => {
        const done = (setsByEntry.get(entry.id) ?? [])
          .filter((set) => set.completedAt !== null)
          .sort((a, b) => a.order - b.order);
        return numberSets(done).map(({ set, number }) => [
          localDate(session.startedAt),
          formatTime(session.startedAt),
          session.workoutName,
          entry.exerciseName,
          entry.performedOrder,
          set.kind === 'warmup' ? 'warm-up' : 'working',
          number,
          set.weight,
          set.reps,
          entry.note,
          session.startedAt,
          session.id,
          entry.exerciseId,
        ]);
      }),
  );

  // The leading mark tells Excel the file is UTF-8, so "×" and accents survive.
  return `\uFEFF${[COLUMNS, ...lines].map((line) => line.map(cell).join(',')).join('\r\n')}\r\n`;
}
