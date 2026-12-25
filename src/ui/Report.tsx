import type { ReportExercise, SessionReport } from '../data/summary.ts';
import { durationMs, formatDate, formatDuration } from '../logic/dates.ts';
import { formatChange, formatEstimate, formatSet, formatVolume, formatWeight, ordinal } from '../logic/numbers.ts';
import type { NewRecord } from '../logic/records.ts';
import { setLabel, setName, type Mark } from '../logic/sets.ts';
import { describeChange, ExerciseName, MarkBadge, markLabel } from './text.tsx';

/** What a session came to, set by set, against last time. Used on finishing and in the history. */
export function Report({ report, finishedAt }: { report: SessionReport; finishedAt: string }) {
  const { session, done, notDone, totals, marks, previous } = report;
  const volumeChange = previous ? totals.volume - previous.volume : 0;
  const marked = (Object.keys(marks) as Mark[]).filter((mark) => marks[mark] > 0);

  return (
    <>
      <dl className="stats">
        <div>
          <dt>Duration</dt>
          <dd>{formatDuration(durationMs(session.startedAt, finishedAt))}</dd>
          {previous?.session.finishedAt && (
            <dd className="muted">
              was {formatDuration(durationMs(previous.session.startedAt, previous.session.finishedAt))}
            </dd>
          )}
        </div>
        <div>
          <dt>Working sets</dt>
          <dd>{totals.sets}</dd>
          {previous && <dd className="muted">was {previous.sets}</dd>}
        </div>
        <div>
          <dt>Volume</dt>
          <dd>
            {formatVolume(totals.volume)} <small>kg</small>
          </dd>
          {previous && <dd className="muted">{volumeChange === 0 ? 'same' : `${formatChange(volumeChange, formatVolume)} kg`}</dd>}
        </div>
      </dl>
      {previous && <p className="muted">Compared with {formatDate(previous.session.startedAt)}.</p>}

      {marked.length > 0 && (
        <ul className="tally" aria-label="Working sets compared with last time">
          {marked.map((mark) => (
            <li key={mark}>
              <MarkBadge mark={mark} />
              <span className="visually-hidden">{`${markLabel(mark)}: `}</span>
              <span className="numbers">{marks[mark]}</span>
            </li>
          ))}
        </ul>
      )}

      <ol className="report">
        {done.map((item, index) => (
          <ReportItem key={item.entry.id} item={item} position={index + 1} usual={previous?.session.id ?? null} />
        ))}
      </ol>
      {notDone.length > 0 && (
        <p className="not-done">
          <span className="muted">Not done</span> {notDone.map((entry) => entry.exerciseName).join(', ')}
        </p>
      )}
    </>
  );
}

/** `usual` is the session the whole summary is compared with; only exceptions to it are spelled out. */
function ReportItem({ item, position, usual }: { item: ReportExercise; position: number; usual: string | null }) {
  const { entry, outOfOrder, pairs, last, records } = item;
  const facts = [
    entry.swappedFrom && `Instead of ${entry.swappedFrom.exerciseName}`,
    outOfOrder && `planned ${ordinal(entry.order + 1)}`,
    last && last.sessionId !== usual && `compared with ${last.workoutName} on ${formatDate(last.startedAt)}`,
    !last && 'first time',
  ].filter(Boolean);

  return (
    <li>
      <h2>
        <span className="order numbers">{position}</span>
        <ExerciseName name={entry.exerciseName} />
      </h2>
      {facts.length > 0 && <p className="muted report-facts">{facts.join(', ')}</p>}
      <table className="report-sets">
        <thead className="visually-hidden">
          <tr>
            <th scope="col">Set</th>
            <th scope="col">Weight and reps</th>
            <th scope="col">Compared with last time</th>
          </tr>
        </thead>
        <tbody>
          {pairs.map(({ kind, number, earlier, later, mark }) => (
            <tr key={`${kind} ${number}`} data-kind={kind}>
              <th scope="row" aria-label={setName(kind, number)}>
                {setLabel(kind, number)}
              </th>
              <td className="numbers">{formatSet(later!)}</td>
              <td>{mark ? <MarkBadge mark={mark} change={describeChange(earlier, later)} /> : last && <span className="muted">New set</span>}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {records.map((record) => (
        <p key={JSON.stringify(record)} className="record">
          <strong>New record</strong> {describeRecord(record)}
        </p>
      ))}
      {entry.note && <p className="report-note">{entry.note}</p>}
    </li>
  );
}

function describeRecord(record: NewRecord): string {
  switch (record.kind) {
    case 'heaviest':
      return `Heaviest weight, ${formatWeight(record.weight)} kg`;
    case 'one-rep-max':
      return `Best estimated 1RM, ${formatEstimate(record.estimate)} kg`;
    case 'reps-at-weight':
      return `Most reps at ${formatWeight(record.weight)} kg, ${record.reps}`;
  }
}
