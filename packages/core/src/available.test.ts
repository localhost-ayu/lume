import { describe, expect, it } from 'vitest';
import {
  availableTotal,
  balanceDaily,
  freeUntilPayday,
  projectBalance,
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

  it('counts a weekly expense due today even when last week is late', () => {
    const dates = stillToPay(
      [planned('Feira', '2026-12-03', -1000, 'weekly')],
      '2026-12-10',
      '2026-12-20',
    ).map((entry) => entry.date);
    expect(dates).toEqual(['2026-12-03', '2026-12-10', '2026-12-17']);
  });
});

describe('freeUntilPayday', () => {
  const entry = (accountId: string, state: 'expected' | 'changed' = 'expected') => ({
    state,
    recurrence: {
      accountId,
      description: 'Aluguel',
      nextExpectedOn: '2026-12-20',
      expectedAmountCents: -50000,
      cadence: 'monthly' as const,
    },
  });
  const free = (partial: Partial<Parameters<typeof freeUntilPayday>[0]>) =>
    freeUntilPayday({
      availableCents: 300000,
      accountIds: new Set(['bank']),
      entries: [],
      bills: [],
      openBills: [],
      today: '2026-12-02',
      until: '2027-01-01',
      ...partial,
    });

  it('takes out closed bills and what the accounts still have to pay', () => {
    expect(free({ bills: [{ owedCents: 100000 }], entries: [entry('bank')] })).toMatchObject({
      cents: 150000,
      perDayCents: 5000,
      until: '2026-12-31',
    });
    expect(
      free({
        bills: [{ owedCents: 100000 }],
        entries: [entry('card'), entry('bank', 'changed')],
      }),
    ).toMatchObject({ cents: 200000, toPay: [] });
  });

  it('takes out an open bill only when it is due before payday', () => {
    const due = { dueOn: '2026-12-12', totalCents: 200000 };
    const later = { dueOn: '2027-01-01', totalCents: 70000 };
    const undated = { dueOn: null, totalCents: 90000 };
    expect(free({ openBills: [due, later, undated] })).toMatchObject({
      cents: 100000,
      openBills: [due],
    });
  });

  it('says nothing when there is nothing to take out', () => {
    expect(free({})).toBeNull();
  });
});

describe('projectBalance', () => {
  const planned = (description: string, accountId = 'bank') => ({
    description,
    accountId,
    nextExpectedOn: '2026-12-12',
    expectedAmountCents: -200000,
    cadence: 'monthly' as const,
  });
  const range = { start: '2026-12-01', end: '2027-01-01' };
  const accountIds = new Set(['bank']);
  const end = (partial: Partial<Parameters<typeof projectBalance>[0]>) =>
    projectBalance({
      daily: balanceDaily(300000, [], range, accountIds),
      recurrences: [],
      accountIds,
      bills: [],
      openBills: [],
      today: '2026-12-02',
      until: range.end,
      ...partial,
    })?.endCents;

  it('takes a bill out once, even when its payment is a recurrence', () => {
    const recurrences = [planned('Pagamento de fatura')];
    expect(end({ recurrences })).toBe(100000);
    expect(end({ recurrences, openBills: [{ dueOn: '2026-12-12', totalCents: 190000 }] })).toBe(
      110000,
    );
  });

  it('still takes out a bill due today or late', () => {
    for (const dueOn of ['2026-12-01', '2026-12-02']) {
      expect(end({ bills: [{ dueOn, owedCents: 100000 }] })).toBe(200000);
    }
  });

  it('counts dated bills and account recurrences that fall before the end', () => {
    expect(
      end({
        recurrences: [planned('Aluguel'), planned('Streaming', 'card')],
        bills: [
          { dueOn: '2026-12-05', owedCents: 30000 },
          { dueOn: null, owedCents: 5000 },
        ],
        openBills: [{ dueOn: '2027-01-05', totalCents: 90000 }],
      }),
    ).toBe(70000);
  });
});
