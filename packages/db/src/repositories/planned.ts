import {
  addDays,
  applySplitTemplate,
  matchPlanned,
  plannedWindowDays,
  splitTemplate,
  type Cents,
  type DatedAmount,
  type IsoDate,
  type SplitPart,
} from '@lume/core';
import type { SqlDriver, Statement } from '../driver';
import type { RepositoryDeps } from '../store';
import { merchantMemoryStatements, restoreRow, softDeleteRow } from '../sync';
import { memoryDeltas, type RowRow, type StoredLine } from './importRows';
import { copyStatements, shownRow } from './moveStatement';

// planned_accepted: the statement moved to the account of an entry that may be the same purchase.
export const waiting = 3;

type PlannedLine = DatedAmount & { rawDescription: string };

export type PlannedSource = {
  id: string;
  description: string;
  occurred_on: string;
  amount_cents: number;
  category_id: string | null;
  notes: string | null;
  recurrence_id: string | null;
  tagIds: string[];
  splits: SplitPart[];
};

export function plannedFinals(source: PlannedSource, amountCents: Cents) {
  const shares = applySplitTemplate(
    splitTemplate(
      source.splits.map((part) => ({ categoryId: part.categoryId ?? '', cents: part.amountCents })),
    ),
    amountCents,
  );
  return {
    categoryId: source.category_id,
    description: source.description,
    tagIdsJson: source.tagIds.length > 0 ? JSON.stringify(source.tagIds) : null,
    splitsJson:
      source.splits.length > 0
        ? JSON.stringify(
            source.splits.map((part, index) => ({ ...part, amountCents: shares[index] ?? 0 })),
          )
        : null,
  };
}

export async function plannedSources(
  driver: SqlDriver,
  ids: readonly string[],
): Promise<Map<string, PlannedSource>> {
  if (ids.length === 0) {
    return new Map();
  }
  const marks = ids.map(() => '?').join(', ');
  const [entries, tags, splits] = await Promise.all([
    driver.select<Omit<PlannedSource, 'tagIds' | 'splits'>>(
      `SELECT id, description, occurred_on, amount_cents, category_id, notes, recurrence_id
       FROM transactions
       WHERE deleted_at IS NULL AND transfer_pair_id IS NULL AND id IN (${marks})`,
      [...ids],
    ),
    driver.select<{ transaction_id: string; tag_id: string }>(
      `SELECT transaction_id, tag_id FROM transaction_tags
       WHERE deleted_at IS NULL AND transaction_id IN (${marks})`,
      [...ids],
    ),
    driver.select<{ transaction_id: string; category_id: string | null; amount_cents: number }>(
      `SELECT transaction_id, category_id, amount_cents FROM transaction_splits
       WHERE deleted_at IS NULL AND transaction_id IN (${marks}) ORDER BY id`,
      [...ids],
    ),
  ]);
  return new Map(
    entries.map((entry) => [
      entry.id,
      {
        ...entry,
        tagIds: tags.filter((tag) => tag.transaction_id === entry.id).map((tag) => tag.tag_id),
        splits: splits
          .filter((part) => part.transaction_id === entry.id)
          .map((part) => ({ categoryId: part.category_id, amountCents: part.amount_cents })),
      },
    ]),
  );
}

export async function plannedMatches(
  driver: SqlDriver,
  input: { accountId: string; lines: readonly PlannedLine[] },
  isOpen: (index: number) => boolean,
  taken: ReadonlySet<string | null>,
) {
  const open = input.lines.flatMap((line, index) => (isOpen(index) ? [{ line, index }] : []));
  const dates = open.map(({ line }) => line.occurredOn).sort();
  const manual =
    open.length === 0
      ? []
      : await driver.select<{
          id: string;
          occurred_on: string;
          amount_cents: number;
          description: string;
          created_at: string;
        }>(
          `SELECT id, occurred_on, amount_cents, description, created_at FROM transactions
           WHERE account_id = ? AND deleted_at IS NULL AND source <> 'import'
             AND transfer_pair_id IS NULL AND external_id IS NULL
             AND occurred_on BETWEEN ? AND ?`,
          [
            input.accountId,
            addDays(dates[0] ?? '', -plannedWindowDays),
            addDays(dates.at(-1) ?? '', plannedWindowDays),
          ],
        );
  const matches = matchPlanned(
    open.map(({ line }) => ({ ...line, description: line.rawDescription })),
    manual
      .filter((row) => !taken.has(row.id))
      .map((row) => ({
        id: row.id,
        occurredOn: row.occurred_on,
        amountCents: row.amount_cents,
        description: row.description,
        isAhead: row.created_at.slice(0, 10) < row.occurred_on,
      })),
  );
  return new Map(
    matches.flatMap((match, position) => {
      const index = open[position]?.index;
      return match && index !== undefined ? [[index, match] as const] : [];
    }),
  );
}

export async function askAboutPlanned(
  { driver }: RepositoryDeps,
  accountId: string,
  rows: readonly RowRow[],
  taken: ReadonlySet<string | null>,
): Promise<Statement[]> {
  const lines = rows.map((row) => ({
    occurredOn: row.occurred_on,
    amountCents: row.amount_cents,
    rawDescription: row.raw_description,
  }));
  const matches = await plannedMatches(driver, { accountId, lines }, () => true, taken);
  return [...matches].map(([index, match]) => ({
    sql: 'UPDATE import_rows SET planned_id = ?, planned_accepted = ? WHERE id = ?',
    params: [match.id, waiting, rows[index]?.id ?? ''],
  }));
}

export type SamePurchase = {
  rowId: string;
  accountId: string;
  occurredOn: IsoDate;
  amountCents: Cents;
  description: string;
  planned: { description: string; occurredOn: IsoDate; amountCents: Cents };
};

type Finals = Pick<
  RowRow,
  'final_category_id' | 'final_description' | 'final_tag_ids_json' | 'final_splits_json'
>;

export type JoinedPurchase = {
  row: RowRow;
  plannedId: string;
  joinedId: string;
  finals: Finals;
};

export function samePurchases({ driver, context, write }: RepositoryDeps) {
  const pointTo = (row: RowRow, from: string, to: string, accepted: number, finals: Finals) => [
    {
      sql: `UPDATE import_rows SET transaction_id = ?, planned_accepted = ?, final_category_id = ?,
              final_description = ?, final_tag_ids_json = ?, final_splits_json = ?
            WHERE id = ?`,
      params: [
        to,
        accepted,
        finals.final_category_id,
        finals.final_description,
        finals.final_tag_ids_json,
        finals.final_splits_json,
        row.id,
      ],
    },
    {
      sql: 'UPDATE import_rows SET duplicate_of = ? WHERE duplicate_of = ?',
      params: [to, from],
    },
  ];
  const relearn = (merchantKey: string, forgotten: Finals, learned: Finals) =>
    [
      { finals: forgotten, sign: -1 },
      { finals: learned, sign: 1 },
    ].flatMap(({ finals, sign }) =>
      [...memoryDeltas([{ merchant_key: merchantKey, ...finals }]).values()].flatMap((delta) =>
        merchantMemoryStatements(delta.merchantKey, delta.categoryId, sign * delta.count, context),
      ),
    );

  return {
    async samePurchases(): Promise<SamePurchase[]> {
      const rows = await driver.select<{
        row_id: string;
        account_id: string;
        occurred_on: string;
        amount_cents: number;
        description: string;
        planned_description: string;
        planned_on: string;
        planned_cents: number;
      }>(
        `SELECT r.id AS row_id, t.account_id, t.occurred_on, t.amount_cents, t.description,
                p.description AS planned_description, p.occurred_on AS planned_on,
                p.amount_cents AS planned_cents
         FROM import_rows r
         JOIN transactions t ON t.id = r.transaction_id AND t.deleted_at IS NULL
           AND t.transfer_pair_id IS NULL
         JOIN transactions p ON p.id = r.planned_id AND p.deleted_at IS NULL
           AND p.transfer_pair_id IS NULL AND p.account_id = t.account_id
         WHERE r.planned_accepted = ${waiting}
         ORDER BY t.occurred_on DESC, t.id`,
      );
      return rows.map((row) => ({
        rowId: row.row_id,
        accountId: row.account_id,
        occurredOn: row.occurred_on,
        amountCents: row.amount_cents,
        description: row.description,
        planned: {
          description: row.planned_description,
          occurredOn: row.planned_on,
          amountCents: row.planned_cents,
        },
      }));
    },

    // The bank's date and amount with what was typed by hand, as accepting it in review does.
    async joinPurchase(rowId: string): Promise<JoinedPurchase | null> {
      const [row] = await driver.select<RowRow>(
        `SELECT * FROM import_rows WHERE id = ? AND planned_accepted = ${waiting}`,
        [rowId],
      );
      const saved = await driver.select<StoredLine>(
        'SELECT * FROM transactions WHERE id IN (?, ?) AND deleted_at IS NULL',
        [row?.transaction_id ?? null, row?.planned_id ?? null],
      );
      const line = saved.find((item) => item.id === row?.transaction_id);
      const entry = saved.find((item) => item.id === row?.planned_id);
      const source = (await plannedSources(driver, [entry?.id ?? ''])).get(entry?.id ?? '');
      if (!row || !line || !entry || !source) {
        return null;
      }
      const typed = plannedFinals(source, row.amount_cents);
      const finals: Finals = {
        final_category_id: typed.splitsJson ? null : (typed.categoryId ?? line.category_id),
        final_description: typed.description || line.description,
        final_tag_ids_json: typed.tagIdsJson ?? row.final_tag_ids_json,
        final_splits_json: typed.splitsJson ?? (typed.categoryId ? null : row.final_splits_json),
      };
      const joinedId = context.newId();
      await write([
        ...(await copyStatements(
          { driver, context },
          joinedId,
          {
            ...entry,
            category_id: finals.final_category_id,
            excluded: Math.max(line.excluded, entry.excluded),
            description: finals.final_description,
            notes: entry.notes ?? line.notes,
            recurrence_id: entry.recurrence_id ?? line.recurrence_id,
          },
          await shownRow(driver, line, row),
          { accountId: line.account_id, hash: line.dedupe_hash, besidesId: line.id },
        )),
        ...softDeleteRow('transactions', line.id, context),
        ...softDeleteRow('transactions', entry.id, context),
        ...pointTo(row, line.id, joinedId, 1, finals),
        ...relearn(row.merchant_key, row, finals),
      ]);
      return { row, plannedId: entry.id, joinedId, finals };
    },

    async undoJoinPurchase({ row, plannedId, joinedId, finals }: JoinedPurchase): Promise<void> {
      const lineId = row.transaction_id ?? '';
      await write([
        ...softDeleteRow('transactions', joinedId, context),
        ...restoreRow('transactions', lineId, context),
        ...restoreRow('transactions', plannedId, context),
        ...pointTo(row, joinedId, lineId, waiting, row),
        ...relearn(row.merchant_key, finals, row),
      ]);
    },

    async keepPurchasesApart(rowId: string, apart = true): Promise<void> {
      await write([
        {
          sql: 'UPDATE import_rows SET planned_accepted = ? WHERE id = ?',
          params: [apart ? 0 : waiting, rowId],
        },
      ]);
    },
  };
}
