import type { Cents } from './money';

export type CsvStyle = {
  separator: ';' | ',';
  decimal: ',' | '.';
};

export const csvStyles = {
  'pt-BR': { separator: ';', decimal: ',' },
  en: { separator: ',', decimal: '.' },
} as const satisfies Record<string, CsvStyle>;

export function formatCsvAmount(amountCents: Cents, decimal: CsvStyle['decimal']): string {
  const sign = amountCents < 0 ? '-' : '';
  const absolute = Math.abs(amountCents);
  const units = Math.floor(absolute / 100);
  const cents = String(absolute % 100).padStart(2, '0');
  return `${sign}${units}${decimal}${cents}`;
}

function escapeCell(value: string, separator: string): string {
  const guarded = /^[=+\-@]/.test(value) && !/^-?\d/.test(value) ? `'${value}` : value;
  if (guarded.includes(separator) || /["\r\n]/.test(guarded)) {
    return `"${guarded.replaceAll('"', '""')}"`;
  }
  return guarded;
}

export function toCsv(
  rows: readonly (readonly string[])[],
  separator: CsvStyle['separator'],
): string {
  return `${rows.map((row) => row.map((cell) => escapeCell(cell, separator)).join(separator)).join('\r\n')}\r\n`;
}
