import {
  addDays,
  dedupeHashes,
  friendlyDescription,
  matchManualDuplicates,
  merchantKey,
  proposeLearnedRules,
  splitProblem,
  suggestForRow,
  type Cents,
  type IsoDate,
  type RuleProposal,
  type SplitPart,
  type SuggestionSource,
} from '@lume/core';
import type { SqlValue, Statement } from '../driver';
import type { RepositoryDeps } from '../store';
import { insertRow, merchantMemoryStatements, softDeleteRow, updateRow } from '../sync';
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

export type StageInput = {
  accountId: string;
  parserId: string;
  fileName: string;
  fileHash: string;
  lines: readonly StatementLine[];
  issues: readonly ImportIssue[];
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
};

export type ImportRowPatch = {
  categoryId?: string | null;
  accountId?: string | null;
  description?: string;
  status?: ImportRowStatus;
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
        merchantKey: row.merchant_key,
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

function toImportRow(row: RowRow): ImportRow {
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
  };
}

const batchColumns = `b.id, b.account_id, b.parser_id, b.file_name, b.file_hash, b.status,
  b.issues_json, b.created_at, b.committed_at,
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

export function importsRepository(deps: RepositoryDeps) {
  const { driver, context, write } = deps;
  const categories = categoriesRepository(deps);
  const rules = rulesRepository(deps);
  const settings = settingsRepository(deps);

  async function ruleHitStatements(rows: readonly RowRow[], direction: 1 | -1) {
    const accepted = countBy(
      rows
        .filter(
          (row) => row.suggested_rule_id && row.final_category_id === row.suggested_category_id,
        )
        .map((row) => row.suggested_rule_id ?? ''),
    );
    const ruleList = await rules.list();
    const statements: Statement[] = [];
    for (const [ruleId, hits] of accepted) {
      const rule = ruleList.find((candidate) => candidate.id === ruleId);
      if (rule) {
        const changes =
          direction === 1
            ? { hits: rule.hits + hits, last_hit_at: context.now() }
            : { hits: Math.max(0, rule.hits - hits) };
        statements.push(...updateRow('category_rules', ruleId, changes, context));
      }
    }
    return statements;
  }

  async function withManualDuplicates(
    input: StageInput,
    known: readonly (string | null)[],
  ): Promise<(string | null)[]> {
    const open = input.lines.filter((_, index) => !known[index]);
    if (open.length === 0) {
      return [...known];
    }
    const dates = open.map((line) => line.occurredOn).sort();
    const manual = await driver.select<{ id: string; occurred_on: string; amount_cents: number }>(
      `SELECT id, occurred_on, amount_cents FROM transactions
       WHERE account_id = ? AND deleted_at IS NULL AND source <> 'import'
         AND occurred_on BETWEEN ? AND ?
       ORDER BY occurred_on, id`,
      [input.accountId, addDays(dates[0] ?? '', -1), addDays(dates.at(-1) ?? '', 1)],
    );
    const matches = matchManualDuplicates(
      open,
      manual.map((row) => ({
        id: row.id,
        occurredOn: row.occurred_on,
        amountCents: row.amount_cents,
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
        driver.select<{ id: string; external_id: string | null; dedupe_hash: string | null }>(
          `SELECT id, external_id, dedupe_hash FROM transactions
           WHERE account_id = ? AND deleted_at IS NULL
             AND (external_id IS NOT NULL OR dedupe_hash IS NOT NULL)`,
          [input.accountId],
        ),
      ]);
      const byExternalId = new Map(
        existing.filter((row) => row.external_id).map((row) => [row.external_id, row.id]),
      );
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
        input.lines.map((line, index) => ({
          accountId: input.accountId,
          occurredOn: line.occurredOn,
          amountCents: line.amountCents,
          merchantKey: keys[index] ?? '',
        })),
      );

      const knownDuplicates = input.lines.map((line, index) =>
        line.externalId
          ? (byExternalId.get(line.externalId) ?? null)
          : (byHash.get(hashes[index] ?? '') ?? null),
      );
      const duplicates = await withManualDuplicates(input, knownDuplicates);

      const batchId = context.newId();
      const statements: Statement[] = [
        {
          sql: `INSERT INTO import_batches
                (id, account_id, parser_id, file_name, file_hash, status, issues_json, created_at)
                VALUES (?, ?, ?, ?, ?, 'staged', ?, ?)`,
          params: [
            batchId,
            input.accountId,
            input.parserId,
            input.fileName,
            input.fileHash,
            JSON.stringify(input.issues),
            context.now(),
          ],
        },
      ];
      input.lines.forEach((line, index) => {
        const key = keys[index] ?? '';
        const hash = hashes[index] ?? '';
        const duplicateOf = duplicates[index] ?? null;
        const suggestion = suggestForRow(
          { description: line.rawDescription, merchantKey: key, amountCents: line.amountCents },
          categorize,
        );
        statements.push({
          sql: `INSERT INTO import_rows
                (id, batch_id, line, occurred_on, amount_cents, raw_description, merchant_key,
                 external_id, dedupe_hash, duplicate_of, suggested_category_id, suggestion_source,
                 suggestion_detail, suggested_rule_id, final_category_id, final_description, status)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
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
            suggestion?.categoryId ?? null,
            friendlyDescription(line.rawDescription),
            duplicateOf ? 'duplicate' : 'new',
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
      return (await rowsOf(batchId)).map(toImportRow);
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

    async commit(batchId: string): Promise<number> {
      const [batch] = await driver.select<{
        account_id: string;
        status: ImportBatchStatus;
        file_name: string;
      }>('SELECT account_id, status, file_name FROM import_batches WHERE id = ?', [batchId]);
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
        account_id: string;
        external_id: string | null;
        dedupe_hash: string | null;
      }>(
        `SELECT account_id, external_id, dedupe_hash FROM transactions
         WHERE account_id IN (${accountIds.map(() => '?').join(', ')}) AND deleted_at IS NULL`,
        accountIds,
      );
      const known = new Set(
        existing.flatMap((row) => [
          row.external_id ? `${row.account_id}|id|${row.external_id}` : '',
          row.dedupe_hash ? `${row.account_id}|hash|${row.dedupe_hash}` : '',
        ]),
      );
      const rows = placed.filter((row) =>
        row.external_id
          ? !known.has(`${row.accountId}|id|${row.external_id}`)
          : !known.has(`${row.accountId}|hash|${row.dedupeHash}`),
      );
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
      const statements: Statement[] = [];
      for (const [index, row] of rows.entries()) {
        const transactionId = context.newId();
        statements.push(
          ...insertRow(
            'transactions',
            {
              id: transactionId,
              account_id: row.accountId,
              category_id: row.final_category_id,
              occurred_on: row.occurred_on,
              amount_cents: row.amount_cents,
              description: row.final_description,
              raw_description: row.raw_description,
              merchant_key: row.merchant_key || null,
              notes: null,
              source: 'import',
              import_batch_id: batchId,
              external_id: row.external_id,
              dedupe_hash: row.dedupeHash,
              recurrence_id: links.recurrenceIds[index] ?? null,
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
      }
      for (const delta of memoryDeltas(rows).values()) {
        statements.push(
          ...merchantMemoryStatements(delta.merchantKey, delta.categoryId, delta.count, context),
        );
      }
      statements.push(...(await ruleHitStatements(rows, 1)));
      statements.push(...links.statements);
      statements.push({
        sql: `UPDATE import_batches SET status = 'committed', committed_at = ? WHERE id = ?`,
        params: [context.now(), batchId],
      });
      await write(statements);
      return rows.length;
    },

    async revert(batchId: string): Promise<void> {
      const rows = (await rowsOf(batchId)).filter((row) => row.transaction_id);
      const live = await driver.select<{ id: string }>(
        'SELECT id FROM transactions WHERE import_batch_id = ? AND deleted_at IS NULL',
        [batchId],
      );
      const statements: Statement[] = live.flatMap((row) =>
        softDeleteRow('transactions', row.id, context),
      );
      for (const delta of memoryDeltas(rows).values()) {
        statements.push(
          ...merchantMemoryStatements(delta.merchantKey, delta.categoryId, -delta.count, context),
        );
      }
      statements.push(...(await ruleHitStatements(rows, -1)));
      statements.push(
        {
          sql: 'UPDATE import_rows SET transaction_id = NULL WHERE batch_id = ?',
          params: [batchId],
        },
        {
          sql: `UPDATE import_batches SET status = 'staged', committed_at = NULL WHERE id = ?`,
          params: [batchId],
        },
      );
      await write(statements);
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
