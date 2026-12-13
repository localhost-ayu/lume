import { daysInRange, isInRange, type DateRange, type IsoDate } from './dates';
import type { Cents } from './money';
import type { SplitPart } from './splits';

export type SummaryTransaction = {
  amountCents: Cents;
  occurredOn: IsoDate;
  categoryId: string | null;
  isTransfer?: boolean;
  excluded?: boolean;
  pendingBillPayment?: boolean;
  splits?: readonly SplitPart[];
};

export type CategoryTotal = {
  categoryId: string | null;
  totalCents: Cents;
  count: number;
};

export type DailyBalance = {
  date: IsoDate;
  netCents: Cents;
  cumulativeCents: Cents;
};

export type MonthSummary = {
  incomeCents: Cents;
  expenseCents: Cents;
  netCents: Cents;
  transactionCount: number;
  expensesByCategory: CategoryTotal[];
  incomeByCategory: CategoryTotal[];
  daily: DailyBalance[];
};

function addToCategory(
  totals: Map<string | null, CategoryTotal>,
  transaction: { categoryId: string | null; amountCents: Cents },
) {
  const current = totals.get(transaction.categoryId) ?? {
    categoryId: transaction.categoryId,
    totalCents: 0,
    count: 0,
  };
  current.totalCents += Math.abs(transaction.amountCents);
  current.count += 1;
  totals.set(transaction.categoryId, current);
}

function addParts(totals: Map<string | null, CategoryTotal>, transaction: SummaryTransaction) {
  const parts = transaction.splits?.length ? transaction.splits : [transaction];
  for (const part of parts) {
    addToCategory(totals, part);
  }
}

function sortedTotals(totals: Map<string | null, CategoryTotal>): CategoryTotal[] {
  return [...totals.values()].sort((a, b) => b.totalCents - a.totalCents);
}

export function countsInTotals(transaction: {
  isTransfer?: boolean;
  excluded?: boolean;
  pendingBillPayment?: boolean;
}) {
  return !transaction.isTransfer && !transaction.excluded && !transaction.pendingBillPayment;
}

export function summarizeMonth(
  transactions: readonly SummaryTransaction[],
  range: DateRange,
): MonthSummary {
  let incomeCents = 0;
  let expenseCents = 0;
  let transactionCount = 0;
  const expenses = new Map<string | null, CategoryTotal>();
  const income = new Map<string | null, CategoryTotal>();
  const netByDay = new Map<IsoDate, Cents>();

  for (const transaction of transactions) {
    if (!countsInTotals(transaction) || !isInRange(transaction.occurredOn, range)) {
      continue;
    }
    transactionCount += 1;
    if (transaction.amountCents < 0) {
      expenseCents += -transaction.amountCents;
      addParts(expenses, transaction);
    } else {
      incomeCents += transaction.amountCents;
      addParts(income, transaction);
    }
    netByDay.set(
      transaction.occurredOn,
      (netByDay.get(transaction.occurredOn) ?? 0) + transaction.amountCents,
    );
  }

  let cumulativeCents = 0;
  const daily = daysInRange(range).map((date) => {
    const netCents = netByDay.get(date) ?? 0;
    cumulativeCents += netCents;
    return { date, netCents, cumulativeCents };
  });

  return {
    incomeCents,
    expenseCents,
    netCents: incomeCents - expenseCents,
    transactionCount,
    expensesByCategory: sortedTotals(expenses),
    incomeByCategory: sortedTotals(income),
    daily,
  };
}
