import {
  amountBins,
  binCounts,
  binWords,
  countsInTotals,
  filterSearch,
  nameWord,
  normalizeText,
  parseSearch,
  questionSearch,
  searchWords,
  strongestFilter,
  suggestQuery,
  toIsoDate,
  toggleWords,
  withoutType,
  withoutWord,
  type SearchItem,
  type SearchToken,
  type SearchTokenType,
} from '@lume/core';
import type { Transaction } from '@lume/db';
import { useCallback, useMemo, useState } from 'react';
import {
  useAccounts,
  useCategoryLookup,
  useTags,
  useTagsByTransaction,
  useTransactions,
} from './data';
import { useSettings } from './settings';
import { useLiveQuery, useStore } from './store';
import type { Undo } from './useRecurrenceMonth';

export type SavedSearch = { name: string; query: string };
export type SearchSort = 'recent' | 'largest';

export type SearchRow = SearchItem & {
  transaction: Transaction;
  color: string | null;
  accountName: string;
};

export type SearchFacet = {
  word: string;
  label: string;
  color: string | null;
  count: number;
  active: boolean;
};

const savedSearchesKey = 'search.views';
const monthFacetLimit = 6;
const monthWords = {
  'pt-BR': ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'],
  en: ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'],
} as const;

export function useSavedSearches() {
  const store = useStore();
  const { data } = useLiveQuery(`settings:${savedSearchesKey}`, (s) =>
    s.settings.get<SavedSearch[]>(savedSearchesKey),
  );
  const saved = useMemo(() => data ?? [], [data]);

  const save = useCallback(
    async (view: SavedSearch): Promise<Undo> => {
      await store.settings.set(savedSearchesKey, [...saved, view]);
      return async () => {
        await store.settings.set(savedSearchesKey, saved);
      };
    },
    [saved, store],
  );

  const remove = useCallback(
    async (query: string): Promise<Undo> => {
      await store.settings.set(
        savedSearchesKey,
        saved.filter((view) => view.query !== query),
      );
      return async () => {
        await store.settings.set(savedSearchesKey, saved);
      };
    },
    [saved, store],
  );

  return { saved, save, remove };
}

function sameQuery(a: string, b: string) {
  return normalizeText(a) === normalizeText(b);
}

function useSearchRows() {
  const { data: transactions = [], loading } = useTransactions();
  const { categories, byId } = useCategoryLookup();
  const { data: accounts = [] } = useAccounts(true);
  const { data: tags = [] } = useTags();
  const { data: tagsByTransaction } = useTagsByTransaction();

  const rows: SearchRow[] = useMemo(() => {
    const tagNames = new Map(tags.map((tag) => [tag.id, tag.name]));
    const accountNames = new Map(accounts.map((account) => [account.id, account.name]));
    return transactions.map((transaction) => {
      const category = byId.get(transaction.categoryId ?? '');
      return {
        transaction,
        description: transaction.description,
        categoryId: transaction.categoryId,
        categoryName: category?.name ?? '',
        accountId: transaction.accountId,
        accountName: accountNames.get(transaction.accountId) ?? '',
        tagNames: (tagsByTransaction?.get(transaction.id) ?? []).map(
          (id) => tagNames.get(id) ?? '',
        ),
        amountCents: transaction.amountCents,
        occurredOn: transaction.occurredOn,
        color: category?.color ?? null,
      };
    });
  }, [accounts, byId, tags, tagsByTransaction, transactions]);

  const vocabulary = useMemo(
    () => ({ categories, accounts, today: toIsoDate(new Date()) }),
    [accounts, categories],
  );
  return { rows, vocabulary, loading };
}

export type Answer = { query: string; cents: number; count: number; direction: 'in' | 'out' };

export function useQuestions() {
  const { rows, vocabulary } = useSearchRows();
  const { byId } = useCategoryLookup();
  const parts = useMemo(
    () =>
      rows
        .filter((row) => countsInTotals(row.transaction))
        .flatMap((row) =>
          row.transaction.splits.length === 0
            ? [row]
            : row.transaction.splits.map((split) => ({
                ...row,
                categoryId: split.categoryId,
                categoryName: byId.get(split.categoryId ?? '')?.name ?? '',
                amountCents: split.amountCents,
              })),
        ),
    [byId, rows],
  );
  return useCallback(
    (question: string): Answer | null => {
      const query = questionSearch(question, vocabulary.today);
      if (!query) {
        return null;
      }
      const tokens = parseSearch(query, vocabulary);
      const found = filterSearch(parts, tokens);
      if (found.length === 0 && tokens.some((token) => token.type === 'text')) {
        return null;
      }
      const cents = found.reduce((sum, row) => sum + row.amountCents, 0);
      return {
        query,
        cents: Math.abs(cents),
        count: new Set(found.map((row) => row.transaction.id)).size,
        direction: tokens.some((token) => token.type === 'direction' && token.direction === 'in')
          ? 'in'
          : 'out',
      };
    },
    [parts, vocabulary],
  );
}

export function useSearch(initialQuery = '') {
  const { settings } = useSettings();
  const [query, setQuery] = useState(initialQuery);
  const [sort, setSort] = useState<SearchSort>('recent');
  const { rows, vocabulary, loading } = useSearchRows();
  const { categories, accounts } = vocabulary;
  const views = useSavedSearches();

  const tokens = useMemo(() => parseSearch(query, vocabulary), [query, vocabulary]);
  const found = useMemo(() => filterSearch(rows, tokens), [rows, tokens]);
  const results = useMemo(
    () =>
      sort === 'largest'
        ? [...found].sort((a, b) => Math.abs(b.amountCents) - Math.abs(a.amountCents))
        : found,
    [found, sort],
  );
  const totals = useMemo(
    () => ({
      outCents: found.reduce((sum, row) => sum + Math.min(row.amountCents, 0), 0),
      inCents: found.reduce((sum, row) => sum + Math.max(row.amountCents, 0), 0),
    }),
    [found],
  );
  const blocker = useMemo(
    () => (found.length === 0 && tokens.length > 0 ? strongestFilter(rows, tokens) : null),
    [found.length, rows, tokens],
  );

  const suggestion = useMemo(
    () => (found.length > 0 ? null : suggestQuery(query, rows, vocabulary)),
    [found, query, rows, vocabulary],
  );

  const bins = useMemo(() => {
    const counts = binCounts(filterSearch(rows, withoutType(tokens, 'amount')));
    const amountWords = tokens
      .filter((token) => token.type === 'amount')
      .map((token) => normalizeText(token.word));
    return amountBins.map((bin, index) => {
      const words = binWords(bin);
      return {
        bin,
        words,
        count: counts[index] ?? 0,
        active:
          amountWords.length === words.length &&
          words.every((word) => amountWords.includes(normalizeText(word))),
      };
    });
  }, [rows, tokens]);

  const facets = useMemo(() => {
    const pool = (type: SearchTokenType) => filterSearch(rows, withoutType(tokens, type));
    const active = (type: SearchTokenType, test: (token: SearchToken) => boolean) =>
      tokens.some((token) => token.type === type && test(token));

    const monthPool = pool('month');
    const names = monthWords[settings.locale === 'en' ? 'en' : 'pt-BR'];
    const yearWords = tokens.filter((token) => token.type === 'year').map((token) => token.word);
    const monthNumbers = [...new Set(rows.map((row) => Number(row.occurredOn.slice(5, 7))))].slice(
      0,
      monthFacetLimit,
    );
    const months: SearchFacet[] = monthNumbers.map((month) => ({
      word: names[month - 1] ?? '',
      label: names[month - 1] ?? '',
      color: null,
      count: filterSearch(
        monthPool,
        parseSearch([names[month - 1], ...yearWords].join(' '), vocabulary),
      ).length,
      active: active('month', (token) => token.type === 'month' && token.month === month),
    }));

    const categoryPool = pool('category');
    const categoryFacets: SearchFacet[] = categories
      .map((category) => ({
        word: nameWord(category.name),
        label: category.name,
        color: category.color,
        count: categoryPool.filter((row) => row.categoryId === category.id).length,
        active: active(
          'category',
          (token) => token.type === 'category' && token.categoryId === category.id,
        ),
      }))
      .filter((facet) => facet.count > 0 || facet.active);

    const accountPool = pool('account');
    const accountFacets: SearchFacet[] = accounts.map((account) => ({
      word: nameWord(account.name),
      label: account.name,
      color: null,
      count: accountPool.filter((row) => row.accountId === account.id).length,
      active: active(
        'account',
        (token) => token.type === 'account' && token.accountIds.includes(account.id),
      ),
    }));

    return { months, categories: categoryFacets, accounts: accountFacets };
  }, [accounts, categories, rows, settings.locale, tokens, vocabulary]);

  const currentView = views.saved.find((view) => sameQuery(view.query, query.trim())) ?? null;

  return {
    loading,
    query,
    setQuery,
    sort,
    setSort,
    tokens,
    words: searchWords(query),
    results,
    totals,
    blocker,
    suggestion,
    bins,
    facets,
    views: views.saved,
    currentView,
    saveView: (name: string) => views.save({ name, query: query.trim() }),
    removeView: views.remove,
    removeWord: (index: number) => setQuery(withoutWord(query, index)),
    toggle: (words: readonly string[]) => setQuery(toggleWords(query, words)),
    setAmountBin: (words: readonly string[]) => {
      const rest = searchWords(query).filter((_, index) => tokens[index]?.type !== 'amount');
      const sameBin = bins.some((bin) => bin.active && bin.words.join(' ') === words.join(' '));
      setQuery((sameBin ? rest : [...rest, ...words]).join(' '));
    },
  };
}
