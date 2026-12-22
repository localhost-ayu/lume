import { applySplitTemplate, splitTemplate, dedupeHashes, dedupeKey, groupBy } from '@lume/core';
import type { SqlDriver, Statement } from '../driver';
import type { RepositoryDeps } from '../store';
import { insertRow, restoreRow, softDeleteRow, updateRow, type WriteContext } from '../sync';
import {
  feeOf,
  isSameLine,
  rowsOf,
  setAside,
  sharedRowColumns,
  unpairStatements,
  withManualDuplicates,
  type RowRow,
  type StoredLine,
} from './importRows';

type Place = { accountId: string; hash: string | null };
type Claim = RowRow & { is_confirmed: number };
type PlannedEntry = { id: string; account_id: string; deleted_at: string | null };
type MovedRow = {
  row: RowRow | undefined;
  saved: StoredLine | undefined;
  heir: Claim | undefined;
  lenderPlannedId: string | null;
};

// landed: rows whose line is now in the new account and may be an entry typed there by hand.
type Moved = {
  statements: Statement[];
  gained: RowRow[];
  lost: RowRow[];
  landed: RowRow[];
  taken: Set<string | null>;
};

export async function copyStatements(
  { driver, context }: Pick<RepositoryDeps, 'driver' | 'context'>,
  id: string,
  line: StoredLine,
  row: RowRow,
  place: Place & { besidesId?: string },
): Promise<Statement[]> {
  const details = [
    ['transaction_splits', 'transaction_id', ['category_id', 'amount_cents']],
    ['transaction_tags', 'transaction_id', ['tag_id']],
    ['custom_field_values', 'entity_id', ['field_id', 'value']],
  ] as const;
  const statements = insertRow(
    'transactions',
    {
      id,
      account_id: place.accountId,
      category_id: line.category_id,
      excluded: line.excluded,
      occurred_on: row.occurred_on,
      amount_cents: row.amount_cents,
      description: line.description,
      raw_description: row.raw_description,
      merchant_key: row.merchant_key || null,
      notes: line.notes,
      source: 'import',
      import_batch_id: row.batch_id,
      external_id: row.external_id,
      dedupe_hash: place.hash,
      recurrence_id: line.recurrence_id,
    },
    context,
  );
  for (const [table, owner, columns] of details) {
    const read = (ownerId: string | undefined) =>
      driver.select(
        `SELECT ${columns.join(', ')} FROM ${table}
         WHERE ${owner} = ? AND deleted_at IS NULL ORDER BY id`,
        [ownerId ?? null],
      );
    let items = await read(line.id);
    if (items.length === 0 && !(table === 'transaction_splits' && line.category_id)) {
      items = await read(place.besidesId);
    }
    if (table === 'transaction_splits' && line.amount_cents !== row.amount_cents) {
      const parts = items.map((item) => ({ categoryId: '', cents: Number(item['amount_cents']) }));
      const shares = applySplitTemplate(splitTemplate(parts), row.amount_cents);
      items = items.map((item, index) => ({ ...item, amount_cents: shares[index] ?? 0 }));
    }
    statements.push(
      ...items.flatMap((item) =>
        insertRow(table, { ...item, id: context.newId(), [owner]: id }, context),
      ),
    );
  }
  return statements;
}

function placeRow(id: string, row: RowRow): Statement {
  return {
    sql: `UPDATE import_rows SET status = 'new', duplicate_of = NULL, transaction_id = ?,
            own_line_id = NULL WHERE id = ?`,
    params: [id, row.id],
  };
}

// What the account shows, with the fee its transfer may have split from the amount.
export async function shownRow(driver: SqlDriver, line: StoredLine, row: RowRow): Promise<RowRow> {
  const fee = await feeOf(driver, line.transfer_pair_id);
  const feeCents = fee?.account_id === line.account_id ? fee.amount_cents : 0;
  return { ...row, occurred_on: line.occurred_on, amount_cents: line.amount_cents + feeCents };
}

async function giveCopy(deps: RepositoryDeps, line: StoredLine, row: RowRow, place: Place) {
  const id = deps.context.newId();
  const statements = [
    ...(await copyStatements(deps, id, line, await shownRow(deps.driver, line, row), place)),
    placeRow(id, row),
    askForOtherSide(row),
  ];
  return { id, statements };
}

// The line has no other side yet, so its transfer waits to be asked about.
function askForOtherSide(row: RowRow): Statement {
  return {
    sql: `UPDATE import_rows SET brought_by_batch_id = batch_id,
            brought_transfer_account_id = final_transfer_account_id,
            final_transfer_account_id = NULL
          WHERE id = ? AND final_transfer_account_id IS NOT NULL`,
    params: [row.id],
  };
}

// The line this row had before it joined another one, or a copy of the one it shares.
async function giveLine(
  deps: RepositoryDeps,
  line: StoredLine,
  row: RowRow,
  place: Place,
): Promise<Statement[]> {
  const { driver, context } = deps;
  const [own] = await driver.select<StoredLine>(
    'SELECT * FROM transactions WHERE id = ? AND deleted_at IS NOT NULL',
    [row.own_line_id],
  );
  if (!own) {
    return (await giveCopy(deps, line, row, place)).statements;
  }
  const partner = own.transfer_pair_id === line.transfer_pair_id && (await partnerOf(deps, line));
  const back = { deleted_at: null, account_id: place.accountId, dedupe_hash: place.hash };
  if (!partner || partner.account_id === place.accountId) {
    return [
      ...updateRow('transactions', own.id, { ...back, transfer_pair_id: null }, context),
      placeRow(own.id, row),
      askForOtherSide(row),
    ];
  }
  return [
    ...updateRow('transactions', own.id, back, context),
    ...updateRow('transactions', line.id, { transfer_pair_id: null }, context),
    ...(partner.source !== 'import' && partner.import_batch_id === line.import_batch_id
      ? updateRow('transactions', partner.id, { import_batch_id: row.batch_id }, context)
      : []),
    placeRow(own.id, row),
  ];
}

// A planned entry stays away only while its account has a line that stands for it.
function plannedStatements(
  { row, saved, heir, lenderPlannedId }: MovedRow,
  entries: ReadonlyMap<string, PlannedEntry>,
  from: string,
  to: string,
  context: WriteContext,
): Statement[] {
  const plannedId = row?.planned_id ?? lenderPlannedId;
  const entry = entries.get(plannedId ?? '');
  if (!row || !entry) {
    return [];
  }
  const link = (rowId: string, accepted: number): Statement => ({
    sql: 'UPDATE import_rows SET planned_id = ?, planned_accepted = ? WHERE id = ?',
    params: [entry.id, accepted, rowId],
  });
  if (entry.account_id === to) {
    return row.planned_accepted === setAside && !entry.deleted_at && !saved
      ? [...softDeleteRow('transactions', entry.id, context), link(row.id, 1)]
      : [];
  }
  const isAccepted = row.planned_accepted === 1;
  const statements = isAccepted || lenderPlannedId ? [link(row.id, setAside)] : [];
  if (entry.account_id !== from || lenderPlannedId) {
    return statements;
  }
  if (heir) {
    return [...statements, link(heir.id, row.planned_accepted)];
  }
  return isAccepted
    ? [...statements, ...restoreRow('transactions', entry.id, context)]
    : statements;
}

// Each statement keeps its lines in its own account, even the ones two of them share.
export async function moveLines(
  deps: RepositoryDeps,
  batchId: string,
  from: string,
  to: string,
  moving: readonly StoredLine[],
): Promise<Moved> {
  const { driver, context } = deps;
  const statements: Statement[] = [];
  const gained: RowRow[] = [];
  const lost: RowRow[] = [];
  const moved: MovedRow[] = [];
  const landed: RowRow[] = [];
  const ownRows = await rowsOf(driver, batchId);
  const rowByLine = new Map(ownRows.map((row) => [row.transaction_id, row]));
  const shared = await driver.select<StoredLine & { lender_planned_id: string | null }>(
    `SELECT DISTINCT t.*, (
       SELECT planned_id FROM import_rows WHERE transaction_id = t.id AND planned_accepted = 1
     ) AS lender_planned_id
     FROM import_rows r
     JOIN transactions t ON t.id = r.duplicate_of AND t.deleted_at IS NULL
     WHERE r.batch_id = ? AND r.status = 'duplicate' AND r.transaction_id IS NULL
       AND t.account_id = ?`,
    [batchId, from],
  );
  const sharedById = new Map(shared.map((line) => [line.id, line]));
  const claims = await driver.select<Claim>(
    `SELECT r.*, b.status = 'committed' AS is_confirmed FROM import_rows r
     JOIN import_batches b ON b.id = r.batch_id AND b.status IN ('committed', 'staged')
     JOIN transactions t ON t.id = r.duplicate_of AND t.deleted_at IS NULL
     WHERE t.import_batch_id = ? AND t.account_id = ? AND r.batch_id <> ?
       AND r.status = 'duplicate' AND r.transaction_id IS NULL
       AND COALESCE(r.final_account_id, b.account_id) = ?
     ORDER BY is_confirmed DESC, b.committed_at, r.line`,
    [batchId, from, batchId, from],
  );
  const claimsOf = groupBy(claims, (row) => row.duplicate_of ?? '');
  const plannedIds = [
    ...ownRows.map((row) => row.planned_id),
    ...shared.map((line) => line.lender_planned_id),
  ].filter((id) => id !== null);
  const entries = new Map(
    (
      await driver.select<PlannedEntry>(
        `SELECT id, account_id, deleted_at FROM transactions
         WHERE id IN (${plannedIds.map(() => '?').join(', ') || "''"})`,
        plannedIds,
      )
    ).map((entry) => [entry.id, entry]),
  );
  const there = await driver.select<StoredLine>(
    'SELECT * FROM transactions WHERE account_id = ? AND deleted_at IS NULL',
    [to],
  );
  const items = [
    ...moving.map((line) => ({ line, row: rowByLine.get(line.id), lender: null })),
    ...ownRows.flatMap((row) => {
      const lender = row.status === 'duplicate' ? sharedById.get(row.duplicate_of ?? '') : null;
      return lender && !row.transaction_id ? [{ line: lender, row, lender }] : [];
    }),
  ];
  const lines = items.map(({ line, row }) => ({
    accountId: to,
    occurredOn: row?.occurred_on ?? line.occurred_on,
    amountCents: row?.amount_cents ?? line.amount_cents,
    merchantKey: dedupeKey(row?.raw_description ?? line.raw_description ?? line.merchant_key ?? ''),
  }));
  const hashes = dedupeHashes(lines);
  const thereById = new Map(there.map((line) => [line.id, line]));
  const byExternalId = groupBy(there, (line) => line.external_id ?? '');
  const byHash = new Map(there.map((line) => [line.dedupe_hash, line.id]));
  const savedIds = await withManualDuplicates(
    driver,
    {
      accountId: to,
      lines,
      besides: [
        ...plannedIds,
        ...there.filter((line) => line.import_batch_id === batchId).map((line) => line.id),
      ],
    },
    (index) => !!items[index]?.row?.suggested_own_transfer || !!items[index]?.row?.suggested_move,
    items.map(({ row }, index) =>
      row?.external_id
        ? (byExternalId
            .get(row.external_id)
            ?.find((other) => isSameLine(other, row.amount_cents, row.raw_description))?.id ?? null)
        : (byHash.get(hashes[index] ?? '') ?? null),
    ),
  );
  const isOpen = (row: RowRow, line: StoredLine, lenderPlannedId: string | null) => {
    const isSettled = row.planned_accepted === 1 || row.planned_accepted === setAside;
    const isTransfer = line.transfer_pair_id || row.suggested_own_transfer || row.suggested_move;
    const isLinkedHere = entries.get(row.planned_id ?? '')?.account_id === to;
    return !lenderPlannedId && !isSettled && !isTransfer && !isLinkedHere;
  };
  for (const [index, { line, row, lender }] of items.entries()) {
    const hash = hashes[index] ?? null;
    const saved = thereById.get(savedIds[index] ?? '');
    if (row && !saved && isOpen(row, line, lender?.lender_planned_id ?? null)) {
      landed.push(row);
    }
    if (row) {
      statements.push({
        sql: 'UPDATE import_rows SET dedupe_hash = ? WHERE id = ?',
        params: [hash, row.id],
      });
    }
    if (lender && row) {
      moved.push({ row, saved, heir: undefined, lenderPlannedId: lender.lender_planned_id });
      if (saved) {
        statements.push({
          sql: 'UPDATE import_rows SET duplicate_of = ? WHERE id = ?',
          params: [saved.id, row.id],
        });
      } else {
        statements.push(...(await giveLine(deps, line, row, { accountId: to, hash })));
        gained.push(row);
      }
      continue;
    }
    const waiting = claimsOf.get(line.id) ?? [];
    const heir = waiting[0]?.is_confirmed ? waiting[0] : undefined;
    moved.push({ row, saved, heir, lenderPlannedId: null });
    if (heir) {
      const given = await giveCopy(deps, line, heir, { accountId: from, hash: heir.dedupe_hash });
      gained.push(heir);
      statements.push(...given.statements, {
        sql: `UPDATE import_rows SET duplicate_of = ?
              WHERE duplicate_of = ? AND batch_id <> ? AND status = 'duplicate'`,
        params: [given.id, line.id, batchId],
      });
    } else {
      statements.push(
        ...waiting.flatMap((claim) => [
          {
            sql: `UPDATE import_rows SET (${sharedRowColumns}) = (
                    SELECT ${sharedRowColumns} FROM import_rows WHERE id = ?)
                  WHERE id = ? AND ? IS NOT NULL`,
            params: [row?.id ?? null, claim.id, row?.id ?? null],
          },
          {
            sql: `UPDATE import_rows SET status = 'new', duplicate_of = NULL WHERE id = ?`,
            params: [claim.id],
          },
        ]),
      );
    }
    if (saved && row) {
      lost.push(row);
      statements.push(...(await joinSaved(deps, line, saved, batchId, to)), {
        sql: `UPDATE import_rows SET status = 'duplicate', duplicate_of = ?, own_line_id = ?,
                transaction_id = NULL
              WHERE id = ?`,
        params: [saved.id, line.id, row.id],
      });
      continue;
    }
    statements.push(
      ...(await leaveAccount(deps, line, to)).statements,
      ...updateRow('transactions', line.id, { account_id: to, dedupe_hash: hash }, context),
    );
  }
  statements.push(...moved.flatMap((item) => plannedStatements(item, entries, from, to, context)));
  return { statements, gained, lost, landed, taken: new Set([...savedIds, ...plannedIds]) };
}

// A fee goes along with its line. In the account of its other side, a line is no transfer.
export async function leaveAccount(deps: RepositoryDeps, line: StoredLine, to: string) {
  const { driver, context } = deps;
  const partner = await partnerOf(deps, line);
  const fee = await feeOf(driver, line.transfer_pair_id);
  const ownFee = fee?.account_id === line.account_id ? fee : undefined;
  if (partner?.account_id !== to) {
    const statements = ownFee
      ? updateRow('transactions', ownFee.id, { account_id: to }, context)
      : [];
    return { statements, returnedCents: 0 };
  }
  const statements = await unpairStatements(deps, line.id);
  if (partner.is_stand_in) {
    statements.push(...softDeleteRow('transactions', partner.id, context));
  }
  return { statements, returnedCents: ownFee?.amount_cents ?? 0 };
}

// is_stand_in: made by the app for this line, and no statement has it as a line of its own.
async function partnerOf({ driver }: RepositoryDeps, line: StoredLine) {
  const [partner] = line.transfer_pair_id
    ? await driver.select<
        Pick<StoredLine, 'id' | 'account_id' | 'source' | 'import_batch_id'> & {
          is_stand_in: number | null;
        }
      >(
        `SELECT id, account_id, source, import_batch_id,
                source <> 'import' AND (id = transfer_pair_id OR import_batch_id = ?)
                  AND NOT EXISTS (SELECT 1 FROM import_rows r
                                  WHERE r.duplicate_of = t.id AND r.status = 'duplicate')
                  AS is_stand_in
         FROM transactions t
         WHERE transfer_pair_id = ? AND id <> ? AND deleted_at IS NULL`,
        [line.import_batch_id, line.transfer_pair_id, line.id],
      )
    : [];
  return partner;
}

// The account already has this line, so that one stays and takes the other side of its transfer.
async function joinSaved(
  deps: RepositoryDeps,
  line: StoredLine,
  saved: StoredLine,
  batchId: string,
  to: string,
): Promise<Statement[]> {
  const { context } = deps;
  const partner = await partnerOf(deps, line);
  const statements: Statement[] = [];
  const isOurs = partner?.import_batch_id === batchId;
  const fee = await feeOf(deps.driver, line.transfer_pair_id);
  if (fee?.account_id === line.account_id) {
    statements.push(...(await unpairStatements(deps, line.id)));
  } else if (partner && !saved.transfer_pair_id && partner.account_id !== to) {
    statements.push(
      ...updateRow('transactions', saved.id, { transfer_pair_id: line.transfer_pair_id }, context),
      ...(isOurs && saved.import_batch_id
        ? updateRow('transactions', partner.id, { import_batch_id: saved.import_batch_id }, context)
        : []),
    );
  } else if (partner?.is_stand_in) {
    statements.push(...softDeleteRow('transactions', partner.id, context));
  } else if (partner) {
    statements.push(...(await unpairStatements(deps, line.id)));
  }
  return [...statements, ...softDeleteRow('transactions', line.id, context)];
}
