import { installmentBills, openInstallments, toIsoDate } from '@lume/core';
import type { Account } from '@lume/db';
import { useMemo } from 'react';
import { useLiveQuery } from './store';

export function useInstallments(account: Account, today: string = toIsoDate(new Date())) {
  const { data } = useLiveQuery('card-lines', (store) => store.transactions.cardLines());
  return useMemo(() => {
    const purchases = data
      ? openInstallments(
          data.lines.filter((line) => line.accountId === account.id),
          data.latest,
          today,
        )
      : [];
    const bills = installmentBills(purchases, account.closingDay, account.dueDay);
    return {
      purchases,
      bills,
      totalCents: bills.reduce((sum, bill) => sum + bill.totalCents, 0),
    };
  }, [account.closingDay, account.dueDay, account.id, data, today]);
}
