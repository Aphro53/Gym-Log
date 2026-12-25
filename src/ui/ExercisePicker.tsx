import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { save } from '../app/save.ts';
import { cleanName, createExercise, getExercises } from '../data/exercises.ts';
import { ExerciseName } from './text.tsx';

interface Props {
  taken: string[];
  onPick: (exerciseId: string) => void;
}

/** Search the library, or type a name that is not in it to create an exercise. */
export function ExercisePicker({ taken, onPick }: Props) {
  const [text, setText] = useState('');
  const exercises = useLiveQuery(getExercises);
  const name = cleanName(text);
  const wanted = name.toLowerCase();
  const matches = exercises?.filter((exercise) => exercise.name.toLowerCase().includes(wanted)) ?? [];
  const exact = matches.find((exercise) => exercise.name.toLowerCase() === wanted);

  const create = async (): Promise<void> => {
    const id = await save(() => createExercise(name));
    if (id) onPick(id);
  };

  return (
    <div className="picker">
      <input
        className="field"
        type="search"
        aria-label="Search exercises, or type a new name"
        placeholder="Search, or type a new name"
        value={text}
        maxLength={80}
        autoComplete="off"
        autoCorrect="off"
        enterKeyHint="search"
        onChange={(event) => setText(event.target.value)}
      />
      <ul className="picker-list">
        {name && (!exact || exact.archivedAt !== null) && (
          <li>
            <button type="button" className="row" onClick={create}>
              <span className="row-text">
                <strong>{exact ? `Restore “${exact.name}”` : `Create “${name}”`}</strong>
                {exact && <span className="muted">Archived, with its history kept</span>}
              </span>
            </button>
          </li>
        )}
        {matches
          .filter((exercise) => exercise.archivedAt === null)
          .map((exercise) => {
            const isTaken = taken.includes(exercise.id);
            return (
              <li key={exercise.id}>
                <button type="button" className="row" disabled={isTaken} onClick={() => onPick(exercise.id)}>
                  <span className="row-text">
                    <ExerciseName name={exercise.name} />
                    {isTaken && <span className="muted">Already here</span>}
                  </span>
                </button>
              </li>
            );
          })}
      </ul>
    </div>
  );
}
