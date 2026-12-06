import { isValidMonthDay, type DateRange, type IsoDate } from '@lume/core';
import type { RepositoryDeps } from '../store';
import { accountBalances } from './balanceChecks';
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
  includeInTotal: boolean;
  institution: string | null;
  yieldCdiPercent: number | null;
  yieldProduct: string | null;
};

export type AccountPatch = Partial<
  Pick<
    Account,
    | 'name'
    | 'kind'
    | 'color'
    | 'icon'
    | 'includeInTotal'
    | 'institution'
    | 'yieldCdiPercent'
    | 'yieldProduct'
  >
>;

export type AccountActivity = {
  lastImportFile: string | null;
  lastImportAt: string | null;
  monthCount: number;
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
  institution?: string | null;
  includeInTotal?: boolean;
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
  include_in_total: number;
  institution: string | null;
  yield_cdi_percent: number | null;
  yield_product: string | null;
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
    includeInTotal: row.include_in_total !== 0,
    institution: row.institution,
    yieldCdiPercent: row.yield_cdi_percent,
    yieldProduct: row.yield_product,
  };
}

export function accountsRepository({ driver, context, write }: RepositoryDeps) {
  return {
    async list({ includeArchived = false } = {}): Promise<Account[]> {
      const rows = await driver.select<AccountRow>(
        `SELECT id, name, kind, currency, color, icon, archived_at, credit_limit_cents, closing_day, due_day,
                opening_balance_cents, include_in_total, institution, yield_cdi_percent, yield_product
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
            institution: account.institution?.trim() || null,
            include_in_total: account.includeInTotal === false ? 0 : 1,
          },
          context,
        ),
      );
      return id;
    },

    async rename(id: string, name: string): Promise<void> {
      await write(updateRow('accounts', id, { name: name.trim() }, context));
    },

    async update(id: string, patch: AccountPatch): Promise<void> {
      const values: Record<string, string | number | null> = {};
      if (patch.name !== undefined && patch.name.trim()) {
        values.name = patch.name.trim();
      }
      if (patch.kind !== undefined) {
        values.kind = patch.kind;
      }
      if (patch.color !== undefined) {
        values.color = patch.color;
      }
      if (patch.icon !== undefined) {
        values.icon = patch.icon;
      }
      if (patch.includeInTotal !== undefined) {
        values.include_in_total = patch.includeInTotal ? 1 : 0;
      }
      if (patch.institution !== undefined) {
        values.institution = patch.institution?.trim() || null;
      }
      if (patch.yieldCdiPercent !== undefined) {
        const percent = patch.yieldCdiPercent;
        values.yield_cdi_percent =
          percent !== null && Number.isFinite(percent) && percent >= 0 && percent <= 1000
            ? percent
            : null;
      }
      if (patch.yieldProduct !== undefined) {
        values.yield_product = patch.yieldProduct?.trim() || null;
      }
      if (Object.keys(values).length > 0) {
        await write(updateRow('accounts', id, values, context));
      }
    },

    async activity(range: DateRange): Promise<Map<string, AccountActivity>> {
      const [imports, counts] = await Promise.all([
        driver.select<{ account_id: string; file_name: string; committed_at: string }>(
          `SELECT b.account_id, b.file_name, b.committed_at FROM import_batches b
           WHERE b.status = 'committed' AND b.committed_at = (
             SELECT MAX(o.committed_at) FROM import_batches o
             WHERE o.account_id = b.account_id AND o.status = 'committed')`,
        ),
        driver.select<{ account_id: string; count: number }>(
          `SELECT account_id, COUNT(*) AS count FROM transactions
           WHERE deleted_at IS NULL AND occurred_on >= ? AND occurred_on < ?
           GROUP BY account_id`,
          [range.start, range.end],
        ),
      ]);
      const activity = new Map<string, AccountActivity>();
      const entry = (id: string) =>
        activity.get(id) ?? { lastImportFile: null, lastImportAt: null, monthCount: 0 };
      for (const row of imports) {
        activity.set(row.account_id, {
          ...entry(row.account_id),
          lastImportFile: row.file_name,
          lastImportAt: row.committed_at,
        });
      }
      for (const row of counts) {
        activity.set(row.account_id, { ...entry(row.account_id), monthCount: row.count });
      }
      return activity;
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
      const states = await accountBalances(driver, today);
      return new Map([...states].map(([id, state]) => [id, state.cents]));
    },

    async setArchived(id: string, archived: boolean): Promise<void> {
      await write(
        updateRow('accounts', id, { archived_at: archived ? context.now() : null }, context),
      );
    },
  };
}
