import type { ImportRow } from '@lume/db';
import type { SplitPart } from '@lume/core';
import { parserById } from '@lume/importers';
import { useCallback, useMemo, useState } from 'react';
import {
  countByFilter,
  filterRows,
  rangeBetween,
  sameMerchantRows,
  stagedTransfers,
  summarizeRows,
  type ReviewFilter,
} from './importReview';
import { useTransactions } from './data';
import { useSettings } from './settings';
import { useLiveQuery, useStore } from './store';

export type MerchantHint = {
  merchantKey: string;
  description: string;
  categoryId: string;
  rowIds: string[];
};

export function useImportReview(batchId: string) {
  const store = useStore();
  const { t } = useSettings();
  const batchQuery = useLiveQuery(`import-batch:${batchId}`, (s) => s.imports.getBatch(batchId));
  const rowsQuery = useLiveQuery(`import-rows:${batchId}`, (s) => s.imports.listRows(batchId));
  const rows = useMemo(() => rowsQuery.data ?? [], [rowsQuery.data]);

  const [filter, setFilter] = useState<ReviewFilter>('all');
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [anchorId, setAnchorId] = useState<string | null>(null);
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const [hint, setHint] = useState<MerchantHint | null>(null);
  const [transferChoices, setTransferChoices] = useState<ReadonlyMap<string, 'pair' | 'dismiss'>>(
    new Map(),
  );
  const { data: existing } = useTransactions();
  const accountId = batchQuery.data?.accountId ?? null;
  const transferMatches = useMemo(
    () => (accountId && existing ? stagedTransfers(rows, accountId, existing) : []),
    [rows, accountId, existing],
  );
  const chooseTransfer = useCallback(
    (rowId: string, choice: 'pair' | 'dismiss' | null) =>
      setTransferChoices((current) => {
        const next = new Map(current);
        if (choice) {
          next.set(rowId, choice);
        } else {
          next.delete(rowId);
        }
        return next;
      }),
    [],
  );

  const visible = useMemo(() => filterRows(rows, filter), [rows, filter]);
  const counts = useMemo(() => countByFilter(rows), [rows]);
  const summary = useMemo(() => summarizeRows(rows), [rows]);
  const visibleIds = useMemo(() => visible.map((row) => row.id), [visible]);
  const focusedIndex = visibleIds.indexOf(focusedId ?? '');

  const targetIds = useCallback(
    (): string[] =>
      selected.size > 0
        ? visibleIds.filter((id) => selected.has(id))
        : focusedId
          ? [focusedId]
          : [],
    [selected, visibleIds, focusedId],
  );

  const click = useCallback(
    (id: string, modifiers: { shift?: boolean; toggle?: boolean } = {}) => {
      setFocusedId(id);
      if (modifiers.shift && anchorId) {
        setSelected(new Set(rangeBetween(visibleIds, anchorId, id)));
        return;
      }
      setAnchorId(id);
      if (modifiers.toggle) {
        setSelected((current) => {
          const next = new Set(current);
          if (next.has(id)) {
            next.delete(id);
          } else {
            next.add(id);
          }
          return next;
        });
      } else {
        setSelected(new Set());
      }
    },
    [anchorId, visibleIds],
  );

  const move = useCallback(
    (delta: number, extend = false) => {
      if (visibleIds.length === 0) {
        return;
      }
      const start = focusedIndex < 0 ? (delta > 0 ? -1 : visibleIds.length) : focusedIndex;
      const index = Math.max(0, Math.min(visibleIds.length - 1, start + delta));
      const id = visibleIds[index] ?? null;
      if (!id) {
        return;
      }
      if (extend) {
        const anchor = anchorId ?? focusedId ?? id;
        setAnchorId(anchor);
        setSelected(new Set(rangeBetween(visibleIds, anchor, id)));
      } else {
        setAnchorId(id);
      }
      setFocusedId(id);
    },
    [visibleIds, focusedIndex, anchorId, focusedId],
  );

  const selectAll = useCallback(() => setSelected(new Set(visibleIds)), [visibleIds]);
  const clearSelection = useCallback(() => setSelected(new Set()), []);

  const changeFilter = useCallback((next: ReviewFilter) => {
    setFilter(next);
    setSelected(new Set());
  }, []);

  const setCategory = useCallback(
    async (ids: readonly string[], categoryId: string | null) => {
      await store.imports.updateRows(ids, { categoryId });
      const source = ids.length === 1 ? rows.find((row) => row.id === ids[0]) : undefined;
      const others = source && categoryId ? sameMerchantRows(rows, source, categoryId) : [];
      setHint(
        source && categoryId && others.length > 0
          ? {
              merchantKey: source.merchantKey,
              description: source.description,
              categoryId,
              rowIds: others.map((row) => row.id),
            }
          : null,
      );
    },
    [store, rows],
  );

  const applyHint = useCallback(async () => {
    if (hint) {
      await store.imports.updateRows(hint.rowIds, { categoryId: hint.categoryId });
      setHint(null);
    }
  }, [store, hint]);

  const batchAccountId = batchQuery.data?.accountId ?? null;
  const setAccount = useCallback(
    async (ids: readonly string[], accountId: string | null) => {
      await store.imports.updateRows(ids, {
        accountId: accountId === batchAccountId ? null : accountId,
      });
    },
    [store, batchAccountId],
  );

  const setDescription = useCallback(
    async (id: string, description: string) => {
      if (description.trim()) {
        await store.imports.updateRows([id], { description });
      }
    },
    [store],
  );

  const setSplits = useCallback(
    (id: string, parts: readonly SplitPart[]) => store.imports.setSplits(id, parts),
    [store],
  );

  const addTag = useCallback(
    async (ids: readonly string[], name: string) => {
      const tagId = await store.tags.create(name);
      if (tagId) {
        await store.imports.addTag(ids, tagId);
      }
    },
    [store],
  );

  const removeTag = useCallback(
    (id: string, tagId: string) => store.imports.removeTag([id], tagId),
    [store],
  );

  const toggleIncluded = useCallback(
    async (ids: readonly string[]) => {
      const targets = rows.filter((row) => ids.includes(row.id));
      const allIncluded = targets.every((row) => row.status === 'new');
      await store.imports.updateRows(ids, { status: allIncluded ? 'ignored' : 'new' });
    },
    [store, rows],
  );

  const setTransfer = useCallback(
    async (ids: readonly string[], accountId: string | null) => {
      await store.imports.updateRows(ids, { transferAccountId: accountId });
    },
    [store],
  );

  const setPlanned = useCallback(
    (id: string, accepted: boolean) => store.imports.setPlanned(id, accepted),
    [store],
  );

  const setExcluded = useCallback(
    async (ids: readonly string[], excluded: boolean) => {
      await store.imports.updateRows(ids, { excluded });
    },
    [store],
  );

  const commit = useCallback(async () => {
    const count = await store.imports.commit(batchId, {
      savings: t('account.savingsName'),
      creditCard: t('account.kind.credit_card'),
      otherOwn: t('account.otherOwnName'),
      checking: t('account.kind.checking'),
    });
    const toPair = transferMatches.filter((match) => transferChoices.get(match.rowId) === 'pair');
    if (toPair.length > 0) {
      const committed = new Map(
        (await store.imports.listRows(batchId)).map((row) => [row.id, row.transactionId]),
      );
      for (const match of toPair) {
        const created = committed.get(match.rowId);
        if (created) {
          const outgoing = match.row.amountCents < 0;
          await store.transfers.pair(
            outgoing ? created : match.transaction.id,
            outgoing ? match.transaction.id : created,
          );
        }
      }
    }
    return count;
  }, [store, batchId, transferMatches, transferChoices, t]);
  const discard = useCallback(() => store.imports.discard(batchId), [store, batchId]);
  const revert = useCallback(async () => {
    const committed = await store.imports.listRows(batchId);
    for (const row of committed) {
      if (row.transactionId) {
        await store.transfers.unpair(row.transactionId);
      }
    }
    await store.imports.revert(batchId);
  }, [store, batchId]);
  const batchData = batchQuery.data;
  const parserLabel = batchData
    ? (parserById(batchData.parserId)?.label ?? batchData.parserId)
    : null;

  return {
    batch: batchQuery.data ?? null,
    parserLabel,
    transfers: transferMatches
      .filter((match) => transferChoices.get(match.rowId) !== 'dismiss')
      .map((match) => ({ ...match, paired: transferChoices.get(match.rowId) === 'pair' })),
    chooseTransfer,
    loading: batchQuery.loading || rowsQuery.loading,
    error: batchQuery.error ?? rowsQuery.error,
    rows,
    visible,
    counts,
    summary,
    filter,
    setFilter: changeFilter,
    selected,
    focusedId,
    focusedIndex,
    focused: visible[focusedIndex] ?? null,
    click,
    move,
    selectAll,
    clearSelection,
    targetIds,
    hint,
    dismissHint: () => setHint(null),
    applyHint,
    setCategory,
    setAccount,
    setDescription,
    setSplits,
    addTag,
    removeTag,
    toggleIncluded,
    setTransfer,
    setPlanned,
    setExcluded,
    commit,
    discard,
    revert,
  };
}

export type ImportReview = ReturnType<typeof useImportReview>;
export type { ImportRow };
