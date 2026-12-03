import { describe, expect, it } from 'vitest';
import { evenSplit, splitProblem, splitRemainder } from './splits';
import { summarizeMonth } from './monthSummary';

const parts = [
  { categoryId: 'food', amountCents: -6000 },
  { categoryId: 'home', amountCents: -4000 },
];

describe('splitProblem', () => {
  it('accepts parts that add up to the total', () => {
    expect(splitProblem(-10000, parts)).toBeNull();
    expect(splitRemainder(-10000, parts)).toBe(0);
  });

  it.each([
    ['too-few', -10000, [parts[0]!]],
    ['missing-category', -10000, [parts[0]!, { categoryId: null, amountCents: -4000 }]],
    ['wrong-sign', -10000, [parts[0]!, { categoryId: 'home', amountCents: 4000 }]],
    [
      'wrong-sign',
      -10000,
      [
        { categoryId: 'food', amountCents: -10000 },
        { categoryId: 'home', amountCents: 0 },
      ],
    ],
    ['mismatch', -12000, parts],
  ] as const)('reports %s', (problem, total, given) => {
    expect(splitProblem(total, given)).toBe(problem);
  });
});

describe('evenSplit', () => {
  it('keeps the leftover cent in the first part', () => {
    expect(evenSplit(-1001, 3)).toEqual([-335, -333, -333]);
    expect(evenSplit(1000, 2)).toEqual([500, 500]);
  });
});

describe('summarizeMonth with splits', () => {
  it('spreads a split transaction over its categories', () => {
    const summary = summarizeMonth(
      [{ occurredOn: '2026-11-02', amountCents: -10000, categoryId: null, splits: parts }],
      { start: '2026-11-01', end: '2026-12-01' },
    );
    expect(summary.expenseCents).toBe(10000);
    expect(summary.expensesByCategory).toEqual([
      { categoryId: 'food', totalCents: 6000, count: 1 },
      { categoryId: 'home', totalCents: 4000, count: 1 },
    ]);
  });
});
