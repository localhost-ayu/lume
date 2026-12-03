import { describe, expect, it } from 'vitest';
import { isMonthPendingClose, reviewMonth } from './monthReview';

const november = { start: '2026-11-01', end: '2026-12-01' };
const october = { start: '2026-10-01', end: '2026-11-01' };

function spend(id: string, occurredOn: string, amountCents: number, categoryId: string | null) {
  return { id, occurredOn, amountCents, categoryId };
}

const previous = [
  spend('p1', '2026-10-03', -10000, 'food'),
  spend('p2', '2026-10-10', -5000, 'fun'),
  spend('p3', '2026-10-05', 300000, 'salary'),
];

const current = [
  spend('c1', '2026-11-03', -12000, 'food'),
  spend('c2', '2026-11-04', -40000, 'home'),
  spend('c3', '2026-11-05', 320000, 'salary'),
  spend('c4', '2026-11-06', -2000, null),
  { ...spend('c5', '2026-11-07', -99999, null), isTransfer: true },
];

describe('reviewMonth', () => {
  const review = reviewMonth(current, november, previous, october);

  it('compares totals with the previous month', () => {
    expect(review.current.expenseCents).toBe(54000);
    expect(review.expenseDeltaCents).toBe(54000 - 15000);
    expect(review.incomeDeltaCents).toBe(20000);
  });

  it('lists this month categories by size', () => {
    expect(review.categories.map((change) => change.categoryId)).toEqual(['home', 'food', null]);
    expect(review.categories[1]).toEqual({
      categoryId: 'food',
      currentCents: 12000,
      previousCents: 10000,
      deltaCents: 2000,
    });
  });

  it('highlights the biggest changes in both directions', () => {
    expect(review.biggestChanges.map((change) => [change.categoryId, change.deltaCents])).toEqual([
      ['home', 40000],
      ['fun', -5000],
      ['food', 2000],
    ]);
  });

  it('picks the largest expenses, ignoring transfers', () => {
    expect(review.largestExpenses.map((transaction) => transaction.id)).toEqual(['c2', 'c1', 'c4']);
  });

  it('skips comparisons when there is no previous month', () => {
    expect(reviewMonth(current, november, [], october).biggestChanges).toEqual([]);
  });
});

describe('isMonthPendingClose', () => {
  it('asks to close a month with transactions that is not closed yet', () => {
    expect(isMonthPendingClose(october, [], 3)).toBe(true);
    expect(isMonthPendingClose(october, ['2026-10-01'], 3)).toBe(false);
    expect(isMonthPendingClose(october, [], 0)).toBe(false);
  });
});
