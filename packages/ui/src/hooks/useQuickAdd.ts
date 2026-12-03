import { parseQuickAdd, suggestCategory, toIsoDate } from '@lume/core';
import { useMemo, useState } from 'react';
import { useAccounts, useCategoryLookup, useHeuristics, type CategoryView } from './data';
import { useStore } from './store';

export type QuickAddPreview =
  | { state: 'empty' }
  | { state: 'invalid' }
  | {
      state: 'ready';
      amountCents: number;
      kind: 'expense' | 'income';
      description: string;
      occurredOn: string;
      category: CategoryView | null;
      suggestedBy: string | null;
    };

export function useQuickAdd(today: string = toIsoDate(new Date())) {
  const store = useStore();
  const { categories } = useCategoryLookup();
  const { data: accounts = [] } = useAccounts();
  const { data: heuristics } = useHeuristics();
  const [text, setText] = useState('');
  const [categoryOverride, setCategoryOverride] = useState<string | null | undefined>();
  const [accountId, setAccountId] = useState<string | null>(null);

  const preview = useMemo<QuickAddPreview>(() => {
    const parsed = parseQuickAdd(text, today);
    if (!parsed.ok) {
      return { state: parsed.reason === 'empty' ? 'empty' : 'invalid' };
    }
    const suggestion = suggestCategory(parsed.description, parsed.kind, heuristics);
    const suggested = suggestion
      ? (categories.find((category) => category.key === suggestion.categoryKey) ?? null)
      : null;
    const chosen =
      categoryOverride === undefined
        ? suggested
        : (categories.find((category) => category.id === categoryOverride) ?? null);
    return {
      state: 'ready',
      amountCents: parsed.amountCents,
      kind: parsed.kind,
      description: parsed.description,
      occurredOn: parsed.occurredOn,
      category: chosen,
      suggestedBy:
        categoryOverride === undefined && suggested ? (suggestion?.keyword ?? null) : null,
    };
  }, [text, today, categories, categoryOverride, heuristics]);

  const account = accounts.find((candidate) => candidate.id === accountId) ?? accounts[0] ?? null;
  const kindCategories = useMemo(
    () =>
      preview.state === 'ready'
        ? categories.filter((category) => category.kind === preview.kind)
        : [],
    [categories, preview],
  );

  async function submit(): Promise<string | null> {
    if (preview.state !== 'ready' || !account) {
      return null;
    }
    await store.transactions.create({
      accountId: account.id,
      categoryId: preview.category?.id ?? null,
      occurredOn: preview.occurredOn,
      amountCents: preview.amountCents,
      description: preview.description,
    });
    setText('');
    setCategoryOverride(undefined);
    return preview.description;
  }

  return {
    text,
    setText: (value: string) => {
      setText(value);
      setCategoryOverride(undefined);
    },
    preview,
    categories: kindCategories,
    chooseCategory: setCategoryOverride,
    accounts,
    account,
    chooseAccount: setAccountId,
    submit,
  };
}
