import { describe, expect, it } from 'vitest';
import {
  checkBalance,
  periodGaps,
  statementCoverage,
  statementPeriod,
  type BalanceCheckInput,
} from './balanceCheck';

const base: BalanceCheckInput = {
  bankCents: 6632,
  lumeCents: 6632,
  openingCents: 0,
  isCard: false,
  periods: [
    { start: '2026-10-01', end: '2026-11-01' },
    { start: '2026-11-01', end: '2026-12-01' },
  ],
  statementOpeningCents: null,
  earlierBillPaymentCents: null,
};

describe('statementCoverage', () => {
  it('spans from the first statement to the last, with the holes between them', () => {
    expect(
      statementCoverage([
        { start: '2026-12-01', end: '2026-12-07' },
        { start: '2026-10-01', end: '2026-11-01' },
      ]),
    ).toEqual({
      start: '2026-10-01',
      end: '2026-12-07',
      gaps: [{ start: '2026-11-01', end: '2026-12-01' }],
    });
  });

  it('ignores short holes, like the days at the edges of a month without movement', () => {
    expect(
      statementCoverage([
        { start: '2026-11-03', end: '2026-11-29' },
        { start: '2026-12-02', end: '2026-12-07' },
      ])?.gaps,
    ).toEqual([]);
  });

  it('is empty without statements', () => {
    expect(statementCoverage([])).toBeNull();
  });
});

describe('periodGaps', () => {
  it('finds the months between statements that were never imported', () => {
    expect(
      periodGaps([
        { start: '2026-12-01', end: '2026-12-05' },
        { start: '2026-05-01', end: '2026-06-01' },
        { start: '2026-07-01', end: '2026-08-01' },
        { start: '2026-10-01', end: '2026-11-01' },
      ]),
    ).toEqual([
      { start: '2026-06-01', end: '2026-07-01' },
      { start: '2026-08-01', end: '2026-10-01' },
      { start: '2026-11-01', end: '2026-12-01' },
    ]);
  });

  it('accepts statements that overlap', () => {
    expect(
      periodGaps([
        { start: '2026-09-08', end: '2026-12-05' },
        { start: '2026-09-01', end: '2026-10-01' },
        { start: '2026-10-01', end: '2026-11-01' },
      ]),
    ).toEqual([]);
  });
});

describe('checkBalance', () => {
  it('matches within two cents, since banks round', () => {
    expect(checkBalance({ ...base, bankCents: 6633 })).toMatchObject({ matches: true });
  });

  it('points to missing months before anything else', () => {
    const check = checkBalance({
      ...base,
      bankCents: 6632,
      lumeCents: 37716,
      periods: [...base.periods, { start: '2026-12-05', end: '2026-12-06' }],
    });
    expect(check).toEqual({
      differenceCents: -31084,
      matches: false,
      causes: [{ kind: 'missing-period', range: { start: '2026-12-01', end: '2026-12-05' } }],
    });
  });

  it('suggests the balance printed before the first statement row', () => {
    const check = checkBalance({
      ...base,
      bankCents: 281097,
      lumeCents: 215009,
      statementOpeningCents: 66088,
    });
    expect(check.causes).toEqual([
      { kind: 'opening-balance', suggestedOpeningCents: 66088, fromStatement: true },
    ]);
  });

  it('falls back to the plain difference as a starting balance', () => {
    const check = checkBalance({ ...base, bankCents: 10000, lumeCents: 4000, openingCents: 1000 });
    expect(check.causes).toEqual([
      { kind: 'opening-balance', suggestedOpeningCents: 7000, fromStatement: false },
    ]);
  });

  it('recognises a card bill whose previous bill was never imported', () => {
    const check = checkBalance({
      ...base,
      isCard: true,
      bankCents: -479421,
      lumeCents: -241489,
      earlierBillPaymentCents: 237931,
    });
    expect(check.causes).toEqual([
      { kind: 'earlier-bill', suggestedOpeningCents: -237931, paymentCents: 237931 },
    ]);
  });
});

describe('statementPeriod', () => {
  it('covers the first to the last date of a statement without a header period', () => {
    expect(statementPeriod(['2026-12-04', '2026-09-08', '2026-10-01'])).toEqual({
      start: '2026-09-08',
      end: '2026-12-05',
    });
    expect(statementPeriod([])).toBeNull();
  });
});
