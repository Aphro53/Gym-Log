import { useLiveQuery } from 'dexie-react-hooks';
import { useNow } from '../app/hooks.ts';
import { navigate } from '../app/router.ts';
import { save } from '../app/save.ts';
import { db } from '../data/db.ts';
import { getActiveSession, getFinishedSessions, getSessionDetail, hasEntries } from '../data/history.ts';
import { deleteSession, startSession } from '../data/sessions.ts';
import { getLastBackupAt } from '../data/settings.ts';
import type { Session, Workout } from '../data/types.ts';
import { getWorkouts } from '../data/workouts.ts';
import { formatDate, formatDaysAgo, formatLongDate, formatTime } from '../logic/dates.ts';
import { backupStatus } from '../logic/reminder.ts';
import { isInstalled, isIPhone } from '../pwa/storage.ts';
import { ask } from '../ui/dialogs.tsx';
import { Link, TabScreen } from '../ui/layout.tsx';

async function load() {
  const [workouts, places, finished, lastBackupAt, activeSession] = await Promise.all([
    getWorkouts(),
    db.workoutExercises.toArray(),
    getFinishedSessions(),
    getLastBackupAt(),
    getActiveSession(),
  ]);
  const active = activeSession && (await getSessionDetail(activeSession.id));
  const sets = active?.exercises.filter(({ entry }) => !entry.skipped).flatMap((item) => item.sets) ?? [];
  return {
    workouts: workouts.map((workout) => ({
      workout,
      exercises: places.filter((place) => place.workoutId === workout.id).length,
      last: finished.find((session) => session.workoutId === workout.id) ?? null,
    })),
    active: active && {
      session: active.session,
      done: sets.filter((set) => set.completedAt !== null).length,
      total: sets.length,
      hasEntries: hasEntries(active.exercises),
    },
    lastBackupAt,
    finishedAt: finished.map((session) => session.finishedAt!),
  };
}

type HomeData = Awaited<ReturnType<typeof load>>;

async function openWorkout(workout: Workout, exercises: number, active: HomeData['active']): Promise<void> {
  if (active?.session.workoutId === workout.id) {
    navigate('/session');
    return;
  }
  if (exercises === 0) {
    navigate(`/workouts/${workout.id}`);
    return;
  }
  if (active?.hasEntries) {
    const { workoutName } = active.session;
    const choice = await ask.choose({
      title: `${workoutName} is not finished`,
      message: `Finish or discard it before starting ${workout.name}.`,
      options: [
        { value: 'resume', label: `Resume ${workoutName}` },
        { value: 'finish', label: `Finish ${workoutName}` },
      ],
    });
    if (choice === 'resume') navigate('/session');
    if (choice === 'finish') navigate('/finish');
    return;
  }
  const id = await save(async () => {
    if (active) await deleteSession(active.session.id);
    return startSession(workout.id);
  });
  if (id) navigate('/session');
}

function lastDone(last: Session | null, now: Date): string {
  if (!last) return 'Not done yet';
  return `${formatDate(last.startedAt, now)}, ${formatDaysAgo(last.startedAt, now).toLowerCase()}`;
}

export function Home() {
  const data = useLiveQuery(load);
  const now = useNow(60_000);
  const backup = data && backupStatus(data.lastBackupAt, data.finishedAt, now);

  return (
    <TabScreen
      tab="/"
      low
      title="Workouts"
      subtitle={formatLongDate(now.toISOString())}
      action={
        <Link className="button button-small" to="/workouts">
          Edit
        </Link>
      }
      bottom={
        data?.active && (
          <button type="button" className="resume" onClick={() => navigate('/session')}>
            <strong>Resume {data.active.session.workoutName}</strong>
            <span className="numbers">
              {formatDaysAgo(data.active.session.startedAt, now)} {formatTime(data.active.session.startedAt)}, {data.active.done} of{' '}
              {data.active.total} sets done
            </span>
          </button>
        )
      }
    >
      {isIPhone() && !isInstalled() && (
        <p className="callout">
          Install this first: tap Share, then Add to Home Screen. Workouts logged here in Safari do not carry over to the
          installed app.
        </p>
      )}
      {backup?.due && (
        <Link className="callout" to="/settings">
          {data?.lastBackupAt
            ? `Last backup ${formatDaysAgo(data.lastBackupAt, now).toLowerCase()}. Time for a new one?`
            : 'No backup yet. Save one to Files when you have a moment.'}
        </Link>
      )}
      {data?.workouts.length === 0 && (
        <div className="empty">
          <p>No workouts yet.</p>
          <Link className="button button-main" to="/workouts">
            Add a workout
          </Link>
        </div>
      )}
      <ul className="list workouts">
        {data?.workouts.map(({ workout, exercises, last }) => (
          <li key={workout.id}>
            <button type="button" className="row" onClick={() => openWorkout(workout, exercises, data.active)}>
              <span className="row-text">
                <strong>{workout.name}</strong>
                <span className="muted">
                  {data.active?.session.workoutId === workout.id
                    ? 'In progress'
                    : exercises === 0
                      ? 'No exercises yet'
                      : lastDone(last, now)}
                </span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </TabScreen>
  );
}
