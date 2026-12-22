import type { ImportRow, Transaction } from '@lume/db';
import { describe, expect, it } from 'vitest';
import {
  countByFilter,
  filterRows,
  rangeBetween,
  sameMerchantRows,
  stagedTransfers,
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
    accountId: null,
    transactionId: null,
    move: null,
    ownTransfer: null,
    planned: null,
    transferAccountId: null,
    excluded: false,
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
      memory: 0,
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

function existing(overrides: Partial<Transaction>): Transaction {
  return {
    id: 't',
    accountId: 'savings',
    categoryId: null,
    occurredOn: '2026-11-02',
    amountCents: 1000,
    description: 'Poupança',
    notes: null,
    source: 'manual',
    isTransfer: false,
    excluded: false,
    merchantKey: null,
    createdAt: '2026-11-02T00:00:00.000Z',
    splits: [],
    ...overrides,
  };
}

describe('stagedTransfers', () => {
  it('matches a staged row with the opposite amount in another account', () => {
    const rows = [
      row({ id: 'out', amountCents: -50000, occurredOn: '2026-12-15' }),
      row({ id: 'coffee', amountCents: -900, occurredOn: '2026-12-15' }),
    ];
    const matches = stagedTransfers(rows, 'checking', [
      existing({ id: 'in', amountCents: 50000, occurredOn: '2026-12-16' }),
      existing({ id: 'same-account', accountId: 'checking', amountCents: 900 }),
      existing({ id: 'far', amountCents: 50000, occurredOn: '2026-10-01' }),
    ]);
    expect(matches.map((match) => [match.rowId, match.transaction.id])).toEqual([['out', 'in']]);
  });

  it('skips ignored rows and transactions already paired', () => {
    const rows = [row({ id: 'out', amountCents: -50000, status: 'ignored' })];
    expect(stagedTransfers(rows, 'checking', [existing({ amountCents: 50000 })])).toEqual([]);
    const active = [row({ id: 'out', amountCents: -50000 })];
    expect(
      stagedTransfers(active, 'checking', [existing({ amountCents: 50000, isTransfer: true })]),
    ).toEqual([]);
  });
});
