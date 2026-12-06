import {
  addDays,
  balanceAt,
  checkGap,
  estimateYield,
  type BalanceAnchor,
  type CheckGap,
  type DayMoves,
  type IsoDate,
} from '@lume/core';
import type { SqlDriver } from '../driver';
import type { RepositoryDeps } from '../store';
import { insertRow, restoreRow, softDeleteRow, updateRow } from '../sync';

export type BalanceCheckSource = 'user' | 'statement' | 'confirmed';

export type BalanceCheckRecord = {
  id: string;
  accountId: string;
  checkedOn: IsoDate;
  amountCents: number;
  computedCents: number;
  source: BalanceCheckSource;
  note: string | null;
  createdAt: string;
};

export type NewBalanceCheck = {
  accountId: string;
  checkedOn: IsoDate;
  amountCents: number;
  source: BalanceCheckSource;
  note?: string | null;
};

export type RecordedCheck = CheckGap & { id: string };

export type AccountBalance = { cents: number; anchored: boolean };

export type YieldEstimate = { sinceOn: IsoDate; cents: number };

export type BalanceReminder = {
  accountId: string;
  latest: BalanceCheckRecord | null;
  lumeCents: number;
  transactionsSince: number;
};

export const recheckAfterDays = 30;

export type CheckHistoryItem = BalanceCheckRecord & {
  differenceCents: number;
  previousOn: IsoDate | null;
  estimatedYieldCents: number | null;
};

export function statementCheckId(batchId: string): string {
  return `statement-${batchId}`;
}

type CheckRow = {
  id: string;
  account_id: string;
  checked_on: string;
  amount_cents: number;
  computed_cents: number;
  source: BalanceCheckSource;
  note: string | null;
  created_at: string;
};

function toCheck(row: CheckRow): BalanceCheckRecord {
  return {
    id: row.id,
    accountId: row.account_id,
    checkedOn: row.checked_on,
    amountCents: row.amount_cents,
    computedCents: row.computed_cents,
    source: row.source,
    note: row.note,
    createdAt: row.created_at,
  };
}

async function liveChecks(driver: SqlDriver, accountId?: string): Promise<BalanceCheckRecord[]> {
  const rows = await driver.select<CheckRow>(
    `SELECT id, account_id, checked_on, amount_cents, computed_cents, source, note, created_at
     FROM balance_checks
     WHERE deleted_at IS NULL ${accountId ? 'AND account_id = ?' : ''}
     ORDER BY checked_on, created_at, id`,
    accountId ? [accountId] : [],
  );
  return rows.map(toCheck);
}

async function dayMoves(driver: SqlDriver, accountId?: string) {
  const rows = await driver.select<{
    account_id: string;
    occurred_on: string;
    cents: number;
    total: number;
  }>(
    `SELECT account_id, occurred_on, SUM(amount_cents) AS cents, COUNT(*) AS total
     FROM transactions
     WHERE deleted_at IS NULL ${accountId ? 'AND account_id = ?' : ''}
     GROUP BY account_id, occurred_on`,
    accountId ? [accountId] : [],
  );
  const byAccount = new Map<string, DayMoves[]>();
  for (const row of rows) {
    const list = byAccount.get(row.account_id) ?? [];
    list.push({ on: row.occurred_on, cents: row.cents, count: row.total });
    byAccount.set(row.account_id, list);
  }
  return byAccount;
}

function anchors(checks: readonly BalanceCheckRecord[], accountId: string): BalanceAnchor[] {
  return checks.filter((check) => check.accountId === accountId);
}

export async function accountBalances(
  driver: SqlDriver,
  date: IsoDate,
): Promise<Map<string, AccountBalance>> {
  const [accounts, checks, moves] = await Promise.all([
    driver.select<{ id: string; opening_balance_cents: number }>(
      'SELECT id, opening_balance_cents FROM accounts WHERE deleted_at IS NULL',
    ),
    liveChecks(driver),
    dayMoves(driver),
  ]);
  return new Map(
    accounts.map((account) => [
      account.id,
      balanceAt(
        anchors(checks, account.id),
        moves.get(account.id) ?? [],
        date,
        account.opening_balance_cents,
      ),
    ]),
  );
}

export function balanceChecksRepository({ driver, context, write }: RepositoryDeps) {
  async function gap(accountId: string, checkedOn: IsoDate, amountCents: number) {
    const [checks, moves, [account]] = await Promise.all([
      liveChecks(driver, accountId),
      dayMoves(driver, accountId),
      driver.select<{ opening_balance_cents: number }>(
        'SELECT opening_balance_cents FROM accounts WHERE id = ?',
        [accountId],
      ),
    ]);
    return checkGap(
      checks,
      moves.get(accountId) ?? [],
      checkedOn,
      amountCents,
      account?.opening_balance_cents ?? 0,
    );
  }

  return {
    list(accountId?: string): Promise<BalanceCheckRecord[]> {
      return liveChecks(driver, accountId);
    },

    async reminders(today: IsoDate): Promise<BalanceReminder[]> {
      const [accounts, checks, moves] = await Promise.all([
        driver.select<{ id: string; opening_balance_cents: number }>(
          `SELECT id, opening_balance_cents FROM accounts
           WHERE deleted_at IS NULL AND archived_at IS NULL ORDER BY created_at, id`,
        ),
        liveChecks(driver),
        dayMoves(driver),
      ]);
      const staleBefore = addDays(today, -recheckAfterDays);
      return accounts.flatMap((account) => {
        const own = checks.filter((check) => check.accountId === account.id);
        const latest = own.at(-1) ?? null;
        if (latest && latest.checkedOn > staleBefore) {
          return [];
        }
        const accountMoves = moves.get(account.id) ?? [];
        const gap = checkGap(own, accountMoves, today, 0, account.opening_balance_cents);
        return [
          {
            accountId: account.id,
            latest,
            lumeCents: gap.computedCents,
            transactionsSince: gap.transactionCount,
          },
        ];
      });
    },

    async states(date: IsoDate): Promise<Map<string, AccountBalance>> {
      return accountBalances(driver, date);
    },

    async yieldEstimates(
      until: IsoDate,
      annualCdiPercent: number,
    ): Promise<Map<string, YieldEstimate>> {
      const [accounts, checks, moves] = await Promise.all([
        driver.select<{ id: string; yield_cdi_percent: number }>(
          `SELECT id, yield_cdi_percent FROM accounts
           WHERE deleted_at IS NULL AND yield_cdi_percent > 0`,
        ),
        liveChecks(driver),
        dayMoves(driver),
      ]);
      const estimates = new Map<string, YieldEstimate>();
      for (const account of accounts) {
        const anchor = anchors(checks, account.id).findLast((check) => check.checkedOn <= until);
        if (anchor) {
          estimates.set(account.id, {
            sinceOn: anchor.checkedOn,
            cents: estimateYield(
              anchor,
              moves.get(account.id) ?? [],
              until,
              account.yield_cdi_percent,
              annualCdiPercent,
            ),
          });
        }
      }
      return estimates;
    },

    async history(accountId: string, annualCdiPercent: number): Promise<CheckHistoryItem[]> {
      const [checks, moves, [account]] = await Promise.all([
        liveChecks(driver, accountId),
        dayMoves(driver, accountId),
        driver.select<{ yield_cdi_percent: number | null }>(
          'SELECT yield_cdi_percent FROM accounts WHERE id = ?',
          [accountId],
        ),
      ]);
      const percent = account?.yield_cdi_percent ?? 0;
      return checks
        .map((check, index) => {
          const previous = checks[index - 1] ?? null;
          return {
            ...check,
            differenceCents: check.amountCents - check.computedCents,
            previousOn: previous?.checkedOn ?? null,
            estimatedYieldCents:
              previous && percent > 0
                ? estimateYield(
                    previous,
                    moves.get(accountId) ?? [],
                    check.checkedOn,
                    percent,
                    annualCdiPercent,
                  )
                : null,
          };
        })
        .reverse();
    },

    async explain(id: string, cents: number): Promise<void> {
      const [check] = await driver.select<{ computed_cents: number }>(
        'SELECT computed_cents FROM balance_checks WHERE id = ?',
        [id],
      );
      if (check) {
        await write(
          updateRow(
            'balance_checks',
            id,
            { computed_cents: check.computed_cents + cents },
            context,
          ),
        );
      }
    },

    async recordStatement(batchId: string): Promise<void> {
      const [batch] = await driver.select<{
        account_id: string | null;
        bank_balance_cents: number | null;
        bank_balance_on: string | null;
      }>(
        `SELECT account_id, bank_balance_cents, bank_balance_on FROM import_batches
         WHERE id = ? AND status = 'committed'`,
        [batchId],
      );
      if (!batch?.account_id || batch.bank_balance_cents === null || !batch.bank_balance_on) {
        return;
      }
      const id = statementCheckId(batchId);
      const [existing] = await driver.select<{ id: string }>(
        'SELECT id FROM balance_checks WHERE id = ?',
        [id],
      );
      const others = (await liveChecks(driver, batch.account_id)).filter(
        (check) => check.id !== id,
      );
      const moves = await dayMoves(driver, batch.account_id);
      const result = checkGap(
        others,
        moves.get(batch.account_id) ?? [],
        batch.bank_balance_on,
        batch.bank_balance_cents,
      );
      const values = {
        account_id: batch.account_id,
        checked_on: batch.bank_balance_on,
        amount_cents: batch.bank_balance_cents,
        computed_cents: result.computedCents,
        source: 'statement',
        note: null,
      };
      await write(
        existing
          ? [
              ...restoreRow('balance_checks', id, context),
              ...updateRow('balance_checks', id, values, context),
            ]
          : insertRow('balance_checks', { id, ...values }, context),
      );
    },

    async removeStatement(batchId: string): Promise<boolean> {
      const [live] = await driver.select<{ id: string }>(
        'SELECT id FROM balance_checks WHERE id = ? AND deleted_at IS NULL',
        [statementCheckId(batchId)],
      );
      if (live) {
        await write(softDeleteRow('balance_checks', live.id, context));
      }
      return live !== undefined;
    },

    preview(accountId: string, checkedOn: IsoDate, amountCents: number): Promise<CheckGap> {
      return gap(accountId, checkedOn, amountCents);
    },

    async record(check: NewBalanceCheck): Promise<RecordedCheck> {
      if (!Number.isSafeInteger(check.amountCents)) {
        throw new RangeError('Balance must be whole cents');
      }
      const result = await gap(check.accountId, check.checkedOn, check.amountCents);
      const id = context.newId();
      await write(
        insertRow(
          'balance_checks',
          {
            id,
            account_id: check.accountId,
            checked_on: check.checkedOn,
            amount_cents: check.amountCents,
            computed_cents: result.computedCents,
            source: check.source,
            note: check.note?.trim() || null,
          },
          context,
        ),
      );
      return { ...result, id };
    },

    async remove(id: string): Promise<void> {
      await write(softDeleteRow('balance_checks', id, context));
    },

    async restore(id: string): Promise<void> {
      await write(restoreRow('balance_checks', id, context));
    },
  };
}
