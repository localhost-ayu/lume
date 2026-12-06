import { daysInRange, isInRange, type DateRange, type IsoDate } from './dates';
import type { Cents } from './money';
import type { DailyBalance } from './monthSummary';

export type BalanceAccount = {
  id: string;
  kind: 'checking' | 'credit_card' | 'cash' | 'savings';
  archivedAt: string | null;
  includeInTotal: boolean;
};

export type BalanceMove = { accountId: string; occurredOn: IsoDate; amountCents: Cents };

export function isAvailableAccount(account: BalanceAccount): boolean {
  return account.kind !== 'credit_card' && !account.archivedAt && account.includeInTotal;
}

export function availableTotal(
  accounts: readonly BalanceAccount[],
  balances: ReadonlyMap<string, Cents>,
): Cents {
  return accounts
    .filter(isAvailableAccount)
    .reduce((sum, account) => sum + (balances.get(account.id) ?? 0), 0);
}

export const balanceViews = ['all', 'account', 'saved'] as const;

export type BalanceView = (typeof balanceViews)[number];

export function isInView(account: BalanceAccount, view: BalanceView): boolean {
  if (!isAvailableAccount(account)) {
    return false;
  }
  return view === 'all' || (view === 'saved') === (account.kind === 'savings');
}

export function viewTotal(
  accounts: readonly BalanceAccount[],
  balances: ReadonlyMap<string, Cents>,
  view: BalanceView,
): Cents {
  return accounts
    .filter((account) => isInView(account, view))
    .reduce((sum, account) => sum + (balances.get(account.id) ?? 0), 0);
}

export function freeAfterBills(
  availableCents: Cents,
  bills: readonly { owedCents: Cents }[],
): Cents {
  return bills.reduce((free, bill) => free - bill.owedCents, availableCents);
}

export function balanceDaily(
  startCents: Cents,
  moves: readonly BalanceMove[],
  range: DateRange,
  accountIds: ReadonlySet<string>,
): DailyBalance[] {
  const netByDay = new Map<IsoDate, Cents>();
  for (const move of moves) {
    if (accountIds.has(move.accountId) && isInRange(move.occurredOn, range)) {
      netByDay.set(move.occurredOn, (netByDay.get(move.occurredOn) ?? 0) + move.amountCents);
    }
  }
  let cumulativeCents = startCents;
  return daysInRange(range).map((date) => {
    const netCents = netByDay.get(date) ?? 0;
    cumulativeCents += netCents;
    return { date, netCents, cumulativeCents };
  });
}
