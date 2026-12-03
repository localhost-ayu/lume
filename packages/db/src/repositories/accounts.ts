import { isValidMonthDay } from '@lume/core';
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
  };
}

export function accountsRepository({ driver, context, write }: RepositoryDeps) {
  return {
    async list({ includeArchived = false } = {}): Promise<Account[]> {
      const rows = await driver.select<AccountRow>(
        `SELECT id, name, kind, currency, color, icon, archived_at, credit_limit_cents, closing_day, due_day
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

    async setArchived(id: string, archived: boolean): Promise<void> {
      await write(
        updateRow('accounts', id, { archived_at: archived ? context.now() : null }, context),
      );
    },
  };
}
