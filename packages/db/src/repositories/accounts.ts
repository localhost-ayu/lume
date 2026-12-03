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
  };
}

export function accountsRepository({ driver, context, write }: RepositoryDeps) {
  return {
    async list({ includeArchived = false } = {}): Promise<Account[]> {
      const rows = await driver.select<AccountRow>(
        `SELECT id, name, kind, currency, color, icon, archived_at FROM accounts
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

    async setArchived(id: string, archived: boolean): Promise<void> {
      await write(
        updateRow('accounts', id, { archived_at: archived ? context.now() : null }, context),
      );
    },
  };
}
