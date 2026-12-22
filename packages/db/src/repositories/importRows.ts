import {
  addDays,
  matchManualDuplicates,
  transferWindowDays,
  type Cents,
  type DatedAmount,
  type KnownMove,
  type OwnTransferDirection,
  type SuggestionSource,
} from '@lume/core';
import type { SqlDriver, Statement } from '../driver';
import type { RepositoryDeps } from '../store';
import { softDeleteRow, updateRow } from '../sync';
import type { ImportRowStatus } from './imports';

export const feeExternalId = (pairId: string) => `fee:${pairId}`;

export async function feeOf(driver: SqlDriver, pairId: string | null) {
  const [fee] = pairId
    ? await driver.select<{ id: string; account_id: string; amount_cents: number }>(
        `SELECT id, account_id, amount_cents FROM transactions
         WHERE external_id = ? AND deleted_at IS NULL`,
        [feeExternalId(pairId)],
      )
    : [];
  return fee;
}

export async function unpairStatements(
  { driver, context }: Pick<RepositoryDeps, 'driver' | 'context'>,
  transactionId: string,
): Promise<Statement[]> {
  const rows = await driver.select<{ id: string; transfer_pair_id: string }>(
    `SELECT id, transfer_pair_id FROM transactions WHERE transfer_pair_id = (
           SELECT transfer_pair_id FROM transactions WHERE id = ?
         )`,
    [transactionId],
  );
  const pairId = rows[0]?.transfer_pair_id;
  const fee = await feeOf(driver, pairId ?? null);
  const statements: Statement[] = rows.flatMap((row) =>
    updateRow('transactions', row.id, { transfer_pair_id: null }, context),
  );
  if (fee) {
    const [charged] = await driver.select<{ id: string; amount_cents: number }>(
      `SELECT id, amount_cents FROM transactions WHERE transfer_pair_id = ? AND account_id = ?
             AND amount_cents < 0`,
      [pairId ?? '', fee.account_id],
    );
    statements.push(...softDeleteRow('transactions', fee.id, context));
    if (charged) {
      statements.push(
        ...updateRow(
          'transactions',
          charged.id,
          { amount_cents: charged.amount_cents + fee.amount_cents },
          context,
        ),
      );
    }
  }
  return statements;
}

export type RowRow = {
  id: string;
  batch_id: string;
  line: number;
  occurred_on: string;
  amount_cents: number;
  raw_description: string;
  merchant_key: string;
  external_id: string | null;
  dedupe_hash: string;
  duplicate_of: string | null;
  suggested_category_id: string | null;
  suggestion_source: SuggestionSource | null;
  suggestion_detail: string | null;
  suggested_rule_id: string | null;
  final_category_id: string | null;
  final_splits_json: string | null;
  final_tag_ids_json: string | null;
  final_description: string;
  final_account_id: string | null;
  status: ImportRowStatus;
  transaction_id: string | null;
  suggested_move: KnownMove | null;
  suggested_own_transfer: OwnTransferDirection | null;
  brought_transfer_account_id: string | null;
  final_transfer_account_id: string | null;
  final_excluded: number;
  planned_id: string | null;
  planned_accepted: number;
  own_line_id: string | null;
};

type SavedLine = { amount_cents: number; raw_description: string | null };

// Nubank gives a purchase abroad and its IOF the same external id.
export function isSameLine(saved: SavedLine, amountCents: Cents, rawDescription: string): boolean {
  return (
    saved.amount_cents === amountCents ||
    saved.raw_description === null ||
    saved.raw_description === rawDescription
  );
}

export const sharedRowColumns = `planned_id, planned_accepted, final_category_id, final_description,
  final_tag_ids_json, final_splits_json, final_excluded, final_transfer_account_id,
  brought_by_batch_id, brought_transfer_account_id`;

// planned_accepted: the entry went back to its account when the statement moved to another.
export const setAside = 2;

export type StoredLine = {
  id: string;
  account_id: string;
  category_id: string | null;
  occurred_on: string;
  amount_cents: number;
  description: string;
  raw_description: string | null;
  merchant_key: string | null;
  notes: string | null;
  source: string;
  import_batch_id: string | null;
  external_id: string | null;
  dedupe_hash: string | null;
  transfer_pair_id: string | null;
  recurrence_id: string | null;
  excluded: number;
};

export async function withManualDuplicates(
  driver: SqlDriver,
  input: { accountId: string; lines: readonly DatedAmount[]; besides?: readonly string[] },
  isTransfer: (index: number) => boolean,
  known: readonly (string | null)[],
): Promise<(string | null)[]> {
  const open = input.lines.flatMap((line, index) =>
    known[index] ? [] : [{ ...line, isTransfer: isTransfer(index) }],
  );
  if (open.length === 0) {
    return [...known];
  }
  const dates = open.map((line) => line.occurredOn).sort();
  const manual = await driver.select<{
    id: string;
    occurred_on: string;
    amount_cents: number;
    transfer_pair_id: string | null;
  }>(
    `SELECT id, occurred_on, amount_cents, transfer_pair_id FROM transactions
     WHERE account_id = ? AND deleted_at IS NULL AND source <> 'import'
       AND external_id IS NULL AND occurred_on BETWEEN ? AND ?
     ORDER BY occurred_on, id`,
    [
      input.accountId,
      addDays(dates[0] ?? '', -transferWindowDays),
      addDays(dates.at(-1) ?? '', transferWindowDays),
    ],
  );
  const matches = matchManualDuplicates(
    open,
    manual
      .filter((row) => !input.besides?.includes(row.id))
      .map((row) => ({
        id: row.id,
        occurredOn: row.occurred_on,
        amountCents: row.amount_cents,
        isStandIn: row.transfer_pair_id !== null,
      })),
  );
  let next = 0;
  return known.map((id) => id ?? matches[next++] ?? null);
}

export async function rowsOf(driver: SqlDriver, batchId: string): Promise<RowRow[]> {
  return driver.select<RowRow>(
    'SELECT * FROM import_rows WHERE batch_id = ? ORDER BY occurred_on DESC, line',
    [batchId],
  );
}

export function memoryDeltas(
  rows: readonly { merchant_key: string; final_category_id: string | null }[],
): Map<string, { merchantKey: string; categoryId: string; count: number }> {
  const deltas = new Map<string, { merchantKey: string; categoryId: string; count: number }>();
  for (const row of rows) {
    if (!row.merchant_key || !row.final_category_id) {
      continue;
    }
    const key = `${row.merchant_key}|${row.final_category_id}`;
    const current = deltas.get(key) ?? {
      merchantKey: row.merchant_key,
      categoryId: row.final_category_id,
      count: 0,
    };
    current.count += 1;
    deltas.set(key, current);
  }
  return deltas;
}

// Imported lines as the bank wrote them. The date and amount can be corrected by hand, and only
// the device that imported a statement knows its bank and what the file said.
export const bankLines = `bank_lines AS MATERIALIZED (
  SELECT t.id, t.account_id, t.import_batch_id, t.transfer_pair_id, t.raw_description,
         COALESCE(t.external_id, '') AS external_id, b.parser_id,
         COALESCE(r.occurred_on, t.occurred_on) AS occurred_on,
         COALESCE(r.amount_cents, t.amount_cents) AS amount_cents
  FROM transactions t
  LEFT JOIN import_rows r ON r.transaction_id = t.id
  LEFT JOIN import_batches b ON b.id = t.import_batch_id
  WHERE t.deleted_at IS NULL AND t.source = 'import')`;

// The same line of the same bank's statement, saved in another account with its other side.
export const isTwin = (line: string, statement: string) => `twin.transfer_pair_id IS NOT NULL
  AND twin.account_id <> ${statement}.account_id
  AND twin.raw_description = ${line}.raw_description
  AND twin.external_id = COALESCE(${line}.external_id, '')
  AND twin.occurred_on = ${line}.occurred_on AND twin.amount_cents = ${line}.amount_cents
  AND COALESCE(twin.parser_id = ${statement}.parser_id, 1)`;
