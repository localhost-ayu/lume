import { merchantKey, type Cents, type DateRange, type IsoDate } from '@lume/core';
import type { SqlValue } from '../driver';
import type { RepositoryDeps } from '../store';
import { insertRow, restoreRow, softDeleteRow, updateRow } from '../sync';
import { linkToRecurrences } from './recurrences';

export type TransactionSource = 'manual' | 'import' | 'recurring';

export type Transaction = {
  id: string;
  accountId: string;
  categoryId: string | null;
  occurredOn: IsoDate;
  amountCents: Cents;
  description: string;
  notes: string | null;
  source: TransactionSource;
  isTransfer: boolean;
  merchantKey: string | null;
  createdAt: string;
};

export type NewTransaction = {
  accountId: string;
  categoryId: string | null;
  occurredOn: IsoDate;
  amountCents: Cents;
  description: string;
  notes?: string | null;
  source?: TransactionSource;
};

export type TransactionPatch = Partial<
  Pick<
    NewTransaction,
    'accountId' | 'categoryId' | 'occurredOn' | 'amountCents' | 'description' | 'notes'
  >
>;

type TransactionRow = {
  id: string;
  account_id: string;
  category_id: string | null;
  occurred_on: string;
  amount_cents: number;
  description: string;
  notes: string | null;
  source: TransactionSource;
  transfer_pair_id: string | null;
  merchant_key: string | null;
  created_at: string;
};

const columns = `t.id, t.account_id,
  CASE WHEN c.id IS NULL THEN NULL ELSE t.category_id END AS category_id,
  t.occurred_on, t.amount_cents, t.description, t.notes, t.source, t.transfer_pair_id, t.merchant_key, t.created_at`;

const fromClause = `FROM transactions t
  LEFT JOIN categories c ON c.id = t.category_id AND c.deleted_at IS NULL
  WHERE t.deleted_at IS NULL`;

function toTransaction(row: TransactionRow): Transaction {
  return {
    id: row.id,
    accountId: row.account_id,
    categoryId: row.category_id,
    occurredOn: row.occurred_on,
    amountCents: row.amount_cents,
    description: row.description,
    notes: row.notes,
    source: row.source,
    isTransfer: row.transfer_pair_id !== null,
    merchantKey: row.merchant_key,
    createdAt: row.created_at,
  };
}

const patchColumns: Record<keyof TransactionPatch, string> = {
  accountId: 'account_id',
  categoryId: 'category_id',
  occurredOn: 'occurred_on',
  amountCents: 'amount_cents',
  description: 'description',
  notes: 'notes',
};

function assertCents(amountCents: number) {
  if (!Number.isSafeInteger(amountCents)) {
    throw new RangeError(`Expected integer cents, got ${amountCents}`);
  }
}

export function transactionsRepository({ driver, context, write }: RepositoryDeps) {
  return {
    async list(range?: DateRange): Promise<Transaction[]> {
      const params: SqlValue[] = range ? [range.start, range.end] : [];
      const rows = await driver.select<TransactionRow>(
        `SELECT ${columns} ${fromClause}
         ${range ? 'AND t.occurred_on >= ? AND t.occurred_on < ?' : ''}
         ORDER BY t.occurred_on DESC, t.created_at DESC, t.id DESC`,
        params,
      );
      return rows.map(toTransaction);
    },

    async listUncategorized(): Promise<Transaction[]> {
      const rows = await driver.select<TransactionRow>(
        `SELECT ${columns} ${fromClause}
         AND c.id IS NULL AND t.transfer_pair_id IS NULL
         ORDER BY t.occurred_on DESC, t.created_at DESC, t.id DESC`,
      );
      return rows.map(toTransaction);
    },

    async create(transaction: NewTransaction): Promise<string> {
      assertCents(transaction.amountCents);
      const id = context.newId();
      const key = merchantKey(transaction.description) || null;
      const links = await linkToRecurrences(driver, context, [
        { ...transaction, merchantKey: key },
      ]);
      await write([
        ...insertRow(
          'transactions',
          {
            id,
            account_id: transaction.accountId,
            category_id: transaction.categoryId,
            occurred_on: transaction.occurredOn,
            amount_cents: transaction.amountCents,
            description: transaction.description.trim(),
            merchant_key: key,
            notes: transaction.notes ?? null,
            source: transaction.source ?? 'manual',
            recurrence_id: links.recurrenceIds[0] ?? null,
          },
          context,
        ),
        ...links.statements,
      ]);
      return id;
    },

    async update(id: string, patch: TransactionPatch): Promise<void> {
      if (patch.amountCents !== undefined) {
        assertCents(patch.amountCents);
      }
      const values: Record<string, SqlValue> = {};
      for (const [field, value] of Object.entries(patch)) {
        const column = patchColumns[field as keyof TransactionPatch];
        if (column && value !== undefined) {
          values[column] =
            typeof value === 'string' && field === 'description' ? value.trim() : value;
        }
      }
      if (Object.keys(values).length > 0) {
        await write(updateRow('transactions', id, values, context));
      }
    },

    async remove(id: string): Promise<void> {
      await write(softDeleteRow('transactions', id, context));
    },

    async restore(id: string): Promise<void> {
      await write(restoreRow('transactions', id, context));
    },
  };
}
