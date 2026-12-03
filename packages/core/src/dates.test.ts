import { describe, expect, it } from 'vitest';
import {
  addDays,
  daysInRange,
  financialMonth,
  isInRange,
  isValidIsoDate,
  shiftFinancialMonth,
} from './dates';

describe('addDays', () => {
  it('crosses month and year boundaries', () => {
    expect(addDays('2026-01-31', 1)).toBe('2026-02-01');
    expect(addDays('2026-01-01', -1)).toBe('2025-12-31');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
  });
});

describe('isValidIsoDate', () => {
  it('rejects impossible dates', () => {
    expect(isValidIsoDate('2026-02-30')).toBe(false);
    expect(isValidIsoDate('2026-2-3')).toBe(false);
    expect(isValidIsoDate('2026-12-03')).toBe(true);
  });
});

describe('financialMonth', () => {
  it('uses the calendar month by default', () => {
    expect(financialMonth('2026-12-03')).toEqual({ start: '2026-12-01', end: '2027-01-01' });
  });

  it('starts on the configured day', () => {
    expect(financialMonth('2026-12-03', 5)).toEqual({ start: '2026-11-05', end: '2026-12-05' });
    expect(financialMonth('2026-12-05', 5)).toEqual({ start: '2026-12-05', end: '2027-01-05' });
  });

  it('clamps start days past the end of short months', () => {
    expect(financialMonth('2026-02-28', 31)).toEqual({ start: '2026-02-28', end: '2026-03-31' });
    expect(financialMonth('2026-02-27', 31)).toEqual({ start: '2026-01-31', end: '2026-02-28' });
  });

  it('rejects invalid start days', () => {
    expect(() => financialMonth('2026-12-03', 0)).toThrow(RangeError);
  });
});

describe('shiftFinancialMonth', () => {
  it('moves back and forth by whole months', () => {
    const december = financialMonth('2026-12-03');
    expect(shiftFinancialMonth(december, -1)).toEqual({ start: '2026-11-01', end: '2026-12-01' });
    expect(shiftFinancialMonth(december, 1)).toEqual({ start: '2027-01-01', end: '2027-02-01' });
  });

  it('keeps a custom start day', () => {
    const range = financialMonth('2026-12-10', 5);
    expect(shiftFinancialMonth(range, -1, 5)).toEqual({ start: '2026-11-05', end: '2026-12-05' });
  });
});

describe('ranges', () => {
  it('treats the end as exclusive', () => {
    const range = { start: '2026-12-01', end: '2026-12-04' };
    expect(isInRange('2026-12-03', range)).toBe(true);
    expect(isInRange('2026-12-04', range)).toBe(false);
    expect(daysInRange(range)).toEqual(['2026-12-01', '2026-12-02', '2026-12-03']);
  });
});
