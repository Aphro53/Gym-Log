import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect } from 'react';
import { goBack, navigate } from '../app/router.ts';
import { save } from '../app/save.ts';
import { createExercise, getExerciseUsage, renameExercise } from '../data/exercises.ts';
import type { Exercise } from '../data/types.ts';
import {
  addExerciseToWorkout,
  createWorkout,
  deleteWorkout,
  getWorkoutDetail,
  getWorkouts,
  moveInWorkout,
  moveWorkout,
  removeFromWorkout,
  renameWorkout,
  replaceInWorkout,
} from '../data/workouts.ts';
import { ask } from '../ui/dialogs.tsx';
import { DownIcon, MoreIcon, PlusIcon, UpIcon } from '../ui/icons.tsx';
import { Link, Screen } from '../ui/layout.tsx';
import { ExerciseName } from '../ui/text.tsx';

interface MoveProps {
  name: string;
  index: number;
  count: number;
  onMove: (by: -1 | 1) => void;
}

function MoveButtons({ name, index, count, onMove }: MoveProps) {
  return (
    <>
      <button type="button" className="icon-button" aria-label={`Move ${name} up`} disabled={index === 0} onClick={() => onMove(-1)}>
        <UpIcon size={20} />
      </button>
      <button
        type="button"
        className="icon-button"
        aria-label={`Move ${name} down`}
        disabled={index === count - 1}
        onClick={() => onMove(1)}
      >
        <DownIcon size={20} />
      </button>
    </>
  );
}

/** All workouts: add, reorder, or open one to edit it. */
export function EditWorkouts() {
  const workouts = useLiveQuery(getWorkouts);

  const add = async (): Promise<void> => {
    let id = '';
    const added = await ask.text({
      title: 'New workout',
      label: 'Name',
      action: 'Add',
      submit: async (name) => {
        id = await createWorkout(name);
      },
    });
    if (added) navigate(`/workouts/${id}`);
  };

  return (
    <Screen
      low
      back={{ to: '/', label: 'Workouts' }}
      title="Edit workouts"
      subtitle="Changes apply from your next session. Past sessions stay as they are."
      bottom={
        <button type="button" className="button" onClick={add}>
          <PlusIcon size={20} />
          Add workout
        </button>
      }
    >
      <ul className="list">
        {workouts?.map((workout, index) => (
          <li key={workout.id} className="row-with-buttons">
            <Link className="row" to={`/workouts/${workout.id}`}>
              <span className="row-text">
                <strong>{workout.name}</strong>
              </span>
            </Link>
            <MoveButtons
              name={workout.name}
              index={index}
              count={workouts.length}
              onMove={(by) => save(() => moveWorkout(workout.id, by))}
            />
          </li>
        ))}
      </ul>
    </Screen>
  );
}

/** Asks for a new name. The note says where else the change will show up. */
export async function askToRename(exercise: Exercise): Promise<void> {
  const { workouts, hasHistory } = await getExerciseUsage(exercise.id);
  const places = workouts.map((workout) => workout.name).join(' and ');
  await ask.text({
    title: 'Rename exercise',
    label: 'Name',
    value: exercise.name,
    note: [
      workouts.length > 1 && `This is one exercise, used in ${places}.`,
      hasHistory && 'Its history stays with it. Past sessions keep the old name.',
    ]
      .filter(Boolean)
      .join(' '),
    action: 'Rename',
    submit: (name) => renameExercise(exercise.id, name),
  });
}

/** One workout: rename it, and add, reorder, rename, replace or remove its exercises. */
export function EditWorkout({ workoutId }: { workoutId: string }) {
  const detail = useLiveQuery(() => getWorkoutDetail(workoutId), [workoutId]);
  useEffect(() => {
    if (detail === null) navigate('/workouts', { replace: true });
  }, [detail]);
  if (!detail) return <Screen title="" />;

  const { workout, items } = detail;
  const taken = items.map(({ exercise }) => exercise.id);

  const rename = (): Promise<boolean> =>
    ask.text({
      title: 'Rename workout',
      label: 'Name',
      value: workout.name,
      action: 'Rename',
      submit: (name) => renameWorkout(workout.id, name),
    });

  const remove = async (): Promise<void> => {
    const sure = await ask.confirm({
      title: `Delete ${workout.name}?`,
      message: 'Its past sessions stay in your history, and its exercises stay in your library.',
      action: 'Delete',
      danger: true,
    });
    if (!sure) return;
    // Leave first, so this screen does not redirect when its workout disappears.
    goBack('/workouts');
    await save(() => deleteWorkout(workout.id));
  };

  const add = async (): Promise<void> => {
    const id = await ask.exercise({ title: `Add to ${workout.name}`, taken });
    if (id) await save(() => addExerciseToWorkout(workout.id, id));
  };

  const edit = async (placeId: string, exercise: Exercise): Promise<void> => {
    const choice = await ask.choose({
      title: exercise.name,
      options: [
        { value: 'rename', label: 'Rename' },
        { value: 'replace', label: 'Replace with another exercise' },
        { value: 'remove', label: `Remove from ${workout.name}`, danger: true },
      ],
    });
    if (choice === 'rename') await askToRename(exercise);
    if (choice === 'remove') await save(() => removeFromWorkout(placeId));
    if (choice === 'replace') {
      const id = await ask.exercise({
        title: `Replace ${exercise.name}`,
        note: 'The new exercise keeps its own history.',
        taken,
      });
      if (id) await save(() => replaceInWorkout(placeId, id));
    }
  };

  return (
    <Screen
      low
      back={{ to: '/workouts', label: 'Edit workouts' }}
      title={workout.name}
      action={
        <div className="screen-actions">
          <button type="button" className="button button-small" aria-label="Rename workout" onClick={rename}>
            Rename
          </button>
          <button type="button" className="button button-small button-danger-text" aria-label="Delete workout" onClick={remove}>
            Delete
          </button>
        </div>
      }
      bottom={
        <button type="button" className="button" onClick={add}>
          <PlusIcon size={20} />
          Add exercise
        </button>
      }
    >
      {items.length === 0 && <p className="empty">No exercises yet.</p>}
      <ul className="list">
        {items.map(({ place, exercise }, index) => (
          <li key={place.id} className="row-with-buttons">
            <button
              type="button"
              className="row"
              aria-label={`Edit ${exercise.name}`}
              onClick={() => edit(place.id, exercise)}
            >
              <span className="row-text">
                <ExerciseName name={exercise.name} />
              </span>
              <MoreIcon size={20} />
            </button>
            <MoveButtons
              name={exercise.name}
              index={index}
              count={items.length}
              onMove={(by) => save(() => moveInWorkout(place.id, by))}
            />
          </li>
        ))}
      </ul>
    </Screen>
  );
}

/** Adds an exercise to the library without putting it in a workout. */
export async function askForNewExercise(): Promise<string | null> {
  let id: string | null = null;
  await ask.text({
    title: 'New exercise',
    label: 'Name',
    action: 'Add',
    submit: async (name) => {
      id = await createExercise(name);
    },
  });
  return id;
}
