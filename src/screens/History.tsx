import { useLiveQuery } from 'dexie-react-hooks';
import { usePages } from '../app/hooks.ts';
import { navigate } from '../app/router.ts';
import { getFinishedSessions } from '../data/history.ts';
import type { Session } from '../data/types.ts';
import { getWorkouts } from '../data/workouts.ts';
import { durationMs, formatDate, formatDuration, formatMonth, formatTime } from '../logic/dates.ts';
import { plural } from '../logic/numbers.ts';
import { Link, TabScreen } from '../ui/layout.tsx';
import { Select } from '../ui/Select.tsx';

export interface WorkoutOption {
  id: string;
  name: string;
  sessions: Session[];
}

/**
 * Every workout that has sessions, including deleted ones. A workout that
 * still exists goes by its current name, a deleted one by its last.
 */
export async function getWorkoutOptions(): Promise<WorkoutOption[]> {
  const [sessions, workouts] = await Promise.all([getFinishedSessions(), getWorkouts()]);
  const names = new Map(workouts.map((workout) => [workout.id, workout.name]));
  const position = (id: string): number => {
    const index = workouts.findIndex((workout) => workout.id === id);
    return index === -1 ? workouts.length : index;
  };
  return [...Map.groupBy(sessions, (session) => session.workoutId)]
    .map(([id, own]) => ({ id, name: names.get(id) ?? `${own[0]!.workoutName} (deleted)`, sessions: own }))
    .sort((a, b) => position(a.id) - position(b.id));
}

export function History({ workoutId }: { workoutId: string | null }) {
  const options = useLiveQuery(getWorkoutOptions);
  const chosen = options?.find((option) => option.id === workoutId);
  const sessions = (chosen ? chosen.sessions : (options ?? []).flatMap((option) => option.sessions)).toSorted((a, b) =>
    a.startedAt < b.startedAt ? 1 : -1,
  );
  const { shown, more } = usePages('history', sessions);
  const months = Map.groupBy(shown, (session) => formatMonth(session.startedAt));
  const comparable = chosen ? chosen.sessions.length > 1 : options?.some((option) => option.sessions.length > 1);

  return (
    <TabScreen
      tab="/history"
      title="History"
      subtitle={options && sessions.length > 0 && plural(sessions.length, 'session')}
      bottom={
        options &&
        options.length > 0 && (
          <div className="toolbar">
            <Select
              aria-label="Show sessions of"
              value={chosen?.id ?? ''}
              onChange={(event) => {
                const id = event.target.value;
                navigate(id ? `/history?workout=${encodeURIComponent(id)}` : '/history', { replace: true });
              }}
            >
              <option value="">All workouts</option>
              {options.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.name}
                </option>
              ))}
            </Select>
            <button
              type="button"
              className="button"
              disabled={!comparable}
              onClick={() => navigate(chosen ? `/compare?workout=${encodeURIComponent(chosen.id)}` : '/compare')}
            >
              Compare
            </button>
          </div>
        )
      }
    >
      {options?.length === 0 && <p className="empty">Finished sessions will show up here.</p>}
      {[...months].map(([month, items]) => (
        <section key={month} className="month">
          <h2>{month}</h2>
          <ul className="list">
            {items.map((session) => (
              <li key={session.id}>
                <Link className="row" to={`/history/${session.id}`}>
                  <span className="row-text">
                    <strong>{session.workoutName}</strong>
                    <span className="muted">
                      {formatDate(session.startedAt)}, {formatTime(session.startedAt)}
                    </span>
                  </span>
                  <span className="row-end numbers">{formatDuration(durationMs(session.startedAt, session.finishedAt!))}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
      {more && (
        <button type="button" className="button" onClick={more}>
          Show older sessions
        </button>
      )}
    </TabScreen>
  );
}
