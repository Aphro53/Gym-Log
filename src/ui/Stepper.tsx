import { MinusIcon, PlusIcon } from './icons.tsx';

interface Props {
  /** The full name, for screen readers: "Warm-up sets". */
  label: string;
  /** The short one, shown after the count: "warm-up". */
  unit: string;
  count: number;
  onAdd: () => void;
  onRemove: () => void;
}

export function Stepper({ label, unit, count, onAdd, onRemove }: Props) {
  return (
    <div className="stepper" role="group" aria-label={label}>
      <button type="button" aria-label={`Remove a set from ${label}`} disabled={count === 0} onClick={onRemove}>
        <MinusIcon size={20} />
      </button>
      <output aria-label={`${label}: ${count}`}>
        <strong>{count}</strong> {unit}
      </output>
      <button type="button" aria-label={`Add a set to ${label}`} onClick={onAdd}>
        <PlusIcon size={20} />
      </button>
    </div>
  );
}
