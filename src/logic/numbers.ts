/** What a weight field accepts while typing: a comma or a dot, whichever the keypad offers. */
const WEIGHT_TEXT = /^\d{0,4}(?:[.,]\d{0,3})?$/;
const REPS_TEXT = /^\d{0,3}$/;

export const isWeightText = (text: string): boolean => WEIGHT_TEXT.test(text);
export const isRepsText = (text: string): boolean => REPS_TEXT.test(text);

/** Kilograms, or null if there is no usable number yet. Zero is allowed, for bodyweight. */
export function parseWeight(text: string): number | null {
  const trimmed = text.trim();
  if (!isWeightText(trimmed) || !/\d/.test(trimmed)) return null;
  return Number(trimmed.replace(',', '.'));
}

/** Whole reps, at least 1, or null. */
export function parseReps(text: string): number | null {
  const trimmed = text.trim();
  if (!isRepsText(trimmed)) return null;
  const reps = Number(trimmed);
  return reps >= 1 ? reps : null;
}

/** At most three decimals and no trailing zeros: 60, 62.5, 1.125. */
export function formatWeight(kg: number): string {
  return String(Math.round(kg * 1000) / 1000);
}

export function formatSet(set: { weight: number; reps: number }): string {
  return `${formatWeight(set.weight)} × ${set.reps}`;
}

const grouped = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 0 });
const oneDecimal = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 1 });

/** Whole kilograms with thousands separators, for volume. */
export const formatVolume = (kg: number): string => grouped.format(kg);

/** One decimal, for estimates that would otherwise look more exact than they are. */
export const formatEstimate = (kg: number): string => oneDecimal.format(kg);

/** "+2.5", "−1", "0". Uses a real minus sign so it lines up with the plus. */
export function formatChange(change: number, format: (value: number) => string = formatWeight): string {
  const size = format(Math.abs(change));
  if (Number(size.replace(/,/g, '')) === 0) return '0';
  return `${change > 0 ? '+' : '−'}${size}`;
}

export function plural(count: number, one: string, many = `${one}s`): string {
  return `${count} ${count === 1 ? one : many}`;
}

/** 1st, 2nd, 3rd, 4th, 11th, 21st. */
export function ordinal(n: number): string {
  const teen = n % 100 >= 11 && n % 100 <= 13;
  const suffix = teen ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th');
  return `${n}${suffix}`;
}
