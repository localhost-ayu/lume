import { moveItem, toggleItem } from './list';

export type BaseColumn =
  'date' | 'description' | 'category' | 'account' | 'tags' | 'notes' | 'amount';

export type FieldColumn = `field:${string}`;

export type TransactionColumn = BaseColumn | FieldColumn;

const fieldPrefix = 'field:';

export const transactionColumns: readonly BaseColumn[] = [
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

const requiredColumns: readonly BaseColumn[] = ['description', 'amount'];

const fieldWidth = 'minmax(0, 160px)';

const columnWidths: Record<BaseColumn, string> = {
  date: '76px',
  description: 'minmax(0, 1fr)',
  category: 'minmax(0, 180px)',
  account: 'minmax(0, 140px)',
  tags: 'minmax(0, 180px)',
  notes: 'minmax(0, 200px)',
  amount: '120px',
};

export function fieldColumn(fieldId: string): FieldColumn {
  return `${fieldPrefix}${fieldId}`;
}

export function fieldIdOf(column: TransactionColumn): string | null {
  return column.startsWith(fieldPrefix) ? column.slice(fieldPrefix.length) : null;
}

function isColumn(value: unknown): value is TransactionColumn {
  return (
    typeof value === 'string' &&
    ((transactionColumns as readonly string[]).includes(value) ||
      (value.startsWith(fieldPrefix) && value.length > fieldPrefix.length))
  );
}

export function isRequiredColumn(column: TransactionColumn): boolean {
  return (requiredColumns as readonly string[]).includes(column);
}

export function normalizeColumns(stored: unknown): TransactionColumn[] {
  const unique = Array.isArray(stored)
    ? [...new Set(stored.filter(isColumn))]
    : [...defaultTransactionColumns];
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
  return columns
    .map((column) => (fieldIdOf(column) === null ? columnWidths[column as BaseColumn] : fieldWidth))
    .join(' ');
}
