import { describe, expect, it } from 'vitest';
import { bankHolidays, isBankingDay, isBusinessDay, nearestBankingDay } from './holidays';

describe('bankHolidays', () => {
  it('includes the movable days around Easter', () => {
    const holidays = bankHolidays(2026);
    expect(holidays.has('2026-02-16')).toBe(true);
    expect(holidays.has('2026-02-17')).toBe(true);
    expect(holidays.has('2026-04-03')).toBe(true);
    expect(holidays.has('2026-06-04')).toBe(true);
    expect(bankHolidays(2027).has('2027-05-27')).toBe(true);
  });

  it('includes the fixed national holidays', () => {
    const holidays = bankHolidays(2026);
    for (const day of ['01-01', '04-21', '09-07', '11-02', '11-20', '12-25']) {
      expect(holidays.has(`2026-${day}`)).toBe(true);
    }
  });
});

describe('business and banking days', () => {
  it('counts saturdays as business days but not as banking days', () => {
    expect(isBusinessDay('2026-12-05')).toBe(true);
    expect(isBankingDay('2026-12-05')).toBe(false);
    expect(isBusinessDay('2026-12-06')).toBe(false);
    expect(isBusinessDay('2026-12-25')).toBe(false);
  });

  it('moves to the nearest banking day', () => {
    expect(nearestBankingDay('2026-12-05', 'before')).toBe('2026-12-04');
    expect(nearestBankingDay('2026-12-05', 'after')).toBe('2026-12-07');
    expect(nearestBankingDay('2026-12-25', 'before')).toBe('2026-12-24');
    expect(nearestBankingDay('2026-12-04', 'after')).toBe('2026-12-04');
  });
});
