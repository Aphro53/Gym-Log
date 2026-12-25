import { describe, expect, test } from 'vitest';
import { chartScale } from '../src/logic/chartScale.ts';

describe('chart scale', () => {
  test('covers every value with a few round gridlines', () => {
    expect(chartScale([55, 57.5, 62.5, 65]).ticks).toEqual([55, 60, 65]);
    expect(chartScale([1438, 1773]).ticks).toEqual([1400, 1600, 1800]);
    expect(chartScale([11, 11.5, 11.9]).ticks).toEqual([11, 11.5, 12]);
  });

  test('a single value, or the same one each time, sits between two lines', () => {
    for (const values of [[60], [60, 60, 60], [0.5], [1234.5]]) {
      const { min, max } = chartScale(values);
      expect(min).toBeLessThan(values[0]!);
      expect(max).toBeGreaterThan(values[0]!);
    }
  });

  test('bodyweight sets logged as 0 kg still get a scale, without going below zero', () => {
    const { min, max } = chartScale([0, 0]);
    expect(min).toBe(0);
    expect(max).toBeGreaterThan(0);
  });

  test('holds for any range: values inside, two to five lines, never negative', () => {
    for (let i = 0; i < 500; i += 1) {
      const low = (i * 7.31) % 400;
      const high = low + ((i * 13.7) % 97) / (1 + (i % 9));
      const { min, max, ticks } = chartScale([low, high]);
      expect(min).toBeLessThanOrEqual(low + 1e-9);
      expect(max).toBeGreaterThanOrEqual(high - 1e-9);
      expect(min).toBeGreaterThanOrEqual(0);
      expect(ticks.length).toBeGreaterThanOrEqual(2);
      expect(ticks.length).toBeLessThanOrEqual(5);
    }
  });
});
