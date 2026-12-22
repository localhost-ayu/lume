import {
  financialMonth,
  monthStartOf,
  type IsoDate,
  type MonthStartFn,
  shiftFinancialMonth,
  summarizeMonth,
  toIsoDate,
  type DateRange,
} from '@lume/core';
import type { Account, Category, Transaction } from '@lume/db';
import { useMemo, useState } from 'react';
import { findPreset } from '../theme/presets';
import { activeScheme, categoryColor, isMotionReduced } from '../theme/theme';
import { cdiInUse, useSettings } from './settings';
import { useLiveQuery } from './store';
import { useSystemDark, useSystemReducedMotion } from './useSystemDark';

export function useReducedMotion(): boolean {
  const { settings } = useSettings();
  return isMotionReduced(settings.theme.motion, useSystemReducedMotion());
}

export function useAccounts(includeArchived = false) {
  return useLiveQuery(`accounts:${includeArchived}`, (store) =>
    store.accounts.list({ includeArchived }),
  );
}

export function useCategories() {
  return useLiveQuery('categories', (store) => store.categories.list());
}

export function useTransactions(range?: DateRange) {
  const key = range ? `transactions:${range.start}:${range.end}` : 'transactions:all';
  return useLiveQuery(key, (store) => store.transactions.list(range));
}

export type CategoryView = Category & { color: string };

export function useActivePreset() {
  const { settings } = useSettings();
  const systemDark = useSystemDark();
  const scheme = activeScheme(settings.theme.mode, systemDark);
  return findPreset(
    scheme === 'dark' ? settings.theme.darkPresetId : settings.theme.lightPresetId,
    settings.theme.customThemes,
  );
}

export function categoryColorIndex(category: Category, position: number): number {
  const stored = Number(category.color);
  return category.color !== null && Number.isInteger(stored) ? stored : position;
}

export function useCategoryLookup() {
  const { data: categories = [] } = useCategories();
  const preset = useActivePreset();
  return useMemo(() => {
    const views = categories.map((category, index) => ({
      ...category,
      color: categoryColor(preset, categoryColorIndex(category, index)),
    }));
    return {
      categories: views,
      byId: new Map<string, CategoryView>(views.map((view) => [view.id, view])),
    };
  }, [categories, preset]);
}

export function useAccountLookup() {
  const { data: accounts = [] } = useAccounts(true);
  return useMemo(
    () => new Map<string, Account>(accounts.map((account) => [account.id, account])),
    [accounts],
  );
}

export function accountLabel(account: Pick<Account, 'name' | 'institution'>): string {
  return account.institution ? `${account.institution} · ${account.name}` : account.name;
}

const noPaydays: IsoDate[] = [];

export function useMonthStart(): MonthStartFn {
  const { settings } = useSettings();
  const { data: paydays = noPaydays } = useLiveQuery('paydays', (store) =>
    store.transactions.paydays(),
  );
  return useMemo(() => monthStartOf(settings.monthStart, paydays), [settings.monthStart, paydays]);
}

export function useMonthNavigation(today: string = toIsoDate(new Date())) {
  const startDay = useMonthStart();
  const current = useMemo(() => financialMonth(today, startDay), [today, startDay]);
  const [offset, setOffset] = useState(0);
  const range = useMemo(
    () => (offset === 0 ? current : shiftFinancialMonth(current, offset, startDay)),
    [current, offset, startDay],
  );
  return {
    range,
    isCurrent: offset === 0,
    previous: () => setOffset((value) => value - 1),
    next: () => setOffset((value) => value + 1),
    reset: () => setOffset(0),
  };
}

export function useMonthSummary(range: DateRange) {
  const query = useTransactions(range);
  const transactions: Transaction[] = useMemo(() => query.data ?? [], [query.data]);
  const summary = useMemo(() => summarizeMonth(transactions, range), [transactions, range]);
  return { summary, transactions, loading: query.loading, error: query.error };
}

export function useRecurrences() {
  return useLiveQuery('recurrences', (store) => store.recurrences.list());
}

export function useRules() {
  return useLiveQuery('rules', (store) => store.rules.list());
}

export function useCustomFieldValues() {
  return useLiveQuery('custom-field-values:transaction', (store) =>
    store.customFields.valuesByEntity('transaction'),
  );
}

export function useCustomFields() {
  return useLiveQuery('custom-fields:transaction', (store) =>
    store.customFields.list('transaction'),
  );
}

export function useTags() {
  return useLiveQuery('tags', (store) => store.tags.list());
}

export function useTagsByTransaction() {
  return useLiveQuery('tags:byTransaction', (store) => store.tags.byTransaction());
}

export function useAccountBalances(today: string = toIsoDate(new Date())) {
  return useLiveQuery(`balances:${today}`, (store) => store.accounts.balances(today));
}

export function useYieldEstimates(today: string = toIsoDate(new Date())) {
  const { settings } = useSettings();
  const cdi = cdiInUse(settings).annualPercent;
  return useLiveQuery(`yield:${today}:${cdi}`, (store) =>
    store.balanceChecks.yieldEstimates(today, cdi),
  );
}

export function useBalanceHistory(accountId: string) {
  const { settings } = useSettings();
  const cdi = cdiInUse(settings).annualPercent;
  return useLiveQuery(`checks:${accountId}:${cdi}`, (store) =>
    store.balanceChecks.history(accountId, cdi),
  );
}

export function useHeuristics() {
  return useLiveQuery('heuristics', (store) => store.rules.heuristics());
}

export function useHeuristicOverrides() {
  return useLiveQuery('heuristics:overrides', (store) => store.rules.heuristicOverrides());
}

export function useCustomSubscriptions() {
  return useLiveQuery('subscriptions:custom', (store) => store.recurrences.customSubscriptions());
}
