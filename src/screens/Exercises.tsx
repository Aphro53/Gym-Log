import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { usePages } from '../app/hooks.ts';
import { goBack, navigate } from '../app/router.ts';
import { save } from '../app/save.ts';
import { db } from '../data/db.ts';
import { getExercises, getExerciseUsage, removeExercise, restoreExercise } from '../data/exercises.ts';
import { getExerciseHistory, getFinishedSessions } from '../data/history.ts';
import { formatDate, formatDaysAgo } from '../logic/dates.ts';
import { formatEstimate, formatSet, formatVolume, formatWeight } from '../logic/numbers.ts';
import { personalRecords, type PersonalRecords } from '../logic/records.ts';
import { numberSets, setLabel, setName } from '../logic/sets.ts';
import { setStats } from '../logic/stats.ts';
import { ask } from '../ui/dialogs.tsx';
import { PlusIcon } from '../ui/icons.tsx';
import { Link, Screen, TabScreen } from '../ui/layout.tsx';
import { showNotice } from '../ui/notices.tsx';
import { ProgressChart } from '../ui/ProgressChart.tsx';
import { ExerciseName } from '../ui/text.tsx';
import { askForNewExercise, askToRename } from './EditWorkouts.tsx';

async function loadLibrary() {
  const [exercises, entries, sessions] = await Promise.all([
    getExercises(),
    db.sessionExercises.toArray(),
    getFinishedSessions(),
  ]);
  const startedAt = new Map(sessions.map((session) => [session.id, session.startedAt]));
  const lastDone = new Map<string, string>();
  for (const { exerciseId, sessionId, performedOrder } of entries) {
    const date = performedOrder === null ? undefined : startedAt.get(sessionId);
    if (date && date > (lastDone.get(exerciseId) ?? '')) lastDone.set(exerciseId, date);
  }
  return exercises.map((exercise) => ({ exercise, lastDone: lastDone.get(exercise.id) ?? null }));
}

/** The exercise library. */
export function Exercises() {
  const library = useLiveQuery(loadLibrary);
  const inUse = library?.filter(({ exercise }) => exercise.archivedAt === null) ?? [];
  const archived = library?.filter(({ exercise }) => exercise.archivedAt !== null) ?? [];

  const add = async (): Promise<void> => {
    const id = await askForNewExercise();
    if (id) navigate(`/exercises/${id}`);
  };

  const rows = (items: typeof inUse) => (
    <ul className="list">
      {items.map(({ exercise, lastDone }) => (
        <li key={exercise.id}>
          <Link className="row" to={`/exercises/${exercise.id}`}>
            <span className="row-text">
              <ExerciseName name={exercise.name} />
              <span className="muted">{lastDone ? `Last done ${formatDaysAgo(lastDone).toLowerCase()}` : 'Not done yet'}</span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );

  return (
    <TabScreen
      tab="/exercises"
      title="Exercises"
      action={
        <button type="button" className="button button-small" onClick={add}>
          <PlusIcon size={18} />
          New
        </button>
      }
    >
      {rows(inUse)}
      {archived.length > 0 && (
        <details className="archived">
          <summary>Archived ({archived.length})</summary>
          {rows(archived)}
        </details>
      )}
    </TabScreen>
  );
}

async function loadExercise(id: string) {
  const exercise = await db.exercises.get(id);
  if (!exercise) return null;
  const [usage, history] = await Promise.all([getExerciseUsage(id), getExerciseHistory(id)]);
  return { exercise, usage, history, records: personalRecords(history) };
}

/** One exercise: records, charts and everything done so far. */
export function ExercisePage({ exerciseId }: { exerciseId: string }) {
  const data = useLiveQuery(() => loadExercise(exerciseId), [exerciseId]);
  const { shown, more } = usePages(exerciseId, data?.history ?? []);
  useEffect(() => {
    if (data === null) navigate('/exercises', { replace: true });
  }, [data]);
  if (!data) return <Screen title="" />;

  const { exercise, usage, history, records } = data;
  const places = usage.workouts.map((workout) => workout.name).join(', ');
  const points = history
    .toReversed()
    .flatMap(({ startedAt, sets }) => {
      const stats = setStats(sets);
      return stats ? [{ startedAt, ...stats }] : [];
    });

  const remove = async (): Promise<void> => {
    const taken = places ? `It will be taken out of ${places}. ` : '';
    const sure = await ask.confirm(
      usage.hasHistory
        ? {
            title: `Archive ${exercise.name}?`,
            message: `${taken}Its history and records are kept, and you can restore it any time.`,
            action: 'Archive',
          }
        : {
            title: `Delete ${exercise.name}?`,
            message: `${taken}It has no history, so nothing else is lost.`,
            action: 'Delete',
            danger: true,
          },
    );
    if (!sure) return;
    if (usage.hasHistory) {
      await save(() => removeExercise(exercise.id));
      showNotice(`${exercise.name} archived.`);
    } else {
      goBack('/exercises');
      await save(() => removeExercise(exercise.id));
    }
  };

  return (
    <Screen
      back={{ to: '/exercises', label: 'Back' }}
      title={<ExerciseName name={exercise.name} />}
      subtitle={exercise.archivedAt ? 'Archived' : places ? `In ${places}` : 'Not in any workout'}
      bottom={
        exercise.archivedAt ? (
          <button type="button" className="button" onClick={() => save(() => restoreExercise(exercise.id))}>
            Restore
          </button>
        ) : (
          <>
            <button type="button" className="button" onClick={() => askToRename(exercise)}>
              Rename
            </button>
            <button type="button" className="button" onClick={remove}>
              {usage.hasHistory ? 'Archive' : 'Delete'}
            </button>
          </>
        )
      }
    >
      {history.length === 0 ? (
        <p className="empty">Records and charts appear after the first session.</p>
      ) : (
        <>
          <Records records={records} />
          {points.length > 0 && (
            <section aria-label="Charts">
              <ProgressChart
                title="Top weight"
                points={points.map((point) => ({ startedAt: point.startedAt, value: point.topWeight }))}
                format={formatWeight}
              />
              <ProgressChart
                title="Total volume"
                points={points.map((point) => ({ startedAt: point.startedAt, value: point.volume }))}
                format={formatVolume}
              />
              <ProgressChart
                title="Estimated 1RM"
                note="An estimate from your best set: weight × (1 + reps ÷ 30)."
                points={points.map((point) => ({ startedAt: point.startedAt, value: point.oneRepMax }))}
                format={formatEstimate}
              />
              <p className="muted">Warm-up sets are not counted.</p>
            </section>
          )}
          <section className="past" aria-label="History">
            <h2>History</h2>
            <ol className="list">
              {shown.map((past) => {
                const stats = setStats(past.sets);
                return (
                  <li key={past.sessionId}>
                    <Link className="row" to={`/history/${past.sessionId}`}>
                      <span className="row-text">
                        <strong>
                          {formatDate(past.startedAt)}, {past.workoutName}
                        </strong>
                        <span className="numbers past-sets">
                          {numberSets(past.sets).map(({ set, number }) => (
                            <span key={`${set.kind} ${number}`} data-kind={set.kind}>
                              {set.kind === 'warmup' && <abbr title={setName(set.kind, number)}>{setLabel(set.kind, number)}</abbr>}{' '}
                              {formatSet(set)}
                            </span>
                          ))}
                        </span>
                        {stats && (
                          <span className="muted numbers">
                            Volume {formatVolume(stats.volume)} kg, est. 1RM {formatEstimate(stats.oneRepMax)} kg
                          </span>
                        )}
                        {past.note && <span className="muted">{past.note}</span>}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ol>
            {more && (
              <button type="button" className="button" onClick={more}>
                Show older sessions
              </button>
            )}
          </section>
        </>
      )}
    </Screen>
  );
}

const SHOWN_WEIGHTS = 5;

function Records({ records }: { records: PersonalRecords }) {
  const { heaviest, oneRepMax, repsAtWeight } = records;
  const [showAll, setShowAll] = useState(false);
  if (repsAtWeight.length === 0) return null;
  const shown = showAll ? repsAtWeight : repsAtWeight.slice(0, SHOWN_WEIGHTS);
  return (
    <section className="records" aria-label="Personal records">
      <h2>Personal records</h2>
      <dl className="stats">
        {heaviest && (
          <div>
            <dt>Heaviest weight</dt>
            <dd>
              {formatWeight(heaviest.weight)} <small>kg</small>
            </dd>
            <dd className="muted">
              {formatSet(heaviest)}, {formatDate(heaviest.startedAt)}
            </dd>
          </div>
        )}
        {oneRepMax && (
          <div>
            <dt>Best estimated 1RM</dt>
            <dd>
              {formatEstimate(oneRepMax.estimate)} <small>kg</small>
            </dd>
            <dd className="muted">
              {formatSet(oneRepMax)}, {formatDate(oneRepMax.startedAt)}
            </dd>
          </div>
        )}
      </dl>
      <table className="reps-at-weight">
        <thead>
          <tr>
            <th scope="col">Weight</th>
            <th scope="col">Most reps</th>
            <th scope="col">Date</th>
          </tr>
        </thead>
        <tbody>
          {shown.map((record) => (
            <tr key={record.weight}>
              <th scope="row" className="numbers">
                {formatWeight(record.weight)} kg
              </th>
              <td className="numbers">{record.reps}</td>
              <td className="muted">{formatDate(record.startedAt)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {repsAtWeight.length > SHOWN_WEIGHTS && (
        <button type="button" className="text-button" onClick={() => setShowAll(!showAll)}>
          {showAll ? 'Show fewer weights' : `Show all ${repsAtWeight.length} weights`}
        </button>
      )}
    </section>
  );
}
