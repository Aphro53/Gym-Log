import { useLiveQuery } from 'dexie-react-hooks';
import { navigate } from '../app/router.ts';
import { getSessionDetail } from '../data/history.ts';
import type { Session } from '../data/types.ts';
import { compareSessions, type ComparedSide, type ExerciseComparison } from '../logic/compareSessions.ts';
import { formatDate, formatTime, localDate } from '../logic/dates.ts';
import { formatSet, ordinal } from '../logic/numbers.ts';
import { setLabel, setName } from '../logic/sets.ts';
import { Screen } from '../ui/layout.tsx';
import { Select } from '../ui/Select.tsx';
import { describeChange, ExerciseName, MarkBadge } from '../ui/text.tsx';
import { getWorkoutOptions } from './History.tsx';

interface Props {
  workoutId: string | null;
  /** The two sessions to compare, in either order. */
  a: string | null;
  b: string | null;
}

async function load({ workoutId, a, b }: Props) {
  const options = (await getWorkoutOptions()).filter((option) => option.sessions.length > 1);
  const latest = (sessions: Session[]): string => sessions[0]!.startedAt;
  const workout =
    options.find((option) => option.id === workoutId) ??
    options.toSorted((x, y) => (latest(x.sessions) < latest(y.sessions) ? 1 : -1))[0];
  if (!workout) return null;

  // The latest two, unless two others were chosen. Whatever was picked, the older one is "earlier".
  const picked = workout.sessions.filter((session) => session.id === a || session.id === b);
  const [later, earlier] = picked.length === 2 ? picked : workout.sessions;
  const [before, after] = await Promise.all([getSessionDetail(earlier!.id), getSessionDetail(later!.id)]);
  return { options, workout, earlier: earlier!, later: later!, rows: compareSessions(before!, after!) };
}

export function Compare(props: Props) {
  const { workoutId, a, b } = props;
  const data = useLiveQuery(() => load(props), [workoutId, a, b]);
  const back = { to: '/history', label: 'Back' };
  if (data === undefined) return <Screen back={back} title="Compare" />;
  if (data === null) {
    return (
      <Screen back={back} title="Compare">
        <p className="empty">Finish the same workout twice to compare two sessions.</p>
      </Screen>
    );
  }

  const { options, workout, earlier, later, rows } = data;
  const show = (workoutKey: string, first?: string, second?: string): void => {
    const sessions = first && second ? `&a=${first}&b=${second}` : '';
    navigate(`/compare?workout=${encodeURIComponent(workoutKey)}${sessions}`, { replace: true });
  };

  // A date is enough to tell sessions apart, unless there were two that day.
  const days = Map.groupBy(workout.sessions, (session) => localDate(session.startedAt));
  const describe = ({ startedAt }: Session): string =>
    days.get(localDate(startedAt))!.length > 1 ? `${formatDate(startedAt)}, ${formatTime(startedAt)}` : formatDate(startedAt);

  const sessionPicker = (label: string, value: Session, other: Session, onPick: (id: string) => void) => (
    <label>
      <span className="field-label">{label}</span>
      <Select value={value.id} onChange={(event) => onPick(event.target.value)}>
        {workout.sessions
          .filter((session) => session.id !== other.id)
          .map((session) => (
            <option key={session.id} value={session.id}>
              {describe(session)}
            </option>
          ))}
      </Select>
    </label>
  );

  return (
    <Screen
      back={back}
      title="Compare"
      bottom={
        <label className="compare-workout">
          <span className="visually-hidden">Workout</span>
          <Select value={workout.id} onChange={(event) => show(event.target.value)}>
            {options.map((option) => (
              <option key={option.id} value={option.id}>
                {option.name}
              </option>
            ))}
          </Select>
        </label>
      }
    >
      <div className="compare-pickers">
        {sessionPicker('Earlier', earlier, later, (id) => show(workout.id, id, later.id))}
        {sessionPicker('Later', later, earlier, (id) => show(workout.id, earlier.id, id))}
      </div>
      {rows.map((row) => (
        <Comparison key={row.exerciseId} row={row} earlier={earlier} later={later} />
      ))}
    </Screen>
  );
}

function describeSide(side: ComparedSide | null): string {
  if (!side) return 'not included';
  return side.performedOrder === null ? 'skipped' : `done ${ordinal(side.performedOrder)}`;
}

function Comparison({ row, earlier, later }: { row: ExerciseComparison; earlier: Session; later: Session }) {
  const { name, pairs } = row;
  const only = !row.earlier ? 'added' : !row.later ? 'removed' : null;
  return (
    <section className="comparison" data-only={only}>
      <h2>
        <ExerciseName name={name} />
        {only && <span className="tag">{only === 'added' ? 'Added' : 'Removed'}</span>}
      </h2>
      <p className="muted">
        {only === 'added' && `Only on ${formatDate(later.startedAt)}`}
        {only === 'removed' && `Only on ${formatDate(earlier.startedAt)}`}
        {!only &&
          (describeSide(row.earlier) === describeSide(row.later)
            ? `${describeSide(row.later)} both times`
            : `${describeSide(row.earlier)}, then ${describeSide(row.later)}`)}
      </p>
      {pairs.length > 0 && (
        <table>
          <thead>
            <tr>
              <th scope="col">Set</th>
              <th scope="col">{formatDate(earlier.startedAt)}</th>
              <th scope="col">{formatDate(later.startedAt)}</th>
              <th scope="col">Change</th>
            </tr>
          </thead>
          <tbody>
            {pairs.map(({ kind, number, earlier: a, later: b, mark }) => (
              <tr key={`${kind} ${number}`} data-kind={kind}>
                <th scope="row" aria-label={setName(kind, number)}>
                  {setLabel(kind, number)}
                </th>
                <td className="numbers">{a ? formatSet(a) : '–'}</td>
                <td className="numbers">{b ? formatSet(b) : '–'}</td>
                <td>
                  {mark ? (
                    <MarkBadge mark={mark} change={describeChange(a, b)} />
                  ) : (
                    <span className="muted">{b ? 'New set' : 'Not done'}</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
