import { describe, expect, it } from 'vitest';
import { addMonths, daysBetween } from './dates';
import {
  cadenceOf,
  detectRecurrences,
  isOverdue,
  matchesExpectation,
  nextOccurrence,
  recurrenceKey,
  type RecurrenceSample,
} from './recurrence';

let nextId = 0;

function sample(
  occurredOn: string,
  amountCents = -5590,
  merchantKey = 'netflix',
): RecurrenceSample {
  return {
    id: `t${++nextId}`,
    accountId: 'card',
    merchantKey,
    description: 'Netflix',
    categoryId: 'leisure',
    occurredOn,
    amountCents,
  };
}

describe('date helpers', () => {
  it('counts days and adds months clamping the day', () => {
    expect(daysBetween('2026-01-30', '2026-03-01')).toBe(30);
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-28');
    expect(addMonths('2026-12-15', 1)).toBe('2027-01-15');
  });
});

describe('cadenceOf', () => {
  it.each([
    [7, 'weekly'],
    [30, 'monthly'],
    [28, 'monthly'],
    [365, 'yearly'],
    [15, null],
  ])('%d days → %s', (days, cadence) => {
    expect(cadenceOf(days)).toBe(cadence);
  });
});

describe('detectRecurrences', () => {
  it('finds a monthly subscription after three occurrences', () => {
    const [candidate, ...rest] = detectRecurrences([
      sample('2026-09-05'),
      sample('2026-10-05'),
      sample('2026-11-04', -5690),
    ]);
    expect(rest).toEqual([]);
    expect(candidate).toMatchObject({
      key: recurrenceKey('card', 'netflix', -1),
      cadence: 'monthly',
      expectedAmountCents: -5590,
      lastOccurredOn: '2026-11-04',
      nextExpectedOn: '2026-12-04',
    });
    expect(candidate?.transactionIds).toHaveLength(3);
  });

  it('needs at least three regular occurrences', () => {
    expect(detectRecurrences([sample('2026-10-05'), sample('2026-11-05')])).toEqual([]);
    expect(
      detectRecurrences([sample('2026-09-05'), sample('2026-09-20'), sample('2026-11-05')]),
    ).toEqual([]);
  });

  it('ignores amounts outside the tolerance', () => {
    expect(
      detectRecurrences([
        sample('2026-09-05', -2000),
        sample('2026-10-05', -9000),
        sample('2026-11-05', -2000),
      ]),
    ).toEqual([]);
  });

  it('uses only the latest regular run', () => {
    const [candidate] = detectRecurrences([
      sample('2026-01-10', -1000),
      sample('2026-08-05'),
      sample('2026-09-05'),
      sample('2026-10-05'),
      sample('2026-11-05'),
    ]);
    expect(candidate?.transactionIds).toHaveLength(4);
  });

  it('keeps a salary when an extra payment lands in between or after', () => {
    const salary = [
      sample('2026-09-05', 390000, 'pix de empresa'),
      sample('2026-10-06', 395000, 'pix de empresa'),
      sample('2026-11-05', 392000, 'pix de empresa'),
    ];
    const extra = (date: string) => sample(date, 100000, 'pix de empresa');
    for (const date of ['2026-10-30', '2026-11-20']) {
      const [candidate, ...rest] = detectRecurrences([...salary, extra(date)]);
      expect(rest).toEqual([]);
      expect(candidate).toMatchObject({
        cadence: 'monthly',
        expectedAmountCents: 392000,
        lastOccurredOn: '2026-11-05',
      });
      expect(candidate?.transactionIds).toHaveLength(3);
    }
  });

  it('does not pick a monthly pattern out of frequent purchases', () => {
    const lunches = ['2026-10-12', '2026-10-15', '2026-10-28'].map((date) => sample(date, -9000));
    expect(
      detectRecurrences([
        sample('2026-09-05', -2000),
        sample('2026-10-05', -2000),
        ...lunches,
        sample('2026-11-05', -2000),
      ]),
    ).toEqual([]);
  });

  it('does not call it weekly when other purchases mix in', () => {
    expect(
      detectRecurrences([
        ...['2026-10-12', '2026-10-20', '2026-10-28'].map((date) => sample(date, -6700)),
        sample('2026-11-05', -2000),
      ]),
    ).toEqual([]);
  });

  it('finds a monthly bill whose amount varies after four occurrences', () => {
    const bill = [
      sample('2026-08-06', -31000, 'luz'),
      sample('2026-09-05', -22600, 'luz'),
      sample('2026-10-06', -22000, 'luz'),
      sample('2026-11-05', -17900, 'luz'),
    ];
    expect(detectRecurrences(bill)[0]).toMatchObject({
      cadence: 'monthly',
      expectedAmountCents: -22300,
      toleranceCents: 8700,
    });
    expect(detectRecurrences(bill.slice(1))).toEqual([]);
    expect(
      detectRecurrences(bill.map((item) => ({ ...item, description: 'Pagamento de fatura' }))),
    ).toEqual([]);
  });

  it('detects weekly income and skips known or empty merchants', () => {
    const weekly = ['2026-11-01', '2026-11-08', '2026-11-15'].map((date) =>
      sample(date, 20000, 'freela'),
    );
    expect(detectRecurrences(weekly)[0]?.cadence).toBe('weekly');
    expect(detectRecurrences(weekly, new Set([recurrenceKey('card', 'freela', 1)]))).toEqual([]);
    expect(
      detectRecurrences(['2026-09-05', '2026-10-05', '2026-11-05'].map((d) => sample(d, -1, ''))),
    ).toEqual([]);
  });
});

describe('expectations', () => {
  const expectation = {
    accountId: 'card',
    merchantKey: 'netflix',
    expectedAmountCents: -5590,
    toleranceCents: 559,
    cadence: 'monthly' as const,
    nextExpectedOn: '2026-12-05',
  };

  it('matches a transaction near the expected date and amount', () => {
    expect(matchesExpectation(expectation, sample('2026-12-08', -5990))).toBe(true);
    expect(matchesExpectation(expectation, sample('2026-12-20'))).toBe(false);
    expect(matchesExpectation(expectation, sample('2026-12-05', -9000))).toBe(false);
    expect(matchesExpectation(expectation, sample('2026-12-05', 5590))).toBe(false);
    expect(matchesExpectation(expectation, sample('2026-12-05', -5590, 'spotify'))).toBe(false);
  });

  it('is overdue only after the match window', () => {
    expect(isOverdue(expectation, '2026-12-12')).toBe(false);
    expect(isOverdue(expectation, '2026-12-13')).toBe(true);
  });

  it('computes the next occurrence by cadence', () => {
    expect(nextOccurrence('2026-12-05', 'weekly')).toBe('2026-12-12');
    expect(nextOccurrence('2026-12-05', 'monthly')).toBe('2027-01-05');
    expect(nextOccurrence('2026-12-05', 'yearly')).toBe('2027-12-05');
  });
});
