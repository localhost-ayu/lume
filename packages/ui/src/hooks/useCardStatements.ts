import {
  addDays,
  closedStatementRange,
  dueBill,
  openStatement,
  openStatementRange,
  toIsoDate,
  type CardStatement,
  type DateRange,
  type IsoDate,
} from '@lume/core';
import { useMemo } from 'react';
import { useAccountBalances, useAccounts, useTransactions } from './data';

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
        cards.map((card) => {
          const closingDay = card.closingDay ?? 1;
          const closed = closedStatementRange(today, closingDay);
          return {
            start: closedStatementRange(closed.start, closingDay).start,
            end: openStatementRange(today, closingDay).end,
          };
        }),
        { start: today, end: today },
      ),
    [cards, today],
  );
  const { data: transactions = [] } = useTransactions(range);

  return useMemo(() => {
    const summaries = new Map<string, CardSummary>();
    for (const card of cards) {
      const own = transactions.filter((transaction) => transaction.accountId === card.id);
      const statement = openStatement(own, today, card.closingDay ?? 1, card.dueDay);
      const { paidAheadCents } = dueBill(own, today, card.closingDay ?? 1, card.dueDay);
      summaries.set(card.id, {
        ...statement,
        totalCents: statement.totalCents - paidAheadCents,
        limitCents: card.creditLimitCents,
      });
    }
    return summaries;
  }, [cards, transactions, today]);
}

export type CardBill = {
  accountId: string;
  name: string;
  owedCents: number;
  dueOn: IsoDate | null;
};

export function useCardBills(today = toIsoDate(new Date())): CardBill[] {
  const { data: accounts = [] } = useAccounts();
  const { data: balances } = useAccountBalances(today);
  const cards = useMemo(
    () => accounts.filter((account) => account.kind === 'credit_card' && !account.archivedAt),
    [accounts],
  );
  const range = useMemo(
    () =>
      coveringRange(
        cards
          .filter((card) => card.closingDay)
          .map((card) => {
            const closed = closedStatementRange(today, card.closingDay ?? 1);
            return { start: closed.start, end: addDays(today, 1) };
          }),
        { start: today, end: today },
      ),
    [cards, today],
  );
  const { data: transactions = [] } = useTransactions(range);

  return useMemo(
    () =>
      cards.flatMap((card) => {
        if (card.closingDay) {
          const own = transactions.filter((transaction) => transaction.accountId === card.id);
          const bill = dueBill(own, today, card.closingDay, card.dueDay);
          return bill.owedCents > 0
            ? [
                {
                  accountId: card.id,
                  name: card.name,
                  owedCents: bill.owedCents,
                  dueOn: bill.dueOn,
                },
              ]
            : [];
        }
        const owed = -(balances?.get(card.id) ?? 0);
        return owed > 0
          ? [{ accountId: card.id, name: card.name, owedCents: owed, dueOn: null }]
          : [];
      }),
    [balances, cards, today, transactions],
  );
}
