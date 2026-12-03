import type { ImportRow } from '@lume/db';
import { describe, expect, it } from 'vitest';
import {
  countByFilter,
  filterRows,
  rangeBetween,
  sameMerchantRows,
  summarizeRows,
} from './importReview';

function row(overrides: Partial<ImportRow>): ImportRow {
  return {
    id: 'r',
    batchId: 'b',
    line: 1,
    occurredOn: '2026-11-02',
    amountCents: -1000,
    rawDescription: 'x',
    merchantKey: 'x',
    externalId: null,
    duplicateOf: null,
    suggestion: null,
    categoryId: null,
    splits: [],
    tagIds: [],
    description: 'X',
    status: 'new',
    transactionId: null,
    ...overrides,
  };
}

const rows = [
  row({ id: 'a', merchantKey: 'ifood', categoryId: 'food', amountCents: -3000 }),
  row({ id: 'b', merchantKey: 'ifood', amountCents: -2000 }),
  row({
    id: 'c',
    amountCents: 50000,
    suggestion: { categoryId: 's', source: 'rule', detail: 'x' },
  }),
  row({ id: 'd', status: 'duplicate', duplicateOf: 't1' }),
  row({ id: 'e', status: 'ignored', merchantKey: 'ifood' }),
];

describe('import review', () => {
  it('filters and counts rows', () => {
    expect(countByFilter(rows)).toEqual({
      all: 5,
      uncategorized: 2,
      duplicates: 1,
      rules: 1,
      expenses: 4,
      income: 1,
      ignored: 2,
    });
    expect(filterRows(rows, 'uncategorized').map((item) => item.id)).toEqual(['b', 'c']);
  });

  it('summarizes included rows only', () => {
    expect(summarizeRows(rows)).toEqual({
      included: 3,
      duplicates: 1,
      ignored: 1,
      expenseCents: -5000,
      incomeCents: 50000,
    });
  });

  it('finds other included rows of the same merchant with another category', () => {
    expect(sameMerchantRows(rows, rows[0]!, 'food').map((item) => item.id)).toEqual(['b']);
    expect(sameMerchantRows(rows, row({ merchantKey: '' }), 'food')).toEqual([]);
  });

  it('treats split rows as categorized and leaves them out of merchant hints', () => {
    const split = row({
      id: 's',
      merchantKey: 'ifood',
      splits: [
        { categoryId: 'food', amountCents: -500 },
        { categoryId: 'fun', amountCents: -500 },
      ],
    });
    expect(filterRows([split], 'uncategorized')).toEqual([]);
    expect(sameMerchantRows([split, rows[0] as ImportRow], rows[0] as ImportRow, 'fun')).toEqual(
      [],
    );
  });

  it('selects a range in either direction', () => {
    const ids = ['a', 'b', 'c', 'd'];
    expect(rangeBetween(ids, 'b', 'd')).toEqual(['b', 'c', 'd']);
    expect(rangeBetween(ids, 'c', 'a')).toEqual(['a', 'b', 'c']);
    expect(rangeBetween(ids, 'zz', 'b')).toEqual(['b']);
  });
});
