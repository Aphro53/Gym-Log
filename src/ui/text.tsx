import type { SetPair } from '../logic/sets.ts';
import type { Mark } from '../logic/sets.ts';
import { formatChange } from '../logic/numbers.ts';
import { BetterIcon, MixedIcon, SameIcon, WorseIcon } from './icons.tsx';

/** Shows "Lat pulldown (wide bar)" with the part in brackets quieter, so the main name scans first. */
export function ExerciseName({ name }: { name: string }) {
  const bracket = name.indexOf(' (');
  if (bracket < 1) return <span className="exercise-name">{name}</span>;
  return (
    <span className="exercise-name">
      {name.slice(0, bracket)} <span className="exercise-detail">{name.slice(bracket + 1)}</span>
    </span>
  );
}

const MARKS: Record<Mark, { label: string; Icon: typeof BetterIcon }> = {
  better: { label: 'Better', Icon: BetterIcon },
  worse: { label: 'Worse', Icon: WorseIcon },
  same: { label: 'Same', Icon: SameIcon },
  mixed: { label: 'Mixed', Icon: MixedIcon },
};

/** "+2.5 kg, −1 rep". Empty when nothing changed. */
export function describeChange(earlier: SetPair['earlier'], later: SetPair['later']): string {
  if (!earlier || !later) return '';
  const weight = later.weight - earlier.weight;
  const reps = later.reps - earlier.reps;
  return [
    weight !== 0 && `${formatChange(weight)} kg`,
    reps !== 0 && `${formatChange(reps)} ${Math.abs(reps) === 1 ? 'rep' : 'reps'}`,
  ]
    .filter(Boolean)
    .join(', ');
}

/** The comparison result as an icon and a word. Colour only repeats what they say. */
export function MarkBadge({ mark, change }: { mark: Mark; change?: string }) {
  const { label, Icon } = MARKS[mark];
  return (
    <span className="mark" data-mark={mark}>
      <Icon size={14} />
      <strong>{label}</strong>
      {change && <span className="mark-change">{change}</span>}
    </span>
  );
}

export const markLabel = (mark: Mark): string => MARKS[mark].label;
