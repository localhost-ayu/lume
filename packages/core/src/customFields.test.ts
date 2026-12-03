import { describe, expect, it } from 'vitest';
import { cleanOptions, parseCustomValue } from './customFields';

describe('parseCustomValue', () => {
  it('treats blank input as no value', () => {
    expect(parseCustomValue('number', '  ')).toEqual({ ok: true, value: null });
  });

  it.each([
    ['12', '12'],
    ['1.234,5', '1234.5'],
    ['-3,25', '-3.25'],
    ['7.5', '7.5'],
  ])('reads the number %s', (raw, value) => {
    expect(parseCustomValue('number', raw)).toEqual({ ok: true, value });
  });

  it('rejects what it cannot read', () => {
    expect(parseCustomValue('number', '12abc')).toEqual({ ok: false });
    expect(parseCustomValue('date', '2026-02-30')).toEqual({ ok: false });
    expect(parseCustomValue('select', 'Outro', ['Casa', 'Trabalho'])).toEqual({ ok: false });
  });

  it('keeps dates, options and trimmed text', () => {
    expect(parseCustomValue('date', '2026-12-03')).toEqual({ ok: true, value: '2026-12-03' });
    expect(parseCustomValue('select', 'Casa', ['Casa'])).toEqual({ ok: true, value: 'Casa' });
    expect(parseCustomValue('text', '  nota  ')).toEqual({ ok: true, value: 'nota' });
    expect(parseCustomValue('text', 'x'.repeat(300))).toEqual({ ok: true, value: 'x'.repeat(200) });
  });
});

describe('cleanOptions', () => {
  it('trims, drops blanks and repeats', () => {
    expect(cleanOptions([' Casa ', '', 'Trabalho', 'Casa'])).toEqual(['Casa', 'Trabalho']);
  });
});
