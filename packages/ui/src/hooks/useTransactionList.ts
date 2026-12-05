import {
  financialMonth,
  groupByDay,
  isInRange,
  listTotals,
  matchesTransaction,
  toIsoDate,
  type DayGroup,
  type IsoDate,
} from '@lume/core';
import type { Transaction } from '@lume/db';
import { useMemo } from 'react';
import { useTags, useTagsByTransaction, useTransactions } from './data';
import { useSettings } from './settings';

const chipLimit = 6;

export type TransactionListRow =
  { kind: 'day'; group: DayGroup<Transaction> } | { kind: 'transaction'; transaction: Transaction };

function inCategory(transaction: Transaction, categoryId: string): boolean {
  return (
    transaction.categoryId === categoryId ||
    transaction.splits.some((split) => split.categoryId === categoryId)
  );
}

export function useTransactionList(
  anchor: IsoDate | null,
  query: string,
  categoryId: string | null,
  today: IsoDate = toIsoDate(new Date()),
) {
  const { settings } = useSettings();
  const startDay = settings.monthStartDay;
  const { data: all = [], loading, error } = useTransactions();

  const range = useMemo(() => {
    if (anchor) {
      return financialMonth(anchor, startDay);
    }
    const current = financialMonth(today, startDay);
    const latest = all.find((transaction) => transaction.occurredOn <= today) ?? all[0];
    const hasCurrent = all.some((transaction) => isInRange(transaction.occurredOn, current));
    return hasCurrent || !latest ? current : financialMonth(latest.occurredOn, startDay);
  }, [anchor, today, startDay, all]);
  const { data: tags = [] } = useTags();
  const { data: tagsByTransaction } = useTagsByTransaction();

  const month = useMemo(
    () => all.filter((transaction) => isInRange(transaction.occurredOn, range)),
    [all, range],
  );

  const filtered = useMemo(() => {
    const tagNames = new Map(tags.map((tag) => [tag.id, tag.name]));
    const source = query.trim() ? all : month;
    return source.filter(
      (transaction) =>
        (!categoryId || inCategory(transaction, categoryId)) &&
        matchesTransaction(
          transaction,
          query,
          (tagsByTransaction?.get(transaction.id) ?? []).map((id) => tagNames.get(id) ?? ''),
        ),
    );
  }, [all, month, query, categoryId, tags, tagsByTransaction]);

  const groups = useMemo(() => groupByDay(filtered), [filtered]);

  const rows = useMemo(
    () =>
      groups.flatMap((group): TransactionListRow[] => [
        { kind: 'day', group },
        ...group.items.map((transaction) => ({ kind: 'transaction' as const, transaction })),
      ]),
    [groups],
  );

  const topCategoryIds = useMemo(() => {
    const counts = new Map<string, number>();
    for (const transaction of month) {
      if (transaction.categoryId && transaction.amountCents < 0) {
        counts.set(transaction.categoryId, (counts.get(transaction.categoryId) ?? 0) + 1);
      }
    }
    return [...counts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, chipLimit)
      .map(([id]) => id);
  }, [month]);

  return {
    all,
    range,
    loading,
    error,
    isEmpty: !loading && all.length === 0,
    filtered,
    rows,
    totals: listTotals(filtered),
    maxDayOutCents: Math.max(0, ...groups.map((group) => group.outCents)),
    topCategoryIds,
    tagsByTransaction: tagsByTransaction ?? new Map<string, string[]>(),
    tags,
  };
}
