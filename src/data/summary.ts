import { newRecords, personalRecords, type NewRecord } from '../logic/records.ts';
import { loggedSets, pairSets, type LoggedSet, type Mark, type SetPair } from '../logic/sets.ts';
import { totalVolume, workingSets } from '../logic/stats.ts';
import {
  byPerformedOrder,
  byPlannedOrder,
  findLastTime,
  getExerciseHistory,
  getFinishedSessions,
  getSessionDetail,
  type LastTime,
  type SessionExerciseDetail,
} from './history.ts';
import { getCompareScope } from './settings.ts';
import type { Session, SessionExercise } from './types.ts';

export interface ReportExercise {
  entry: SessionExercise;
  /** True if it was done earlier or later than the workout has it, leaving aside anything not done. */
  outOfOrder: boolean;
  /** The sets done, each lined up with the same set last time. */
  pairs: SetPair[];
  last: LastTime | null;
  records: NewRecord[];
}

interface Totals {
  sets: number;
  volume: number;
}

/** One session, compared with last time. */
export interface SessionReport {
  session: Session;
  /** In the order they were done. */
  done: ReportExercise[];
  notDone: SessionExercise[];
  /** Working sets only. */
  totals: Totals;
  /** How many working sets got each mark. */
  marks: Record<Mark, number>;
  /** The last session of the same workout. */
  previous: (Totals & { session: Session }) | null;
}

const isDone = ({ sets }: SessionExerciseDetail): boolean => sets.some((set) => set.completedAt !== null);

function addUp(lists: LoggedSet[][]): Totals {
  return {
    sets: lists.reduce((sum, sets) => sum + workingSets(sets).length, 0),
    volume: lists.reduce((sum, sets) => sum + totalVolume(sets), 0),
  };
}

async function getPrevious(session: Session): Promise<SessionReport['previous']> {
  const earlier = await getFinishedSessions(session.workoutId);
  const previous = earlier.find((other) => other.startedAt < session.startedAt);
  const detail = previous && (await getSessionDetail(previous.id));
  if (!detail) return null;
  return { session: detail.session, ...addUp(detail.exercises.map(({ sets }) => loggedSets(sets))) };
}

export async function getSessionReport(sessionId: string): Promise<SessionReport | null> {
  const detail = await getSessionDetail(sessionId);
  if (!detail) return null;
  const { session } = detail;
  const scope = await getCompareScope();
  const performed = detail.exercises.filter(isDone).sort(byPerformedOrder);
  const planned = performed.toSorted(byPlannedOrder);

  const done = await Promise.all(
    performed.map(async (item, index): Promise<ReportExercise> => {
      const { entry } = item;
      const sets = loggedSets(item.sets);
      const [last, history] = await Promise.all([
        findLastTime({
          exerciseId: entry.exerciseId,
          workoutId: session.workoutId,
          before: session.startedAt,
          scope,
        }),
        getExerciseHistory(entry.exerciseId),
      ]);
      const before = personalRecords(history.filter((past) => past.startedAt < session.startedAt));
      return {
        entry,
        outOfOrder: planned[index] !== item,
        pairs: pairSets(last?.sets ?? [], sets).filter((pair) => pair.later !== null),
        last,
        records: newRecords(before, sets),
      };
    }),
  );

  const marks: SessionReport['marks'] = { better: 0, worse: 0, same: 0, mixed: 0 };
  for (const { kind, mark } of done.flatMap((item) => item.pairs)) {
    if (kind === 'working' && mark) marks[mark] += 1;
  }

  return {
    session,
    done,
    notDone: detail.exercises
      .filter((item) => !isDone(item))
      .sort(byPlannedOrder)
      .map((item) => item.entry),
    totals: addUp(performed.map((item) => loggedSets(item.sets))),
    marks,
    previous: await getPrevious(session),
  };
}
