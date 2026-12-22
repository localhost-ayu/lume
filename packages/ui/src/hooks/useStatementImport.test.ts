import type { Account } from '@lume/db';
import { describe, expect, it } from 'vitest';
import { applyIssueFixes, pickAccount } from './useStatementImport';

function account(id: string, kind: Account['kind'], archivedAt: string | null = null): Account {
  return {
    id,
    name: id,
    kind,
    currency: 'BRL',
    color: null,
    icon: null,
    archivedAt,
    creditLimitCents: null,
    openingBalanceCents: 0,
    includeInTotal: true,
    institution: null,
    yieldCdiPercent: null,
    yieldProduct: null,
    closingDay: null,
    dueDay: null,
  };
}

const accounts = [
  account('checking', 'checking'),
  account('old-card', 'credit_card', '2026-01-01T00:00:00Z'),
  account('savings', 'savings'),
];

describe('pickAccount', () => {
  it('prefers the last account used with the parser', () => {
    expect(pickAccount(accounts, 'checking', 'savings')).toBe('savings');
  });

  it('asks for a new account when only a card, a stand-in or another bank exists', () => {
    const card = { ...account('card', 'credit_card'), institution: 'Nubank' };
    const standIn = { ...account('mine', 'checking'), includeInTotal: false };
    const other = { ...account('other', 'checking'), institution: 'Santander' };
    expect(pickAccount([card, standIn, other], 'checking', undefined, 'Nubank')).toBeNull();
  });

  it('falls back to the first active account of the parser kind', () => {
    expect(pickAccount(accounts, 'checking', undefined)).toBe('checking');
  });

  it('prefers an account of the same bank and skips a last account of another bank', () => {
    const banked = [
      { ...account('checking', 'checking'), institution: 'Nubank' },
      { ...account('other', 'checking'), institution: 'Santander' },
    ];
    expect(pickAccount(banked, 'checking', 'checking', 'Santander')).toBe('other');
    expect(pickAccount(banked, 'checking', 'checking', 'nubank')).toBe('checking');
    expect(pickAccount(banked, 'checking', undefined, null)).toBe('checking');
  });

  it('suggests a new account for card statements without a card account', () => {
    expect(pickAccount(accounts, 'credit_card', 'old-card')).toBeNull();
  });
});

describe('applyIssueFixes', () => {
  const fix = {
    line: 3,
    occurredOn: '2026-02-28',
    amountCents: -100,
    rawDescription: 'x',
    externalId: null,
  };
  const result = {
    transactions: [
      { ...fix, line: 2, occurredOn: '2026-02-01' },
      { ...fix, line: 5 },
    ],
    issues: [
      { line: 3, reason: 'invalid-date' as const, content: '31/02/2026', fix },
      { line: 4, reason: 'invalid-amount' as const, content: '' },
    ],
  };

  it('moves fixed lines into the transactions, in file order', () => {
    const applied = applyIssueFixes(result, new Set([3, 4]));
    expect(applied.transactions.map((row) => row.line)).toEqual([2, 3, 5]);
    expect(applied.issues.map((issue) => issue.line)).toEqual([4]);
  });

  it('replaces a kept line when its text was repaired', () => {
    const repaired = { ...fix, line: 5, rawDescription: 'Café' };
    const withText = {
      ...result,
      issues: [{ line: 5, reason: 'broken-text' as const, content: '', fix: repaired }],
    };
    const applied = applyIssueFixes(withText, new Set([5]));
    expect(applied.transactions.map((row) => row.rawDescription)).toEqual(['x', 'Café']);
    expect(applied.issues).toEqual([]);
  });

  it('keeps everything when nothing was fixed', () => {
    expect(applyIssueFixes(result, new Set())).toEqual(result);
  });

  it('keeps the statement period and bank balance', () => {
    const statement = {
      accountKind: 'checking' as const,
      period: { start: '2026-02-01', end: '2026-03-01' },
      balance: { cents: 1000, on: '2026-02-28' },
      openingCents: null,
    };
    expect(applyIssueFixes({ ...result, statement }, new Set([3])).statement).toEqual(statement);
  });
});
