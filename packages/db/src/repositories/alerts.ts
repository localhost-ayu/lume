import {
  addDays,
  isBillPayment,
  spendingAlerts,
  type IsoDate,
  type SpendingAlert,
} from '@lume/core';
import type { RepositoryDeps } from '../store';
import { settingsRepository } from './settings';

const dismissedKey = 'alerts.dismissed';
const historyDays = 430;

export function alertsRepository(deps: RepositoryDeps) {
  const { driver } = deps;
  const settings = settingsRepository(deps);

  async function dismissedIds(): Promise<string[]> {
    return (await settings.get<string[]>(dismissedKey)) ?? [];
  }

  return {
    async list(today: IsoDate): Promise<SpendingAlert[]> {
      const [rows, recurrences, dismissed] = await Promise.all([
        driver.select<{
          id: string;
          account_id: string;
          merchant_key: string;
          description: string;
          raw_description: string | null;
          occurred_on: string;
          amount_cents: number;
          recurrence_id: string | null;
        }>(
          `SELECT id, account_id, merchant_key, description, raw_description, occurred_on,
                  amount_cents, recurrence_id
           FROM transactions
           WHERE deleted_at IS NULL AND excluded = 0 AND transfer_pair_id IS NULL
             AND merchant_key IS NOT NULL AND merchant_key <> '' AND occurred_on >= ?`,
          [addDays(today, -historyDays)],
        ),
        driver.select<{ id: string; account_id: string; merchant_key: string }>(
          `SELECT id, account_id, merchant_key FROM recurrences
           WHERE deleted_at IS NULL AND status = 'active'`,
        ),
        dismissedIds(),
      ]);
      const ignored = new Set(dismissed);
      return spendingAlerts(
        rows
          .map((row) => ({
            id: row.id,
            accountId: row.account_id,
            merchantKey: row.merchant_key,
            description: row.description,
            rawDescription: row.raw_description ?? row.description,
            occurredOn: row.occurred_on,
            amountCents: row.amount_cents,
            recurrenceId: row.recurrence_id,
          }))
          .filter((sample) => !isBillPayment(sample.rawDescription)),
        recurrences.map((row) => ({
          id: row.id,
          accountId: row.account_id,
          merchantKey: row.merchant_key,
        })),
        today,
      ).filter((alert) => !ignored.has(alert.id));
    },

    async dismiss(id: string): Promise<void> {
      await settings.set(dismissedKey, [...(await dismissedIds()), id]);
    },

    async undismiss(id: string): Promise<void> {
      await settings.set(
        dismissedKey,
        (await dismissedIds()).filter((item) => item !== id),
      );
    },
  };
}
