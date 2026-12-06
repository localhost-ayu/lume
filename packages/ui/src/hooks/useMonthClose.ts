import {
  addDays,
  availableTotal,
  financialMonth,
  frequentPlace,
  isInRange,
  monthMap,
  isMonthPendingClose,
  reviewMonth,
  shiftFinancialMonth,
  toIsoDate,
  type DateRange,
  type MonthStart,
} from '@lume/core';
import type { Transaction } from '@lume/db';
import { useCallback, useMemo } from 'react';
import {
  useAccountBalances,
  useAccounts,
  useRecurrences,
  useTransactions,
  useMonthStart,
} from './data';
import { useSettings } from './settings';
import { useLiveQuery, useStore } from './store';

export function previousFinancialMonth(today: string, startDay: MonthStart): DateRange {
  return shiftFinancialMonth(financialMonth(today, startDay), -1, startDay);
}

export function usePendingMonthClose(today: string = toIsoDate(new Date())): DateRange | null {
  const { settings } = useSettings();
  const monthStart = useMonthStart();
  const previous = useMemo(() => previousFinancialMonth(today, monthStart), [today, monthStart]);
  const { data: transactions } = useTransactions(previous);
  const count = (transactions ?? []).filter((transaction) => !transaction.isTransfer).length;
  return isMonthPendingClose(previous, settings.closedMonths, count) ? previous : null;
}

export function useMonthClose(range: DateRange) {
  const { settings, update } = useSettings();
  const monthStart = useMonthStart();
  const previousRange = useMemo(
    () => shiftFinancialMonth(range, -1, monthStart),
    [range, monthStart],
  );
  const current = useTransactions(range);
  const previous = useTransactions(previousRange);
  const { data: accounts = [] } = useAccounts();
  const { data: balancesBefore } = useAccountBalances(addDays(range.start, -1));
  const { data: balancesAtEnd } = useAccountBalances(addDays(range.end, -1));
  const { data: recurrences = [] } = useRecurrences();

  const review = useMemo(
    () => reviewMonth<Transaction>(current.data ?? [], range, previous.data ?? [], previousRange),
    [current.data, range, previous.data, previousRange],
  );
  const newRecurrences = useMemo(
    () =>
      recurrences.filter(
        (recurrence) =>
          recurrence.status !== 'dismissed' && isInRange(recurrence.createdAt.slice(0, 10), range),
      ),
    [recurrences, range],
  );

  const today = toIsoDate(new Date());
  const map = useMemo(
    () => monthMap(current.data ?? [], range, settings.weekStart, today),
    [current.data, range, settings.weekStart, today],
  );
  const place = useMemo(
    () => frequentPlace(current.data ?? [], range, previous.data ?? [], previousRange),
    [current.data, range, previous.data, previousRange],
  );

  const store = useStore();
  const { data: checks } = useLiveQuery(`close:checks:${range.start}:${today}`, async (s) => {
    const [batches, overdue, uncategorized, candidates] = await Promise.all([
      s.imports.listBatches('staged'),
      s.recurrences.overdue(today),
      s.transactions.listUncategorized(),
      s.recurrences.candidates(today),
    ]);
    return {
      stagedBatches: batches.length,
      missingRecurrences: overdue.filter((recurrence) => recurrence.nextExpectedOn < range.end)
        .length,
      uncategorized: uncategorized.filter((transaction) => isInRange(transaction.occurredOn, range))
        .length,
      candidate: candidates[0] ?? null,
    };
  });
  const candidate = checks?.candidate ?? null;
  const trackCandidate = useCallback(async () => {
    if (candidate) {
      await store.recurrences.accept(candidate);
    }
  }, [candidate, store]);
  const dismissCandidate = useCallback(async () => {
    if (candidate) {
      await store.recurrences.dismiss(candidate);
    }
  }, [candidate, store]);

  const closedMonths = settings.closedMonths;
  const isClosed = closedMonths.includes(range.start);
  const close = useCallback(
    () => update('closedMonths', [...closedMonths.filter((m) => m !== range.start), range.start]),
    [update, closedMonths, range.start],
  );
  const reopen = useCallback(
    () =>
      update(
        'closedMonths',
        closedMonths.filter((month) => month !== range.start),
      ),
    [update, closedMonths, range.start],
  );

  return {
    review,
    startCents: balancesBefore ? availableTotal(accounts, balancesBefore) : null,
    endCents: balancesAtEnd ? availableTotal(accounts, balancesAtEnd) : null,
    previousRange,
    newRecurrences,
    map,
    place,
    netDeltaCents: review.current.netCents - review.previous.netCents,
    checks: {
      stagedBatches: checks?.stagedBatches ?? 0,
      missingRecurrences: checks?.missingRecurrences ?? 0,
      uncategorized: checks?.uncategorized ?? 0,
    },
    candidate,
    trackCandidate,
    dismissCandidate,
    isClosed,
    close,
    reopen,
    loading: current.loading || previous.loading,
    error: current.error ?? previous.error,
  };
}
