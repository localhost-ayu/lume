import { describe, expect, it } from 'vitest';
import { monthStartBar, salaryDay } from './monthStart';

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
