import { describe, expect, it } from 'vitest';
import {
  changeRatio,
  elapsedDays,
  expectedEntries,
  biggestExpenses,
  notableMoves,
  orbScale,
  projectMonth,
  relativeDay,
  reviewMinutes,
  sameDayDifference,
} from './monthOutlook';
import { summarizeMonth } from './monthSummary';

const december = { start: '2026-12-01', end: '2027-01-01' };

describe('expectedEntries', () => {
  it('lists every occurrence after a day and before the end', () => {
    const rent = {
      nextExpectedOn: '2026-12-20',
      cadence: 'monthly',
      expectedAmountCents: -145000,
    } as const;
    const gym = {
      nextExpectedOn: '2026-12-03',
      cadence: 'weekly',
      expectedAmountCents: -3000,
    } as const;
    const entries = expectedEntries([rent, gym], '2026-12-17', '2027-01-01');
    expect(entries.map((entry) => entry.date)).toEqual(['2026-12-20', '2026-12-24', '2026-12-31']);
    expect(entries[0]?.source).toBe(rent);
  });

  it('skips what is already past or after the end', () => {
    const salary = {
      nextExpectedOn: '2027-01-05',
      cadence: 'monthly',
      expectedAmountCents: 700000,
    } as const;
    expect(expectedEntries([salary], '2026-12-17', '2027-01-01')).toEqual([]);
  });
});

describe('projectMonth', () => {
  const summary = summarizeMonth(
    [
      { occurredOn: '2026-12-05', amountCents: 700000, categoryId: null },
      { occurredOn: '2026-12-10', amountCents: -189000, categoryId: null },
    ],
    december,
  );

  it('continues the balance from today with the expected amounts', () => {
    const projection = projectMonth(summary.daily, '2026-12-17', [
      { date: '2026-12-20', amountCents: -145000, source: null },
      { date: '2026-12-25', amountCents: -11990, source: null },
    ]);
    expect(projection?.todayIndex).toBe(16);
    expect(projection?.days[0]).toEqual({ date: '2026-12-17', cumulativeCents: 511000 });
    expect(projection?.days).toHaveLength(15);
    expect(projection?.endCents).toBe(511000 - 145000 - 11990);
  });

  it('has nothing to project outside the month', () => {
    expect(projectMonth(summary.daily, '2027-01-02', [])).toBeNull();
  });
});

describe('elapsedDays', () => {
  it('counts today inside the month, all days in the past and none ahead', () => {
    expect(elapsedDays(december, '2026-12-17')).toBe(17);
    expect(elapsedDays(december, '2027-02-01')).toBe(31);
    expect(elapsedDays(december, '2026-11-30')).toBe(0);
  });
});

describe('sameDayDifference', () => {
  const november = { start: '2026-11-01', end: '2026-12-01' };
  const current = summarizeMonth(
    [{ occurredOn: '2026-12-02', amountCents: 50000, categoryId: null }],
    december,
  );
  const previous = summarizeMonth(
    [
      { occurredOn: '2026-11-02', amountCents: 20000, categoryId: null },
      { occurredOn: '2026-11-20', amountCents: 90000, categoryId: null },
    ],
    november,
  );

  it('compares the balances at the same day of the month', () => {
    expect(sameDayDifference(current.daily, previous.daily, 17)).toBe(30000);
  });

  it('uses the last day when the previous month is shorter', () => {
    expect(sameDayDifference(current.daily, previous.daily, 31)).toBe(50000 - 110000);
  });

  it('has no answer before the month starts', () => {
    expect(sameDayDifference(current.daily, previous.daily, 0)).toBeNull();
  });
});

describe('notableMoves', () => {
  it('picks the largest moves up to a day, ignoring transfers', () => {
    const moves = notableMoves(
      [
        { occurredOn: '2026-12-05', amountCents: 700000, categoryId: null },
        { occurredOn: '2026-12-08', amountCents: -900000, categoryId: null, isTransfer: true },
        { occurredOn: '2026-12-10', amountCents: -189000, categoryId: null },
        { occurredOn: '2026-12-11', amountCents: -3290, categoryId: null },
        { occurredOn: '2026-12-20', amountCents: -800000, categoryId: null },
      ],
      '2026-12-17',
    );
    expect(moves.map((move) => move.amountCents)).toEqual([700000, -189000]);
  });
});

describe('biggestExpenses', () => {
  it('lists the largest expenses, ignoring income and transfers', () => {
    const expenses = biggestExpenses(
      [
        { occurredOn: '2026-12-05', amountCents: 700000, categoryId: null },
        { occurredOn: '2026-12-08', amountCents: -900000, categoryId: null, isTransfer: true },
        { occurredOn: '2026-12-10', amountCents: -189000, categoryId: null },
        { occurredOn: '2026-12-11', amountCents: -3290, categoryId: null },
        { occurredOn: '2026-12-12', amountCents: -44000, categoryId: null },
      ],
      2,
    );
    expect(expenses.map((expense) => expense.amountCents)).toEqual([-189000, -44000]);
  });
});

describe('orbScale', () => {
  it('grows with the share of income that is left, within bounds', () => {
    expect(orbScale(0, 500000)).toBe(0.55);
    expect(orbScale(-1000, 500000)).toBe(0.55);
    expect(orbScale(1000, 0)).toBe(0.55);
    expect(orbScale(250000, 500000)).toBeCloseTo(0.9);
    expect(orbScale(900000, 500000)).toBe(1.25);
  });
});

describe('changeRatio', () => {
  it('returns the relative change or nothing without a base', () => {
    expect(changeRatio(108, 100)).toBeCloseTo(0.08);
    expect(changeRatio(88, 100)).toBeCloseTo(-0.12);
    expect(changeRatio(50, 0)).toBeNull();
  });
});

describe('reviewMinutes', () => {
  it('estimates about 20 seconds per item, at least a minute', () => {
    expect(reviewMinutes(0)).toBe(0);
    expect(reviewMinutes(1)).toBe(1);
    expect(reviewMinutes(7)).toBe(2);
    expect(reviewMinutes(30)).toBe(10);
  });
});

describe('relativeDay', () => {
  it('names today and yesterday', () => {
    expect(relativeDay('2026-12-17', '2026-12-17')).toBe('today');
    expect(relativeDay('2026-12-16', '2026-12-17')).toBe('yesterday');
    expect(relativeDay('2026-12-15', '2026-12-17')).toBe('other');
  });
});
