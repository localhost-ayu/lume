import { describe, expect, it } from 'vitest';
import { estimateYield, findYieldProduct, isValidCdiPercent } from './yield';

const anchor = { checkedOn: '2026-12-04', amountCents: 10000000 };

describe('estimateYield', () => {
  it('earns only on banking days', () => {
    expect(estimateYield(anchor, [], '2026-12-06', 100, 13.65)).toBe(0);
    expect(estimateYield(anchor, [], '2026-12-07', 100, 13.65)).toBe(5079);
  });

  it('compounds day by day and follows the percent of CDI', () => {
    expect(estimateYield(anchor, [], '2026-12-09', 100, 13.65)).toBe(15244);
    expect(estimateYield(anchor, [], '2026-12-07', 115, 13.65)).toBe(5841);
  });

  it('earns on the balance after each day moves', () => {
    const withdrawal = [{ on: '2026-12-07', cents: -10000000, count: 1 }];
    expect(estimateYield(anchor, withdrawal, '2026-12-09', 100, 13.65)).toBe(5084);
  });

  it('does not earn on a negative balance', () => {
    expect(estimateYield({ ...anchor, amountCents: -5000 }, [], '2026-12-09', 100, 13.65)).toBe(0);
  });
});

describe('yield products', () => {
  it('knows the Nubank products and their percent of CDI', () => {
    expect(findYieldProduct('nubank-turbo')?.cdiPercent).toBe(115);
    expect(findYieldProduct('nubank-turbo-plus')?.cdiPercent).toBe(120);
    expect(findYieldProduct('other')).toBeNull();
  });

  it('accepts a CDI between 0 and 100 percent a year', () => {
    expect(isValidCdiPercent(13.65)).toBe(true);
    expect(isValidCdiPercent(0)).toBe(false);
    expect(isValidCdiPercent(Number.NaN)).toBe(false);
  });
});
