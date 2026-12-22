import {
  installmentBills,
  openStatementRange,
  statementDueDate,
  statementHistory,
  toIsoDate,
  type Cents,
  type IsoDate,
} from '@lume/core';
import { useMemo } from 'react';
import { useTransactions } from './data';
import type { AccountView } from './useAccountsOverview';
import { useCardBills } from './useCardStatements';
import { useOpenInstallments } from './useInstallments';

const pastBills = 5;
const nextBills = 3;

export type CardBar = {
  on: IsoDate;
  totalCents: Cents;
  committedCents: Cents;
  kind: 'closed' | 'open' | 'next';
};

export type CardFace = {
  view: AccountView;
  owedCents: Cents;
  owedDueOn: IsoDate | null;
  closesOn: IsoDate | null;
  bars: CardBar[];
};

export function useCardFaces(
  views: readonly AccountView[],
  today: string = toIsoDate(new Date()),
): CardFace[] {
  const { data: transactions } = useTransactions();
  const bills = useCardBills(today);
  const purchases = useOpenInstallments(today);
  return useMemo(
    () =>
      views
        .filter((view) => view.account.kind === 'credit_card')
        .map((view) => {
          const { id, closingDay, dueDay } = view.account;
          const bill = bills.find((item) => item.accountId === id);
          const face = {
            view,
            owedCents: bill?.owedCents ?? 0,
            owedDueOn: bill?.dueOn ?? null,
          };
          if (closingDay === null) {
            return { ...face, closesOn: null, bars: [] };
          }
          const open = openStatementRange(today, closingDay);
          const billDate = (range: typeof open) =>
            dueDay === null ? range.end : statementDueDate(range, dueDay);
          const openOn = billDate(open);
          const upcoming = installmentBills(
            purchases.filter((purchase) => purchase.accountId === id),
            closingDay,
            dueDay,
          );
          const committedOn = (on: IsoDate) =>
            upcoming.find((item) => item.on === on)?.totalCents ?? 0;
          const bars: CardBar[] = [
            ...statementHistory(
              (transactions ?? []).filter((transaction) => transaction.accountId === id),
              today,
              closingDay,
              pastBills,
            ).map((statement) => ({
              on: billDate(statement.range),
              totalCents: statement.totalCents,
              committedCents: 0,
              kind: 'closed' as const,
            })),
            {
              on: openOn,
              totalCents: view.statement?.totalCents ?? 0,
              committedCents: committedOn(openOn),
              kind: 'open',
            },
            ...upcoming
              .filter((item) => item.on > openOn)
              .slice(0, nextBills)
              .map((item) => ({
                on: item.on,
                totalCents: 0,
                committedCents: item.totalCents,
                kind: 'next' as const,
              })),
          ];
          return { ...face, closesOn: open.end, bars };
        }),
    [bills, purchases, today, transactions, views],
  );
}
