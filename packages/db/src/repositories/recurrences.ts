import {
  addDays,
  detectRecurrences,
  detectSubscriptions,
  findSubscription,
  isOverdue,
  isValidIsoDate,
  matchesExpectation,
  nextOccurrence,
  recurrenceKey,
  subscriptionList,
  type Cadence,
  type CustomSubscription,
  type Cents,
  toleranceFor,
  type IsoDate,
  type LooseTransaction,
  type RecurrenceCandidate,
  type RecurrencePayment,
} from '@lume/core';
import type { SqlDriver, Statement } from '../driver';
import type { RepositoryDeps } from '../store';
import { insertRow, updateRow, type WriteContext } from '../sync';
import { settingsRepository } from './settings';

const customSubscriptionsKey = 'subscriptions.custom';

export type RecurrenceStatus = 'active' | 'paused' | 'ended' | 'dismissed';

export type Recurrence = {
  id: string;
  description: string;
  merchantKey: string;
  accountId: string;
  categoryId: string | null;
  expectedAmountCents: Cents;
  toleranceCents: Cents;
  cadence: Cadence;
  nextExpectedOn: IsoDate;
  status: RecurrenceStatus;
  createdAt: string;
};

type RecurrenceRow = {
  id: string;
  description: string;
  merchant_key: string;
  account_id: string;
  category_id: string | null;
  expected_amount_cents: number;
  tolerance_cents: number;
  cadence: Cadence;
  next_expected_on: string;
  status: RecurrenceStatus;
  created_at: string;
};

function toRecurrence(row: RecurrenceRow): Recurrence {
  return {
    id: row.id,
    description: row.description,
    merchantKey: row.merchant_key,
    accountId: row.account_id,
    categoryId: row.category_id,
    expectedAmountCents: row.expected_amount_cents,
    toleranceCents: row.tolerance_cents,
    cadence: row.cadence,
    nextExpectedOn: row.next_expected_on,
    status: row.status,
    createdAt: row.created_at,
  };
}

const detectionWindowDays = 430;

export type RecurrenceActivity = {
  payments: RecurrencePayment[];
  loose: LooseTransaction[];
};

async function activeRecurrences(driver: SqlDriver, accountId: string): Promise<Recurrence[]> {
  const rows = await driver.select<RecurrenceRow>(
    `SELECT * FROM recurrences
     WHERE deleted_at IS NULL AND status = 'active' AND account_id = ?`,
    [accountId],
  );
  return rows.map(toRecurrence);
}

export type LinkableTransaction = {
  accountId: string;
  merchantKey: string | null;
  occurredOn: IsoDate;
  amountCents: Cents;
};

export async function linkToRecurrences(
  driver: SqlDriver,
  context: WriteContext,
  transactions: readonly LinkableTransaction[],
): Promise<{ recurrenceIds: (string | null)[]; statements: Statement[] }> {
  const byAccount = new Map<string, Recurrence[]>();
  for (const accountId of new Set(transactions.map((transaction) => transaction.accountId))) {
    byAccount.set(accountId, await activeRecurrences(driver, accountId));
  }
  const recurrenceIds = transactions.map((transaction) => {
    if (!transaction.merchantKey) {
      return null;
    }
    const recurrence = byAccount.get(transaction.accountId)?.find((candidate) =>
      matchesExpectation(candidate, {
        ...transaction,
        merchantKey: transaction.merchantKey ?? '',
      }),
    );
    if (!recurrence) {
      return null;
    }
    const next = nextOccurrence(transaction.occurredOn, recurrence.cadence);
    if (next > recurrence.nextExpectedOn) {
      recurrence.nextExpectedOn = next;
    }
    return recurrence.id;
  });
  const touched = new Set(recurrenceIds.filter((id): id is string => id !== null));
  const statements = [...byAccount.values()]
    .flat()
    .filter((recurrence) => touched.has(recurrence.id))
    .flatMap((recurrence) =>
      updateRow(
        'recurrences',
        recurrence.id,
        { next_expected_on: recurrence.nextExpectedOn },
        context,
      ),
    );
  return { recurrenceIds, statements };
}

export function recurrencesRepository(deps: RepositoryDeps) {
  const { driver, context, write } = deps;
  const settings = settingsRepository(deps);

  async function customSubscriptions(): Promise<CustomSubscription[]> {
    return (await settings.get<CustomSubscription[]>(customSubscriptionsKey)) ?? [];
  }

  async function byId(id: string): Promise<Recurrence | null> {
    const [row] = await driver.select<RecurrenceRow>(
      'SELECT * FROM recurrences WHERE id = ? AND deleted_at IS NULL',
      [id],
    );
    return row ? toRecurrence(row) : null;
  }

  function insertCandidate(
    candidate: RecurrenceCandidate,
    status: RecurrenceStatus,
    id: string,
  ): Statement[] {
    return insertRow(
      'recurrences',
      {
        id,
        description: candidate.description,
        merchant_key: candidate.merchantKey,
        account_id: candidate.accountId,
        category_id: candidate.categoryId,
        expected_amount_cents: candidate.expectedAmountCents,
        tolerance_cents: candidate.toleranceCents,
        cadence: candidate.cadence,
        next_expected_on: candidate.nextExpectedOn,
        status,
      },
      context,
    );
  }

  return {
    async list(): Promise<Recurrence[]> {
      const rows = await driver.select<RecurrenceRow>(
        `SELECT * FROM recurrences
         WHERE deleted_at IS NULL AND status IN ('active', 'paused')
         ORDER BY next_expected_on, description`,
      );
      return rows.map(toRecurrence);
    },

    async candidates(today: IsoDate): Promise<RecurrenceCandidate[]> {
      const [samples, known, custom] = await Promise.all([
        driver.select<{
          id: string;
          account_id: string;
          merchant_key: string;
          description: string;
          category_id: string | null;
          occurred_on: string;
          amount_cents: number;
        }>(
          `SELECT id, account_id, merchant_key, description, category_id, occurred_on, amount_cents
           FROM transactions
           WHERE deleted_at IS NULL AND recurrence_id IS NULL AND transfer_pair_id IS NULL
             AND merchant_key IS NOT NULL AND merchant_key <> '' AND occurred_on >= ?`,
          [addDays(today, -detectionWindowDays)],
        ),
        driver.select<{ account_id: string; merchant_key: string; expected_amount_cents: number }>(
          `SELECT account_id, merchant_key, expected_amount_cents FROM recurrences
           WHERE deleted_at IS NULL`,
        ),
        customSubscriptions(),
      ]);
      const list = subscriptionList(custom);
      const knownKeys = new Set(
        known.map((row) =>
          recurrenceKey(row.account_id, row.merchant_key, row.expected_amount_cents),
        ),
      );
      const recurrenceSamples = samples.map((row) => ({
        id: row.id,
        accountId: row.account_id,
        merchantKey: row.merchant_key,
        description: row.description,
        categoryId: row.category_id,
        occurredOn: row.occurred_on,
        amountCents: row.amount_cents,
      }));
      const regular = detectRecurrences(recurrenceSamples, knownKeys).map((candidate) => {
        const subscription = findSubscription(candidate.merchantKey, list);
        return subscription ? { ...candidate, subscription: subscription.name } : candidate;
      });
      const regularKeys = new Set([...knownKeys, ...regular.map((candidate) => candidate.key)]);
      return [...regular, ...detectSubscriptions(recurrenceSamples, regularKeys, list)]
        .filter((candidate) => !isOverdue(candidate, today))
        .sort((a, b) => a.nextExpectedOn.localeCompare(b.nextExpectedOn));
    },

    customSubscriptions,

    async addCustomSubscription(name: string, cadence: Cadence): Promise<boolean> {
      const clean = name.replace(/\s+/g, ' ').trim().slice(0, 60);
      const current = await customSubscriptions();
      if (
        !clean ||
        subscriptionList([{ name: clean, cadence }]).length === subscriptionList().length ||
        current.some((item) => item.name.toLowerCase() === clean.toLowerCase())
      ) {
        return false;
      }
      await settings.set(customSubscriptionsKey, [...current, { name: clean, cadence }]);
      return true;
    },

    async removeCustomSubscription(name: string): Promise<void> {
      const current = await customSubscriptions();
      await settings.set(
        customSubscriptionsKey,
        current.filter((item) => item.name !== name),
      );
    },

    async setNextDate(id: string, nextExpectedOn: IsoDate): Promise<void> {
      if (!isValidIsoDate(nextExpectedOn)) {
        return;
      }
      await write(updateRow('recurrences', id, { next_expected_on: nextExpectedOn }, context));
    },

    async accept(candidate: RecurrenceCandidate): Promise<string> {
      const id = context.newId();
      await write([
        ...insertCandidate(candidate, 'active', id),
        ...candidate.transactionIds.flatMap((transactionId) =>
          updateRow('transactions', transactionId, { recurrence_id: id }, context),
        ),
      ]);
      return id;
    },

    async dismiss(candidate: RecurrenceCandidate): Promise<void> {
      await write(insertCandidate(candidate, 'dismissed', context.newId()));
    },

    async overdue(today: IsoDate): Promise<Recurrence[]> {
      const rows = await driver.select<RecurrenceRow>(
        `SELECT * FROM recurrences
         WHERE deleted_at IS NULL AND status = 'active' AND next_expected_on <= ?
         ORDER BY next_expected_on`,
        [today],
      );
      return rows.map(toRecurrence).filter((recurrence) => isOverdue(recurrence, today));
    },

    async activity(since: IsoDate, monthStart: IsoDate): Promise<RecurrenceActivity> {
      const [payments, loose] = await Promise.all([
        driver.select<{ recurrence_id: string; occurred_on: string; amount_cents: number }>(
          `SELECT recurrence_id, occurred_on, amount_cents FROM transactions
           WHERE deleted_at IS NULL AND recurrence_id IS NOT NULL AND occurred_on >= ?`,
          [since],
        ),
        driver.select<{
          id: string;
          account_id: string;
          merchant_key: string;
          occurred_on: string;
          amount_cents: number;
        }>(
          `SELECT t.id, t.account_id, t.merchant_key, t.occurred_on, t.amount_cents
           FROM transactions t
           WHERE t.deleted_at IS NULL AND t.recurrence_id IS NULL AND t.transfer_pair_id IS NULL
             AND t.occurred_on >= ?
             AND EXISTS (SELECT 1 FROM recurrences r
               WHERE r.deleted_at IS NULL AND r.status = 'active'
                 AND r.account_id = t.account_id AND r.merchant_key = t.merchant_key)`,
          [monthStart],
        ),
      ]);
      return {
        payments: payments.map((row) => ({
          recurrenceId: row.recurrence_id,
          occurredOn: row.occurred_on,
          amountCents: row.amount_cents,
        })),
        loose: loose.map((row) => ({
          id: row.id,
          accountId: row.account_id,
          merchantKey: row.merchant_key,
          occurredOn: row.occurred_on,
          amountCents: row.amount_cents,
        })),
      };
    },

    async resolveWith(id: string, transactionId: string, adoptAmount: boolean): Promise<void> {
      const recurrence = await byId(id);
      const [transaction] = await driver.select<{ occurred_on: string; amount_cents: number }>(
        'SELECT occurred_on, amount_cents FROM transactions WHERE id = ? AND deleted_at IS NULL',
        [transactionId],
      );
      if (!recurrence || !transaction) {
        return;
      }
      const following = nextOccurrence(transaction.occurred_on, recurrence.cadence);
      const patch: Record<string, string | number> = {
        next_expected_on:
          following > recurrence.nextExpectedOn ? following : recurrence.nextExpectedOn,
      };
      if (adoptAmount) {
        patch.expected_amount_cents = transaction.amount_cents;
        patch.tolerance_cents = toleranceFor(transaction.amount_cents);
      }
      await write([
        ...updateRow('transactions', transactionId, { recurrence_id: id }, context),
        ...updateRow('recurrences', id, patch, context),
      ]);
    },

    async setAmount(id: string, amountCents: Cents): Promise<void> {
      if (!Number.isInteger(amountCents) || amountCents === 0) {
        return;
      }
      await write(
        updateRow(
          'recurrences',
          id,
          { expected_amount_cents: amountCents, tolerance_cents: toleranceFor(amountCents) },
          context,
        ),
      );
    },

    async rename(id: string, description: string): Promise<void> {
      const name = description.trim();
      if (name) {
        await write(updateRow('recurrences', id, { description: name }, context));
      }
    },

    async restore(snapshot: Recurrence, unlinkTransactionId?: string): Promise<void> {
      await write([
        ...(unlinkTransactionId
          ? updateRow('transactions', unlinkTransactionId, { recurrence_id: null }, context)
          : []),
        ...updateRow(
          'recurrences',
          snapshot.id,
          {
            description: snapshot.description,
            expected_amount_cents: snapshot.expectedAmountCents,
            tolerance_cents: snapshot.toleranceCents,
            next_expected_on: snapshot.nextExpectedOn,
            status: snapshot.status,
          },
          context,
        ),
      ]);
    },

    async skip(id: string): Promise<void> {
      const recurrence = await byId(id);
      if (recurrence) {
        await write(
          updateRow(
            'recurrences',
            id,
            { next_expected_on: nextOccurrence(recurrence.nextExpectedOn, recurrence.cadence) },
            context,
          ),
        );
      }
    },

    async setStatus(
      id: string,
      status: Exclude<RecurrenceStatus, 'dismissed'>,
      today: IsoDate,
    ): Promise<void> {
      const recurrence = await byId(id);
      if (!recurrence) {
        return;
      }
      let next = recurrence.nextExpectedOn;
      while (status === 'active' && isOverdue({ ...recurrence, nextExpectedOn: next }, today)) {
        next = nextOccurrence(next, recurrence.cadence);
      }
      await write(updateRow('recurrences', id, { status, next_expected_on: next }, context));
    },
  };
}
