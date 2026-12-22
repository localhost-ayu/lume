import {
  addDays,
  addSplitPart,
  applySplitTemplate,
  evenSplit,
  financialMonth,
  mergeSplitPart,
  merchantKey,
  moveSplitBoundary,
  summarizeMonth,
  splitTemplate,
  toIsoDate,
  transferReasons,
  type Cents,
  type SplitTemplate,
  type TransferReason,
} from '@lume/core';
import type { Transaction, TransferSuggestion } from '@lume/db';
import { useCallback, useMemo, useState } from 'react';
import { useTransactions, useMonthStart } from './data';
import { useSettings } from './settings';
import { useLiveQuery, useStore } from './store';

type Undo = () => Promise<void>;

export type TransferPairView = TransferSuggestion & { reasons: TransferReason[] };

export function useTransferPairs(today: string = toIsoDate(new Date())) {
  const store = useStore();
  const { t } = useSettings();
  const monthStart = useMonthStart();
  const suggestions = useLiveQuery(`transfers:suggestions:${today}`, (s) =>
    s.transfers.suggestions(today),
  );
  const month = useMemo(() => financialMonth(today, monthStart), [monthStart, today]);
  const monthTransactions = useTransactions(month);
  const flows = useLiveQuery(`transfers:flows:${month.start}:${month.end}`, (s) =>
    s.transfers.flows(month),
  );

  const pairs: TransferPairView[] = useMemo(
    () =>
      (suggestions.data ?? []).map((pair) => ({
        ...pair,
        reasons: transferReasons(pair, [pair.outgoing.description, pair.incoming.description]),
      })),
    [suggestions.data],
  );

  const totals = useMemo(() => {
    const list = monthTransactions.data ?? [];
    const summary = summarizeMonth(list, month);
    const movedCents = list
      .filter((transaction) => transaction.isTransfer && transaction.amountCents < 0)
      .reduce((sum, transaction) => sum - transaction.amountCents, 0);
    return { spentCents: summary.expenseCents, movedCents };
  }, [month, monthTransactions.data]);

  const join = useCallback(
    async (pair: TransferPairView): Promise<Undo> => {
      const result = await store.transfers.pair(pair.outgoingId, pair.incomingId, {
        feeCents: pair.feeCents,
        replacesId: pair.replacesId,
        feeDescription: t('transfers.feeDescription'),
      });
      return async () => {
        await store.transfers.undoPair(result);
        await store.transactions.setCategories([
          { id: pair.outgoingId, categoryId: pair.outgoing.categoryId },
          { id: pair.incomingId, categoryId: pair.incoming.categoryId },
        ]);
      };
    },
    [store, t],
  );

  const reject = useCallback(
    async (pair: TransferPairView): Promise<Undo> => {
      await store.transfers.dismiss(pair);
      return () => store.transfers.undismiss(pair);
    },
    [store],
  );

  return {
    pairs,
    flows: flows.data ?? [],
    month,
    spentCents: Math.abs(totals.spentCents),
    movedCents: totals.movedCents,
    loading: suggestions.loading,
    error: suggestions.error ?? monthTransactions.error,
    join,
    reject,
  };
}

const templatesKey = 'splits.templates';
const candidateDays = 60;
const candidateLimit = 15;
export const maxSplitParts = 5;

type Templates = Record<string, SplitTemplate>;

function keyOf(transaction: Transaction): string {
  return transaction.merchantKey ?? merchantKey(transaction.description);
}

export function useSplitCandidates(today: string = toIsoDate(new Date())) {
  const transactions = useTransactions({
    start: addDays(today, -candidateDays),
    end: addDays(today, 1),
  });
  const templates = useLiveQuery(`settings:${templatesKey}`, (s) =>
    s.settings.get<Templates>(templatesKey),
  );
  return useMemo(() => {
    const saved = templates.data ?? {};
    const expenses = (transactions.data ?? []).filter(
      (transaction) => transaction.amountCents < 0 && !transaction.isTransfer,
    );
    const unsplit = expenses.filter((transaction) => transaction.splits.length === 0);
    const remembered = unsplit.find((transaction) => saved[keyOf(transaction)]);
    const largest = [...unsplit].sort((a, b) => a.amountCents - b.amountCents)[0];
    const candidates = [...expenses]
      .sort((a, b) => a.amountCents - b.amountCents)
      .slice(0, candidateLimit);
    return {
      candidates,
      expenses,
      suggested: remembered ?? largest ?? null,
      templates: saved,
      loading: transactions.loading || templates.loading,
    };
  }, [templates.data, templates.loading, transactions.data, transactions.loading]);
}

export type SplitPiece = { categoryId: string; cents: Cents };

export function useSplitPlanner(
  transaction: Transaction,
  templates: Templates,
  expenseCategoryIds: readonly string[],
) {
  const store = useStore();
  const totalCents = Math.abs(transaction.amountCents);
  const template = templates[keyOf(transaction)] ?? null;

  const [pieces, setPieces] = useState<SplitPiece[]>(() => {
    if (transaction.splits.length > 0) {
      return transaction.splits.map((split) => ({
        categoryId: split.categoryId ?? '',
        cents: Math.abs(split.amountCents),
      }));
    }
    if (template) {
      const cents = applySplitTemplate(template, totalCents);
      return template.map((part, index) => ({
        categoryId: part.categoryId,
        cents: cents[index] ?? 0,
      }));
    }
    const first = transaction.categoryId ?? expenseCategoryIds[0] ?? '';
    const second = expenseCategoryIds.find((id) => id !== first) ?? first;
    const [a = 0, b = 0] = evenSplit(totalCents, 2);
    return [
      { categoryId: first, cents: a },
      { categoryId: second, cents: b },
    ];
  });
  const [saved, setSaved] = useState(false);

  const update = useCallback((next: SplitPiece[]) => {
    setPieces(next);
    setSaved(false);
  }, []);

  const withCents = (cents: Cents[]) =>
    cents.map((value, index) => ({
      categoryId: pieces[index]?.categoryId ?? pieces.at(-1)?.categoryId ?? '',
      cents: value,
    }));

  const cents = pieces.map((piece) => piece.cents);

  const move = (index: number, position: Cents) =>
    update(withCents(moveSplitBoundary(cents, index, position)));

  const add = () => {
    if (pieces.length >= maxSplitParts) {
      return;
    }
    const result = addSplitPart(cents);
    const used = new Set(pieces.map((piece) => piece.categoryId));
    const fresh = expenseCategoryIds.find((id) => !used.has(id)) ?? pieces[0]?.categoryId ?? '';
    const next = result.parts.map((value, index) => {
      if (index === result.index) {
        return { categoryId: fresh, cents: value };
      }
      const source = index < result.index ? index : index - 1;
      return { categoryId: pieces[source]?.categoryId ?? fresh, cents: value };
    });
    update(next);
  };

  const merge = (index: number) => {
    const merged = mergeSplitPart(cents, index);
    const kept = pieces.filter((_, position) => position !== index);
    update(kept.map((piece, position) => ({ ...piece, cents: merged[position] ?? piece.cents })));
  };

  const equalize = () => update(withCents(evenSplit(totalCents, pieces.length)));

  const setCategory = (index: number, categoryId: string) =>
    update(
      pieces.map((piece, position) => (position === index ? { ...piece, categoryId } : piece)),
    );

  const save = async (remember: boolean): Promise<Undo> => {
    const previousSplits = transaction.splits.map((split) => ({
      categoryId: split.categoryId,
      amountCents: split.amountCents,
    }));
    const key = keyOf(transaction);
    const previousTemplate = templates[key];
    await store.transactions.setSplits(
      transaction.id,
      pieces.map((piece) => ({ categoryId: piece.categoryId, amountCents: -piece.cents })),
    );
    if (remember && key) {
      await store.settings.set(templatesKey, { ...templates, [key]: splitTemplate(pieces) });
    }
    setSaved(true);
    return async () => {
      await store.transactions.setSplits(transaction.id, previousSplits);
      if (remember && key) {
        const rest = Object.fromEntries(Object.entries(templates).filter(([item]) => item !== key));
        await store.settings.set(
          templatesKey,
          previousTemplate ? { ...rest, [key]: previousTemplate } : rest,
        );
      }
      setSaved(false);
    };
  };

  return {
    pieces,
    totalCents,
    fromTemplate: template !== null && transaction.splits.length === 0,
    saved,
    edit: () => setSaved(false),
    move,
    add,
    merge,
    equalize,
    setCategory,
    save,
  };
}
