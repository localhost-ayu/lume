import type { ImportRow } from '@lume/db';
import type { SplitPart } from '@lume/core';
import { useCallback, useMemo, useState } from 'react';
import {
  countByFilter,
  filterRows,
  rangeBetween,
  sameMerchantRows,
  summarizeRows,
  type ReviewFilter,
} from './importReview';
import { useLiveQuery, useStore } from './store';

export type MerchantHint = {
  merchantKey: string;
  description: string;
  categoryId: string;
  rowIds: string[];
};

export function useImportReview(batchId: string) {
  const store = useStore();
  const batchQuery = useLiveQuery(`import-batch:${batchId}`, (s) => s.imports.getBatch(batchId));
  const rowsQuery = useLiveQuery(`import-rows:${batchId}`, (s) => s.imports.listRows(batchId));
  const rows = useMemo(() => rowsQuery.data ?? [], [rowsQuery.data]);

  const [filter, setFilter] = useState<ReviewFilter>('all');
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [anchorId, setAnchorId] = useState<string | null>(null);
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const [hint, setHint] = useState<MerchantHint | null>(null);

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

  const commit = useCallback(() => store.imports.commit(batchId), [store, batchId]);
  const discard = useCallback(() => store.imports.discard(batchId), [store, batchId]);
  const revert = useCallback(() => store.imports.revert(batchId), [store, batchId]);

  return {
    batch: batchQuery.data ?? null,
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
    setDescription,
    setSplits,
    addTag,
    removeTag,
    toggleIncluded,
    commit,
    discard,
    revert,
  };
}

export type ImportReview = ReturnType<typeof useImportReview>;
export type { ImportRow };
