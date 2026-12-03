import { describe, expect, it } from 'vitest';
import { formatCsvAmount, toCsv } from './csvExport';

describe('formatCsvAmount', () => {
  it.each([
    [-3290, ',', '-32,90'],
    [123456, ',', '1234,56'],
    [5, '.', '0.05'],
    [-100, '.', '-1.00'],
    [0, ',', '0,00'],
  ] as const)('%i with %s → %s', (cents, decimal, expected) => {
    expect(formatCsvAmount(cents, decimal)).toBe(expected);
  });
});

describe('toCsv', () => {
  it('joins rows with CRLF and quotes cells that need it', () => {
    const csv = toCsv(
      [
        ['data', 'descrição', 'valor'],
        ['2026-11-02', 'Padaria; café', '-12,50'],
        ['2026-11-03', 'Disse "oi"', '1,00'],
      ],
      ';',
    );
    expect(csv).toBe(
      'data;descrição;valor\r\n2026-11-02;"Padaria; café";-12,50\r\n2026-11-03;"Disse ""oi""";1,00\r\n',
    );
  });

  it('neutralizes cells a spreadsheet would run as formulas', () => {
    expect(toCsv([['=HYPERLINK("x")', '-32,90', '@SUM']], ',')).toBe(
      `"'=HYPERLINK(""x"")","-32,90",'@SUM\r\n`,
    );
  });
});
