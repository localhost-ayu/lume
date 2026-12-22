import { describe, expect, it } from 'vitest';
import {
  buildPlan,
  changePlan,
  comingRecurrences,
  guessedIncome,
  planFor,
  suggestedAmount,
} from './plan';

const december = { start: '2026-12-01', end: '2027-01-01' };

describe('planFor', () => {
  const months = {
    '2026-10-01': { incomeCents: null, amounts: { food: 50000 } },
    '2026-12-01': { incomeCents: 400000, amounts: { food: 60000 } },
  };

  it('uses the month itself, or the latest one before it', () => {
    expect(planFor(months, '2026-12-01')).toMatchObject({
      amounts: { food: 60000 },
      inheritedFrom: null,
    });
    expect(planFor(months, '2026-11-01')).toMatchObject({
      amounts: { food: 50000 },
      inheritedFrom: '2026-10-01',
    });
    expect(planFor(months, '2026-09-01')).toEqual({
      incomeCents: null,
      amounts: {},
      inheritedFrom: null,
    });
  });
});

describe('changePlan', () => {
  it('undoes only what it changed', () => {
    const start = '2026-12-01';
    const home = changePlan({}, start, { amounts: { home: 100000 } });
    const fun = changePlan(home.months, start, { amounts: { fun: 20000 }, incomeCents: 500000 });
    expect(home.undo(fun.months)).toEqual({
      [start]: { incomeCents: 500000, amounts: { fun: 20000 } },
    });
    expect(home.undo(fun.undo(fun.months))).toEqual({});
  });

  it('keeps a value changed after what is undone', () => {
    const start = '2026-12-01';
    const all = changePlan({}, start, { amounts: { home: 140000, food: 88000 }, incomeCents: 1 });
    const later = changePlan(all.months, start, { amounts: { home: 150000 }, incomeCents: 2 });
    expect(all.undo(later.months)).toEqual({
      [start]: { incomeCents: 2, amounts: { home: 150000 } },
    });
  });

  it('goes back to following the month before', () => {
    const months = { '2026-11-01': { incomeCents: null, amounts: { home: 90000 } } };
    const change = changePlan(months, '2026-12-01', { amounts: { home: null } });
    expect(planFor(change.months, '2026-12-01').amounts).toEqual({});
    expect(change.undo(change.months)).toEqual(months);
  });
});

describe('guessedIncome', () => {
  it('does not let a small early income hide the usual one', () => {
    expect(guessedIncome(500, 520000, false)).toBe(520000);
    expect(guessedIncome(600000, 520000, false)).toBe(600000);
    expect(guessedIncome(500, 520000, true)).toBe(500);
  });
});

describe('comingRecurrences', () => {
  const rent = {
    nextExpectedOn: '2026-12-10',
    cadence: 'monthly',
    expectedAmountCents: -150000,
    description: 'Aluguel',
    categoryId: 'home',
  } as const;

  it('keeps what is late or due today in the month in progress', () => {
    const dates = (today: string) =>
      comingRecurrences([rent], december, today).map((entry) => entry.on);
    expect(dates('2026-12-10')).toEqual(['2026-12-10']);
    expect(dates('2026-12-15')).toEqual(['2026-12-10']);
    expect(dates('2027-01-02')).toEqual([]);
  });

  it('looks ahead to a month that has not started and skips card bills', () => {
    const january = { start: '2027-01-01', end: '2027-02-01' };
    const bill = { ...rent, description: 'Pagamento de fatura' };
    expect(comingRecurrences([rent, bill], january, '2026-12-05')).toEqual([
      { on: '2027-01-10', amountCents: -150000, categoryId: 'home', description: 'Aluguel' },
    ]);
  });
});

describe('buildPlan', () => {
  const plan = buildPlan({
    amounts: { food: 80000, fun: 10000 },
    spent: new Map([
      ['food', 30000],
      ['fun', 15000],
      ['health', 5000],
      [null, 2000],
    ]),
    coming: new Map([['food', 10000]]),
    averages: new Map([['pets', 9000]]),
    incomeCents: 200000,
  });

  it('says what is left of each amount after what still comes', () => {
    expect(plan.rows.map((row) => [row.categoryId, row.plannedCents, row.leftCents])).toEqual([
      ['food', 80000, 40000],
      ['fun', 10000, -5000],
      ['health', null, -5000],
      ['pets', null, 0],
    ]);
  });

  it('takes the plan and everything outside it from the income', () => {
    expect(plan.plannedCents).toBe(90000);
    expect(plan.outsideCents).toBe(5000 + 5000 + 2000);
    expect(plan.freeCents).toBe(200000 - 90000 - 12000);
  });
});

describe('suggestedAmount', () => {
  it('rounds up and never suggests less than what is already committed', () => {
    expect(suggestedAmount({ averageCents: 43210, spentCents: 0, comingCents: 0 })).toBe(44000);
    expect(suggestedAmount({ averageCents: 1000, spentCents: 5000, comingCents: 2001 })).toBe(8000);
  });
});
