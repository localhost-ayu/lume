import type { ImportRow } from '@lume/db';
import { describe, expect, it } from 'vitest';
import { summarizeStagedRows } from './useOnboarding';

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

describe('summarizeStagedRows', () => {
  it('counts sorted, pending and duplicate lines and sums only new ones', () => {
    const summary = summarizeStagedRows([
      row({ occurredOn: '2026-11-05', categoryId: 'food', amountCents: -3000 }),
      row({
        occurredOn: '2026-11-01',
        amountCents: 50000,
        suggestion: { categoryId: 'pay', source: 'rule', detail: 'x' },
      }),
      row({ occurredOn: '2026-11-03', amountCents: -2000 }),
      row({ occurredOn: '2026-11-09', status: 'duplicate', amountCents: -9999 }),
    ]);
    expect(summary).toEqual({
      from: '2026-11-01',
      to: '2026-11-09',
      categorized: 2,
      needYou: 1,
      duplicates: 1,
      netCents: 45000,
    });
  });

  it('returns empty dates and zeros for no rows', () => {
    expect(summarizeStagedRows([])).toEqual({
      from: '',
      to: '',
      categorized: 0,
      needYou: 0,
      duplicates: 0,
      netCents: 0,
    });
  });
});
