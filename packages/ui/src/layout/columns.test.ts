import { describe, expect, it } from 'vitest';
import {
  columnTemplate,
  defaultTransactionColumns,
  moveColumn,
  normalizeColumns,
  toggleColumn,
} from './columns';

describe('transaction columns', () => {
  it('falls back to the defaults and keeps required columns', () => {
    expect(normalizeColumns(undefined)).toEqual(defaultTransactionColumns);
    expect(normalizeColumns(['amount', 'date', 'nope', 'date'])).toEqual([
      'amount',
      'date',
      'description',
    ]);
  });

  it('shows and hides optional columns only', () => {
    expect(toggleColumn(defaultTransactionColumns, 'account')).not.toContain('account');
    expect(toggleColumn(defaultTransactionColumns, 'notes').at(-1)).toBe('notes');
    expect(toggleColumn(defaultTransactionColumns, 'amount')).toEqual(defaultTransactionColumns);
  });

  it('moves a column within bounds', () => {
    expect(moveColumn(['date', 'description', 'amount'], 'amount', -1)).toEqual([
      'date',
      'amount',
      'description',
    ]);
    expect(moveColumn(['date', 'description'], 'date', -1)).toEqual(['date', 'description']);
  });

  it('builds a grid template in column order', () => {
    expect(columnTemplate(['amount', 'description'])).toBe('120px minmax(0, 1fr)');
  });
});
