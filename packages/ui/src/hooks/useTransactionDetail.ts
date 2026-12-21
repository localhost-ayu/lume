import {
  comparePlace,
  financialMonth,
  installmentOf,
  isInRange,
  placeHistoryLimit,
  placeMonths,
  statementTokens,
  toIsoDate,
  transactionHistory,
} from '@lume/core';
import type { Transaction } from '@lume/db';
import { parserById } from '@lume/importers';
import { useCallback, useMemo, useState } from 'react';
import {
  useAccountLookup,
  useTags,
  useTagsByTransaction,
  useTransactions,
  useMonthStart,
} from './data';
import { useLiveQuery, useStore } from './store';
import { useCategoryReasons } from './useHome';
import type { Undo } from './useRecurrenceMonth';

const suggestedTagLimit = 2;
const placeMonthCount = 6;

function byDate(a: Transaction, b: Transaction) {
  return a.occurredOn === b.occurredOn
    ? a.createdAt.localeCompare(b.createdAt)
    : a.occurredOn.localeCompare(b.occurredOn);
}

export function useTransactionDetail(id: string) {
  const monthStart = useMonthStart();
  const store = useStore();
  const { data: transactions = [], loading } = useTransactions();
  const live = transactions.find((transaction) => transaction.id === id) ?? null;
  const [lastSeen, setLastSeen] = useState<Transaction | null>(live);
  if (live && live !== lastSeen) {
    setLastSeen(live);
  }
  const transaction = live ?? (lastSeen?.id === id ? lastSeen : null);
  const deleted = !loading && !live && transaction !== null;

  const month = useMemo(
    () => (transaction ? financialMonth(transaction.occurredOn, monthStart) : null),
    [transaction, monthStart],
  );
  const monthList = useMemo(() => {
    if (!month || !transaction) {
      return [];
    }
    const list = transactions.filter((item) => isInRange(item.occurredOn, month));
    return live ? list : [...list, transaction].sort((a, b) => byDate(b, a));
  }, [live, month, transaction, transactions]);

  const [reason] = useCategoryReasons(useMemo(() => (live ? [live] : []), [live]));

  const { data: origin } = useLiveQuery(`detail:origin:${id}`, (s) => s.transactions.origin(id));
  const { data: records } = useLiveQuery(`detail:history:${id}`, (s) => s.transactions.history(id));
  const history = useMemo(() => transactionHistory(records ?? []).reverse(), [records]);
  const tokens = useMemo(
    () => statementTokens(origin?.rawDescription ?? transaction?.description ?? ''),
    [origin?.rawDescription, transaction?.description],
  );

  const accounts = useAccountLookup();
  const installment = transaction
    ? installmentOf(
        origin?.rawDescription ?? transaction.description,
        accounts.get(transaction.accountId)?.kind === 'credit_card',
      )
    : null;

  const place = useMemo(() => {
    const key = transaction?.merchantKey;
    if (!transaction || !key) {
      return { visits: [], comparison: null };
    }
    const same = transactions
      .filter((item) => item.merchantKey === key && item.id !== transaction.id)
      .filter((item) => byDate(item, transaction) < 0)
      .sort(byDate);
    const visits = [...same, transaction].slice(-placeHistoryLimit);
    const previous = visits.slice(0, -1).map((item) => item.amountCents);
    return { visits, comparison: comparePlace(previous, transaction.amountCents) };
  }, [transaction, transactions]);

  const merchantKey = transaction?.merchantKey ?? null;
  const placeByMonth = useMemo(
    () =>
      merchantKey
        ? placeMonths(transactions, merchantKey, toIsoDate(new Date()), placeMonthCount, monthStart)
        : [],
    [merchantKey, transactions, monthStart],
  );

  const { data: tags = [] } = useTags();
  const { data: tagIds = [] } = useLiveQuery(`detail:tags:${id}`, (s) => s.tags.forTransaction(id));
  const { data: tagsByTransaction } = useTagsByTransaction();
  const suggestedTags = useMemo(() => {
    const counts = new Map<string, number>();
    for (const ids of tagsByTransaction?.values() ?? []) {
      for (const tagId of ids) {
        counts.set(tagId, (counts.get(tagId) ?? 0) + 1);
      }
    }
    return tags
      .filter((tag) => !tagIds.includes(tag.id))
      .sort((a, b) => (counts.get(b.id) ?? 0) - (counts.get(a.id) ?? 0))
      .slice(0, suggestedTagLimit);
  }, [tagIds, tags, tagsByTransaction]);

  const patch = useCallback(
    async (
      change: Partial<Pick<Transaction, 'description' | 'categoryId' | 'notes'>>,
    ): Promise<Undo> => {
      if (!transaction) {
        return async () => {};
      }
      const before = Object.fromEntries(
        Object.keys(change).map((field) => [field, transaction[field as keyof typeof change]]),
      );
      await store.transactions.update(id, change);
      return async () => {
        await store.transactions.update(id, before);
      };
    },
    [id, store, transaction],
  );

  const setTags = useCallback(
    async (next: readonly string[]): Promise<Undo> => {
      const before = tagIds;
      await store.tags.setForTransaction(id, next);
      return async () => {
        await store.tags.setForTransaction(id, before);
      };
    },
    [id, store, tagIds],
  );

  const createRule = useCallback(
    async (categoryId: string): Promise<Undo | null> => {
      const key = transaction?.merchantKey;
      if (!key) {
        return null;
      }
      const ruleId = await store.rules.create({
        categoryId,
        matchField: 'merchant_key',
        matchType: 'equals',
        pattern: key,
        origin: 'user',
      });
      return async () => {
        await store.rules.remove(ruleId);
      };
    },
    [store, transaction?.merchantKey],
  );

  const toggleExcluded = useCallback(async (): Promise<Undo> => {
    const excluded = transaction?.excluded ?? false;
    await store.transactions.setExcluded(id, !excluded);
    return async () => {
      await store.transactions.setExcluded(id, excluded);
    };
  }, [id, store, transaction?.excluded]);

  const remove = useCallback(async (): Promise<Undo> => {
    await store.transactions.remove(id);
    return async () => {
      await store.transactions.restore(id);
    };
  }, [id, store]);

  return {
    loading,
    transaction,
    deleted,
    month,
    monthList,
    reason: live ? (reason ?? null) : null,
    origin: origin ?? null,
    parserLabel: origin?.parserId ? (parserById(origin.parserId)?.label ?? origin.parserId) : null,
    tokens,
    installment,
    place,
    placeByMonth,
    history,
    tags,
    tagIds,
    suggestedTags,
    rename: (description: string) => patch({ description }),
    setCategory: (categoryId: string | null) => patch({ categoryId }),
    setNote: (notes: string) => patch({ notes: notes || null }),
    setTags,
    createRule,
    toggleExcluded,
    remove,
  };
}
