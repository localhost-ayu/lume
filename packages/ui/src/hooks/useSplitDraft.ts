import {
  evenSplit,
  parseMoney,
  splitProblem,
  splitRemainder,
  type Cents,
  type SplitPart,
  type SplitProblem,
} from '@lume/core';
import type { TransactionSplit } from '@lume/db';
import { useCallback, useState } from 'react';

export type SplitRow = { key: number; categoryId: string; amount: string };

export type SplitDraft = {
  rows: SplitRow[];
  remainingCents: Cents;
  problem: SplitProblem | 'invalid-amount' | null;
  parts: SplitPart[];
};

let nextKey = 0;

function row(categoryId: string, amount: string): SplitRow {
  return { key: ++nextKey, categoryId, amount };
}

export function readSplitDraft(rows: readonly SplitRow[], totalCents: Cents): SplitDraft {
  const sign = totalCents < 0 ? -1 : 1;
  const amounts = rows.map((current) => parseMoney(current.amount));
  const parts = rows.map((current, index) => ({
    categoryId: current.categoryId || null,
    amountCents: sign * (amounts[index] ?? 0),
  }));
  const invalid = rows.some(
    (current, index) => current.amount.trim() !== '' && amounts[index] === null,
  );
  return {
    rows: [...rows],
    parts,
    remainingCents: splitRemainder(totalCents, parts),
    problem: invalid ? 'invalid-amount' : splitProblem(totalCents, parts),
  };
}

export function useSplitDraft(
  initial: readonly TransactionSplit[],
  formatCents: (cents: Cents) => string,
) {
  const [rows, setRows] = useState<SplitRow[]>(() =>
    initial.map((split) => row(split.categoryId ?? '', formatCents(split.amountCents))),
  );
  const enabled = rows.length > 0;

  const start = useCallback(
    (totalCents: Cents, categoryId: string) => {
      const [first, second] = evenSplit(Math.abs(totalCents), 2);
      setRows([row(categoryId, formatCents(first ?? 0)), row('', formatCents(second ?? 0))]);
    },
    [formatCents],
  );

  const stop = useCallback(() => setRows([]), []);

  const add = useCallback(
    (remainingCents: Cents) =>
      setRows((current) => [
        ...current,
        row('', remainingCents === 0 ? '' : formatCents(Math.abs(remainingCents))),
      ]),
    [formatCents],
  );

  const remove = useCallback(
    (key: number) => setRows((current) => current.filter((item) => item.key !== key)),
    [],
  );

  const update = useCallback(
    (key: number, patch: Partial<Omit<SplitRow, 'key'>>) =>
      setRows((current) =>
        current.map((item) => (item.key === key ? { ...item, ...patch } : item)),
      ),
    [],
  );

  return { rows, enabled, start, stop, add, remove, update };
}
