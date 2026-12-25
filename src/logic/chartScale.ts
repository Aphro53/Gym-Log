export interface ChartScale {
  min: number;
  max: number;
  ticks: number[];
}

/** A tidy axis around the values: two to four gridlines on round numbers. */
export function chartScale(values: readonly number[]): ChartScale {
  const low = Math.min(...values);
  const high = Math.max(...values);
  const spread = high - low || Math.max(high * 0.1, 1);
  const magnitude = 10 ** Math.floor(Math.log10(spread / 2));
  const step = [1, 2, 2.5, 5, 10].map((factor) => factor * magnitude).find((size) => size >= spread / 2)!;

  let first = Math.floor(low / step);
  let last = Math.ceil(high / step);
  if (first === last) {
    first -= 1;
    last += 1;
  }
  first = Math.max(0, first);
  const ticks = Array.from({ length: last - first + 1 }, (_, i) => Number(((first + i) * step).toPrecision(12)));
  return { min: ticks[0]!, max: ticks.at(-1)!, ticks };
}
