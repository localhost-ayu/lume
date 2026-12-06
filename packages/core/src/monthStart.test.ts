import { describe, expect, it } from 'vitest';
import { financialMonth, shiftFinancialMonth } from './dates';
import {
  fixedDayRule,
  isMonthStartRule,
  monthStartBar,
  monthStartOf,
  plannedPayday,
  salaryDay,
} from './monthStart';

describe('salaryDay', () => {
  it('finds the day the largest income lands on most months', () => {
    expect(
      salaryDay([
        { occurredOn: '2026-09-05', amountCents: 500000 },
        { occurredOn: '2026-09-20', amountCents: 30000 },
        { occurredOn: '2026-10-05', amountCents: 500000 },
        { occurredOn: '2026-11-04', amountCents: 500000 },
        { occurredOn: '2026-11-05', amountCents: 2000 },
      ]),
    ).toBe(5);
  });

  it('needs the day to repeat in at least two months', () => {
    expect(salaryDay([{ occurredOn: '2026-11-05', amountCents: 500000 }])).toBeNull();
    expect(salaryDay([])).toBeNull();
  });

  it('ignores outgoing amounts and caps late days at 28', () => {
    expect(
      salaryDay([
        { occurredOn: '2026-09-30', amountCents: 400000 },
        { occurredOn: '2026-10-31', amountCents: 400000 },
        { occurredOn: '2026-10-10', amountCents: -900000 },
      ]),
    ).toBe(28);
  });
});

describe('monthStartBar', () => {
  it('spans the calendar month when the month starts on day 1', () => {
    const bar = monthStartBar('2026-12-17', 1);
    expect(bar).toMatchObject({
      firstMonth: '2026-12-01',
      secondMonth: '2027-01-01',
      start: '2026-12-01',
      lastDay: '2026-12-31',
      offsetPercent: 0,
    });
    expect(bar.widthPercent).toBeCloseTo(50);
  });

  it('crosses into the next month for a later start day', () => {
    const bar = monthStartBar('2026-12-17', 5);
    expect(bar.start).toBe('2026-12-05');
    expect(bar.lastDay).toBe('2027-01-04');
    expect(bar.offsetPercent).toBeCloseTo((4 / 62) * 100);
  });

  it('starts in the previous month before the start day', () => {
    const bar = monthStartBar('2026-12-03', 10);
    expect(bar.firstMonth).toBe('2026-11-01');
    expect(bar.start).toBe('2026-11-10');
    expect(bar.lastDay).toBe('2026-12-09');
  });
});

describe('payday month start', () => {
  const fifthBusinessDay = { kind: 'businessDay', nth: 5, saturday: 'before' } as const;

  it('pays on the friday before when the fifth business day is a saturday', () => {
    expect(plannedPayday(fifthBusinessDay, 2026, 11)).toBe('2026-12-04');
    expect(plannedPayday(fifthBusinessDay, 2026, 10)).toBe('2026-11-06');
    expect(plannedPayday({ ...fifthBusinessDay, saturday: 'keep' }, 2026, 11)).toBe('2026-12-05');
  });

  it('skips new year and sundays when counting business days', () => {
    expect(plannedPayday(fifthBusinessDay, 2027, 0)).toBe('2027-01-07');
    expect(plannedPayday(fifthBusinessDay, 2027, 1)).toBe('2027-02-05');
  });

  it('moves a fixed day off weekends and holidays when asked', () => {
    expect(plannedPayday({ kind: 'day', day: 5, nonBankingDay: 'before' }, 2026, 11)).toBe(
      '2026-12-04',
    );
    expect(plannedPayday({ kind: 'day', day: 5, nonBankingDay: 'after' }, 2026, 11)).toBe(
      '2026-12-07',
    );
    expect(plannedPayday({ kind: 'day', day: 25, nonBankingDay: 'before' }, 2026, 11)).toBe(
      '2026-12-24',
    );
    expect(plannedPayday(fixedDayRule(5), 2026, 11)).toBe('2026-12-05');
  });

  it('builds financial months from the payday', () => {
    const start = monthStartOf(fifthBusinessDay);
    expect(financialMonth('2026-12-06', start)).toEqual({
      start: '2026-12-04',
      end: '2027-01-07',
    });
    expect(financialMonth('2026-12-03', start)).toEqual({
      start: '2026-11-06',
      end: '2026-12-04',
    });
    const december = financialMonth('2026-12-06', start);
    expect(shiftFinancialMonth(december, -1, start)).toEqual({
      start: '2026-11-06',
      end: '2026-12-04',
    });
    expect(shiftFinancialMonth(december, 1, start)).toEqual({
      start: '2027-01-07',
      end: '2027-02-05',
    });
  });

  it('follows the real salary deposit when it lands near the planned day', () => {
    const start = monthStartOf(fifthBusinessDay, ['2026-12-03', '2026-11-20']);
    expect(financialMonth('2026-12-03', start).start).toBe('2026-12-03');
    expect(financialMonth('2026-11-25', start).start).toBe('2026-11-06');
  });

  it('matches the plain day rule on day 1', () => {
    expect(financialMonth('2026-12-03', monthStartOf(fixedDayRule(1)))).toEqual(
      financialMonth('2026-12-03', 1),
    );
  });

  it('validates stored rules', () => {
    expect(isMonthStartRule(fifthBusinessDay)).toBe(true);
    expect(isMonthStartRule(fixedDayRule(28))).toBe(true);
    expect(isMonthStartRule(fixedDayRule(29))).toBe(false);
    expect(isMonthStartRule({ kind: 'businessDay', nth: 0, saturday: 'keep' })).toBe(false);
    expect(isMonthStartRule(5)).toBe(false);
  });
});
