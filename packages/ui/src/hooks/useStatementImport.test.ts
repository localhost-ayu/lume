import type { Account } from '@lume/db';
import { describe, expect, it } from 'vitest';
import { pickAccount } from './useStatementImport';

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

  it('falls back to the first active account of the parser kind', () => {
    expect(pickAccount(accounts, 'checking', undefined)).toBe('checking');
  });

  it('suggests a new account for card statements without a card account', () => {
    expect(pickAccount(accounts, 'credit_card', 'old-card')).toBeNull();
  });
});
