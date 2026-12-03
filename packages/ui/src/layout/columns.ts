export type TransactionColumn =
  'date' | 'description' | 'category' | 'account' | 'notes' | 'amount';

export const transactionColumns: readonly TransactionColumn[] = [
  'date',
  'description',
  'category',
  'account',
  'notes',
  'amount',
];

export const defaultTransactionColumns: TransactionColumn[] = [
  'date',
  'description',
  'category',
  'account',
  'amount',
];

const requiredColumns: readonly TransactionColumn[] = ['description', 'amount'];

const columnWidths: Record<TransactionColumn, string> = {
  date: '76px',
  description: 'minmax(0, 1fr)',
  category: 'minmax(0, 180px)',
  account: 'minmax(0, 140px)',
  notes: 'minmax(0, 200px)',
  amount: '120px',
};

export function isRequiredColumn(column: TransactionColumn): boolean {
  return requiredColumns.includes(column);
}

export function normalizeColumns(stored: unknown): TransactionColumn[] {
  const known = Array.isArray(stored)
    ? stored.filter((column): column is TransactionColumn =>
        transactionColumns.includes(column as TransactionColumn),
      )
    : defaultTransactionColumns;
  const unique = [...new Set(known)];
  for (const column of requiredColumns) {
    if (!unique.includes(column)) {
      unique.push(column);
    }
  }
  return unique;
}

export function toggleColumn(
  columns: readonly TransactionColumn[],
  column: TransactionColumn,
): TransactionColumn[] {
  if (isRequiredColumn(column)) {
    return [...columns];
  }
  return columns.includes(column)
    ? columns.filter((current) => current !== column)
    : [...columns, column];
}

export function moveColumn(
  columns: readonly TransactionColumn[],
  column: TransactionColumn,
  offset: -1 | 1,
): TransactionColumn[] {
  const from = columns.indexOf(column);
  const to = from + offset;
  if (from < 0 || to < 0 || to >= columns.length) {
    return [...columns];
  }
  const next = [...columns];
  next.splice(from, 1);
  next.splice(to, 0, column);
  return next;
}

export function columnTemplate(columns: readonly TransactionColumn[]): string {
  return columns.map((column) => columnWidths[column]).join(' ');
}
