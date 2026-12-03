import {
  openStatement,
  openStatementRange,
  toIsoDate,
  type CardStatement,
  type DateRange,
} from '@lume/core';
import { useMemo } from 'react';
import { useAccounts, useTransactions } from './data';

export type CardSummary = CardStatement & { limitCents: number | null };

function coveringRange(ranges: readonly DateRange[], fallback: DateRange): DateRange {
  if (ranges.length === 0) {
    return fallback;
  }
  return {
    start: ranges.map((range) => range.start).sort()[0] ?? fallback.start,
    end:
      ranges
        .map((range) => range.end)
        .sort()
        .at(-1) ?? fallback.end,
  };
}

export function useCardStatements(today = toIsoDate(new Date())): Map<string, CardSummary> {
  const { data: accounts = [] } = useAccounts();
  const cards = useMemo(
    () => accounts.filter((account) => account.kind === 'credit_card' && account.closingDay),
    [accounts],
  );
  const range = useMemo(
    () =>
      coveringRange(
        cards.map((card) => openStatementRange(today, card.closingDay ?? 1)),
        { start: today, end: today },
      ),
    [cards, today],
  );
  const { data: transactions = [] } = useTransactions(range);

  return useMemo(() => {
    const summaries = new Map<string, CardSummary>();
    for (const card of cards) {
      const own = transactions.filter((transaction) => transaction.accountId === card.id);
      summaries.set(card.id, {
        ...openStatement(own, today, card.closingDay ?? 1, card.dueDay),
        limitCents: card.creditLimitCents,
      });
    }
    return summaries;
  }, [cards, transactions, today]);
}
