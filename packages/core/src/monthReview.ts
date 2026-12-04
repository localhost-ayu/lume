import { isInRange, type DateRange } from './dates';
import type { Cents } from './money';
import {
  countsInTotals,
  summarizeMonth,
  type MonthSummary,
  type SummaryTransaction,
} from './monthSummary';

export type CategoryChange = {
  categoryId: string | null;
  currentCents: Cents;
  previousCents: Cents;
  deltaCents: Cents;
};

export type MonthReview<T extends SummaryTransaction> = {
  current: MonthSummary;
  previous: MonthSummary;
  expenseDeltaCents: Cents;
  incomeDeltaCents: Cents;
  categories: CategoryChange[];
  biggestChanges: CategoryChange[];
  largestExpenses: T[];
};

const highlights = 3;

function expenseChanges(current: MonthSummary, previous: MonthSummary): CategoryChange[] {
  const byCategory = new Map<string | null, CategoryChange>();
  for (const total of current.expensesByCategory) {
    byCategory.set(total.categoryId, {
      categoryId: total.categoryId,
      currentCents: total.totalCents,
      previousCents: 0,
      deltaCents: total.totalCents,
    });
  }
  for (const total of previous.expensesByCategory) {
    const change = byCategory.get(total.categoryId) ?? {
      categoryId: total.categoryId,
      currentCents: 0,
      previousCents: 0,
      deltaCents: 0,
    };
    change.previousCents = total.totalCents;
    change.deltaCents = change.currentCents - total.totalCents;
    byCategory.set(total.categoryId, change);
  }
  return [...byCategory.values()];
}

export function reviewMonth<T extends SummaryTransaction>(
  transactions: readonly T[],
  range: DateRange,
  previousTransactions: readonly SummaryTransaction[],
  previousRange: DateRange,
): MonthReview<T> {
  const current = summarizeMonth(transactions, range);
  const previous = summarizeMonth(previousTransactions, previousRange);
  const changes = expenseChanges(current, previous);
  const hasPrevious = previous.transactionCount > 0;

  return {
    current,
    previous,
    expenseDeltaCents: current.expenseCents - previous.expenseCents,
    incomeDeltaCents: current.incomeCents - previous.incomeCents,
    categories: changes
      .filter((change) => change.currentCents > 0)
      .sort((a, b) => b.currentCents - a.currentCents),
    biggestChanges: hasPrevious
      ? changes
          .filter((change) => change.deltaCents !== 0)
          .sort((a, b) => Math.abs(b.deltaCents) - Math.abs(a.deltaCents))
          .slice(0, highlights)
      : [],
    largestExpenses: transactions
      .filter((transaction) => countsInTotals(transaction) && transaction.amountCents < 0)
      .filter((transaction) => isInRange(transaction.occurredOn, range))
      .sort((a, b) => a.amountCents - b.amountCents)
      .slice(0, highlights),
  };
}

export function isMonthPendingClose(
  previousRange: DateRange,
  closedMonths: readonly string[],
  previousTransactionCount: number,
): boolean {
  return previousTransactionCount > 0 && !closedMonths.includes(previousRange.start);
}
