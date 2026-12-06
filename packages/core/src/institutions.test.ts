import { describe, expect, it } from 'vitest';
import { institutionByBankCode, sameInstitution } from './institutions';

describe('institutions', () => {
  it('reads bank codes with or without leading zeros', () => {
    expect(institutionByBankCode('0260')).toBe('Nubank');
    expect(institutionByBankCode('033')).toBe('Santander');
    expect(institutionByBankCode('9999')).toBeNull();
  });

  it('compares names without case or accents', () => {
    expect(sameInstitution('Itaú', 'itau')).toBe(true);
    expect(sameInstitution('Nubank', 'Inter')).toBe(false);
    expect(sameInstitution(null, 'Nubank')).toBe(false);
  });
});
