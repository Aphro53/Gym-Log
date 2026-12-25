import { useRef, useState, type FocusEvent } from 'react';
import { save } from '../app/save.ts';
import { completeSet, removeSet, setSetKind, uncompleteSet, updateSet } from '../data/sessions.ts';
import type { SetRow } from '../data/types.ts';
import {
  formatSet,
  formatWeight,
  isRepsText,
  isWeightText,
  parseReps,
  parseWeight,
} from '../logic/numbers.ts';
import { compareSet, setLabel, setName, type LoggedSet } from '../logic/sets.ts';
import { ask } from './dialogs.tsx';
import { CheckIcon } from './icons.tsx';
import { showNotice } from './notices.tsx';
import { describeChange, MarkBadge } from './text.tsx';

interface Props {
  set: SetRow;
  /** Its number among sets of the same kind. */
  number: number;
  /** The same set last time, if there was one. */
  last: LoggedSet | null;
}

/**
 * Selects the whole number on focus, so typing replaces it. Safari places the
 * caret after the focus event, so it is done again once that has happened.
 */
export function selectAll(event: FocusEvent<HTMLInputElement>): void {
  const field = event.currentTarget;
  field.select();
  setTimeout(() => {
    if (document.activeElement === field) field.select();
  });
}

/**
 * One set. The text on screen lives here and is written to the database on
 * every keystroke, so typing never waits for storage and nothing is lost if
 * iOS closes the app.
 */
export function SetLine({ set, number, last }: Props) {
  const [weightText, setWeightText] = useState(set.weight === null ? '' : formatWeight(set.weight));
  const [repsText, setRepsText] = useState(set.reps === null ? '' : String(set.reps));
  const weightField = useRef<HTMLInputElement>(null);
  const repsField = useRef<HTMLInputElement>(null);

  const weight = parseWeight(weightText);
  const reps = parseReps(repsText);
  const now = weight !== null && reps !== null ? { kind: set.kind, weight, reps } : null;
  const done = set.completedAt !== null;
  const name = setName(set.kind, number);

  const copyLast = (): void => {
    if (!last) return;
    setWeightText(formatWeight(last.weight));
    setRepsText(String(last.reps));
    void save(() => updateSet(set.id, { weight: last.weight, reps: last.reps }));
  };

  const toggleDone = (): void => {
    if (done) {
      void save(() => uncompleteSet(set.id));
      return;
    }
    if (!now) {
      (weight === null ? weightField : repsField).current?.focus();
      showNotice(weight === null ? 'Enter the weight first. Use 0 for bodyweight.' : 'Enter the reps first.');
      return;
    }
    // Puts the keypad away, so the whole exercise is visible while resting.
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    void save(() => completeSet(set.id, { weight: now.weight, reps: now.reps }));
  };

  const openMenu = async (): Promise<void> => {
    const other = set.kind === 'warmup' ? 'working' : 'warmup';
    const choice = await ask.choose({
      title: name,
      options: [
        { value: 'kind', label: other === 'warmup' ? 'Make it a warm-up' : 'Make it a working set' },
        { value: 'remove', label: 'Remove this set', danger: true },
      ],
    });
    if (choice === 'kind') await save(() => setSetKind(set.id, other));
    if (choice === 'remove') await save(() => removeSet(set.id));
  };

  return (
    <li className="set" data-done={done} data-kind={set.kind}>
      <button type="button" className="set-label" aria-label={`${name}: options`} onClick={openMenu}>
        {setLabel(set.kind, number)}
      </button>
      {last ? (
        <button
          type="button"
          className="set-last"
          aria-label={`Copy last time: ${formatWeight(last.weight)} kg for ${last.reps} reps`}
          // A ticked set is a record of what happened, so a stray tap must not overwrite it.
          disabled={done}
          onClick={copyLast}
        >
          {formatSet(last)}
        </button>
      ) : (
        <span className="set-last set-last-none">–</span>
      )}
      <input
        ref={weightField}
        className="set-input"
        type="text"
        inputMode="decimal"
        autoComplete="off"
        aria-label={`${name}: weight in kg`}
        data-long={weightText.length > 6}
        value={weightText}
        onFocus={selectAll}
        onChange={(event) => {
          const text = event.target.value;
          if (!isWeightText(text)) return;
          setWeightText(text);
          void save(() => updateSet(set.id, { weight: parseWeight(text) }));
        }}
        onBlur={() => {
          // Settle "62," or "62,50" into the way every other weight is shown. A ticked
          // set keeps its numbers, so an emptied field goes back to what is stored.
          const settled = weight ?? (done ? set.weight : null);
          setWeightText(settled === null ? '' : formatWeight(settled));
        }}
      />
      <input
        ref={repsField}
        className="set-input"
        type="text"
        inputMode="numeric"
        autoComplete="off"
        aria-label={`${name}: reps`}
        value={repsText}
        onFocus={selectAll}
        onChange={(event) => {
          const text = event.target.value;
          if (!isRepsText(text)) return;
          setRepsText(text);
          void save(() => updateSet(set.id, { reps: parseReps(text) }));
        }}
        onBlur={() => {
          if (done && reps === null && set.reps !== null) setRepsText(String(set.reps));
        }}
      />
      <button type="button" className="set-tick" aria-label={`${name}: done`} aria-pressed={done} onClick={toggleDone}>
        <CheckIcon />
      </button>
      <p className="set-mark" aria-live="polite">
        {done && now && last && <MarkBadge mark={compareSet(now, last)} change={describeChange(last, now)} />}
      </p>
    </li>
  );
}
