import { knownUnique, moveItem, toggleItem } from './list';

export type TransactionColumn =
  'date' | 'description' | 'category' | 'account' | 'tags' | 'notes' | 'amount';

export const transactionColumns: readonly TransactionColumn[] = [
  'date',
  'description',
  'category',
  'account',
  'tags',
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
  tags: 'minmax(0, 180px)',
  notes: 'minmax(0, 200px)',
  amount: '120px',
};

export function isRequiredColumn(column: TransactionColumn): boolean {
  return requiredColumns.includes(column);
}

export function normalizeColumns(stored: unknown): TransactionColumn[] {
  const unique = knownUnique(stored, transactionColumns) ?? [...defaultTransactionColumns];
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
  return isRequiredColumn(column) ? [...columns] : toggleItem(columns, column);
}

export function moveColumn(
  columns: readonly TransactionColumn[],
  column: TransactionColumn,
  offset: -1 | 1,
): TransactionColumn[] {
  return moveItem(columns, column, offset);
}

export function columnTemplate(columns: readonly TransactionColumn[]): string {
  return columns.map((column) => columnWidths[column]).join(' ');
}
