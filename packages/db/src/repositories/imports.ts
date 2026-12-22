import {
  addDays,
  applySplitTemplate,
  counterpartBank,
  daysBetween,
  dedupeHashes,
  dedupeKey,
  friendlyDescription,
  groupBy,
  isInRange,
  knownMove,
  matchManualDuplicates,
  matchPlanned,
  merchantKey,
  ownTransferDirection,
  plannedWindowDays,
  proposeLearnedRules,
  sameInstitution,
  splitProblem,
  splitTemplate,
  suggestForRow,
  transferWindowDays,
  type Cents,
  type DatedAmount,
  type DateRange,
  type IsoDate,
  type KnownMove,
  type LineFingerprint,
  type OwnTransferDirection,
  type RuleProposal,
  type SplitPart,
  type SuggestionSource,
} from '@lume/core';
import type { SqlDriver, SqlValue, Statement } from '../driver';
import type { RepositoryDeps } from '../store';
import {
  insertRow,
  merchantMemoryStatements,
  restoreRow,
  settingStatements,
  softDeleteRow,
  updateRow,
  type WriteContext,
} from '../sync';
import { balanceChecksRepository } from './balanceChecks';
import { categoriesRepository } from './categories';
import { linkToRecurrences } from './recurrences';
import { rulesRepository } from './rules';
import { settingsRepository } from './settings';

export type StatementLine = {
  line: number;
  occurredOn: IsoDate;
  amountCents: Cents;
  rawDescription: string;
  externalId: string | null;
};

export type ImportIssue = {
  line: number;
  reason: string;
  content: string;
};

export type StatementFacts = {
  period: DateRange | null;
  balance: { cents: Cents; on: IsoDate } | null;
  openingCents: Cents | null;
};

export type StageInput = {
  accountId: string;
  parserId: string;
  fileName: string;
  fileHash: string;
  lines: readonly StatementLine[];
  issues: readonly ImportIssue[];
  statement?: StatementFacts;
  ownNames?: readonly string[];
  joinsTotal?: boolean;
};

export const newSavingsAccount = 'new:savings';
export const newCardAccount = 'new:credit_card';
export const newOtherOwnAccount = 'new:other';
const newBankPrefix = 'new:bank:';

export function newBankAccount(bank: string): string {
  return `${newBankPrefix}${bank}`;
}

export function bankOfNewAccount(target: string): string | null {
  return target.startsWith(newBankPrefix) ? target.slice(newBankPrefix.length) : null;
}

export type OwnAccount = {
  id: string;
  kind: string;
  include_in_total: number;
  institution: string | null;
};

export function ownTransferAccount(
  accounts: readonly OwnAccount[],
  besides: string,
  bank: string | null,
): string | null {
  const others = accounts.filter(
    (account) => account.kind === 'checking' && account.id !== besides,
  );
  if (bank) {
    return others.find((account) => sameInstitution(account.institution, bank))?.id ?? null;
  }
  return (
    others.find((account) => account.include_in_total === 0 && !account.institution)?.id ?? null
  );
}

export function openOwnAccounts(driver: SqlDriver): Promise<OwnAccount[]> {
  return driver.select<OwnAccount>(
    `SELECT id, kind, include_in_total, institution FROM accounts
     WHERE deleted_at IS NULL AND archived_at IS NULL
     ORDER BY created_at`,
  );
}

export function existingTarget(
  accounts: readonly OwnAccount[],
  target: string,
  besides: string,
): string | null {
  if (!target.startsWith('new:')) {
    return target;
  }
  if (target === newSavingsAccount || target === newCardAccount) {
    const kind = target === newSavingsAccount ? 'savings' : 'credit_card';
    return accounts.find((account) => account.kind === kind && account.id !== besides)?.id ?? null;
  }
  return ownTransferAccount(accounts, besides, bankOfNewAccount(target));
}

export function newAccountStatements(
  id: string,
  target: string,
  names: NewAccountNames,
  context: WriteContext,
): Statement[] {
  const bank = bankOfNewAccount(target);
  const isSavings = target === newSavingsAccount;
  const isCard = target === newCardAccount;
  return insertRow(
    'accounts',
    {
      id,
      name: isSavings
        ? names.savings
        : isCard
          ? names.creditCard
          : bank
            ? (names.checking ?? defaultCheckingName)
            : (names.otherOwn ?? defaultOtherOwnName),
      institution: bank,
      kind: isSavings ? 'savings' : isCard ? 'credit_card' : 'checking',
      include_in_total: isSavings || isCard ? 1 : 0,
      currency: 'BRL',
      color: null,
      icon: null,
    },
    context,
  );
}

export const feeExternalId = (pairId: string) => `fee:${pairId}`;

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
  const [fee] = pairId
    ? await driver.select<{ id: string; account_id: string; amount_cents: number }>(
        `SELECT id, account_id, amount_cents FROM transactions
             WHERE external_id = ? AND deleted_at IS NULL`,
        [feeExternalId(pairId)],
      )
    : [];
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

export type AccountStatements = {
  accountId: string;
  periods: DateRange[];
  bank: { cents: Cents; on: IsoDate } | null;
  statementOpeningCents: Cents | null;
  earlierBillPaymentCents: Cents | null;
};

export type ImportBatchStatus = 'staged' | 'committed' | 'discarded';
export type ImportRowStatus = 'new' | 'duplicate' | 'ignored';

export type ImportBatch = {
  id: string;
  accountId: string;
  parserId: string;
  fileName: string;
  fileHash: string;
  status: ImportBatchStatus;
  issues: ImportIssue[];
  createdAt: string;
  committedAt: string | null;
  rowCount: number;
  period: DateRange | null;
  bank: { cents: Cents; on: IsoDate } | null;
};

export type ImportSuggestion = {
  categoryId: string;
  source: SuggestionSource;
  detail: string;
};

export type ImportRow = {
  id: string;
  batchId: string;
  line: number;
  occurredOn: IsoDate;
  amountCents: Cents;
  rawDescription: string;
  merchantKey: string;
  externalId: string | null;
  duplicateOf: string | null;
  suggestion: ImportSuggestion | null;
  categoryId: string | null;
  splits: SplitPart[];
  tagIds: string[];
  description: string;
  accountId: string | null;
  status: ImportRowStatus;
  transactionId: string | null;
  move: KnownMove | null;
  ownTransfer: OwnTransferDirection | null;
  transferAccountId: string | null;
  excluded: boolean;
  planned: ImportPlanned | null;
};

export type ImportPlanned = {
  id: string;
  accepted: boolean;
  description: string;
  occurredOn: IsoDate;
  amountCents: Cents;
};

export type ImportRowPatch = {
  categoryId?: string | null;
  accountId?: string | null;
  description?: string;
  status?: ImportRowStatus;
  transferAccountId?: string | null;
  excluded?: boolean;
};

type BatchRow = {
  id: string;
  account_id: string;
  parser_id: string;
  file_name: string;
  file_hash: string;
  status: ImportBatchStatus;
  issues_json: string;
  created_at: string;
  committed_at: string | null;
  row_count: number;
  period_start: string | null;
  period_end: string | null;
  bank_balance_cents: number | null;
  bank_balance_on: string | null;
};

type RowRow = {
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
};

function toBatch(row: BatchRow): ImportBatch {
  return {
    id: row.id,
    accountId: row.account_id,
    parserId: row.parser_id,
    fileName: row.file_name,
    fileHash: row.file_hash,
    status: row.status,
    issues: JSON.parse(row.issues_json) as ImportIssue[],
    createdAt: row.created_at,
    committedAt: row.committed_at,
    rowCount: row.row_count,
    period:
      row.period_start && row.period_end ? { start: row.period_start, end: row.period_end } : null,
    bank:
      row.bank_balance_cents !== null && row.bank_balance_on
        ? { cents: row.bank_balance_cents, on: row.bank_balance_on }
        : null,
  };
}

function readSplits(json: string | null): SplitPart[] {
  if (!json) {
    return [];
  }
  const parsed: unknown = JSON.parse(json);
  return Array.isArray(parsed) ? (parsed as SplitPart[]) : [];
}

function readTagIds(json: string | null): string[] {
  const parsed: unknown = json ? JSON.parse(json) : [];
  return Array.isArray(parsed) ? parsed.filter((item) => typeof item === 'string') : [];
}

type PlacedRow = RowRow & { accountId: string; dedupeHash: string };

export type NewAccountNames = {
  savings: string;
  creditCard: string;
  otherOwn?: string;
  checking?: string;
};

export const defaultOtherOwnName = 'Outra conta minha';
export const defaultCheckingName = 'Conta corrente';

const defaultAccountNames: NewAccountNames = {
  savings: 'Guardado',
  creditCard: 'Cartão de crédito',
};

type SavedLine = { amount_cents: number; raw_description: string | null };

// Nubank gives a purchase abroad and its IOF the same external id.
function isSameLine(saved: SavedLine, amountCents: Cents, rawDescription: string): boolean {
  return (
    saved.amount_cents === amountCents ||
    saved.raw_description === null ||
    saved.raw_description === rawDescription
  );
}

function placeRows(rows: readonly RowRow[], batchAccountId: string): PlacedRow[] {
  const moved = rows.filter(
    (row) => row.final_account_id && row.final_account_id !== batchAccountId,
  );
  const movedHashes = new Map<string, string>();
  for (const accountId of new Set(moved.map((row) => row.final_account_id ?? ''))) {
    const group = moved.filter((row) => row.final_account_id === accountId);
    const hashes = dedupeHashes(
      group.map((row) => ({
        accountId,
        occurredOn: row.occurred_on,
        amountCents: row.amount_cents,
        merchantKey: dedupeKey(row.raw_description),
      })),
    );
    group.forEach((row, index) => movedHashes.set(row.id, hashes[index] ?? row.dedupe_hash));
  }
  return rows.map((row) => ({
    ...row,
    accountId: row.final_account_id ?? batchAccountId,
    dedupeHash: movedHashes.get(row.id) ?? row.dedupe_hash,
  }));
}

function toImportRow(row: RowRow, planned: ReadonlyMap<string, PlannedSource>): ImportRow {
  const source = planned.get(row.planned_id ?? '');
  return {
    id: row.id,
    batchId: row.batch_id,
    line: row.line,
    occurredOn: row.occurred_on,
    amountCents: row.amount_cents,
    rawDescription: row.raw_description,
    merchantKey: row.merchant_key,
    externalId: row.external_id,
    duplicateOf: row.duplicate_of,
    suggestion:
      row.suggested_category_id && row.suggestion_source
        ? {
            categoryId: row.suggested_category_id,
            source: row.suggestion_source,
            detail: row.suggestion_detail ?? '',
          }
        : null,
    categoryId: row.final_category_id,
    splits: readSplits(row.final_splits_json),
    tagIds: readTagIds(row.final_tag_ids_json),
    description: row.final_description,
    accountId: row.final_account_id,
    status: row.status,
    transactionId: row.transaction_id,
    move: row.suggested_move,
    ownTransfer: row.suggested_own_transfer ?? null,
    transferAccountId: row.final_transfer_account_id,
    excluded: row.final_excluded !== 0,
    planned: source
      ? {
          id: source.id,
          accepted: row.planned_accepted === 1,
          description: source.description,
          occurredOn: source.occurred_on,
          amountCents: source.amount_cents,
        }
      : null,
  };
}

type FreeLine = DatedAmount & { accountId?: string; isOwn: boolean };

// Someone else's line of the same value only counts when it is a day away at most.
function takeOpposite<T extends FreeLine>(
  free: T[],
  line: DatedAmount,
  accountId: string | null = null,
): T | null {
  const distance = (row: T) => Math.abs(daysBetween(row.occurredOn, line.occurredOn));
  const [best] = free
    .filter(
      (row) =>
        row.amountCents === -line.amountCents &&
        (accountId === null || row.accountId === accountId) &&
        distance(row) <= (row.isOwn ? transferWindowDays : 1),
    )
    .sort((a, b) => Number(b.isOwn) - Number(a.isOwn) || distance(a) - distance(b));
  if (best) {
    free.splice(free.indexOf(best), 1);
  }
  return best ?? null;
}

type PlannedSource = {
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

function plannedFinals(source: PlannedSource, amountCents: Cents) {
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

const batchColumns = `b.id, b.account_id, b.parser_id, b.file_name, b.file_hash, b.status,
  b.issues_json, b.created_at, b.committed_at, b.period_start, b.period_end,
  b.bank_balance_cents, b.bank_balance_on,
  (SELECT COUNT(*) FROM import_rows r WHERE r.batch_id = b.id) AS row_count`;

const dismissedProposalsKey = 'import.dismissedRuleProposals';

function proposalKey(proposal: Pick<RuleProposal, 'merchantKey' | 'categoryId'>): string {
  return `${proposal.merchantKey}|${proposal.categoryId}`;
}

function countBy(keys: string[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const key of keys) {
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return counts;
}

function memoryDeltas(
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

const sharedRowColumns = `planned_id, planned_accepted, final_category_id, final_description,
  final_tag_ids_json, final_splits_json, final_excluded, final_transfer_account_id,
  brought_by_batch_id, brought_transfer_account_id`;

// planned_accepted: the entry went back to its account when the statement moved to another.
const setAside = 2;

type StoredLine = {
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

type LiveRow = { id: string; source: string; transfer_pair_id: string | null };

export function importsRepository(deps: RepositoryDeps) {
  const { driver, context, write } = deps;
  const categories = categoriesRepository(deps);
  const rules = rulesRepository(deps);
  const settings = settingsRepository(deps);
  const balanceChecks = balanceChecksRepository(deps);

  async function ruleHitStatements(gained: readonly RowRow[], lost: readonly RowRow[]) {
    const acceptedIn = (rows: readonly RowRow[]) =>
      countBy(
        rows
          .filter(
            (row) => row.suggested_rule_id && row.final_category_id === row.suggested_category_id,
          )
          .map((row) => row.suggested_rule_id ?? ''),
      );
    const plus = acceptedIn(gained);
    const minus = acceptedIn(lost);
    const ruleList = await rules.list();
    const statements: Statement[] = [];
    for (const ruleId of new Set([...plus.keys(), ...minus.keys()])) {
      const rule = ruleList.find((candidate) => candidate.id === ruleId);
      const change = (plus.get(ruleId) ?? 0) - (minus.get(ruleId) ?? 0);
      if (rule && change !== 0) {
        const changes = {
          hits: Math.max(0, rule.hits + change),
          ...(change > 0 ? { last_hit_at: context.now() } : {}),
        };
        statements.push(...updateRow('category_rules', ruleId, changes, context));
      }
    }
    return statements;
  }

  // Statements still in review were read before this one was confirmed, so what staging
  // would now say about their transfers has to reach them too.
  async function catchUpOpenRows(confirmed: {
    batchId: string;
    accountId: string;
    period: DateRange | null;
    lines: readonly FreeLine[];
    standIns: readonly (DatedAmount & { id: string; accountId: string })[];
    accounts: readonly OwnAccount[];
  }): Promise<Statement[]> {
    const open = await driver.select<RowRow & { account_id: string }>(
      `SELECT r.*, COALESCE(r.final_account_id, b.account_id) AS account_id
       FROM import_rows r JOIN import_batches b ON b.id = r.batch_id
       WHERE b.status = 'staged' AND b.id <> ? AND r.status = 'new'
         AND r.duplicate_of IS NULL AND r.transaction_id IS NULL
       ORDER BY r.batch_id, r.line`,
      [confirmed.batchId],
    );
    const isOtherSide = (row: RowRow & { account_id: string }, free: FreeLine[]) =>
      row.final_transfer_account_id !== null &&
      row.account_id !== confirmed.accountId &&
      existingTarget(confirmed.accounts, row.final_transfer_account_id, row.account_id) ===
        confirmed.accountId &&
      (takeOpposite(free, { occurredOn: row.occurred_on, amountCents: row.amount_cents }) !==
        null ||
        (row.suggested_own_transfer !== null &&
          confirmed.period !== null &&
          isInRange(row.occurred_on, confirmed.period)));
    return [...groupBy(open, (row) => `${row.batch_id}|${row.account_id}`).values()].flatMap(
      (rows) => {
        const free = [...confirmed.lines];
        const matches = matchManualDuplicates(
          rows.map((row) => ({
            occurredOn: row.occurred_on,
            amountCents: row.amount_cents,
            isTransfer: row.suggested_own_transfer !== null || row.suggested_move !== null,
          })),
          confirmed.standIns
            .filter((stand) => stand.accountId === rows[0]?.account_id)
            .map((stand) => ({ ...stand, isStandIn: true })),
        );
        return rows.flatMap((row, index): Statement[] => {
          const standIn = matches[index];
          if (standIn) {
            return [
              {
                sql: `UPDATE import_rows SET status = 'duplicate', duplicate_of = ? WHERE id = ?`,
                params: [standIn, row.id],
              },
            ];
          }
          return isOtherSide(row, free)
            ? [
                {
                  sql: `UPDATE import_rows SET final_transfer_account_id = NULL,
                          brought_transfer_account_id = final_transfer_account_id,
                          brought_by_batch_id = ?
                        WHERE id = ?`,
                  params: [confirmed.batchId, row.id],
                },
              ]
            : [];
        });
      },
    );
  }

  async function unpairedLines(besides: string) {
    const rows = await driver.select<{
      account_id: string;
      occurred_on: string;
      amount_cents: number;
      import_batch_id: string | null;
      is_own: number;
    }>(
      `SELECT account_id, occurred_on, amount_cents, import_batch_id,
              EXISTS (SELECT 1 FROM import_rows r
                      WHERE r.transaction_id = transactions.id
                        AND (r.suggested_own_transfer IS NOT NULL OR r.suggested_move IS NOT NULL))
                AS is_own
       FROM transactions
       WHERE deleted_at IS NULL AND transfer_pair_id IS NULL AND account_id <> ?`,
      [besides],
    );
    return rows.map((row) => ({
      occurredOn: row.occurred_on,
      amountCents: row.amount_cents,
      accountId: row.account_id,
      batchId: row.import_batch_id,
      isOwn: !!row.is_own,
    }));
  }

  async function copyLine(
    line: StoredLine,
    row: RowRow,
    place: { accountId: string; hash: string | null },
  ): Promise<{ id: string; statements: Statement[] }> {
    const id = context.newId();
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
      const items = await driver.select(
        `SELECT ${columns.join(', ')} FROM ${table} WHERE ${owner} = ? AND deleted_at IS NULL`,
        [line.id],
      );
      statements.push(
        ...items.flatMap((item) =>
          insertRow(table, { ...item, id: context.newId(), [owner]: id }, context),
        ),
      );
    }
    // The copy has no other side yet, so its transfer waits to be asked about.
    statements.push({
      sql: `UPDATE import_rows SET status = 'new', duplicate_of = NULL, transaction_id = ?,
              brought_by_batch_id = CASE WHEN final_transfer_account_id IS NULL
                THEN brought_by_batch_id ELSE batch_id END,
              brought_transfer_account_id =
                COALESCE(final_transfer_account_id, brought_transfer_account_id),
              final_transfer_account_id = NULL
            WHERE id = ?`,
      params: [id, row.id],
    });
    return { id, statements };
  }

  // Each statement keeps its lines in its own account, even the ones two of them share.
  async function moveLines(
    batchId: string,
    from: string,
    to: string,
    moving: readonly StoredLine[],
  ): Promise<{ statements: Statement[]; gained: RowRow[]; lost: RowRow[] }> {
    const statements: Statement[] = [];
    const gained: RowRow[] = [];
    const lost: RowRow[] = [];
    const ownRows = await rowsOf(batchId);
    const rowByLine = new Map(ownRows.map((row) => [row.transaction_id, row]));
    const shared = await driver.select<StoredLine>(
      `SELECT DISTINCT t.* FROM import_rows r
       JOIN transactions t ON t.id = r.duplicate_of AND t.deleted_at IS NULL
       WHERE r.batch_id = ? AND r.status = 'duplicate' AND r.transaction_id IS NULL
         AND t.account_id = ?`,
      [batchId, from],
    );
    const sharedById = new Map(shared.map((line) => [line.id, line]));
    const borrowed = ownRows.flatMap((row) => {
      const line = row.status === 'duplicate' ? sharedById.get(row.duplicate_of ?? '') : undefined;
      return line && !row.transaction_id ? [{ line, row }] : [];
    });
    const claims = await driver.select<RowRow & { is_confirmed: number }>(
      `SELECT r.*, b.status = 'committed' AS is_confirmed FROM import_rows r
       JOIN import_batches b ON b.id = r.batch_id AND b.status IN ('committed', 'staged')
       JOIN transactions t ON t.id = r.duplicate_of AND t.deleted_at IS NULL
       WHERE t.import_batch_id = ? AND t.account_id = ? AND r.batch_id <> ?
         AND r.status = 'duplicate' AND r.transaction_id IS NULL
         AND COALESCE(r.final_account_id, b.account_id) = ?
       ORDER BY is_confirmed DESC, b.committed_at, r.line`,
      [batchId, from, batchId, from],
    );
    const plannedIds = ownRows.flatMap((row) => (row.planned_id ? [row.planned_id] : []));
    const planned = new Map(
      (
        await driver.select<{ id: string; account_id: string; deleted_at: string | null }>(
          `SELECT id, account_id, deleted_at FROM transactions
           WHERE id IN (${plannedIds.map(() => '?').join(', ') || "''"})`,
          plannedIds,
        )
      ).map((entry) => [entry.id, entry]),
    );
    const claimsOf = groupBy(claims, (row) => row.duplicate_of ?? '');
    const there = await driver.select<StoredLine>(
      'SELECT * FROM transactions WHERE account_id = ? AND deleted_at IS NULL',
      [to],
    );
    const byExternalId = groupBy(there, (row) => row.external_id ?? '');
    const byHash = new Map(there.map((row) => [row.dedupe_hash, row]));
    const items = [
      ...moving.map((line) => ({ line, row: rowByLine.get(line.id), isBorrowed: false })),
      ...borrowed.map((item) => ({ ...item, isBorrowed: true })),
    ];
    const hashes = dedupeHashes(
      items.map(({ line, row }) => ({
        accountId: to,
        occurredOn: row?.occurred_on ?? line.occurred_on,
        amountCents: row?.amount_cents ?? line.amount_cents,
        merchantKey: dedupeKey(
          row?.raw_description ?? line.raw_description ?? line.merchant_key ?? '',
        ),
      })),
    );
    for (const [index, { line, row, isBorrowed }] of items.entries()) {
      const hash = hashes[index] ?? null;
      if (row) {
        statements.push({
          sql: 'UPDATE import_rows SET dedupe_hash = ? WHERE id = ?',
          params: [hash, row.id],
        });
      }
      const saved = row?.external_id
        ? byExternalId
            .get(row.external_id)
            ?.find((other) => isSameLine(other, row.amount_cents, row.raw_description))
        : byHash.get(hash);
      const entry = planned.get(row?.planned_id ?? '');
      if (
        row?.planned_accepted === setAside &&
        entry?.account_id === to &&
        !entry.deleted_at &&
        !saved
      ) {
        statements.push(...softDeleteRow('transactions', entry.id, context), {
          sql: 'UPDATE import_rows SET planned_accepted = 1 WHERE id = ?',
          params: [row.id],
        });
      }
      if (isBorrowed && row) {
        statements.push({
          sql: `UPDATE import_rows SET planned_accepted = ${setAside}
                WHERE id = ? AND planned_accepted = 1 AND ? <> ?`,
          params: [row.id, entry?.account_id ?? to, to],
        });
        statements.push({
          sql: `UPDATE import_rows SET planned_accepted = ${setAside}, planned_id = (
                  SELECT planned_id FROM import_rows WHERE transaction_id = ?)
                WHERE id = ? AND planned_id IS NULL AND EXISTS (
                  SELECT 1 FROM import_rows WHERE transaction_id = ? AND planned_accepted = 1)`,
          params: [line.id, row.id, line.id],
        });
        if (saved) {
          statements.push({
            sql: 'UPDATE import_rows SET duplicate_of = ? WHERE id = ?',
            params: [saved.id, row.id],
          });
        } else {
          statements.push(...(await copyLine(line, row, { accountId: to, hash })).statements);
          gained.push(row);
        }
        continue;
      }
      const waiting = claimsOf.get(line.id) ?? [];
      const [heir] = waiting;
      if (heir?.is_confirmed) {
        const copy = await copyLine(line, heir, { accountId: from, hash: heir.dedupe_hash });
        gained.push(heir);
        if (row?.planned_id && entry?.account_id === from) {
          statements.push(
            {
              sql: 'UPDATE import_rows SET planned_id = ?, planned_accepted = ? WHERE id = ?',
              params: [row.planned_id, row.planned_accepted, heir.id],
            },
            {
              sql: `UPDATE import_rows SET planned_accepted = ${setAside}
                    WHERE id = ? AND planned_accepted = 1`,
              params: [row.id],
            },
          );
        }
        statements.push(...copy.statements, {
          sql: `UPDATE import_rows SET duplicate_of = ?
                WHERE duplicate_of = ? AND batch_id <> ? AND status = 'duplicate'`,
          params: [copy.id, line.id, batchId],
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
      const [partner] = line.transfer_pair_id
        ? await driver.select<{ id: string; account_id: string; import_batch_id: string | null }>(
            `SELECT id, account_id, import_batch_id FROM transactions
             WHERE transfer_pair_id = ? AND id <> ? AND deleted_at IS NULL`,
            [line.transfer_pair_id, line.id],
          )
        : [];
      if (entry?.account_id === from && row?.planned_accepted === 1 && !heir?.is_confirmed) {
        statements.push(...restoreRow('transactions', entry.id, context), {
          sql: `UPDATE import_rows SET planned_accepted = ${setAside} WHERE id = ?`,
          params: [row.id],
        });
      }
      if (!saved || !row) {
        if (partner?.account_id === to) {
          statements.push(...(await unpairStatements(deps, line.id)));
        }
        statements.push(
          ...updateRow('transactions', line.id, { account_id: to, dedupe_hash: hash }, context),
        );
        continue;
      }
      if (partner && !saved.transfer_pair_id && partner.account_id !== to) {
        statements.push(
          ...updateRow(
            'transactions',
            saved.id,
            { transfer_pair_id: line.transfer_pair_id, category_id: null },
            context,
          ),
          ...(partner.import_batch_id === batchId
            ? updateRow(
                'transactions',
                partner.id,
                { import_batch_id: saved.import_batch_id },
                context,
              )
            : []),
        );
      } else if (partner?.import_batch_id === batchId) {
        statements.push(...softDeleteRow('transactions', partner.id, context));
      } else if (partner) {
        statements.push(...(await unpairStatements(deps, line.id)));
      }
      lost.push(row);
      statements.push(...softDeleteRow('transactions', line.id, context), {
        sql: `UPDATE import_rows SET status = 'duplicate', duplicate_of = ?, transaction_id = NULL
              WHERE id = ?`,
        params: [saved.id, row.id],
      });
    }
    return { statements, gained, lost };
  }

  // Lines another confirmed statement also has: undoing this one hands them over to it.
  async function handOver(batchId: string, live: readonly LiveRow[]) {
    type Heir = RowRow & { duplicate_of: string; account_id: string };
    const claims = await driver.select<Heir>(
      `SELECT r.*, COALESCE(r.final_account_id, b.account_id) AS account_id FROM import_rows r
       JOIN import_batches b ON b.id = r.batch_id AND b.status = 'committed'
       JOIN transactions t ON t.id = r.duplicate_of AND t.deleted_at IS NULL
       WHERE t.import_batch_id = ? AND r.batch_id <> ? AND r.status = 'duplicate'
         AND r.transaction_id IS NULL
       ORDER BY b.committed_at, r.line`,
      [batchId, batchId],
    );
    const heirs = new Map<string, Heir>();
    for (const claim of claims) {
      if (!heirs.has(claim.duplicate_of)) {
        heirs.set(claim.duplicate_of, claim);
      }
    }
    const statements: Statement[] = [];
    const keptIds = new Set(heirs.keys());
    for (const line of live) {
      const heir = heirs.get(line.id);
      if (!heir) {
        continue;
      }
      const partner = live.find(
        (other) =>
          other.id !== line.id &&
          other.transfer_pair_id !== null &&
          other.transfer_pair_id === line.transfer_pair_id,
      );
      statements.push(
        ...updateRow(
          'transactions',
          line.id,
          {
            import_batch_id: heir.batch_id,
            account_id: heir.account_id,
            dedupe_hash: heir.dedupe_hash,
            ...(line.source === 'import'
              ? {}
              : {
                  source: 'import',
                  category_id: heir.final_category_id,
                  excluded: heir.final_excluded,
                  occurred_on: heir.occurred_on,
                  description: heir.final_description,
                  raw_description: heir.raw_description,
                  merchant_key: heir.merchant_key || null,
                  external_id: heir.external_id,
                }),
          },
          context,
        ),
        {
          sql: `UPDATE import_rows SET status = 'new', duplicate_of = NULL, transaction_id = ?
                WHERE id = ?`,
          params: [line.id, heir.id],
        },
        {
          sql: `UPDATE import_rows
                SET (planned_id, planned_accepted) = (
                  SELECT planned_id, planned_accepted FROM import_rows
                  WHERE batch_id = ? AND transaction_id = ?)
                WHERE id = ? AND EXISTS (
                  SELECT 1 FROM import_rows
                  WHERE batch_id = ? AND transaction_id = ? AND planned_id IS NOT NULL)`,
          params: [batchId, line.id, heir.id, batchId, line.id],
        },
      );
      if (!partner || heirs.has(partner.id)) {
        continue;
      }
      if (line.source === 'import') {
        keptIds.add(partner.id);
        statements.push(
          ...updateRow('transactions', partner.id, { import_batch_id: heir.batch_id }, context),
        );
      } else {
        statements.push({
          sql: `UPDATE import_rows SET brought_by_batch_id = ?,
                  brought_transfer_account_id = final_transfer_account_id,
                  final_transfer_account_id = NULL
                WHERE batch_id = ? AND transaction_id = ?`,
          params: [heir.batch_id, batchId, partner.id],
        });
      }
    }
    return { keptIds, statements, heirs: [...heirs.values()] };
  }

  // joins_total: 1 put its account in the total, 2 found the account already there.
  async function leaveTotal(batchId: string): Promise<Statement[]> {
    const [joined] = await driver.select<{ account_id: string }>(
      `SELECT account_id FROM import_batches b
       WHERE id = ? AND joins_total = 1 AND NOT EXISTS (
         SELECT 1 FROM import_batches o
         WHERE o.account_id = b.account_id AND o.id <> b.id AND o.status = 'committed')`,
      [batchId],
    );
    return joined ? updateRow('accounts', joined.account_id, { include_in_total: 0 }, context) : [];
  }

  async function plannedSources(ids: readonly string[]): Promise<Map<string, PlannedSource>> {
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

  async function plannedMatches(
    input: StageInput,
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

  async function withManualDuplicates(
    input: StageInput,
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
         AND occurred_on BETWEEN ? AND ?
       ORDER BY occurred_on, id`,
      [
        input.accountId,
        addDays(dates[0] ?? '', -transferWindowDays),
        addDays(dates.at(-1) ?? '', transferWindowDays),
      ],
    );
    const matches = matchManualDuplicates(
      open,
      manual.map((row) => ({
        id: row.id,
        occurredOn: row.occurred_on,
        amountCents: row.amount_cents,
        isStandIn: row.transfer_pair_id !== null,
      })),
    );
    let next = 0;
    return known.map((id) => id ?? matches[next++] ?? null);
  }

  async function changeTags(ids: readonly string[], change: (current: string[]) => string[]) {
    if (ids.length === 0) {
      return;
    }
    const rows = await driver.select<{ id: string; final_tag_ids_json: string | null }>(
      `SELECT id, final_tag_ids_json FROM import_rows
       WHERE transaction_id IS NULL AND id IN (${ids.map(() => '?').join(', ')})`,
      [...ids],
    );
    await write(
      rows.map((row) => {
        const next = change(readTagIds(row.final_tag_ids_json));
        return {
          sql: 'UPDATE import_rows SET final_tag_ids_json = ? WHERE id = ?',
          params: [next.length > 0 ? JSON.stringify(next) : null, row.id],
        };
      }),
    );
  }

  async function rowsOf(batchId: string): Promise<RowRow[]> {
    return driver.select<RowRow>(
      'SELECT * FROM import_rows WHERE batch_id = ? ORDER BY occurred_on DESC, line',
      [batchId],
    );
  }

  return {
    async stage(input: StageInput): Promise<string> {
      const [categoryList, ruleList, memory, heuristics, existing] = await Promise.all([
        categories.list(),
        rules.list(),
        rules.memory(),
        rules.heuristics(),
        driver.select<{
          id: string;
          external_id: string | null;
          dedupe_hash: string | null;
          amount_cents: number;
          raw_description: string | null;
        }>(
          `SELECT id, external_id, dedupe_hash, amount_cents, raw_description FROM transactions
           WHERE account_id = ? AND deleted_at IS NULL
             AND (external_id IS NOT NULL OR dedupe_hash IS NOT NULL)`,
          [input.accountId],
        ),
      ]);
      const byExternalId = groupBy(
        existing.filter((row) => row.external_id),
        (row) => row.external_id ?? '',
      );
      const accounts = await openOwnAccounts(driver);
      const ownNames = input.ownNames ?? [];
      const ownDirections = input.lines.map((line) =>
        knownMove(line.rawDescription) ? null : ownTransferDirection(line.rawDescription, ownNames),
      );
      const moves = input.lines.map((line) => knownMove(line.rawDescription));
      const isTransfer = (index: number) => !!ownDirections[index] || !!moves[index];
      const free = input.lines.some((_, index) => isTransfer(index))
        ? await unpairedLines(input.accountId)
        : [];
      const covered = ownDirections.some(Boolean)
        ? await driver.select<{
            id: string;
            account_id: string;
            period_start: string;
            period_end: string;
          }>(
            `SELECT id, account_id, period_start, period_end FROM import_batches
             WHERE status = 'committed' AND period_start IS NOT NULL AND period_end IS NOT NULL`,
          )
        : [];
      // A statement that already covers the day would have brought the other side.
      const ownKind = accounts.find((account) => account.id === input.accountId)?.kind;
      const otherSideOf = (line: StatementLine, index: number) => {
        const move = moves[index];
        const bank = counterpartBank(line.rawDescription);
        const wanted =
          move === 'savings'
            ? ownKind === 'savings'
              ? null
              : newSavingsAccount
            : move === 'cardTopUp'
              ? newCardAccount
              : !ownDirections[index]
                ? null
                : bank
                  ? newBankAccount(bank)
                  : newOtherOwnAccount;
        if (!wanted) {
          return null;
        }
        const target = existingTarget(accounts, wanted, input.accountId) ?? wanted;
        const opposite = takeOpposite(free, line, move ? target : null);
        const cover =
          opposite || move
            ? null
            : covered.find(
                (batch) =>
                  batch.account_id === target &&
                  batch.period_start <= line.occurredOn &&
                  line.occurredOn < batch.period_end,
              );
        return {
          target,
          isBrought: !!opposite || !!cover,
          batchId: opposite?.batchId ?? cover?.id ?? null,
        };
      };
      const byHash = new Map(
        existing.filter((row) => row.dedupe_hash).map((row) => [row.dedupe_hash, row.id]),
      );
      const categoryKinds = new Map(categoryList.map((category) => [category.id, category.kind]));
      const categoryIds = new Map(
        categoryList.flatMap((category) => (category.key ? [[category.key, category.id]] : [])),
      );
      const categorize = {
        rules: ruleList,
        memory,
        heuristics,
        categoryKind: (id: string) => categoryKinds.get(id),
        categoryIdByKey: (key: string) => categoryIds.get(key),
      };

      const keys = input.lines.map((line) => merchantKey(line.rawDescription));
      const hashes = dedupeHashes(
        input.lines.map((line) => ({
          accountId: input.accountId,
          occurredOn: line.occurredOn,
          amountCents: line.amountCents,
          merchantKey: dedupeKey(line.rawDescription),
        })),
      );

      const knownDuplicates = input.lines.map((line, index) =>
        line.externalId
          ? (byExternalId
              .get(line.externalId)
              ?.find((saved) => isSameLine(saved, line.amountCents, line.rawDescription))?.id ??
            null)
          : (byHash.get(hashes[index] ?? '') ?? null),
      );
      const duplicates = await withManualDuplicates(input, isTransfer, knownDuplicates);
      const planned = await plannedMatches(
        input,
        (index) =>
          !duplicates[index] &&
          !ownDirections[index] &&
          !knownMove(input.lines[index]?.rawDescription ?? ''),
        new Set(duplicates),
      );
      const plannedById = await plannedSources([...planned.values()].map((match) => match.id));

      const batchId = context.newId();
      const statements: Statement[] = [
        {
          sql: `INSERT INTO import_batches
                (id, account_id, parser_id, file_name, file_hash, status, issues_json, created_at,
                 period_start, period_end, bank_balance_cents, bank_balance_on,
                 statement_opening_cents, joins_total)
                VALUES (?, ?, ?, ?, ?, 'staged', ?, ?, ?, ?, ?, ?, ?, ?)`,
          params: [
            batchId,
            input.accountId,
            input.parserId,
            input.fileName,
            input.fileHash,
            JSON.stringify(input.issues),
            context.now(),
            input.statement?.period?.start ?? null,
            input.statement?.period?.end ?? null,
            input.statement?.balance?.cents ?? null,
            input.statement?.balance?.on ?? null,
            input.statement?.openingCents ?? null,
            input.joinsTotal ? 1 : 0,
          ],
        },
      ];
      // Lines already saved go last: what they match must stay free for the new ones.
      const sides = new Map(
        [...input.lines.entries()]
          .sort(([a], [b]) => Number(!!duplicates[a]) - Number(!!duplicates[b]) || a - b)
          .map(([index, line]) => [index, otherSideOf(line, index)]),
      );
      input.lines.forEach((line, index) => {
        const key = keys[index] ?? '';
        const hash = hashes[index] ?? '';
        const duplicateOf = duplicates[index] ?? null;
        const move = knownMove(line.rawDescription);
        const own = ownDirections[index] ?? null;
        const side = sides.get(index);
        const suggestion =
          move || own
            ? null
            : suggestForRow(
                {
                  description: line.rawDescription,
                  merchantKey: key,
                  amountCents: line.amountCents,
                },
                categorize,
              );
        const match = planned.get(index);
        const source = match?.isSure ? plannedById.get(match.id) : undefined;
        const finals = source ? plannedFinals(source, line.amountCents) : null;
        statements.push({
          sql: `INSERT INTO import_rows
                (id, batch_id, line, occurred_on, amount_cents, raw_description, merchant_key,
                 external_id, dedupe_hash, duplicate_of, suggested_category_id, suggestion_source,
                 suggestion_detail, suggested_rule_id, final_category_id, final_description, status,
                 suggested_move, final_transfer_account_id, final_excluded,
                 suggested_own_transfer, planned_id, planned_accepted, final_tag_ids_json,
                 final_splits_json, brought_by_batch_id, brought_transfer_account_id)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          params: [
            context.newId(),
            batchId,
            line.line,
            line.occurredOn,
            line.amountCents,
            line.rawDescription,
            key,
            line.externalId,
            hash,
            duplicateOf,
            suggestion?.categoryId ?? null,
            suggestion?.source ?? null,
            suggestion?.detail ?? null,
            suggestion?.ruleId ?? null,
            finals?.splitsJson ? null : (finals?.categoryId ?? suggestion?.categoryId ?? null),
            finals?.description || friendlyDescription(line.rawDescription),
            duplicateOf ? 'duplicate' : 'new',
            move,
            side && !side.isBrought ? side.target : null,
            move === 'loan' ? 1 : 0,
            own,
            match?.id ?? null,
            finals ? 1 : 0,
            finals?.tagIdsJson ?? null,
            finals?.splitsJson ?? null,
            side?.isBrought ? side.batchId : null,
            side?.isBrought ? side.target : null,
          ],
        });
      });
      await write(statements);
      return batchId;
    },

    async listBatches(status?: ImportBatchStatus): Promise<ImportBatch[]> {
      const rows = await driver.select<BatchRow>(
        `SELECT ${batchColumns} FROM import_batches b
         ${status ? 'WHERE b.status = ?' : ''}
         ORDER BY b.created_at DESC`,
        status ? [status] : [],
      );
      return rows.map(toBatch);
    },

    async getBatch(id: string): Promise<ImportBatch | null> {
      const [row] = await driver.select<BatchRow>(
        `SELECT ${batchColumns} FROM import_batches b WHERE b.id = ?`,
        [id],
      );
      return row ? toBatch(row) : null;
    },

    async findCommittedByHash(fileHash: string): Promise<ImportBatch | null> {
      const [row] = await driver.select<BatchRow>(
        `SELECT ${batchColumns} FROM import_batches b
         WHERE b.file_hash = ? AND b.status = 'committed'
         ORDER BY b.committed_at DESC LIMIT 1`,
        [fileHash],
      );
      return row ? toBatch(row) : null;
    },

    async listRows(batchId: string): Promise<ImportRow[]> {
      const rows = await rowsOf(batchId);
      const planned = await plannedSources(
        rows.flatMap((row) => (row.planned_id ? [row.planned_id] : [])),
      );
      return rows.map((row) => toImportRow(row, planned));
    },

    async setPlanned(rowId: string, accepted: boolean): Promise<void> {
      const [row] = await driver.select<RowRow>(
        'SELECT * FROM import_rows WHERE id = ? AND transaction_id IS NULL',
        [rowId],
      );
      const source = (await plannedSources([row?.planned_id ?? ''])).get(row?.planned_id ?? '');
      if (!row || !source) {
        return;
      }
      const finals = plannedFinals(source, row.amount_cents);
      const ownSplits = row.final_splits_json === finals.splitsJson ? null : row.final_splits_json;
      const next = accepted
        ? {
            categoryId: finals.splitsJson ? null : (finals.categoryId ?? row.final_category_id),
            description: finals.description || row.final_description,
            tagIdsJson: finals.tagIdsJson ?? row.final_tag_ids_json,
            splitsJson: finals.splitsJson ?? (finals.categoryId ? null : row.final_splits_json),
          }
        : {
            categoryId:
              !ownSplits && row.final_category_id === (finals.splitsJson ? null : finals.categoryId)
                ? row.suggested_category_id
                : row.final_category_id,
            description:
              row.final_description === finals.description
                ? friendlyDescription(row.raw_description)
                : row.final_description,
            tagIdsJson:
              row.final_tag_ids_json === finals.tagIdsJson ? null : row.final_tag_ids_json,
            splitsJson: ownSplits,
          };
      await write([
        {
          sql: `UPDATE import_rows SET planned_accepted = ?, final_category_id = ?,
                  final_description = ?, final_tag_ids_json = ?, final_splits_json = ?
                WHERE id = ?`,
          params: [
            accepted ? 1 : 0,
            next.categoryId,
            next.description,
            next.tagIdsJson,
            next.splitsJson,
            rowId,
          ],
        },
      ]);
    },

    async updateRows(ids: readonly string[], patch: ImportRowPatch): Promise<void> {
      const assignments: string[] = [];
      const params: SqlValue[] = [];
      if (patch.categoryId !== undefined) {
        assignments.push('final_splits_json = NULL', 'final_category_id = ?');
        params.push(patch.categoryId);
      }
      if (patch.accountId !== undefined) {
        assignments.push('final_account_id = ?');
        params.push(patch.accountId);
      }
      if (patch.description !== undefined) {
        assignments.push('final_description = ?');
        params.push(patch.description.trim());
      }
      if (patch.status !== undefined) {
        assignments.push('status = ?');
        params.push(patch.status);
      }
      if (patch.transferAccountId !== undefined) {
        assignments.push('final_transfer_account_id = ?');
        params.push(patch.transferAccountId);
        if (patch.transferAccountId) {
          assignments.push('final_category_id = NULL', 'final_splits_json = NULL');
        }
      }
      if (patch.excluded !== undefined) {
        assignments.push('final_excluded = ?');
        params.push(patch.excluded ? 1 : 0);
      }
      if (assignments.length === 0 || ids.length === 0) {
        return;
      }
      await write([
        {
          sql: `UPDATE import_rows SET ${assignments.join(', ')}
                WHERE transaction_id IS NULL AND id IN (${ids.map(() => '?').join(', ')})`,
          params: [...params, ...ids],
        },
      ]);
    },

    async addTag(ids: readonly string[], tagId: string): Promise<void> {
      await changeTags(ids, (current) => (current.includes(tagId) ? current : [...current, tagId]));
    },

    async removeTag(ids: readonly string[], tagId: string): Promise<void> {
      await changeTags(ids, (current) => current.filter((id) => id !== tagId));
    },

    async setSplits(rowId: string, parts: readonly SplitPart[]): Promise<void> {
      const [row] = await driver.select<{ amount_cents: number }>(
        'SELECT amount_cents FROM import_rows WHERE id = ? AND transaction_id IS NULL',
        [rowId],
      );
      if (!row) {
        throw new Error(`Import row ${rowId} not found`);
      }
      if (parts.length > 0) {
        const problem = splitProblem(row.amount_cents, parts);
        if (problem) {
          throw new RangeError(`Invalid split: ${problem}`);
        }
      }
      await write([
        {
          sql: `UPDATE import_rows SET final_splits_json = ?,
                final_category_id = CASE WHEN ? THEN NULL ELSE final_category_id END
                WHERE id = ?`,
          params: [
            parts.length > 0
              ? JSON.stringify(
                  parts.map((part) => ({
                    categoryId: part.categoryId,
                    amountCents: part.amountCents,
                  })),
                )
              : null,
            parts.length > 0 ? 1 : 0,
            rowId,
          ],
        },
      ]);
    },

    async commit(batchId: string, names: NewAccountNames = defaultAccountNames): Promise<number> {
      const [batch] = await driver.select<{
        account_id: string;
        status: ImportBatchStatus;
        file_name: string;
        joins_total: number;
        period_start: string | null;
        period_end: string | null;
      }>(
        `SELECT account_id, status, file_name, joins_total, period_start, period_end
         FROM import_batches WHERE id = ?`,
        [batchId],
      );
      if (!batch || batch.status !== 'staged') {
        throw new Error(`Batch ${batchId} is not staged`);
      }
      await deps.backup('import', batch.file_name);
      const placed = placeRows(
        (await rowsOf(batchId)).filter((row) => row.status === 'new'),
        batch.account_id,
      );
      const accountIds = [...new Set(placed.map((row) => row.accountId))];
      const existing = await driver.select<{
        id: string;
        account_id: string;
        external_id: string | null;
        dedupe_hash: string | null;
        amount_cents: number;
        raw_description: string | null;
      }>(
        `SELECT id, account_id, external_id, dedupe_hash, amount_cents, raw_description
         FROM transactions
         WHERE account_id IN (${accountIds.map(() => '?').join(', ')}) AND deleted_at IS NULL`,
        accountIds,
      );
      const knownIds = groupBy(existing, (row) => `${row.account_id}|${row.external_id}`);
      const knownHashes = new Map(
        existing.map((row) => [`${row.account_id}|${row.dedupe_hash}`, row.id]),
      );
      const savedAs = (row: PlacedRow) =>
        row.external_id
          ? knownIds
              .get(`${row.accountId}|${row.external_id}`)
              ?.find((saved) => isSameLine(saved, row.amount_cents, row.raw_description))?.id
          : knownHashes.get(`${row.accountId}|${row.dedupeHash}`);
      const rows = placed.filter((row) => !savedAs(row));
      const links = await linkToRecurrences(
        driver,
        context,
        rows.map((row) => ({
          accountId: row.accountId,
          merchantKey: row.merchant_key,
          occurredOn: row.occurred_on,
          amountCents: row.amount_cents,
        })),
      );
      const liveTags = new Set(
        (await driver.select<{ id: string }>('SELECT id FROM tags WHERE deleted_at IS NULL')).map(
          (tag) => tag.id,
        ),
      );
      const statements: Statement[] = placed.flatMap((row) => {
        const savedId = savedAs(row);
        return savedId
          ? [
              {
                sql: `UPDATE import_rows SET status = 'duplicate', duplicate_of = ? WHERE id = ?`,
                params: [savedId, row.id],
              },
            ]
          : [];
      });
      const accounts = await openOwnAccounts(driver);
      const createdAccounts = new Map<string, string>();
      const standIns: (DatedAmount & { id: string; accountId: string })[] = [];
      const targetOf = (row: PlacedRow): string | null => {
        const target = row.final_transfer_account_id;
        if (!target) {
          return null;
        }
        const existingId =
          existingTarget(accounts, target, row.accountId) ?? createdAccounts.get(target);
        if (existingId) {
          return existingId;
        }
        const id = context.newId();
        createdAccounts.set(target, id);
        statements.push(...newAccountStatements(id, target, names, context));
        return id;
      };
      const planned = await plannedSources(
        rows.flatMap((row) =>
          row.planned_accepted === 1 && row.planned_id ? [row.planned_id] : [],
        ),
      );
      const plannedFields = await driver.select<{
        field_id: string;
        entity_id: string;
        value: string;
      }>(
        `SELECT field_id, entity_id, value FROM custom_field_values
         WHERE deleted_at IS NULL AND entity_id IN (${[...planned].map(() => '?').join(', ') || "''"})`,
        [...planned.keys()],
      );
      const free = rows.some((row) => row.final_transfer_account_id)
        ? await unpairedLines(batch.account_id)
        : [];
      const createdIds: string[] = [];
      for (const [index, row] of rows.entries()) {
        const transactionId = context.newId();
        createdIds.push(transactionId);
        const source = row.planned_accepted === 1 ? planned.get(row.planned_id ?? '') : undefined;
        const target = targetOf(row);
        // What the review said can be old: the other side may have arrived since.
        const arrived =
          target && (row.suggested_own_transfer || row.suggested_move)
            ? takeOpposite(
                free,
                { occurredOn: row.occurred_on, amountCents: row.amount_cents },
                target,
              )
            : null;
        const pairId = target && target !== row.accountId && !arrived ? context.newId() : null;
        if (pairId && target) {
          const standIn = {
            id: context.newId(),
            accountId: target,
            occurredOn: row.occurred_on,
            amountCents: -row.amount_cents,
          };
          standIns.push(standIn);
          statements.push(
            ...insertRow(
              'transactions',
              {
                id: standIn.id,
                account_id: target,
                category_id: null,
                occurred_on: row.occurred_on,
                amount_cents: -row.amount_cents,
                description: row.final_description,
                merchant_key: row.merchant_key || null,
                source: 'manual',
                import_batch_id: batchId,
                transfer_pair_id: pairId,
              },
              context,
            ),
          );
        }
        statements.push(
          ...insertRow(
            'transactions',
            {
              id: transactionId,
              account_id: row.accountId,
              category_id: pairId ? null : row.final_category_id,
              transfer_pair_id: pairId,
              excluded: row.final_excluded,
              occurred_on: row.occurred_on,
              amount_cents: row.amount_cents,
              description: row.final_description,
              raw_description: row.raw_description,
              merchant_key: row.merchant_key || null,
              notes: source?.notes ?? null,
              source: 'import',
              import_batch_id: batchId,
              external_id: row.external_id,
              dedupe_hash: row.dedupeHash,
              recurrence_id: links.recurrenceIds[index] ?? source?.recurrence_id ?? null,
            },
            context,
          ),
          ...readSplits(row.final_splits_json).flatMap((part) =>
            insertRow(
              'transaction_splits',
              {
                id: context.newId(),
                transaction_id: transactionId,
                category_id: part.categoryId,
                amount_cents: part.amountCents,
              },
              context,
            ),
          ),
          ...readTagIds(row.final_tag_ids_json)
            .filter((tagId) => liveTags.has(tagId))
            .flatMap((tagId) =>
              insertRow(
                'transaction_tags',
                { id: context.newId(), transaction_id: transactionId, tag_id: tagId },
                context,
              ),
            ),
          {
            sql: 'UPDATE import_rows SET transaction_id = ? WHERE id = ?',
            params: [transactionId, row.id],
          },
        );
        if (arrived) {
          statements.push({
            sql: `UPDATE import_rows SET final_transfer_account_id = NULL,
                    brought_transfer_account_id = ?, brought_by_batch_id = ?
                  WHERE id = ?`,
            params: [target, arrived.batchId, row.id],
          });
        }
        if (source) {
          statements.push(
            ...softDeleteRow('transactions', source.id, context),
            {
              sql: `UPDATE import_rows SET status = 'new', duplicate_of = NULL, planned_id = ?
                    WHERE duplicate_of = ? AND status = 'duplicate' AND transaction_id IS NULL`,
              params: [source.id, source.id],
            },
            ...plannedFields
              .filter((field) => field.entity_id === source.id)
              .flatMap((field) =>
                insertRow(
                  'custom_field_values',
                  {
                    id: context.newId(),
                    field_id: field.field_id,
                    entity_id: transactionId,
                    value: field.value,
                  },
                  context,
                ),
              ),
          );
        } else if (row.planned_accepted === 1) {
          statements.push({
            sql: 'UPDATE import_rows SET planned_accepted = 0 WHERE id = ?',
            params: [row.id],
          });
        }
      }
      const declinedOwn = rows.flatMap((row, index) =>
        row.suggested_own_transfer &&
        !row.final_transfer_account_id &&
        !row.brought_transfer_account_id
          ? [createdIds[index] ?? '']
          : [],
      );
      if (declinedOwn.length > 0) {
        const dismissed = (await settings.get<string[]>('transfers.dismissedMoves')) ?? [];
        statements.push(
          ...settingStatements('transfers.dismissedMoves', [...dismissed, ...declinedOwn], context),
        );
      }
      for (const delta of memoryDeltas(rows).values()) {
        statements.push(
          ...merchantMemoryStatements(delta.merchantKey, delta.categoryId, delta.count, context),
        );
      }
      statements.push(...(await ruleHitStatements(rows, [])));
      statements.push(...links.statements);
      statements.push({
        sql: `UPDATE import_batches SET status = 'committed', committed_at = ? WHERE id = ?`,
        params: [context.now(), batchId],
      });
      statements.push(
        ...(await catchUpOpenRows({
          batchId,
          accountId: batch.account_id,
          period:
            batch.period_start && batch.period_end
              ? { start: batch.period_start, end: batch.period_end }
              : null,
          lines: rows
            .filter((row) => row.accountId === batch.account_id)
            .map((row) => ({
              occurredOn: row.occurred_on,
              amountCents: row.amount_cents,
              isOwn: row.suggested_own_transfer !== null || row.suggested_move !== null,
            })),
          standIns,
          accounts,
        })),
      );
      if (batch.joins_total) {
        statements.push(
          ...updateRow('accounts', batch.account_id, { include_in_total: 1 }, context),
        );
      }
      await write(statements);
      await balanceChecks.recordStatement(batchId);
      return rows.length;
    },

    async revert(batchId: string): Promise<void> {
      const rows = (await rowsOf(batchId)).filter((row) => row.transaction_id);
      const live = await driver.select<LiveRow>(
        'SELECT id, source, transfer_pair_id FROM transactions WHERE import_batch_id = ? AND deleted_at IS NULL',
        [batchId],
      );
      const handed = await handOver(batchId, live);
      const undone = rows.filter((row) => !handed.keptIds.has(row.transaction_id ?? ''));
      const removed = live.filter((row) => !handed.keptIds.has(row.id));
      const left = await driver.select<{ id: string }>(
        `SELECT o.id FROM transactions o
         JOIN transactions t ON t.transfer_pair_id = o.transfer_pair_id AND t.id <> o.id
         WHERE o.deleted_at IS NULL AND t.id IN (${removed.map(() => '?').join(', ') || "''"})
           AND o.id NOT IN (${removed.map(() => '?').join(', ') || "''"})`,
        [...removed, ...removed].map((row) => row.id),
      );
      const alone = [];
      for (const row of left) {
        alone.push(...(await unpairStatements(deps, row.id)));
      }
      const answered = await driver.select<{ id: string }>(
        `SELECT transaction_id AS id FROM import_rows
         WHERE brought_by_batch_id = ? AND transaction_id IS NOT NULL`,
        [batchId],
      );
      const askAgain = new Set([...left, ...answered].map((row) => row.id));
      const dismissed = (await settings.get<string[]>('transfers.dismissedMoves')) ?? [];
      // An entry stays away while another confirmed statement still stands for it.
      const standsFor = (row: string) =>
        `(${row}.planned_accepted = 1 OR (${row}.amount_cents = p.amount_cents
           AND ABS(julianday(${row}.occurred_on) - julianday(p.occurred_on)) <= 1))`;
      const givenBack = await driver.select<{ id: string }>(
        `SELECT DISTINCT p.id FROM import_rows own JOIN transactions p ON p.id = own.planned_id
         WHERE own.batch_id = ?
           AND own.transaction_id NOT IN (${[...handed.keptIds].map(() => '?').join(', ') || "''"})
           AND p.deleted_at IS NOT NULL AND ${standsFor('own')}
           AND NOT EXISTS (
             SELECT 1 FROM import_rows r
             JOIN transactions t ON t.id = r.transaction_id AND t.deleted_at IS NULL
               AND t.account_id = p.account_id
             WHERE r.planned_id = p.id AND r.batch_id <> own.batch_id AND ${standsFor('r')})`,
        [batchId, ...handed.keptIds],
      );
      const statements: Statement[] = [
        ...alone,
        ...handed.statements,
        ...(dismissed.some((id) => askAgain.has(id))
          ? settingStatements(
              'transfers.dismissedMoves',
              dismissed.filter((id) => !askAgain.has(id)),
              context,
            )
          : []),
        ...removed.flatMap((row) => softDeleteRow('transactions', row.id, context)),
        ...givenBack.flatMap((row) => restoreRow('transactions', row.id, context)),
        // A freed line takes what the undone one knew: its planned entry, transfer and choices.
        {
          sql: `UPDATE import_rows AS freed SET (${sharedRowColumns}) = (
                  SELECT ${sharedRowColumns} FROM import_rows
                  WHERE batch_id = ? AND transaction_id = freed.duplicate_of)
                WHERE status = 'duplicate' AND transaction_id IS NULL AND batch_id <> ?
                  AND batch_id IN (SELECT id FROM import_batches WHERE status = 'staged')
                  AND duplicate_of IN (${undone.map(() => '?').join(', ') || "''"})`,
          params: [batchId, batchId, ...undone.map((row) => row.transaction_id)],
        },
        {
          sql: `UPDATE import_rows SET status = 'new', duplicate_of = NULL
                WHERE status = 'duplicate' AND transaction_id IS NULL AND batch_id <> ?
                  AND batch_id IN (SELECT id FROM import_batches WHERE status = 'staged')
                  AND duplicate_of IN (${removed.map(() => '?').join(', ') || "''"})`,
          params: [batchId, ...removed.map((row) => row.id)],
        },
      ];
      for (const delta of memoryDeltas(rows).values()) {
        statements.push(
          ...merchantMemoryStatements(delta.merchantKey, delta.categoryId, -delta.count, context),
        );
      }
      for (const delta of memoryDeltas(handed.heirs).values()) {
        statements.push(
          ...merchantMemoryStatements(delta.merchantKey, delta.categoryId, delta.count, context),
        );
      }
      statements.push(...(await ruleHitStatements([], undone)));
      statements.push(...(await leaveTotal(batchId)));
      statements.push(
        {
          sql: 'UPDATE import_rows SET transaction_id = NULL WHERE batch_id = ?',
          params: [batchId],
        },
        {
          sql: `UPDATE import_batches SET status = 'staged', committed_at = NULL WHERE id = ?`,
          params: [batchId],
        },
        {
          sql: `UPDATE import_rows SET final_transfer_account_id = brought_transfer_account_id,
                  brought_transfer_account_id = NULL, brought_by_batch_id = NULL
                WHERE transaction_id IS NULL AND final_transfer_account_id IS NULL
                  AND final_category_id IS NULL AND final_splits_json IS NULL
                  AND brought_by_batch_id IN (
                    SELECT id FROM import_batches WHERE status <> 'committed')`,
        },
      );
      await write(statements);
      await balanceChecks.removeStatement(batchId);
    },

    async discard(batchId: string): Promise<void> {
      await write([
        {
          sql: 'DELETE FROM import_rows WHERE batch_id = ? AND transaction_id IS NULL',
          params: [batchId],
        },
        {
          sql: `UPDATE import_batches SET status = 'discarded' WHERE id = ? AND status = 'staged'`,
          params: [batchId],
        },
      ]);
    },

    async moveBatch(batchId: string, accountId: string): Promise<string> {
      const [batch] = await driver.select<{ account_id: string; joins_total: number }>(
        `SELECT account_id, joins_total FROM import_batches WHERE id = ? AND status = 'committed'`,
        [batchId],
      );
      if (!batch) {
        throw new Error(`Batch ${batchId} is not committed`);
      }
      const from = batch.account_id;
      if (from === accountId) {
        return from;
      }
      const moving = await driver.select<StoredLine>(
        `SELECT * FROM transactions
         WHERE import_batch_id = ? AND account_id = ? AND deleted_at IS NULL
         ORDER BY occurred_on, id`,
        [batchId, from],
      );
      const { statements, gained, lost } = await moveLines(batchId, from, accountId, moving);
      for (const [rows, sign] of [
        [gained, 1],
        [lost, -1],
      ] as const) {
        for (const delta of memoryDeltas(rows).values()) {
          statements.push(
            ...merchantMemoryStatements(
              delta.merchantKey,
              delta.categoryId,
              sign * delta.count,
              context,
            ),
          );
        }
      }
      statements.push(...(await ruleHitStatements(gained, lost)));
      let joinsTotal = batch.joins_total;
      if (joinsTotal) {
        const [target] = await driver.select<{ include_in_total: number }>(
          'SELECT include_in_total FROM accounts WHERE id = ?',
          [accountId],
        );
        joinsTotal = target?.include_in_total ? 2 : 1;
        statements.push(
          ...(await leaveTotal(batchId)),
          ...updateRow('accounts', accountId, { include_in_total: 1 }, context),
        );
      }
      statements.push({
        sql: 'UPDATE import_batches SET account_id = ?, joins_total = ? WHERE id = ?',
        params: [accountId, joinsTotal, batchId],
      });
      await write(statements);
      if (await balanceChecks.removeStatement(batchId)) {
        await balanceChecks.recordStatement(batchId);
      }
      return from;
    },

    async fingerprints(range: DateRange): Promise<(LineFingerprint & { accountId: string })[]> {
      const rows = await driver.select<{
        account_id: string;
        occurred_on: string;
        amount_cents: number;
        merchant_key: string | null;
        external_id: string | null;
      }>(
        `SELECT account_id, occurred_on, amount_cents, merchant_key, external_id
         FROM transactions
         WHERE deleted_at IS NULL AND occurred_on >= ? AND occurred_on < ?`,
        [range.start, range.end],
      );
      return rows.map((row) => ({
        accountId: row.account_id,
        occurredOn: row.occurred_on,
        amountCents: row.amount_cents,
        merchantKey: row.merchant_key ?? '',
        externalId: row.external_id,
      }));
    },

    async coverage(accountId: string): Promise<DateRange[]> {
      const rows = await driver.select<{
        period_start: string | null;
        period_end: string | null;
        first_on: string | null;
        last_on: string | null;
      }>(
        `SELECT b.period_start, b.period_end,
                MIN(t.occurred_on) AS first_on, MAX(t.occurred_on) AS last_on
         FROM import_batches b
         LEFT JOIN transactions t ON t.import_batch_id = b.id AND t.deleted_at IS NULL
         WHERE b.status = 'committed' AND b.account_id = ?
         GROUP BY b.id`,
        [accountId],
      );
      return rows.flatMap((row) => {
        if (row.period_start && row.period_end) {
          return [{ start: row.period_start, end: row.period_end }];
        }
        return row.first_on && row.last_on
          ? [{ start: row.first_on, end: addDays(row.last_on, 1) }]
          : [];
      });
    },

    async accountStatements(): Promise<AccountStatements[]> {
      const batches = await driver.select<{
        id: string;
        account_id: string;
        period_start: string | null;
        period_end: string | null;
        bank_balance_cents: number | null;
        bank_balance_on: string | null;
        statement_opening_cents: number | null;
        created_at: string;
      }>(
        `SELECT id, account_id, period_start, period_end, bank_balance_cents, bank_balance_on,
                statement_opening_cents, created_at
         FROM import_batches WHERE status = 'committed'
         ORDER BY period_start, created_at`,
      );
      const payments = await driver.select<{
        import_batch_id: string;
        occurred_on: string;
        amount_cents: number;
        description: string;
      }>(
        `SELECT t.import_batch_id, t.occurred_on, t.amount_cents, t.description
         FROM transactions t JOIN accounts a ON a.id = t.account_id
         WHERE t.deleted_at IS NULL AND a.kind = 'credit_card' AND t.amount_cents > 0
           AND t.import_batch_id IS NOT NULL
         ORDER BY t.occurred_on`,
      );
      const byAccount = new Map<string, typeof batches>();
      for (const batch of batches) {
        byAccount.set(batch.account_id, [...(byAccount.get(batch.account_id) ?? []), batch]);
      }
      return [...byAccount].map(([accountId, list]) => {
        const dated = list.filter((batch) => batch.period_start && batch.period_end);
        const withBalance = list
          .filter((batch) => batch.bank_balance_cents !== null && batch.bank_balance_on)
          .sort(
            (a, b) =>
              (a.bank_balance_on ?? '').localeCompare(b.bank_balance_on ?? '') ||
              a.created_at.localeCompare(b.created_at),
          )
          .at(-1);
        const first = dated[0];
        const firstPayment = first
          ? payments.find(
              (payment) =>
                payment.import_batch_id === first.id && /pagamento/i.test(payment.description),
            )
          : undefined;
        return {
          accountId,
          periods: dated.map((batch) => ({
            start: batch.period_start ?? '',
            end: batch.period_end ?? '',
          })),
          bank:
            withBalance?.bank_balance_cents != null && withBalance.bank_balance_on
              ? { cents: withBalance.bank_balance_cents, on: withBalance.bank_balance_on }
              : null,
          statementOpeningCents: first?.statement_opening_cents ?? null,
          earlierBillPaymentCents: firstPayment?.amount_cents ?? null,
        };
      });
    },

    async ruleProposals(): Promise<RuleProposal[]> {
      const [corrections, ruleList, dismissed, categoryList] = await Promise.all([
        driver.select<{
          merchant_key: string;
          suggested_category_id: string | null;
          final_category_id: string | null;
        }>(
          `SELECT r.merchant_key, r.suggested_category_id, r.final_category_id
           FROM import_rows r JOIN import_batches b ON b.id = r.batch_id
           WHERE b.status = 'committed' AND r.status = 'new'`,
        ),
        rules.list(),
        settings.get<string[]>(dismissedProposalsKey),
        categories.list(),
      ]);
      const hidden = new Set(dismissed ?? []);
      const liveCategories = new Set(categoryList.map((category) => category.id));
      return proposeLearnedRules(
        corrections.map((row) => ({
          merchantKey: row.merchant_key,
          suggestedCategoryId: row.suggested_category_id,
          finalCategoryId: row.final_category_id,
        })),
        ruleList,
      ).filter(
        (proposal) => !hidden.has(proposalKey(proposal)) && liveCategories.has(proposal.categoryId),
      );
    },

    async acceptProposal(proposal: RuleProposal): Promise<string> {
      return rules.create({
        categoryId: proposal.categoryId,
        matchField: 'merchant_key',
        matchType: 'equals',
        pattern: proposal.merchantKey,
        origin: 'learned',
      });
    },

    async dismissProposal(proposal: RuleProposal): Promise<void> {
      const dismissed = (await settings.get<string[]>(dismissedProposalsKey)) ?? [];
      await settings.set(dismissedProposalsKey, [...dismissed, proposalKey(proposal)]);
    },
  };
}
