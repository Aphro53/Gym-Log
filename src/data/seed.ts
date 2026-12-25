import { newId } from './ids.ts';
import type { Dataset } from './types.ts';

/** The workouts the app starts with. All of it can be edited in the app. */
const STARTING_WORKOUTS: Array<{ name: string; exercises: string[] }> = [
  {
    name: 'Push A',
    exercises: ['Incline chest press', 'Cable lateral raise', 'Pec deck', 'Overhead cable triceps extension'],
  },
  {
    name: 'Push B',
    exercises: ['Flatter chest press', 'Cable lateral raise', 'Cable flies', 'Triceps pushdown / overhead extension'],
  },
  {
    name: 'Pull A',
    exercises: [
      'Lat pulldown (wide bar)',
      'Reverse cable crossover',
      'Chest-supported row (elbows in, vertical handles)',
      'DB preacher curl (palm-up)',
      'Wrist curl (palm-up)',
      'Reverse wrist curl (palm-down)',
    ],
  },
  {
    name: 'Pull B',
    exercises: [
      'Lat pulldown (narrow neutral handle)',
      'Reverse cable crossover',
      'Chest-supported row (elbows out, horizontal handles)',
      'Bayesian curl',
      'Reverse curl (EZ-bar or cable)',
    ],
  },
];

/** Builds the starting data. Exercises with the same name share one record. */
export function startingData(now: Date): Pick<Dataset, 'exercises' | 'workouts' | 'workoutExercises'> {
  const createdAt = now.toISOString();
  const byName = new Map<string, Dataset['exercises'][number]>();
  const workouts: Dataset['workouts'] = [];
  const workoutExercises: Dataset['workoutExercises'] = [];

  STARTING_WORKOUTS.forEach((workout, workoutOrder) => {
    const workoutId = newId();
    workouts.push({ id: workoutId, name: workout.name, order: workoutOrder, createdAt });
    workout.exercises.forEach((name, order) => {
      let exercise = byName.get(name);
      if (!exercise) {
        exercise = { id: newId(), name, createdAt, archivedAt: null };
        byName.set(name, exercise);
      }
      workoutExercises.push({ id: newId(), workoutId, exerciseId: exercise.id, order });
    });
  });

  return { exercises: [...byName.values()], workouts, workoutExercises };
}
