import {
  merchantKey,
  parseQuickAdd,
  suggestForRow,
  toIsoDate,
  type QuickAddToken,
  type RowSuggestion,
} from '@lume/core';
import type { Account } from '@lume/db';
import { useMemo, useState } from 'react';
import { useAccounts, useCategoryLookup, useHeuristics, useRules, type CategoryView } from './data';
import { useLiveQuery, useStore } from './store';

export type QuickAddPreview =
  | { state: 'empty' }
  | { state: 'invalid' }
  | {
      state: 'ready';
      amountCents: number;
      kind: 'expense' | 'income';
      description: string;
      occurredOn: string;
      dateWritten: boolean;
      category: CategoryView | null;
      reason: RowSuggestion | 'yours' | null;
      tags: string[];
    };

export type AddedTransaction = {
  id: string;
  description: string;
  amountCents: number;
  occurredOn: string;
  category: CategoryView | null;
  accountName: string;
};

export type LearnPrompt = {
  description: string;
  category: CategoryView;
  replaced: CategoryView | null;
};

const addedLimit = 5;

export function useQuickAdd(today: string = toIsoDate(new Date())) {
  const store = useStore();
  const { categories, byId } = useCategoryLookup();
  const { data: accounts = [] } = useAccounts();
  const { data: heuristics = [] } = useHeuristics();
  const { data: rules = [] } = useRules();
  const { data: memory = [] } = useLiveQuery('rules:memory', (s) => s.rules.memory());
  const [text, setText] = useState('');
  const [lastText, setLastText] = useState('');
  const [categoryOverride, setCategoryOverride] = useState<string | null | undefined>();
  const [accountOverride, setAccountOverride] = useState<string | null>(null);
  const [learnAnswered, setLearnAnswered] = useState(false);
  const [added, setAdded] = useState<AddedTransaction[]>([]);

  const parsed = useMemo(() => parseQuickAdd(text, today, accounts), [text, today, accounts]);

  const suggestion = useMemo(() => {
    if (!parsed.ok || !parsed.description) {
      return null;
    }
    const kinds = new Map(categories.map((category) => [category.id, category.kind]));
    const keys = new Map(
      categories.flatMap((category) => (category.key ? [[category.key, category.id]] : [])),
    );
    return suggestForRow(
      {
        description: parsed.description,
        merchantKey: merchantKey(parsed.description),
        amountCents: parsed.amountCents,
      },
      {
        rules,
        memory,
        heuristics,
        categoryKind: (id) => kinds.get(id),
        categoryIdByKey: (key) => keys.get(key),
      },
    );
  }, [parsed, categories, rules, memory, heuristics]);

  const suggested = suggestion ? (byId.get(suggestion.categoryId) ?? null) : null;

  const preview = useMemo<QuickAddPreview>(() => {
    if (!parsed.ok) {
      return { state: parsed.reason === 'empty' ? 'empty' : 'invalid' };
    }
    const overridden = categoryOverride !== undefined;
    const category = overridden
      ? categoryOverride
        ? (byId.get(categoryOverride) ?? null)
        : null
      : suggested;
    return {
      state: 'ready',
      amountCents: parsed.amountCents,
      kind: parsed.kind,
      description: parsed.description,
      occurredOn: parsed.occurredOn,
      dateWritten: parsed.dateWritten,
      category,
      reason: overridden ? (category ? 'yours' : null) : suggestion,
      tags: parsed.tags,
    };
  }, [parsed, categoryOverride, byId, suggested, suggestion]);

  const writtenAccount = parsed.ok ? parsed.accountId : null;
  const accountId = accountOverride ?? writtenAccount;
  const account: Account | null =
    accounts.find((candidate) => candidate.id === accountId) ?? accounts[0] ?? null;
  const accountSource: 'chosen' | 'written' | 'default' = accountOverride
    ? 'chosen'
    : writtenAccount
      ? 'written'
      : 'default';

  const kindCategories = useMemo(
    () =>
      preview.state === 'ready'
        ? categories.filter((category) => category.kind === preview.kind)
        : [],
    [categories, preview],
  );

  const learn: LearnPrompt | null =
    preview.state === 'ready' &&
    categoryOverride &&
    preview.category &&
    preview.description &&
    !learnAnswered &&
    suggested?.id !== preview.category.id
      ? { description: preview.description, category: preview.category, replaced: suggested }
      : null;

  function reset(next = '') {
    setText(next);
    setCategoryOverride(undefined);
    setAccountOverride(null);
    setLearnAnswered(false);
  }

  async function remember() {
    if (!learn) {
      return;
    }
    await store.rules.create({
      categoryId: learn.category.id,
      matchField: 'merchant_key',
      matchType: 'equals',
      pattern: merchantKey(learn.description),
      origin: 'user',
    });
    setLearnAnswered(true);
  }

  async function submit(): Promise<AddedTransaction | null> {
    if (preview.state !== 'ready' || !account) {
      return null;
    }
    const id = await store.transactions.create({
      accountId: account.id,
      categoryId: preview.category?.id ?? null,
      occurredOn: preview.occurredOn,
      amountCents: preview.amountCents,
      description: preview.description,
    });
    if (preview.tags.length > 0) {
      const tagIds = await Promise.all(preview.tags.map((name) => store.tags.create(name)));
      await store.tags.setForTransaction(
        id,
        tagIds.filter((tagId): tagId is string => tagId !== null),
      );
    }
    const item: AddedTransaction = {
      id,
      description: preview.description,
      amountCents: preview.amountCents,
      occurredOn: preview.occurredOn,
      category: preview.category,
      accountName: account.name,
    };
    setAdded((current) => [item, ...current].slice(0, addedLimit));
    setLastText(text);
    reset();
    return item;
  }

  async function undo(id: string) {
    await store.transactions.remove(id);
    setAdded((current) => current.filter((item) => item.id !== id));
  }

  return {
    text,
    tokens: parsed.tokens as QuickAddToken[],
    setText: reset,
    repeatLast: () => {
      if (!text && lastText) {
        reset(lastText);
        return true;
      }
      return false;
    },
    preview,
    categories: kindCategories,
    chooseCategory: (id: string | null) => {
      setCategoryOverride(id);
      setLearnAnswered(false);
    },
    accounts,
    account,
    accountSource,
    chooseAccount: setAccountOverride,
    learn,
    remember,
    skipLearn: () => setLearnAnswered(true),
    added,
    undo,
    submit,
  };
}
