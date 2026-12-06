import { addDays, toIsoDate } from '@lume/core';
import type { Account, BalanceReminder } from '@lume/db';
import { useCallback } from 'react';
import { useLiveQuery, useStore } from './store';

const skippedKey = 'balances.skipped';
const snoozedKey = 'balances.snoozed';
export const balanceSnoozeDays = 7;

export type BalanceReminderView = BalanceReminder & { account: Account };

export type BalanceEntry = { accountId: string; cents: number };

type Reminders = {
  prompt: BalanceReminderView[];
  unchecked: BalanceReminderView[];
  stale: BalanceReminderView[];
};

const none: Reminders = { prompt: [], unchecked: [], stale: [] };

export function useBalanceReminders(today: string = toIsoDate(new Date())) {
  const store = useStore();
  const query = useLiveQuery(`balances:reminders:${today}`, async (s): Promise<Reminders> => {
    const [reminders, accounts, skipped = [], snoozed = {}] = await Promise.all([
      s.balanceChecks.reminders(today),
      s.accounts.list(),
      s.settings.get<string[]>(skippedKey),
      s.settings.get<Record<string, string>>(snoozedKey),
    ]);
    const byId = new Map(accounts.map((account) => [account.id, account]));
    const views = reminders.flatMap((reminder) => {
      const account = byId.get(reminder.accountId);
      return account ? [{ ...reminder, account }] : [];
    });
    const awake = views.filter((view) => !((snoozed[view.accountId] ?? '') > today));
    const waiting = (view: BalanceReminderView) =>
      !skipped.includes(view.accountId) && view.transactionsSince > 0;
    return {
      prompt: views.filter((view) => !view.latest && waiting(view)),
      unchecked: awake.filter((view) => !view.latest && !waiting(view)),
      stale: awake.filter((view) => view.latest),
    };
  });

  const skip = useCallback(
    async (accountIds: readonly string[]) => {
      const skipped = (await store.settings.get<string[]>(skippedKey)) ?? [];
      await store.settings.set(skippedKey, [...new Set([...skipped, ...accountIds])]);
    },
    [store],
  );

  const snooze = useCallback(
    async (accountIds: readonly string[]) => {
      const snoozed = (await store.settings.get<Record<string, string>>(snoozedKey)) ?? {};
      const until = addDays(today, balanceSnoozeDays);
      await store.settings.set(snoozedKey, {
        ...snoozed,
        ...Object.fromEntries(accountIds.map((id) => [id, until])),
      });
    },
    [store, today],
  );

  const save = useCallback(
    async (entries: readonly BalanceEntry[], source: 'user' | 'confirmed' = 'user') => {
      const ids: string[] = [];
      for (const entry of entries) {
        const recorded = await store.balanceChecks.record({
          accountId: entry.accountId,
          checkedOn: today,
          amountCents: entry.cents,
          source,
        });
        ids.push(recorded.id);
      }
      return async () => {
        for (const id of ids) {
          await store.balanceChecks.remove(id);
        }
      };
    },
    [store, today],
  );

  return { ...(query.data ?? none), loading: query.loading, skip, snooze, save };
}
