import type { Cents } from './money';
import { isBillPayment, type TransferPair } from './transfers';

export const minimumPartCents = 100;
const partStep = 10;

function roundToStep(cents: Cents): Cents {
  return Math.round(cents / partStep) * partStep;
}

export function splitBoundaries(parts: readonly Cents[]): Cents[] {
  let sum = 0;
  return parts.map((cents) => (sum += cents));
}

export function moveSplitBoundary(
  parts: readonly Cents[],
  index: number,
  position: Cents,
): Cents[] {
  const bounds = splitBoundaries(parts);
  const previous = index === 0 ? 0 : (bounds[index - 1] ?? 0);
  const following = bounds[index + 1];
  if (following === undefined) {
    return [...parts];
  }
  const low = previous + minimumPartCents;
  const high = following - minimumPartCents;
  if (low > high) {
    return [...parts];
  }
  const at = Math.min(high, Math.max(low, roundToStep(position)));
  const next = [...parts];
  next[index] = at - previous;
  next[index + 1] = following - at;
  return next;
}

export function addSplitPart(parts: readonly Cents[]): { parts: Cents[]; index: number } {
  const largest = parts.reduce(
    (best, cents, index) => (cents > (parts[best] ?? 0) ? index : best),
    0,
  );
  const half = roundToStep((parts[largest] ?? 0) / 2);
  const next = [...parts];
  next[largest] = (next[largest] ?? 0) - half;
  next.splice(largest + 1, 0, half);
  return { parts: next, index: largest + 1 };
}

export function mergeSplitPart(parts: readonly Cents[], index: number): Cents[] {
  if (parts.length < 2) {
    return [...parts];
  }
  const into = index === 0 ? 1 : index - 1;
  return parts
    .map((cents, position) => (position === into ? cents + (parts[index] ?? 0) : cents))
    .filter((_, position) => position !== index);
}

export type SplitTemplate = { categoryId: string; share: number }[];

export function splitTemplate(
  parts: readonly { categoryId: string; cents: Cents }[],
): SplitTemplate {
  const total = parts.reduce((sum, part) => sum + part.cents, 0);
  return parts.map((part) => ({
    categoryId: part.categoryId,
    share: total === 0 ? 0 : part.cents / total,
  }));
}

export function applySplitTemplate(template: SplitTemplate, totalCents: Cents): Cents[] {
  const cents = template.map((part) => Math.round(part.share * totalCents));
  const drift = totalCents - cents.reduce((sum, value) => sum + value, 0);
  if (cents.length > 0) {
    cents[0] = (cents[0] ?? 0) + drift;
  }
  return cents;
}

export type TransferReason =
  | { kind: 'sameAmount' }
  | { kind: 'sameDay' }
  | { kind: 'daysApart'; days: number }
  | { kind: 'billPayment' }
  | { kind: 'ownAccounts' };

export function transferReasons(
  pair: Pick<TransferPair, 'daysApart'>,
  descriptions: readonly string[],
): TransferReason[] {
  return [
    { kind: 'sameAmount' },
    pair.daysApart === 0 ? { kind: 'sameDay' } : { kind: 'daysApart', days: pair.daysApart },
    descriptions.some(isBillPayment) ? { kind: 'billPayment' } : { kind: 'ownAccounts' },
  ];
}
