import { describe, expect, it } from 'vitest';
import { formatCompactMoney, formatMoney, isCents, moneyParts, parseMoney } from './money';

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

describe('parseMoney', () => {
  it.each([
    ['32,90', 3290],
    ['32,9', 3290],
    ['32', 3200],
    ['0,05', 5],
    ['1.234,56', 123456],
    ['1.234', 123400],
    ['1.000.000', 100000000],
    ['R$ 15,00', 1500],
    ['R$15', 1500],
    ['32.90', 3290],
    ['32.5', 3250],
  ])('parses %s as %i cents', (text, cents) => {
    expect(parseMoney(text)).toBe(cents);
  });

  it.each(['', 'ifood', '12,345', '1.23.4', '-5', '1,2,3', '12.3456'])('rejects %s', (text) => {
    expect(parseMoney(text)).toBeNull();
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

describe('moneyParts', () => {
  it('splits an amount into symbol, whole and fraction', () => {
    expect(moneyParts(218430)).toEqual({ sign: '', symbol: 'R$', whole: '2.184', fraction: ',30' });
    expect(moneyParts(-5)).toEqual({ sign: '-', symbol: 'R$', whole: '0', fraction: ',05' });
    expect(moneyParts(123456, { locale: 'en-US', currency: 'USD' })).toMatchObject({
      symbol: '$',
      whole: '1,234',
      fraction: '.56',
    });
  });
});

describe('formatCompactMoney', () => {
  it('shows whole units with a sign', () => {
    expect(formatCompactMoney(700000)).toBe('+7.000');
    expect(formatCompactMoney(-189050)).toBe('−1.891');
  });
});
