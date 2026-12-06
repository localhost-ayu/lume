import { describe, expect, it } from 'vitest';
import { balanceAt, checkGap, type DayMoves } from './balances';

const moves: DayMoves[] = [
  { on: '2026-11-20', cents: -5000, count: 1 },
  { on: '2026-12-01', cents: 100000, count: 1 },
  { on: '2026-12-04', cents: -2000, count: 2 },
  { on: '2026-12-06', cents: -1000, count: 1 },
];

describe('balanceAt', () => {
  it('walks forward from the latest check', () => {
    const checks = [{ checkedOn: '2026-12-04', amountCents: 50000 }];
    expect(balanceAt(checks, moves, '2026-12-06')).toEqual({ cents: 49000, anchored: true });
    expect(balanceAt(checks, moves, '2026-12-04')).toEqual({ cents: 50000, anchored: true });
  });

  it('walks back from the first check for earlier days', () => {
    const checks = [{ checkedOn: '2026-12-04', amountCents: 50000 }];
    expect(balanceAt(checks, moves, '2026-12-03').cents).toBe(52000);
    expect(balanceAt(checks, moves, '2026-11-30').cents).toBe(-48000);
  });

  it('keeps today when an older month is imported later', () => {
    const checks = [{ checkedOn: '2026-12-06', amountCents: 70000 }];
    const before = balanceAt(checks, moves, '2026-12-06').cents;
    const withOlderMonth = [...moves, { on: '2026-10-10', cents: -30000, count: 3 }];
    expect(balanceAt(checks, withOlderMonth, '2026-12-06').cents).toBe(before);
  });

  it('uses the nearest check before the day when there are several', () => {
    const checks = [
      { checkedOn: '2026-12-06', amountCents: 70000 },
      { checkedOn: '2026-11-30', amountCents: 10000 },
    ];
    expect(balanceAt(checks, moves, '2026-12-01').cents).toBe(110000);
    expect(balanceAt(checks, moves, '2026-12-06').cents).toBe(70000);
  });

  it('falls back to the opening balance without checks', () => {
    expect(balanceAt([], moves, '2026-12-04', 1000)).toEqual({ cents: 94000, anchored: false });
  });
});

describe('checkGap', () => {
  it('compares the new value with what Lume computed since the last check', () => {
    const checks = [{ checkedOn: '2026-12-01', amountCents: 100000 }];
    expect(checkGap(checks, moves, '2026-12-06', 96500)).toEqual({
      computedCents: 97000,
      differenceCents: -500,
      since: '2026-12-01',
      transactionCount: 3,
    });
  });

  it('counts every transaction when it is the first check', () => {
    expect(checkGap([], moves, '2026-12-06', 92000)).toEqual({
      computedCents: 92000,
      differenceCents: 0,
      since: null,
      transactionCount: 5,
    });
  });
});
