import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { goBack, navigate } from '../app/router.ts';
import { save } from '../app/save.ts';
import { db } from '../data/db.ts';
import { findLastTime, getSessionDetail, type LastTime, type SessionExerciseDetail } from '../data/history.ts';
import { addSet, removeSet, setNote, setSkipped, swapExercise } from '../data/sessions.ts';
import { getCompareScope, setCompareScope } from '../data/settings.ts';
import type { CompareScope, SetKind } from '../data/types.ts';
import { formatDate } from '../logic/dates.ts';
import { formatSet } from '../logic/numbers.ts';
import { findSet, numberSets, setName } from '../logic/sets.ts';
import { ask } from '../ui/dialogs.tsx';
import { ListIcon } from '../ui/icons.tsx';
import { Link, Screen } from '../ui/layout.tsx';
import { SetLine } from '../ui/SetLine.tsx';
import { Stepper } from '../ui/Stepper.tsx';
import { ExerciseName } from '../ui/text.tsx';

/** True while there is something left to do. Exercises can be done in any order. */
export function isUnfinished({ entry, sets }: SessionExerciseDetail): boolean {
  return !entry.skipped && sets.some((set) => set.completedAt === null);
}

async function load(entryId: string) {
  const entry = await db.sessionExercises.get(entryId);
  const detail = entry && (await getSessionDetail(entry.sessionId));
  const item = detail?.exercises.find((other) => other.entry.id === entryId);
  if (!detail || !item) return null;
  const { session, exercises } = detail;
  const scope = await getCompareScope();
  const last = await findLastTime({
    exerciseId: item.entry.exerciseId,
    workoutId: session.workoutId,
    before: session.startedAt,
    scope,
  });
  const position = exercises.indexOf(item);
  const others = [...exercises.slice(position + 1), ...exercises.slice(0, position)];
  return { session, item, taken: exercises.map((other) => other.entry.exerciseId), next: others.find(isUnfinished), scope, last };
}

/** Logs one exercise, in the current session or while editing a past one. */
export function LogExercise({ entryId, editing = false }: { entryId: string; editing?: boolean }) {
  const data = useLiveQuery(() => load(entryId), [entryId]);
  useEffect(() => {
    if (data === null) navigate(editing ? '/history' : '/session', { replace: true });
  }, [data, editing]);
  if (!data) return <Screen title="" />;

  const { session, item, taken, next, scope, last } = data;
  const { entry, sets } = item;
  const back = editing
    ? { to: `/history/${session.id}/edit`, label: 'Edit session' }
    : { to: '/session', label: session.workoutName };
  const unfinished = isUnfinished(item);
  const started = sets.some((set) => set.completedAt !== null);

  const removeLast = async (kind: SetKind): Promise<void> => {
    const ofKind = sets.filter((set) => set.kind === kind);
    const target = ofKind.at(-1);
    if (!target) return;
    const { weight, reps } = target;
    if (weight !== null || reps !== null) {
      const name = setName(kind, ofKind.length);
      const message = weight !== null && reps !== null && `${formatSet({ weight, reps })} will be deleted.`;
      const sure = await ask.confirm({ title: `Remove ${name.toLowerCase()}?`, message, action: 'Remove', danger: true });
      if (!sure) return;
    }
    await save(() => removeSet(target.id));
  };

  const swap = async (): Promise<void> => {
    const picked = await ask.exercise({
      title: 'Swap for this session',
      note: started
        ? 'Sets you have ticked stay under this exercise. Your workout does not change.'
        : 'Your workout does not change.',
      taken,
    });
    if (!picked) return;
    const nextId = await save(() => swapExercise(entry.id, picked));
    if (nextId && nextId !== entry.id) navigate(`/session/${nextId}`, { replace: true });
  };

  const skip = async (): Promise<void> => {
    await save(() => setSkipped(entry.id, true));
    goBack('/session');
  };

  return (
    <Screen
      back={back}
      title={<ExerciseName name={entry.exerciseName} />}
      subtitle={entry.swappedFrom && `Instead of ${entry.swappedFrom.exerciseName}, this session only`}
      bottom={
        editing ? (
          <button type="button" className="button button-main" onClick={() => goBack(back.to)}>
            Done
          </button>
        ) : (
          <>
            <button type="button" className="button" onClick={() => goBack('/session')}>
              <ListIcon size={20} />
              All exercises
            </button>
            <button
              type="button"
              className={`button button-next${unfinished ? '' : ' button-main'}`}
              onClick={() => navigate(next ? `/session/${next.entry.id}` : '/finish', { replace: next !== undefined })}
            >
              {next ? (
                <>
                  <small>Next</small>
                  <span>{next.entry.exerciseName}</span>
                </>
              ) : (
                'Finish'
              )}
            </button>
          </>
        )
      }
    >
      {entry.skipped && !started && !editing ? (
        <div className="skipped-exercise">
          <p>Skipped this session.</p>
          <button type="button" className="button" onClick={() => save(() => setSkipped(entry.id, false))}>
            Do it after all
          </button>
        </div>
      ) : (
        <>
          <LastTimeHeader last={last} scope={scope} workoutName={session.workoutName} />
          <section aria-label="Sets">
            <div className="set-headings" aria-hidden="true">
              <span>Set</span>
              <span>Last time</span>
              <span>kg</span>
              <span>Reps</span>
              <span>Done</span>
            </div>
            <ol className="sets">
              {numberSets(sets).map(({ set, number }) => (
                <SetLine key={set.id} set={set} number={number} last={findSet(last?.sets ?? [], set.kind, number)} />
              ))}
            </ol>
            <div className="steppers">
              {(['warmup', 'working'] as const).map((kind) => (
                <Stepper
                  key={kind}
                  label={kind === 'warmup' ? 'Warm-up sets' : 'Working sets'}
                  unit={kind === 'warmup' ? 'warm-up' : 'working'}
                  count={sets.filter((set) => set.kind === kind).length}
                  onAdd={() => save(() => addSet(entry.id, kind))}
                  onRemove={() => removeLast(kind)}
                />
              ))}
            </div>
          </section>
          <NoteField key={entry.id} entryId={entry.id} note={entry.note} />
          <div className="exercise-actions">
            {!editing && (
              <>
                <button type="button" className="button" onClick={swap}>
                  Swap
                </button>
                <button type="button" className="button" disabled={started} onClick={skip}>
                  Skip
                </button>
              </>
            )}
            <Link className="button" to={`/exercises/${entry.exerciseId}`}>
              Progress
            </Link>
          </div>
        </>
      )}
    </Screen>
  );
}

function LastTimeHeader({ last, scope, workoutName }: { last: LastTime | null; scope: CompareScope; workoutName: string }) {
  if (!last) return <p className="last-time muted">First time logging this exercise.</p>;
  const options: Array<[CompareScope, string]> = [
    ['same-workout', 'This workout'],
    ['any-workout', 'Any workout'],
  ];
  return (
    <section className="last-time" aria-label="Last time">
      <div className="segments" role="group" aria-label="Compare with">
        {options.map(([value, label]) => (
          <button key={value} type="button" aria-pressed={scope === value} onClick={() => save(() => setCompareScope(value))}>
            {label}
          </button>
        ))}
      </div>
      <p>
        <span className="muted">Last time</span> {formatDate(last.startedAt)}, {last.workoutName}
      </p>
      {last.isFallback && (
        <p className="fallback">
          Not done in {workoutName} yet, so this is from {last.workoutName}.
        </p>
      )}
      {last.note && (
        <p className="last-note">
          <span className="muted">Last note</span> {last.note}
        </p>
      )}
    </section>
  );
}

function NoteField({ entryId, note }: { entryId: string; note: string }) {
  const [text, setText] = useState(note);
  return (
    <textarea
      className="field note"
      rows={1}
      maxLength={500}
      aria-label="Note"
      placeholder="Note, shown next time"
      value={text}
      onChange={(event) => {
        const value = event.target.value;
        setText(value);
        void save(() => setNote(entryId, value));
      }}
    />
  );
}
