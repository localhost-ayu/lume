import { daysInRange, isInRange, type DateRange, type IsoDate } from './dates';
import type { Cents } from './money';

export type SummaryTransaction = {
  amountCents: Cents;
  occurredOn: IsoDate;
  categoryId: string | null;
  isTransfer?: boolean;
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

function addToCategory(totals: Map<string | null, CategoryTotal>, transaction: SummaryTransaction) {
  const current = totals.get(transaction.categoryId) ?? {
    categoryId: transaction.categoryId,
    totalCents: 0,
    count: 0,
  };
  current.totalCents += Math.abs(transaction.amountCents);
  current.count += 1;
  totals.set(transaction.categoryId, current);
}

function sortedTotals(totals: Map<string | null, CategoryTotal>): CategoryTotal[] {
  return [...totals.values()].sort((a, b) => b.totalCents - a.totalCents);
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
    if (transaction.isTransfer || !isInRange(transaction.occurredOn, range)) {
      continue;
    }
    transactionCount += 1;
    if (transaction.amountCents < 0) {
      expenseCents += -transaction.amountCents;
      addToCategory(expenses, transaction);
    } else {
      incomeCents += transaction.amountCents;
      addToCategory(income, transaction);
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
