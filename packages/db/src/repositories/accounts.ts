import { isValidMonthDay, type IsoDate } from '@lume/core';
import type { RepositoryDeps } from '../store';
import { insertRow, updateRow } from '../sync';

export type AccountKind = 'checking' | 'credit_card' | 'cash' | 'savings';

export type Account = {
  id: string;
  name: string;
  kind: AccountKind;
  currency: string;
  color: string | null;
  icon: string | null;
  archivedAt: string | null;
  creditLimitCents: number | null;
  closingDay: number | null;
  dueDay: number | null;
  openingBalanceCents: number;
};

export type CardDetails = {
  creditLimitCents: number | null;
  closingDay: number | null;
  dueDay: number | null;
};

export type NewAccount = {
  name: string;
  kind: AccountKind;
  currency?: string;
  color?: string | null;
  icon?: string | null;
};

type AccountRow = {
  id: string;
  name: string;
  kind: AccountKind;
  currency: string;
  color: string | null;
  icon: string | null;
  archived_at: string | null;
  credit_limit_cents: number | null;
  closing_day: number | null;
  due_day: number | null;
  opening_balance_cents: number;
};

function toAccount(row: AccountRow): Account {
  return {
    id: row.id,
    name: row.name,
    kind: row.kind,
    currency: row.currency,
    color: row.color,
    icon: row.icon,
    archivedAt: row.archived_at,
    creditLimitCents: row.credit_limit_cents,
    closingDay: row.closing_day,
    dueDay: row.due_day,
    openingBalanceCents: row.opening_balance_cents,
  };
}

export function accountsRepository({ driver, context, write }: RepositoryDeps) {
  return {
    async list({ includeArchived = false } = {}): Promise<Account[]> {
      const rows = await driver.select<AccountRow>(
        `SELECT id, name, kind, currency, color, icon, archived_at, credit_limit_cents, closing_day, due_day,
                opening_balance_cents
         FROM accounts
         WHERE deleted_at IS NULL ${includeArchived ? '' : 'AND archived_at IS NULL'}
         ORDER BY created_at, id`,
      );
      return rows.map(toAccount);
    },

    async create(account: NewAccount): Promise<string> {
      const id = context.newId();
      await write(
        insertRow(
          'accounts',
          {
            id,
            name: account.name.trim(),
            kind: account.kind,
            currency: account.currency ?? 'BRL',
            color: account.color ?? null,
            icon: account.icon ?? null,
          },
          context,
        ),
      );
      return id;
    },

    async rename(id: string, name: string): Promise<void> {
      await write(updateRow('accounts', id, { name: name.trim() }, context));
    },

    async setCardDetails(id: string, details: Partial<CardDetails>): Promise<void> {
      const day = (value: number | null) =>
        value !== null && isValidMonthDay(value) ? value : null;
      const limit = (value: number | null) =>
        value !== null && Number.isInteger(value) && value > 0 ? value : null;
      const values: Record<string, number | null> = {};
      if (details.creditLimitCents !== undefined) {
        values.credit_limit_cents = limit(details.creditLimitCents);
      }
      if (details.closingDay !== undefined) {
        values.closing_day = day(details.closingDay);
      }
      if (details.dueDay !== undefined) {
        values.due_day = day(details.dueDay);
      }
      if (Object.keys(values).length === 0) {
        return;
      }
      await write(updateRow('accounts', id, values, context));
    },

    async setOpeningBalance(id: string, cents: number): Promise<void> {
      if (!Number.isSafeInteger(cents)) {
        throw new RangeError('Opening balance must be whole cents');
      }
      await write(updateRow('accounts', id, { opening_balance_cents: cents }, context));
    },

    async balances(today: IsoDate): Promise<Map<string, number>> {
      const rows = await driver.select<{ id: string; balance: number }>(
        `SELECT a.id, a.opening_balance_cents + COALESCE(SUM(t.amount_cents), 0) AS balance
         FROM accounts a
         LEFT JOIN transactions t ON t.account_id = a.id AND t.deleted_at IS NULL
           AND t.occurred_on <= ?
         WHERE a.deleted_at IS NULL
         GROUP BY a.id`,
        [today],
      );
      return new Map(rows.map((row) => [row.id, row.balance]));
    },

    async setArchived(id: string, archived: boolean): Promise<void> {
      await write(
        updateRow('accounts', id, { archived_at: archived ? context.now() : null }, context),
      );
    },
  };
}
