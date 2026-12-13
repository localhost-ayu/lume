import { describe, expect, it } from 'vitest';
import { summarizeMonth } from './monthSummary';

const range = { start: '2026-12-01', end: '2026-12-04' };

describe('summarizeMonth', () => {
  const summary = summarizeMonth(
    [
      { amountCents: 500000, occurredOn: '2026-12-01', categoryId: 'salary' },
      { amountCents: -3290, occurredOn: '2026-12-01', categoryId: 'food' },
      { amountCents: -1500, occurredOn: '2026-12-03', categoryId: 'food' },
      { amountCents: -120000, occurredOn: '2026-12-02', categoryId: 'housing' },
      { amountCents: -800, occurredOn: '2026-12-02', categoryId: null },
      { amountCents: -99999, occurredOn: '2026-11-30', categoryId: 'food' },
      { amountCents: -20000, occurredOn: '2026-12-02', categoryId: null, isTransfer: true },
      { amountCents: -7000, occurredOn: '2026-12-02', categoryId: 'food', excluded: true },
      { amountCents: 479421, occurredOn: '2026-12-03', categoryId: null, pendingBillPayment: true },
    ],
    range,
  );

  it('totals income and expenses inside the range, ignoring transfers, excluded ones and unlinked bill payments', () => {
    expect(summary.incomeCents).toBe(500000);
    expect(summary.expenseCents).toBe(125590);
    expect(summary.netCents).toBe(374410);
    expect(summary.transactionCount).toBe(5);
  });

  it('groups expenses by category, largest first', () => {
    expect(summary.expensesByCategory).toEqual([
      { categoryId: 'housing', totalCents: 120000, count: 1 },
      { categoryId: 'food', totalCents: 4790, count: 2 },
      { categoryId: null, totalCents: 800, count: 1 },
    ]);
    expect(summary.incomeByCategory).toEqual([
      { categoryId: 'salary', totalCents: 500000, count: 1 },
    ]);
  });

  it('builds a cumulative daily balance for every day of the range', () => {
    expect(summary.daily).toEqual([
      { date: '2026-12-01', netCents: 496710, cumulativeCents: 496710 },
      { date: '2026-12-02', netCents: -120800, cumulativeCents: 375910 },
      { date: '2026-12-03', netCents: -1500, cumulativeCents: 374410 },
    ]);
  });

  it('handles an empty month', () => {
    const empty = summarizeMonth([], range);
    expect(empty.netCents).toBe(0);
    expect(empty.expensesByCategory).toEqual([]);
    expect(empty.daily).toHaveLength(3);
  });
});
