import { checkBalance, toIsoDate, type BalanceCheck } from '@lume/core';
import type { Account, ImportBatch } from '@lume/db';
import { useCallback } from 'react';
import { useLiveQuery, useStore } from './store';

export type AccountCheck = {
  bank: { cents: number; on: string } | null;
  lumeCents: number;
  check: BalanceCheck | null;
  imports: ImportBatch[];
};

export function useAccountCheck(account: Account, today: string = toIsoDate(new Date())) {
  const store = useStore();
  const query = useLiveQuery(
    `accounts:check:${account.id}:${account.openingBalanceCents}:${today}`,
    async (s): Promise<AccountCheck> => {
      const [statements, batches] = await Promise.all([
        s.imports.accountStatements(),
        s.imports.listBatches('committed'),
      ]);
      const own = statements.find((item) => item.accountId === account.id);
      const bank = own?.bank ?? null;
      const balances = await s.accounts.balances(bank?.on ?? today);
      const lumeCents = balances.get(account.id) ?? 0;
      return {
        bank,
        lumeCents,
        check:
          own && bank
            ? checkBalance({
                bankCents: bank.cents,
                lumeCents,
                openingCents: account.openingBalanceCents,
                isCard: account.kind === 'credit_card',
                periods: own.periods,
                statementOpeningCents: own.statementOpeningCents,
                earlierBillPaymentCents: own.earlierBillPaymentCents,
              })
            : null,
        imports: batches.filter((batch) => batch.accountId === account.id),
      };
    },
  );

  const setOpening = useCallback(
    (cents: number) => store.accounts.setOpeningBalance(account.id, cents),
    [account.id, store],
  );

  const setCurrentValue = useCallback(
    (cents: number) => {
      const movesCents = (query.data?.lumeCents ?? 0) - account.openingBalanceCents;
      return store.accounts.setOpeningBalance(account.id, cents - movesCents);
    },
    [account.id, account.openingBalanceCents, query.data?.lumeCents, store],
  );

  const moveImport = useCallback(
    (batchId: string, accountId: string) => store.imports.moveBatch(batchId, accountId),
    [store],
  );

  return {
    ...(query.data ?? { bank: null, lumeCents: 0, check: null, imports: [] }),
    loading: query.loading,
    setOpening,
    setCurrentValue,
    moveImport,
  };
}
