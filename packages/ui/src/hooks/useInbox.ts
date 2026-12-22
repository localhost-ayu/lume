import {
  checkBalance,
  merchantKey,
  suggestForRow,
  toIsoDate,
  type BalanceCheck,
  type RecurrenceCandidate,
  type TransferPair,
  type RowSuggestion,
  type RuleProposal,
} from '@lume/core';
import type { Account, LumeStore, Transaction, TransferSuggestion } from '@lume/db';
import { useCallback, useMemo } from 'react';
import { statementNames, useSettings } from './settings';
import { usePendingMonthClose } from './useMonthClose';
import { useBalanceReminders } from './useBalanceReminders';
import { useLiveQuery, useStore } from './store';

export type UncategorizedItem = {
  transaction: Transaction;
  suggestion: RowSuggestion | null;
};

export type AccountMismatch = {
  account: Account;
  bank: { cents: number; on: string };
  check: BalanceCheck;
};

export async function accountMismatches(store: LumeStore): Promise<AccountMismatch[]> {
  const [statements, accounts] = await Promise.all([
    store.imports.accountStatements(),
    store.accounts.list(),
  ]);
  const mismatches: AccountMismatch[] = [];
  for (const statement of statements) {
    const account = accounts.find((item) => item.id === statement.accountId);
    const bank = statement.bank;
    if (!account || account.archivedAt || !bank) {
      continue;
    }
    const balances = await store.accounts.balances(bank.on);
    const check = checkBalance({
      bankCents: bank.cents,
      lumeCents: balances.get(account.id) ?? 0,
      openingCents: account.openingBalanceCents,
      isCard: account.kind === 'credit_card',
      periods: statement.periods,
      statementOpeningCents: statement.statementOpeningCents,
      earlierBillPaymentCents: statement.earlierBillPaymentCents,
    });
    if (!check.matches) {
      mismatches.push({ account, bank, check });
    }
  }
  return mismatches;
}

export function useInbox(today: string = toIsoDate(new Date())) {
  const store = useStore();
  const ownNames = useOwnNames();
  const moves = useLiveQuery(`inbox:moves:${ownNames.join('|')}`, (s) =>
    s.transfers.knownMoves(ownNames),
  );
  const mismatches = useLiveQuery('inbox:mismatches', accountMismatches);
  const reminders = useBalanceReminders(today);
  const candidates = useLiveQuery(`inbox:candidates:${today}`, (s) =>
    s.recurrences.candidates(today),
  );
  const overdue = useLiveQuery(`inbox:overdue:${today}`, (s) => s.recurrences.overdue(today));
  const transfers = useLiveQuery(`inbox:transfers:${today}`, (s) => s.transfers.suggestions(today));
  const bills = useLiveQuery(`inbox:bills:${today}`, (s) => s.transfers.billPayments(today));
  const alerts = useLiveQuery(`inbox:alerts:${today}`, (s) => s.alerts.list(today));
  const samePurchases = useLiveQuery('inbox:samePurchases', (s) => s.imports.samePurchases());
  const batches = useLiveQuery('inbox:batches', (s) => s.imports.listBatches('staged'));
  const proposals = useLiveQuery('inbox:proposals', (s) => s.imports.ruleProposals());
  const uncategorized = useLiveQuery('inbox:uncategorized', async (s) => {
    const [transactions, rules, memory, categories, heuristics] = await Promise.all([
      s.transactions.listUncategorized(),
      s.rules.list(),
      s.rules.memory(),
      s.categories.list(),
      s.rules.heuristics(),
    ]);
    const kinds = new Map(categories.map((category) => [category.id, category.kind]));
    const keys = new Map(
      categories.flatMap((category) => (category.key ? [[category.key, category.id]] : [])),
    );
    return transactions.map((transaction): UncategorizedItem => ({
      transaction,
      suggestion: suggestForRow(
        {
          description: transaction.description,
          merchantKey: transaction.merchantKey ?? merchantKey(transaction.description),
          amountCents: transaction.amountCents,
        },
        {
          rules,
          memory,
          heuristics,
          categoryKind: (id) => kinds.get(id),
          categoryIdByKey: (key) => keys.get(key),
        },
      ),
    }));
  });

  const categorize = useCallback(
    async (transaction: Transaction, categoryId: string) => {
      await store.transactions.update(transaction.id, { categoryId });
      await store.rules.remember(
        transaction.merchantKey ?? merchantKey(transaction.description),
        categoryId,
      );
    },
    [store],
  );

  const acceptProposal = useCallback(
    (proposal: RuleProposal) => store.imports.acceptProposal(proposal),
    [store],
  );
  const dismissProposal = useCallback(
    (proposal: RuleProposal) => store.imports.dismissProposal(proposal),
    [store],
  );
  const discardBatch = useCallback((id: string) => store.imports.discard(id), [store]);
  const trackRecurrence = useCallback(
    (candidate: RecurrenceCandidate) => store.recurrences.accept(candidate),
    [store],
  );
  const dismissRecurrence = useCallback(
    (candidate: RecurrenceCandidate) => store.recurrences.dismiss(candidate),
    [store],
  );
  const skipRecurrence = useCallback((id: string) => store.recurrences.skip(id), [store]);
  const endRecurrence = useCallback(
    (id: string) => store.recurrences.setStatus(id, 'ended', today),
    [store, today],
  );

  const pairTransfer = useCallback(
    (pair: TransferSuggestion, feeDescription: string) =>
      store.transfers.pair(pair.outgoingId, pair.incomingId, {
        feeCents: pair.feeCents,
        replacesId: pair.replacesId,
        feeDescription,
      }),
    [store],
  );
  const dismissTransfer = useCallback(
    (pair: TransferPair) => store.transfers.dismiss(pair),
    [store],
  );

  const payBill = useCallback(
    (transactionId: string, accountId: string) => store.transfers.payBill(transactionId, accountId),
    [store],
  );
  const undoBill = useCallback(
    (transactionId: string, counterpartId: string) =>
      store.transfers.undoBill(transactionId, counterpartId),
    [store],
  );
  const dismissBill = useCallback(
    (transactionId: string) => store.transfers.dismissBill(transactionId),
    [store],
  );

  const billIds = new Set([
    ...(bills.data ?? []).map((bill) => bill.transactionId),
    ...(moves.data ?? []).map((row) => row.transactionId),
  ]);
  const lonelyUncategorized = (uncategorized.data ?? []).filter(
    (item) => !billIds.has(item.transaction.id),
  );
  const queries = [
    batches,
    proposals,
    uncategorized,
    candidates,
    overdue,
    transfers,
    bills,
    moves,
    mismatches,
    alerts,
    samePurchases,
  ];
  const count =
    [
      batches,
      proposals,
      candidates,
      overdue,
      transfers,
      bills,
      mismatches,
      alerts,
      samePurchases,
    ].reduce((total, query) => total + (query.data?.length ?? 0), 0) +
    lonelyUncategorized.length +
    ((moves.data?.length ?? 0) > 0 ? 1 : 0) +
    reminders.stale.length +
    (reminders.unchecked.length > 0 ? 1 : 0);

  return {
    batches: batches.data ?? [],
    proposals: proposals.data ?? [],
    uncategorized: lonelyUncategorized,
    bills: bills.data ?? [],
    moves: moves.data ?? [],
    ownNames,
    mismatches: mismatches.data ?? [],
    alerts: alerts.data ?? [],
    samePurchases: samePurchases.data ?? [],
    reminders,
    payBill,
    undoBill,
    dismissBill,
    candidates: candidates.data ?? [],
    overdue: overdue.data ?? [],
    transfers: transfers.data ?? [],
    pairTransfer,
    dismissTransfer,
    loading: queries.some((query) => query.loading),
    error: queries.find((query) => query.error)?.error,
    count,
    trackRecurrence,
    dismissRecurrence,
    skipRecurrence,
    endRecurrence,
    categorize,
    acceptProposal,
    dismissProposal,
    discardBatch,
  };
}

function useOwnNames(): string[] {
  const { settings } = useSettings();
  return useMemo(() => statementNames(settings.profile), [settings.profile]);
}

export function useInboxCount(today: string = toIsoDate(new Date())): number {
  const ownNames = useOwnNames();
  const { data } = useLiveQuery(`inbox:count:${today}:${ownNames.join('|')}`, async (s) => {
    const [moves, uncategorized, ...lists] = await Promise.all([
      s.transfers.knownMoves(ownNames),
      s.transactions.listUncategorized(),
      s.imports.listBatches('staged'),
      s.imports.ruleProposals(),
      s.recurrences.candidates(today),
      s.recurrences.overdue(today),
      s.transfers.suggestions(today),
      accountMismatches(s),
      s.alerts.list(today),
      s.imports.samePurchases(),
    ]);
    const moveIds = new Set(moves.map((row) => row.transactionId));
    return (
      lists.reduce((total, list) => total + list.length, 0) +
      uncategorized.filter((transaction) => !moveIds.has(transaction.id)).length +
      (moves.length > 0 ? 1 : 0)
    );
  });
  const reminders = useBalanceReminders(today);
  const pendingMonth = usePendingMonthClose(today);
  return (
    (data ?? 0) +
    reminders.stale.length +
    (reminders.unchecked.length > 0 ? 1 : 0) +
    (pendingMonth ? 1 : 0)
  );
}
