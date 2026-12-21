import { describe, expect, it } from 'vitest';
import {
  availableTotal,
  balanceDaily,
  freeUntilPayday,
  stillToPay,
  isAvailableAccount,
  viewTotal,
  type BalanceAccount,
} from './available';

const account = (id: string, kind: BalanceAccount['kind'], extra = {}): BalanceAccount => ({
  id,
  kind,
  archivedAt: null,
  includeInTotal: true,
  ...extra,
});

describe('available money', () => {
  const accounts = [
    account('nubank', 'checking'),
    account('other', 'checking'),
    account('saved', 'savings'),
    account('card', 'credit_card'),
    account('old', 'checking', { archivedAt: '2026-01-01T00:00:00Z' }),
    account('hidden', 'cash', { includeInTotal: false }),
  ];

  it('counts checking, savings and cash, but not cards, archived or hidden accounts', () => {
    expect(accounts.filter(isAvailableAccount).map((item) => item.id)).toEqual([
      'nubank',
      'other',
      'saved',
    ]);
    const balances = new Map([
      ['nubank', 6632],
      ['other', 281097],
      ['saved', 50000],
      ['card', -479421],
      ['old', 999],
      ['hidden', 999],
    ]);
    expect(availableTotal(accounts, balances)).toBe(337729);
  });

  it('carries the starting balance through the month, day by day', () => {
    const ids = new Set(['nubank', 'other']);
    const days = balanceDaily(
      10000,
      [
        { accountId: 'nubank', occurredOn: '2026-12-05', amountCents: -2500 },
        { accountId: 'other', occurredOn: '2026-12-06', amountCents: -40000 },
        { accountId: 'nubank', occurredOn: '2026-12-06', amountCents: 40000 },
        { accountId: 'card', occurredOn: '2026-12-06', amountCents: -9999 },
        { accountId: 'nubank', occurredOn: '2027-01-05', amountCents: 100 },
      ],
      { start: '2026-12-05', end: '2026-12-08' },
      ids,
    );
    expect(days).toEqual([
      { date: '2026-12-05', netCents: -2500, cumulativeCents: 7500 },
      { date: '2026-12-06', netCents: 0, cumulativeCents: 7500 },
      { date: '2026-12-07', netCents: 0, cumulativeCents: 7500 },
    ]);
  });
});

describe('balance views', () => {
  const accounts = [
    { id: 'c', kind: 'checking', archivedAt: null, includeInTotal: true },
    { id: 's', kind: 'savings', archivedAt: null, includeInTotal: true },
    { id: 'k', kind: 'credit_card', archivedAt: null, includeInTotal: true },
    { id: 'x', kind: 'cash', archivedAt: null, includeInTotal: false },
  ] as const;
  const balances = new Map([
    ['c', 1000],
    ['s', 50566],
    ['k', -3722],
    ['x', 900],
  ]);

  it('splits what is in the account from what is saved', () => {
    expect(viewTotal(accounts, balances, 'all')).toBe(51566);
    expect(viewTotal(accounts, balances, 'account')).toBe(1000);
    expect(viewTotal(accounts, balances, 'saved')).toBe(50566);
  });

  it('takes closed bills and what is still to pay out of what is free', () => {
    const bills = [{ owedCents: 3722 }, { owedCents: 1000 }];
    expect(freeUntilPayday(51566, bills, [])).toBe(46844);
    expect(freeUntilPayday(51566, bills, [{ amountCents: -6844 }])).toBe(40000);
    expect(freeUntilPayday(51566, [], [])).toBe(51566);
  });
});

describe('stillToPay', () => {
  const planned = (
    description: string,
    nextExpectedOn: string,
    expectedAmountCents = -1000,
    cadence: 'weekly' | 'monthly' = 'monthly',
  ) => ({ description, nextExpectedOn, expectedAmountCents, cadence });
  const names = (list: ReturnType<typeof planned>[]) =>
    stillToPay(list, '2026-12-10', '2027-01-05').map((entry) => entry.source.description);

  it('keeps expenses due before payday, and a late one until it is settled', () => {
    expect(
      names([
        planned('Aluguel', '2026-12-20'),
        planned('Internet', '2026-12-02'),
        planned('Academia', '2027-01-05'),
        planned('Feira', '2026-12-30', -1000, 'weekly'),
      ]),
    ).toEqual(['Internet', 'Aluguel', 'Feira', 'Internet']);
  });

  it('leaves income and card bill payments out', () => {
    expect(
      names([
        planned('Salário', '2026-12-20', 500000),
        planned('Pagamento de fatura', '2026-12-20'),
      ]),
    ).toEqual([]);
  });
});
