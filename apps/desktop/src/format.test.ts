import { describe, expect, it } from 'vitest';
import { centsToInput, formatDate, formatMonth } from './format';

describe('format', () => {
  it('formats short dates without the "de" particle', () => {
    expect(formatDate('2026-12-01', 'pt-BR')).toBe('01 dez');
    expect(formatDate('2026-12-01', 'en')).toBe('Dec 01');
  });

  it('formats month titles with only the month capitalized', () => {
    expect(formatMonth('2026-12-01', 'pt-BR')).toBe('Dezembro 2026');
    expect(formatMonth('2026-12-01', 'en')).toBe('December 2026');
  });

  it('turns cents into an editable amount', () => {
    expect(centsToInput(-3290, 'pt-BR')).toBe('32,90');
    expect(centsToInput(123456, 'en')).toBe('1234.56');
  });
});
