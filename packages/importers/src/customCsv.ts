import { normalizeText, statementPeriod } from '@lume/core';
import { detectDelimiter, headerKey, parseCsv, tableStart, type CsvRow } from './csv';
import { rowsToTransactions } from './tabular';
import type { FileInput, StatementInfo, StatementParser } from './types';
import { closestStatementDate, parseStatementAmount, parseStatementDate } from './values';

export type ColumnRole = 'date' | 'description' | 'amount' | 'balance' | 'ignore';

export const columnRoles: readonly ColumnRole[] = [
  'date',
  'description',
  'amount',
  'balance',
  'ignore',
];

export type CustomCsvFormat = {
  id: string;
  name: string;
  header: string;
  delimiter: ',' | ';';
  roles: ColumnRole[];
  accountKind: StatementParser['accountKind'];
  institution?: string;
  replaces?: string;
};

export type CsvColumn = { name: string; sample: string; guess: ColumnRole };

export type CsvSketch = {
  delimiter: ',' | ';';
  header: string;
  columns: CsvColumn[];
  rowCount: number;
};

const sampleRows = 5;

const headerHints: [ColumnRole, RegExp][] = [
  ['date', /\b(data|date|dt)\b/],
  ['amount', /\b(valor|value|amount|quantia|montante)\b/],
  ['description', /\b(descri\w*|description|estabelecimento|memo|titulo|lancamento)\b/],
  ['description', /\b(historico|history)\b/],
];

const ignoredHeaders = /\b(saldo|balance|id|identificador|documento|doc)\b/;
const balanceHeader = /\b(saldo|balance)\b/;

function looksLike(role: ColumnRole, values: readonly string[]): boolean {
  const filled = values.filter((value) => value.trim());
  if (filled.length === 0) {
    return false;
  }
  if (role === 'date') {
    return filled.every(
      (value) => (parseStatementDate(value) ?? closestStatementDate(value)) !== null,
    );
  }
  if (role === 'amount' || role === 'balance') {
    return filled.every((value) => parseStatementAmount(value) !== null);
  }
  return filled.some((value) => /\p{L}{3,}/u.test(value));
}

export function guessRoles(headers: readonly string[], rows: readonly string[][]): ColumnRole[] {
  const roles: ColumnRole[] = headers.map(() => 'ignore');
  const valuesOf = (index: number) => rows.map((row) => row[index] ?? '');
  const free = (index: number) => roles[index] === 'ignore';
  const take = (role: ColumnRole, index: number) => {
    if (index >= 0 && !roles.includes(role)) {
      roles[index] = role;
    }
  };
  for (const [role, pattern] of headerHints) {
    take(
      role,
      headers.findIndex(
        (header, index) =>
          free(index) &&
          !ignoredHeaders.test(normalizeText(header)) &&
          pattern.test(normalizeText(header)) &&
          looksLike(role, valuesOf(index)),
      ),
    );
  }
  take(
    'balance',
    headers.findIndex(
      (header, index) =>
        free(index) &&
        balanceHeader.test(normalizeText(header)) &&
        looksLike('balance', valuesOf(index)),
    ),
  );
  for (const role of ['date', 'amount', 'description'] as const) {
    take(
      role,
      headers.findIndex(
        (header, index) =>
          free(index) &&
          !ignoredHeaders.test(normalizeText(header)) &&
          looksLike(role, valuesOf(index)),
      ),
    );
  }
  return roles;
}

export function sketchCsv(text: string): CsvSketch | null {
  const delimiter = detectDelimiter(text);
  const all = parseCsv(text, delimiter);
  const start = tableStart(all);
  const head = all[start];
  const rows = all.slice(start + 1);
  if (!head || rows.length === 0) {
    return null;
  }
  const samples = rows.slice(0, sampleRows).map((row) => row.cells);
  const guess = guessRoles(head.cells, samples);
  return {
    delimiter,
    header: headerKey(head.cells),
    rowCount: rows.length,
    columns: head.cells.map((name, index) => ({
      name,
      sample: samples.find((row) => row[index]?.trim())?.[index] ?? '',
      guess: guess[index] ?? 'ignore',
    })),
  };
}

export function rolesComplete(roles: readonly ColumnRole[]): boolean {
  return (['date', 'description', 'amount'] as const).every(
    (role) => roles.filter((item) => item === role).length === 1,
  );
}

export function nextRole(roles: readonly ColumnRole[], index: number): ColumnRole[] {
  const current = roles[index] ?? 'ignore';
  const role = columnRoles[(columnRoles.indexOf(current) + 1) % columnRoles.length] ?? 'ignore';
  return roles.map((item, position) => {
    if (position === index) {
      return role;
    }
    return role !== 'ignore' && item === role ? 'ignore' : item;
  });
}

function statementOf(
  rows: readonly CsvRow[],
  columns: { date: number; amount: number; balance: number },
  dates: readonly string[],
): StatementInfo {
  const period = statementPeriod(dates);
  const dated = rows.flatMap((row) => {
    const on = parseStatementDate(row.cells[columns.date] ?? '');
    const amount = parseStatementAmount(row.cells[columns.amount] ?? '');
    const balance =
      columns.balance < 0 ? null : parseStatementAmount(row.cells[columns.balance] ?? '');
    return on && amount !== null && balance !== null ? [{ on, amount, balance }] : [];
  });
  const first = dated[0];
  const last = dated.at(-1);
  if (!first || !last) {
    return { period, balance: null, openingCents: null };
  }
  const [newest, oldest] = first.on > last.on ? [first, last] : [last, first];
  return {
    period,
    balance: { cents: newest.balance, on: newest.on },
    openingCents: oldest.balance - oldest.amount,
  };
}

function table(input: FileInput, delimiter: ',' | ';') {
  const rows = parseCsv(input.text, delimiter);
  const start = tableStart(rows);
  return { header: rows[start], rows: rows.slice(start + 1) };
}

export function customCsvParser(format: CustomCsvFormat): StatementParser {
  const column = (role: ColumnRole) => format.roles.indexOf(role);
  return {
    id: `custom:${format.id}`,
    label: format.name,
    accountKind: format.accountKind,
    ...(format.institution ? { institution: format.institution } : {}),
    detect(input) {
      const { header } = table(input, format.delimiter);
      return header !== undefined && headerKey(header.cells) === format.header;
    },
    parse(input) {
      const { rows } = table(input, format.delimiter);
      const result = rowsToTransactions(rows, {
        date: column('date'),
        amount: column('amount'),
        description: column('description'),
      });
      return {
        ...result,
        statement: statementOf(
          rows,
          { date: column('date'), amount: column('amount'), balance: column('balance') },
          result.transactions.map((transaction) => transaction.occurredOn),
        ),
      };
    },
  };
}
