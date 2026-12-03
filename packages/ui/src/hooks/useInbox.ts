import { merchantKey, suggestForRow, type RowSuggestion, type RuleProposal } from '@lume/core';
import type { Transaction } from '@lume/db';
import { useCallback, useMemo } from 'react';
import { useLiveQuery, useStore } from './store';

export type UncategorizedItem = {
  transaction: Transaction;
  suggestion: RowSuggestion | null;
};

export function useInbox() {
  const store = useStore();
  const batches = useLiveQuery('inbox:batches', (s) => s.imports.listBatches('staged'));
  const proposals = useLiveQuery('inbox:proposals', (s) => s.imports.ruleProposals());
  const uncategorized = useLiveQuery('inbox:uncategorized', async (s) => {
    const [transactions, rules, memory, categories] = await Promise.all([
      s.transactions.listUncategorized(),
      s.rules.list(),
      s.rules.memory(),
      s.categories.list(),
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

  const count = useMemo(
    () =>
      (batches.data?.length ?? 0) +
      (proposals.data?.length ?? 0) +
      (uncategorized.data?.length ?? 0),
    [batches.data, proposals.data, uncategorized.data],
  );

  return {
    batches: batches.data ?? [],
    proposals: proposals.data ?? [],
    uncategorized: uncategorized.data ?? [],
    loading: batches.loading || proposals.loading || uncategorized.loading,
    error: batches.error ?? proposals.error ?? uncategorized.error,
    count,
    categorize,
    acceptProposal,
    dismissProposal,
    discardBatch,
  };
}

export function useInboxCount(): number {
  const { data } = useLiveQuery('inbox:count', async (s) => {
    const [batches, proposals, uncategorized] = await Promise.all([
      s.imports.listBatches('staged'),
      s.imports.ruleProposals(),
      s.transactions.listUncategorized(),
    ]);
    return batches.length + proposals.length + uncategorized.length;
  });
  return data ?? 0;
}
