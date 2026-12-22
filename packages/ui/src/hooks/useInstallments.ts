import { installmentBills, openInstallments, toIsoDate } from '@lume/core';
import type { Account } from '@lume/db';
import { useMemo } from 'react';
import { useLiveQuery } from './store';

export function useOpenInstallments(today: string = toIsoDate(new Date())) {
  const { data } = useLiveQuery('card-lines', (store) => store.transactions.cardLines());
  return useMemo(
    () => (data ? openInstallments(data.lines, data.latest, today) : []),
    [data, today],
  );
}

export function useInstallments(account: Account, today: string = toIsoDate(new Date())) {
  const all = useOpenInstallments(today);
  return useMemo(() => {
    const purchases = all.filter((purchase) => purchase.accountId === account.id);
    const bills = installmentBills(purchases, account.closingDay, account.dueDay);
    return {
      purchases,
      bills,
      totalCents: bills.reduce((sum, bill) => sum + bill.totalCents, 0),
    };
  }, [account.closingDay, account.dueDay, account.id, all]);
}
