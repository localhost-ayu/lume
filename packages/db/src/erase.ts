import type { SqlDriver, Statement } from './driver';
import {
  merchantMemoryStatements,
  settingStatements,
  softDeleteRow,
  type SyncedEntity,
  type WriteContext,
} from './sync';

export type EraseScope = {
  rules: boolean;
  recurrences: boolean;
  tags: boolean;
  customFields: boolean;
};

export type EraseCounts = {
  transactions: number;
  imports: number;
  rules: number;
  recurrences: number;
  tags: number;
  customFields: number;
};

export const keepEverythingElse: EraseScope = {
  rules: false,
  recurrences: false,
  tags: false,
  customFields: false,
};

const transactionSettings = [
  'transfers.dismissedPairs',
  'transfers.dismissedMoves',
  'transfers.dismissedBills',
  'alerts.dismissed',
];

async function liveIds(driver: SqlDriver, table: SyncedEntity): Promise<string[]> {
  const rows = await driver.select<{ id: string }>(
    `SELECT id FROM ${table} WHERE deleted_at IS NULL ORDER BY id`,
  );
  return rows.map((row) => row.id);
}

async function count(driver: SqlDriver, sql: string): Promise<number> {
  const [row] = await driver.select<{ total: number }>(sql);
  return row?.total ?? 0;
}

export async function eraseCounts(driver: SqlDriver): Promise<EraseCounts> {
  const live = (table: SyncedEntity) =>
    count(driver, `SELECT COUNT(*) AS total FROM ${table} WHERE deleted_at IS NULL`);
  const [transactions, imports, rules, recurrences, tags, customFields] = await Promise.all([
    live('transactions'),
    count(driver, 'SELECT COUNT(*) AS total FROM import_batches'),
    live('category_rules'),
    live('recurrences'),
    live('tags'),
    live('custom_fields'),
  ]);
  return { transactions, imports, rules, recurrences, tags, customFields };
}

export async function eraseStatements(
  driver: SqlDriver,
  scope: EraseScope,
  context: WriteContext,
): Promise<Statement[]> {
  const statements: Statement[] = [{ sql: 'PRAGMA defer_foreign_keys = ON' }];
  const softDeleteAll = async (table: SyncedEntity) => {
    for (const id of await liveIds(driver, table)) {
      statements.push(...softDeleteRow(table, id, context));
    }
  };
  const clearSetting = (key: string) => statements.push(...settingStatements(key, [], context));

  await softDeleteAll('transaction_tags');
  await softDeleteAll('transaction_splits');
  await softDeleteAll('custom_field_values');
  await softDeleteAll('transactions');
  statements.push({ sql: 'DELETE FROM import_rows' }, { sql: 'DELETE FROM import_batches' });
  transactionSettings.forEach(clearSetting);

  if (scope.rules) {
    await softDeleteAll('category_rules');
    const memory = await driver.select<{
      merchant_key: string;
      category_id: string;
      count: number;
    }>('SELECT merchant_key, category_id, count FROM merchant_memory WHERE count > 0');
    for (const row of memory) {
      statements.push(
        ...merchantMemoryStatements(row.merchant_key, row.category_id, -row.count, context),
      );
    }
    clearSetting('import.dismissedRuleProposals');
  }
  if (scope.recurrences) {
    await softDeleteAll('recurrences');
  }
  if (scope.tags) {
    await softDeleteAll('tags');
    clearSetting('tags.dismissedMerges');
  }
  if (scope.customFields) {
    await softDeleteAll('custom_fields');
  }
  return statements;
}
