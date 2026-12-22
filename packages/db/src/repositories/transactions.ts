import {
  isBillPayment,
  merchantKey,
  type ChangeRecord,
  splitProblem,
  splitRemainder,
  type CardLine,
  type Cents,
  type DateRange,
  type IsoDate,
  type SplitPart,
} from '@lume/core';
import type { SqlDriver, SqlValue, Statement } from '../driver';
import type { RepositoryDeps } from '../store';
import { insertRow, restoreRow, softDeleteRow, updateRow } from '../sync';
import type { StoredLine } from './importRows';
import { leaveAccount } from './moveStatement';
import { linkToRecurrences } from './recurrences';

export type TransactionSource = 'manual' | 'import' | 'recurring';

export type TransactionSplit = {
  id: string;
  categoryId: string | null;
  amountCents: Cents;
};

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
  otherAccountId?: string | null;
  excluded: boolean;
  pendingBillPayment?: boolean;
  merchantKey: string | null;
  createdAt: string;
  splits: TransactionSplit[];
};

export type TransactionOrigin = {
  rawDescription: string | null;
  batchId: string | null;
  parserId: string | null;
  fileName: string | null;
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
  excluded: number;
  merchant_key: string | null;
  created_at: string;
  account_kind: string | null;
  other_account_id: string | null;
};

const columns = `t.id, t.account_id,
  CASE WHEN c.id IS NULL THEN NULL ELSE t.category_id END AS category_id,
  t.occurred_on, t.amount_cents, t.description, t.notes, t.source, t.transfer_pair_id, t.excluded, t.merchant_key, t.created_at,
  (SELECT a.kind FROM accounts a WHERE a.id = t.account_id) AS account_kind,
  (SELECT o.account_id FROM transactions o WHERE o.transfer_pair_id = t.transfer_pair_id
     AND o.id <> t.id AND o.deleted_at IS NULL LIMIT 1) AS other_account_id`;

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
    otherAccountId: row.other_account_id,
    excluded: row.excluded === 1,
    pendingBillPayment:
      row.account_kind === 'credit_card' &&
      row.transfer_pair_id === null &&
      row.category_id === null &&
      row.amount_cents > 0 &&
      isBillPayment(row.description),
    merchantKey: row.merchant_key,
    createdAt: row.created_at,
    splits: [],
  };
}

type SplitRow = {
  id: string;
  transaction_id: string;
  category_id: string | null;
  amount_cents: number;
};

async function attachSplits(
  driver: SqlDriver,
  transactions: Transaction[],
  range?: DateRange,
): Promise<Transaction[]> {
  const params: SqlValue[] = range ? [range.start, range.end] : [];
  const rows = await driver.select<SplitRow>(
    `SELECT s.id, s.transaction_id,
       CASE WHEN c.id IS NULL THEN NULL ELSE s.category_id END AS category_id, s.amount_cents
     FROM transaction_splits s
     JOIN transactions t ON t.id = s.transaction_id AND t.deleted_at IS NULL
     LEFT JOIN categories c ON c.id = s.category_id AND c.deleted_at IS NULL
     WHERE s.deleted_at IS NULL
     ${range ? 'AND t.occurred_on >= ? AND t.occurred_on < ?' : ''}
     ORDER BY s.amount_cents, s.id`,
    params,
  );
  const byTransaction = new Map<string, TransactionSplit[]>();
  for (const row of rows) {
    const list = byTransaction.get(row.transaction_id) ?? [];
    list.push({ id: row.id, categoryId: row.category_id, amountCents: row.amount_cents });
    byTransaction.set(row.transaction_id, list);
  }
  for (const transaction of transactions) {
    transaction.splits = byTransaction.get(transaction.id) ?? [];
  }
  return transactions;
}

async function liveSplitIds(driver: SqlDriver, transactionId: string) {
  const rows = await driver.select<{ id: string; amount_cents: number }>(
    'SELECT id, amount_cents FROM transaction_splits WHERE transaction_id = ? AND deleted_at IS NULL',
    [transactionId],
  );
  return rows;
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

export function transactionsRepository(deps: RepositoryDeps) {
  const { driver, context, write } = deps;
  return {
    async list(range?: DateRange): Promise<Transaction[]> {
      const params: SqlValue[] = range ? [range.start, range.end] : [];
      const rows = await driver.select<TransactionRow>(
        `SELECT ${columns} ${fromClause}
         ${range ? 'AND t.occurred_on >= ? AND t.occurred_on < ?' : ''}
         ORDER BY t.occurred_on DESC, t.created_at DESC, t.id DESC`,
        params,
      );
      return attachSplits(driver, rows.map(toTransaction), range);
    },

    async cardLines(): Promise<{ lines: CardLine[]; latest: Map<string, IsoDate> }> {
      const rows = await driver.select<{
        id: string;
        account_id: string;
        merchant_key: string | null;
        description: string;
        raw_description: string | null;
        occurred_on: string;
        amount_cents: number;
        category_id: string | null;
      }>(
        `SELECT t.id, t.account_id, t.merchant_key, t.description, t.raw_description,
                t.occurred_on, t.amount_cents, t.category_id
         FROM transactions t
         JOIN accounts a ON a.id = t.account_id AND a.kind = 'credit_card'
           AND a.deleted_at IS NULL
         WHERE t.deleted_at IS NULL AND t.excluded = 0 AND t.transfer_pair_id IS NULL
         ORDER BY t.occurred_on, t.id`,
      );
      return {
        lines: rows.map((row) => ({
          id: row.id,
          accountId: row.account_id,
          merchantKey: row.merchant_key ?? '',
          description: row.description,
          rawDescription: row.raw_description ?? row.description,
          occurredOn: row.occurred_on,
          amountCents: row.amount_cents,
          categoryId: row.category_id,
        })),
        latest: new Map(rows.map((row) => [row.account_id, row.occurred_on])),
      };
    },

    async paydays(): Promise<IsoDate[]> {
      const rows = await driver.select<{ occurred_on: string }>(
        `SELECT t.occurred_on ${fromClause}
         AND c.key = 'salary' AND t.amount_cents > 0 AND t.excluded = 0
         AND t.transfer_pair_id IS NULL
         ORDER BY t.occurred_on`,
      );
      return [...new Set(rows.map((row) => row.occurred_on))];
    },

    async listUncategorized(): Promise<Transaction[]> {
      const rows = await driver.select<TransactionRow>(
        `SELECT ${columns} ${fromClause}
         AND c.id IS NULL AND t.transfer_pair_id IS NULL AND t.excluded = 0
         AND NOT EXISTS (SELECT 1 FROM transaction_splits s
                         WHERE s.transaction_id = t.id AND s.deleted_at IS NULL)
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
      if (Object.keys(values).length === 0) {
        return;
      }
      const statements: Statement[] = [];
      if (patch.accountId !== undefined) {
        const [line] = await driver.select<StoredLine>(
          'SELECT * FROM transactions WHERE id = ? AND account_id <> ?',
          [id, patch.accountId],
        );
        const left = line && (await leaveAccount(deps, line, patch.accountId));
        statements.push(...(left?.statements ?? []));
        if (left && patch.amountCents !== undefined) {
          values['amount_cents'] = patch.amountCents + left.returnedCents;
        }
      }
      statements.push(...updateRow('transactions', id, values, context));
      const splits = await liveSplitIds(driver, id);
      const dropSplits =
        splits.length > 0 &&
        ((patch.amountCents !== undefined &&
          splitRemainder(
            patch.amountCents,
            splits.map((split) => ({ categoryId: null, amountCents: split.amount_cents })),
          ) !== 0) ||
          patch.categoryId != null);
      if (dropSplits) {
        statements.push(
          ...splits.flatMap((split) => softDeleteRow('transaction_splits', split.id, context)),
        );
      }
      await write(statements);
    },

    async setCategories(
      changes: readonly { id: string; categoryId: string | null }[],
    ): Promise<void> {
      await write(
        changes.flatMap((change) =>
          updateRow('transactions', change.id, { category_id: change.categoryId }, context),
        ),
      );
    },

    async setSplits(id: string, parts: readonly SplitPart[]): Promise<void> {
      const [row] = await driver.select<{ amount_cents: number }>(
        'SELECT amount_cents FROM transactions WHERE id = ? AND deleted_at IS NULL',
        [id],
      );
      if (!row) {
        throw new Error(`Transaction ${id} not found`);
      }
      if (parts.length > 0) {
        const problem = splitProblem(row.amount_cents, parts);
        if (problem) {
          throw new RangeError(`Invalid split: ${problem}`);
        }
      }
      const existing = await liveSplitIds(driver, id);
      await write([
        ...existing.flatMap((split) => softDeleteRow('transaction_splits', split.id, context)),
        ...parts.flatMap((part) =>
          insertRow(
            'transaction_splits',
            {
              id: context.newId(),
              transaction_id: id,
              category_id: part.categoryId,
              amount_cents: part.amountCents,
            },
            context,
          ),
        ),
        ...(parts.length > 0 ? updateRow('transactions', id, { category_id: null }, context) : []),
      ]);
    },

    async setExcluded(id: string, excluded: boolean): Promise<void> {
      await write(updateRow('transactions', id, { excluded: excluded ? 1 : 0 }, context));
    },

    async remove(id: string): Promise<void> {
      await write(softDeleteRow('transactions', id, context));
    },

    async restore(id: string): Promise<void> {
      await write(restoreRow('transactions', id, context));
    },

    async origin(id: string): Promise<TransactionOrigin | null> {
      const [row] = await driver.select<{
        raw_description: string | null;
        import_batch_id: string | null;
        parser_id: string | null;
        file_name: string | null;
      }>(
        `SELECT t.raw_description, t.import_batch_id, b.parser_id, b.file_name
         FROM transactions t LEFT JOIN import_batches b ON b.id = t.import_batch_id
         WHERE t.id = ?`,
        [id],
      );
      return row
        ? {
            rawDescription: row.raw_description,
            batchId: row.import_batch_id,
            parserId: row.parser_id,
            fileName: row.file_name,
          }
        : null;
    },

    async history(id: string): Promise<ChangeRecord[]> {
      const rows = await driver.select<{
        entity: string;
        entity_id: string;
        op: ChangeRecord['op'];
        payload_json: string;
        changed_at: string;
        device_id: string;
      }>(
        `SELECT entity, entity_id, op, payload_json, changed_at, device_id FROM changes
         WHERE (entity = 'transactions' AND entity_id = ?)
            OR (entity = 'transaction_tags'
                AND entity_id IN (SELECT id FROM transaction_tags WHERE transaction_id = ?))
         ORDER BY seq`,
        [id, id],
      );
      return rows.map((row) => ({
        entity: row.entity,
        entityId: row.entity_id,
        op: row.op,
        payload: JSON.parse(row.payload_json) as Record<string, unknown>,
        changedAt: row.changed_at,
        deviceId: row.device_id,
      }));
    },
  };
}
