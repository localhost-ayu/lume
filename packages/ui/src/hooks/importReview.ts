import type { ImportRow, Transaction } from '@lume/db';
import { addDays, findTransferPairs, transferWindowDays } from '@lume/core';

export type ReviewFilter =
  'all' | 'uncategorized' | 'duplicates' | 'rules' | 'memory' | 'expenses' | 'income' | 'ignored';

export const reviewFilters: readonly ReviewFilter[] = [
  'all',
  'uncategorized',
  'duplicates',
  'rules',
  'memory',
  'expenses',
  'income',
  'ignored',
];

const matchers: Record<ReviewFilter, (row: ImportRow) => boolean> = {
  all: () => true,
  uncategorized: (row) =>
    row.status === 'new' && row.categoryId === null && row.splits.length === 0,
  duplicates: (row) => row.duplicateOf !== null,
  rules: (row) =>
    row.suggestion !== null &&
    (row.suggestion.source === 'rule' || row.suggestion.source === 'learned'),
  memory: (row) => row.suggestion?.source === 'memory',
  expenses: (row) => row.amountCents < 0,
  income: (row) => row.amountCents > 0,
  ignored: (row) => row.status !== 'new',
};

export function filterRows(rows: readonly ImportRow[], filter: ReviewFilter): ImportRow[] {
  return rows.filter(matchers[filter]);
}

export function countByFilter(rows: readonly ImportRow[]): Record<ReviewFilter, number> {
  return Object.fromEntries(
    reviewFilters.map((filter) => [filter, rows.filter(matchers[filter]).length]),
  ) as Record<ReviewFilter, number>;
}

export type ReviewSummary = {
  included: number;
  duplicates: number;
  ignored: number;
  expenseCents: number;
  incomeCents: number;
};

export function summarizeRows(rows: readonly ImportRow[]): ReviewSummary {
  const summary: ReviewSummary = {
    included: 0,
    duplicates: 0,
    ignored: 0,
    expenseCents: 0,
    incomeCents: 0,
  };
  for (const row of rows) {
    if (row.status === 'duplicate') {
      summary.duplicates++;
    } else if (row.status === 'ignored') {
      summary.ignored++;
    } else {
      summary.included++;
      if (row.amountCents < 0) {
        summary.expenseCents += row.amountCents;
      } else {
        summary.incomeCents += row.amountCents;
      }
    }
  }
  return summary;
}

export function sameMerchantRows(
  rows: readonly ImportRow[],
  source: ImportRow,
  categoryId: string,
): ImportRow[] {
  if (!source.merchantKey) {
    return [];
  }
  return rows.filter(
    (row) =>
      row.id !== source.id &&
      row.merchantKey === source.merchantKey &&
      row.status === 'new' &&
      Math.sign(row.amountCents) === Math.sign(source.amountCents) &&
      row.splits.length === 0 &&
      row.categoryId !== categoryId,
  );
}

export function rangeBetween(ids: readonly string[], anchorId: string, targetId: string): string[] {
  const start = ids.indexOf(anchorId);
  const end = ids.indexOf(targetId);
  if (start < 0 || end < 0) {
    return end < 0 ? [] : [targetId];
  }
  return ids.slice(Math.min(start, end), Math.max(start, end) + 1);
}

export type StagedTransfer = {
  rowId: string;
  row: ImportRow;
  transaction: Transaction;
  amountCents: number;
};

const stagedPrefix = 'row:';

export function stagedTransfers(
  rows: readonly ImportRow[],
  accountId: string,
  existing: readonly Transaction[],
): StagedTransfer[] {
  const staged = rows.filter((row) => row.status === 'new');
  if (staged.length === 0) {
    return [];
  }
  const dates = staged.map((row) => row.occurredOn).sort();
  const from = addDays(dates[0] ?? '', -transferWindowDays);
  const to = addDays(dates.at(-1) ?? '', transferWindowDays);
  const nearby = existing.filter(
    (transaction) =>
      transaction.accountId !== accountId &&
      !transaction.isTransfer &&
      transaction.occurredOn >= from &&
      transaction.occurredOn <= to,
  );
  const rowsById = new Map(staged.map((row) => [row.id, row]));
  const transactionsById = new Map(nearby.map((transaction) => [transaction.id, transaction]));
  const pairs = findTransferPairs([
    ...staged.map((row) => ({
      id: `${stagedPrefix}${row.id}`,
      accountId,
      occurredOn: row.occurredOn,
      amountCents: row.amountCents,
    })),
    ...nearby,
  ]);
  return pairs.flatMap((pair) => {
    const outgoingStaged = pair.outgoingId.startsWith(stagedPrefix);
    if (outgoingStaged === pair.incomingId.startsWith(stagedPrefix)) {
      return [];
    }
    const [stagedId, otherId] = outgoingStaged
      ? [pair.outgoingId, pair.incomingId]
      : [pair.incomingId, pair.outgoingId];
    const row = rowsById.get(stagedId.slice(stagedPrefix.length));
    const transaction = transactionsById.get(otherId);
    return row && transaction
      ? [{ rowId: row.id, row, transaction, amountCents: pair.amountCents }]
      : [];
  });
}
