import { addDays, salaryDay, toIsoDate } from '@lume/core';
import { useLiveQuery } from './store';

const salaryLookbackDays = 120;

export type SettingsOverview = {
  accountNames: string[];
  categoryCount: number;
  ruleCount: number;
  recurrenceCount: number;
  lastBackupAt: string | null;
  salaryDay: number | null;
};

export function useSettingsOverview(today: string = toIsoDate(new Date())) {
  return useLiveQuery<SettingsOverview>(`settings:overview:${today}`, async (store) => {
    const range = { start: addDays(today, -salaryLookbackDays), end: addDays(today, 1) };
    const [accounts, categories, rules, recurrences, backups, transactions] = await Promise.all([
      store.accounts.list(),
      store.categories.list(),
      store.rules.list(),
      store.recurrences.list(),
      store.backups.list(),
      store.transactions.list(range),
    ]);
    const incomes = transactions.filter(
      (transaction) => !transaction.isTransfer && !transaction.excluded,
    );
    return {
      accountNames: accounts.map((account) => account.name),
      categoryCount: categories.length,
      ruleCount: rules.length,
      recurrenceCount: recurrences.filter((recurrence) => recurrence.status === 'active').length,
      lastBackupAt: backups.reduce<string | null>(
        (latest, entry) => (latest && latest > entry.createdAt ? latest : entry.createdAt),
        null,
      ),
      salaryDay: salaryDay(incomes),
    };
  });
}
