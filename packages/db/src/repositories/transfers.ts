import {
  addDays,
  findTransferPairs,
  transferPairKey,
  type IsoDate,
  type TransferPair,
} from '@lume/core';
import type { RepositoryDeps } from '../store';
import { updateRow } from '../sync';
import { settingsRepository } from './settings';

export type TransferSide = {
  id: string;
  accountId: string;
  occurredOn: IsoDate;
  description: string;
};

export type TransferSuggestion = TransferPair & {
  outgoing: TransferSide;
  incoming: TransferSide;
};

type SideRow = {
  id: string;
  account_id: string;
  occurred_on: string;
  amount_cents: number;
  description: string;
};

const dismissedKey = 'transfers.dismissedPairs';
const lookbackDays = 120;

function toSide(row: SideRow): TransferSide {
  return {
    id: row.id,
    accountId: row.account_id,
    occurredOn: row.occurred_on,
    description: row.description,
  };
}

export function transfersRepository(deps: RepositoryDeps) {
  const { driver, context, write } = deps;
  const settings = settingsRepository(deps);

  return {
    async suggestions(today: IsoDate): Promise<TransferSuggestion[]> {
      const [rows, dismissed] = await Promise.all([
        driver.select<SideRow>(
          `SELECT id, account_id, occurred_on, amount_cents, description FROM transactions
           WHERE deleted_at IS NULL AND transfer_pair_id IS NULL AND occurred_on >= ?`,
          [addDays(today, -lookbackDays)],
        ),
        settings.get<string[]>(dismissedKey),
      ]);
      const byId = new Map(rows.map((row) => [row.id, row]));
      return findTransferPairs(
        rows.map((row) => ({
          id: row.id,
          accountId: row.account_id,
          occurredOn: row.occurred_on,
          amountCents: row.amount_cents,
        })),
        new Set(dismissed ?? []),
      ).flatMap((pair) => {
        const outgoing = byId.get(pair.outgoingId);
        const incoming = byId.get(pair.incomingId);
        return outgoing && incoming
          ? [{ ...pair, outgoing: toSide(outgoing), incoming: toSide(incoming) }]
          : [];
      });
    },

    async pair(outgoingId: string, incomingId: string): Promise<string> {
      const pairId = context.newId();
      await write([
        ...updateRow(
          'transactions',
          outgoingId,
          { transfer_pair_id: pairId, category_id: null },
          context,
        ),
        ...updateRow(
          'transactions',
          incomingId,
          { transfer_pair_id: pairId, category_id: null },
          context,
        ),
      ]);
      return pairId;
    },

    async unpair(transactionId: string): Promise<void> {
      const rows = await driver.select<{ id: string }>(
        `SELECT id FROM transactions WHERE transfer_pair_id = (
           SELECT transfer_pair_id FROM transactions WHERE id = ?
         )`,
        [transactionId],
      );
      await write(
        rows.flatMap((row) =>
          updateRow('transactions', row.id, { transfer_pair_id: null }, context),
        ),
      );
    },

    async counterpart(transactionId: string): Promise<{ id: string; accountId: string } | null> {
      const [row] = await driver.select<{ id: string; account_id: string }>(
        `SELECT other.id, other.account_id FROM transactions this
         JOIN transactions other ON other.transfer_pair_id = this.transfer_pair_id
           AND other.id <> this.id AND other.deleted_at IS NULL
         WHERE this.id = ?`,
        [transactionId],
      );
      return row ? { id: row.id, accountId: row.account_id } : null;
    },

    async dismiss(pair: Pick<TransferPair, 'outgoingId' | 'incomingId'>): Promise<void> {
      const dismissed = (await settings.get<string[]>(dismissedKey)) ?? [];
      await settings.set(dismissedKey, [...dismissed, transferPairKey(pair)]);
    },
  };
}
