import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useId, useState } from 'react';
import { goBack, navigate } from '../app/router.ts';
import { save } from '../app/save.ts';
import { getFinishedSessions, getSessionDetail } from '../data/history.ts';
import { deleteSession, setSessionTimes, tidySession } from '../data/sessions.ts';
import { getSessionReport } from '../data/summary.ts';
import type { Session } from '../data/types.ts';
import { durationMs, formatDate, formatTime, fromDateTimeInput, toDateTimeInput } from '../logic/dates.ts';
import { formatSet } from '../logic/numbers.ts';
import { loggedSets } from '../logic/sets.ts';
import { ask } from '../ui/dialogs.tsx';
import { Link, Screen } from '../ui/layout.tsx';
import { showNotice } from '../ui/notices.tsx';
import { Report } from '../ui/Report.tsx';
import { selectAll } from '../ui/SetLine.tsx';
import { ExerciseName } from '../ui/text.tsx';

async function load(sessionId: string) {
  const report = await getSessionReport(sessionId);
  if (report?.session.status !== 'finished') return null;
  const siblings = await getFinishedSessions(report.session.workoutId);
  return { report, comparable: siblings.length > 1 };
}

/** One finished session. */
export function PastSession({ sessionId }: { sessionId: string }) {
  const data = useLiveQuery(() => load(sessionId), [sessionId]);
  useEffect(() => {
    if (data === null) navigate('/history', { replace: true });
  }, [data]);
  if (!data) return <Screen title="" />;

  const { report, comparable } = data;
  const { session, previous } = report;
  const compareWith = previous ? `&a=${previous.session.id}&b=${session.id}` : '';

  const remove = async (): Promise<void> => {
    const sure = await ask.confirm({
      title: 'Delete this session?',
      message: `${session.workoutName}, ${formatDate(session.startedAt)}. This cannot be undone.`,
      action: 'Delete',
      danger: true,
    });
    if (!sure) return;
    // Leave first, so this screen does not redirect when its session disappears.
    goBack('/history');
    await save(() => deleteSession(session.id));
    showNotice('Session deleted.');
  };

  return (
    <Screen
      back={{ to: '/history', label: 'Back' }}
      title={session.workoutName}
      subtitle={`${formatDate(session.startedAt)}, ${formatTime(session.startedAt)} to ${formatTime(session.finishedAt!)}`}
      bottom={
        <>
          <button type="button" className="button" onClick={() => navigate(`/history/${session.id}/edit`)}>
            Edit
          </button>
          <button
            type="button"
            className="button"
            disabled={!comparable}
            onClick={() => navigate(`/compare?workout=${encodeURIComponent(session.workoutId)}${compareWith}`)}
          >
            Compare
          </button>
        </>
      }
    >
      <Report report={report} finishedAt={session.finishedAt!} />
      <button type="button" className="text-button danger" onClick={remove}>
        Delete session
      </button>
    </Screen>
  );
}

/** Corrects a finished session: its time, sets and notes. Changes save as they are made. */
export function EditPastSession({ sessionId }: { sessionId: string }) {
  const detail = useLiveQuery(() => getSessionDetail(sessionId), [sessionId]);
  useEffect(() => {
    if (detail === null || detail?.session.status === 'active') navigate('/history', { replace: true });
  }, [detail]);
  if (!detail || detail.session.status === 'active') return <Screen title="" />;
  const { session, exercises } = detail;

  const done = async (): Promise<void> => {
    await save(() => tidySession(session.id));
    goBack(`/history/${session.id}`);
  };

  return (
    <Screen
      title="Edit session"
      subtitle={`${session.workoutName}. Changes save as you make them. Unticked sets are removed when you tap Done.`}
      bottom={
        <button type="button" className="button button-main" onClick={done}>
          Done
        </button>
      }
    >
      <TimeFields key={session.id} session={session} />
      <ul className="list">
        {exercises.map(({ entry, sets }) => (
          <li key={entry.id}>
            <Link className="row" to={`/history/${session.id}/edit/${entry.id}`}>
              <span className="row-text">
                <ExerciseName name={entry.exerciseName} />
                <span className="muted numbers">{loggedSets(sets).map(formatSet).join(', ') || 'Not done'}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </Screen>
  );
}

function TimeFields({ session }: { session: Session }) {
  const [started, setStarted] = useState(toDateTimeInput(session.startedAt));
  const [minutes, setMinutes] = useState(
    String(Math.round(durationMs(session.startedAt, session.finishedAt!) / 60_000)),
  );
  const startedId = useId();
  const minutesId = useId();
  const startedAt = fromDateTimeInput(started);
  const inFuture = startedAt !== null && Date.parse(startedAt) > Date.now();

  const change = (nextStarted: string, nextMinutes: string): void => {
    setStarted(nextStarted);
    setMinutes(nextMinutes);
    const from = fromDateTimeInput(nextStarted);
    if (!from || Date.parse(from) > Date.now() || nextMinutes === '') return;
    const to = new Date(Date.parse(from) + Number(nextMinutes) * 60_000).toISOString();
    void save(() => setSessionTimes(session.id, from, to));
  };

  return (
    <div className="times">
      <div>
        <label className="field-label" htmlFor={startedId}>
          Started
        </label>
        <input
          id={startedId}
          className="field"
          type="datetime-local"
          value={started}
          onChange={(event) => change(event.target.value, minutes)}
        />
      </div>
      <div>
        <label className="field-label" htmlFor={minutesId}>
          Minutes
        </label>
        <input
          id={minutesId}
          className="field"
          type="text"
          inputMode="numeric"
          autoComplete="off"
          value={minutes}
          onFocus={selectAll}
          onChange={(event) => {
            if (/^\d{0,3}$/.test(event.target.value)) change(started, event.target.value);
          }}
        />
      </div>
      {inFuture && (
        <p className="field-problem" role="alert">
          That start is in the future, so it was not saved.
        </p>
      )}
    </div>
  );
}
