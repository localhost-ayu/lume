import type { CsvRow } from './csv';
import { parseStatementAmount, parseStatementDate } from './values';
import type { ParseIssue, ParseResult, RawTransaction } from './types';

export type ColumnMap = {
  date: number;
  amount: number;
  description: number;
  externalId?: number;
  invertSign?: boolean;
};

export function rowsToTransactions(rows: readonly CsvRow[], columns: ColumnMap): ParseResult {
  const transactions: RawTransaction[] = [];
  const issues: ParseIssue[] = [];
  for (const { line, cells } of rows) {
    const content = cells.join(' · ');
    const occurredOn = parseStatementDate(cells[columns.date] ?? '');
    if (!occurredOn) {
      issues.push({ line, reason: 'invalid-date', content });
      continue;
    }
    const amount = parseStatementAmount(cells[columns.amount] ?? '');
    if (amount === null) {
      issues.push({ line, reason: 'invalid-amount', content });
      continue;
    }
    const rawDescription = (cells[columns.description] ?? '').replace(/\s+/g, ' ').trim();
    if (!rawDescription) {
      issues.push({ line, reason: 'missing-description', content });
      continue;
    }
    const externalId =
      columns.externalId === undefined ? '' : (cells[columns.externalId] ?? '').trim();
    transactions.push({
      line,
      occurredOn,
      amountCents: columns.invertSign && amount !== 0 ? -amount : amount,
      rawDescription,
      externalId: externalId || null,
    });
  }
  return { transactions, issues };
}
