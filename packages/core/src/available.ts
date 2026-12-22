import {
  addDays,
  daysBetween,
  daysInRange,
  isInRange,
  type DateRange,
  type IsoDate,
} from './dates';
import type { Cents } from './money';
import {
  expectedEntries,
  projectMonth,
  type ExpectedEntry,
  type MonthProjection,
  type PlannedRecurrence,
} from './monthOutlook';
import type { DailyBalance } from './monthSummary';
import type { RecurrenceState } from './recurrenceMonth';
import { isBillPayment } from './transfers';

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

export function stillToPay<T extends PlannedRecurrence & { description: string }>(
  recurrences: readonly T[],
  today: IsoDate,
  until: IsoDate,
): ExpectedEntry<T>[] {
  const outgoing = recurrences.filter(
    (recurrence) => recurrence.expectedAmountCents < 0 && !isBillPayment(recurrence.description),
  );
  const late = outgoing
    .filter((recurrence) => recurrence.nextExpectedOn < today)
    .map((recurrence) => ({
      date: recurrence.nextExpectedOn,
      amountCents: recurrence.expectedAmountCents,
      source: recurrence,
    }));
  return [...late, ...expectedEntries(outgoing, addDays(today, -1), until)].sort((a, b) =>
    a.date.localeCompare(b.date),
  );
}

type OpenBill = { dueOn: IsoDate | null; totalCents: Cents };

export function freeUntilPayday<
  T extends PlannedRecurrence & { description: string; accountId: string },
  B extends OpenBill,
>(input: {
  availableCents: Cents;
  accountIds: ReadonlySet<string>;
  entries: readonly { state: RecurrenceState; recurrence: T }[];
  bills: readonly { owedCents: Cents }[];
  openBills: readonly B[];
  today: IsoDate;
  until: IsoDate;
}) {
  const { today, until } = input;
  const waiting = input.entries
    .filter(
      ({ state, recurrence }) => state !== 'changed' && input.accountIds.has(recurrence.accountId),
    )
    .map((entry) => entry.recurrence);
  const toPay = stillToPay(waiting, today, until);
  if (input.bills.length + input.openBills.length + toPay.length === 0) {
    return null;
  }
  const openBills = input.openBills.filter((bill) => bill.dueOn !== null && bill.dueOn < until);
  const cents =
    input.availableCents -
    input.bills.reduce((sum, bill) => sum + bill.owedCents, 0) -
    openBills.reduce((sum, bill) => sum + bill.totalCents, 0) +
    toPay.reduce((sum, entry) => sum + entry.amountCents, 0);
  return {
    cents,
    toPay,
    openBills,
    until: addDays(until, -1),
    perDayCents: Math.floor(cents / daysBetween(today, until)),
  };
}

export function projectBalance(input: {
  daily: readonly DailyBalance[];
  recurrences: readonly (PlannedRecurrence & { description: string; accountId: string })[];
  accountIds: ReadonlySet<string>;
  bills: readonly { dueOn: IsoDate | null; owedCents: Cents }[];
  openBills: readonly OpenBill[];
  today: IsoDate;
  until: IsoDate;
}): MonthProjection | null {
  const { daily, today, until } = input;
  const tomorrow = addDays(today, 1);
  const bills = [
    ...input.bills,
    ...input.openBills.map(({ dueOn, totalCents }) => ({ dueOn, owedCents: totalCents })),
  ].flatMap(({ dueOn, owedCents }) =>
    dueOn !== null && dueOn < until
      ? [{ date: dueOn > today ? dueOn : tomorrow, amountCents: -owedCents, source: null }]
      : [],
  );
  const recurrences = input.recurrences.filter(
    ({ accountId, description }) =>
      input.accountIds.has(accountId) && !(bills.length > 0 && isBillPayment(description)),
  );
  return projectMonth(daily, today, [...expectedEntries(recurrences, today, until), ...bills]);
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
