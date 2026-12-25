import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect } from 'react';
import { useNow } from '../app/hooks.ts';
import { navigate } from '../app/router.ts';
import { save } from '../app/save.ts';
import { findLastTime, getActiveSession, getSessionDetail, hasEntries } from '../data/history.ts';
import { deleteSession } from '../data/sessions.ts';
import { getCompareScope } from '../data/settings.ts';
import { durationMs, formatDuration, formatTime } from '../logic/dates.ts';
import { formatSet, plural } from '../logic/numbers.ts';
import { ask } from '../ui/dialogs.tsx';
import { Link, Screen } from '../ui/layout.tsx';
import { Ring } from '../ui/Ring.tsx';
import { ExerciseName } from '../ui/text.tsx';
import { isUnfinished } from './LogExercise.tsx';

async function load() {
  const active = await getActiveSession();
  const detail = active && (await getSessionDetail(active.id));
  if (!detail) return null;
  const { session, exercises } = detail;
  const scope = await getCompareScope();
  const items = await Promise.all(
    exercises.map(async (item) => ({
      ...item,
      last: await findLastTime({
        exerciseId: item.entry.exerciseId,
        workoutId: session.workoutId,
        before: session.startedAt,
        scope,
      }),
    })),
  );
  return { session, items };
}

/** The exercises in the current session. Open them in any order, as machines come free. */
export function CurrentSession() {
  const data = useLiveQuery(load);
  const now = useNow();
  useEffect(() => {
    if (data === null) navigate('/', { replace: true });
  }, [data]);
  if (!data) return <Screen title="" />;

  const { session, items } = data;
  const ticked = items.reduce((sum, { sets }) => sum + sets.filter((set) => set.completedAt !== null).length, 0);
  const allDone = ticked > 0 && !items.some(isUnfinished);
  const elapsed = durationMs(session.startedAt, now.toISOString());

  const discard = async (): Promise<void> => {
    const sure =
      !hasEntries(items) ||
      (await ask.confirm({
        title: 'Discard this session?',
        message: `${ticked > 0 ? plural(ticked, 'ticked set') : 'What you entered'} will be deleted for good.`,
        action: 'Discard',
        danger: true,
      }));
    if (!sure) return;
    await save(() => deleteSession(session.id));
    navigate('/', { replace: true });
  };

  return (
    <Screen
      low
      back={{ to: '/', label: 'Workouts' }}
      title={session.workoutName}
      subtitle={`Started ${formatTime(session.startedAt)}, ${elapsed < 60_000 ? 'just now' : `${formatDuration(elapsed)} ago`}`}
      action={
        <button type="button" className="button button-small" aria-label="Discard session" onClick={discard}>
          Discard
        </button>
      }
      bottom={
        <button
          type="button"
          className={`button${allDone ? ' button-main' : ''}`}
          disabled={ticked === 0}
          onClick={() => navigate('/finish')}
        >
          Finish
        </button>
      }
    >
      <ul className="list">
        {items.map(({ entry, sets, last }) => {
          const done = sets.filter((set) => set.completedAt !== null).length;
          const working = last?.sets.filter((set) => set.kind === 'working') ?? [];
          return (
            <li key={entry.id}>
              <Link className="row" to={`/session/${entry.id}`} data-skipped={entry.skipped}>
                <Ring done={done} total={sets.length} skipped={entry.skipped} />
                <span className="row-text">
                  <ExerciseName name={entry.exerciseName} />
                  {entry.swappedFrom && <span className="muted">Instead of {entry.swappedFrom.exerciseName}</span>}
                  {!entry.skipped && working.length > 0 && (
                    <span className="muted numbers">Last {working.map(formatSet).join(', ')}</span>
                  )}
                </span>
                <span className="row-end numbers">{entry.skipped ? 'Skipped' : `${done} of ${sets.length}`}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </Screen>
  );
}
