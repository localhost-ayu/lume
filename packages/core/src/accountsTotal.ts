import type { Cents } from './money';

export type AccountValue = { valueCents: Cents; includeInTotal: boolean };

export function accountsTotal(values: readonly AccountValue[]): Cents {
  return values.reduce((sum, value) => (value.includeInTotal ? sum + value.valueCents : sum), 0);
}

export type Pillar = { height: number; negative: boolean };

const minimumHeight = 6;
const negativeStretch = 2.2;

export function pillarHeights(values: readonly Cents[], up: number, down: number): Pillar[] {
  const largest = Math.max(1, ...values.map((value) => Math.abs(value)));
  return values.map((value) => {
    const negative = value < 0;
    const scaled = Math.round(
      (Math.abs(value) / largest) * (negative ? down * negativeStretch : up),
    );
    return {
      negative,
      height: Math.min(negative ? down : up, Math.max(minimumHeight, scaled)),
    };
  });
}
