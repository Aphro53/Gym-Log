import { CheckIcon } from './icons.tsx';

const RADIUS = 11;
const LENGTH = 2 * Math.PI * RADIUS;

/** How far along an exercise is. The same numbers are written next to it. */
export function Ring({ done, total, skipped }: { done: number; total: number; skipped: boolean }) {
  if (!skipped && total > 0 && done === total) {
    return (
      <span className="ring ring-done">
        <CheckIcon size={18} />
      </span>
    );
  }
  return (
    <svg className="ring" viewBox="0 0 28 28" aria-hidden="true">
      <circle cx="14" cy="14" r={RADIUS} className={skipped ? 'ring-track ring-skipped' : 'ring-track'} />
      {done > 0 && !skipped && (
        <circle
          cx="14"
          cy="14"
          r={RADIUS}
          className="ring-fill"
          strokeDasharray={`${(done / total) * LENGTH} ${LENGTH}`}
          transform="rotate(-90 14 14)"
        />
      )}
    </svg>
  );
}
