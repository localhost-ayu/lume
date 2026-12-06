import {
  checkBalance,
  statementCoverage,
  toIsoDate,
  type BalanceCheck,
  type StatementCoverage,
} from '@lume/core';
import type { Account, ImportBatch } from '@lume/db';
import { useCallback } from 'react';
import { useLiveQuery, useStore } from './store';

export type AccountCheck = {
  bank: { cents: number; on: string } | null;
  lumeCents: number;
  check: BalanceCheck | null;
  imports: ImportBatch[];
};

export function useStatementCoverage(accountId: string): StatementCoverage | null {
  const { data } = useLiveQuery(`accounts:coverage:${accountId}`, async (s) => {
    return statementCoverage(await s.imports.coverage(accountId));
  });
  return data ?? null;
}

export function useAccountCheck(account: Account, today: string = toIsoDate(new Date())) {
  const store = useStore();
  const query = useLiveQuery(
    `accounts:check:${account.id}:${today}`,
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

  const bank = query.data?.bank ?? null;

  const recordBank = useCallback(async () => {
    if (!bank) {
      return null;
    }
    const recorded = await store.balanceChecks.record({
      accountId: account.id,
      checkedOn: bank.on,
      amountCents: bank.cents,
      source: 'statement',
    });
    return () => store.balanceChecks.remove(recorded.id);
  }, [account.id, bank, store]);

  const setCurrentValue = useCallback(
    async (cents: number) => {
      const recorded = await store.balanceChecks.record({
        accountId: account.id,
        checkedOn: today,
        amountCents: cents,
        source: 'user',
      });
      return () => store.balanceChecks.remove(recorded.id);
    },
    [account.id, today, store],
  );

  const moveImport = useCallback(
    (batchId: string, accountId: string) => store.imports.moveBatch(batchId, accountId),
    [store],
  );

  return {
    ...(query.data ?? { bank: null, lumeCents: 0, check: null, imports: [] }),
    loading: query.loading,
    recordBank,
    setCurrentValue,
    moveImport,
  };
}
