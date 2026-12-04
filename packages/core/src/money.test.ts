import { describe, expect, it } from 'vitest';
import { formatMoney, isCents } from './money';

const nbsp = ' ';

describe('formatMoney', () => {
  it.each([
    [0, `R$${nbsp}0,00`],
    [5, `R$${nbsp}0,05`],
    [3290, `R$${nbsp}32,90`],
    [123456, `R$${nbsp}1.234,56`],
    [100000000, `R$${nbsp}1.000.000,00`],
    [-123456, `-R$${nbsp}1.234,56`],
  ])('formats %i cents as %s', (cents, expected) => {
    expect(formatMoney(cents)).toBe(expected);
  });

  it('supports other locales and currencies', () => {
    expect(formatMoney(123456, { locale: 'en-US', currency: 'USD' })).toBe('$1,234.56');
  });

  it.each([12.5, Number.NaN, Number.POSITIVE_INFINITY, 2 ** 53])('rejects %s', (value) => {
    expect(() => formatMoney(value)).toThrow(RangeError);
  });
});

describe('isCents', () => {
  it('accepts safe integers only', () => {
    expect(isCents(0)).toBe(true);
    expect(isCents(-4500)).toBe(true);
    expect(isCents(0.1)).toBe(false);
    expect(isCents(2 ** 53)).toBe(false);
  });
});
