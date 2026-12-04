import { accountsTotal, financialMonth, toIsoDate, type DateRange } from '@lume/core';
import type { Account, AccountActivity, AccountKind, AccountPatch } from '@lume/db';
import { useCallback, useMemo } from 'react';
import { categoryColor } from '../theme/theme';
import { useAccountBalances, useAccounts, useActivePreset } from './data';
import { useSettings } from './settings';
import { useLiveQuery, useStore } from './store';
import { useCardStatements, type CardSummary } from './useCardStatements';

export const accountPaletteSize = 6;

export type AccountView = {
  account: Account;
  valueCents: number;
  balanceCents: number;
  colorIndex: number;
  color: string;
  activity: AccountActivity;
  statement: CardSummary | null;
};

const noActivity: AccountActivity = { lastImportFile: null, lastImportAt: null, monthCount: 0 };

export function useAccountsOverview(today: string = toIsoDate(new Date())) {
  const store = useStore();
  const { settings } = useSettings();
  const preset = useActivePreset();
  const range: DateRange = useMemo(
    () => financialMonth(today, settings.monthStartDay),
    [today, settings.monthStartDay],
  );
  const accounts = useAccounts(true);
  const { data: balances } = useAccountBalances(today);
  const statements = useCardStatements(today);
  const activity = useLiveQuery(`accounts:activity:${range.start}`, (s) =>
    s.accounts.activity(range),
  );

  const views: AccountView[] = useMemo(
    () =>
      (accounts.data ?? []).map((account, index) => {
        const stored = Number(account.color);
        const colorIndex =
          account.color !== null && Number.isInteger(stored) ? stored : index % accountPaletteSize;
        const balanceCents = balances?.get(account.id) ?? 0;
        const statement = statements.get(account.id) ?? null;
        return {
          account,
          balanceCents,
          valueCents: statement ? -statement.totalCents : balanceCents,
          colorIndex,
          color: categoryColor(preset, colorIndex),
          activity: activity.data?.get(account.id) ?? noActivity,
          statement,
        };
      }),
    [accounts.data, activity.data, balances, preset, statements],
  );

  const active = views.filter((view) => !view.account.archivedAt);
  const archived = views.filter((view) => view.account.archivedAt);
  const palette = useMemo(
    () => Array.from({ length: accountPaletteSize }, (_, index) => categoryColor(preset, index)),
    [preset],
  );

  const update = useCallback(
    (id: string, patch: AccountPatch) => store.accounts.update(id, patch),
    [store],
  );
  const create = useCallback(
    (name: string, kind: AccountKind = 'checking') => store.accounts.create({ name, kind }),
    [store],
  );
  const setArchived = useCallback(
    (id: string, archivedState: boolean) => store.accounts.setArchived(id, archivedState),
    [store],
  );

  return {
    range,
    active,
    archived,
    palette,
    totalCents: accountsTotal(
      active.map((view) => ({
        valueCents: view.valueCents,
        includeInTotal: view.account.includeInTotal,
      })),
    ),
    loading: accounts.loading || activity.loading,
    error: accounts.error ?? activity.error,
    update,
    create,
    setArchived,
  };
}
