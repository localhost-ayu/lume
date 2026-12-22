import { nubankAccountCsv } from './parsers/nubankAccount';
import { nubankCardCsv } from './parsers/nubankCard';
import { ofx } from './parsers/ofx';
import { santanderAccountCsv } from './parsers/santanderAccount';
import type { FileInput, StatementParser } from './types';

export const parsers: readonly StatementParser[] = [
  nubankAccountCsv,
  nubankCardCsv,
  santanderAccountCsv,
  ofx,
];

export function detectParser(
  input: FileInput,
  extra: readonly StatementParser[] = [],
  preferred: readonly StatementParser[] = [],
): StatementParser | null {
  return [...preferred, ...parsers, ...extra].find((parser) => parser.detect(input)) ?? null;
}

export function parserById(id: string): StatementParser | null {
  return parsers.find((parser) => parser.id === id) ?? null;
}

export * from './csv';
export * from './customCsv';
export * from './decode';
export * from './types';
export * from './values';
export { nubankAccountCsv, nubankCardCsv, ofx, santanderAccountCsv };
