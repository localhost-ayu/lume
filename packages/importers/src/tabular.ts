import type { CsvRow } from './csv';
import {
  closestStatementAmount,
  closestStatementDate,
  parseStatementAmount,
  parseStatementDate,
  repairBrokenText,
} from './values';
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
    const rawDate = cells[columns.date] ?? '';
    const amount = parseStatementAmount(cells[columns.amount] ?? '');
    const rawDescription = (cells[columns.description] ?? '').replace(/\s+/g, ' ').trim();
    const externalId =
      columns.externalId === undefined ? '' : (cells[columns.externalId] ?? '').trim();
    const build = (occurredOn: string, cents: number, description = rawDescription) => ({
      line,
      occurredOn,
      amountCents: columns.invertSign && cents !== 0 ? -cents : cents,
      rawDescription: description,
      externalId: externalId || null,
    });
    const occurredOn = parseStatementDate(rawDate);
    if (!occurredOn) {
      const closest = closestStatementDate(rawDate);
      const fix = closest && amount !== null && rawDescription ? build(closest, amount) : undefined;
      issues.push({ line, reason: 'invalid-date', content, ...(fix ? { fix } : {}) });
      continue;
    }
    if (amount === null) {
      const closest = closestStatementAmount(cells[columns.amount] ?? '');
      const fix = closest !== null && rawDescription ? build(occurredOn, closest) : undefined;
      issues.push({ line, reason: 'invalid-amount', content, ...(fix ? { fix } : {}) });
      continue;
    }
    if (!rawDescription) {
      issues.push({ line, reason: 'missing-description', content });
      continue;
    }
    const transaction: RawTransaction = build(occurredOn, amount);
    transactions.push(transaction);
    const repaired = repairBrokenText(rawDescription);
    if (repaired) {
      issues.push({
        line,
        reason: 'broken-text',
        content,
        fix: build(occurredOn, amount, repaired),
      });
    }
  }
  return { transactions, issues };
}
