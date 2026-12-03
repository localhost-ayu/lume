import {
  financialMonth,
  isInRange,
  isMonthPendingClose,
  reviewMonth,
  shiftFinancialMonth,
  toIsoDate,
  type DateRange,
} from '@lume/core';
import type { Transaction } from '@lume/db';
import { useCallback, useMemo } from 'react';
import { useRecurrences, useTransactions } from './data';
import { useSettings } from './settings';

export function previousFinancialMonth(today: string, startDay: number): DateRange {
  return shiftFinancialMonth(financialMonth(today, startDay), -1, startDay);
}

export function usePendingMonthClose(today: string = toIsoDate(new Date())): DateRange | null {
  const { settings } = useSettings();
  const previous = useMemo(
    () => previousFinancialMonth(today, settings.monthStartDay),
    [today, settings.monthStartDay],
  );
  const { data: transactions } = useTransactions(previous);
  const count = (transactions ?? []).filter((transaction) => !transaction.isTransfer).length;
  return isMonthPendingClose(previous, settings.closedMonths, count) ? previous : null;
}

export function useMonthClose(range: DateRange) {
  const { settings, update } = useSettings();
  const previousRange = useMemo(
    () => shiftFinancialMonth(range, -1, settings.monthStartDay),
    [range, settings.monthStartDay],
  );
  const current = useTransactions(range);
  const previous = useTransactions(previousRange);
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
    previousRange,
    newRecurrences,
    isClosed,
    close,
    reopen,
    loading: current.loading || previous.loading,
    error: current.error ?? previous.error,
  };
}
