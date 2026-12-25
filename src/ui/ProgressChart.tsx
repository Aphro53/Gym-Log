import { useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { chartScale } from '../logic/chartScale.ts';
import { formatDate } from '../logic/dates.ts';

interface Point {
  startedAt: string;
  value: number;
}

interface Props {
  title: string;
  note?: string;
  /** Oldest first, at least one. */
  points: Point[];
  format: (value: number) => string;
}

const HEIGHT = 132;
const PAD = { top: 10, right: 8, bottom: 22, left: 46 };
/** Past this many sessions, dots would merge into the line. */
const MAX_DOTS = 24;

/**
 * One measure over time. The reading sits in the heading instead of a tooltip,
 * where a finger would cover it: the latest session by default, or whichever
 * one is touched. Every value is also in the history list below the charts.
 */
export function ProgressChart({ title, note, points, format }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);

  useLayoutEffect(() => {
    const element = box.current!;
    const measure = (): void => setWidth(element.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const last = points.length - 1;
  const index = Math.min(picked ?? last, last);
  const reading = points[index]!;

  const scale = chartScale(points.map((point) => point.value));
  const times = points.map((point) => Date.parse(point.startedAt));
  const start = times[0]!;
  const span = times[last]! - start;
  const plotWidth = Math.max(0, width - PAD.left - PAD.right);
  const plotHeight = HEIGHT - PAD.top - PAD.bottom;
  const x = (i: number): number => PAD.left + (span === 0 ? plotWidth / 2 : ((times[i]! - start) / span) * plotWidth);
  const y = (value: number): number => PAD.top + (1 - (value - scale.min) / (scale.max - scale.min)) * plotHeight;

  const pick = (event: PointerEvent): void => {
    const at = event.clientX - box.current!.getBoundingClientRect().left;
    let nearest = 0;
    points.forEach((_, i) => {
      if (Math.abs(x(i) - at) < Math.abs(x(nearest) - at)) nearest = i;
    });
    setPicked(nearest);
  };

  const step = (event: KeyboardEvent): void => {
    const by = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[event.key];
    if (!by) return;
    event.preventDefault();
    setPicked(Math.max(0, Math.min(last, index + by)));
  };

  return (
    <figure className="chart">
      <figcaption>
        <span className="chart-title">{title}</span>
        <span className="chart-reading">
          <strong>{format(reading.value)}</strong> kg
        </span>
        <span className="muted">{formatDate(reading.startedAt)}</span>
      </figcaption>
      <div
        ref={box}
        className="chart-plot"
        role="slider"
        tabIndex={0}
        aria-label={`${title} by session`}
        aria-valuemin={1}
        aria-valuemax={points.length}
        aria-valuenow={index + 1}
        aria-valuetext={`${format(reading.value)} kg, ${formatDate(reading.startedAt)}`}
        onPointerDown={pick}
        onPointerMove={(event) => {
          if (event.pointerType === 'mouse' || event.buttons > 0) pick(event);
        }}
        onPointerLeave={() => setPicked(null)}
        onKeyDown={step}
        onBlur={() => setPicked(null)}
      >
        {width > 0 && (
          <svg width={width} height={HEIGHT} aria-hidden="true">
            {scale.ticks.map((tick) => (
              <g key={tick}>
                <line className="chart-grid" x1={PAD.left} x2={width - PAD.right} y1={y(tick)} y2={y(tick)} />
                <text className="chart-label" x={PAD.left - 8} y={y(tick)} dy="0.35em" textAnchor="end">
                  {format(tick)}
                </text>
              </g>
            ))}
            {picked !== null && (
              <line className="chart-cursor" x1={x(index)} x2={x(index)} y1={PAD.top} y2={PAD.top + plotHeight} />
            )}
            <polyline className="chart-line" points={points.map((point, i) => `${x(i)},${y(point.value)}`).join(' ')} />
            {points.length <= MAX_DOTS &&
              points.map((point, i) => <circle key={point.startedAt} className="chart-dot" cx={x(i)} cy={y(point.value)} r="3" />)}
            <circle className="chart-dot chart-dot-main" cx={x(index)} cy={y(reading.value)} r="5" />
            <text className="chart-label" x={PAD.left} y={HEIGHT - 4}>
              {span > 0 && formatDate(points[0]!.startedAt)}
            </text>
            <text className="chart-label" x={width - PAD.right} y={HEIGHT - 4} textAnchor="end">
              {span > 0 && formatDate(points[last]!.startedAt)}
            </text>
          </svg>
        )}
      </div>
      {note && <p className="muted chart-note">{note}</p>}
    </figure>
  );
}
