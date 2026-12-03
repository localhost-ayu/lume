import type { Cents } from './money';

export type SplitPart = {
  categoryId: string | null;
  amountCents: Cents;
};

export type SplitProblem = 'too-few' | 'missing-category' | 'wrong-sign' | 'mismatch';

export function splitRemainder(totalCents: Cents, parts: readonly SplitPart[]): Cents {
  return parts.reduce((remaining, part) => remaining - part.amountCents, totalCents);
}

export function splitProblem(totalCents: Cents, parts: readonly SplitPart[]): SplitProblem | null {
  if (parts.length < 2) {
    return 'too-few';
  }
  if (parts.some((part) => !part.categoryId)) {
    return 'missing-category';
  }
  if (
    parts.some(
      (part) => part.amountCents === 0 || Math.sign(part.amountCents) !== Math.sign(totalCents),
    )
  ) {
    return 'wrong-sign';
  }
  if (splitRemainder(totalCents, parts) !== 0) {
    return 'mismatch';
  }
  return null;
}

export function evenSplit(totalCents: Cents, count: number): Cents[] {
  const base = Math.trunc(totalCents / count);
  const extra = totalCents - base * count;
  return Array.from({ length: count }, (_, index) => (index === 0 ? base + extra : base));
}
