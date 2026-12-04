import { describe, expect, it } from 'vitest';
import {
  historyHeights,
  recurrenceCommitment,
  recurrenceMonth,
  type TrackedRecurrence,
} from './recurrenceMonth';

const months = [
  { start: '2026-10-01', end: '2026-11-01' },
  { start: '2026-11-01', end: '2026-12-01' },
  { start: '2026-12-01', end: '2027-01-01' },
];

function recurrence(patch: Partial<TrackedRecurrence> & { id: string }): TrackedRecurrence {
  return {
    accountId: 'acc',
    merchantKey: patch.id,
    expectedAmountCents: -5000,
    toleranceCents: 500,
    cadence: 'monthly',
    nextExpectedOn: '2026-12-20',
    ...patch,
  };
}

describe('recurrenceMonth', () => {
  it('marks what came this month with the paid amount and history per month', () => {
    const [entry] = recurrenceMonth(
      [recurrence({ id: 'rent', nextExpectedOn: '2027-01-10' })],
      [
        { recurrenceId: 'rent', occurredOn: '2026-10-10', amountCents: -5000 },
        { recurrenceId: 'rent', occurredOn: '2026-12-10', amountCents: -5100 },
      ],
      [],
      months,
      '2026-12-17',
    );
    expect(entry).toMatchObject({
      state: 'came',
      date: '2026-12-10',
      amountCents: -5100,
      history: [-5000, null, -5100],
    });
  });

  it('finds an unlinked charge whose amount moved beyond the tolerance', () => {
    const [entry] = recurrenceMonth(
      [recurrence({ id: 'netflix', expectedAmountCents: -3990, nextExpectedOn: '2026-12-12' })],
      [],
      [
        {
          id: 'tx1',
          accountId: 'acc',
          merchantKey: 'netflix',
          occurredOn: '2026-12-12',
          amountCents: -5590,
        },
        {
          id: 'other',
          accountId: 'acc',
          merchantKey: 'netflix',
          occurredOn: '2026-12-12',
          amountCents: 5590,
        },
      ],
      months,
      '2026-12-17',
    );
    expect(entry?.state).toBe('changed');
    expect(entry?.changed?.id).toBe('tx1');
    expect(entry?.history.at(-1)).toBe(-5590);
  });

  it('splits what is still due into overdue, expected and later', () => {
    const entries = recurrenceMonth(
      [
        recurrence({ id: 'light', nextExpectedOn: '2026-12-05' }),
        recurrence({ id: 'rent', nextExpectedOn: '2026-12-20' }),
        recurrence({ id: 'yearly', cadence: 'yearly', nextExpectedOn: '2027-03-01' }),
      ],
      [],
      [],
      months,
      '2026-12-17',
    );
    expect(entries.map((entry) => [entry.recurrence.id, entry.state])).toEqual([
      ['light', 'overdue'],
      ['rent', 'expected'],
      ['yearly', 'later'],
    ]);
  });

  it('adds up the committed outgoing amount and how much already left', () => {
    expect(
      recurrenceCommitment([
        { state: 'came', amountCents: -5000 },
        { state: 'expected', amountCents: -2000 },
        { state: 'came', amountCents: 700000 },
        { state: 'later', amountCents: -9000 },
      ]),
    ).toEqual({ committedCents: 7000, paidCents: 5000 });
  });

  it('scales history bars against the largest month', () => {
    expect(historyHeights([-5000, null, -2500])).toEqual([100, 0, 50]);
    expect(historyHeights([null, null])).toEqual([0, 0]);
  });
});
