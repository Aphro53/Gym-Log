import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect } from 'react';
import { useNow } from '../app/hooks.ts';
import { goBack, navigate } from '../app/router.ts';
import { save } from '../app/save.ts';
import { getActiveSession, getSessionDetail } from '../data/history.ts';
import { completeSet, finishSession } from '../data/sessions.ts';
import { getSessionReport } from '../data/summary.ts';
import { formatDate, formatTime } from '../logic/dates.ts';
import { plural } from '../logic/numbers.ts';
import { Screen } from '../ui/layout.tsx';
import { showNotice } from '../ui/notices.tsx';
import { Report } from '../ui/Report.tsx';

/** If the last set was longer ago than this, the workout really ended back then. */
const FORGOTTEN_AFTER_MS = 60 * 60_000;

async function load() {
  const active = await getActiveSession();
  const detail = active && (await getSessionDetail(active.id));
  const report = active && (await getSessionReport(active.id));
  if (!detail || !report) return null;
  const sets = detail.exercises.filter(({ entry }) => !entry.skipped).flatMap((item) => item.sets);
  const open = sets.filter((set) => set.completedAt === null);
  return {
    report,
    /** Filled in but not ticked: most likely forgotten. */
    filled: open.flatMap(({ id, weight, reps }) => (weight !== null && reps !== null ? [{ id, weight, reps }] : [])),
    lastTickAt: sets.reduce<string | null>((max, { completedAt: at }) => (at && (!max || at > max) ? at : max), null),
  };
}

export function Finish() {
  const data = useLiveQuery(load);
  const now = useNow();
  useEffect(() => {
    if (data === null) navigate('/', { replace: true });
  }, [data]);
  if (!data) return <Screen title="" />;

  const { report, filled, lastTickAt } = data;
  const { session } = report;
  const forgotten = lastTickAt !== null && now.getTime() - Date.parse(lastTickAt) > FORGOTTEN_AFTER_MS;
  const finishedAt = forgotten ? lastTickAt : now.toISOString();
  const nothingDone = report.done.length === 0;

  const finish = async (): Promise<void> => {
    const end = forgotten ? lastTickAt : new Date().toISOString();
    const saved = await save(async () => {
      await finishSession(session.id, end);
      return true;
    });
    if (!saved) return;
    navigate('/', { replace: true });
    showNotice(`${session.workoutName} saved.`);
  };

  const tickFilled = (): Promise<unknown> =>
    save(async () => {
      for (const { id, weight, reps } of filled) await completeSet(id, { weight, reps });
    });

  return (
    <Screen
      back={{ to: '/session', label: session.workoutName }}
      title="Summary"
      subtitle={`${session.workoutName}, ${formatDate(session.startedAt)}`}
      bottom={
        <>
          <button type="button" className="button" onClick={() => goBack('/session')}>
            Keep going
          </button>
          <button type="button" className="button button-main" disabled={nothingDone} onClick={finish}>
            Save workout
          </button>
        </>
      }
    >
      {nothingDone && <p>No sets are ticked yet, so there is nothing to save.</p>}
      {filled.length > 0 && (
        <div className="callout">
          <p>
            {plural(filled.length, 'set')} {filled.length === 1 ? 'has' : 'have'} numbers but {filled.length === 1 ? 'is' : 'are'} not
            ticked. Unticked sets are left out.
          </p>
          <button type="button" className="button button-small" onClick={tickFilled}>
            {filled.length === 1 ? 'Tick it' : 'Tick them'}
          </button>
        </div>
      )}
      {forgotten && (
        <p className="callout">Your last set was at {formatTime(lastTickAt)}, so the workout is saved as ending then.</p>
      )}
      {!nothingDone && <Report report={report} finishedAt={finishedAt} />}
    </Screen>
  );
}
