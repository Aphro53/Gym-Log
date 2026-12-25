import { useLiveQuery } from 'dexie-react-hooks';
import { getActiveSession } from '../data/history.ts';
import { Compare } from '../screens/Compare.tsx';
import { CurrentSession } from '../screens/CurrentSession.tsx';
import { EditWorkout, EditWorkouts } from '../screens/EditWorkouts.tsx';
import { ExercisePage, Exercises } from '../screens/Exercises.tsx';
import { Finish } from '../screens/Finish.tsx';
import { History } from '../screens/History.tsx';
import { Home } from '../screens/Home.tsx';
import { LogExercise } from '../screens/LogExercise.tsx';
import { EditPastSession, PastSession } from '../screens/PastSession.tsx';
import { Settings } from '../screens/Settings.tsx';
import { DialogHost } from '../ui/dialogs.tsx';
import { NoticeHost } from '../ui/notices.tsx';
import { useWakeLock } from './hooks.ts';
import { useRoute, type Route } from './router.ts';

function screenFor({ parts, query }: Route) {
  const [section, id, action, item] = parts;
  switch (section) {
    case 'session':
      return id ? <LogExercise key={id} entryId={id} /> : <CurrentSession />;
    case 'finish':
      return <Finish />;
    case 'workouts':
      return id ? <EditWorkout key={id} workoutId={id} /> : <EditWorkouts />;
    case 'history':
      if (!id) return <History workoutId={query.get('workout')} />;
      if (action !== 'edit') return <PastSession key={id} sessionId={id} />;
      return item ? <LogExercise key={item} entryId={item} editing /> : <EditPastSession key={id} sessionId={id} />;
    case 'compare':
      return <Compare workoutId={query.get('workout')} a={query.get('a')} b={query.get('b')} />;
    case 'exercises':
      return id ? <ExercisePage key={id} exerciseId={id} /> : <Exercises />;
    case 'settings':
      return <Settings />;
    default:
      return <Home />;
  }
}

export function App() {
  const route = useRoute();
  const session = useLiveQuery(getActiveSession);
  useWakeLock(Boolean(session));
  return (
    <>
      {screenFor(route)}
      <DialogHost />
      <NoticeHost />
    </>
  );
}
